// Работа с Supabase. Демо-режим (demo.js) реализует тот же набор функций.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { plain } from './i18n.js?v=3';

const PAGE = location.origin + location.pathname;
const BUCKET = 'listings';
const thumbOf = p => p.replace(/\.(\w+)$/, '_s.$1');
const must = ({ data, error }) => { if (error) throw error; return data; };
// в каталог берём только нужные поля (без search) — меньше трафика
const COLS = 'id,deal,kind,title,title_ru,description,description_ru,city,address,price,currency,price_period,rooms,area,floor,floors_total,condition,photos,created_at,updated_at';
const pause = ms => new Promise(r => setTimeout(r, ms));

export function createApi() {
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
  const pub = p => sb.storage.from(BUCKET).getPublicUrl(p).data.publicUrl;
  let rate = null;

  const loadUser = async session => {
    if (!session) return null;
    const [profile, admin] = await Promise.all([
      sb.from('profiles').select('*').eq('id', session.user.id).single().then(must),
      sb.rpc('is_admin').then(must),
    ]);
    return { id: session.user.id, email: session.user.email, admin, profile };
  };

  return {
    demo: false,
    pageSize: 24,

    // cb(user, event) — вызывается при входе, выходе и переходе по ссылке сброса пароля
    async start(cb) {
      const { data: { session } } = await sb.auth.getSession();
      // профиль иногда не успевает прочитаться (сеть) — пробуем ещё раз
      const tryLoad = s => loadUser(s).catch(() => pause(800).then(() => loadUser(s))).catch(() => null);
      const first = await tryLoad(session);
      // «текущий» запоминаем только после успешной загрузки, иначе следующий SIGNED_IN не пропускаем
      let current = first ? session.user.id : null;
      sb.auth.onAuthStateChange((event, s) => {
        const id = s?.user.id ?? null;
        // SIGNED_IN приходит и при возврате на вкладку — лишний раз страницу не трогаем
        if (id === current && event !== 'PASSWORD_RECOVERY') return;
        setTimeout(async () => { const u = await tryLoad(s); current = u ? id : null; cb(u, event); });
      });
      return first;
    },
    reloadUser: async () => loadUser((await sb.auth.getSession()).data.session),

    async signUp({ email, password, name, phone }) {
      const data = must(await sb.auth.signUp({ email, password, options: { data: { full_name: name, phone }, emailRedirectTo: PAGE } }));
      if (data.user && data.user.identities?.length === 0) throw new Error('User already registered');
      return { needConfirm: !data.session };
    },
    signIn: async ({ email, password }) => must(await sb.auth.signInWithPassword({ email, password })),
    google: async () => must(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: PAGE, queryParams: { prompt: 'select_account' } } })),
    signOut: async () => must({ data: 1, ...(await sb.auth.signOut({ scope: 'local' })) }),
    forgot: async email => must(await sb.auth.resetPasswordForEmail(email, { redirectTo: PAGE + '?reset=1' })),
    setPassword: async password => must(await sb.auth.updateUser({ password })),
    async saveProfile(id, { name, phone }) { must(await sb.from('profiles').update({ full_name: name, phone }).eq('id', id)); },

    async search(f, offset = 0, limit = 24) {
      let q = sb.from('catalog').select(COLS, { count: 'exact' });
      if (f.deal) q = q.eq('deal', f.deal);
      if (f.kind) q = q.eq('kind', f.kind);
      if (f.city) q = q.eq('city', f.city);
      if (f.condition) q = q.eq('condition', f.condition);
      if (f.rooms?.length) {
        const exact = f.rooms.filter(r => r < 4);
        q = q.or([exact.length && `rooms.in.(${exact})`, f.rooms.includes(4) && 'rooms.gte.4'].filter(Boolean).join(','));
      }
      if (f.areaMin) q = q.gte('area', f.areaMin);
      if (f.areaMax) q = q.lte('area', f.areaMax);
      if (f.priceMin || f.priceMax) {
        rate ??= f.currency === 'USD' ? Number(must(await sb.rpc('usd_rate'))) : null;
        const k = f.currency === 'USD' ? rate : 1;
        if (f.priceMin) q = q.gte('price_tjs', f.priceMin * k);
        if (f.priceMax) q = q.lte('price_tjs', f.priceMax * k);
      }
      // в базе search хранится строчными и без таджикских букв — запрос приводим так же
      for (const w of plain(f.q).split(/\s+/).filter(Boolean).slice(0, 6)) q = q.ilike('search', `%${w.replace(/[\\%_]/g, '\\$&')}%`);
      const [col, asc] = { cheap: ['price_tjs', true], costly: ['price_tjs', false], area: ['area', false] }[f.sort] || ['created_at', false];
      const { data, error, count } = await q.order(col, { ascending: asc }).order('id').range(offset, offset + limit - 1);
      if (error) throw error;
      return { rows: data, total: count };
    },
    get: async id => must(await sb.rpc('get_listing', { p_id: id })),
    mine: async uid => must(await sb.from('listings').select(COLS + ',seller_id,status,features').eq('seller_id', uid).order('created_at', { ascending: false })),

    photo: p => pub(p),
    thumb: p => pub(thumbOf(p)),
    async upload(uid, { full, small, ext }) {
      const path = `${uid}/${crypto.randomUUID()}.${ext}`;
      const opt = { contentType: full.type, cacheControl: '31536000' };
      must(await sb.storage.from(BUCKET).upload(path, full, opt));
      // без миниатюры большое фото не нужно: убираем его, чтобы не копились лишние файлы
      try { must(await sb.storage.from(BUCKET).upload(thumbOf(path), small, opt)); } catch (e) { await sb.storage.from(BUCKET).remove([path]).catch(() => {}); throw e; }
      return path;
    },
    async dropPhotos(paths) { if (paths.length) await sb.storage.from(BUCKET).remove(paths.flatMap(p => [p, thumbOf(p)])); },
    async save(row, id) {
      const t = sb.from('listings');
      return must(await (id ? t.update(row).eq('id', id) : t.insert(row)).select('id').single()).id;
    },
    setStatus: async (id, status) => must(await sb.from('listings').update({ status }).eq('id', id).select('id').single()),
    async remove(item) {
      must(await sb.from('listings').delete().eq('id', item.id).select('id').single());
      await this.dropPhotos(item.photos);
    },

    requestSeller: async (city, about) => must(await sb.rpc('request_seller', { p_city: city, p_about: about })),
    people: async () => must(await sb.rpc('admin_people')),
    setSeller: async (id, status, note) => must(await sb.rpc('admin_set_seller', { p_user: id, p_status: status, p_note: note || null })),
    allListings: async (offset = 0, n = 50) => must(await sb.from('listings').select(COLS + ',seller_id,status').order('created_at', { ascending: false }).order('id').range(offset, offset + n - 1)),
  };
}

// Демо-режим для проверки на своём компьютере: те же функции, что в api.js, но данные лежат в IndexedDB браузера.
// В интернете не используется (см. config.js). Пароли не проверяются и не сохраняются.
import { plain } from './i18n.js?v=3';

const RATE = 9.3;
const idb = (mode, fn) => new Promise((res, rej) => {
  const o = indexedDB.open('yb-catalog-demo-3', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('kv');
  o.onerror = () => rej(o.error);
  o.onsuccess = () => { const r = fn(o.result.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); };
});
const img = n => `../assets/img/${n}-m.webp`;
const day = n => new Date(Date.now() - n * 864e5).toISOString();
const item = (o, i) => ({ id: `demo-${i}`, seller_id: 'seller', address: null, price_period: null, rooms: null, floor: null, floors_total: null, condition: null, status: 'active', created_at: day(i), updated_at: day(i), features: [], title_ru: null, description_ru: null, ...o });

const seed = () => ({
  me: null,
  users: [
    { id: 'seller', email: 'seller@demo.tj', full_name: 'Фурӯшандаи намунавӣ', phone: '+992000000001', seller_status: 'approved', seller_note: null, city: 'Ваҳдат', about: 'Демо-продавец', requested_at: day(9) },
    { id: 'wait', email: 'new@demo.tj', full_name: 'Довталаби намунавӣ', phone: '+992000000002', seller_status: 'pending', seller_note: null, city: 'Душанбе', about: 'Мехоҳам квартираҳои худро ба иҷора диҳам: ду квартира дар маркази шаҳр.', requested_at: day(0) },
  ],
  listings: [
    { deal: 'sale', kind: 'apartment', title: 'Квартираи 2-хонагӣ дар хиёбони Сомониён', title_ru: '2-комнатная квартира на проспекте Сомониён', description_ru: 'Демо-объект. Светлая квартира в новом доме, две отдельные комнаты, большая кухня. Рядом школа и рынок.', features: ['balcony', 'lift', 'school', 'market', 'docs'], description: 'Объекти намунавӣ. Квартираи равшан дар бинои нав, ду ҳуҷраи алоҳида, ошхонаи калон. Дар наздикӣ мактаб ва бозор.', city: 'Ваҳдат', address: 'хиёбони Сомониён', price: 42500, currency: 'USD', rooms: 2, area: 65, floor: 9, floors_total: 16, condition: 'new', photos: ['day-2', 'corridor', 'corridor-door', 'lobby', 'day-3'].map(img) },
    { deal: 'rent', kind: 'apartment', title: 'Иҷораи квартираи 1-хонагӣ', title_ru: 'Аренда 1-комнатной квартиры', description_ru: 'Демо-объект. Квартира для долгосрочной аренды, с ремонтом и мебелью. Чистый подъезд, работает лифт.', description: 'Объекти намунавӣ. Квартира барои иҷораи дарозмуддат, бо таъмир ва мебел. Даромадгоҳи тоза, лифт кор мекунад.', city: 'Душанбе', address: 'ноҳияи Сино', price: 2800, currency: 'TJS', price_period: 'month', rooms: 1, area: 50, floor: 4, floors_total: 12, condition: 'renovated', photos: ['lobby', 'corridor-door', 'corridor'].map(img) },
    { deal: 'rent', kind: 'commercial', title: 'Бинои тиҷоратӣ дар ошёнаи якум', description: 'Объекти намунавӣ. Ҷой барои мағоза ё офис, тирезаҳои калон, даромади алоҳида аз кӯча.', city: 'Ваҳдат', price: 900, currency: 'USD', price_period: 'month', area: 120, floor: 1, floors_total: 16, condition: 'shell', photos: ['retail', 'mall', 'mall-2'].map(img) },
    { deal: 'sale', kind: 'apartment', title: 'Квартираи калон бо манзараи кӯҳҳо', description: 'Объекти намунавӣ. Ошёнаи боло, тирезаҳои панорамӣ. Метавон ба сехонагӣ табдил дод.', city: 'Ваҳдат', price: 53100, currency: 'USD', rooms: 3, area: 90, floor: 16, floors_total: 16, condition: 'new', photos: ['detail', 'day', 'night', 'night-angle'].map(img) },
    { deal: 'sale', kind: 'commercial', title: 'Офиси тайёр бо мебел', description: 'Объекти намунавӣ. Офис бо таъмири замонавӣ, минтақаи мунтазирӣ ва мебели нарм.', city: 'Хуҷанд', price: 610000, currency: 'TJS', area: 74, floor: 2, floors_total: 5, condition: 'renovated', photos: ['office', 'office-2'].map(img) },
  ].map(item),
});

export async function createApi() {
  let s = (await idb('readonly', st => st.get('state')).catch(() => null)) || seed();
  let notify = () => {};
  const save = () => idb('readwrite', st => st.put(s, 'state'));
  const wait = () => new Promise(r => setTimeout(r, 180));
  const tjs = l => l.price * (l.currency === 'USD' ? RATE : 1);
  const U = id => s.users.find(u => u.id === id);
  const user = () => {
    const u = U(s.me);
    return u ? { id: u.id, email: u.email, admin: u.email.startsWith('admin@'), profile: { ...u } } : null;
  };
  const shown = l => l.status === 'active' && U(l.seller_id)?.seller_status === 'approved' && U(l.seller_id)?.phone;
  const login = async (email, extra) => {
    let u = s.users.find(x => x.email === email);
    if (!u) s.users.push(u = { id: crypto.randomUUID(), email, full_name: '', phone: null, seller_status: 'none', seller_note: null, ...extra });
    s.me = u.id; await save(); notify(user(), 'SIGNED_IN');
  };

  return {
    demo: true,
    pageSize: 24,
    start: async cb => { notify = cb; return user(); },
    reloadUser: async () => user(),
    signUp: async ({ email, name, phone }) => {
      if (s.users.some(u => u.email === email)) throw new Error('User already registered');
      await login(email, { full_name: name, phone }); return { needConfirm: false };
    },
    signIn: async ({ email }) => { if (!s.users.some(u => u.email === email) && !email.startsWith('admin@')) throw new Error('Invalid login credentials'); await login(email, { full_name: 'Admin', phone: '+992000000000' }); },
    google: () => login('google-user@demo.tj', { full_name: 'Google User' }),
    signOut: async () => { s.me = null; await save(); notify(null, 'SIGNED_OUT'); },
    forgot: wait, setPassword: wait,
    saveProfile: async (id, { name, phone }) => { Object.assign(U(id), { full_name: name, phone }); await save(); },

    async search(f, offset = 0, limit = 24) {
      await wait();
      const k = f.currency === 'USD' ? RATE : 1;
      const words = plain(f.q).split(/\s+/).filter(Boolean);
      const r = s.listings.filter(l => shown(l) && (!f.deal || l.deal === f.deal) && (!f.kind || l.kind === f.kind) && (!f.city || l.city === f.city)
        && (!f.condition || l.condition === f.condition) && (!f.rooms?.length || f.rooms.includes(Math.min(l.rooms, 4)))
        && (!f.areaMin || l.area >= f.areaMin) && (!f.areaMax || l.area <= f.areaMax)
        && (!f.priceMin || tjs(l) >= f.priceMin * k) && (!f.priceMax || tjs(l) <= f.priceMax * k)
        && words.every(w => plain(`${l.title} ${l.title_ru || ''} ${l.description} ${l.description_ru || ''} ${l.city} ${l.address || ''}`).includes(w)));
      const by = { cheap: (a, b) => tjs(a) - tjs(b), costly: (a, b) => tjs(b) - tjs(a), area: (a, b) => b.area - a.area }[f.sort] || ((a, b) => b.created_at.localeCompare(a.created_at));
      return { rows: r.sort(by).slice(offset, offset + limit), total: r.length };
    },
    async get(id) {
      const l = s.listings.find(x => x.id === id), me = user();
      if (!l || !(shown(l) || l.seller_id === me?.id || me?.admin)) return null;
      const u = U(l.seller_id);
      return { ...l, seller_name: u.full_name, seller_phone: u.phone };
    },
    mine: async uid => s.listings.filter(l => l.seller_id === uid).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    photo: p => p, thumb: p => p,
    upload: (uid, { full }) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(full); }),
    dropPhotos: async () => {},
    async save(row, id) {
      if (U(s.me)?.seller_status !== 'approved') throw new Error('row-level security');
      if (row.photos.length > 20) throw new Error('photos_count');
      const now = new Date().toISOString(), mine = s.listings.filter(l => l.seller_id === s.me), admin = U(s.me).email.startsWith('admin@');
      if (!id && !admin && mine.length >= 50) throw new Error('too_many_listings');
      if (!id && !admin && mine.filter(l => Date.now() - new Date(l.created_at) < 864e5).length >= 10) throw new Error('too_fast');
      if (id) Object.assign(s.listings.find(l => l.id === id), row, { updated_at: now });
      else s.listings.push({ id: id = crypto.randomUUID(), seller_id: s.me, status: 'active', created_at: now, updated_at: now, ...row });
      await save(); return id;
    },
    setStatus: async (id, status) => { s.listings.find(l => l.id === id).status = status; await save(); },
    remove: async it => { s.listings = s.listings.filter(l => l.id !== it.id); await save(); },
    requestSeller: async (city, about) => { Object.assign(U(s.me), { seller_status: 'pending', city, about, requested_at: new Date().toISOString() }); await save(); },
    people: async () => s.users.filter(u => u.seller_status !== 'none').map(u => ({ ...u, listings: s.listings.filter(l => l.seller_id === u.id).length })),
    setSeller: async (id, status, note) => { Object.assign(U(id), { seller_status: status, seller_note: note || null }); await save(); },
    allListings: async (offset = 0, n = 50) => [...s.listings].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(offset, offset + n),
  };
}

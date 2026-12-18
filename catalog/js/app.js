// Каталог недвижимости: страницы, формы, действия.
import { mode } from './config.js';
import { t, getLang, setLang, CITIES, cityName, splitCity, featGroups, autoTitle, autoText, ago, longDate, titleOf, textOf } from './i18n.js?v=3';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
// «42 500», «42500», «65,5», «1.250.000» → число; пусто → null; ерунда → NaN
function parseNum(v) {
  const s = String(v ?? '').replace(/\s/g, '');
  if (!s) return null;
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));   // разделители тысяч
  return /^-?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN;
}
const view = $('#view');
const KINDS = ['apartment', 'house', 'commercial', 'land', 'garage'];
const CONDS = ['new', 'renovated', 'normal', 'shell'];
const HAS_ROOMS = ['apartment', 'house'], HAS_FLOOR = ['apartment', 'commercial'], NO_COND = ['land', 'garage'];
const MAX_PHOTOS = 20, MAX_PRICE = 1e11, MAX_AREA = 1e6;
const ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|demo-\d+)$/i;
const motion = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', chat: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>', photo: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10.5" r="1.8"/><path d="M4 18l5.5-5 4 3.5L16 14l4.5 4"/>', user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
};
const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

let api, me = null, seq = 0;

/* ---------------- мелочи ---------------- */
function toast(text, bad) {
  const el = document.createElement('div');
  el.className = 'toast' + (bad ? ' toast--bad' : '');
  el.setAttribute('role', bad ? 'alert' : 'status');
  el.textContent = text;
  // открытый dialog лежит поверх страницы, поэтому сообщение показываем внутри него
  ($$('dialog[open]').pop() || document.body).append(el);
  setTimeout(() => el.remove(), 4500);
}
function errText(e) {
  const m = `${e?.code || ''} ${e?.message || e}`;
  const map = [[/Invalid login/i, 'eLogin'], [/already registered|user_already_exists/i, 'eExists'], [/not confirmed/i, 'eConfirm'], [/too_soon/, 'eSoon'], [/too_many_listings/, 'eTooMany'], [/too_fast/, 'eTooFast'], [/phone_required/, 'ePhoneReq'], [/photos_count/, 'photosHint'], [/bad_photo_path/, 'eImg'],
    [/same_password|should be different/i, 'eSamePass'], [/otp_expired|expired|invalid.*(link|token)|flow_state/i, 'eLink'], [/maximum allowed size|too large|413/i, 'eBig'],
    [/rate limit|too many|security purposes/i, 'eRate'], [/Password should|weak_password/i, 'passHint'], [/profile_incomplete/, 'eProfile'], [/row-level|forbidden|permission|not_allowed|only_admin|PGRST116/i, 'eAccess'], [/fetch|network/i, 'eNet']];
  console.error(e);
  return t((map.find(([r]) => r.test(m)) || [])[1] || 'eGeneric');
}
// блокирует кнопку на время запроса, показывает ошибку
async function busy(btn, fn) {
  if (btn?.disabled) return;
  if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
  try { return await fn(); } catch (e) { toast(errText(e), true); } finally { if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); } }
}
function normPhone(v) {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9) d = '992' + d;                        // местный номер без кода страны
  return /^[0-9]{11,15}$/.test(d) ? '+' + d : null;
}
const fmtPhone = p => p?.replace(/^\+992(\d{3})(\d{2})(\d{2})(\d{2})$/, '+992 $1 $2 $3 $4') || '';
const money = l => `${l.currency === 'USD' ? '$' : ''}${num(l.price)}${l.currency === 'TJS' ? ' ' + t('cur') : ''}${l.price_period ? `<small> / ${t(l.price_period)}</small>` : ''}`;
const facts = l => [l.rooms && `${l.rooms} ${t('roomsN')}`, `${num(l.area)} м²`, l.floor != null && `${l.floor}${l.floors_total ? '/' + l.floors_total : ''} ${t('floorN')}`].filter(Boolean);
const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === (cur ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
const radios = (name, list, cur, cls = 'seg', label = '') => `<div class="${cls}" role="radiogroup" ${label ? `aria-label="${esc(label)}"` : ''}>${list.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(v) === String(cur ?? '') ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
const when = d => `<time datetime="${esc(d)}">${ago(d)}</time>`;
const crumbs = (extra = '') => `<nav class="crumbs"><a class="link back" href="#/">${ico('left')}${t('toCatalog')}</a>${extra}</nav>`;
const listSk = n => `<div class="narrow narrow--w">${'<div class="sk sk--row"></div>'.repeat(n)}</div>`;

/* ---------------- карусель: родной свайп (scroll-snap) + стрелки на ПК ---------------- */
// В карточке сразу грузится только обложка, остальные фото — когда человек начал листать
function carousel(photos, { href, big, alt, sizes = '(max-width:1000px) 100vw, 62vw' }) {
  const imgs = photos.map((p, i) => {
    const src = big ? api.photo(p) : api.thumb(p);
    const im = href && i ? `<img data-src="${esc(src)}" alt="" decoding="async" draggable="false">`
      : `<img src="${esc(src)}" ${big ? `srcset="${esc(api.thumb(p))} 640w, ${esc(api.photo(p))} 1600w" sizes="${sizes}"` : ''} alt="${i ? '' : esc(alt)}" ${i ? 'loading="lazy"' : ''} decoding="async" draggable="false">`;
    return href ? `<a class="car__s" href="${href}" ${i ? 'tabindex="-1"' : ''}>${im}</a>` : `<button class="car__s" type="button" data-act="zoom" data-i="${i}" ${i ? 'tabindex="-1"' : ''} aria-label="${t('photo')} ${i + 1} / ${photos.length}">${im}</button>`;
  }).join('');
  const many = photos.length > 1;
  return `<div class="car"><div class="car__t">${imgs}</div>${many ? `
    <button class="car__a car__a--l" type="button" data-act="slide" data-d="-1" aria-label="${t('prev')}" hidden>${ico('left')}</button>
    <button class="car__a car__a--r" type="button" data-act="slide" data-d="1" aria-label="${t('next')}">${ico('right')}</button>
    <span class="car__n"><b>1</b>/${photos.length}</span>` : ''}</div>`;
}
const wake = car => $$('img[data-src]', car).forEach(i => { i.src = i.dataset.src; i.removeAttribute('data-src'); });
const slideTo = (car, i, smooth = true) => { wake(car); const tr = $('.car__t', car); tr.scrollTo({ left: i * tr.clientWidth, behavior: smooth ? motion() : 'instant' }); };
const slideAt = car => { const tr = $('.car__t', car); return Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)); };
document.addEventListener('pointerover', e => { const c = e.target.closest?.('.card .car'); if (c) wake(c); });
document.addEventListener('scroll', e => {
  const car = e.target.classList?.contains('car__t') && e.target.parentElement;
  if (!car) return;
  wake(car);
  const i = slideAt(car), n = e.target.children.length;
  const b = $('.car__n b', car); if (b) b.textContent = i + 1;
  const [l, r] = $$('.car__a', car); if (l) { l.hidden = i === 0; r.hidden = i === n - 1; }
  if (car.parentElement.id === 'gal') $$('#thumbs button').forEach((x, k) => {
    x.classList.toggle('is-on', k === i);
    if (k === i) x.parentElement.scrollTo({ left: x.offsetLeft - x.parentElement.clientWidth / 2 + 40, behavior: motion() });
  });
}, true);

/* ---------------- шапка ---------------- */
function drawHead() {
  const link = (h, k) => `<a href="#${h}">${t(k)}</a>`;
  const seller = me?.admin || me?.profile.seller_status === 'approved';
  $('#head').innerHTML = `
    <div class="brand"><a class="brand__mark" href="../" aria-label="${t('home')}"><img src="../assets/logo/mark-small-gold.svg" alt="" width="34" height="35"></a><a class="brand__txt" href="#/"><b><i>Юсуф</i> Бунёдкор</b><small>${t('catalog')}</small></a></div>
    <div class="head__r">
      <div class="lang" role="group" aria-label="${t('langLbl')}">${[['tg', 'TJ', 'Тоҷикӣ'], ['ru', 'RU', 'Русский']].map(([l, n, full]) => `<button data-act="lang" data-l="${l}" lang="${l}" aria-label="${full}" aria-pressed="${getLang() === l}">${n}</button>`).join('')}</div>
      ${mode === 'off' ? '' : `<a class="btn btn--accent btn--sm head__add" href="#/new" aria-label="${t('add')}">${ico('plus')}<span>${t('add')}</span></a>
      ${me ? `<details class="acc"><summary aria-label="${t('profile')}">${esc((me.profile.full_name || me.email)[0].toUpperCase())}</summary><div class="acc__m">
          <p><b>${esc(me.profile.full_name || '—')}</b><small>${esc(me.email)}</small></p>
          ${link('/', 'catalog')}${me.admin ? link('/admin', 'admin') : ''}${seller ? link('/my', 'my') : link('/seller', 'becomeSeller')}
          <button data-act="profile">${t('profile')}</button><button data-act="logout">${t('signOut')}</button></div></details>`
        : `<button class="btn btn--line btn--sm head__in" data-act="login" aria-label="${t('signIn')}">${ico('user')}<span>${t('signIn')}</span></button>`}`}
    </div>`;
  $('#demo').hidden = !api?.demo; $('#demo').textContent = t('demo');
}

/* ---------------- каталог и фильтр ---------------- */
const FKEYS = ['q', 'deal', 'kind', 'city', 'condition', 'currency', 'sort', 'priceMin', 'priceMax', 'areaMin', 'areaMax'];
function readFilter(qs) {
  const p = new URLSearchParams(qs), f = {};
  FKEYS.forEach(k => { const v = p.get(k)?.trim(); if (v) f[k] = /Min|Max/.test(k) ? Math.max(0, parseNum(v) || 0) : v; });
  f.rooms = (p.get('rooms') || '').split(',').map(Number).filter(n => n >= 1 && n <= 4);
  return f;
}
function filterQs(f) {
  const p = new URLSearchParams();
  FKEYS.forEach(k => f[k] && p.set(k, f[k]));
  if (f.rooms?.length) p.set('rooms', f.rooms.join(','));
  if (!f.priceMin && !f.priceMax) p.delete('currency');
  return p.toString();
}
const countFilters = f => [f.kind, f.city, f.condition, f.rooms?.length, f.priceMin || f.priceMax, f.areaMin || f.areaMax].filter(Boolean).length;
let filter = { rooms: [] };
// последняя выдача: «назад» с объекта возвращает тот же список и то же место
let cache = null, keepY = 0;

const card = l => { const title = titleOf(l); return `<article class="card">${carousel(l.photos, { href: `#/item/${l.id}`, alt: title })}<span class="tag tag--${l.deal}">${t(l.deal)}</span>
  <a class="card__b" href="#/item/${l.id}"><b class="card__p">${money(l)}</b><h3>${esc(title)}</h3><p class="card__d">${esc(textOf(l))}</p>
  <span class="card__f">${facts(l).map(x => `<i>${x}</i>`).join('')}</span><span class="card__c">${ico('pin')}<span>${esc(cityName(l.city))}</span>${when(l.created_at)}</span></a></article>`; };
const skeleton = '<div class="card card--sk" aria-hidden="true"><div></div><p></p><p></p></div>'.repeat(6);
const emptyBox = (h, p, extra = '') => `<div class="empty"><h2>${h}</h2>${p ? `<p>${p}</p>` : ''}${extra}</div>`;

function pageCatalog(qs) {
  filter = readFilter(qs);
  const f = filter, active = countFilters(f) || f.q || f.deal;
  const range = (k, label) => `<div class="pair"><input name="${k}Min" type="text" inputmode="decimal" autocomplete="off" placeholder="${t('from')}" aria-label="${label} ${t('from')}" value="${f[k + 'Min'] || ''}"><input name="${k}Max" type="text" inputmode="decimal" autocomplete="off" placeholder="${t('to')}" aria-label="${label} ${t('to')}" value="${f[k + 'Max'] || ''}"></div>`;
  view.innerHTML = `
    <div class="hero ${active ? 'hero--s' : ''}"><img src="../assets/img/night-m.webp" srcset="../assets/img/night-t.webp 480w, ../assets/img/night-m.webp 960w, ../assets/img/night.webp 2000w" sizes="100vw" alt="" fetchpriority="high"><p class="eyebrow">${t('heroTop')}</p><h1>${t('h1').replace(' ', ' <em>')}</em></h1><p>${t('h1sub')}</p></div>
    <form id="filter" class="cat" novalidate role="search">
      <div class="bar">
        ${radios('deal', [['', t('all')], ['sale', t('sale')], ['rent', t('rent')]], f.deal, 'seg', t('deal'))}
        <label class="search">${ico('search')}<input name="q" type="search" enterkeyhint="search" placeholder="${t('searchPh')}" aria-label="${t('searchPh')}" value="${esc(f.q)}"></label>
        <button class="btn btn--line bar__f" type="button" data-act="sheet" aria-controls="side" aria-expanded="false" aria-label="${t('filters')}">${ico('filter')}<span>${t('filters')}</span><b id="fCount"></b></button>
      </div>
      <aside class="side" id="side" aria-label="${t('filters')}">
        <div class="side__h"><h2>${t('filters')}</h2><button type="button" class="link" data-act="reset">${t('reset')}</button><button type="button" class="round side__x" data-act="sheet" aria-label="${t('close')}">${ico('x')}</button></div>
        <fieldset><legend>${t('kind')}</legend>${radios('kind', [['', t('all')], ...KINDS.map(k => [k, t(k)])], f.kind, 'chips')}</fieldset>
        <fieldset><legend>${t('city')}</legend><select name="city" aria-label="${t('city')}">${opt('', t('anyCity'), f.city)}${CITIES.map(c => opt(c[0], cityName(c[0]), f.city)).join('')}</select></fieldset>
        <fieldset><legend>${t('rooms')}</legend><div class="chips">${[1, 2, 3, 4].map(n => `<label><input type="checkbox" name="rooms" value="${n}" ${f.rooms.includes(n) ? 'checked' : ''}><span>${n}${n === 4 ? '+' : ''}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>${t('price')}</legend>${radios('currency', [['TJS', t('som')], ['USD', '$']], f.currency || 'TJS', 'seg seg--s', t('currency'))}${range('price', t('price'))}</fieldset>
        <fieldset><legend>${t('area')}</legend>${range('area', t('area'))}</fieldset>
        <fieldset><legend>${t('condition')}</legend><select name="condition" aria-label="${t('condition')}">${opt('', t('any'), f.condition)}${CONDS.map(c => opt(c, t(c), f.condition)).join('')}</select></fieldset>
        <button class="btn btn--accent side__go" type="button" data-act="sheet">${t('show')}</button>
      </aside>
      <section class="res" aria-label="${t('found')}"><div class="res__h"><p id="total" aria-live="polite"></p><select name="sort" aria-label="${t('sort')}">${[['', 'sNew'], ['cheap', 'sCheap'], ['costly', 'sCostly'], ['area', 'sArea']].map(([v, k]) => opt(v, t(k), f.sort)).join('')}</select></div>
        <div class="grid" id="grid"></div><div id="more"></div></section>
    </form>`;
  const form = $('#filter');
  let timer;
  const apply = () => {
    if (!form.isConnected) return;                            // человек уже ушёл со страницы
    const d = new FormData(form);
    filter = readFilter(new URLSearchParams([...FKEYS.map(k => [k, d.get(k) || '']), ['rooms', d.getAll('rooms').join(',')]]));
    const s = filterQs(filter);
    history.replaceState(history.state, '', '#/' + (s ? '?' + s : ''));
    load();
  };
  form.addEventListener('input', e => {
    if (e.target.inputMode === 'decimal') { const clean = e.target.value.replace(/[^\d.,\s]/g, ''); if (clean !== e.target.value) e.target.value = clean; }
    clearTimeout(timer); timer = setTimeout(apply, /text|search/.test(e.target.type) ? 400 : 0);
  });
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(timer); apply(); document.activeElement?.blur(); });
  const key = filterQs(filter);
  if (cache?.key === key && Date.now() - cache.at < 6e5) { $('#fCount').textContent = countFilters(filter) || ''; paint(cache.rows, cache.total, 0, cache.rows.length); keepY = cache.y || 0; }
  else load();
}
function paint(rows, total, offset, shown = offset + rows.length) {
  const grid = $('#grid');
  $('#total').textContent = `${t('found')}: ${num(total)}`;
  $('.side__go').textContent = total ? `${t('show')} (${num(total)})` : t('show');
  if (!offset) grid.innerHTML = '';
  grid.insertAdjacentHTML('beforeend', rows.map(card).join(''));
  grid.removeAttribute('aria-busy');
  if (!total) grid.innerHTML = emptyBox(t('empty'), t('emptySub'), `<button class="btn btn--line" type="button" data-act="reset">${t('reset')}</button>`);
  $('#more').innerHTML = shown < total && rows.length ? `<button class="btn btn--line" type="button" data-act="more" data-n="${shown}">${t('more')}</button>` : '';
}
async function load(offset = 0) {
  const grid = $('#grid');
  if (!grid) return;
  const my = ++seq, key = filterQs(filter), f = { ...filter };
  if (!f.city && f.q) { const s = splitCity(f.q); if (s.city) { f.city = s.city; f.q = s.q; } }   // «квартира Вахдат» → город + слово
  $('#fCount').textContent = countFilters(filter) || '';
  if (!offset) { grid.innerHTML = skeleton; grid.setAttribute('aria-busy', 'true'); $('#more').innerHTML = ''; }
  try {
    const { rows, total } = await api.search(f, offset);
    if (my !== seq || !grid.isConnected) return;              // пришёл ответ на старый фильтр
    paint(rows, total, offset);
    cache = offset && cache?.key === key ? { ...cache, rows: [...cache.rows, ...rows], total } : { key, rows, total, at: Date.now() };
  } catch (e) {
    if (my !== seq || !grid.isConnected) return;
    const again = `<button class="btn btn--line" type="button" data-act="${offset ? 'more' : 'retry'}" data-n="${offset}">${t('retry')}</button>`;
    if (offset) $('#more').innerHTML = `<p class="hint" role="alert">${errText(e)}</p>${again}`;   // уже показанное не стираем
    else { grid.removeAttribute('aria-busy'); grid.innerHTML = emptyBox(errText(e), '', again); }
  }
}
function sheet(open) {
  document.body.classList.toggle('sheet', open);
  const btn = $('.bar__f'); if (!btn) return;
  btn.setAttribute('aria-expanded', open);
  ['#head', '.bar', '.res'].forEach(s => { const el = $(s); if (el) el.inert = open; });
  if (open) $('#side .side__x').focus(); else if (getComputedStyle(btn).display !== 'none') { $('.bar').scrollIntoView({ block: 'start', behavior: motion() }); btn.focus({ preventScroll: true }); }
}

/* ---------------- объект ---------------- */
const notFound = () => { view.innerHTML = emptyBox(t('notFound'), t('notFoundSub'), `<a class="btn btn--accent" href="#/">${t('toCatalog')}</a>`); };
async function pageItem(id) {
  const my = ++seq;
  view.innerHTML = `<div class="item"><div class="item__sk sk"></div></div>`;
  if (!ID.test(id)) return notFound();
  let l;
  try { l = await api.get(id); } catch (e) { if (my === seq) view.innerHTML = emptyBox(errText(e), '', `<button class="btn btn--line" data-act="reload">${t('retry')}</button>`); return; }
  if (my !== seq) return;
  if (!l) return notFound();
  const title = titleOf(l), url = location.href, row = (k, v) => (v || v === 0 ? `<div><dt>${t(k)}</dt><dd>${v}</dd></div>` : '');
  const tel = esc(l.seller_phone), wa = `https://wa.me/${esc((l.seller_phone || '').slice(1))}?text=${encodeURIComponent(`${t('waText')} ${title}\n${url}`)}`;
  const upd = l.updated_at && new Date(l.updated_at) - new Date(l.created_at) > 864e5 ? ` · ${t('updOn').replace('{d}', longDate(l.updated_at))}` : '';
  document.title = `${title} · ${t('catalog')}`;
  view.innerHTML = `<div class="item">
    <nav class="crumbs">${pos > 0 ? `<button class="link back" data-act="back">${ico('left')}${t('back')}</button>` : ''}<a class="link ${pos > 0 ? '' : 'back'}" href="#/">${pos > 0 ? '' : ico('left')}${t('toCatalog')}</a></nav>
    <div class="item__g"><div>
      <div id="gal">${carousel(l.photos, { big: true, alt: title })}</div>
      ${l.photos.length > 1 ? `<div class="thumbs" id="thumbs">${l.photos.map((p, i) => `<button type="button" data-act="thumb" data-i="${i}" class="${i ? '' : 'is-on'}" aria-label="${t('photo')} ${i + 1}"><img src="${esc(api.thumb(p))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <aside class="buy"><span class="tag tag--${l.deal}">${t(l.deal)}</span>${l.status !== 'active' ? `<span class="tag">${t(l.status)}</span>` : ''}
      <h1>${esc(title)}</h1><p class="card__c">${ico('pin')}<span>${esc(cityName(l.city))}${l.address ? ', ' + esc(l.address) : ''}</span></p>
      <p class="buy__p">${money(l)}</p>
      <p class="buy__d">${ico('clock')}<span>${t('pubOn').replace('{d}', `<time datetime="${esc(l.created_at)}">${longDate(l.created_at)}</time>`)}${upd}</span></p>
      <div class="buy__s"><span class="ava" aria-hidden="true">${esc((l.seller_name || '?')[0].toUpperCase())}</span><div><small>${t('seller')}</small><b>${esc(l.seller_name)}</b></div></div>
      <div class="buy__n"><a href="tel:${tel}">${esc(fmtPhone(l.seller_phone))}</a><button class="round" data-act="copy" data-v="${tel}" aria-label="${t('copy')}">${ico('copy')}</button></div>
      <a class="btn btn--accent" href="tel:${tel}">${ico('phone')}${t('call')}</a>
      <a class="btn btn--line" target="_blank" rel="noopener" href="${wa}">${ico('chat')}WhatsApp</a>
      <button class="btn btn--line" data-act="share">${ico('share')}${t('share')}</button>
      ${me?.id === l.seller_id ? `<a class="btn btn--line" href="#/edit/${l.id}">${t('edit')}</a>` : ''}
      <p class="hint">${t('safe')}</p></aside>
    <section class="item__t"><h2>${t('details')}</h2><dl>
      ${row('kind', t(l.kind))}${row('rooms', l.rooms)}${row('area', num(l.area))}${row('floor', l.floor != null && `${l.floor}${l.floors_total ? ' / ' + l.floors_total : ''}`)}${row('condition', l.condition && t(l.condition))}
      ${l.deal === 'sale' ? row('perM2', money({ price: Math.round(l.price / l.area), currency: l.currency })) : ''}</dl>
      ${l.features?.length ? `<h2>${t('feH')}</h2><ul class="feats">${l.features.map(x => `<li>${ico('check')}${esc(t('f_' + x))}</li>`).join('')}</ul>` : ''}
      <h2>${t('about')}</h2><p class="desc">${esc(textOf(l))}</p></section></div>
    <section class="sim" id="sim"></section>
    <div class="callbar"><a class="btn btn--accent" href="tel:${tel}">${ico('phone')}${t('call')}</a><a class="btn btn--line" target="_blank" rel="noopener" href="${wa}">${ico('chat')}WhatsApp</a></div></div>`;
  view.item = l;
  // похожие: тот же тип и сделка в том же городе
  if (l.status === 'active') api.search({ deal: l.deal, kind: l.kind, city: l.city }, 0, 5).then(({ rows }) => {
    const r = rows.filter(x => x.id !== l.id).slice(0, 4), box = $('#sim');
    if (r.length && box && view.item === l) box.innerHTML = `<h2>${t('similar')}</h2><div class="grid">${r.map(card).join('')}</div>`;
  }).catch(() => {});
}
function zoom(i) {
  const d = openDialog(`<div class="zoom" aria-label="${t('photos')}">${carousel(view.item.photos, { big: true, alt: titleOf(view.item), sizes: '100vw' })}<button class="round zoom__x" data-act="close" aria-label="${t('close')}">${ico('x')}</button></div>`, 'dlg--full');
  slideTo($('.car', d), i, false);
  d.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); slideTo($('.car', d), slideAt($('.car', d)) + k); } });
}

/* ---------------- окна ---------------- */
let dlgN = 0;
function openDialog(html, cls = '') {
  const d = document.createElement('dialog');
  d.className = 'dlg ' + cls; d.innerHTML = html;
  const h = $('h2', d); if (h) { h.id ||= 'dlg' + ++dlgN; d.setAttribute('aria-labelledby', h.id); }
  d.addEventListener('close', () => d.remove());
  let downOn = null;
  d.addEventListener('pointerdown', e => { downOn = e.target; });
  d.addEventListener('click', e => { if (e.target === d && downOn === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}
// при переходе закрываем окна, кроме «заполните профиль»
const closeAll = () => $$('dialog[open]:not(.dlg--keep)').forEach(d => d.close());
const dlgHead = h => `<div class="dlg__h"><h2>${h}</h2><button type="button" class="round" data-act="close" aria-label="${t('close')}">${ico('x')}</button></div>`;
const field = (name, label, attrs = '', hint = '') => `<label class="fld"><span>${label}</span><input name="${name}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}<em class="err" hidden></em></label>`;
// null — отмена, иначе текст причины (или '')
function ask(title, sub, okText, withReason, cancelText = t('cancel')) {
  return new Promise(res => {
    const d = openDialog(`<form>${dlgHead(title)}${sub ? `<p>${sub}</p>` : ''}${withReason ? `<textarea name="why" maxlength="500" rows="3" placeholder="${t('reasonPh')}" aria-label="${t('reason')}"></textarea>` : ''}<div class="row"><button type="button" class="btn btn--line" data-act="close">${cancelText}</button><button class="btn btn--bad">${okText}</button></div></form>`);
    let out = null;
    $('form', d).onsubmit = e => { e.preventDefault(); out = e.target.why?.value.trim() || ''; d.close(); };
    d.addEventListener('close', () => res(out));
  });
}
// rules: [имя поля, ключ ошибки или false]. Подсвечивает ошибки, возвращает true если их нет
function check(form, rules) {
  let first = null;
  const seen = new Set();
  for (const [name, key] of rules) {
    const el = form.elements[name], one = el.tagName ? el : el[0], box = one.closest('.fld'), em = $('.err', box);
    if (seen.has(box)) continue;                               // у поля уже есть ошибка
    em.id ||= 'err-' + name;
    if (key) {
      seen.add(box); em.textContent = t(key); em.hidden = false; box.classList.add('is-bad');
      one.setAttribute('aria-invalid', 'true'); one.setAttribute('aria-describedby', em.id); first ??= box;
    } else { em.hidden = true; box.classList.remove('is-bad'); one.removeAttribute('aria-invalid'); }
  }
  if (first) { first.scrollIntoView({ block: 'center', behavior: motion() }); $('input,textarea,select', first)?.focus({ preventScroll: true }); }
  return !first;
}
const clearErr = e => { const b = e.target.closest?.('.fld.is-bad'); if (b) { b.classList.remove('is-bad'); $('.err', b).hidden = true; $$('[aria-invalid]', b).forEach(x => x.removeAttribute('aria-invalid')); } };
document.addEventListener('input', clearErr);
const isMail = v => /^\S+@\S+\.\S+$/.test(v);

function auth(tab = 'in') {
  const d = $('dialog.dlg--auth') || openDialog('', 'dlg--auth');
  const mail = $('[name=email]', d)?.value || '';
  const em = field('email', t('email'), `type="email" autocomplete="email" inputmode="email" value="${esc(mail)}"`);
  const body = {
    in: em + field('password', t('password'), 'type="password" autocomplete="current-password"') + `<button type="button" class="link" data-act="auth" data-t="forgot">${t('forgot')}</button><button class="btn btn--accent">${t('signIn')}</button><p class="alt">${t('noAcc')} <button type="button" class="link" data-act="auth" data-t="up">${t('signUp')}</button></p>`,
    up: field('name', t('name'), 'autocomplete="name" maxlength="80"') + field('phone', t('phone'), 'type="tel" autocomplete="tel" placeholder="+992 900 12 34 56"', t('phoneHint')) + em + field('password', t('password'), 'type="password" autocomplete="new-password"', t('passHint')) + `<button class="btn btn--accent">${t('signUp')}</button><p class="alt">${t('haveAcc')} <button type="button" class="link" data-act="auth" data-t="in">${t('signIn')}</button></p>`,
    forgot: em + `<button class="btn btn--accent">${t('sendLink')}</button><p class="alt"><button type="button" class="link" data-act="auth" data-t="in">${t('back')}</button></p>`,
  }[tab];
  d.innerHTML = `<form novalidate>${dlgHead(t({ in: 'signIn', up: 'signUp', forgot: 'forgot' }[tab]))}
    ${tab === 'forgot' ? '' : `<button type="button" class="btn btn--google" data-act="google"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-2.7-.4-3.9H24v7.2h12c-.2 1.9-1.5 4.7-4.4 6.6l6.9 5.3c4-3.7 6.5-9.2 6.5-15.2z"/><path fill="#34A853" d="M24 46c5.9 0 10.8-1.9 14.5-5.3l-6.9-5.3c-1.8 1.300-4.300 2.200-7.600 2.200-5.800 0-10.600-3.800-12.400-9.100l-7.100 5.500C8.100 41.200 15.400 46 24 46z"/><path fill="#FBBC05" d="M11.600 28.500a13.600 13.600 0 0 1 0-9L4.500 14a22 22 0 0 0 0 20z"/><path fill="#EA4335" d="M24 10.400c4.100 0 6.900 1.800 8.400 3.300l6.200-6C34.800 4.100 29.900 2 24 2 15.400 2 8.100 6.800 4.500 14l7.100 5.500c1.800-5.300 6.600-9.100 12.400-9.100z"/></svg>${t('google')}</button><div class="or">${t('or')}</div>`}${body}</form>`;
  const h = $('h2', d); h.id ||= 'dlg' + ++dlgN; d.setAttribute('aria-labelledby', h.id);
  $('form', d).onsubmit = e => {
    e.preventDefault();
    const f = e.target, v = n => f.elements[n]?.value.trim() ?? '', phone = normPhone(v('phone')), password = f.elements.password?.value;
    const rules = [['email', !isMail(v('email')) && 'eMail']];
    if (tab !== 'forgot') rules.push(['password', password.length < (tab === 'up' ? 8 : 1) && (tab === 'up' ? 'passHint' : 'eReq')]);
    if (tab === 'up') rules.unshift(['name', v('name').length < 2 && 'eReq'], ['phone', !phone && 'ePhone']);
    if (!check(f, rules)) return;
    const email = v('email').toLowerCase();
    busy(e.submitter, async () => {
      if (tab === 'in') { await api.signIn({ email, password }); d.close(); return; }
      if (tab === 'up') { if (!(await api.signUp({ email, password, name: v('name'), phone })).needConfirm) { d.close(); return; } } else await api.forgot(email);
      d.innerHTML = `<div>${dlgHead(t('checkMail'))}<p>${t(tab === 'up' ? 'confirmSent' : 'resetSent')}</p><p><b>${esc(email)}</b></p></div>`;
    });
  };
  $('input', d)?.focus();
}
function editProfile() {
  if ($('dialog.dlg--prof')) return;
  const p = me.profile, must = !(p.phone && p.full_name);
  const d = openDialog(`<form novalidate>${dlgHead(t(must ? 'finish' : 'profile'))}${field('name', t('name'), `autocomplete="name" maxlength="80" value="${esc(p.full_name)}"`)}${field('phone', t('phone'), `type="tel" autocomplete="tel" placeholder="+992 900 12 34 56" value="${esc(fmtPhone(p.phone))}"`, t('phoneHint'))}<button class="btn btn--accent">${t('save')}</button></form>`, 'dlg--prof' + (must ? ' dlg--keep' : ''));
  $('form', d).onsubmit = e => {
    e.preventDefault();
    const f = e.target, name = f.elements.name.value.trim(), phone = normPhone(f.elements.phone.value);
    if (!check(f, [['name', name.length < 2 && 'eReq'], ['phone', !phone && 'ePhone']])) return;
    busy(e.submitter, async () => {
      await api.saveProfile(me.id, { name, phone });
      Object.assign(me.profile, { full_name: name, phone });   // форму объекта, если она открыта, не перерисовываем
      drawHead(); d.close(); toast(t('saved'));
      $$('[data-myphone]').forEach(x => { x.textContent = fmtPhone(phone); });
    });
  };
}
function newPassword() {
  const d = openDialog(`<form novalidate>${dlgHead(t('newPass'))}${field('password', t('newPass'), 'type="password" autocomplete="new-password"', t('passHint'))}<button class="btn btn--accent">${t('save')}</button></form>`, 'dlg--keep');
  $('form', d).onsubmit = e => {
    e.preventDefault(); const pw = e.target.elements.password.value;
    if (check(e.target, [['password', pw.length < 8 && 'passHint']])) busy(e.submitter, async () => { await api.setPassword(pw); d.close(); toast(t('saved')); });
  };
}

/* ---------------- доступ продавца ---------------- */
const needLogin = () => { view.innerHTML = `<div class="narrow">${crumbs()}${emptyBox(t('needLogin'), '', `<button class="btn btn--accent" data-act="login">${t('signIn')}</button>`)}</div>`; auth(); };
function pageSeller() {
  if (!me) return needLogin();
  const s = me.profile.seller_status, why = me.profile.seller_note ? `<p><b>${t('reason')}:</b> ${esc(me.profile.seller_note)}</p>` : '';
  if (s === 'approved' || me.admin) { location.replace('#/new'); return; }
  const status = { pending: ['stPending', 'stPendingSub'], banned: ['stBanned', 'stBannedSub'], rejected: ['stRejected', 'stRejectedSub'] }[s];
  view.innerHTML = `<div class="narrow">${crumbs()}<h1>${t('sellH')}</h1><p class="lead">${t('sellSub')}</p>
    ${status ? `<div class="state state--${s}"><h2>${t(status[0])}</h2><p>${t(status[1])}</p>${why}</div>` : ''}
    ${s === 'pending' || s === 'banned' ? '' : `<ul class="rules">${[1, 2, 3].map(n => `<li>${ico('check')}${t('rule' + n)}</li>`).join('')}</ul>
    <form id="req" class="panel" novalidate>
      <label class="fld"><span>${t('city')}</span><select name="city">${CITIES.map(c => opt(c[0], cityName(c[0]), 'Ваҳдат')).join('')}</select><em class="err" hidden></em></label>
      <div class="fld"><span id="whoL">${t('aboutYou')}</span><div class="chips" role="group" aria-labelledby="whoL">${[1, 2, 3, 4].map(n => `<label><input type="checkbox" name="who" value="${n}"><span>${t('who' + n)}</span></label>`).join('')}</div><em class="err" hidden></em></div>
      <label class="fld"><span>${t('whoMore')}</span><textarea name="about" rows="3" maxlength="800" placeholder="${t('aboutPh')}"></textarea></label>
      <button class="btn btn--accent">${t('send')}</button></form>`}</div>`;
  const f = $('#req'); if (!f) return;
  f.onsubmit = e => {
    e.preventDefault();
    if (!me.profile.phone || !me.profile.full_name) { toast(t('eProfile'), true); editProfile(); return; }
    // варианты пишем по-русски: заявку читает администратор, она же уходит ему письмом
    const picked = $$('[name=who]:checked', f).map(x => t('who' + x.value, 'ru')), more = f.about.value.trim();
    const about = [picked.join('; '), more].filter(Boolean).join('\n');
    if (check(f, [['who', about.length < 10 && 'eWho']])) busy(e.submitter, async () => { await api.requestSeller(f.city.value, about); me = await api.reloadUser(); drawHead(); pageSeller(); scrollTo(0, 0); });
  };
}

/* ---------------- создание и правка объекта ---------------- */
// сжимаем в браузере: 1600px для просмотра + 640px для каталога
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const make = async max => {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = (type, q) => new Promise(r => c.toBlob(r, type, q));
    const w = await blob('image/webp', .82);
    return w?.type === 'image/webp' ? w : blob('image/jpeg', .84);   // Safari не умеет сохранять webp
  };
  const full = await make(1600), small = await make(640); bmp.close();
  if (!full || !small) throw new Error('image');
  return { full, small, ext: full.type === 'image/webp' ? 'webp' : 'jpg' };
}
// Открытая форма объекта. formState (job) живёт, пока человек не ушёл с формы: при смене языка форма
// перерисовывается с тем же job (фото, удобства, текст), при уходе лишние загруженные фото удаляются.
let formState = null;
const formOpen = () => Boolean(formState && $('#obj') && view.contains($('#obj')));
const len = s => [...(s || '')].length;                     // база считает символы, а не UTF-16
const isAutoT = l => Boolean(l.title_ru) && l.title === autoTitle(l, 'tg');
const isAutoD = l => Boolean(l.description_ru) && l.description === autoText(l, 'tg');
// «свой короткий текст + авто-текст»: возвращает свой кусок или null
const ownPart = l => { const a = '\n\n' + autoText(l, 'tg'); return l.description_ru && l.description?.endsWith(a) ? l.description.slice(0, -a.length) : null; };

async function pageForm(id, keep) {
  if (!me) return needLogin();
  const my = ++seq;
  if (!keep) view.innerHTML = `<div class="make">${'<div class="sk sk--panel"></div>'.repeat(3)}</div>`;
  if (me.profile.seller_status !== 'approved') {
    if (!me.admin) { location.replace('#/seller'); return; }
    await api.setSeller(me.id, 'approved'); me = await api.reloadUser(); drawHead();   // владельцу заявка самому себе не нужна
    if (my !== seq) return;
  }
  let l = { deal: 'sale', kind: 'apartment', city: 'Ваҳдат', currency: 'USD', photos: [], features: [] }, base = l, restored = false;
  const DRAFT = 'yb-draft-' + me.id;
  if (keep) ({ l, base } = keep);
  else if (id) {
    try { base = await api.get(id); } catch (e) { if (my === seq) view.innerHTML = emptyBox(errText(e), '', `<button class="btn btn--line" data-act="reload">${t('retry')}</button>`); return; }
    if (my !== seq) return;
    if (!base || base.seller_id !== me.id) { notFound(); return; }
    base.features ??= [];
    l = { ...base };
    const own = ownPart(base); if (own !== null) l.description = own;   // в поле — только свой текст, авто-часть допишется сама
  } else try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d) { l = { ...l, ...d, photos: [] }; restored = true; } } catch { /* нет доступа */ }
  const H = (n, k) => `<h2><i>0${n}</i>${t(k)}</h2>`;
  const n = (name, label, attrs = '', unit = '') => `<label class="fld"><span>${label}</span><span class="unit"><input name="${name}" type="text" inputmode="decimal" autocomplete="off" value="${l[name] != null && !Number.isNaN(l[name]) ? num(l[name]) : ''}" ${attrs}>${unit ? `<b>${unit}</b>` : ''}</span><em class="err" hidden></em></label>`;
  const roomList = [1, 2, 3, 4, 5, 6, 7, 8]; if (l.rooms > 8) roomList.push(l.rooms);
  view.innerHTML = `<div class="make">${crumbs(id ? `<a class="link" href="#/item/${id}">${t('toItem')}</a>` : '')}<h1>${t(id ? 'editH' : 'newH')}</h1>${id ? '' : `<p class="lead">${t('newSub')}</p>`}<form id="obj" novalidate>
    <section class="panel">${H(1, 'what')}<div class="fld"><span id="dealL">${t('deal')}</span>${radios('deal', [['sale', t('sale')], ['rent', t('rent')]], l.deal, 'seg', t('deal'))}</div>
      <div class="fld"><span>${t('kind')}</span>${radios('kind', KINDS.map(k => [k, t(k)]), l.kind, 'chips', t('kind'))}</div></section>
    <section class="panel">${H(2, 'photos')}<p class="hint">${t('photosHint')}</p>
      <div class="fld"><label class="drop" id="drop">${ico('photo')}<b class="drop__d">${t('drop')}</b><b class="drop__t">${t('dropTouch')}</b><input type="file" name="files" accept="image/*" multiple aria-label="${t('dropTouch')}"></label><em class="err" hidden></em></div><div class="ph" id="ph"></div></section>
    <section class="panel">${H(3, 'params')}
      <div class="fld" data-for="rooms"><span>${t('rooms')}</span>${radios('rooms', roomList.map(x => [x, x]), l.rooms, 'chips', t('rooms'))}<em class="err" hidden></em></div>
      <div class="cols">${n('area', t('area').replace(', м²', ''), 'placeholder="65"', 'м²')}<div class="pair pair--f" data-for="floor">${n('floor', t('floor'), 'placeholder="9"')}${n('floors_total', t('floorsTotal'), 'placeholder="16"')}</div></div>
      <div class="fld" data-for="cond"><span>${t('condition')}</span>${radios('condition', CONDS.map(c => [c, t(c)]), l.condition, 'chips', t('condition'))}</div></section>
    <section class="panel">${H(4, 'where')}<div class="cols"><label class="fld"><span>${t('city')}</span><select name="city">${CITIES.map(c => opt(c[0], cityName(c[0]), l.city)).join('')}</select></label>${field('address', t('address'), `maxlength="160" placeholder="${t('addressPh')}" value="${esc(l.address)}"`)}</div></section>
    <section class="panel">${H(5, 'price')}<div class="cols cols--p">${n('price', t('price'), 'placeholder="42 500"')}<div class="fld fld--end">${radios('currency', [['USD', '$'], ['TJS', t('som')]], l.currency, 'seg', t('currency'))}</div><div class="fld" data-for="rent"><span>${t('period')}</span>${radios('price_period', [['month', t('month')], ['day', t('day')]], l.price_period || 'month', 'seg', t('period'))}</div></div><p class="hint" id="perM"></p></section>
    <section class="panel">${H(6, 'feH')}<div id="feats" class="panel__f"></div></section>
    <section class="panel">${H(7, 'textH')}<p class="hint">${t('autoHint')}</p>
      ${field('title', t('title'), `maxlength="90" placeholder="${t('titlePh')}" value="${esc(l.title)}"`)}
      <div class="fld"><div class="fld__r"><label class="lbl" for="desc">${t('about')}</label><button type="button" class="link" id="redo">${t('autoDo')}</button></div><textarea id="desc" name="description" rows="11" maxlength="4000">${esc(l.description)}</textarea><small id="len"></small><em class="err" hidden></em></div>
      <p class="hint">${t('phoneShown')}: <b data-myphone>${esc(fmtPhone(me.profile.phone))}</b> <button type="button" class="link" data-act="profile">${t('change')}</button></p></section>
    <div class="pub"><p id="left" aria-live="polite"></p><button class="btn btn--accent">${t(id ? 'save' : 'publish')}</button></div></form>
    <aside class="prev" aria-hidden="true"><p class="eyebrow">${t('preview')}</p><div id="prev"></div><ul class="todo" id="todo"></ul></aside></div>`;
  const form = $('#obj'), box = $('#ph'), el = form.elements;
  const job = formState = keep || {
    id, base, hash: id ? '#/edit/' + id : '#/new',
    pics: l.photos.map(path => ({ path, url: api.thumb(path) })),   // {path} — уже в хранилище, {data} — новое, ещё не загружено
    feats: new Set(l.features),
    // текст составляется сам (сразу на двух языках), пока человек не начал писать своё
    auto: restored ? { title: l.autoT ?? true, description: l.autoD ?? true } : id ? { title: isAutoT(base), description: isAutoD(base) } : { title: true, description: true },
    shown: { title: l.title, description: l.description },   // что было в полях при открытии
    uploaded: [], pending: 0, dirty: false, saving: false, left: false,
  };
  const { pics, feats, auto } = job;
  job.keep = () => { job.l = { ...l, ...read().row }; return job; };

  const read = () => {
    const k = el.kind.value, on = { rooms: HAS_ROOMS.includes(k), floor: HAS_FLOOR.includes(k), cond: !NO_COND.includes(k), rent: el.deal.value === 'rent' };
    const v = x => el[x].value.trim(), nn = (x, use = true) => (use ? parseNum(v(x)) : null);
    const g = featGroups(k, v('deal')), allowed = [...g.feats, ...g.near, ...g.terms];
    return { on, row: {
      deal: v('deal'), kind: k, title: v('title'), description: v('description'), city: v('city'), address: v('address') || null, price: nn('price'), currency: v('currency'),
      price_period: on.rent ? v('price_period') : null, rooms: nn('rooms', on.rooms), area: nn('area'), floor: nn('floor', on.floor), floors_total: nn('floors_total', on.floor), condition: on.cond ? v('condition') || null : null,
      features: allowed.filter(x => feats.has(x)),
    } };
  };
  let shownFor = '';
  const sync = () => {
    const { on, row } = read(), ok = x => x > 0;
    $$('[data-for]', form).forEach(e => { e.hidden = !on[e.dataset.for]; });
    if (shownFor !== row.kind + row.deal) {
      shownFor = row.kind + row.deal;
      $('#feats').innerHTML = Object.entries(featGroups(row.kind, row.deal)).map(([g, list]) => `<div class="fld"><span id="fg-${g}">${t(g)}</span><div class="chips" role="group" aria-labelledby="fg-${g}">${list.map(x => `<label><input type="checkbox" data-feat="${x}" ${feats.has(x) ? 'checked' : ''}><span>${t('f_' + x)}</span></label>`).join('')}</div></div>`).join('');
    }
    if (auto.title) el.title.value = row.title = ok(row.area) ? autoTitle(row) : '';
    if (auto.description) el.description.value = row.description = ok(row.area) ? autoText(row) : '';
    $('#len').textContent = `${el.description.value.length} / 4000`;
    $('#perM').textContent = ok(row.price) && ok(row.area) && !on.rent ? `${t('perM2')}: ${money({ price: Math.round(row.price / row.area), currency: row.currency }).replace(/<[^>]+>/g, '')}` : '';
    const todo = [['photos', pics.length], ['params', ok(row.area) && (!on.rooms || row.rooms)], ['price', ok(row.price)], ['textH', row.title && row.description]];
    $('#todo').innerHTML = todo.map(([k, done]) => `<li class="${done ? 'is-ok' : ''}">${t(k)}</li>`).join('');
    const miss = todo.filter(x => !x[1]).map(x => t(x[0]).toLowerCase());
    $('#left').textContent = miss.length ? `${t('left')}: ${miss.join(', ')}` : t('ready');
    $('#prev').innerHTML = `<article class="card"><div class="card__img">${pics[0] ? `<img src="${esc(pics[0].url)}" alt="">` : ico('photo')}</div><span class="tag tag--${row.deal}">${t(row.deal)}</span><div class="card__b"><b class="card__p">${ok(row.price) ? money(row) : '—'}</b><h3>${esc(row.title || t('title'))}</h3><p class="card__d">${esc(row.description)}</p><span class="card__f">${(ok(row.area) ? facts(row) : []).map(x => `<i>${esc(x)}</i>`).join('')}</span><span class="card__c">${ico('pin')}<span>${esc(cityName(row.city))}</span><time>${t('today')}</time></span></div></article>`;
    if (!id && !job.left && form.isConnected) try { localStorage.setItem(DRAFT, JSON.stringify({ ...row, autoT: auto.title, autoD: auto.description })); } catch { /* нет доступа */ }
  };
  const draw = () => {
    box.innerHTML = pics.map((p, i) => `<figure draggable="true" data-i="${i}"><img src="${esc(p.url)}" alt="${t('photo')} ${i + 1}">${i ? '' : `<figcaption>${t('cover')}</figcaption>`}<div><button type="button" class="round" data-p="-1" ${i ? '' : 'disabled'} aria-label="${t('prev')}">${ico('left')}</button><button type="button" class="round" data-p="1" ${i < pics.length - 1 ? '' : 'disabled'} aria-label="${t('next')}">${ico('right')}</button><button type="button" class="round" data-p="0" aria-label="${t('del')}: ${t('photo')} ${i + 1}">${ico('x')}</button></div></figure>`).join('');
    sync();
  };
  job.draw = draw;                                            // после смены языка — рисует уже новая форма
  const move = (from, to) => { pics.splice(to, 0, pics.splice(from, 1)[0]); job.dirty = true; draw(); };
  const busyDrop = () => $('#drop')?.classList.toggle('is-busy', job.pending > 0);
  const addFiles = async files => {
    for (const f of files) {
      if (job.left) return;
      if (pics.length + job.pending >= MAX_PHOTOS) { toast(t('photosHint'), true); break; }
      job.pending++; busyDrop();
      try {
        const data = await shrink(f);
        if (job.left) return;                                   // человек ушёл с формы
        pics.push({ data, url: URL.createObjectURL(data.small) }); job.dirty = true;
        job.draw();
      } catch { toast(`${t('eImg')} ${f.name}`, true); } finally { job.pending--; busyDrop(); }
    }
    const b = $('#drop')?.closest('.fld'); if (pics.length && b) { b.classList.remove('is-bad'); $('.err', b).hidden = true; }
  };
  draw(); busyDrop();
  if (restored && l.area) toast(t('draft'));
  form.addEventListener('input', e => {
    const f = e.target;
    if (f.name === 'files') return;
    job.dirty = true;
    if (f.name in auto) auto[f.name] = !f.value.trim();       // стёрли всё — снова составляем сами
    if (f.dataset.feat) feats[f.checked ? 'add' : 'delete'](f.dataset.feat);
    if (f.inputMode === 'decimal') { const clean = f.value.replace(/[^\d.,\-\s]/g, ''); if (clean !== f.value) f.value = clean; }
    if (!auto[f.name]) sync();                                 // пустое поле заполним, когда из него выйдут
  });
  form.addEventListener('focusout', e => {
    if (e.target.name in auto) { sync(); return; }
    if (['price', 'area'].includes(e.target.name)) { const x = read().row[e.target.name]; if (x > 0) e.target.value = num(x); }
  });
  form.addEventListener('change', e => { if (e.target.name === 'files') { const files = [...e.target.files]; e.target.value = ''; addFiles(files); } });
  $('#redo').onclick = () => { auto.title = auto.description = true; job.dirty = true; sync(); };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const i = +b.closest('figure').dataset.i, d = +b.dataset.p;
    if (d) { move(i, i + d); return; }
    const [gone] = pics.splice(i, 1); if (gone.data) URL.revokeObjectURL(gone.url);
    job.dirty = true; draw();
  });
  let drag = null;
  box.addEventListener('dragstart', e => { drag = +e.target.closest('figure').dataset.i; });
  box.addEventListener('dragend', () => { drag = null; });
  form.addEventListener('dragover', e => { e.preventDefault(); $('#drop').classList.toggle('is-over', drag === null); });
  form.addEventListener('dragleave', () => $('#drop').classList.remove('is-over'));
  form.addEventListener('drop', e => {
    e.preventDefault(); $('#drop').classList.remove('is-over');
    const to = e.target.closest('#ph figure');
    if (drag !== null) { if (to) move(drag, +to.dataset.i); } else addFiles([...e.dataTransfer.files].filter(f => f.type.startsWith('image/')));
  });
  form.onsubmit = e => {
    e.preventDefault();
    if (job.pending) { toast(t('photosWait'), true); return; }
    if (!me.profile.phone || !me.profile.full_name) { toast(t('eProfile'), true); editProfile(); return; }
    const { on, row } = read();
    const need = (x, max) => (x === null ? 'eReq' : Number.isNaN(x) || x <= 0 || x > max ? 'eNum' : false);
    const int = (x, a, b) => x !== null && (Number.isNaN(x) || !Number.isInteger(x) || x < a || x > b) && 'eInt';
    const fl = int(row.floor, -3, 200) || (row.floor !== null && row.floors_total !== null && !int(row.floors_total, 1, 200) && row.floor > row.floors_total && 'eFloor');
    if (!check(form, [['files', !pics.length && 'ePhoto'], ['rooms', on.rooms && !row.rooms && 'eReq'], ['area', need(row.area, MAX_AREA)],
      ['floor', fl], ['floors_total', int(row.floors_total, 1, 200)], ['price', need(row.price, MAX_PRICE)]])) return;
    // авто-текст сохраняем на двух языках; свой текст — как есть. Короткий текст не ошибка: дополняем его сами
    // свой текст без изменений — русскую версию, если она была, сохраняем
    const same = k => !auto[k] && row[k] === job.shown[k] && base[k] === row[k] && base[k + '_ru'];
    if (auto.title || len(row.title) < 5) { row.title = autoTitle(row, 'tg'); row.title_ru = autoTitle(row, 'ru'); } else row.title_ru = same('title') ? base.title_ru : null;
    if (auto.description) { row.description = autoText(row, 'tg'); row.description_ru = autoText(row, 'ru'); }
    else if (len(row.description) < 20) { const own = row.description; row.description = [own, autoText(row, 'tg')].filter(Boolean).join('\n\n'); row.description_ru = [own, autoText(row, 'ru')].filter(Boolean).join('\n\n'); }
    else row.description_ru = same('description') ? base.description_ru : null;
    const btn = e.submitter || $('.pub button', form), label = btn.textContent, list = [...pics];
    form.classList.add('is-saving'); job.saving = true;
    const lock = $$('section', form); lock.forEach(x => { x.inert = true; });   // во время сохранения поля не меняются
    busy(btn, async () => {
      try {
        const fresh = list.filter(p => !p.path); let done = 0;
        for (const p of fresh) {
          btn.textContent = `${t('uploading')} ${++done}/${fresh.length}`;
          const path = await api.upload(me.id, p.data);
          job.uploaded.push(path);
          // ушли с формы во время загрузки: объект не сохраняем, загруженное убираем
          if (job.left) { api.dropPhotos(job.uploaded.splice(0)).catch(() => {}); return; }
          p.path = path;                                        // при сбое уже загруженные не грузим заново
        }
        row.photos = list.map(p => p.path);
        // с этого момента фото уже не «лишние»: даже при обрыве связи объект мог сохраниться
        const sent = job.uploaded.splice(0);
        let newId;
        // фото снова «лишние», только если база точно отказала; при обрыве связи объект мог сохраниться
        try { newId = await api.save(row, id); } catch (err) { if (err?.code || /too_|photos_count|bad_photo|row-level|permission/i.test(`${err?.message}`)) job.uploaded.push(...sent); throw err; }
        job.dirty = false; cache = null;
        try { localStorage.removeItem(DRAFT); } catch { /* нет доступа */ }
        await api.dropPhotos([...(base.photos || []), ...sent].filter(p => !row.photos.includes(p))).catch(() => {});
        list.forEach(p => p.data && URL.revokeObjectURL(p.url));
        toast(t(id ? 'saved' : 'published'));
        if (!job.left) location.replace('#/item/' + newId);
      } finally {
        job.saving = false; btn.textContent = label; form.classList.remove('is-saving'); lock.forEach(x => { x.inert = false; });
        if (job.left && job.uploaded.length) api.dropPhotos(job.uploaded.splice(0)).catch(() => {});   // ушли, а сохранить не вышло
      }
    });
  };
}
// ушли с формы, не сохранив: загруженные для неё фото больше не нужны
function leaveForm() {
  const job = formState; formState = null;
  if (!job) return;
  job.left = true;
  if (job.saving) return;                                    // идёт сохранение — оно само уберёт лишнее
  if (job.uploaded.length) api.dropPhotos(job.uploaded.splice(0)).catch(() => {});
  job.pics.forEach(p => p.data && URL.revokeObjectURL(p.url));
}

/* ---------------- мои объекты ---------------- */
const mini = (l, buttons, extra = '') => `<article class="mini" data-id="${l.id}"><a href="#/item/${l.id}" tabindex="-1" aria-hidden="true"><img src="${esc(api.thumb(l.photos[0]))}" alt="" loading="lazy"></a><div><a href="#/item/${l.id}"><b>${esc(titleOf(l))}</b></a><p>${money(l)} · ${esc(cityName(l.city))} · ${when(l.created_at)}</p>${extra}<span class="st st--${l.status}">${t(l.status)}</span></div><div class="mini__b">${buttons}</div></article>`;
const mb = (act, key, cls = '') => `<button class="btn btn--line btn--sm ${cls}" data-act="${act}">${t(key)}</button>`;
async function pageMine() {
  if (!me) return needLogin();
  const my = ++seq;
  view.innerHTML = listSk(3);
  const rows = await api.mine(me.id); if (my !== seq) return;
  view.rows = rows;
  view.innerHTML = `<div class="narrow narrow--w">${crumbs()}<div class="top"><h1>${t('my')}</h1><a class="btn btn--accent" href="#/new">${ico('plus')}${t('add')}</a></div>
    ${rows.length ? `<p class="hint">${t('archiveHint')}</p>` : ''}
    ${rows.map(l => mini(l, `<a class="btn btn--line btn--sm" href="#/edit/${l.id}">${t('edit')}</a>${l.status === 'active' ? mb('archive', 'archive') : l.status === 'archived' ? mb('restore', 'restore') : ''}${mb('del', 'del', 'is-bad')}`)).join('') || emptyBox(t('mineEmpty'), t('mineEmptySub'), `<a class="btn btn--accent" href="#/new">${ico('plus')}${t('add')}</a>`)}</div>`;
}

/* ---------------- админ ---------------- */
const ADMIN_PAGE = 50;
async function pageAdmin(tab = 'requests') {
  if (!me) return needLogin();
  if (!me.admin) { view.innerHTML = `<div class="narrow">${crumbs()}${emptyBox(t('eAccess'), '')}</div>`; return; }
  const my = ++seq;
  view.innerHTML = listSk(3);
  const [people, objs] = await Promise.all([api.people(), tab === 'objects' ? api.allListings(0, ADMIN_PAGE) : []]); if (my !== seq) return;
  const wait = people.filter(p => p.seller_status === 'pending'), rest = people.filter(p => p.seller_status !== 'pending');
  view.rows = objs; view.people = new Map(people.map(p => [p.id, p]));
  const person = (p, b) => `<article class="person" data-id="${p.id}"><div class="person__h"><span class="ava" aria-hidden="true">${esc((p.full_name || '?')[0].toUpperCase())}</span><div><b>${esc(p.full_name)}</b><p><a href="tel:${esc(p.phone)}">${esc(fmtPhone(p.phone))}</a> · <a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p></div><span class="st st--${p.seller_status}">${t(p.seller_status === 'pending' ? 'stPending' : p.seller_status)}</span></div>
    ${p.about ? `<p class="desc">${esc(p.about)}</p>` : ''}<p class="hint">${[p.city && cityName(p.city), p.requested_at && longDate(p.requested_at), `${t('objects')}: ${p.listings}`].filter(Boolean).map(esc).join(' · ')}${p.seller_note ? `<br>${t('reason')}: ${esc(p.seller_note)}` : ''}</p><div class="row">${b}</div></article>`;
  const body = {
    requests: () => wait.map(p => person(p, `<button class="btn btn--accent btn--sm" data-act="seller" data-s="approved">${t('approve')}</button><button class="btn btn--line btn--sm" data-act="seller" data-s="rejected">${t('reject')}</button>`)).join('') || emptyBox(t('noReq'), ''),
    sellers: () => rest.map(p => person(p, p.seller_status === 'approved' ? `<button class="btn btn--bad btn--sm" data-act="seller" data-s="banned">${t('ban')}</button>` : `<button class="btn btn--line btn--sm" data-act="seller" data-s="approved">${t('unban')}</button>`)).join('') || emptyBox(t('noSellers'), ''),
    objects: () => (objs.length ? `<div id="alist" class="list">${objs.map(adminRow).join('')}</div><div id="amore" class="more">${objs.length === ADMIN_PAGE ? `<button class="btn btn--line" data-act="amore">${t('more')}</button>` : ''}</div>` : emptyBox(t('mineEmpty'), '')),
  }[tab] || (() => '');
  view.innerHTML = `<div class="narrow narrow--w">${crumbs()}<h1>${t('admin')}</h1><nav class="tabs">${[['requests', wait.length], ['sellers', rest.length], ['objects', '']].map(([k, n]) => `<a href="#/admin/${k}" ${k === tab ? 'aria-current="page"' : ''}>${t(k)}${n ? `<b>${n}</b>` : ''}</a>`).join('')}</nav>${body()}</div>`;
}
const adminRow = l => { const p = view.people?.get(l.seller_id); return mini(l, `${l.status === 'blocked' ? mb('restore', 'restore') : mb('hide', 'hide')}${mb('del', 'del', 'is-bad')}`, p ? `<p>${t('seller')}: ${esc(p.full_name)} · <a href="tel:${esc(p.phone)}">${esc(fmtPhone(p.phone))}</a></p>` : ''); };

/* ---------------- маршруты ---------------- */
let rseq = 0;
async function route(nav) {
  seq++; const mine = ++rseq;
  document.title = `${t('h1')} · Юсуф Бунёдкор`;
  $('meta[name=description]')?.setAttribute('content', t('metaDesc'));
  if (mode === 'off') { view.innerHTML = emptyBox(t('offH'), t('offSub'), `<a class="btn btn--accent" href="../">${t('home')}</a>`); return; }
  if (!api) return;                                          // ещё подключаемся: старт сам вызовет route()
  const at = location.hash, [path, qs = ''] = (at.slice(1) || '/').split('?'), [, page, arg] = path.split('/');
  leaveForm();                                               // любая перерисовка начинает форму заново
  try {
    if (page === 'item') await pageItem(arg || '');
    else if (page === 'new') await pageForm();
    else if (page === 'edit') await pageForm(arg);
    else if (page === 'my') await pageMine();
    else if (page === 'seller') pageSeller();
    else if (page === 'admin') await pageAdmin(arg);
    else pageCatalog(qs);
  } catch (e) { if (mine === rseq && location.hash === at) view.innerHTML = emptyBox(errText(e), '', `<button class="btn btn--line" data-act="reload">${t('retry')}</button>`); }
  // для чтения с экрана: после перехода фокус на заголовок страницы
  if (nav && !$('dialog[open]')) { const h = $('h1', view); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
}
// Номер записи в истории внутри каталога: «Назад» не должен уводить с сайта
let pos = history.state?.n ?? 0, hlen = history.length;
if (history.state?.n == null) history.replaceState({ n: 0 }, '');
// вернулись на страницу из кэша браузера или прошли по истории без смены адреса — сверяем счётчик
addEventListener('pageshow', e => { if (e.persisted) { hlen = history.length; pos = history.state?.n ?? pos; } });
addEventListener('popstate', () => { if (history.state?.n != null) pos = history.state.n; });
let asking = false;                                         // окно «изменения не сохранены» уже открыто
const askLeave = async () => {
  if (asking) return false;
  asking = true;
  try { const ok = await ask(t('leaveQ'), t('leaveSub'), t('leave'), false, t('stay')) !== null; if (ok && formState) formState.dirty = false; return ok; } finally { asking = false; }
};
addEventListener('hashchange', async () => {
  let n = history.state?.n;
  if (n == null) { n = history.length > hlen ? pos + 1 : pos; history.replaceState({ n }, ''); }   // новая запись или replace
  hlen = history.length;
  // «Назад» в браузере с несохранённой формы: возвращаем форму и спрашиваем
  if (formOpen() && formState.dirty && location.hash !== formState.hash) {
    history.pushState({ n: n + 1 }, '', formState.hash); pos = n + 1; hlen = history.length;
    if (await askLeave()) history.back();
    return;
  }
  pos = n;
  if ($('#grid') && cache) cache.y = scrollY;
  closeAll(); document.body.classList.remove('sheet'); keepY = 0;
  route(true); scrollTo(0, keepY);
});
history.scrollRestoration = 'manual';
addEventListener('beforeunload', e => { if (formOpen() && formState.dirty) { e.preventDefault(); e.returnValue = ''; } });
// несохранённая форма: спрашиваем перед уходом по ссылке
document.addEventListener('click', async e => {
  const a = e.target.closest('a[href]');
  if (!a || !formOpen() || !formState.dirty || a.target || a.href === location.href || !/^(#|\.\.\/)/.test(a.getAttribute('href')) || a.closest('#obj') || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation();
  if (await askLeave()) location.href = a.href;
}, true);

function onUser(user, event) {
  const was = me?.id; me = user; drawHead();
  if (event === 'PASSWORD_RECOVERY') { newPassword(); return; }
  if (user?.id === was) return;
  $('dialog.dlg--auth')?.close();
  if (!user) $$('dialog.dlg--prof').forEach(d => d.close());
  // каталог при входе не перезагружаем, остальные страницы зависят от прав
  if (/^#\/(new|edit|my|seller|admin|item)/.test(location.hash)) route();
  if (user && (!user.profile.phone || !user.profile.full_name)) editProfile();
}

/* ---------------- клики ---------------- */
const ACT = {
  lang: b => {
    if (getLang() === b.dataset.l || (formOpen() && formState.saving)) return;   // во время сохранения язык не меняем
    setLang(b.dataset.l); drawHead();
    const y = scrollY;
    if (formOpen()) pageForm(formState.id, formState.keep());   // открытую форму перерисовываем с теми же данными
    else { if ($('#grid') && cache) cache.y = y; keepY = y; route(); }
    scrollTo(0, y);
  },
  login: () => auth(), auth: b => auth(b.dataset.t), close: b => b.closest('dialog').close(),
  google: b => busy(b, () => { try { sessionStorage.setItem('yb-back', location.hash); } catch { /* нет доступа */ } return api.google(); }),
  logout: async b => {
    if (formOpen() && formState.dirty && !(await askLeave())) return;
    busy(b, async () => { await api.signOut(); location.hash = '#/'; });
  },
  profile: () => editProfile(),
  sheet: () => sheet(!document.body.classList.contains('sheet')),
  reset: () => { sheet(false); history.replaceState(history.state, '', '#/'); cache = null; pageCatalog(''); },
  more: b => busy(b, () => load(+b.dataset.n)), retry: () => load(), reload: () => route(),
  amore: b => busy(b, async () => {
    const rows = await api.allListings(view.rows.length, ADMIN_PAGE); view.rows.push(...rows);
    $('#alist').insertAdjacentHTML('beforeend', rows.map(adminRow).join('')); if (rows.length < ADMIN_PAGE) b.remove();
  }),
  back: () => { if (pos > 0) history.back(); else location.hash = '#/'; },
  slide: b => { const c = b.closest('.car'); slideTo(c, slideAt(c) + +b.dataset.d); },
  thumb: b => slideTo($('#gal .car'), +b.dataset.i),
  zoom: b => { if (!b.closest('.zoom')) zoom(+b.dataset.i); },
  copy: async b => { try { await navigator.clipboard.writeText(b.dataset.v); toast(t('copied')); } catch { toast(b.dataset.v); } },
  share: async () => { const d = { title: titleOf(view.item), url: location.href }; if (navigator.share) await navigator.share(d).catch(() => {}); else { try { await navigator.clipboard.writeText(d.url); toast(t('copied')); } catch { toast(d.url); } } },
  archive: b => setStatus(b, 'archived'), restore: b => setStatus(b, 'active'), hide: b => setStatus(b, 'blocked'),
  del: async b => { const l = rowOf(b); if (await ask(t('delQ'), `${esc(titleOf(l))}. ${t('delSub')}`, t('del')) !== null) busy(b, async () => { await api.remove(l); cache = null; await route(); }); },
  seller: async b => {
    const id = b.closest('[data-id]').dataset.id, s = b.dataset.s;
    const why = s === 'approved' ? '' : await ask(t(s === 'banned' ? 'banQ' : 'reject'), s === 'banned' ? t('banSub') : '', t(s === 'banned' ? 'ban' : 'reject'), true);
    if (why !== null) busy(b, async () => { await api.setSeller(id, s, why); cache = null; await route(); });
  },
};
const rowOf = b => view.rows.find(l => l.id === b.closest('[data-id]').dataset.id);
const setStatus = (b, s) => busy(b, async () => { await api.setStatus(rowOf(b).id, s); cache = null; await route(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  $$('.acc[open]').forEach(a => { if (!a.contains(e.target) || e.target.closest('.acc__m a, .acc__m button')) a.open = false; });
  if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b);
});
// тап мимо открытого фильтра только закрывает его
document.addEventListener('click', e => {
  if (document.body.classList.contains('sheet') && !e.target.closest('#side')) { e.preventDefault(); e.stopPropagation(); sheet(false); }
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (document.body.classList.contains('sheet')) sheet(false); $$('.acc[open]').forEach(a => { a.open = false; $('summary', a).focus(); }); }
});

/* ---------------- старт ---------------- */
(async () => {
  if (mode !== 'off') {
    api = await (await import(mode === 'live' ? './api.js?v=3' : './demo.js?v=3')).createApi();
    const back = (() => { try { const h = sessionStorage.getItem('yb-back'); sessionStorage.removeItem('yb-back'); return h; } catch { return null; } })();
    const q = new URLSearchParams(location.search), reset = q.has('reset'), failed = q.get('error_description') || q.get('error');
    me = await api.start(onUser).catch(() => null);
    // убираем служебные параметры входа и возвращаем человека туда, откуда он ушёл в Google
    if (location.search) history.replaceState(history.state, '', location.pathname + (location.hash || back || ''));
    if (failed) toast(errText(failed), true);
    if (reset && me) newPassword();
  }
  drawHead(); await route();
  scrollTo(0, keepY);
  if (me && (!me.profile.phone || !me.profile.full_name)) editProfile();
})();

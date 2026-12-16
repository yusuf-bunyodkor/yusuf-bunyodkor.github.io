// Каталог недвижимости: страницы, формы, действия.
import { mode } from './config.js';
import { t, getLang, setLang, CITIES, cityName, cityByName, featGroups, autoTitle, autoText } from './i18n.js?v=2';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const view = $('#view');
const KINDS = ['apartment', 'house', 'commercial', 'land', 'garage'];
const CONDS = ['new', 'renovated', 'normal', 'shell'];
const HAS_ROOMS = ['apartment', 'house'], HAS_FLOOR = ['apartment', 'commercial'], NO_COND = ['land', 'garage'];
const MAX_PHOTOS = 30;

const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', chat: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>', photo: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10.5" r="1.8"/><path d="M4 18l5.5-5 4 3.5L16 14l4.5 4"/>', user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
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
  const map = [[/Invalid login/i, 'eLogin'], [/already registered|user_already_exists/i, 'eExists'], [/not confirmed/i, 'eConfirm'], [/too_soon/, 'eSoon'], [/rate limit|too many|security purposes/i, 'eRate'],
    [/Password should|weak_password/i, 'passHint'], [/profile_incomplete/, 'eProfile'], [/row-level|forbidden|permission|not_allowed|only_admin|PGRST116/i, 'eAccess'], [/fetch|network/i, 'eNet']];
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
const money = l => `${l.currency === 'USD' ? '$' : ''}${num(l.price)}${l.currency === 'TJS' ? ' с.' : ''}${l.price_period ? `<small> / ${t(l.price_period)}</small>` : ''}`;
const facts = l => [l.rooms && `${l.rooms} ${t('roomsN')}`, `${num(l.area)} м²`, l.floor != null && `${l.floor}${l.floors_total ? '/' + l.floors_total : ''} ${t('floorN')}`].filter(Boolean);
const date = d => new Date(d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === (cur ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
const radios = (name, list, cur, cls = 'seg') => `<div class="${cls}" role="radiogroup">${list.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === (cur ?? '') ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;

/* ---------------- карусель: родной свайп (scroll-snap) + стрелки на ПК ---------------- */
function carousel(photos, { href, big, alt }) {
  const imgs = photos.map((p, i) => {
    const im = `<img src="${esc(big ? api.photo(p) : api.thumb(p))}" alt="${i ? '' : esc(alt)}" ${i ? 'loading="lazy"' : ''} decoding="async" draggable="false">`;
    return href ? `<a class="car__s" href="${href}" ${i ? 'tabindex="-1"' : ''}>${im}</a>` : `<button class="car__s" type="button" data-act="zoom" data-i="${i}" ${i ? 'tabindex="-1"' : ''} aria-label="${t('photos')} ${i + 1}">${im}</button>`;
  }).join('');
  const many = photos.length > 1;
  return `<div class="car"><div class="car__t">${imgs}</div>${many ? `
    <button class="car__a car__a--l" type="button" data-act="slide" data-d="-1" aria-label="${t('prev')}" hidden>${ico('left')}</button>
    <button class="car__a car__a--r" type="button" data-act="slide" data-d="1" aria-label="${t('next')}">${ico('right')}</button>
    <span class="car__n"><b>1</b>/${photos.length}</span>` : ''}</div>`;
}
const slideTo = (car, i, smooth = true) => { const tr = $('.car__t', car); tr.scrollTo({ left: i * tr.clientWidth, behavior: smooth ? 'smooth' : 'instant' }); };
const slideAt = car => { const tr = $('.car__t', car); return Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth)); };
document.addEventListener('scroll', e => {
  const car = e.target.classList?.contains('car__t') && e.target.parentElement;
  if (!car) return;
  const i = slideAt(car), n = e.target.children.length;
  const b = $('.car__n b', car); if (b) b.textContent = i + 1;
  const [l, r] = $$('.car__a', car); if (l) { l.hidden = i === 0; r.hidden = i === n - 1; }
  if (car.parentElement.id === 'gal') $$('#thumbs button').forEach((x, k) => {
    x.classList.toggle('is-on', k === i);
    if (k === i) x.parentElement.scrollTo({ left: x.offsetLeft - x.parentElement.clientWidth / 2 + 40, behavior: 'smooth' });
  });
}, true);

/* ---------------- шапка ---------------- */
function drawHead() {
  const link = (h, k) => `<a href="#${h}">${t(k)}</a>`;
  const seller = me?.admin || me?.profile.seller_status === 'approved';
  $('#head').innerHTML = `
    <a class="brand" href="../" aria-label="${t('home')}"><span class="brand__mark"><img src="../assets/logo/mark-small-gold.svg" alt="" width="34" height="35"></span><span class="brand__txt"><b><i>Юсуф</i> Бунёдкор</b><small>${t('catalog')}</small></span></a>
    <div class="head__r">
      <div class="lang" role="group" aria-label="Language">${[['tg', 'TJ'], ['ru', 'RU']].map(([l, n]) => `<button data-act="lang" data-l="${l}" aria-pressed="${getLang() === l}">${n}</button>`).join('')}</div>
      ${mode === 'off' ? '' : `<a class="btn btn--accent btn--sm" href="#/new">${ico('plus')}<span>${t('add')}</span></a>
      ${me ? `<details class="acc"><summary aria-label="${t('profile')}">${esc((me.profile.full_name || me.email)[0].toUpperCase())}</summary><div class="acc__m">
          <p><b>${esc(me.profile.full_name || '—')}</b><small>${esc(me.email)}</small></p>
          ${me.admin ? link('/admin', 'admin') : ''}${seller ? link('/my', 'my') : link('/seller', 'becomeSeller')}
          <button data-act="profile">${t('profile')}</button><button data-act="logout">${t('signOut')}</button></div></details>`
        : `<button class="btn btn--line btn--sm head__in" data-act="login">${ico('user')}<span>${t('signIn')}</span></button>`}`}
    </div>`;
  $('#demo').hidden = !api?.demo; $('#demo').textContent = t('demo');
}

/* ---------------- каталог и фильтр ---------------- */
const FKEYS = ['q', 'deal', 'kind', 'city', 'condition', 'currency', 'sort', 'priceMin', 'priceMax', 'areaMin', 'areaMax'];
function readFilter(qs) {
  const p = new URLSearchParams(qs), f = {};
  FKEYS.forEach(k => { const v = p.get(k); if (v) f[k] = /Min|Max/.test(k) ? Math.max(0, parseFloat(v) || 0) : v; });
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

const card = l => `<article class="card">${carousel(l.photos, { href: `#/item/${l.id}`, alt: l.title })}<span class="tag tag--${l.deal}">${t(l.deal)}</span>
  <a class="card__b" href="#/item/${l.id}"><b class="card__p">${money(l)}</b><h3>${esc(l.title)}</h3><p class="card__d">${esc(l.description)}</p>
  <span class="card__f">${facts(l).map(x => `<i>${x}</i>`).join('')}</span><span class="card__c">${ico('pin')}${esc(cityName(l.city))}</span></a></article>`;
const skeleton = '<div class="card card--sk"><div></div><p></p><p></p></div>'.repeat(6);
const emptyBox = (h, p, extra = '') => `<div class="empty"><h2>${h}</h2><p>${p}</p>${extra}</div>`;

function pageCatalog(qs) {
  filter = readFilter(qs);
  const f = filter, range = (k, label) => `<div class="pair"><input name="${k}Min" type="number" min="0" inputmode="decimal" placeholder="${t('from')}" aria-label="${label} ${t('from')}" value="${f[k + 'Min'] || ''}"><input name="${k}Max" type="number" min="0" inputmode="decimal" placeholder="${t('to')}" aria-label="${label} ${t('to')}" value="${f[k + 'Max'] || ''}"></div>`;
  view.innerHTML = `
    <div class="hero"><img src="../assets/img/night.webp" alt=""><p class="eyebrow">${t('heroTop')}</p><h1>${t('h1').replace(' ', ' <em>')}</em></h1><p>${t('h1sub')}</p></div>
    <form id="filter" class="cat" novalidate>
      <div class="bar">
        ${radios('deal', [['', t('all')], ['sale', t('sale')], ['rent', t('rent')]], f.deal)}
        <label class="search">${ico('search')}<input name="q" type="search" enterkeyhint="search" placeholder="${t('searchPh')}" aria-label="${t('searchPh')}" value="${esc(f.q)}"></label>
        <button class="btn btn--line bar__f" type="button" data-act="sheet">${ico('filter')}<span>${t('filters')}</span><b id="fCount"></b></button>
      </div>
      <aside class="side" id="side">
        <div class="side__h"><h2>${t('filters')}</h2><button type="button" class="link" data-act="reset">${t('reset')}</button><button type="button" class="round side__x" data-act="sheet" aria-label="${t('close')}">${ico('x')}</button></div>
        <fieldset><legend>${t('kind')}</legend>${radios('kind', [['', t('all')], ...KINDS.map(k => [k, t(k)])], f.kind, 'chips')}</fieldset>
        <fieldset><legend>${t('city')}</legend><select name="city" aria-label="${t('city')}">${opt('', t('anyCity'), f.city)}${CITIES.map(c => opt(c[0], cityName(c[0]), f.city)).join('')}</select></fieldset>
        <fieldset><legend>${t('rooms')}</legend><div class="chips">${[1, 2, 3, 4].map(n => `<label><input type="checkbox" name="rooms" value="${n}" ${f.rooms.includes(n) ? 'checked' : ''}><span>${n}${n === 4 ? '+' : ''}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend>${t('price')}</legend>${radios('currency', [['TJS', 'сомонӣ'], ['USD', '$']], f.currency || 'TJS', 'seg seg--s')}${range('price', t('price'))}</fieldset>
        <fieldset><legend>${t('area')}</legend>${range('area', t('area'))}</fieldset>
        <fieldset><legend>${t('condition')}</legend><select name="condition" aria-label="${t('condition')}">${opt('', t('any'), f.condition)}${CONDS.map(c => opt(c, t(c), f.condition)).join('')}</select></fieldset>
        <button class="btn btn--accent side__go" type="button" data-act="sheet">${t('show')}</button>
      </aside>
      <section class="res"><div class="res__h"><p id="total" aria-live="polite"></p><select name="sort" aria-label="${t('sort')}">${[['', 'sNew'], ['cheap', 'sCheap'], ['costly', 'sCostly'], ['area', 'sArea']].map(([v, k]) => opt(v, t(k), f.sort)).join('')}</select></div>
        <div class="grid" id="grid"></div><div id="more"></div></section>
    </form>`;
  const form = $('#filter');
  let timer;
  const apply = () => {
    const d = new FormData(form);
    filter = readFilter(new URLSearchParams([...FKEYS.map(k => [k, d.get(k) || '']), ['rooms', d.getAll('rooms').join(',')]]));
    const s = filterQs(filter);
    history.replaceState(null, '', '#/' + (s ? '?' + s : ''));
    load();
  };
  form.addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(apply, /text|search|number/.test(e.target.type) ? 400 : 0); });
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(timer); apply(); document.activeElement?.blur(); });
  load();
}
async function load(offset = 0) {
  const my = ++seq, grid = $('#grid');
  const f = { ...filter }, byCity = !f.city && f.q && cityByName(f.q);
  if (byCity) { f.city = byCity; f.q = ''; }
  $('#fCount').textContent = countFilters(filter) || '';
  if (!offset) { grid.innerHTML = skeleton; $('#more').innerHTML = ''; }
  try {
    const { rows, total } = await api.search(f, offset);
    if (my !== seq) return;                                   // пришёл ответ на старый фильтр
    $('#total').textContent = `${t('found')}: ${num(total)}`;
    if (!offset) grid.innerHTML = '';
    grid.insertAdjacentHTML('beforeend', rows.map(card).join(''));
    if (!total) grid.innerHTML = emptyBox(t('empty'), t('emptySub'), `<button class="btn btn--line" type="button" data-act="reset">${t('reset')}</button>`);
    const n = offset + rows.length;
    $('#more').innerHTML = n < total && rows.length ? `<button class="btn btn--line" type="button" data-act="more" data-n="${n}">${t('more')}</button>` : '';
  } catch (e) {
    if (my !== seq) return;
    grid.innerHTML = emptyBox(errText(e), '', `<button class="btn btn--line" type="button" data-act="retry">${t('retry')}</button>`);
  }
}

/* ---------------- объект ---------------- */
async function pageItem(id) {
  const my = ++seq;
  view.innerHTML = `<div class="item"><div class="item__sk"></div></div>`;
  const l = /^[\w-]+$/.test(id) ? await api.get(id).catch(e => (toast(errText(e), true), null)) : null;
  if (my !== seq) return;
  if (!l) { view.innerHTML = emptyBox(t('notFound'), t('notFoundSub'), `<a class="btn btn--accent" href="#/">${t('catalog')}</a>`); return; }
  const url = location.href, row = (k, v) => (v || v === 0 ? `<div><dt>${t(k)}</dt><dd>${v}</dd></div>` : '');
  document.title = `${l.title} · ${t('catalog')}`;
  view.innerHTML = `<div class="item">
    <button class="link back" data-act="back">${ico('left')}${t('back')}</button>
    <div class="item__g"><div>
      <div id="gal">${carousel(l.photos, { big: true, alt: l.title })}</div>
      ${l.photos.length > 1 ? `<div class="thumbs" id="thumbs">${l.photos.map((p, i) => `<button type="button" data-act="thumb" data-i="${i}" class="${i ? '' : 'is-on'}" aria-label="${t('photos')} ${i + 1}"><img src="${esc(api.thumb(p))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <aside class="buy"><span class="tag tag--${l.deal}">${t(l.deal)}</span>${l.status !== 'active' ? `<span class="tag">${t(l.status)}</span>` : ''}
      <h1>${esc(l.title)}</h1><p class="card__c">${ico('pin')}${esc(cityName(l.city))}${l.address ? ', ' + esc(l.address) : ''}</p>
      <p class="buy__p">${money(l)}</p>
      <div class="buy__s"><span class="ava">${esc((l.seller_name || '?')[0].toUpperCase())}</span><div><small>${t('seller')}</small><b>${esc(l.seller_name)}</b></div></div>
      <div class="buy__n"><a href="tel:${esc(l.seller_phone)}">${esc(fmtPhone(l.seller_phone))}</a><button class="round" data-act="copy" data-v="${esc(l.seller_phone)}" aria-label="${t('copy')}">${ico('copy')}</button></div>
      <a class="btn btn--accent" href="tel:${esc(l.seller_phone)}">${ico('phone')}${t('call')}</a>
      <a class="btn btn--line" target="_blank" rel="noopener" href="https://wa.me/${esc((l.seller_phone || '').slice(1))}?text=${encodeURIComponent(`${t('waText')} ${l.title}\n${url}`)}">${ico('chat')}WhatsApp</a>
      <button class="btn btn--line" data-act="share">${ico('share')}${t('share')}</button>
      ${me?.id === l.seller_id ? `<a class="btn btn--line" href="#/edit/${l.id}">${t('edit')}</a>` : ''}
      <p class="hint">${t('safe')}</p></aside>
    <section class="item__t"><h2>${t('details')}</h2><dl>
      ${row('kind', t(l.kind))}${row('rooms', l.rooms)}${row('area', num(l.area))}${row('floor', l.floor != null && `${l.floor}${l.floors_total ? ' / ' + l.floors_total : ''}`)}${row('condition', l.condition && t(l.condition))}
      ${l.deal === 'sale' ? row('perM2', money({ price: Math.round(l.price / l.area), currency: l.currency })) : ''}${row('published', date(l.created_at))}</dl>
      ${l.features?.length ? `<h2>${t('feH')}</h2><ul class="feats">${l.features.map(x => `<li>${ico('check')}${esc(t('f_' + x))}</li>`).join('')}</ul>` : ''}
      <h2>${t('about')}</h2><p class="desc">${esc(l.description)}</p></section></div></div>`;
  view.item = l;
}
function zoom(i) {
  const d = openDialog(`<div class="zoom">${carousel(view.item.photos, { big: true, alt: view.item.title })}<button class="round zoom__x" data-act="close" aria-label="${t('close')}">${ico('x')}</button></div>`, 'dlg--full');
  slideTo($('.car', d), i, false);
  d.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.preventDefault(); slideTo($('.car', d), slideAt($('.car', d)) + k); } });
}

/* ---------------- окна ---------------- */
function openDialog(html, cls = '') {
  const d = document.createElement('dialog');
  d.className = 'dlg ' + cls; d.innerHTML = html;
  d.addEventListener('close', () => d.remove());
  let downOn = null;
  d.addEventListener('pointerdown', e => { downOn = e.target; });
  d.addEventListener('click', e => { if (e.target === d && downOn === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
}
const closeAll = () => $$('dialog[open]').forEach(d => d.close());
const dlgHead = h => `<div class="dlg__h"><h2>${h}</h2><button type="button" class="round" data-act="close" aria-label="${t('close')}">${ico('x')}</button></div>`;
const field = (name, label, attrs = '', hint = '') => `<label class="fld"><span>${label}</span><input name="${name}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}<em class="err" hidden></em></label>`;
// null — отмена, иначе текст причины (или '')
function ask(title, sub, okText, withReason) {
  return new Promise(res => {
    const d = openDialog(`<form>${dlgHead(title)}<p>${sub}</p>${withReason ? `<textarea name="why" maxlength="500" rows="3" placeholder="${t('reasonPh')}" aria-label="${t('reason')}"></textarea>` : ''}<div class="row"><button type="button" class="btn btn--line" data-act="close">${t('cancel')}</button><button class="btn btn--bad">${okText}</button></div></form>`);
    let out = null;
    $('form', d).onsubmit = e => { e.preventDefault(); out = e.target.why?.value.trim() || ''; d.close(); };
    d.addEventListener('close', () => res(out));
  });
}
// подсвечивает поле с ошибкой, возвращает true если ошибок нет
function check(form, rules) {
  let first = null;
  for (const [name, bad, key] of rules) {
    const el = form.elements[name], box = (el.length && !el.tagName ? el[0] : el).closest('.fld'), em = $('.err', box);
    const already = box.dataset.bad === '1';
    if (bad && !already) { em.textContent = t(key); em.hidden = false; box.dataset.bad = '1'; first ??= box; } else if (!bad && !already) { em.hidden = true; }
  }
  $$('[data-bad]', form).forEach(b => { b.classList.add('is-bad'); delete b.dataset.bad; });
  if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); $('input,textarea,select', first)?.focus({ preventScroll: true }); }
  return !first;
}
const clearErr = e => { const b = e.target.closest?.('.fld.is-bad'); if (b) { b.classList.remove('is-bad'); $('.err', b).hidden = true; } };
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
    ${tab === 'forgot' ? '' : `<button type="button" class="btn btn--google" data-act="google"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-2.7-.4-3.9H24v7.2h12c-.2 1.9-1.5 4.7-4.4 6.6l6.9 5.3c4-3.7 6.5-9.2 6.5-15.2z"/><path fill="#34A853" d="M24 46c5.9 0 10.8-1.9 14.5-5.3l-6.9-5.3c-1.8 1.3-4.3 2.2-7.6 2.2-5.8 0-10.6-3.8-12.4-9.1l-7.1 5.5C8.100 41.200 15.400 46 24 46z"/><path fill="#FBBC05" d="M11.600 28.500a13.600 13.600 0 0 1 0-9L4.500 14a22 22 0 0 0 0 20z"/><path fill="#EA4335" d="M24 10.400c4.100 0 6.900 1.800 8.400 3.300l6.200-6C34.800 4.100 29.900 2 24 2 15.400 2 8.100 6.800 4.500 14l7.100 5.500c1.800-5.300 6.600-9.100 12.400-9.100z"/></svg>${t('google')}</button><div class="or">${t('or')}</div>`}${body}</form>`;
  $('form', d).onsubmit = e => {
    e.preventDefault();
    const f = e.target, v = n => f.elements[n]?.value.trim() ?? '', phone = normPhone(v('phone')), password = f.elements.password?.value;
    const rules = [['email', !isMail(v('email')), 'eMail']];
    if (tab !== 'forgot') rules.push(['password', password.length < (tab === 'up' ? 8 : 1), tab === 'up' ? 'passHint' : 'eReq']);
    if (tab === 'up') rules.unshift(['name', v('name').length < 2, 'eReq'], ['phone', !phone, 'ePhone']);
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
  const p = me.profile;
  const d = openDialog(`<form novalidate>${dlgHead(t(p.phone && p.full_name ? 'profile' : 'finish'))}${field('name', t('name'), `autocomplete="name" maxlength="80" value="${esc(p.full_name)}"`)}${field('phone', t('phone'), `type="tel" autocomplete="tel" placeholder="+992 900 12 34 56" value="${esc(fmtPhone(p.phone))}"`, t('phoneHint'))}<button class="btn btn--accent">${t('save')}</button></form>`);
  $('form', d).onsubmit = e => {
    e.preventDefault();
    const f = e.target, name = f.elements.name.value.trim(), phone = normPhone(f.elements.phone.value);
    if (!check(f, [['name', name.length < 2, 'eReq'], ['phone', !phone, 'ePhone']])) return;
    busy(e.submitter, async () => {
      await api.saveProfile(me.id, { name, phone });
      Object.assign(me.profile, { full_name: name, phone });   // форму объекта, если она открыта, не перерисовываем
      drawHead(); d.close(); toast(t('saved'));
      $$('[data-myphone]').forEach(x => { x.textContent = fmtPhone(phone); });
    });
  };
}
function newPassword() {
  const d = openDialog(`<form novalidate>${dlgHead(t('newPass'))}${field('password', t('newPass'), 'type="password" autocomplete="new-password"', t('passHint'))}<button class="btn btn--accent">${t('save')}</button></form>`);
  $('form', d).onsubmit = e => {
    e.preventDefault(); const pw = e.target.elements.password.value;
    if (check(e.target, [['password', pw.length < 8, 'passHint']])) busy(e.submitter, async () => { await api.setPassword(pw); d.close(); toast(t('saved')); });
  };
}

/* ---------------- доступ продавца ---------------- */
const needLogin = () => { view.innerHTML = emptyBox(t('needLogin'), '', `<button class="btn btn--accent" data-act="login">${t('signIn')}</button>`); auth(); };
function pageSeller() {
  if (!me) return needLogin();
  const s = me.profile.seller_status, why = me.profile.seller_note ? `<p><b>${t('reason')}:</b> ${esc(me.profile.seller_note)}</p>` : '';
  if (s === 'approved' || me.admin) { location.replace('#/new'); return; }
  const status = { pending: ['stPending', 'stPendingSub'], banned: ['stBanned', 'stBannedSub'], rejected: ['stRejected', 'stRejectedSub'] }[s];
  view.innerHTML = `<div class="narrow"><h1>${t('sellH')}</h1><p class="lead">${t('sellSub')}</p>
    ${status ? `<div class="state state--${s}"><h2>${t(status[0])}</h2><p>${t(status[1])}</p>${why}</div>` : ''}
    ${s === 'pending' || s === 'banned' ? '' : `<ul class="rules">${[1, 2, 3].map(n => `<li>${ico('check')}${t('rule' + n)}</li>`).join('')}</ul>
    <form id="req" class="panel" novalidate>
      <label class="fld"><span>${t('city')}</span><select name="city">${CITIES.map(c => opt(c[0], cityName(c[0]), 'Ваҳдат')).join('')}</select><em class="err" hidden></em></label>
      <div class="fld"><span>${t('aboutYou')}</span><div class="chips">${[1, 2, 3, 4].map(n => `<label><input type="checkbox" name="who" value="${t('who' + n)}"><span>${t('who' + n)}</span></label>`).join('')}</div><em class="err" hidden></em></div>
      <label class="fld"><span>${t('whoMore')}</span><textarea name="about" rows="3" maxlength="800" placeholder="${t('aboutPh')}"></textarea></label>
      <button class="btn btn--accent">${t('send')}</button></form>`}</div>`;
  const f = $('#req'); if (!f) return;
  f.onsubmit = e => {
    e.preventDefault();
    if (!me.profile.phone || !me.profile.full_name) { toast(t('eProfile'), true); editProfile(); return; }
    const about = [$$('[name=who]:checked', f).map(x => x.value).join('; '), f.about.value.trim()].filter(Boolean).join('\n');
    if (check(f, [['who', about.length < 10, 'eWho']])) busy(e.submitter, async () => { await api.requestSeller(f.city.value, about); me = await api.reloadUser(); drawHead(); pageSeller(); scrollTo(0, 0); });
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
  return { full, small, ext: full.type === 'image/webp' ? 'webp' : 'jpg' };
}
async function pageForm(id) {
  if (!me) return needLogin();
  const my = ++seq;
  if (me.profile.seller_status !== 'approved') {
    if (!me.admin) { location.replace('#/seller'); return; }
    await api.setSeller(me.id, 'approved'); me = await api.reloadUser(); drawHead();   // владельцу заявка самому себе не нужна
    if (my !== seq) return;
  }
  let l = { deal: 'sale', kind: 'apartment', city: 'Ваҳдат', currency: 'USD', photos: [], features: [] }, restored = false;
  const DRAFT = 'yb-draft-' + me.id;
  if (id) {
    l = await api.get(id).catch(() => null);
    if (my !== seq) return;
    if (!l || l.seller_id !== me.id) { view.innerHTML = emptyBox(t('notFound'), ''); return; }
    l.features ??= [];
  } else try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d) { l = { ...l, ...d, photos: [] }; restored = true; } } catch { /* нет доступа */ }
  const H = (n, k) => `<h2><i>0${n}</i>${t(k)}</h2>`;
  const n = (name, label, attrs = '', unit = '') => `<label class="fld"><span>${label}</span><span class="unit"><input name="${name}" type="text" inputmode="decimal" autocomplete="off" value="${l[name] != null ? num(l[name]) : ''}" ${attrs}>${unit ? `<b>${unit}</b>` : ''}</span><em class="err" hidden></em></label>`;
  const roomList = [1, 2, 3, 4, 5, 6, 7, 8]; if (l.rooms > 8) roomList.push(l.rooms);
  view.innerHTML = `<div class="make"><h1>${t(id ? 'editH' : 'newH')}</h1>${id ? '' : `<p class="lead">${t('newSub')}</p>`}<form id="obj" novalidate>
    <section class="panel">${H(1, 'what')}<div class="fld"><span>${t('deal')}</span>${radios('deal', [['sale', t('sale')], ['rent', t('rent')]], l.deal)}</div>
      <div class="fld"><span>${t('kind')}</span>${radios('kind', KINDS.map(k => [k, t(k)]), l.kind, 'chips')}</div></section>
    <section class="panel">${H(2, 'photos')}<p class="hint">${t('photosHint')}</p>
      <div class="fld"><label class="drop" id="drop">${ico('photo')}<b>${t('drop')}</b><input type="file" name="files" accept="image/*" multiple></label><em class="err" hidden></em></div><div class="ph" id="ph"></div></section>
    <section class="panel">${H(3, 'params')}
      <div class="fld" data-for="rooms"><span>${t('rooms')}</span>${radios('rooms', roomList.map(x => [x, x]), l.rooms, 'chips')}<em class="err" hidden></em></div>
      <div class="cols">${n('area', t('area').replace(', м²', ''), 'placeholder="65"', 'м²')}<div data-for="floor">${n('floor', t('floor'), 'placeholder="9"')}</div><div data-for="floor">${n('floors_total', t('floorsTotal'), 'placeholder="16"')}</div></div>
      <div class="fld" data-for="cond"><span>${t('condition')}</span>${radios('condition', CONDS.map(c => [c, t(c)]), l.condition, 'chips')}</div></section>
    <section class="panel">${H(4, 'where')}<div class="cols"><label class="fld"><span>${t('city')}</span><select name="city">${CITIES.map(c => opt(c[0], cityName(c[0]), l.city)).join('')}</select></label>${field('address', t('address'), `maxlength="160" placeholder="${t('addressPh')}" value="${esc(l.address)}"`)}</div></section>
    <section class="panel">${H(5, 'price')}<div class="cols">${n('price', t('price'), 'placeholder="42 500"')}<div class="fld"><span>&nbsp;</span>${radios('currency', [['USD', '$'], ['TJS', 'сомонӣ']], l.currency)}</div><div class="fld" data-for="rent"><span>${t('period')}</span>${radios('price_period', [['month', t('month')], ['day', t('day')]], l.price_period || 'month')}</div></div><p class="hint" id="perM"></p></section>
    <section class="panel">${H(6, 'feH')}<div id="feats" class="panel__f"></div></section>
    <section class="panel">${H(7, 'textH')}<p class="hint">${t('autoHint')}</p>
      ${field('title', t('title'), `maxlength="90" placeholder="${t('titlePh')}" value="${esc(l.title)}"`)}
      <div class="fld"><div class="fld__r"><span class="lbl">${t('about')}</span><button type="button" class="link" id="redo">${t('autoDo')}</button></div><textarea name="description" rows="11" maxlength="4000" aria-label="${t('about')}">${esc(l.description)}</textarea><small id="len"></small><em class="err" hidden></em></div>
      <p class="hint">${t('phoneShown')}: <b data-myphone>${esc(fmtPhone(me.profile.phone))}</b> <button type="button" class="link" data-act="profile">${t('change')}</button></p></section>
    <div class="pub"><p id="left" aria-live="polite"></p><button class="btn btn--accent">${t(id ? 'save' : 'publish')}</button></div></form>
    <aside class="prev"><p class="eyebrow">${t('preview')}</p><div id="prev"></div><ul class="todo" id="todo"></ul></aside></div>`;
  const form = $('#obj'), box = $('#ph'), el = form.elements;
  let pics = l.photos.map(path => ({ path, url: api.thumb(path) }));   // {path} — уже в хранилище, {data} — новое
  const feats = new Set(l.features);
  // текст составляется сам, пока человек не начал писать своё
  const auto = restored ? { title: l.autoT, description: l.autoD } : { title: !l.title, description: !l.description };

  const read = () => {
    const k = el.kind.value, on = { rooms: HAS_ROOMS.includes(k), floor: HAS_FLOOR.includes(k), cond: !NO_COND.includes(k), rent: el.deal.value === 'rent' };
    const v = x => el[x].value.trim(), nn = (x, use = true) => { const s = v(x).replace(/\s/g, '').replace(',', '.'); return use && s ? Number(s) : null; };
    const g = featGroups(k, v('deal')), allowed = [...g.feats, ...g.near, ...g.terms];
    return { on, row: {
      deal: v('deal'), kind: k, title: v('title'), description: v('description'), city: v('city'), address: v('address') || null, price: nn('price'), currency: v('currency'),
      price_period: on.rent ? v('price_period') : null, rooms: nn('rooms', on.rooms), area: nn('area'), floor: nn('floor', on.floor), floors_total: nn('floors_total', on.floor), condition: on.cond ? v('condition') || null : null,
      features: allowed.filter(x => feats.has(x)),
    } };
  };
  let shownFor = '';
  const sync = () => {
    const { on, row } = read();
    $$('[data-for]', form).forEach(e => { e.hidden = !on[e.dataset.for]; });
    if (shownFor !== row.kind + row.deal) {
      shownFor = row.kind + row.deal;
      $('#feats').innerHTML = Object.entries(featGroups(row.kind, row.deal)).map(([g, list]) => `<div class="fld"><span>${t(g)}</span><div class="chips">${list.map(x => `<label><input type="checkbox" data-feat="${x}" ${feats.has(x) ? 'checked' : ''}><span>${t('f_' + x)}</span></label>`).join('')}</div></div>`).join('');
    }
    if (auto.title) el.title.value = row.title = row.area ? autoTitle(row) : '';
    if (auto.description) el.description.value = row.description = row.area ? autoText(row) : '';
    $('#len').textContent = `${el.description.value.length} / 4000`;
    $('#perM').textContent = row.price > 0 && row.area > 0 && !on.rent ? `${t('perM2')}: ${money({ price: Math.round(row.price / row.area), currency: row.currency })}` : '';
    const todo = [['photos', pics.length], ['params', row.area > 0 && (!on.rooms || row.rooms)], ['price', row.price > 0], ['textH', row.title && row.description]];
    $('#todo').innerHTML = todo.map(([k, ok]) => `<li class="${ok ? 'is-ok' : ''}">${t(k)}</li>`).join('');
    const miss = todo.filter(x => !x[1]).map(x => t(x[0]).toLowerCase());
    $('#left').textContent = miss.length ? `${t('left')}: ${miss.join(', ')}` : t('ready');
    $('#prev').innerHTML = `<article class="card"><div class="card__img">${pics[0] ? `<img src="${esc(pics[0].url)}" alt="">` : ico('photo')}</div><span class="tag tag--${row.deal}">${t(row.deal)}</span><div class="card__b"><b class="card__p">${row.price > 0 ? money(row) : '—'}</b><h3>${esc(row.title || t('title'))}</h3><p class="card__d">${esc(row.description)}</p><span class="card__f">${(row.area ? facts(row) : []).map(x => `<i>${esc(x)}</i>`).join('')}</span><span class="card__c">${ico('pin')}${esc(cityName(row.city))}</span></div></article>`;
    if (!id) try { localStorage.setItem(DRAFT, JSON.stringify({ ...row, autoT: auto.title, autoD: auto.description })); } catch { /* нет доступа */ }
  };
  const draw = () => {
    box.innerHTML = pics.map((p, i) => `<figure draggable="true" data-i="${i}"><img src="${esc(p.url)}" alt="">${i ? '' : `<figcaption>${t('cover')}</figcaption>`}<div><button type="button" class="round" data-p="-1" ${i ? '' : 'disabled'} aria-label="${t('prev')}">${ico('left')}</button><button type="button" class="round" data-p="1" ${i < pics.length - 1 ? '' : 'disabled'} aria-label="${t('next')}">${ico('right')}</button><button type="button" class="round" data-p="0" aria-label="${t('del')}">${ico('x')}</button></div></figure>`).join('');
    sync();
  };
  const move = (from, to) => { pics.splice(to, 0, pics.splice(from, 1)[0]); draw(); };
  const addFiles = async files => {
    for (const f of files) {
      if (pics.length >= MAX_PHOTOS) { toast(t('photosHint'), true); break; }
      try { const data = await shrink(f); if (!form.isConnected) return; pics.push({ data, url: URL.createObjectURL(data.small) }); draw(); } catch { toast(`${t('eImg')} ${f.name}`, true); }
    }
    if (pics.length) { const b = $('#drop').closest('.fld'); b.classList.remove('is-bad'); $('.err', b).hidden = true; }
  };
  draw();
  if (restored && l.area) toast(t('draft'));
  form.addEventListener('input', e => {
    const f = e.target;
    if (f.name === 'files') return;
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
  $('#redo').onclick = () => { auto.title = auto.description = true; sync(); };
  box.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; const i = +b.closest('figure').dataset.i, d = +b.dataset.p; if (d) move(i, i + d); else { pics.splice(i, 1); draw(); } });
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
    if (!me.profile.phone || !me.profile.full_name) { toast(t('eProfile'), true); editProfile(); return; }
    const { on, row } = read(), int = (x, a, b) => x === null || (Number.isInteger(x) && x >= a && x <= b);
    if (!check(form, [['files', !pics.length, 'ePhoto'], ['rooms', on.rooms && !row.rooms, 'eReq'], ['area', !(row.area > 0), 'eReq'],
      ['floor', !int(row.floor, -3, 200) || (row.floor !== null && row.floors_total !== null && row.floor > row.floors_total), 'eFloor'], ['floors_total', !int(row.floors_total, 1, 200), 'eReq'], ['price', !(row.price > 0), 'eReq']])) return;
    // короткий текст не ошибка: дополняем его сами
    if (row.title.length < 5) row.title = autoTitle(row);
    if (row.description.length < 20) row.description = [row.description, autoText(row)].filter(Boolean).join('\n\n');
    const btn = e.submitter || $('.pub button', form), label = btn.textContent;
    busy(btn, async () => {
      try {
        const fresh = pics.filter(p => !p.path); let done = 0;
        for (const p of fresh) { btn.textContent = `${t('uploading')} ${++done}/${fresh.length}`; p.path = await api.upload(me.id, p.data); }   // при сбое загруженные не теряются
        row.photos = pics.map(p => p.path);
        const newId = await api.save(row, id);
        try { localStorage.removeItem(DRAFT); } catch { /* нет доступа */ }
        await api.dropPhotos(l.photos.filter(p => !row.photos.includes(p))).catch(() => {});
        pics.forEach(p => p.data && URL.revokeObjectURL(p.url));
        toast(t(id ? 'saved' : 'published')); location.hash = '#/item/' + newId;
      } finally { btn.textContent = label; }
    });
  };
}

/* ---------------- мои объекты ---------------- */
const mini = (l, buttons) => `<article class="mini" data-id="${l.id}"><a href="#/item/${l.id}"><img src="${esc(api.thumb(l.photos[0]))}" alt="" loading="lazy"></a><div><a href="#/item/${l.id}"><b>${esc(l.title)}</b></a><p>${money(l)} · ${esc(cityName(l.city))} · ${date(l.created_at)}</p><span class="st st--${l.status}">${t(l.status)}</span></div><div class="mini__b">${buttons}</div></article>`;
const mb = (act, key, cls = '') => `<button class="btn btn--line btn--sm ${cls}" data-act="${act}">${t(key)}</button>`;
async function pageMine() {
  if (!me) return needLogin();
  const my = ++seq;
  const rows = await api.mine(me.id); if (my !== seq) return;
  view.rows = rows;
  view.innerHTML = `<div class="narrow narrow--w"><div class="top"><h1>${t('my')}</h1><a class="btn btn--accent" href="#/new">${ico('plus')}${t('add')}</a></div>
    ${rows.map(l => mini(l, `<a class="btn btn--line btn--sm" href="#/edit/${l.id}">${t('edit')}</a>${l.status === 'active' ? mb('archive', 'archive') : l.status === 'archived' ? mb('restore', 'restore') : ''}${mb('del', 'del', 'is-bad')}`)).join('') || emptyBox(t('mineEmpty'), '')}</div>`;
}

/* ---------------- админ ---------------- */
async function pageAdmin(tab = 'requests') {
  if (!me) return needLogin();
  if (!me.admin) { view.innerHTML = emptyBox(t('eAccess'), ''); return; }
  const my = ++seq;
  const [people, objs] = await Promise.all([api.people(), tab === 'objects' ? api.allListings() : []]); if (my !== seq) return;
  const wait = people.filter(p => p.seller_status === 'pending'), rest = people.filter(p => p.seller_status !== 'pending');
  view.rows = objs;
  const person = (p, b) => `<article class="person" data-id="${p.id}"><div class="person__h"><span class="ava">${esc((p.full_name || '?')[0].toUpperCase())}</span><div><b>${esc(p.full_name)}</b><p><a href="tel:${esc(p.phone)}">${esc(fmtPhone(p.phone))}</a> · <a href="mailto:${esc(p.email)}">${esc(p.email)}</a></p></div><span class="st st--${p.seller_status}">${t(p.seller_status === 'pending' ? 'stPending' : p.seller_status)}</span></div>
    ${p.about ? `<p class="desc">${esc(p.about)}</p>` : ''}<p class="hint">${[p.city && cityName(p.city), p.requested_at && date(p.requested_at), `${t('objects')}: ${p.listings}`].filter(Boolean).map(esc).join(' · ')}${p.seller_note ? `<br>${t('reason')}: ${esc(p.seller_note)}` : ''}</p><div class="row">${b}</div></article>`;
  const body = {
    requests: () => wait.map(p => person(p, `<button class="btn btn--accent btn--sm" data-act="seller" data-s="approved">${t('approve')}</button>${`<button class="btn btn--line btn--sm" data-act="seller" data-s="rejected">${t('reject')}</button>`}`)).join('') || emptyBox(t('noReq'), ''),
    sellers: () => rest.map(p => person(p, p.seller_status === 'approved' ? `<button class="btn btn--bad btn--sm" data-act="seller" data-s="banned">${t('ban')}</button>` : `<button class="btn btn--line btn--sm" data-act="seller" data-s="approved">${t('unban')}</button>`)).join('') || emptyBox(t('noSellers'), ''),
    objects: () => objs.map(l => mini(l, `${l.status === 'blocked' ? mb('restore', 'restore') : mb('hide', 'hide')}${mb('del', 'del', 'is-bad')}`)).join('') || emptyBox(t('mineEmpty'), ''),
  }[tab] || (() => '');
  view.innerHTML = `<div class="narrow narrow--w"><h1>${t('admin')}</h1><nav class="tabs">${[['requests', wait.length], ['sellers', rest.length], ['objects', '']].map(([k, n]) => `<a href="#/admin/${k}" ${k === tab ? 'aria-current="page"' : ''}>${t(k)}${n ? `<b>${n}</b>` : ''}</a>`).join('')}</nav>${body()}</div>`;
}

/* ---------------- маршруты ---------------- */
let depth = 0;
async function route() {
  seq++;
  document.title = `${t('h1')} · Юсуф Бунёдкор`;
  if (mode === 'off') { view.innerHTML = emptyBox(t('offH'), t('offSub'), `<a class="btn btn--accent" href="../">${t('home')}</a>`); return; }
  if (!api) return;                                          // ещё подключаемся: старт сам вызовет route()
  const [path, qs = ''] =(location.hash.slice(1) || '/').split('?'), [, page, arg] = path.split('/');
  try {
    if (page === 'item') await pageItem(arg || '');
    else if (page === 'new') await pageForm();
    else if (page === 'edit') await pageForm(arg);
    else if (page === 'my') await pageMine();
    else if (page === 'seller') pageSeller();
    else if (page === 'admin') await pageAdmin(arg);
    else pageCatalog(qs);
  } catch (e) { view.innerHTML = emptyBox(errText(e), '', `<button class="btn btn--line" data-act="reload">${t('retry')}</button>`); }
}
addEventListener('hashchange', () => { depth++; closeAll(); route(); scrollTo(0, 0); });

function onUser(user, event) {
  const was = me?.id; me = user; drawHead();
  if (event === 'PASSWORD_RECOVERY') { newPassword(); return; }
  if (user?.id === was) return;
  $('dialog.dlg--auth')?.close();
  // каталог и объект при входе не перезагружаем, остальные страницы зависят от прав
  if (/^#\/(new|edit|my|seller|admin)/.test(location.hash)) route();
  if (user && (!user.profile.phone || !user.profile.full_name)) editProfile();
}

/* ---------------- клики ---------------- */
const ACT = {
  lang: b => { setLang(b.dataset.l); drawHead(); if (!$('#obj')) route(); },   // открытую форму не стираем
  login: () => auth(), auth: b => auth(b.dataset.t), close: b => b.closest('dialog').close(),
  google: b => busy(b, () => { try { sessionStorage.setItem('yb-back', location.hash); } catch { /* нет доступа */ } return api.google(); }),
  logout: b => busy(b, async () => { await api.signOut(); location.hash = '#/'; }),
  profile: () => editProfile(),
  sheet: () => { const open = document.body.classList.toggle('sheet'); if (!open) $('.bar').scrollIntoView({ block: 'start' }); },
  reset: () => { document.body.classList.remove('sheet'); history.replaceState(null, '', '#/'); pageCatalog(''); },
  more: b => busy(b, () => load(+b.dataset.n)), retry: () => load(), reload: () => route(),
  back: () => { if (depth) history.back(); else location.hash = '#/'; },
  slide: b => { const c = b.closest('.car'); slideTo(c, slideAt(c) + +b.dataset.d); },
  thumb: b => slideTo($('#gal .car'), +b.dataset.i),
  zoom: b => { if (!b.closest('.zoom')) zoom(+b.dataset.i); },
  copy: async b => { try { await navigator.clipboard.writeText(b.dataset.v); toast(t('copied')); } catch { toast(b.dataset.v); } },
  share: async () => { const d = { title: view.item.title, url: location.href }; if (navigator.share) await navigator.share(d).catch(() => {}); else { try { await navigator.clipboard.writeText(d.url); toast(t('copied')); } catch { toast(d.url); } } },
  archive: b => setStatus(b, 'archived'), restore: b => setStatus(b, 'active'), hide: b => setStatus(b, 'blocked'),
  del: async b => { const l = rowOf(b); if (await ask(t('delQ'), `${esc(l.title)}. ${t('delSub')}`, t('del')) !== null) busy(b, async () => { await api.remove(l); await route(); }); },
  seller: async b => {
    const id = b.closest('[data-id]').dataset.id, s = b.dataset.s;
    const why = s === 'approved' ? '' : await ask(t(s === 'banned' ? 'banQ' : 'reject'), s === 'banned' ? t('banSub') : '', t(s === 'banned' ? 'ban' : 'reject'), true);
    if (why !== null) busy(b, async () => { await api.setSeller(id, s, why); await route(); });
  },
};
const rowOf = b => view.rows.find(l => l.id === b.closest('[data-id]').dataset.id);
const setStatus = (b, s) => busy(b, async () => { await api.setStatus(rowOf(b).id, s); await route(); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  $$('.acc[open]').forEach(a => { if (!a.contains(e.target) || e.target.closest('.acc__m a, .acc__m button')) a.open = false; });
  if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b);
});
// тап мимо открытого фильтра только закрывает его
document.addEventListener('click', e => {
  if (document.body.classList.contains('sheet') && !e.target.closest('#side')) { e.preventDefault(); e.stopPropagation(); document.body.classList.remove('sheet'); }
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('sheet'); });

/* ---------------- старт ---------------- */
(async () => {
  if (mode !== 'off') {
    api = await (await import(mode === 'live' ? './api.js' : './demo.js')).createApi();
    const back = (() => { try { const h = sessionStorage.getItem('yb-back'); sessionStorage.removeItem('yb-back'); return h; } catch { return null; } })();
    const q = new URLSearchParams(location.search), reset = q.has('reset'), failed = q.get('error_description');
    me = await api.start(onUser).catch(() => null);
    // убираем служебные параметры входа и возвращаем человека туда, откуда он ушёл в Google
    if (location.search) history.replaceState(null, '', location.pathname + (location.hash || back || ''));
    if (failed) toast(errText(failed), true);
    if (reset && me) newPassword();
  }
  drawHead(); await route();
  if (me && (!me.profile.phone || !me.profile.full_name) && !$('dialog[open]')) editProfile();
})();

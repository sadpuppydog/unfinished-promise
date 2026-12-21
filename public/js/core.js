// =============================================================
//  前端核心：API、狀態、畫面切換、彈出框、共用元件
// =============================================================
export const app = {
  state: null,      // 伺服器回傳的遊戲狀態
  content: null,    // 公開內容（無答案）
  media: {},        // 哪些影片檔存在
  screen: null,     // { name, params }
  local: {},        // 各畫面暫存
  fast: new URLSearchParams(location.search).has('fast'),
};
const screens = {};
export function register(defs) { Object.assign(screens, defs); }

// ---------- HTML 樣板（自動跳脫） ----------
const RAW = Symbol('raw');
export const raw = (s) => ({ [RAW]: String(s ?? '') });
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += render(vals[i]);
  });
  return raw(out);
}
function render(v) {
  if (v == null || v === false) return '';
  if (Array.isArray(v)) return v.map(render).join('');
  if (typeof v === 'object' && RAW in v) return v[RAW];
  return esc(v);
}
export const nl = (s) => raw(esc(s).replace(/\n/g, '<br>'));
export const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
export const LETTERS = 'ABCDEF';

// ---------- API ----------
export async function api(path, body) {
  const opt = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  let r;
  try { r = await fetch(path, opt); } catch {
    throw Object.assign(new Error('網路連線中斷，請確認網路後再試一次。'), { code: 'network' });
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { app.state = null; go('login'); }
  if (!r.ok) throw Object.assign(new Error(j.message || '發生錯誤'), { code: j.error, data: j, status: r.status });
  if (j.state) app.state = j.state;
  return j;
}
export async function act(type, extra = {}) {
  const j = await api('/api/action', { type, ...extra });
  return j.result;
}
// 動作失敗時顯示錯誤彈出框
export async function tryAct(type, extra) {
  try { return await act(type, extra); } catch (e) { popup({ title: '無法完成', text: e.message }); throw e; }
}

// ---------- 畫面 ----------
const root = () => document.getElementById('stage');

// ---------- 行為紀錄（送到 /api/log，後台依格子整理）----------
const logQ = [];
let logTimer = null;
let viewAt = Date.now();
// 目前所在的格子與題號（一般格作答、AI、事件格）
function where() {
  const n = app.screen && app.screen.name;
  if ((n === 'question' || n === 'aiChat') && app.local.q) return { cell: app.local.q.cell, q: app.local.q.q };
  const st = app.state && app.state.stage;
  if (st && st.event && /^event/.test(n || '')) return { cell: st.event.cell, q: st.event.q };
  if (n === 'review' && app.screen.params) return { cell: app.screen.params.id };
  return {};
}
export function track(t, data = {}) {
  if (!app.state || !app.state.user) return;
  logQ.push({ t, at: Date.now(), s: app.screen && app.screen.name, ...where(), ...data });
  clearTimeout(logTimer);
  logTimer = setTimeout(flushLog, logQ.length >= 30 ? 0 : 4000);
}
export function flushLog(beacon) {
  clearTimeout(logTimer);
  if (!logQ.length) return Promise.resolve();
  const body = JSON.stringify({ events: logQ.splice(0) });
  if (beacon && navigator.sendBeacon) { navigator.sendBeacon('/api/log', new Blob([body], { type: 'application/json' })); return; }
  return fetch('/api/log', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
function leaveView() {
  if (app.screen) track('view', { s: app.screen.name, ms: Date.now() - viewAt });
  viewAt = Date.now();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { leaveView(); flushLog(true); } else viewAt = Date.now();
});
const btnText = (el) => ((el.innerText || '').split('\n').map((x) => x.trim()).find(Boolean) || el.getAttribute('aria-label') || '').slice(0, 40);

export function go(name, params = {}) {
  leaveView();
  closeModal(true);
  if (app.screen && screens[app.screen.name] && screens[app.screen.name].leave) screens[app.screen.name].leave();
  app.screen = { name, params };
  paint();
}
export function paint() {
  const s = screens[app.screen.name];
  if (!s) { root().innerHTML = `<p>找不到畫面 ${esc(app.screen.name)}</p>`; return; }
  root().innerHTML = render(s.render(app.screen.params));
  root().dataset.screen = app.screen.name;
  if (s.mount) s.mount(root(), app.screen.params);
  if (app.onPaint) app.onPaint();
}
export const S = () => app.state && app.state.stage;
// 全開模式
export const isTester = () => !!(app.state && app.state.user && app.state.user.tester);
export const showKey = () => isTester() && app.devKey !== false;
export const keyMark = (on) => (on && showKey() ? raw('<span class="dev-key">正解</span>') : '');
export const CT = () => app.content;

// 事件委派：data-on="名稱" data-arg="參數"
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-on]');
  if (!el) return;
  const name = el.dataset.on;
  const modalEl = el.closest('.modal-layer');
  const dis = el.disabled || el.getAttribute('aria-disabled') === 'true' || el.classList.contains('disabled') || el.classList.contains('locked');
  track('click', { on: name, arg: el.dataset.arg, txt: btnText(el), m: modalEl ? modalTitle(modalEl) : undefined, dis: dis ? 1 : undefined });
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  const handlers = modalEl && modalState.handlers ? modalState.handlers : (screens[app.screen?.name]?.on || {});
  const fn = handlers[name] || globalHandlers[name];
  if (fn) { ev.preventDefault(); fn(el.dataset.arg, el, ev); }
});
export const globalHandlers = {
  closeModal: () => closeModal(),
};

// ---------- 彈出框 ----------
const modalState = { handlers: null, onClose: null };
export function modal(content, { handlers = {}, onClose, cls = '', dismiss = true } = {}) {
  closeModal(true);
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${render(content)}</div>`;
  if (dismiss) layer.addEventListener('mousedown', (e) => { if (e.target === layer) closeModal(); });
  root().appendChild(layer);
  track('modal', { m: modalTitle(layer), title: cls });
  modalState.handlers = { ...globalHandlers, ...handlers };
  modalState.onClose = onClose;
  const f = layer.querySelector('[autofocus], .btn-primary, button');
  if (f) f.focus({ preventScroll: true });
  return layer;
}
function modalTitle(layer) {
  const h = layer.querySelector('h1, h2, h3, h4, .pop-title, .clue-title');
  return (h ? h.innerText : layer.innerText).replace(/\s+/g, ' ').trim().slice(0, 40);
}
export function closeModal(silent) {
  const m = document.querySelector('.modal-layer');
  if (m) m.remove();
  const cb = modalState.onClose;
  modalState.handlers = null; modalState.onClose = null;
  if (!silent && cb) cb();
}
// 一般提示彈出框（標題＋文字＋「知道了」）
export function popup({ title, text, btn = '知道了', icon = '', onClose }) {
  return modal(html`
    ${icon ? html`<div class="pop-icon ${icon}">${raw(ICONS[icon] || '')}</div>` : ''}
    <h3 class="pop-title ${icon ? 'center' : ''}">${title}</h3>
    ${text ? html`<p class="pop-text">${nl(text)}</p>` : ''}
    <button class="btn btn-primary btn-block" data-on="closeModal">${btn}</button>
  `, { onClose, cls: 'pop' });
}
export function confirmBox({ title, text, ok = '確定', cancel = '取消', onOk, danger }) {
  return modal(html`
    <h3 class="pop-title">${title}</h3>
    <p class="pop-text">${nl(text)}</p>
    <div class="pop-actions">
      <button class="btn ${danger ? 'btn-orange' : 'btn-primary'} btn-block" data-on="ok">${ok}</button>
      <button class="btn btn-ghost btn-block" data-on="closeModal">${cancel}</button>
    </div>
  `, { cls: 'pop', handlers: { ok: () => { closeModal(true); onOk && onOk(); } } });
}

// ---------- 圖示（簡單 SVG） ----------
export const ICONS = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.5V7.5a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5h4l5-4v13l-5-4H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9.5h4l5-4v13l-5-4H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M3 5.5c3-1.5 6-1.5 9 .5 3-2 6-2 9-.5V19c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5z M12 6v13.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  rules: '<svg viewBox="0 0 24 24"><rect x="5" y="3.5" width="14" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 4.5h2.5l2 10.5h10.5l2-7.5H7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="9.5" cy="19" r="1.5" fill="currentColor"/><circle cx="16.5" cy="19" r="1.5" fill="currentColor"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M5 8.5h14l-1 12H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 8.5V7a3 3 0 016 0v1.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.5 6 .7-4.5 4.1 1.2 5.9L12 16.8 6.7 19.7l1.2-5.9L3.4 9.7l6-.7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  starFill: '<svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.5 6 .7-4.5 4.1 1.2 5.9L12 16.8 6.7 19.7l1.2-5.9L3.4 9.7l6-.7z" fill="currentColor"/></svg>',
  coin: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="7" rx="7" ry="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  arrowL: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrowR: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="9" cy="10" r="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9.5v4.5l2.5 1.5M9.5 3h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3.5 6.5h6l2 2h9v10.5h-17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-2.5-6.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16" stroke="currentColor" stroke-width="1.6"/></svg>',
  video: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 9v6l5-3z" fill="currentColor"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5v5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="16.3" r="1.2" fill="currentColor"/></svg>',
  ai: '<svg viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.6 2.6M15.4 15.4L18 18M6 18l2.6-2.6M15.4 8.6L18 6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16v10H10l-4 3.5v-3.5H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
};
export const icon = (n, cls = '') => raw(`<span class="ic ${cls}">${ICONS[n] || ''}</span>`);

// ---------- 共用元件 ----------
export function brand(small) {
  return html`<div class="brand ${small ? 'small' : ''}"><div class="brand-zh">未完成的約定</div><div class="brand-en">THE UNFINISHED PROMISE</div></div>`;
}
// 照片占位（Figma 以「[照片：…]」標示，正式素材可放入 /assets/clues/）
export function photo(label, cls = '', img = '') {
  if (img) return html`<div class="photo has-img ${cls}"><img src="/assets/${img}" alt="${label}"></div>`;
  return html`<div class="photo ${cls}">${icon('image', 'photo-ic')}<span>[照片：${label}]</span></div>`;
}
export function stars(n, total = 5) {
  return html`<span class="stars">${[...Array(total)].map((_, i) => icon(i < n ? 'starFill' : 'star', i < n ? 'on' : 'off'))}</span>`;
}
export function starCount(total) {
  return (app.content.rules.stars.find(([min]) => total >= min) || [0, 1])[1];
}
// 1280×720 舞台等比縮放
export function fitStage() {
  const el = document.getElementById('stage');
  const w = window.innerWidth - (app.devWidth || 0); // 全開模式工具列占用的寬度
  const k = Math.min(w / 1280, window.innerHeight / 720);
  el.style.left = w / 2 + 'px';
  el.style.transform = `translate(-50%, -50%) scale(${k})`;
}
window.addEventListener('resize', fitStage);

// 頂部提示列（例如購買成功）
export function toast(content, ms = 3200) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = render(content);
  document.getElementById('stage').appendChild(el);
  setTimeout(() => el.remove(), ms);
  return el;
}

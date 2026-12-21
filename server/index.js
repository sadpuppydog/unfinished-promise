'use strict';
// =============================================================
//  未完成的約定 — 伺服器入口（只用 Node.js 內建模組，免安裝套件）
//  啟動：node server/index.js     預設 http://localhost:8080
// =============================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
loadEnv(path.join(__dirname, '..', '.env')); // 必須在載入 db 之前（DATA_DIR）
const db = require('./db');
const game = require('./game');
const ai = require('./ai');
const log = require('./log');
const report = require('./report');
const C = require('./content');

const PORT = Number(process.env.PORT || 8080);
const PUBLIC = path.join(__dirname, '..', 'public');
const MEDIA = process.env.MEDIA_DIR || path.join(PUBLIC, 'media');
const SESSION_DAYS = 14;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

db.load();

// ---------- 小工具 ----------
function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
function hashPw(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(pw), salt, 32).toString('hex') };
}
function checkPw(user, pw) {
  const h = crypto.scryptSync(String(pw), user.salt, 32);
  return crypto.timingSafeEqual(h, Buffer.from(user.hash, 'hex'));
}
function send(res, code, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > 1e6) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((s) => s.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}
function sessionUser(req) {
  const t = cookies(req).up_session;
  const s = t && db.data.sessions[t];
  if (!s || s.exp < Date.now()) return null;
  return db.data.users[s.userId] || null;
}
function findUserBySid(sid) {
  const key = String(sid || '').trim().toLowerCase();
  return Object.values(db.data.users).find((u) => u.sid.toLowerCase() === key) || null;
}
function createUser({ sid, password, name }) {
  sid = String(sid || '').trim();
  if (!sid || !password) throw new Error('學號與密碼必填');
  if (findUserBySid(sid)) throw new Error(`學號 ${sid} 已存在`);
  const id = db.nextId('u');
  db.data.users[id] = { id, sid, name: String(name || sid).trim().slice(0, 12), ...hashPw(password), createdAt: Date.now(), runs: [] };
  db.save();
  return db.data.users[id];
}
function pruneGuestData() {
  const now = Date.now();
  for (const [token, session] of Object.entries(db.data.sessions)) if (session.exp < now) delete db.data.sessions[token];
  const active = new Set(Object.values(db.data.sessions).map((session) => session.userId));
  const gone = new Set();
  for (const [id, user] of Object.entries(db.data.users)) {
    if (!user.guest || active.has(id) || now - user.createdAt < 864e5) continue;
    for (const runId of user.runs || []) delete db.data.runs[runId];
    delete db.data.users[id];
    gone.add(id);
  }
  if (gone.size && db.data.events) db.data.events = db.data.events.filter((e) => !gone.has(e.uid)); // 訪客的行為紀錄一起清掉
}
function createGuestUser(mode) {
  pruneGuestData();
  const id = db.nextId('u');
  const perfectMode = mode === 'perfect';
  const exploreMode = mode === 'explore';
  const suffix = crypto.randomBytes(4).toString('hex');
  const user = {
    id, sid: `guest-${suffix}`, name: perfectMode ? '滿分體驗者' : exploreMode ? '全覽體驗者' : '訪客調查員',
    guest: true, perfectMode, exploreMode, tester: false, createdAt: Date.now(), runs: [],
  };
  db.data.users[id] = user;
  if (perfectMode) game.createPerfectRun(user); else if (exploreMode) game.createExploreRun(user); else game.newRun(user);
  db.save();
  return user;
}
function startSession(req, res, user, maxAge = SESSION_DAYS * 86400) {
  const token = crypto.randomBytes(32).toString('hex');
  db.data.sessions[token] = { userId: user.id, exp: Date.now() + maxAge * 1000 };
  pruneGuestData();
  user.lastLogin = Date.now(); db.save();
  send(res, 200, { ok: true, state: game.view(user) }, {
    'set-cookie': `up_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`,
  });
}
const isAdmin = (req) => ADMIN_PASSWORD && req.headers['x-admin-key'] &&
  crypto.timingSafeEqual(crypto.createHash('sha256').update(String(req.headers['x-admin-key'])).digest(), crypto.createHash('sha256').update(ADMIN_PASSWORD).digest());

// 登入嘗試次數限制（同一學號 10 分鐘最多 10 次）
const attempts = new Map();
function throttled(key) {
  const now = Date.now(); const a = (attempts.get(key) || []).filter((t) => now - t < 600000);
  attempts.set(key, a);
  return a.length >= 10;
}

// 第一次啟動時建立示範帳號
if (!Object.keys(db.data.users).length && process.env.NO_DEMO !== '1') {
  createUser({ sid: 'demo', password: 'demo1234', name: '示範調查員' });
  console.log('[init] 已建立示範帳號：學號 demo／密碼 demo1234（正式上線前請在管理頁刪除）');
}
// 示範帳號預設開啟「全開模式」（檢視用）
for (const u of Object.values(db.data.users)) if (u.sid === 'demo' && u.tester === undefined) { u.tester = true; db.save(); }
db.data.reviewNotes = db.data.reviewNotes || [];

// ---------- API ----------
const routes = {
  'POST /api/login': async (req, res, body) => {
    const sid = String(body.sid || '').trim(); const pw = String(body.password || '');
    if (!sid || !pw) return send(res, 400, { error: 'empty', message: '還有欄位沒有填寫，請完成後再送出。' });
    if (throttled(sid.toLowerCase())) return send(res, 429, { error: 'throttled', message: '嘗試次數過多，請 10 分鐘後再試。' });
    const user = findUserBySid(sid);
    if (!user || !checkPw(user, pw)) {
      attempts.get(sid.toLowerCase()).push(Date.now());
      return send(res, 401, { error: 'invalid', message: '學號或密碼錯誤' });
    }
    log.simple(user, user.currentRun && db.data.runs[user.currentRun], 'login');
    startSession(req, res, user);
  },
  'POST /api/guest-login': async (req, res, body) => {
    if (process.env.NO_GUEST === '1') return send(res, 403, { error: 'disabled', message: '訪客模式目前未開放。' });
    const mode = ['guest', 'perfect', 'explore'].includes(body.mode) ? body.mode : 'guest';
    const user = createGuestUser(mode);
    startSession(req, res, user, 12 * 60 * 60);
  },
  'POST /api/logout': async (req, res) => {
    const t = cookies(req).up_session;
    const lu = t && db.data.sessions[t] && db.data.users[db.data.sessions[t].userId];
    if (lu) log.simple(lu, lu.currentRun && db.data.runs[lu.currentRun], 'logout');
    if (t) { delete db.data.sessions[t]; db.save(); }
    send(res, 200, { ok: true }, { 'set-cookie': 'up_session=; Path=/; Max-Age=0' });
  },
  'GET /api/state': async (req, res, body, user) => send(res, 200, { state: game.view(user) }),
  'POST /api/action': async (req, res, body, user) => {
    const run = game.currentRun(user); const ctx = log.actionContext(run, body);
    let out;
    try { out = game.act(user, body); } catch (e) { if (e instanceof game.GameError) log.action(user, run, ctx, body, null, e); throw e; }
    log.action(user, run, ctx, body, out && out.result, null);
    send(res, 200, out);
  },
  // 只發生在畫面上的行為（點擊、彈出框、停留時間），前端批次送來
  'POST /api/log': async (req, res, body, user) => {
    const n = log.ui(user, game.currentRun(user), body.events);
    send(res, 200, { ok: true, n });
  },
  'GET /api/content': async (req, res) => send(res, 200, publicContent()),
  'GET /api/media': async (req, res) => {
    const has = (n) => fs.existsSync(path.join(MEDIA, n + '.mp4'));
    send(res, 200, { intro: has('intro'), truth1: has('truth1'), truth2: has('truth2') });
  },
  'POST /api/ai/ask': async (req, res, body, user) => {
    const model = String(body.model || ''); const kind = ai.KIND_LABEL[body.kind] ? body.kind : 'free';
    const text = String(body.text || '').slice(0, 500);
    if (kind === 'free' && !text.trim()) return send(res, 400, { error: 'empty', message: '請輸入問題' });
    const ctx = game.aiContext(user, String(body.cell));
    const used = Object.keys(ctx.c.aiT[ctx.q] || {});
    if (!used.includes(model)) return send(res, 403, { error: 'not_started', message: '請先選擇 AI 並開始提問。' });
    const history = Array.isArray(body.history) ? body.history.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').map((m) => ({ role: m.role, content: m.content.slice(0, 800) })) : [];
    const out = await ai.callProvider(model, ctx, kind, text, history);
    const asks = game.recordAsk(ctx.st, ctx.c, model);
    db.data.aiLogs.push({
      at: Date.now(), userId: user.id, sid: user.sid, run: ctx.run.id, stage: ctx.st.no, cell: ctx.meta.id, q: ctx.q + 1,
      model, kind, text, reply: out.reply, offline: out.offline,
    });
    log.simple(user, ctx.run, 'ai_ask', { model, modelName: ai.MODELS[model] && ai.MODELS[model].model(), kind, len: text.length, offline: !!out.offline, n: asks }, { cell: ctx.meta.id, q: ctx.q });
    db.save();
    send(res, 200, { reply: out.reply, offline: out.offline, asks, kindLabel: ai.KIND_LABEL[kind] });
  },

  // ----- 全開模式：修改意見 -----
  'GET /api/dev/notes': async (req, res, body, user) => {
    if (!game.isTester(user)) return send(res, 403, { message: '沒有開啟全開模式' });
    send(res, 200, { notes: db.data.reviewNotes });
  },
  'POST /api/dev/note': async (req, res, body, user) => {
    if (!game.isTester(user)) return send(res, 403, { message: '沒有開啟全開模式' });
    const text = String(body.text || '').trim().slice(0, 2000);
    if (!text) return send(res, 400, { message: '請輸入修改意見' });
    const note = { id: db.nextId('n'), at: Date.now(), sid: user.sid, name: user.name, screen: String(body.screen || '').slice(0, 40),
      label: String(body.label || '').slice(0, 80), context: String(body.context || '').slice(0, 300), text, done: false };
    db.data.reviewNotes.push(note); db.save();
    send(res, 200, { note });
  },
  'POST /api/dev/note-update': async (req, res, body, user) => {
    if (!game.isTester(user)) return send(res, 403, { message: '沒有開啟全開模式' });
    const i = db.data.reviewNotes.findIndex((n) => n.id === body.id);
    if (i < 0) return send(res, 404, { message: '找不到這則意見' });
    if (body.delete) db.data.reviewNotes.splice(i, 1); else db.data.reviewNotes[i].done = !!body.done;
    db.save(); send(res, 200, { ok: true });
  },
  'GET /api/dev/notes.csv': async (req, res, body, user) => {
    if (!game.isTester(user)) return send(res, 403, { message: '沒有開啟全開模式' });
    notesCsv(res);
  },

  // ----- 管理者 -----
  'GET /api/admin/export/review-notes.csv': async (req, res) => notesCsv(res),
  'POST /api/admin/tester': async (req, res, body) => {
    const u = findUserBySid(body.sid); if (!u) return send(res, 404, { message: '找不到學號' });
    u.tester = !!body.on; db.save(); send(res, 200, { ok: true, tester: u.tester });
  },
  'GET /api/admin/users': async (req, res) => {
    const users = Object.values(db.data.users).map((u) => ({
      id: u.id, sid: u.sid, name: u.name, tester: !!u.tester, createdAt: u.createdAt, lastLogin: u.lastLogin || null,
      runs: (u.runs || []).map((r) => db.data.runs[r]).filter(Boolean).map(game.runSummary),
    }));
    send(res, 200, { users, aiConfigured: Object.fromEntries(Object.entries(ai.MODELS).map(([k, m]) => [k, !!m.key()])) });
  },
  'POST /api/admin/users': async (req, res, body) => {
    const rows = Array.isArray(body.users) ? body.users : [];
    const created = []; const errors = [];
    for (const r of rows) {
      try { created.push(createUser(r).sid); } catch (e) { errors.push(`${r.sid || '(空白)'}：${e.message}`); }
    }
    send(res, 200, { created, errors });
  },
  'POST /api/admin/password': async (req, res, body) => {
    const u = findUserBySid(body.sid); if (!u) return send(res, 404, { message: '找不到學號' });
    Object.assign(u, hashPw(body.password));
    for (const [t, s] of Object.entries(db.data.sessions)) if (s.userId === u.id) delete db.data.sessions[t];
    db.save(); send(res, 200, { ok: true });
  },
  'POST /api/admin/delete': async (req, res, body) => {
    const u = findUserBySid(body.sid); if (!u) return send(res, 404, { message: '找不到學號' });
    for (const r of u.runs || []) delete db.data.runs[r];
    db.data.events = (db.data.events || []).filter((e) => e.uid !== u.id);
    for (const [t, s] of Object.entries(db.data.sessions)) if (s.userId === u.id) delete db.data.sessions[t];
    delete db.data.users[u.id]; db.save(); send(res, 200, { ok: true });
  },
  'GET /api/admin/export/records.csv': async (req, res) => {
    const rows = [['學號', '名稱', '輪次', '關卡', '線索數', '學習分數', '遊戲分數', '協助分數', '完成格數', '連線', 'AI次數', '提示次數', '結果', '推理正確', '開始時間', '完成時間']];
    for (const u of Object.values(db.data.users)) {
      for (const rid of u.runs || []) {
        const r = db.data.runs[rid]; if (!r) continue;
        const s = game.runSummary(r);
        for (const st of s.stages) {
          if (!st) continue;
          rows.push([u.sid, u.name, s.round, st.no, st.clueCount ?? '', st.learning, st.gameScore ?? '', st.assist, st.done, st.lines, st.aiUses, st.hintUses,
            { reason: '推理', direct: '直接揭曉', remedial: '補救學習' }[st.outcome] || (st.settled ? '' : '進行中'),
            st.reason ? (st.reason.correct ? '是' : '否') : '', new Date(s.startedAt).toISOString(), s.finishedAt ? new Date(s.finishedAt).toISOString() : '']);
        }
      }
    }
    sendCsv(res, 'records.csv', rows);
  },
  // 單一學生：每輪、每關、25 格的行為紀錄
  'GET /api/admin/report': async (req, res) => {
    const sid = new URL(req.url, 'http://x').searchParams.get('sid');
    const u = findUserBySid(sid); if (!u) return send(res, 404, { message: '找不到學號' });
    send(res, 200, report.userReport(u));
  },
  'GET /api/admin/export/events.csv': async (req, res) => sendCsv(res, 'events.csv', report.eventsCsv()),
  'GET /api/admin/export/cells.csv': async (req, res) => sendCsv(res, 'cells.csv', report.cellsCsv()),
  'GET /api/admin/export/behaviors.csv': async (req, res) => sendCsv(res, 'behaviors.csv', report.behaviorsCsv()),
  'GET /api/admin/export/ai-logs.csv': async (req, res) => {
    const rows = [['時間', '學號', '關卡', '格子', '題號', 'AI', '類型', '提問', '回覆', '離線回覆']];
    for (const l of db.data.aiLogs) rows.push([new Date(l.at).toISOString(), l.sid, l.stage, l.cell, l.q, l.model, ai.KIND_LABEL[l.kind] || l.kind, l.text, l.reply, l.offline ? '是' : '']);
    sendCsv(res, 'ai-logs.csv', rows);
  },
};
function notesCsv(res) {
  const rows = [['時間', '學號', '畫面代號', '畫面名稱', '當時狀態', '修改意見', '已處理']];
  for (const n of db.data.reviewNotes) rows.push([new Date(n.at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }), n.sid, n.screen, n.label, n.context, n.text, n.done ? '是' : '']);
  sendCsv(res, 'review-notes.csv', rows);
}
function sendCsv(res, name, rows) {
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"` });
  res.end('﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n'));
}

// 給前端的公開內容（不含任何答案）
function publicContent() {
  const strip = (s) => {
    const { answer, wrongWhy, ...rest } = s; // 推理答案不外流
    return rest;
  };
  return {
    board: C.BOARD, items: C.ITEMS, story: C.STORY, intro: C.INTRO, rules: C.RULES,
    guestEnabled: process.env.NO_GUEST !== '1',
    stages: { 1: strip(C.STAGES[1]), 2: strip(C.STAGES[2]) },
    events: Object.fromEntries([1, 2].map((no) => [no, Object.fromEntries(Object.entries(C.EVENTS[no]).map(([k, e]) => [k, {
      no: e.no, title: e.title, mode: e.mode, modeName: e.modeName, special: e.special, desc: e.desc, instruction: e.instruction,
      rule: e.rule, note: e.note, successTitle: e.successTitle, failText: e.failText, okWord: e.okWord, ngWord: e.ngWord, seconds: e.seconds || null,
    }]))])),
    remedial: C.REMEDIAL.map((r) => ({ topic: r.topic, q: r.q, o: r.o })),
    lines: game.LINES,
  };
}
// 結算後才公開推理答案
routes['GET /api/reveal'] = async (req, res, body, user) => {
  const no = Number(new URL(req.url, 'http://x').searchParams.get('stage'));
  const run = db.data.runs[user.currentRun];
  const st = run && run.stages[no];
  if (!st || !st.truthWatched) return send(res, 403, { message: '尚未揭曉' });
  send(res, 200, { answer: C.STAGES[no].answer, wrongWhy: C.STAGES[no].wrongWhy });
};

// ---------- 靜態檔 ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };
function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel === '/admin') rel = '/admin.html';
  const base = rel.startsWith('/media/') ? MEDIA : PUBLIC;
  const file = path.normalize(path.join(base, rel.startsWith('/media/') ? rel.slice(6) : rel));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      if (!path.extname(rel)) return serveStatic(req, res, '/index.html'); // SPA
      res.writeHead(404); return res.end('Not found');
    }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    const cache = /\.(png|jpg|jpeg|mp4|webm|woff2)$/.test(file) ? 'public, max-age=86400' : 'no-cache';
    if (range && /^bytes=/.test(range)) { // 影片拖曳需要 Range
      const [s, e] = range.replace('bytes=', '').split('-');
      const start = Number(s) || 0; const end = e ? Number(e) : stat.size - 1;
      res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${stat.size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'content-type': type, 'content-length': stat.size, 'cache-control': cache, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const key = `${req.method} ${url.pathname}`;
  const handler = routes[key];
  if (!handler) {
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
    return serveStatic(req, res, url.pathname);
  }
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    if (url.pathname.startsWith('/api/admin/')) {
      if (!ADMIN_PASSWORD) return send(res, 403, { message: '尚未設定 ADMIN_PASSWORD，管理功能停用。' });
      if (!isAdmin(req)) return send(res, 401, { message: '管理密碼錯誤' });
      return await handler(req, res, body);
    }
    const open = ['POST /api/login', 'POST /api/guest-login', 'POST /api/logout', 'GET /api/content', 'GET /api/media'];
    let user = null;
    if (!open.includes(key)) {
      user = sessionUser(req);
      if (!user) return send(res, 401, { error: 'auth', message: '請重新登入' });
    }
    await handler(req, res, body, user);
  } catch (e) {
    if (e instanceof game.GameError) return send(res, 400, { error: e.code, message: e.message, ...(e.extra || {}) });
    console.error(e);
    send(res, 500, { error: 'server', message: '伺服器發生錯誤，請稍後再試。' });
  }
});

server.listen(PORT, () => {
  console.log(`未完成的約定 已啟動：http://localhost:${PORT}`);
  console.log(`AI 金鑰：GPT ${ai.MODELS.gpt.key() ? '✓' : '✗（離線提示）'}  Gemini ${ai.MODELS.gemini.key() ? '✓' : '✗（離線提示）'}  Claude ${ai.MODELS.claude.key() ? '✓' : '✗（離線提示）'}`);
  if (!ADMIN_PASSWORD) console.log('提醒：未設定 ADMIN_PASSWORD，管理頁 /admin 停用。');
});

module.exports = { createUser, findUserBySid };

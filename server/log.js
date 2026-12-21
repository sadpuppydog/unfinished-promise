'use strict';
// =============================================================
//  行為紀錄（LSA 1–8、行為與成效清單）
//  - 伺服器動作（作答、提示、AI、事件、商店、推理…）在 /api/action 自動記錄
//  - 只發生在畫面上的行為（點開規則、查看線索、按取消、停留時間…）由前端 /api/log 批次送來
//  每筆：{ at, uid, sid, run, round, stg, cell, q, src, t, ok, err, d }
// =============================================================
const db = require('./db');
const C = require('./content');

const CELL = Object.fromEntries(C.CELLS.map((c) => [c.id, c]));
const MAX_EVENTS = 400000; // 安全上限，超過時丟掉最舊的

function list() { return (db.data.events = db.data.events || []); }

function push(ev) {
  const L = list();
  L.push(ev);
  if (L.length > MAX_EVENTS) L.splice(0, L.length - MAX_EVENTS);
  db.save();
}

function base(user, run, extra = {}) {
  const st = run && run.stages[run.stage];
  return {
    at: Date.now(), uid: user.id, sid: user.sid, guest: user.guest ? 1 : undefined,
    run: run ? run.id : null, round: run ? run.round : null, stg: st ? st.no : (run ? run.stage : null),
    ...extra,
  };
}

// /api/action 前：記下當下的格子與題號（作答後題號會往前推）
function actionContext(run, body) {
  const st = run && run.stages[run.stage];
  let cell = body && typeof body.id === 'string' ? body.id : null;
  if (!cell && st && st.event) cell = st.event.cell;
  let q = null;
  if (st && cell && st.cells[cell]) {
    const meta = CELL[cell];
    if (meta && meta.kind === 'event') q = st.event && st.event.cell === cell ? st.event.q : null;
    else q = st.cells[cell].q;
  }
  const c = st && cell && st.cells[cell];
  return { cell, q, hintHave: c && c.hints ? (c.hints[c.q] || 0) : 0, items: st ? { ...st.items } : null, coins: st ? st.coins : null };
}

// 只留需要的欄位
function detail(type, body, result, ctx) {
  const r = result || {};
  switch (type) {
    case 'choose_clues': return { n: Number(body.n) };
    case 'cell_open': return { q: r.q, hintStage: r.hintStage };
    case 'cell_answer': return { answer: body.answer, correct: r.correct, done: !!r.done, aiPaid: r.aiPaid || 0, lines: (r.newLines || []).length, clues: (r.newClues || []).length };
    case 'hint': return { stage: r.stage, review: r.stage <= ctx.hintHave, confirm: !!body.confirm };
    case 'ai_open': return { model: r.model || body.model, modelName: modelName(r.model || body.model), elapsed: r.elapsed, confirm: !!body.confirm };
    case 'ai_close': return { pending: r.pending };
    case 'event_open': case 'event_accept': case 'event_refuse': case 'event_back': case 'event_close': case 'event_start': return {};
    case 'event_use': return { item: body.item };
    case 'event_answer': return { answer: body.answer, correct: r.correct, timeout: r.timeout, finished: !!r.finished, success: r.finished ? !!r.success : undefined, coinGain: r.coinGain };
    case 'buy': return { item: body.item, coins: r.coins };
    case 'reason_submit': return { choice: Number(body.choice) };
    case 'resolve_board': return { outcome: r.outcome };
    case 'remedial_answer': return { i: r.i, answer: r.answer, correct: r.correct };
    case 'explore_stage': return { no: Number(body.no) };
    default: return {};
  }
}
function modelName(m) {
  try { const ai = require('./ai'); return ai.MODELS[m] ? ai.MODELS[m].model() : undefined; } catch { return undefined; }
}

function action(user, runBefore, ctx, body, result, err) {
  const type = body && body.type;
  if (!type || type === 'dev') return; // 全開模式的工具操作不記
  const ev = base(user, runBefore, { cell: ctx.cell, q: ctx.q, src: 'srv', t: type });
  if (err) { ev.ok = 0; ev.err = err.code || 'error'; ev.d = { msg: String(err.message || '').slice(0, 80) }; }
  else { ev.ok = 1; ev.d = detail(type, body, result, ctx); }
  if (type === 'reason_submit' && !err) {
    const st = runBefore.stages[runBefore.stage];
    ev.d.correct = !!(st && st.reason && st.reason.correct);
  }
  push(ev);
}

function simple(user, run, t, d = {}, extra = {}) { push(base(user, run, { src: 'srv', t, ok: 1, d, ...extra })); }

// 前端送來的畫面行為
const UI_TYPES = new Set(['view', 'click', 'modal', 'video']);
function ui(user, run, items) {
  if (!Array.isArray(items)) return 0;
  let n = 0;
  for (const it of items.slice(0, 200)) {
    if (!it || !UI_TYPES.has(it.t)) continue;
    const at = Number(it.at);
    const ev = base(user, run, {
      at: at && Math.abs(Date.now() - at) < 864e5 ? at : Date.now(),
      cell: typeof it.cell === 'string' && CELL[it.cell] ? it.cell : null,
      q: Number.isInteger(it.q) ? it.q : null, src: 'ui', t: it.t,
    });
    const d = {};
    for (const k of ['s', 'on', 'arg', 'txt', 'm', 'title', 'ms', 'dis', 'name', 'act']) {
      if (it[k] == null) continue;
      d[k] = typeof it[k] === 'number' ? it[k] : String(it[k]).slice(0, 60);
    }
    ev.d = d;
    list().push(ev); n++;
  }
  if (n) db.save();
  return n;
}

module.exports = { list, actionContext, action, simple, ui, CELL };

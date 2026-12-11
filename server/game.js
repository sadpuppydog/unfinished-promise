'use strict';
// =============================================================
//  遊戲規則引擎（伺服器端為準）
//  所有計分、判斷對錯、解鎖線索都在這裡完成，前端只負責顯示。
// =============================================================
const C = require('./content');
const db = require('./db');

const CELL = Object.fromEntries(C.CELLS.map((c) => [c.id, c]));
const R = C.RULES;

class GameError extends Error {
  constructor(code, message, extra) { super(message || code); this.code = code; this.extra = extra; }
}
const fail = (code, msg, extra) => { throw new GameError(code, msg, extra); };

// ---------- 可重現的洗牌（同一格每次順序一致） ----------
function seeded(str) {
  let h = 2166136261;
  for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}
function shuffledIdx(n, seed) {
  const r = seeded(seed); const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const FIXED_Q2 = new Set(['E1', 'E2']); // 與 Figma 畫面一致：正解在 A

function q1Order(c) { return c.q1Order || shuffledIdx(4, c.id + 'q1'); }
function q2Order(c) { return FIXED_Q2.has(c.id) ? [0, 1, 2, 3] : shuffledIdx(4, c.id + 'q2'); }
function q3Cards(c) {
  const all = [...c.q3.clue.map((t, i) => ({ t, k: 'clue', ok: i === 0 })), ...c.q3.rule.map((t, i) => ({ t, k: 'rule', ok: i === 0 }))];
  return shuffledIdx(all.length, c.id + 'q3').map((i) => all[i]);
}

// 題目（去掉答案後送給前端）
function questionView(c, q) {
  if (q === 0) {
    return { type: 'pick', n: 1, prompt: '選出文法錯誤的句子', question: '下面哪一個句子有文法錯誤？', options: q1Order(c).map((i) => c.q1[i]) };
  }
  if (q === 1) {
    return { type: 'pick', n: 2, prompt: '找出錯誤的位置，選出正確的改法', question: c.q2.s, options: q2Order(c).map((i) => c.q2.o[i]) };
  }
  return { type: 'reason', n: 3, prompt: '把選項拖曳到空格，完成文法推理', question: `想一想：為什麼要把 ${c.q3.from} 改成 ${c.q3.to}？`, cards: q3Cards(c).map(({ t, k }) => ({ t, k })) };
}
function checkAnswer(c, q, ans) {
  if (q === 0) { const o = q1Order(c); return Number.isInteger(ans) && o[ans] === 0; }
  if (q === 1) { const o = q2Order(c); return Number.isInteger(ans) && o[ans] === 0; }
  const cards = q3Cards(c);
  return Array.isArray(ans) && ans.length === 2 && cards[ans[0]] && cards[ans[1]] &&
    cards[ans[0]].t === c.q3.clue[0] && cards[ans[1]].t === c.q3.rule[0];
}
const reasonSentence = (c) => `因為有 ${c.q3.clue[0]}，所以要使用 ${c.q3.rule[0]}`;

// ---------- 建立新資料 ----------
function newStage(no) {
  const cells = {};
  for (const row of C.BOARD) for (const id of row) cells[id] = { st: 'new', q: 0, hints: {}, ai: {}, aiAsk: {}, aiT: {}, aiPaid: {} };
  return {
    no, phase: 'mission', clueCount: null,
    learning: 0, coins: 0, assist: R.assistStart, items: { magnifier: 0, ticket: 0, musicbox: 0 },
    cells, lines: [], notes: [], event: null,
    reason: null, outcome: null, remedial: null, truthWatched: false,
    settled: false, gameScore: null, aiUses: 0, hintUses: 0, aiAsks: 0,
    startedAt: Date.now(),
  };
}
function newRun(user) {
  const d = db.data;
  const id = db.nextId('r');
  const prev = (user.runs || []).map((rid) => d.runs[rid]).filter(Boolean);
  const run = {
    id, userId: user.id, round: prev.length + 1, startedAt: Date.now(), finishedAt: null,
    // 重玩時：之前看過影片／規則 → 仍從開場影片開始（依說明：「點擊後從開場影片開始新的一輪」）
    introWatchedEver: prev.some((r) => r.introWatched), introWatched: false, rulesRead: false,
    stage: 1, stages: { 1: newStage(1), 2: null },
  };
  d.runs[id] = run;
  user.runs = [...(user.runs || []), id];
  user.currentRun = id;
  db.save();
  return run;
}
function createExploreRun(user) {
  const run = newRun(user);
  Object.assign(run, { introWatchedEver: true, introWatched: true, rulesRead: true, stage: 1, mode: 'explore' });
  run.stages[2] = newStage(2);
  for (const st of [run.stages[1], run.stages[2]]) {
    Object.assign(st, {
      learning: R.reasonAt, coins: 999, assist: R.assistStart,
      items: { magnifier: 9, ticket: 9, musicbox: 9 }, notes: [1, 2, 3],
    });
  }
  db.save();
  return run;
}
function currentRun(user) {
  const r = user.currentRun && db.data.runs[user.currentRun];
  if (r) for (const st of [r.stages[1], r.stages[2]]) if (st) for (const c of Object.values(st.cells)) { // 舊存檔相容
    if (Array.isArray(c.hints)) c.hints = {};
    c.aiT = c.aiT || {}; c.aiPaid = c.aiPaid || {}; c.aiAsk = c.aiAsk || {};
  }
  return r || newRun(user);
}

// ---------- 計算 ----------
const LINES = (() => {
  const L = [];
  for (let r = 0; r < 5; r++) L.push({ id: 'R' + (r + 1), name: `第 ${r + 1} 列`, cells: C.BOARD[r] });
  for (let c = 0; c < 5; c++) L.push({ id: 'C' + 'ABCDE'[c], name: `第 ${'ABCDE'[c]} 欄`, cells: C.BOARD.map((row) => row[c]) });
  L.push({ id: 'D1', name: '左上到右下斜線', cells: [0, 1, 2, 3, 4].map((i) => C.BOARD[i][i]) });
  L.push({ id: 'D2', name: '右上到左下斜線', cells: [0, 1, 2, 3, 4].map((i) => C.BOARD[i][4 - i]) });
  return L;
})();
function lineLabel(line) {
  return line.cells.map((id) => (CELL[id].kind === 'event' ? `事件 ${CELL[id].event}` : CELL[id].zh)).join('・');
}
function thresholds(n) { return [...Array(n).keys()].map((i) => Math.round((R.reasonAt * (i + 1)) / n)); }
function cluesUnlocked(st) {
  if (!st.clueCount) return 0;
  return thresholds(st.clueCount).filter((t) => st.learning >= t).length;
}
function stageClues(stageNo, n) {
  // 選 N 個線索時，取最關鍵的後 N 個（與 Figma 1–4 線索版本一致）
  return C.STAGES[stageNo].clues.slice(5 - n);
}
function boardDone(st) {
  return Object.values(st.cells).every((c) => c.st === 'done' || c.st === 'fail' || c.st === 'skipped');
}
function challengedCount(st) {
  return Object.values(st.cells).filter((c) => c.st === 'done' || c.st === 'fail' || c.st === 'skipped').length;
}
function doneCount(st) { return Object.values(st.cells).filter((c) => c.st === 'done').length; }
function baseScore(n) { return 1000 - n * 200; }
function stars(total) { return R.stars.find(([min]) => total >= min)[1]; }

// 完成一格後：加分、檢查連線、檢查新線索
function award(st, learningGain, coinGain) {
  const before = cluesUnlocked(st);
  st.learning += learningGain;
  st.coins += coinGain;
  const newLines = [];
  for (const L of LINES) {
    if (st.lines.includes(L.id)) continue;
    if (L.cells.every((id) => st.cells[id].st === 'done')) {
      st.lines.push(L.id); st.learning += R.learn.line;
      newLines.push({ id: L.id, name: L.name, label: lineLabel(L) });
    }
  }
  const after = cluesUnlocked(st);
  const clues = stageClues(st.no, st.clueCount || 5);
  const newClues = [];
  for (let i = before; i < after; i++) newClues.push({ index: i, ...clues[i] });
  return { learningGain: learningGain + newLines.length * R.learn.line, coinGain, newLines, newClues };
}

// ---------- 給前端的狀態 ----------
function stageView(st) {
  if (!st) return null;
  const S = C.STAGES[st.no];
  const n = st.clueCount || 5;
  const unlocked = cluesUnlocked(st);
  const clues = stageClues(st.no, n).map((c, i) => ({ ...c, index: i, unlocked: i < unlocked }));
  const cells = {};
  for (const [id, c] of Object.entries(st.cells)) {
    const meta = CELL[id];
    cells[id] = { id, st: c.st, q: c.q, kind: meta.kind, en: meta.en, zh: meta.zh, event: meta.event };
  }
  let event = null;
  if (st.event) {
    const E = C.EVENTS[st.no][st.event.no];
    event = { no: E.no, cell: st.event.cell, phase: st.event.phase, q: st.event.q, used: st.event.used };
    if (st.event.phase === 'play') event.question = eventQuestionView(st);
  }
  return {
    no: st.no, phase: st.phase, clueCount: st.clueCount, thresholds: st.clueCount ? thresholds(st.clueCount) : [],
    learning: st.learning, coins: st.coins, assist: st.assist, items: st.items,
    cells, lines: st.lines.map((id) => LINES.find((l) => l.id === id)).map((l) => ({ id: l.id, name: l.name, cells: l.cells })),
    notes: st.notes, clues, unlocked, event,
    reason: st.reason, outcome: st.outcome, remedial: st.remedial ? { answered: st.remedial.answers.length, done: st.remedial.done } : null,
    truthWatched: st.truthWatched, settled: st.settled, gameScore: st.gameScore,
    boardDone: boardDone(st), challenged: challengedCount(st), done: doneCount(st),
    canReason: !st.reason && st.learning >= R.reasonAt && unlocked >= n,
    aiUses: st.aiUses, hintUses: st.hintUses,
    base: st.clueCount ? baseScore(st.clueCount) : null,
    title: S.title, short: S.short, code: S.code,
  };
}
function runSummary(run) {
  const s = [1, 2].map((no) => {
    const st = run.stages[no];
    if (!st) return null;
    return {
      no, settled: st.settled, learning: st.learning, gameScore: st.gameScore, assist: st.assist,
      done: doneCount(st), lines: st.lines.length, aiUses: st.aiUses, hintUses: st.hintUses,
      clueCount: st.clueCount, outcome: st.outcome,
      reason: st.reason ? { choice: st.reason.choice, correct: st.reason.correct } : null,
    };
  });
  const totalLearning = s.reduce((a, x) => a + (x && x.settled ? x.learning : 0), 0);
  const totalGame = s.reduce((a, x) => a + (x && x.settled ? (x.gameScore || 0) : 0), 0);
  return {
    id: run.id, round: run.round, startedAt: run.startedAt, finishedAt: run.finishedAt, stages: s,
    totalLearning, totalGame, stars: stars(totalLearning),
    aiUses: s.reduce((a, x) => a + (x ? x.aiUses : 0), 0), hintUses: s.reduce((a, x) => a + (x ? x.hintUses : 0), 0),
  };
}
const isTester = (user) => !!(user.tester || process.env.TESTER_ALL === '1');

function view(user) {
  const run = currentRun(user);
  const st = run.stages[run.stage];
  const stage = stageView(st);
  if (isTester(user) && stage) { // 全開模式：附上正解
    stage.devAnswer = C.STAGES[st.no].answer;
    stage.devRemedial = C.REMEDIAL.map((r) => r.a);
    if (stage.event && stage.event.question) stage.event.question.key = eventQ(st).a;
  }
  return {
    user: {
      sid: user.sid, name: user.name, tester: isTester(user), guest: !!user.guest,
      perfectMode: !!user.perfectMode, exploreMode: !!user.exploreMode,
    },
    run: {
      id: run.id, round: run.round, introWatched: run.introWatched, introWatchedEver: run.introWatchedEver,
      rulesRead: run.rulesRead, stage: run.stage, finished: !!run.finishedAt,
      stage1: stageView(run.stages[1]), stage2: stageView(run.stages[2]),
    },
    stage,
    history: (user.runs || []).map((id) => db.data.runs[id]).filter(Boolean).map(runSummary),
  };
}

// ---------- 事件 ----------
function eventQ(st) {
  const E = C.EVENTS[st.no][st.event.no];
  const q = st.event.q;
  return st.event.swapped[q] ? E.alt : E.questions[q];
}
function eventQuestionView(st) {
  const E = C.EVENTS[st.no][st.event.no];
  const Q = eventQ(st);
  const limit = E.mode === 'timed' ? E.seconds + (st.event.extra || 0) : null;
  return {
    q: st.event.q, mode: E.mode, text: Q.q || null, options: Q.o, multi: E.mode === 'multi',
    eliminated: st.event.elim[st.event.q] || [], swapped: !!st.event.swapped[st.event.q],
    limit, remaining: limit != null ? Math.max(0, Math.ceil((st.event.qStart + limit * 1000 - Date.now()) / 1000)) : null,
  };
}

// ---------- AI 計時扣分 ----------
// 同一格內各模型跨小題累計，答完第三題或答錯結束時一次扣分。
function aiCost(ms) { return ms == null ? 0 : R.aiBlockCost * Math.max(1, Math.ceil(ms / R.aiBlockMs)); }
function aiElapsed(t) { return (t.ms || 0) + (t.openAt ? Date.now() - t.openAt : 0); }
function aiStopAll(c, q) {
  const T = c.aiT[q]; if (!T) return;
  for (const t of Object.values(T)) if (t.openAt) { t.ms = (t.ms || 0) + (Date.now() - t.openAt); t.openAt = null; }
}
function aiTotals(c, q) {
  const totals = {};
  for (let i = 0; i <= q; i++) {
    for (const [model, timer] of Object.entries(c.aiT[i] || {})) {
      totals[model] = (totals[model] || 0) + aiElapsed(timer);
    }
  }
  return totals;
}
function aiTotalCost(totals, exclude) {
  return Object.entries(totals).reduce((cost, [model, ms]) => model === exclude ? cost : cost + aiCost(ms), 0);
}
function aiPaidTotal(c) {
  // 舊存檔可能已按小題扣分，結算時扣除已付款的部分。
  return Object.values(c.aiPaid).reduce((total, cost) => total + cost, 0);
}
function aiPending(c, q) {
  return Math.max(0, aiTotalCost(aiTotals(c, q)) - aiPaidTotal(c));
}
function aiCharge(st, c, q) {
  const cost = Math.min(st.assist, aiPending(c, q));
  c.aiPaid[q] = cost;
  st.assist -= cost;
  return cost;
}
function aiStatus(c, q, model) {
  const totals = aiTotals(c, q);
  return {
    elapsed: totals[model], paidCost: aiPaidTotal(c),
    otherCost: aiTotalCost(totals, model), asks: (c.aiAsk[q] || {})[model] || 0,
  };
}

// ---------- 動作 ----------
function act(user, body) {
  const run = currentRun(user);
  const type = body && body.type;
  const st = run.stages[run.stage];
  let result = null;

  const needBoard = () => { if (!st || st.phase !== 'board') fail('bad_phase', '目前不在 Bingo 盤面。'); };
  const noEventPlay = () => { if (st && st.event && st.event.phase === 'play') fail('event_locked', '事件挑戰進行中，不能離開。'); };
  const cellOf = (id) => { const c = st && st.cells[id]; if (!c) fail('bad_cell', '找不到這一格。'); return c; };

  switch (type) {
    case 'explore_stage': {
      if (!user.exploreMode) fail('forbidden', '這個帳號沒有開啟全覽模式。');
      const no = Number(body.no);
      if (no !== 1 && no !== 2) fail('bad_input', '找不到這個關卡。');
      if (st && st.event && st.event.phase === 'play') fail('event_locked', '請先結束目前的事件挑戰。');
      run.stage = no;
      break;
    }
    case 'intro_done': run.introWatched = true; run.introWatchedEver = true; break;
    case 'rules_done': run.rulesRead = true; break;

    case 'choose_clues': {
      const n = Number(body.n);
      if (!(n >= 1 && n <= 5)) fail('bad_input', '請選擇 1–5 個線索。');
      if (!st || st.phase !== 'mission') fail('bad_phase', '已經開始本關，不能再更改線索數量。');
      if (run.stage === 1 && !(run.introWatched && run.rulesRead)) fail('locked', '看完影片與規則後開放。');
      st.clueCount = n; st.phase = 'board';
      break;
    }
    case 'stage2_ack': { // 20d 第二關開始畫面看完
      if (run.stage !== 2 || st.phase !== 'start') fail('bad_phase');
      st.phase = 'mission';
      break;
    }

    // ----- 一般格 -----
    case 'cell_open': {
      needBoard(); noEventPlay();
      const c = cellOf(body.id); const meta = CELL[body.id];
      if (meta.kind !== 'normal') fail('bad_cell', '這是事件格。');
      if (c.st === 'fail') fail('cell_failed', '這格已挑戰失敗，不能重新挑戰。');
      if (c.st === 'done') fail('cell_done', '這格已完成。');
      const aiModels = Object.keys(aiTotals(c, c.q));
      const aiModel = aiModels.includes(c.aiModel) ? c.aiModel : aiModels.at(-1);
      result = { question: questionView(meta, c.q), q: c.q, hintStage: c.hints[c.q] || 0, aiModels, aiModel };
      break;
    }
    case 'cell_answer': {
      needBoard();
      const c = cellOf(body.id); const meta = CELL[body.id];
      if (meta.kind !== 'normal' || c.st === 'done' || c.st === 'fail') fail('bad_cell');
      if (Number(body.q) !== c.q) fail('stale', '題目進度已更新，請重新整理。');
      const q = c.q;
      const correct = checkAnswer(meta, q, body.answer);
      aiStopAll(c, q);
      const ended = !correct || q === 2;
      const aiPaid = ended ? aiCharge(st, c, q) : 0;
      result = { correct, q, total: 3, cell: body.id, aiPaid };
      if (ended) {
        const hintSpent = Object.values(c.hints).reduce((total, stage) =>
          total + R.hintCost.slice(0, stage).reduce((sum, cost) => sum + cost, 0), 0);
        result.assistSpent = hintSpent + aiPaidTotal(c);
      }
      if (q === 2) result.sentence = reasonSentence(meta);
      if (correct) {
        c.q += 1;
        if (c.q >= 3) {
          c.st = 'done';
          result.done = true; result.note = meta.note;
          Object.assign(result, award(st, R.learn.cell, R.coins.cell));
        } else {
          c.st = 'progress';
          result.next = questionView(meta, c.q);
        }
      } else {
        c.st = 'fail';
        result.note = meta.note;
      }
      break;
    }
    case 'cell_review': { // 已完成格子：題目回顧（此時才公開答案）
      const no = Number(body.stage) || run.stage;
      const s = run.stages[no];
      const c = s && s.cells[body.id]; const meta = CELL[body.id];
      if (!c || meta.kind !== 'normal' || c.st !== 'done') fail('bad_cell', '完成這一格後才能回顧題目。');
      result = { id: meta.id, en: meta.en, zh: meta.zh, q1: meta.q1[0], q2: meta.q2.o[0], q3: reasonSentence(meta), note: meta.note };
      break;
    }
    case 'cell_pause': {
      needBoard();
      const c = cellOf(body.id);
      aiStopAll(c, c.q);
      if (c.st === 'progress' || c.st === 'new') c.st = c.q > 0 ? 'progress' : 'new';
      break;
    }
    case 'hint': { // 三階段提示：−2／−5／−8，每階段都要確認；已看過的階段可免費再看
      needBoard();
      const c = cellOf(body.id); const meta = CELL[body.id];
      if (meta.kind !== 'normal') fail('event_no_help', '事件格不可使用 AI 與提示。');
      const q = c.q;
      const have = c.hints[q] || 0;
      const stage = Math.min(3, Math.max(1, Number(body.stage) || have + 1 || 1));
      if (stage > have + 1) fail('bad_input', '請先看前一個階段的提示。');
      if (stage > have) {
        const cost = R.hintCost[stage - 1];
        if (!body.confirm) fail('need_confirm', `會扣 ${cost} 點協助分數，不影響學習分數。`, { cost });
        if (st.assist < cost) fail('assist_low', '協助分數不足');
        st.assist -= cost; st.hintUses += 1; c.hints[q] = stage;
      }
      result = { stage, max: c.hints[q], hint: meta.hints3[q][stage - 1], assist: st.assist, nextCost: R.hintCost[stage] || null };
      break;
    }
    case 'ai_open': { // 開啟或切換 AI：開始／接續計時
      needBoard();
      const c = cellOf(body.id); const meta = CELL[body.id];
      if (meta.kind !== 'normal') fail('event_no_help', '事件格不可使用 AI 與提示。');
      const model = String(body.model || '');
      if (!['gpt', 'gemini', 'claude'].includes(model)) fail('bad_input', '請選擇 AI 模型。');
      const q = c.q;
      if (!Object.keys(aiTotals(c, q)).length && !body.confirm) fail('need_confirm', '使用 AI 輔助怎麼扣分？');
      const T = c.aiT[q] || (c.aiT[q] = {});
      aiStopAll(c, q);
      if (!T[model]) { T[model] = { ms: 0, openAt: null }; st.aiUses += 1; }
      c.aiModel = model;
      T[model].openAt = Date.now();
      result = { model, ...aiStatus(c, q, model) };
      break;
    }
    case 'ai_close': {
      needBoard();
      const c = cellOf(body.id); aiStopAll(c, c.q);
      result = { pending: aiPending(c, c.q) };
      break;
    }
    // ----- 事件格 -----
    case 'event_open': {
      needBoard(); noEventPlay();
      const c = cellOf(body.id); const meta = CELL[body.id];
      if (meta.kind !== 'event') fail('bad_cell');
      if (c.st === 'done' || c.st === 'fail') fail('event_done', '這個事件已經完成。');
      st.event = { no: meta.event, cell: body.id, phase: 'intro', q: 0, used: {}, elim: {}, swapped: {}, extra: 0, qStart: 0 };
      break;
    }
    case 'event_refuse': {
      if (!st.event || st.event.phase === 'play') fail('bad_phase');
      st.cells[st.event.cell].st = 'skipped'; st.event = null;
      break;
    }
    case 'event_accept': { if (!st.event || st.event.phase !== 'intro') fail('bad_phase'); st.event.phase = 'prep'; break; }
    case 'event_back': { if (!st.event || st.event.phase !== 'prep') fail('bad_phase'); st.event.phase = 'intro'; break; }
    case 'event_close': { if (!st.event || st.event.phase === 'play') fail('bad_phase'); st.event = null; break; }
    case 'event_start': {
      if (!st.event || st.event.phase !== 'prep') fail('bad_phase');
      Object.assign(st.event, { phase: 'play', q: 0, qStart: Date.now(), extra: 0 });
      break;
    }
    case 'event_use': {
      if (!st.event || st.event.phase !== 'play') fail('bad_phase');
      const item = C.ITEMS[body.item];
      if (!item) fail('bad_input');
      if (!item.events.includes(st.event.no) || st.items[item.id] <= 0 || st.event.used[item.id]) {
        fail('item_unusable', '背包裡這個道具的數量為 0，或它不適用於這種事件。事件開始後不能再去商店購買。');
      }
      st.items[item.id] -= 1; st.event.used[item.id] = st.event.q + 1;
      const q = st.event.q;
      if (item.id === 'musicbox') st.event.extra = (st.event.extra || 0) + 20;
      if (item.id === 'ticket') { st.event.swapped[q] = true; st.event.elim[q] = []; st.event.qStart = Date.now(); st.event.extra = 0; }
      if (item.id === 'magnifier') {
        const Q = eventQ(st);
        const right = Array.isArray(Q.a) ? Q.a : [Q.a];
        const wrong = Q.o.map((_, i) => i).filter((i) => !right.includes(i));
        const r = seeded(run.id + st.event.no + q);
        wrong.sort(() => r() - 0.5);
        st.event.elim[q] = wrong.slice(0, 2).sort();
      }
      result = { item: item.id };
      break;
    }
    case 'event_answer': {
      if (!st.event || st.event.phase !== 'play') fail('bad_phase');
      if (Number(body.q) !== st.event.q) fail('stale');
      const E = C.EVENTS[st.no][st.event.no];
      const Q = eventQ(st);
      let correct;
      let timeout = false;
      if (E.mode === 'timed') {
        const limit = (E.seconds + (st.event.extra || 0)) * 1000 + 2500; // 網路延遲寬限
        if (Date.now() - st.event.qStart > limit || body.answer == null) timeout = true;
      }
      if (E.mode === 'multi') {
        const a = Array.isArray(body.answer) ? [...new Set(body.answer.map(Number))].sort() : [];
        correct = !timeout && a.length === Q.a.length && a.every((v, i) => v === [...Q.a].sort()[i]);
      } else {
        correct = !timeout && Number(body.answer) === Q.a;
      }
      const cellId = st.event.cell;
      result = { correct, timeout, q: st.event.q, event: E.no };
      if (correct) {
        st.event.q += 1;
        if (st.event.q >= 3) {
          st.cells[cellId].st = 'done';
          if (!st.notes.includes(E.no)) st.notes.push(E.no);
          st.event = null;
          result.finished = true; result.success = true; result.noteText = E.note;
          Object.assign(result, award(st, R.learn.event, R.coins.eventWin));
        } else {
          st.event.qStart = Date.now(); st.event.extra = 0;
        }
      } else {
        st.cells[cellId].st = 'fail';
        const before = st.coins;
        st.coins = Math.max(0, st.coins - R.coins.eventLose);
        st.event = null;
        result.finished = true; result.success = false; result.coinGain = st.coins - before;
      }
      break;
    }
    case 'buy': {
      if (!st || st.phase !== 'board') fail('bad_phase');
      noEventPlay();
      const item = C.ITEMS[body.item];
      if (!item) fail('bad_input');
      if (st.coins < item.price) fail('coins_low', `金幣不足：${item.name}需要 ${item.price} 金幣，目前只有 ${st.coins}。`, { short: item.price - st.coins });
      st.coins -= item.price; st.items[item.id] += 1;
      result = { item: item.id, coins: st.coins };
      break;
    }

    // ----- 推理 / 分流 -----
    case 'reason_submit': {
      needBoard(); noEventPlay();
      const v = stageView(st);
      if (st.reason) fail('reasoned', '本關已經推理過了。');
      if (!v.canReason) fail('locked', '學習分數達到 1,500 分、線索全部解鎖後才能推理。');
      const choice = Number(body.choice);
      if (!(choice >= 0 && choice <= 3)) fail('bad_input', '請先選擇答案');
      st.reason = { choice, correct: choice === C.STAGES[st.no].answer, at: Date.now() };
      st.outcome = 'reason';
      break;
    }
    case 'resolve_board': { // 25 格挑戰完、尚未推理時的分流
      needBoard(); noEventPlay();
      if (st.reason) { result = { outcome: 'reason' }; break; }
      if (!boardDone(st)) fail('not_done', '還有格子沒有挑戰。');
      if (st.learning >= R.reasonAt) fail('must_reason', '學習分數已達 1,500 分，請先完成推理。');
      st.outcome = st.learning >= R.remedialBelow ? 'direct' : 'remedial';
      if (st.outcome === 'remedial' && !st.remedial) st.remedial = { answers: [], done: false };
      result = { outcome: st.outcome };
      break;
    }
    case 'remedial_answer': {
      if (!st.remedial || st.remedial.done) fail('bad_phase');
      const i = st.remedial.answers.length;
      if (Number(body.i) !== i) fail('stale');
      const Q = C.REMEDIAL[i];
      const ans = Number(body.answer);
      if (!(ans >= 0 && ans < Q.o.length)) fail('bad_input', '請先選擇答案');
      st.remedial.answers.push(ans);
      result = { i, answer: ans, correctIndex: Q.a, correct: ans === Q.a, why: Q.why, point: Q.point, ex: Q.ex };
      if (st.remedial.answers.length >= C.REMEDIAL.length) st.remedial.done = true;
      break;
    }
    case 'truth_done': {
      if (!st.outcome) fail('bad_phase');
      if (st.outcome === 'remedial' && !(st.remedial && st.remedial.done)) fail('bad_phase', '請先完成補救學習。');
      st.truthWatched = true;
      break;
    }
    case 'settle': {
      if (!st.truthWatched) fail('bad_phase', '請先觀看真相影片。');
      if (!st.settled) {
        st.settled = true; st.phase = 'settled'; st.event = null;
        // 作答中的格子視為未挑戰
        for (const c of Object.values(st.cells)) {
          aiStopAll(c, c.q);
          if (c.st === 'progress') c.st = 'new';
        }
        st.gameScore = st.outcome === 'reason' ? baseScore(st.clueCount) + (st.reason.correct ? 200 : 0) : null;
        st.settledAt = Date.now();
      }
      break;
    }
    case 'next_stage': {
      if (run.stage !== 1 || !st.settled) fail('bad_phase');
      run.stages[2] = newStage(2); run.stages[2].phase = 'start'; run.stage = 2;
      break;
    }
    case 'finish': {
      if (run.stage !== 2 || !st.settled) fail('bad_phase');
      if (!run.finishedAt) run.finishedAt = Date.now();
      break;
    }
    case 'replay': {
      if (!run.finishedAt) fail('bad_phase', '兩關都完成後才能重新遊玩。');
      newRun(user);
      break;
    }
    case 'dev': {
      if (!isTester(user)) fail('forbidden', '這個帳號沒有開啟全開模式。');
      result = devOp(user, run, body);
      break;
    }
    default: fail('bad_action', '未知的動作');
  }
  if (isTester(user) && result) { // 全開模式：附上正解
    const id = body.id || result.cell;
    const meta = CELL[id];
    if (meta && meta.kind === 'normal') {
      if (result.question) result.question.key = answerKey(meta, result.q);
      if (result.next) result.next.key = answerKey(meta, result.q + 1);
    }
  }
  db.save();
  return { result, state: view(user) };
}

function answerKey(c, q) {
  if (q === 0) return q1Order(c).indexOf(0);
  if (q === 1) return q2Order(c).indexOf(0);
  const cards = q3Cards(c);
  return [cards.findIndex((x) => x.k === 'clue' && x.ok), cards.findIndex((x) => x.k === 'rule' && x.ok)];
}

// =============================================================
//  全開模式（檢視用）：直接改狀態，方便跳到任何畫面檢查
// =============================================================
function recomputeLines(st) {
  st.lines = LINES.filter((L) => L.cells.every((id) => st.cells[id].st === 'done')).map((L) => L.id);
}
function fakeSettled(no, opt = {}) {
  const st = newStage(no);
  const ids = Object.keys(st.cells);
  ids.slice(0, opt.done ?? 17).forEach((id) => { st.cells[id].st = 'done'; st.cells[id].q = 3; });
  ids.slice(opt.done ?? 17).forEach((id) => { st.cells[id].st = 'fail'; });
  recomputeLines(st);
  Object.assign(st, {
    phase: 'settled', clueCount: opt.clues || 5, learning: opt.learning ?? 2200, coins: 30, assist: 1450, aiUses: 7, hintUses: 3,
    notes: [1, 2, 3], truthWatched: true, settled: true, settledAt: Date.now(),
  });
  const correct = opt.correct !== false;
  const ans = C.STAGES[no].answer;
  st.outcome = 'reason'; st.reason = { choice: correct ? ans : (ans + 1) % 4, correct, at: Date.now() };
  st.gameScore = baseScore(st.clueCount) + (correct ? 200 : 0);
  return st;
}

// 訪客「滿分模式」：建立一筆兩關都完整答對的結算紀錄。
// 22 個一般格 × 100 + 3 個事件格 × 200 + 12 條 Bingo × 150 = 4,600。
function perfectStage(no) {
  const st = newStage(no);
  for (const c of Object.values(st.cells)) { c.st = 'done'; c.q = 3; }
  st.lines = LINES.map((line) => line.id);
  const learning = Object.values(CELL).reduce((sum, cell) => sum + (cell.kind === 'event' ? R.learn.event : R.learn.cell), 0) + LINES.length * R.learn.line;
  const coins = Object.values(CELL).reduce((sum, cell) => sum + (cell.kind === 'event' ? R.coins.eventWin : R.coins.cell), 0);
  Object.assign(st, {
    phase: 'settled', clueCount: 1, learning, coins, assist: R.assistStart,
    notes: [1, 2, 3], truthWatched: true, settled: true, settledAt: Date.now(),
    outcome: 'reason', remedial: null, aiUses: 0, hintUses: 0, aiAsks: 0,
  });
  const answer = C.STAGES[no].answer;
  st.reason = { choice: answer, correct: true, at: Date.now() };
  st.gameScore = baseScore(st.clueCount) + 200;
  return st;
}

function createPerfectRun(user) {
  const run = newRun(user);
  const now = Date.now();
  Object.assign(run, {
    introWatchedEver: true, introWatched: true, rulesRead: true,
    stage: 2, finishedAt: now, mode: 'perfect',
  });
  run.stages[1] = perfectStage(1);
  run.stages[2] = perfectStage(2);
  db.save();
  return run;
}
function devOp(user, run, body) {
  const op = body.op;
  let st = run.stages[run.stage];
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  switch (op) {
    case 'intro': run.introWatched = true; run.rulesRead = true; run.introWatchedEver = true; break;
    case 'introReset': run.introWatched = false; run.rulesRead = false; break;
    case 'set': {
      if (body.learning != null) st.learning = Math.max(0, num(body.learning, st.learning));
      if (body.coins != null) st.coins = Math.max(0, num(body.coins, st.coins));
      if (body.assist != null) st.assist = Math.max(0, num(body.assist, st.assist));
      break;
    }
    case 'items': { const n = Math.max(0, num(body.n, 1)); st.items = { magnifier: n, ticket: n, musicbox: n }; break; }
    case 'notes': st.notes = Array.isArray(body.list) ? body.list.map(Number).filter((x) => [1, 2, 3].includes(x)) : []; break;
    case 'clues': {
      const n = Math.min(5, Math.max(1, num(body.n, 5)));
      st.clueCount = n; if (st.phase === 'mission' || st.phase === 'start') st.phase = 'board';
      run.introWatched = true; run.rulesRead = true;
      break;
    }
    case 'cell': {
      const c = st.cells[body.id]; if (!c) fail('bad_cell');
      c.st = body.st || 'new'; c.q = c.st === 'done' ? 3 : c.st === 'progress' ? Math.min(2, Math.max(1, num(body.q, 1))) : c.st === 'new' ? 0 : c.q;
      if (body.st === 'new') { c.hints = {}; c.ai = {}; c.aiAsk = {}; c.aiT = {}; c.aiPaid = {}; }
      if (st.event && st.event.cell === body.id) st.event = null;
      recomputeLines(st);
      break;
    }
    case 'board': {
      for (const [id, c] of Object.entries(st.cells)) {
        const ev = CELL[id].kind === 'event';
        if (body.mode === 'done') { c.st = 'done'; c.q = 3; }
        if (body.mode === 'reset') { c.st = 'new'; c.q = 0; c.hints = {}; c.ai = {}; c.aiAsk = {}; c.aiT = {}; c.aiPaid = {}; }
        if (body.mode === 'challenged' && (c.st === 'new' || c.st === 'progress')) { c.st = ev ? 'skipped' : 'fail'; }
      }
      if (body.mode === 'done') st.notes = [1, 2, 3];
      if (body.mode === 'reset') st.notes = [];
      st.event = null;
      recomputeLines(st);
      if (st.phase !== 'board') st.phase = 'board';
      if (!st.clueCount) st.clueCount = 5;
      break;
    }
    case 'stage': { // 重新開始某一關：phase = start | mission | board
      const no = num(body.no, run.stage) === 2 ? 2 : 1;
      run.introWatched = true; run.rulesRead = true;
      if (no === 2 && !(run.stages[1] && run.stages[1].settled)) run.stages[1] = fakeSettled(1);
      if (no === 1) run.stages[2] = null;
      run.stages[no] = newStage(no);
      run.stage = no; run.finishedAt = null;
      st = run.stages[no];
      st.phase = body.phase || 'mission';
      if (st.phase === 'board') st.clueCount = Math.min(5, Math.max(1, num(body.clues, 5)));
      break;
    }
    case 'event': {
      if (st.phase !== 'board') { st.phase = 'board'; st.clueCount = st.clueCount || 5; }
      const no = Math.min(3, Math.max(1, num(body.no, 1)));
      const cell = Object.keys(st.cells).find((id) => CELL[id].event === no);
      st.cells[cell].st = 'new';
      st.event = { no, cell, phase: body.phase || 'intro', q: Math.min(2, Math.max(0, num(body.q, 0))), used: {}, elim: {}, swapped: {}, extra: 0, qStart: Date.now() };
      break;
    }
    case 'eventEnd': st.event = null; break;
    case 'unsettle': {
      Object.assign(st, { reason: null, outcome: null, remedial: null, truthWatched: false, settled: false, gameScore: null, phase: 'board' });
      if (run.stage === 1) run.stages[2] = null;
      run.finishedAt = null;
      break;
    }
    case 'outcome': { // 預備：reason / direct / remedial（尚未看真相影片）
      Object.assign(st, { truthWatched: false, settled: false, gameScore: null, phase: 'board' });
      if (!st.clueCount) st.clueCount = 5;
      const o = body.o;
      st.outcome = o; st.reason = null; st.remedial = null;
      if (o === 'reason') {
        const ans = C.STAGES[st.no].answer;
        st.learning = Math.max(st.learning, R.reasonAt);
        st.reason = { choice: body.correct === false ? (ans + 1) % 4 : ans, correct: body.correct !== false, at: Date.now() };
      }
      if (o === 'direct') st.learning = st.learning >= 800 && st.learning < 1500 ? st.learning : 1200;
      if (o === 'remedial') { st.learning = st.learning < 800 ? st.learning : 480; st.remedial = { answers: [], done: !!body.remedialDone }; if (body.remedialDone) st.remedial.answers = [0, 0, 0]; }
      if (o === 'clear') { st.outcome = null; }
      if (o !== 'reason' && o !== 'clear') {
        for (const [id, c] of Object.entries(st.cells)) if (c.st === 'new' || c.st === 'progress') c.st = CELL[id].kind === 'event' ? 'skipped' : 'fail';
      }
      if (body.truth) st.truthWatched = true;
      break;
    }
    case 'settleAs': { // 直接變成「已結算」：reason-ok / reason-ng / direct / remedial
      const keep = { no: st.no };
      const k = body.kind || 'reason-ok';
      if (k.startsWith('reason')) {
        const s2 = fakeSettled(keep.no, { correct: k === 'reason-ok', clues: st.clueCount || 5 });
        run.stages[run.stage] = s2;
      } else {
        const s2 = fakeSettled(keep.no, { learning: k === 'direct' ? 1200 : 480, done: k === 'direct' ? 10 : 4 });
        Object.assign(s2, { reason: null, outcome: k, gameScore: null, remedial: k === 'remedial' ? { answers: [0, 1, 2], done: true } : null });
        run.stages[run.stage] = s2;
      }
      if (run.stage === 1) run.stages[2] = null;
      run.finishedAt = null;
      break;
    }
    case 'finishRun': {
      run.introWatched = true; run.rulesRead = true;
      run.stages[1] = fakeSettled(1, { learning: num(body.l1, 2200) });
      run.stages[2] = fakeSettled(2, { learning: num(body.l2, 2000), done: 15 });
      run.stage = 2; run.finishedAt = Date.now();
      break;
    }
    case 'newRun': newRun(user); break;
    default: fail('bad_input', '未知的全開模式指令');
  }
  return { op };
}

// AI 用：取得題目上下文（含答案，只給 AI 參考，不回傳前端）
function aiContext(user, cellId) {
  const run = currentRun(user);
  const st = run.stages[run.stage];
  const c = st && st.cells[cellId];
  const meta = CELL[cellId];
  if (!c || !meta || meta.kind !== 'normal') fail('bad_cell');
  const q = c.q;
  const qv = questionView(meta, q);
  const answer = q === 0 ? meta.q1[0] : q === 1 ? meta.q2.o[0] : reasonSentence(meta);
  return { run, st, c, meta, q, qv, answer };
}
function recordAsk(st, c, model) {
  c.aiAsk[c.q] = c.aiAsk[c.q] || {};
  c.aiAsk[c.q][model] = (c.aiAsk[c.q][model] || 0) + 1;
  st.aiAsks = (st.aiAsks || 0) + 1;
  db.save();
  return c.aiAsk[c.q][model];
}

module.exports = { act, view, aiContext, recordAsk, runSummary, GameError, newRun, createPerfectRun, createExploreRun, CELL, LINES, isTester };

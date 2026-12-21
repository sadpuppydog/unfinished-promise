'use strict';
// =============================================================
//  後台報表：把行為紀錄整理成「每一格」與「每一關」的摘要
//  對應 LSA_1217：LSA 1–8、行為與成效清單
// =============================================================
const C = require('./content');
const db = require('./db');
const log = require('./log');

const CELL = log.CELL;
const AI_LABEL = { gpt: 'GPT', gemini: 'Gemini', claude: 'Claude' };
const ITEM = Object.fromEntries(Object.values(C.ITEMS).map((it) => [it.id, it.name]));
const Q_TYPE = ['找出錯誤句子', '找出錯誤位置', '文法推理'];
const ST_LABEL = { new: '未挑戰', progress: '作答中', done: '完成', fail: '失敗', skipped: '拒絕挑戰' };
const KIND_LABEL = { grammar: '文法提示', keyword: '關鍵字說明', structure: '句型解析', example: '相似例句', free: '自由提問' };
const SCREEN = {
  login: '登入', home: '遊戲首頁', intro: '開場影片', introReview: '開場影片回顧', rules: '遊戲規則說明', scoring: '評分標準',
  mission: '任務說明／選擇線索', board: 'Bingo 盤面', question: '一般格作答', cellResult: '格子結果', review: '題目回顧',
  folder: '調查資料夾', shop: '道具商店', aiChat: 'AI 提問', eventIntro: '事件說明', eventPrep: '事件準備', eventPlay: '事件作答',
  eventResult: '事件結果', reasoning: '推理', afterReason: '推理後選擇', outcome: '分流', remedialStart: '補救學習開始',
  remedial: '補救學習作答', remedialDone: '補救學習完成', truth: '真相影片', truthReview: '真相回顧', settle: '本關結算',
  stage2Start: '第二關開始', final: '最終結算', records: '學習紀錄',
};
const aiName = (d) => (AI_LABEL[d.model] || d.model || 'AI') + (d.modelName ? `（${d.modelName}）` : '');
const isEmptySubmit = (e) => e.src === 'ui' && e.t === 'modal' && /請先選擇答案|還沒排完/.test(e.d.m || '');
const isCancel = (e) => e.src === 'ui' && e.t === 'click' && /^(取消|再想想)$/.test(e.d.txt || '');

// ---------- 每一筆的中文說明 ----------
function describe(e) {
  const d = e.d || {};
  if (e.src === 'ui') {
    if (e.t === 'view') return `停留「${SCREEN[d.s] || d.s}」${Math.round((d.ms || 0) / 1000)} 秒`;
    if (e.t === 'modal') return `跳出視窗「${d.m || ''}」`;
    if (e.t === 'click') return `點「${d.txt || d.on}」${d.dis ? '（反灰／無法使用）' : ''}${d.m ? `［視窗：${d.m}］` : ''}`;
    return e.t;
  }
  if (e.ok === 0) {
    const map = { need_confirm: e.t === 'hint' ? '跳出提示扣分確認' : e.t === 'ai_open' ? '跳出 AI 扣分說明' : '跳出確認', coins_low: '金幣不足，無法購買', cell_failed: '點已失敗的格子', locked: '功能尚未開放' };
    return `${map[e.err] || '動作未完成'}${map[e.err] ? '' : `（${d.msg || e.err}）`}`;
  }
  switch (e.t) {
    case 'login': return '登入';
    case 'logout': return '登出';
    case 'intro_done': return '看完開場影片';
    case 'rules_done': return '看完規則與評分標準';
    case 'choose_clues': return `選擇 ${d.n} 個線索`;
    case 'stage2_ack': return '進入第二關';
    case 'cell_open': return `查看題目（第 ${(d.q ?? e.q) + 1} 題）`;
    case 'cell_answer': return `送出答案 → ${d.correct ? '答對' : '答錯'}${d.done ? '，本格完成' : ''}${d.aiPaid ? `（AI 扣 ${d.aiPaid}）` : ''}`;
    case 'cell_pause': return '返回盤面（保存進度）';
    case 'cell_review': return '查看題目回顧';
    case 'hint': return `${d.review ? '重看' : '查看'}第 ${d.stage} 階段提示`;
    case 'ai_open': return `開啟 AI：${aiName(d)}`;
    case 'ai_close': return '收合 AI';
    case 'ai_ask': return `問 ${aiName(d)}：${KIND_LABEL[d.kind] || d.kind}${d.offline ? '（離線回覆）' : ''}`;
    case 'event_open': return '查看事件說明';
    case 'event_refuse': return '拒絕挑戰';
    case 'event_accept': return '接受挑戰，進入準備';
    case 'event_back': return '返回事件說明';
    case 'event_close': return '離開事件準備';
    case 'event_start': return '正式開始事件挑戰';
    case 'event_use': return `使用道具：${ITEM[d.item] || d.item}`;
    case 'event_answer': return `事件第 ${(e.q ?? 0) + 1} 題 → ${d.timeout ? '逾時' : d.correct ? '答對' : '答錯'}${d.finished ? (d.success ? '，事件成功' : '，事件失敗') : ''}`;
    case 'buy': return `購買：${ITEM[d.item] || d.item}`;
    case 'reason_submit': return `確定送出推理（選 ${'ABCD'[d.choice]}）→ ${d.correct ? '正確' : '錯誤'}`;
    case 'resolve_board': return `25 格挑完分流：${{ direct: '直接揭曉', remedial: '補救學習', reason: '推理' }[d.outcome] || ''}`;
    case 'remedial_answer': return `補救第 ${d.i + 1} 題 → ${d.correct ? '答對' : '答錯'}`;
    case 'truth_done': return '看完真相影片';
    case 'settle': return '本關結算';
    case 'next_stage': return '前往第二關';
    case 'finish': return '完成兩關';
    case 'replay': return '重新遊玩';
    case 'explore_stage': return `切換到第 ${d.no} 關`;
    default: return e.t;
  }
}

// ---------- 一般格：每題的作答路徑（LSA 1、3） ----------
function stepOf(e, st) {
  const d = e.d || {};
  if (e.src === 'srv') {
    if (e.ok === 0) return null;
    switch (e.t) {
      case 'cell_open': return '查看題目';
      case 'hint': return d.review ? `重看提示${d.stage}` : `提示第${d.stage}階段`;
      case 'ai_open': {
        const prev = st.lastModel; st.lastModel = d.model;
        return prev && prev !== d.model ? `更換 AI→${AI_LABEL[d.model] || d.model}` : `開啟 ${AI_LABEL[d.model] || d.model}`;
      }
      case 'ai_ask': return `問 ${AI_LABEL[d.model] || d.model}`;
      case 'ai_close': return '收合 AI';
      case 'cell_answer': return `送出→${d.correct ? '答對' : '答錯'}`;
      case 'cell_pause': return '返回盤面';
      default: return null;
    }
  }
  if (e.t === 'click' && (d.on === 'sel' || d.on === 'place')) return '選答案';
  if (e.t === 'click' && d.on === 'clear') return '清空重填';
  if (isEmptySubmit(e)) return '未選答案就送出';
  if (isCancel(e)) return `取消（${/AI/.test(d.m || '') ? 'AI' : '提示'}）`;
  return null;
}
function collapse(steps) {
  const out = [];
  for (const s of steps) {
    const last = out[out.length - 1];
    if (last && last.s === s) last.n++; else out.push({ s, n: 1 });
  }
  return out.map((x) => (x.n > 1 ? `${x.s}×${x.n}` : x.s));
}
function strategy(qEvents) {
  let first = null; let hint = false; let ai = false;
  for (const e of qEvents) {
    if (e.src !== 'srv' || e.ok !== 1) continue;
    if (e.t === 'cell_answer') break;
    if (e.t === 'hint') { hint = true; first = first || '提示'; }
    if (e.t === 'ai_open') { ai = true; first = first || 'AI'; }
  }
  if (!hint && !ai) return '直接選答案';
  if (hint && !ai) return '使用一般提示';
  if (ai && !hint) return '使用 AI';
  return first === '提示' ? '提示 → AI' : 'AI → 提示';
}

function normalCell(id, evs, c) {
  const qs = [0, 1, 2].map((q) => {
    const qe = evs.filter((e) => e.q === q);
    const srv = qe.filter((e) => e.src === 'srv' && e.ok === 1);
    const ans = srv.find((e) => e.t === 'cell_answer');
    const firstOpen = srv.find((e) => e.t === 'cell_open');
    const hints = srv.filter((e) => e.t === 'hint');
    const aiOpens = srv.filter((e) => e.t === 'ai_open');
    const models = [...new Set(aiOpens.map((e) => e.d.model))];
    const timers = (c && c.aiT && c.aiT[q]) || {};
    const aiMs = Object.values(timers).reduce((a, t) => a + (t.ms || 0) + (t.openAt ? Date.now() - t.openAt : 0), 0);
    const st = {};
    const path = collapse(qe.map((e) => stepOf(e, st)).filter(Boolean));
    return {
      q: q + 1, type: Q_TYPE[q],
      reached: !!firstOpen || !!ans,
      result: ans ? (ans.d.correct ? '答對' : '答錯') : (firstOpen ? '未作答' : ''),
      strategy: firstOpen || ans ? strategy(qe) : '',
      path,
      hintMax: hints.length ? Math.max(...hints.map((e) => e.d.stage)) : 0,
      hintViews: hints.filter((e) => !e.d.review).length,
      hintReviews: hints.filter((e) => e.d.review).length,
      aiModels: models.map((m) => AI_LABEL[m] || m),
      aiModelNames: [...new Set(aiOpens.map((e) => e.d.modelName).filter(Boolean))],
      aiOpens: aiOpens.length,
      aiSwitch: Math.max(0, models.length - 1),
      aiAsks: srv.filter((e) => e.t === 'ai_ask').length,
      aiSec: Math.round(aiMs / 1000),
      aiBlocks: aiMs ? Math.max(1, Math.ceil(aiMs / C.RULES.aiBlockMs)) : 0,
      aiCost: c && c.aiPaid ? (c.aiPaid[q] || 0) : 0,
      selChanges: qe.filter((e) => e.src === 'ui' && e.t === 'click' && (e.d.on === 'sel' || e.d.on === 'place')).length,
      emptySubmit: qe.filter(isEmptySubmit).length,
      cancels: qe.filter(isCancel).length,
      sec: firstOpen && ans ? Math.round((ans.at - firstOpen.at) / 1000) : null,
    };
  });
  return { qs };
}

function eventCell(id, evs) {
  const srv = evs.filter((e) => e.src === 'srv' && e.ok === 1);
  const cnt = (t) => srv.filter((e) => e.t === t).length;
  const answers = srv.filter((e) => e.t === 'event_answer');
  const end = answers.find((e) => e.d.finished);
  const qs = [0, 1, 2].map((q) => {
    const a = answers.find((e) => e.q === q);
    const used = srv.filter((e) => e.t === 'event_use' && e.q === q).map((e) => ITEM[e.d.item] || e.d.item);
    return {
      q: q + 1, items: used,
      result: a ? (a.d.timeout ? '逾時' : a.d.correct ? '答對' : '答錯') : '',
      selChanges: evs.filter((e) => e.q === q && e.src === 'ui' && e.t === 'click' && e.d.on === 'sel' && /^eventPlay/.test(e.d.s || '')).length,
      cancels: evs.filter((e) => e.q === q && isCancel(e)).length,
    };
  });
  const shopFromPrep = evs.filter((e) => e.src === 'ui' && e.t === 'click' && e.d.on === 'shop' && e.d.s === 'eventPrep').length;
  return {
    introViews: cnt('event_open'), accept: cnt('event_accept'), refuse: cnt('event_refuse'), leftPrep: cnt('event_close'),
    started: cnt('event_start'), shopFromPrep, qs,
    outcome: end ? (end.d.success ? '成功' : '失敗') : '',
    coinChange: end ? (end.d.success ? C.RULES.coins.eventWin : end.d.coinGain || 0) : null,
    itemsUsed: srv.filter((e) => e.t === 'event_use').map((e) => ITEM[e.d.item] || e.d.item),
  };
}

// 這一格「結束」的時間與結果（給 LSA 7 用）
function cellEnd(id, evs) {
  for (const e of evs) {
    if (e.src !== 'srv' || e.ok !== 1) continue;
    if (e.t === 'cell_answer' && (e.d.done || !e.d.correct)) return { at: e.at, label: e.d.done ? '一般格完成' : '一般格失敗' };
    if (e.t === 'event_answer' && e.d.finished) return { at: e.at, label: e.d.success ? '事件格成功' : '事件格失敗' };
    if (e.t === 'event_refuse') return { at: e.at, label: '拒絕事件' };
  }
  return null;
}

// ---------- 一關的完整報表 ----------
function stageReport(run, no) {
  const st = run.stages[no];
  const all = log.list().filter((e) => e.run === run.id && e.stg === no).sort((a, b) => a.at - b.at);
  const byCell = {};
  for (const id of Object.keys(CELL)) byCell[id] = [];
  for (const e of all) if (e.cell && byCell[e.cell]) byCell[e.cell].push(e);

  // 挑戰順序：第一次真的進入（查看題目／查看事件說明）的先後
  const firstIn = {};
  for (const e of all) {
    if (!e.cell || firstIn[e.cell] || e.src !== 'srv' || e.ok !== 1) continue;
    if (e.t === 'cell_open' || e.t === 'event_open') firstIn[e.cell] = e.at;
  }
  const order = Object.entries(firstIn).sort((a, b) => a[1] - b[1]).map(([id]) => id);
  const ends = Object.fromEntries(Object.keys(CELL).map((id) => [id, cellEnd(id, byCell[id])]));
  // 進入事件（依時間），用來算「離開後先挑戰其他格」
  const entries = all.filter((e) => e.src === 'srv' && e.ok === 1 && (e.t === 'cell_open' || e.t === 'event_open'));

  const cells = {};
  for (const row of C.BOARD) for (const id of row) {
    const meta = CELL[id]; const evs = byCell[id]; const c = st ? st.cells[id] : null;
    const pauses = evs.filter((e) => e.src === 'srv' && e.ok === 1 && e.t === 'cell_pause');
    // LSA 2：每次離開後，回來前中間進入過哪些格子
    const returns = pauses.map((p) => {
      const back = entries.find((e) => e.at > p.at && e.cell === id);
      const between = [...new Set(entries.filter((e) => e.at > p.at && (!back || e.at < back.at) && e.cell !== id).map((e) => e.cell))];
      return { returned: !!back, between };
    });
    // LSA 7：進入這格之前，最近一次結束的是哪一格、結果
    let prev = null;
    if (firstIn[id]) {
      for (const [oid, en] of Object.entries(ends)) {
        if (oid === id || !en || en.at >= firstIn[id]) continue;
        if (!prev || en.at > prev.at) prev = { ...en, cell: oid };
      }
    }
    const fails = prev ? Object.entries(ends).filter(([oid, en]) => oid !== id && en && en.at < firstIn[id]).sort((a, b) => b[1].at - a[1].at) : [];
    let streak = 0; for (const [, en] of fails) { if (/失敗/.test(en.label)) streak++; else break; }
    const views = evs.filter((e) => e.src === 'ui' && e.t === 'view');
    cells[id] = {
      id, kind: meta.kind, zh: meta.kind === 'event' ? `事件 ${meta.event}` : meta.zh, en: meta.en || '',
      status: c ? c.st : 'new', statusLabel: ST_LABEL[c ? c.st : 'new'] || '',
      order: order.indexOf(id) + 1 || null,
      prevResult: prev ? `${prev.label}（${prev.cell}）` : '',
      failStreakBefore: streak,
      opens: evs.filter((e) => e.src === 'srv' && e.ok === 1 && (e.t === 'cell_open' || e.t === 'event_open')).length,
      failedClicks: all.filter((e) => e.src === 'ui' && e.t === 'modal' && e.d.m === '挑戰失敗' && lastCellClick(all, e) === id).length,
      leaves: pauses.length, returns,
      neverReturned: pauses.length > 0 && returns.length > 0 && !returns[returns.length - 1].returned,
      sec: Math.round(views.reduce((a, e) => a + (e.d.ms || 0), 0) / 1000),
      firstAt: evs.length ? evs[0].at : null, lastAt: evs.length ? evs[evs.length - 1].at : null,
      ...(meta.kind === 'event' ? { event: eventCell(id, evs) } : normalCell(id, evs, c)),
      timeline: evs.filter((e) => e.t !== 'view').map((e) => ({ at: e.at, src: e.src, q: e.q, text: describe(e) })),
    };
  }
  return { no, cells, order, general: general(all, st, run, no), timeline: all.map((e) => ({ at: e.at, src: e.src, cell: e.cell, q: e.q, t: e.t, text: describe(e) })) };
}
function lastCellClick(all, modalEv) {
  for (let i = all.indexOf(modalEv) - 1; i >= 0 && i > all.indexOf(modalEv) - 4; i--) {
    const e = all[i];
    if (e.src === 'ui' && e.t === 'click' && e.d.on === 'cell') return e.d.arg;
  }
  return null;
}

// ---------- 一關的整體行為（LSA 4、5、8 與行為清單） ----------
function general(all, st, run, no) {
  const ui = all.filter((e) => e.src === 'ui');
  const srv = all.filter((e) => e.src === 'srv');
  const clicks = (on, s) => ui.filter((e) => e.t === 'click' && e.d.on === on && (!s || e.d.s === s));
  const ok = (t) => srv.filter((e) => e.ok === 1 && e.t === t);
  const err = (t, code) => srv.filter((e) => e.ok === 0 && e.t === t && (!code || e.err === code));
  const RULE_TITLES = ['Grammar Bingo', '學習分數', '線索與推理', '遊戲分數', '金幣與道具', '協助分數'];

  // LSA 4：規則頁點開哪幾項（依順序）
  const ruleOpens = clicks('rule', 'rules').map((e) => Number(e.d.arg));
  const ruleCount = RULE_TITLES.map((t, i) => ({ title: `${i + 1} ${t}`, n: ruleOpens.filter((x) => x === i).length }));
  const choose = ok('choose_clues')[0];

  // LSA 5：商店
  const shopIn = ui.filter((e) => e.t === 'view' && e.d.s === 'shop');
  const shopFrom = { board: clicks('shop', 'board').length, eventPrep: clicks('shop', 'eventPrep').length, bag: ui.filter((e) => e.t === 'click' && e.d.on === 'shop' && /背包/.test(e.d.m || '')).length };
  const buys = Object.fromEntries(Object.keys(ITEM).map((k) => [ITEM[k], ok('buy').filter((e) => e.d.item === k).length]));
  const greyClicks = ui.filter((e) => e.t === 'click' && e.d.dis && e.d.s === 'shop').length;
  const shopSeq = all.filter((e) => (e.src === 'ui' && e.t === 'click' && e.d.s === 'shop') || (e.src === 'srv' && (e.t === 'buy'))).map(describe);

  // LSA 8：推理
  const rs = all.filter((e) => (e.src === 'ui' && (e.d.s === 'reasoning' || e.d.s === 'afterReason') && e.t === 'click') || (e.src === 'srv' && e.t === 'reason_submit' && e.ok === 1));
  const reasonPath = collapse(rs.map((e) => {
    if (e.src === 'srv') return `確定送出→${e.d.correct ? '正確' : '錯誤'}`;
    const d = e.d;
    if (d.on === 'clue') return '查看線索';
    if (d.on === 'sel') return `選答案 ${'ABCD'[Number(d.arg)] || ''}`;
    if (d.on === 'submit') return '送出推理';
    if (d.txt === '再想想') return '再想想';
    if (d.on === 'truth') return '直接進入結果';
    if (d.on === 'board') return '繼續挑戰剩餘格子';
    return null;
  }).filter(Boolean));

  // 各頁面停留
  const dwell = {};
  for (const e of ui.filter((x) => x.t === 'view')) dwell[SCREEN[e.d.s] || e.d.s] = (dwell[SCREEN[e.d.s] || e.d.s] || 0) + (e.d.ms || 0);
  for (const k of Object.keys(dwell)) dwell[k] = Math.round(dwell[k] / 1000);

  const normalAns = ok('cell_answer');
  const evAns = ok('event_answer');
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const typeAcc = [0, 1, 2].map((q) => { const a = normalAns.filter((e) => e.q === q); return { type: Q_TYPE[q], n: a.length, correct: a.filter((e) => e.d.correct).length, pct: pct(a.filter((e) => e.d.correct).length, a.length) }; });
  const evFinished = evAns.filter((e) => e.d.finished);
  const cellsArr = st ? Object.entries(st.cells) : [];
  const hintSrv = ok('hint');
  const aiOpen = ok('ai_open');
  const modelCount = {};
  for (const e of aiOpen) { const k = aiName(e.d); modelCount[k] = (modelCount[k] || 0) + 1; }
  const switchQs = new Set(); const seen = {};
  for (const e of aiOpen) { const k = `${e.cell}-${e.q}`; if (seen[k] && seen[k] !== e.d.model) switchQs.add(k); seen[k] = e.d.model; }
  const itemUse = Object.fromEntries(Object.keys(ITEM).map((k) => [ITEM[k], ok('event_use').filter((e) => e.d.item === k).length]));
  const cancelBy = { 提示: 0, AI: 0, 道具: 0, 其他: 0 };
  for (const e of ui.filter(isCancel)) {
    const m = e.d.m || '';
    if (/提示/.test(m)) cancelBy.提示++; else if (/AI/.test(m)) cancelBy.AI++; else if (/使用|道具|放大鏡|車票|音樂盒/.test(m)) cancelBy.道具++; else cancelBy.其他++;
  }
  const remedial = ok('remedial_answer');

  const behaviors = [
    ['登入與遊玩', '保存並離開（返回盤面保存）', ok('cell_pause').length],
    ['登入與遊玩', '重看開場影片', clicks('rewatch').length + clicks('video').length],
    ['登入與遊玩', '重看真相影片', ui.filter((e) => e.t === 'click' && e.d.on === 'replay' && /truth/.test(e.d.s || '')).length],
    ['關卡選擇', '選擇線索數量', choose ? choose.d.n : ''],
    ['關卡選擇', '點選一般格', ui.filter((e) => e.t === 'click' && e.d.on === 'cell' && CELL[e.d.arg] && CELL[e.d.arg].kind === 'normal').length],
    ['關卡選擇', '點選事件格', ui.filter((e) => e.t === 'click' && e.d.on === 'cell' && CELL[e.d.arg] && CELL[e.d.arg].kind === 'event').length],
    ['一般格作答', '作答題數', normalAns.length],
    ['一般格作答', '答對題數', normalAns.filter((e) => e.d.correct).length],
    ['一般格作答', '答錯題數', normalAns.filter((e) => !e.d.correct).length],
    ['一般格作答', '完成格數', cellsArr.filter(([id, c]) => CELL[id].kind === 'normal' && c.st === 'done').length],
    ['一般格作答', '失敗格數', cellsArr.filter(([id, c]) => CELL[id].kind === 'normal' && c.st === 'fail').length],
    ['一般格作答', 'Bingo 連線條數', st ? st.lines.length : 0],
    ['一般格作答', '未選答案就送出', ui.filter(isEmptySubmit).filter((e) => e.d.s === 'question').length],
    ['提示與 AI 使用', '查看提示（新階段）', hintSrv.filter((e) => !e.d.review).length],
    ['提示與 AI 使用', '提示開到第 1／2／3 階段（題數）', [1, 2, 3].map((n) => new Set(hintSrv.filter((e) => e.d.stage === n).map((e) => `${e.cell}-${e.q}`)).size).join('／')],
    ['提示與 AI 使用', '同一題重看提示', hintSrv.filter((e) => e.d.review).length],
    ['提示與 AI 使用', '開啟 AI（各模型與版本）', Object.entries(modelCount).map(([k, v]) => `${k}×${v}`).join('、')],
    ['提示與 AI 使用', 'AI 使用秒數（全部格子）', cellsArr.reduce((a, [, c]) => a + Object.values(c.aiT || {}).reduce((b, T) => b + Object.values(T).reduce((x, t) => x + (t.ms || 0), 0), 0), 0) / 1000 | 0],
    ['提示與 AI 使用', '對 AI 提問', ok('ai_ask').length],
    ['提示與 AI 使用', '同一題換不同 AI', switchQs.size],
    ['提示與 AI 使用', '一般提示扣分', hintSrv.filter((e) => !e.d.review).reduce((a, e) => a + (C.RULES.hintCost[e.d.stage - 1] || 0), 0)],
    ['提示與 AI 使用', 'AI 扣分', cellsArr.reduce((a, [, c]) => a + Object.values(c.aiPaid || {}).reduce((b, x) => b + (x || 0), 0), 0)],
    ['事件格', '查看事件說明', ok('event_open').length],
    ['事件格', '接受挑戰', ok('event_accept').length],
    ['事件格', '拒絕挑戰', ok('event_refuse').length],
    ['事件格', '事件題答對', evAns.filter((e) => e.d.correct).length],
    ['事件格', '事件題答錯', evAns.filter((e) => !e.d.correct && !e.d.timeout).length],
    ['事件格', '限時題逾時', evAns.filter((e) => e.d.timeout).length],
    ['事件格', '事件成功', evFinished.filter((e) => e.d.success).length],
    ['事件格', '事件失敗', evFinished.filter((e) => !e.d.success).length],
    ['道具與商店', '進入道具商店（盤面／事件準備／背包）', `${shopFrom.board}／${shopFrom.eventPrep}／${shopFrom.bag}`],
    ['道具與商店', '購買道具', Object.entries(buys).map(([k, v]) => `${k}×${v}`).join('、')],
    ['道具與商店', '點到反灰（金幣不足）的道具', greyClicks],
    ['道具與商店', '使用道具', Object.entries(itemUse).map(([k, v]) => `${k}×${v}`).join('、')],
    ['查看資訊', '查看線索（盤面「查看」）', clicks('clue', 'board').length],
    ['查看資訊', '調查資料夾：開啟／放大照片', `${clicks('folder').length}／${clicks('zoom', 'folder').length}`],
    ['查看資訊', '背包：開啟／道具分頁／事件紙條分頁', `${clicks('bag').length}／${ui.filter((e) => e.t === 'click' && e.d.on === 'tab' && e.d.arg === 'items').length}／${ui.filter((e) => e.t === 'click' && e.d.on === 'tab' && e.d.arg === 'notes').length}`],
    ['查看資訊', '遊戲規則、評分標準：遊戲前／遊戲中', `${ui.filter((e) => e.t === 'view' && (e.d.s === 'rules' || e.d.s === 'scoring')).length}／${clicks('rulesModal').length}`],
    ['查看資訊', '故事回顧', clicks('story').length],
    ['推理與結局', '達 1,500 分後前往推理', clicks('reason', 'board').length],
    ['推理與結局', '送出推理', st && st.reason ? (st.reason.correct ? '正確' : '錯誤') : '未推理'],
    ['推理與結局', '推理後：直接結算／回盤面', `${clicks('truth', 'afterReason').length}／${clicks('board', 'afterReason').length}`],
    ['推理與結局', '結局路線', { reason: '推理', direct: '直接揭曉', remedial: '補救學習' }[st && st.outcome] || ''],
    ['補救學習', '補救題作答', remedial.map((e) => (e.d.correct ? '對' : '錯')).join('、')],
    ['解析與回饋', '查看題目回顧（已完成格）：次數／秒數', `${ok('cell_review').length}／${dwell['題目回顧'] || 0}`],
    ['解析與回饋', '補救學習解析：秒數', dwell['補救學習作答'] || 0],
    ['介面操作', '點到鎖住的關卡', clicks('locked').length],
    ['介面操作', '點已失敗的格子', ui.filter((e) => e.t === 'modal' && e.d.m === '挑戰失敗').length + err('cell_open', 'cell_failed').length],
    ['介面操作', '確認視窗按取消（提示／AI／道具）', `${cancelBy.提示}／${cancelBy.AI}／${cancelBy.道具}`],
    ['學習紀錄', '查看學習紀錄', clicks('records').length],
  ];

  const learning = st ? st.learning : 0;
  const outcomes = [
    ['學習分數', learning],
    ['遊戲分數', st && st.gameScore != null ? st.gameScore : ''],
    ['協助分數', st ? st.assist : ''],
    ['答題正確率（一般格）', pct(normalAns.filter((e) => e.d.correct).length, normalAns.length)],
    ['答題正確率（事件格）', pct(evAns.filter((e) => e.d.correct).length, evAns.length)],
    ...typeAcc.map((t) => [`正確率：${t.type}`, t.pct]),
    ['格子完成數（一般格三題全對）', cellsArr.filter(([id, c]) => CELL[id].kind === 'normal' && c.st === 'done').length],
    ['事件成功率', pct(evFinished.filter((e) => e.d.success).length, ok('event_accept').length ? new Set(ok('event_accept').map((e) => e.cell)).size : 0)],
    ['推理結果', st && st.reason ? (st.reason.correct ? '正確' : '錯誤') : '未推理'],
  ];

  return {
    lsa4: { ruleOpens: ruleOpens.map((i) => `${i + 1} ${RULE_TITLES[i] || ''}`), ruleCount, scoringViews: ui.filter((e) => e.t === 'view' && e.d.s === 'scoring').length, inGameRules: clicks('rulesModal').length, clueCount: choose ? choose.d.n : null },
    lsa5: { shopVisits: shopIn.length, shopFrom, buys, greyClicks, coinsLow: err('buy', 'coins_low').length, seq: shopSeq },
    lsa8: { path: reasonPath, choice: st && st.reason ? 'ABCD'[st.reason.choice] : null, correct: st && st.reason ? st.reason.correct : null },
    dwell, behaviors, outcomes,
  };
}

// ---------- 給後台與 CSV ----------
function userReport(user) {
  const runs = (user.runs || []).map((id) => db.data.runs[id]).filter(Boolean);
  const userEvents = log.list().filter((e) => e.uid === user.id);
  return {
    sid: user.sid, name: user.name,
    logins: userEvents.filter((e) => e.t === 'login').length,
    logouts: userEvents.filter((e) => e.t === 'logout').length,
    runs: runs.map((r) => ({
      id: r.id, round: r.round, startedAt: r.startedAt, finishedAt: r.finishedAt,
      stages: Object.fromEntries([1, 2].filter((no) => r.stages[no]).map((no) => [no, stageReport(r, no)])),
    })),
  };
}

function eventsCsv() {
  const users = db.data.users;
  const rows = [['時間', '學號', '輪次', '關卡', '格子', '格子名稱', '題號', '來源', '行為代碼', '行為說明']];
  for (const e of log.list()) {
    const u = users[e.uid]; if (!u || u.guest) continue;
    const meta = e.cell && CELL[e.cell];
    rows.push([new Date(e.at).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }), u.sid, e.round ?? '', e.stg ?? '', e.cell || '',
      meta ? (meta.kind === 'event' ? `事件 ${meta.event}` : meta.zh) : '', e.q != null ? e.q + 1 : '', e.src === 'ui' ? '畫面' : '伺服器',
      e.ok === 0 ? `${e.t}:${e.err}` : e.t, describe(e)]);
  }
  return rows;
}

function cellsCsv() {
  const head = ['學號', '名稱', '輪次', '關卡', '格子', '類型', '文法主題', '狀態', '挑戰順序', '進入前一格結果', '進入前連續失敗數', '進入次數', '返回盤面次數', '離開後中間挑戰其他格數', '離開後未再返回', '停留秒數'];
  for (const n of [1, 2, 3]) head.push(`Q${n}題型`, `Q${n}結果`, `Q${n}作答方式`, `Q${n}路徑`, `Q${n}提示最高階段`, `Q${n}重看提示`, `Q${n}AI模型`, `Q${n}AI版本`, `Q${n}AI開啟次數`, `Q${n}AI提問次數`, `Q${n}換AI次數`, `Q${n}AI秒數`, `Q${n}AI計時區間數`, `Q${n}AI扣分`, `Q${n}改選答案次數`, `Q${n}未選答案送出`, `Q${n}按取消次數`, `Q${n}作答秒數`);
  head.push('事件：查看說明次數', '事件：接受', '事件：拒絕', '事件：準備時進商店', '事件：正式開始');
  for (const n of [1, 2, 3]) head.push(`事件Q${n}使用道具`, `事件Q${n}結果`, `事件Q${n}改選次數`);
  head.push('事件結果', '事件金幣變化');
  const rows = [head];
  for (const u of Object.values(db.data.users)) {
    if (u.guest) continue;
    const R = userReport(u);
    for (const r of R.runs) for (const s of Object.values(r.stages)) for (const c of Object.values(s.cells)) {
      const row = [u.sid, u.name, r.round, s.no, c.id, c.kind === 'event' ? '事件格' : '一般格', c.kind === 'event' ? c.zh : `${c.zh} ${c.en}`, c.statusLabel, c.order ?? '', c.prevResult, c.failStreakBefore,
        c.opens, c.leaves, c.returns.map((x) => x.between.length).join('／'), c.neverReturned ? '是' : '', c.sec];
      for (let i = 0; i < 3; i++) {
        const q = c.qs && c.kind === 'normal' ? c.qs[i] : null;
        row.push(...(q ? [q.type, q.result, q.strategy, q.path.join(' → '), q.hintMax || '', q.hintReviews || '', q.aiModels.join('、'), q.aiModelNames.join('、'), q.aiOpens || '', q.aiAsks || '', q.aiSwitch || '', q.aiSec || '', q.aiBlocks || '', q.aiCost || '', q.selChanges || '', q.emptySubmit || '', q.cancels || '', q.sec ?? '']
          : Array(18).fill('')));
      }
      const E = c.event;
      row.push(...(E ? [E.introViews, E.accept, E.refuse, E.shopFromPrep, E.started] : ['', '', '', '', '']));
      for (let i = 0; i < 3; i++) row.push(...(E ? [E.qs[i].items.join(' → '), E.qs[i].result, E.qs[i].selChanges || ''] : ['', '', '']));
      row.push(E ? E.outcome : '', E && E.coinChange != null ? E.coinChange : '');
      rows.push(row);
    }
  }
  return rows;
}

function behaviorsCsv() {
  const rows = [];
  let head = null;
  for (const u of Object.values(db.data.users)) {
    if (u.guest) continue;
    const R = userReport(u);
    for (const r of R.runs) for (const s of Object.values(r.stages)) {
      const g = s.general;
      if (!head) {
        head = ['學號', '名稱', '登入次數（帳號累計）', '輪次', '關卡',
          ...g.behaviors.map(([cat, name]) => `${cat}｜${name}`), ...g.outcomes.map(([n]) => `成效｜${n}`),
          'LSA4 點開規則順序', 'LSA5 商店操作順序', 'LSA8 推理路徑'];
        rows.push(head);
      }
      rows.push([u.sid, u.name, R.logins, r.round, s.no, ...g.behaviors.map((b) => b[2]), ...g.outcomes.map((o) => o[1] ?? ''),
        g.lsa4.ruleOpens.join(' → '), g.lsa5.seq.join(' → '), g.lsa8.path.join(' → ')]);
    }
  }
  return rows.length ? rows : [['尚無資料']];
}

module.exports = { userReport, stageReport, eventsCsv, cellsCsv, behaviorsCsv, describe };

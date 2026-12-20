// =============================================================
//  全開模式（檢視用工具列）
//  - 跳到任何畫面（標示 Figma 畫面編號）
//  - 直接調整分數、金幣、道具、線索數、格子狀態
//  - 顯示正解、影片可快轉／略過
//  - 預覽所有彈出框
//  - 針對目前畫面留下「修改意見」，可匯出 CSV
//  只有在帳號開啟全開模式（管理頁勾選；示範帳號 demo 預設開啟）時出現。
// =============================================================
import { app, html, esc, go, paint, api, act, popup, modal, closeModal, S, CT, fitStage, isTester } from './core.js';
import { startQuestion, openCell, storyModal, clueZoom, boardTopHandlers, bagModal, showNotices, askHint, showHint, openAI, startAI } from './screens-board.js';
import { rulesPanel, ruleDetail } from './screens-start.js';

const W = 380;
export const SCREEN_LABEL = {
  login: '01 登入', home: '02 遊戲首頁', intro: '02a 開場影片', introReview: '02a 開場影片回顧',
  rules: '03 遊戲規則說明', scoring: '03-2 評分標準', mission: '04 / 20e 任務說明＋選擇線索',
  board: '05 Bingo 盤面', question: 'E1-1~3 一般格作答', cellResult: '07 / 08 格子結果',
  review: '複習 題目回顧', folder: '16a 證據資料夾', shop: '13 道具商店',
  aiChat: '29 AI：提問畫面',
  eventIntro: '09 事件格：接受或拒絕', eventPrep: '09a 事件挑戰準備', eventPlay: '36 / 10 / 37 事件作答', eventResult: '11 / 12 事件結果',
  reasoning: '17 / 17W 推理猜測', afterReason: '18 推理後的選擇', outcome: '20a 未達門檻：分流',
  remedialStart: '32 補救學習：啟動', remedial: '33 / 34 補救學習：作答與解析', remedialDone: '35 補救學習：完成',
  truth: '19a / 20g 真相影片', truthReview: '真相：影片回顧', settle: '20 本關結算',
  stage2Start: '20d 第二關開始', final: '21 最終結算', records: '22 學習紀錄',
};

let open = false;
try { open = localStorage.getItem('upDevOpen') === '1'; } catch {}
let tab = 'jump';
try { tab = localStorage.getItem('upDevTab') || 'jump'; } catch {}
let cellSel = 'E1';
let notes = null;
let notesAll = false;
let busy = false;
let draft = '';
let openSecs = new Set([0, 1, 2]);
try { const v = JSON.parse(localStorage.getItem('upDevSecs')); if (Array.isArray(v)) openSecs = new Set(v); } catch {}

const dev = (op, extra = {}) => act('dev', { op, ...extra });
const firstClues = () => { const st = S(); return st && st.clues && st.clues[0]; };

// ---------- 範例結果（結果畫面用） ----------
function sampleCellResult(withLine) {
  const st = S();
  return {
    correct: true, done: true, q: 2, learningGain: withLine ? 250 : 100, coinGain: 5,
    newLines: withLine ? [{ id: 'R1', name: '第 1 列', label: '時態・介系詞・主被動・名詞與冠詞・分詞構句' }] : [],
    newClues: withLine && st.clues[0] ? [{ ...st.clues[0], index: 0 }] : [],
  };
}

// ---------- 跳畫面清單 ----------
const prepBoard = async (clues = 5) => {
  const st = S();
  if (!st || st.phase !== 'board' || st.settled) await dev('stage', { no: app.state.run.stage, phase: 'board', clues });
  if (S().outcome) await dev('unsettle');
};
const sampleBoard = async () => {
  await prepBoard();
  await dev('board', { mode: 'reset' });
  for (const id of ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'D2', 'A3', 'B3', 'D1', 'B4', 'C4', 'A5', 'E5']) await dev('cell', { id, st: 'done' });
  await dev('cell', { id: 'C2', st: 'fail' });
  await dev('cell', { id: 'E1', st: 'progress', q: 1 });
  await dev('set', { learning: 1300, coins: 30 });
};
const ensureNormal = async () => {
  await prepBoard();
  const c = S().cells[cellSel];
  if (!c || c.kind !== 'normal') cellSel = 'E1';
};
const toQuestion = async (q) => {
  await ensureNormal();
  await dev('cell', { id: cellSel, st: q === 0 ? 'new' : 'progress', q });
  await startQuestion(cellSel);
};

const JUMPS = [
  ['① 登入', [
    ['01 登入畫面', () => go('login')],
  ]],
  ['② 開場、規則與選擇線索', [
    ['02 首頁：第一次進入', async () => { await dev('stage', { no: 1, phase: 'mission' }); await dev('introReset'); go('home'); }],
    ['02b 首頁：第一關進行中', async () => { await sampleBoard(); go('home'); }],
    ['02c 首頁：第一關已完成', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('settleAs', { kind: 'reason-ok' }); go('home'); }],
    ['02d 首頁：兩關都完成', async () => { await dev('finishRun'); go('home'); }],
    ['02a 開場影片', () => go('intro', { review: true })],
    ['02a 開場影片回顧', () => go('introReview', {})],
    ['03 遊戲規則說明', () => go('rules', {})],
    ['03-2 評分標準', () => go('scoring', {})],
    ['04 任務說明＋選擇線索', async () => { await dev('stage', { no: 1, phase: 'mission' }); go('mission', {}); }],
  ]],
  ['③ Bingo 盤面', [
    ['05 盤面（空白）', async () => { await prepBoard(); await dev('board', { mode: 'reset' }); await dev('set', { learning: 0, coins: 0 }); go('board'); }],
    ['05 盤面（進行中範例）', async () => { await sampleBoard(); go('board'); }],
    ['05a 線索全部解鎖・推理已開放', async () => { await prepBoard(); await dev('set', { learning: 1500 }); go('board'); }],
    ['18a 推理後・可進入結算', async () => { await prepBoard(); await dev('outcome', { o: 'reason' }); go('board'); }],
    ['25 格都挑戰完（未達推理門檻）', async () => { await prepBoard(); await dev('set', { learning: 1200 }); await dev('board', { mode: 'challenged' }); go('board'); }],
    ['05s 故事回顧', async () => { await prepBoard(); go('board'); storyModal(); }],
    ['03b 遊戲規則（遊戲中查看）', async () => { await prepBoard(); go('board'); boardTopHandlers.rulesModal(); }],
    ['16a 調查資料夾', async () => { await prepBoard(); go('folder'); }],
    ['16a-Z 線索放大查看', async () => { await prepBoard(); if (S().learning < 1500) await dev('set', { learning: 1500 }); go('board'); clueZoom(0); }],
  ]],
  ['④ 一般格作答（格子可在「調數值」選）', [
    ['第 1 題：找出錯誤的句子', () => toQuestion(0)],
    ['第 2 題：找出錯誤位置', () => toQuestion(1)],
    ['第 3 題：文法推理（拖曳）', () => toQuestion(2)],
    ['31 從中斷題目繼續', async () => { await ensureNormal(); await dev('cell', { id: cellSel, st: 'progress', q: 1 }); go('board'); openCell(cellSel); }],
    ['07 格子完成', async () => { await prepBoard(); go('cellResult', { ok: true, r: sampleCellResult(false), cell: 'A1' }); }],
    ['07a 格子完成＋Bingo 連線', async () => { await prepBoard(); go('cellResult', { ok: true, r: sampleCellResult(true), cell: 'A1' }); }],
    ['08-1 挑戰失敗（第 1 題答錯）', async () => { await prepBoard(); go('cellResult', { ok: false, r: { q: 0, note: '' }, cell: 'C2' }); }],
    ['08-3 挑戰失敗（第 3 題答錯）', async () => { await prepBoard(); go('cellResult', { ok: false, r: { q: 2, note: '' }, cell: 'C2' }); }],
    ['06a 盤面：Bingo 連線通知', async () => { await prepBoard(); go('board'); showNotices([{ t: 'line', l: { name: '第 1 列', label: '時態・介系詞・主被動・名詞與冠詞・分詞構句' } }]); }],
    ['16 盤面：獲得新線索通知', async () => { await prepBoard(); if (S().learning < 300) await dev('set', { learning: 300 }); go('board'); showNotices([{ t: 'clue', c: { ...firstClues(), index: 0 } }]); }],
    ['連線＋新線索（依序出現）', async () => { await prepBoard(); if (S().learning < 300) await dev('set', { learning: 300 }); go('board'); showNotices([{ t: 'line', l: { name: '第 1 列', label: '時態・介系詞・主被動・名詞與冠詞・分詞構句' } }, { t: 'clue', c: { ...firstClues(), index: 0 } }]); }],
    ['複習 題目回顧', async () => { await ensureNormal(); await dev('cell', { id: cellSel, st: 'done' }); app.local.review = null; go('review', { id: cellSel }); }],
  ]],
  ['⑤ 提示與 AI 輔助', [
    ['25 提示：第 1 階段確認', async () => { await toQuestion(1); askHint(1); }],
    ['25a 提示：第 1 階段內容', async () => { await toQuestion(1); await act('hint', { id: cellSel, stage: 1, confirm: true }); app.local.q.hintStage = Math.max(app.local.q.hintStage || 0, 1); showHint(1); }],
    ['25b 提示：第 3 階段內容', async () => { await toQuestion(1); for (const s of [1, 2, 3]) await act('hint', { id: cellSel, stage: s, confirm: true }).catch(() => {}); app.local.q.hintStage = 3; showHint(3); }],
    ['28 AI：扣分說明（第一次開啟）', async () => { await toQuestion(0); openAI(); }],
    ['29 AI：提問畫面（Claude）', async () => { await toQuestion(1); await startAI('claude', true); }],
    ['29 AI：提問畫面（GPT）', async () => { await toQuestion(1); await startAI('gpt', true); }],
  ]],
  ['⑥ 事件格 1・2・3', [1, 2, 3].flatMap((no) => [
    [`09-${no} 事件 ${no}：接受或拒絕`, async () => { await prepBoard(); await dev('event', { no, phase: 'intro' }); go('eventIntro'); }],
    [`09a-${no} 事件 ${no}：挑戰準備`, async () => { await prepBoard(); await dev('event', { no, phase: 'prep' }); go('eventPrep'); }],
    [`事件 ${no}：作答第 1 題`, async () => { await prepBoard(); await dev('items', { n: 1 }); await dev('event', { no, phase: 'play', q: 0 }); app.local.evSel = null; go('eventPlay'); }],
    [`事件 ${no}：作答第 3 題`, async () => { await prepBoard(); await dev('items', { n: 1 }); await dev('event', { no, phase: 'play', q: 2 }); app.local.evSel = null; go('eventPlay'); }],
    [`11-${no} 事件 ${no} 成功`, async () => { await prepBoard(); await dev('eventEnd'); go('eventResult', { r: { success: true, event: no, learningGain: 200, coinGain: 20, newLines: [], newClues: [] } }); }],
    [`12-${no} 事件 ${no} 失敗`, async () => { await prepBoard(); await dev('eventEnd'); go('eventResult', { r: { success: false, event: no, coinGain: -20, timeout: no === 1 } }); }],
  ])],
  ['⑦ 道具商店與背包', [
    ['13 道具商店', async () => { await prepBoard(); await dev('set', { coins: 30 }); app.local.shopSel = 'magnifier'; go('shop', { from: 'board' }); }],
    ['13d 道具商店：金幣不足', async () => { await prepBoard(); await dev('set', { coins: 30 }); app.local.shopSel = 'ticket'; go('shop', { from: 'board' }); }],
    ['14 背包：道具', async () => { await prepBoard(); await dev('items', { n: 1 }); go('board'); bagModal('items'); }],
    ['14a 背包：事件紙條', async () => { await prepBoard(); await dev('notes', { list: [1, 2, 3] }); go('board'); bagModal('notes'); }],
  ]],
  ['⑧ 推理（第一關）', [
    ['17 推理猜測', async () => { await prepBoard(); await dev('set', { learning: 1500 }); app.local.reasonSel = null; go('reasoning'); }],
    ['18 推理後的選擇', async () => { await prepBoard(); await dev('outcome', { o: 'reason' }); go('afterReason'); }],
  ]],
  ['⑨ 未達門檻與補救學習', [
    ['20a 800–1,499 分：直接揭曉', async () => { await prepBoard(); await dev('outcome', { o: 'direct' }); go('outcome'); }],
    ['20a 800 分以下：補救學習', async () => { await prepBoard(); await dev('outcome', { o: 'remedial' }); go('outcome'); }],
    ['32 補救學習：啟動', async () => { await prepBoard(); await dev('outcome', { o: 'remedial' }); go('remedialStart'); }],
    ['33 補救學習：作答', async () => { await prepBoard(); await dev('outcome', { o: 'remedial' }); app.local.rem = { i: 0, sel: null, res: null }; go('remedial'); }],
    ['35 補救學習：完成', async () => { await prepBoard(); await dev('outcome', { o: 'remedial', remedialDone: true }); go('remedialDone'); }],
  ]],
  ['⑩ 真相、結算與第二關', [
    ['19a 第一關真相影片', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('outcome', { o: 'reason' }); go('truth'); }],
    ['第一關真相：影片回顧', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('outcome', { o: 'reason', truth: true }); go('truthReview'); }],
    ['20 第一關結算：推理正確', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('settleAs', { kind: 'reason-ok' }); app.local.reveal = null; go('settle', { stage: 1 }); }],
    ['20-A 第一關結算：推理錯誤', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('settleAs', { kind: 'reason-ng' }); app.local.reveal = null; go('settle', { stage: 1 }); }],
    ['20b 第一關結算：未達門檻', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('settleAs', { kind: 'direct' }); app.local.reveal = null; go('settle', { stage: 1 }); }],
    ['20c 第一關結算：補救學習後', async () => { await dev('stage', { no: 1, phase: 'board' }); await dev('settleAs', { kind: 'remedial' }); app.local.reveal = null; go('settle', { stage: 1 }); }],
    ['20d 第二關開始：資源重置', async () => { await dev('stage', { no: 2, phase: 'start' }); go('stage2Start'); }],
    ['20e 第二關任務＋選線索', async () => { await dev('stage', { no: 2, phase: 'mission' }); go('mission', {}); }],
    ['20f 第二關 Bingo 盤面', async () => { await dev('stage', { no: 2, phase: 'board' }); go('board'); }],
    ['17W 第二關推理：真正的哥哥', async () => { await dev('stage', { no: 2, phase: 'board' }); await dev('set', { learning: 1500 }); app.local.reasonSel = null; go('reasoning'); }],
    ['20g 第二關真相影片', async () => { await dev('stage', { no: 2, phase: 'board' }); await dev('outcome', { o: 'reason' }); go('truth'); }],
    ['第二關真相：影片回顧', async () => { await dev('stage', { no: 2, phase: 'board' }); await dev('outcome', { o: 'reason', truth: true }); go('truthReview'); }],
    ['21 最終結算', async () => { await dev('finishRun'); go('final'); }],
    ['22 學習紀錄', async () => { await dev('finishRun'); go('records', { from: 'final' }); }],
  ]],
];

// ---------- 彈出框預覽 ----------
const POPUPS = [
  ['請先選擇答案', () => popup({ title: '請先選擇答案', text: '先點選一個選項，再按送出。' })],
  ['還沒排完', () => popup({ title: '還沒排完', text: '請把需要的字詞都依序放進上方的框，再送出答案。' })],
  ['先完成第一格', () => popup({ title: '先完成第一格', text: '第一個空格要放「句子裡的線索」，\n例如是誰在做動作、哪個關鍵字。' })],
  ['第二格放文法規則', () => popup({ title: '第二格放文法規則', text: '第二個空格要放「要使用的文法」，\n例如現在分詞或過去式。' })],
  ['空格已經填好了', () => popup({ title: '空格已經填好了', text: '想換答案的話，先點空格把選項移回，\n或按「清空重填」。' })],
  ['協助分數不足', () => popup({ title: '協助分數不足', text: '協助分數不夠使用這個提示了。你還是可以使用 AI 輔助，或試著靠自己作答。' })],
  ['線索尚未解鎖', () => popup({ title: '線索尚未解鎖', text: '學習分數達到這條線索的門檻後，就會自動解鎖。' })],
  ['這格挑戰失敗', () => popup({ title: '挑戰失敗', text: '有一題答錯，這格不能重新挑戰。', btn: '去挑戰其他格子', icon: 'x' })],
  ['事件已完成', () => { const e = CT().events[2]; popup({ title: '事件已完成', text: `事件 2・${e.title}\n「${e.note}」\n完整內容可到「背包 › 事件紙條」查看。`, icon: 'check' }); }],
  ['無法使用這個道具', () => popup({ title: '無法使用這個道具', text: '背包裡這個道具的數量為 0，或它不適用於這種事件。\n事件開始後不能再去商店購買。' })],
  ['學號或密碼錯誤', () => popup({ title: '學號或密碼錯誤', text: '請確認學號與密碼後重新輸入。', btn: '再試一次', icon: 'x' })],
  ['03-規則 1 Grammar Bingo', () => ruleDetail(0)],
  ['03-規則 2 學習分數', () => ruleDetail(1)],
  ['03-規則 3 線索與推理', () => ruleDetail(2)],
  ['03-規則 4 遊戲分數', () => ruleDetail(3)],
  ['03-規則 5 金幣與道具', () => ruleDetail(4)],
  ['03-規則 6 協助分數', () => ruleDetail(5)],
  ['要使用提示嗎？（確認）', () => modal(html`<h3 class="pop-title">要使用提示嗎？</h3><p class="pop-text">查看提示會扣除 5 點協助分數（不影響學習分數）。同一題再次打開不會重複扣分。</p><div class="pop-actions"><button class="btn btn-primary btn-block" data-on="closeModal">確定使用（−5）</button><button class="btn btn-ghost btn-block" data-on="closeModal">取消</button></div>`, { cls: 'pop' })],
  ['要使用 AI 輔助嗎？（確認）', () => modal(html`<h3 class="pop-title">要使用 AI 輔助嗎？</h3><p class="pop-text">開始提問會扣除 5 點協助分數（不影響學習分數）。同一題換另一個 AI 會再扣 5 點，同一個 AI 再次開啟不重複扣分。</p><div class="pop-actions"><button class="btn btn-primary btn-block" data-on="closeModal">確定使用（−5）</button><button class="btn btn-ghost btn-block" data-on="closeModal">取消</button></div>`, { cls: 'pop' })],
  ['提示內容', () => modal(html`<h3 class="pop-title">提示</h3><p class="pop-text">錯誤在逗號前面的分詞。</p><button class="btn btn-primary btn-block" data-on="closeModal">回到作答</button>`, { cls: 'pop' })],
  ['使用道具確認', () => modal(html`<h3 class="pop-title">使用道具：音樂盒？</h3><p class="pop-text">限時題作答時間 +20 秒（每個事件限用一次）<br>確認後數量 −1 並立刻生效，不能收回。</p><div class="pop-actions"><button class="btn btn-primary btn-block" data-on="closeModal">確定使用</button><button class="btn btn-ghost btn-block" data-on="closeModal">取消</button></div>`, { cls: 'pop' })],
];

// ---------- 介面 ----------
function root() {
  let el = document.getElementById('devRoot');
  if (!el) {
    el = document.createElement('div'); el.id = 'devRoot';
    document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('input', (e) => { if (e.target.id === 'devNote') draft = e.target.value; });
    el.addEventListener('toggle', (e) => {
      const d = e.target; if (!d.dataset || d.dataset.sec == null) return;
      const i = Number(d.dataset.sec); if (d.open) openSecs.add(i); else openSecs.delete(i);
      try { localStorage.setItem('upDevSecs', JSON.stringify([...openSecs])); } catch {}
    }, true);
  }
  return el;
}
function currentLabel() {
  const n = app.screen && app.screen.name;
  const st = S();
  let label = SCREEN_LABEL[n] || n || '';
  if (n === 'question' && app.local.q) label = `作答：${(st.cells[app.local.q.cell] || {}).zh || ''} 第 ${app.local.q.q + 1} 題`;
  if (n === 'eventPlay' && st && st.event) label = `事件 ${st.event.no} 作答 第 ${st.event.q + 1} 題`;
  const m = document.querySelector('.modal-layer .pop-title, .modal-layer .panel-title');
  if (m) label += `＋彈出框「${m.textContent.trim().slice(0, 16)}」`;
  return label;
}
function context() {
  const st = S(); const run = app.state && app.state.run;
  if (!st) return '';
  return `第${st.no}關・學習${st.learning}・金幣${st.coins}・協助${st.assist}・線索${st.clueCount || '-'}・${run.round > 1 ? `第${run.round}輪` : ''}`;
}

export function renderDev() {
  if (!isTester()) { const el = document.getElementById('devRoot'); if (el) el.remove(); document.body.classList.remove('dev-open'); app.devWidth = 0; fitStage(); return; }
  if (app.devKey === undefined) app.devKey = true;
  app.devWidth = open ? W : 0;
  document.body.classList.toggle('dev-open', open);
  fitStage();
  const el = root();
  const st = S();
  if (!open) {
    el.innerHTML = `<button class="dev-fab" data-dev="toggle" title="全開模式">🛠 全開模式</button>`;
    return;
  }
  const n = app.screen && app.screen.name;
  const tabs = [['jump', '跳畫面'], ['values', '調數值'], ['popups', '彈出框'], ['notes', '修改意見']];
  let body = '';
  if (tab === 'jump') {
    body = '<p class="dev-tip">跳畫面會直接改動這個帳號的進度，請用測試帳號操作。</p>' + JUMPS.map(([sec, items], si) => `<details data-sec="${si}" ${openSecs.has(si) ? 'open' : ''}><summary>${esc(sec)}</summary><div class="dev-list">${items.map(([l], i) => `<button data-dev="jump" data-s="${si}" data-i="${i}">${esc(l)}</button>`).join('')}</div></details>`).join('');
  } else if (tab === 'values') {
    const cells = st ? Object.values(st.cells) : [];
    const num = (k, v, opts) => `<div class="dev-row"><label>${k}</label><input type="number" data-devset="${opts}" value="${v ?? 0}"><span class="dev-quick">${{ learning: [0, 300, 799, 1200, 1500, 2200], coins: [0, 10, 30, 100], assist: [0, 4, 1500] }[opts].map((q) => `<button data-dev="set" data-k="${opts}" data-v="${q}">${q}</button>`).join('')}</span></div>`;
    body = st ? `
      <h4>本關數值（第 ${st.no} 關）</h4>
      ${num('學習分數', st.learning, 'learning')}${num('金幣', st.coins, 'coins')}${num('協助分數', st.assist, 'assist')}
      <div class="dev-row"><label>道具（每種）</label><span class="dev-quick">${[0, 1, 3].map((q) => `<button data-dev="items" data-v="${q}">×${q}</button>`).join('')}</span></div>
      <div class="dev-row"><label>線索數</label><span class="dev-quick">${[1, 2, 3, 4, 5].map((q) => `<button data-dev="clues" data-v="${q}" class="${st.clueCount === q ? 'on' : ''}">${q}</button>`).join('')}</span></div>
      <h4>盤面</h4>
      <div class="dev-quick wrap"><button data-dev="board" data-v="done">全部完成</button><button data-dev="board" data-v="challenged">剩下的都算挑戰完</button><button data-dev="board" data-v="reset">全部重設</button><button data-dev="boardgo">回盤面</button></div>
      <div class="dev-row"><label>格子</label><select data-devcell>${cells.map((c) => `<option value="${c.id}" ${c.id === cellSel ? 'selected' : ''}>${c.id} ${c.kind === 'event' ? '事件 ' + c.event : c.zh}（${{ new: '一般', progress: '作答中', done: '完成', fail: '失敗', skipped: '略過' }[c.st]}）</option>`).join('')}</select></div>
      <div class="dev-quick wrap">${[['new', '一般格'], ['progress', '作答中'], ['done', '已完成'], ['fail', '失敗'], ['skipped', '略過（事件）']].map(([k, l]) => `<button data-dev="cellst" data-v="${k}">${l}</button>`).join('')}</div>
      <h4>關卡</h4>
      <div class="dev-quick wrap"><button data-dev="stage" data-v="1">重新開始第一關</button><button data-dev="stage" data-v="2">直接到第二關</button><button data-dev="unsettle">撤銷推理／結算</button><button data-dev="newRun">開始新的一輪</button></div>
      <h4>檢視設定</h4>
      <label class="dev-check"><input type="checkbox" data-devopt="key" ${app.devKey ? 'checked' : ''}> 在題目上標示正解</label>
      <label class="dev-check"><input type="checkbox" data-devopt="fast" ${app.fast ? 'checked' : ''}> 影片 10 倍速播放（檢查流程用）</label>
      <p class="dev-tip">全開模式下影片可拖曳進度、右上角可「略過」。</p>` : '<p class="dev-tip">請先登入。</p>';
  } else if (tab === 'popups') {
    body = `<p class="dev-tip">點一下即在目前畫面上顯示該彈出框。</p><div class="dev-list">${POPUPS.map(([l], i) => `<button data-dev="popup" data-i="${i}">${esc(l)}</button>`).join('')}</div>`;
  } else {
    const list = (notes || []).filter((x) => notesAll || x.screen === n);
    body = `
      <div class="dev-note-form"><div class="dev-tip">針對「${esc(currentLabel())}」</div>
        <textarea id="devNote" rows="4" placeholder="例如：按鈕文字改成…、間距太擠、這裡應該顯示…">${esc(draft)}</textarea>
        <button class="dev-primary" data-dev="addnote">記下這個修改意見</button></div>
      <div class="dev-row"><label class="dev-check"><input type="checkbox" data-devopt="all" ${notesAll ? 'checked' : ''}> 顯示所有畫面（${(notes || []).length} 則）</label><a href="/api/dev/notes.csv" class="dev-link">下載 CSV</a></div>
      ${notes == null ? '<p class="dev-tip">載入中…</p>' : list.length ? list.slice().reverse().map((x) => `
        <div class="dev-note ${x.done ? 'done' : ''}"><div class="dev-note-h"><b>${esc(x.label || x.screen)}</b><small>${new Date(x.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}・${esc(x.sid)}</small></div>
          <p>${esc(x.text)}</p><small class="dev-ctx">${esc(x.context)}</small>
          <div class="dev-quick"><button data-dev="notedone" data-id="${x.id}">${x.done ? '標成未處理' : '✓ 已處理'}</button><button data-dev="notedel" data-id="${x.id}">刪除</button></div></div>`).join('') : '<p class="dev-tip">這個畫面還沒有修改意見。</p>'}`;
    if (notes == null) loadNotes();
  }
  const prevScroll = el.querySelector('.dev-body') ? el.querySelector('.dev-body').scrollTop : 0;
  el.innerHTML = `
    <aside class="dev-panel" style="width:${W}px">
      <header><b>🛠 全開模式</b><button data-dev="toggle" title="收合">收合 ›</button></header>
      <div class="dev-cur"><small>目前畫面</small><b>${esc(currentLabel())}</b><small>${esc(context())}</small></div>
      <nav>${tabs.map(([k, l]) => `<button data-dev="tab" data-v="${k}" class="${tab === k ? 'on' : ''}">${l}${k === 'notes' && notes ? `（${notes.filter((x) => !x.done).length}）` : ''}</button>`).join('')}</nav>
      <div class="dev-body">${body}</div>
      ${busy ? '<div class="dev-busy">處理中…</div>' : ''}
    </aside>`;
  const bodyEl = el.querySelector('.dev-body');
  if (bodyEl && renderDev.lastTab === tab) bodyEl.scrollTop = prevScroll;
  renderDev.lastTab = tab;
}

async function loadNotes() {
  try { const r = await api('/api/dev/notes'); notes = r.notes; } catch { notes = []; }
  renderDev();
}

async function run(fn) {
  if (busy) return;
  busy = true; renderDev();
  try { closeModal(true); await fn(); } catch (e) { popup({ title: '全開模式：無法完成', text: e.message }); }
  busy = false; renderDev();
}

function onClick(e) {
  const b = e.target.closest('[data-dev]'); if (!b) return;
  const d = b.dataset; const v = d.v;
  switch (d.dev) {
    case 'toggle': open = !open; try { localStorage.setItem('upDevOpen', open ? '1' : '0'); } catch {} renderDev(); break;
    case 'tab': tab = v; try { localStorage.setItem('upDevTab', v); } catch {} renderDev(); break;
    case 'jump': run(JUMPS[d.s][1][d.i][1]); break;
    case 'popup': POPUPS[d.i][1](); renderDev(); break;
    case 'set': run(async () => { await dev('set', { [d.k]: Number(v) }); paint(); }); break;
    case 'items': run(async () => { await dev('items', { n: Number(v) }); paint(); }); break;
    case 'clues': run(async () => { await dev('clues', { n: Number(v) }); if (['mission', 'home'].includes(app.screen.name)) go('board'); else paint(); }); break;
    case 'board': run(async () => { await dev('board', { mode: v }); go('board'); }); break;
    case 'boardgo': run(async () => { await prepBoard(); go('board'); }); break;
    case 'cellst': run(async () => { await dev('cell', { id: cellSel, st: v, q: 1 }); go('board'); }); break;
    case 'stage': run(async () => { await dev('stage', { no: Number(v), phase: Number(v) === 2 ? 'start' : 'mission' }); go(Number(v) === 2 ? 'stage2Start' : 'mission', {}); }); break;
    case 'unsettle': run(async () => { await dev('unsettle'); go('board'); }); break;
    case 'newRun': run(async () => { await dev('newRun'); go('home'); }); break;
    case 'addnote': {
      const t = document.getElementById('devNote').value.trim();
      if (!t) return;
      run(async () => {
        const r = await api('/api/dev/note', { screen: app.screen.name, label: currentLabel(), context: context(), text: t });
        notes = [...(notes || []), r.note]; draft = '';
      });
      break;
    }
    case 'notedone': run(async () => { const x = notes.find((n) => n.id === d.id); await api('/api/dev/note-update', { id: d.id, done: !x.done }); x.done = !x.done; }); break;
    case 'notedel': if (confirm('刪除這則修改意見？')) run(async () => { await api('/api/dev/note-update', { id: d.id, delete: true }); notes = notes.filter((n) => n.id !== d.id); }); break;
    default:
  }
}
function onChange(e) {
  const t = e.target;
  if (t.dataset.devcell != null) { cellSel = t.value; return; }
  if (t.dataset.devset) { const k = t.dataset.devset; run(async () => { await dev('set', { [k]: Number(t.value) }); paint(); }); return; }
  if (t.dataset.devopt === 'key') { app.devKey = t.checked; paint(); }
  if (t.dataset.devopt === 'fast') { app.fast = t.checked; }
  if (t.dataset.devopt === 'all') { notesAll = t.checked; renderDev(); }
}

// 每次換畫面都更新工具列
app.onPaint = () => { if (!busy) renderDev(); };
// 彈出框開關時也更新「目前畫面」
new MutationObserver(() => { if (open && !busy && tab === 'notes') { const el = document.querySelector('.dev-cur b'); if (el) el.textContent = currentLabel(); } })
  .observe(document.getElementById('stage'), { childList: true });

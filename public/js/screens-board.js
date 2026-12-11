// Bingo 盤面、作答、三階段提示、AI 輔助、格子結果、題目回顧、線索、商店、背包
import { app, register, html, nl, fmt, icon, brand, go, paint, api, act, tryAct, popup, modal, closeModal, confirmBox, toast, S, CT, photo, LETTERS, keyMark, showKey } from './core.js';
import { rulesModal } from './screens-start.js';

const ZH = ['一', '二', '三', '四', '五'];
const evOf = (no) => CT().events[S().no][no];

// ---------- 上方資訊列 ----------
export function topbar() {
  const st = S();
  return html`
    <header class="topbar">${brand()}
      <div class="stats">
        <div class="stat"><div><small>協助分數</small><b>${st.assist}</b></div></div>
        <div class="stat w130">${icon('star')}<div><small>學習分數</small><b>${fmt(st.learning)}</b></div></div>
        <div class="stat">${icon('coin')}<div><small>金幣</small><b>${fmt(st.coins)}</b></div></div>
        <button class="tbtn" data-on="story">${icon('book')}<span>故事回顧</span></button>
        <button class="tbtn" data-on="rulesModal">${icon('rules')}<span>遊戲規則</span></button>
        <button class="tbtn" data-on="shop">${icon('cart')}<span>道具商店</span></button>
        <button class="tbtn" data-on="bag">${icon('bag')}<span>背包</span></button>
      </div>
    </header>`;
}
function progressLine(st) {
  const th = st.thresholds;
  const pct = th.length > 1 ? Math.max(0, Math.min(1, (st.learning - th[0]) / (1500 - th[0]))) * 100 : 0;
  return html`<div class="pline ${th.length === 1 ? 'single' : ''}"><div class="pline-track"><div class="pline-fill" style="width:${pct}%"></div></div>
    ${th.map((t, i) => {
      const ok = st.learning >= t; const last = i === th.length - 1;
      return html`<div class="pdot ${ok ? 'ok' : ''} ${last ? 'last' : ''}" style="left:${th.length === 1 ? 50 : (i / (th.length - 1)) * 100}%">${icon(ok ? 'check' : 'lock')}<span>${fmt(t)}${last ? ' 推理' : ''}</span></div>`;
    })}</div>`;
}

export const boardTopHandlers = {
  story: () => storyModal(),
  rulesModal: () => rulesModal(1),
  shop: () => go('shop', { from: 'board' }),
  bag: () => bagModal(),
};

// ================= 05 Bingo 盤面 =================
register({
  board: {
    render() {
      const st = S(); const D = CT().stages[st.no];
      return html`
        <div class="board-screen">
          ${topbar()}
          ${progressLine(st)}
          <section class="board panel">
            <h2 class="board-title">${D.bingo}</h2>
            <div class="grid">
              <div></div>${'ABCDE'.split('').map((c) => html`<div class="colh">${c}</div>`)}
              ${CT().board.map((row, r) => html`<div class="rowh">${r + 1}</div>${row.map((id) => cellHTML(st.cells[id]))}`)}
            </div>
            <div class="legend"><span><i class="lg"></i>一般格</span><span><i class="lg event"></i>事件格</span><span><i class="lg progress"></i>作答中</span><span><i class="lg fail"></i>失敗</span></div>
          </section>
          <aside class="inv panel">
            <div class="inv-head"><h3>${D.clueTitle}</h3><button class="btn btn-primary btn-sm" data-on="folder">調查資料夾 ›</button></div>
            <div class="inv-list">${st.clues.map((c, i) => (c.unlocked
              ? html`<div class="clue-row">${icon('check', 'ok')}<b>線索${ZH[i]}</b><span>獲得新線索</span><button class="btn btn-primary btn-xs" data-on="clue" data-arg="${i}">查看 ›</button></div>`
              : html`<div class="clue-row locked">${icon('lock')}<b>線索${ZH[i]}</b><span>${fmt(st.thresholds[i])} 分解鎖</span></div>`))}</div>
            ${reasonBox(st)}
          </aside>
        </div>`;
    },
    mount(root, p) {
      // 回到盤面時依序顯示：Bingo 連線 → 新線索通知
      if (p && p.notices && p.notices.length) {
        const queue = [...p.notices]; app.screen.params.notices = [];
        setTimeout(() => showNotices(queue), 120);
      }
    },
    on: {
      ...boardTopHandlers,
      cell: (id) => openCell(id),
      clue: (i) => clueView(Number(i)),
      folder: () => go('folder'),
      reason: () => { app.local.reasonSel = null; go('reasoning'); },
      settle: () => go('truth'),
      resolve: async () => {
        const st = S();
        if (st.canReason) return go('reasoning');
        const r = await tryAct('resolve_board');
        go('outcome', { outcome: r.outcome });
      },
    },
  },
});

function cellHTML(c) {
  if (c.kind === 'event') {
    const ev = evOf(c.event);
    const sub = c.st === 'done' ? '✓ 已完成' : c.st === 'fail' ? '✕ 失敗' : c.st === 'skipped' ? '已略過・可再挑戰' : '點擊查看事件';
    return html`<button class="cell event st-${c.st}" data-on="cell" data-arg="${c.id}"><b>事件 ${c.event}・${ev.modeName}</b><span>${sub}</span></button>`;
  }
  const sub = c.st === 'done' ? '✓ 已完成' : c.st === 'fail' ? '✕ 失敗' : c.st === 'progress' ? `作答中 ${c.q}/3` : '';
  return html`<button class="cell st-${c.st}" data-on="cell" data-arg="${c.id}"><span>${c.en}</span><span>${c.zh}</span>${sub ? html`<em>${sub}</em>` : ''}</button>`;
}

function reasonBox(st) {
  if (st.reason) {
    return html`<div class="reason-box open"><div><b>推理已記錄</b><small>繼續挑戰可累積學習分數，不能再推理</small></div>
      <button class="btn btn-orange btn-sm" data-on="settle">進入結算 ›</button></div>`;
  }
  if (st.canReason) {
    return html`<div class="reason-box open"><div><b>推理 已開放</b><small>線索已全部取得，可以推理一次</small></div>
      <button class="btn btn-orange btn-sm" data-on="reason">前往推理 ›</button></div>`;
  }
  if (st.boardDone) {
    return html`<div class="reason-box open"><div><b>25 格已全部挑戰</b><small>學習分數 ${fmt(st.learning)}，查看接下來怎麼進行</small></div>
      <button class="btn btn-orange btn-sm" data-on="resolve">調查結束 ›</button></div>`;
  }
  const lack = st.clueCount - st.unlocked;
  return html`<div class="reason-box"><div><b>推理 尚未開放</b><small>${lack > 0 ? `還差 ${lack} 個線索` : `學習分數需達 1,500 分`}</small></div></div>`;
}

// ---------- Bingo 連線／新線索通知 ----------
export function noticesFrom(r) {
  const q = [];
  for (const l of r.newLines || []) q.push({ t: 'line', l });
  for (const c of r.newClues || []) q.push({ t: 'clue', c });
  return q;
}
export function showNotices(queue) {
  const n = queue.shift(); if (!n) return;
  const st = S(); const next = () => showNotices(queue);
  if (n.t === 'line') {
    modal(html`<div class="bingo-big">BINGO!</div>
      <div class="eyebrow">BINGO LINE ${st.lines.length}</div>
      <h3>連線達成！</h3>
      <p class="tiny">${n.l.name}：${n.l.label}</p>
      <div class="bingo-gain"><span>連線獎勵</span><b>+150</b></div>
      <p class="tiny">連線獎勵已加入學習分數<br>已完成連線：${st.lines.length} 條（橫、直、斜共 12 條）</p>
      <button class="btn btn-primary btn-block btn-lg mt16" data-on="closeModal">返回盤面</button>`,
    { cls: 'notice', onClose: next, dismiss: false });
  } else {
    const c = n.c;
    modal(html`<div class="pop-icon orange">${icon('check')}</div>
      <div class="eyebrow">NEW CLUE・線索 ${c.index + 1} / ${st.clueCount}</div>
      <h3>獲得新線索！</h3>
      <div class="notice-band">線索${ZH[c.index]}<span class="chip">已解鎖</span></div>
      <div class="pop-actions row"><button class="btn btn-primary btn-lg" data-on="view">查看線索</button><button class="btn btn-outline btn-lg" data-on="closeModal">返回盤面</button></div>`,
    { cls: 'notice', onClose: next, dismiss: false, handlers: { view: () => { closeModal(true); clueView(c.index, next); } } });
  }
}

// ---------- 開格子 ----------
export async function openCell(id) {
  const st = S(); const c = st.cells[id];
  if (c.kind === 'event') {
    if (c.st === 'done') return popup({ title: '事件已完成', text: '事件紙條已放進背包，可以在背包的「事件紙條」查看。' });
    if (c.st === 'fail') return failPopup();
    await tryAct('event_open', { id });
    return go('eventIntro');
  }
  if (c.st === 'done') return go('review', { id });
  if (c.st === 'fail') return failPopup();
  if (c.st === 'progress') {
    return modal(html`
      <h3 class="pop-title">${c.zh}</h3>
      <p class="pop-lead">上次做到第 ${c.q + 1} 題</p>
      ${dots(c.q, 3)}
      <p class="pop-text mt16">第 ${[...Array(c.q).keys()].map((i) => i + 1).join('、')} 題已答對並保存。<br>之前的 AI 提問紀錄也還在。</p>
      <div class="pop-actions"><button class="btn btn-primary btn-block" data-on="go">從第 ${c.q + 1} 題繼續</button>
      <button class="btn btn-outline btn-block" data-on="closeModal">先看看其他格子</button></div>`,
    { cls: 'pop', handlers: { go: () => startQuestion(id) } });
  }
  startQuestion(id);
}
function failPopup() {
  modal(html`<div class="pop-icon x">${icon('x')}</div><h3 class="pop-title center">挑戰失敗</h3>
    <button class="btn btn-primary btn-block btn-lg mt16" data-on="closeModal">去挑戰其他格子</button>`, { cls: 'pop' });
}

export async function startQuestion(id) {
  const r = await tryAct('cell_open', { id });
  app.local.q = { cell: id, q: r.q, question: r.question, sel: null, slots: [null, null], hintStage: r.hintStage, aiModels: r.aiModels, aiModel: r.aiModel };
  go('question');
}

export function dots(doneN, total) {
  return html`<div class="qdots">${[...Array(total)].map((_, i) => html`${i ? html`<i class="qdash"></i>` : ''}<span class="qdot ${i < doneN ? 'ok' : i === doneN ? 'cur' : ''}">${i < doneN ? icon('check') : i + 1}</span>`)}</div>`;
}

// ================= 作答 =================
register({
  question: {
    render() {
      const L = app.local.q; const st = S(); const c = st.cells[L.cell]; const Q = L.question;
      return html`
        <div class="q-screen">
          <header class="q-head">
            <button class="btn btn-dark" data-on="back">${icon('arrowL')} 返回盤面（保存進度）</button>
            <h2>${c.zh}</h2>
            <div class="q-mid"><div class="stat inline"><small>協助分數</small><b>${st.assist}</b></div>${dots(L.q, 3)}</div>
            <div class="q-help"><button class="btn btn-dark" data-on="hint">${icon('ai')} 提示</button><button class="btn btn-dark" data-on="ai">${icon('ai')} AI 輔助</button></div>
          </header>
          <section class="q-card panel">
            <div class="q-meta"><span>QUESTION ${Q.n} / 3</span><span>${Q.prompt}</span></div>
            ${Q.type === 'pick' ? html`
              <div class="q-band"><small>題目</small><p>${Q.question}</p></div>
              <div class="opts">${Q.options.map((o, i) => html`
                <button class="opt ${L.sel === i ? 'sel' : ''}" data-on="sel" data-arg="${i}" aria-pressed="${L.sel === i}"><span class="opt-l">${LETTERS[i]}</span><span>${o}</span>${keyMark(Q.key === i)}</button>`)}</div>
            ` : reasonQ(L)}
            <div class="q-foot">
              ${Q.type === 'reason' ? html`<small class="tiny">拖曳或點選選項放進空格・點空格可以移回</small><span class="grow"></span><button class="btn btn-outline btn-lg" data-on="clear">清空重填</button>` : html`<span class="grow"></span>`}
              <button class="btn btn-primary btn-lg w200" data-on="submit">送出答案</button>
            </div>
          </section>
        </div>`;
    },
    mount(root) { if (app.local.q.question.type === 'reason') bindDrag(root); },
    on: {
      sel: (i) => { app.local.q.sel = Number(i); paint(); },
      place: (i) => placeCard(Number(i)),
      unplace: (slot) => { app.local.q.slots[Number(slot)] = null; paint(); },
      clear: () => { app.local.q.slots = [null, null]; paint(); },
      submit: () => submitAnswer(),
      back: () => saveModal(),
      hint: () => openHint(),
      ai: () => openAI(),
    },
  },
});

function reasonQ(L) {
  const Q = L.question;
  const placed = new Set(L.slots.filter((x) => x != null));
  const slot = (k) => {
    const v = L.slots[k];
    return v == null
      ? html`<div class="slot empty" data-slot="${k}">拖曳到這裡</div>`
      : html`<button class="slot filled" data-slot="${k}" data-on="unplace" data-arg="${k}">${Q.cards[v].t}</button>`;
  };
  return html`
    <p class="q-text">${Q.question}</p>
    <div class="reason-line">因為有 ${slot(0)} ，所以要使用 ${slot(1)}</div>
    <div class="cards">${Q.cards.map((c, i) => {
      const k = showKey() && Q.key && Q.key.includes(i);
      return placed.has(i)
        ? html`<span class="wcard ghost">${c.t}</span>`
        : html`<button class="wcard" draggable="true" data-card="${i}" data-on="place" data-arg="${i}">${c.t}${k ? html`<small class="dev-key">第${Q.key[0] === i ? '一' : '二'}格</small>` : ''}</button>`;
    })}</div>`;
}

const FIRST_TIP = { title: '先完成第一格', text: '第一個空格要放「句子裡的線索」，\n例如是誰在做動作。' };
const SECOND_TIP = { title: '第二格放文法規則', text: '第二個空格要放「要使用的文法」，\n例如現在分詞或過去分詞。' };
const FULL_TIP = { title: '空格已經填好了', text: '想換答案的話，先點空格把選項移回，\n或按「清空重填」。' };
function placeCard(i, target) {
  const L = app.local.q; const card = L.question.cards[i];
  let slot = target;
  if (slot == null) slot = L.slots[0] == null ? 0 : L.slots[1] == null ? 1 : -1;
  if (slot === -1 || L.slots[slot] != null) return popup(FULL_TIP);
  if (slot === 1 && L.slots[0] == null) return popup(FIRST_TIP);
  if (slot === 0 && card.k === 'rule') return popup(FIRST_TIP);
  if (slot === 1 && card.k === 'clue') return popup(SECOND_TIP);
  L.slots[slot] = i; paint();
}
function bindDrag(root) {
  root.querySelectorAll('[data-card]').forEach((el) => {
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', el.dataset.card); el.classList.add('dragging'); });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
  });
  root.querySelectorAll('.slot').forEach((el) => {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault(); el.classList.remove('over');
      const i = Number(e.dataTransfer.getData('text/plain'));
      if (!Number.isNaN(i)) placeCard(i, Number(el.dataset.slot));
    });
  });
}

async function submitAnswer() {
  const L = app.local.q; const Q = L.question;
  let answer;
  if (Q.type === 'pick') {
    if (L.sel == null) return popup({ title: '請先選擇答案', text: '先點選一個選項，再按送出。' });
    answer = L.sel;
  } else {
    if (L.slots.some((x) => x == null)) return popup({ title: '還沒排完', text: '請把需要的字詞都依序放進上方的框，再送出答案。' });
    answer = L.slots;
  }
  const r = await tryAct('cell_answer', { id: L.cell, q: L.q, answer });
  const c = S().cells[L.cell];
  const yours = Q.type === 'pick'
    ? html`<span class="opt-l">${LETTERS[answer]}</span><span>${Q.options[answer]}</span>`
    : html`<span class="opt-l">${icon('check')}</span><span>因為有 ${Q.cards[answer[0]].t}，所以要使用 ${Q.cards[answer[1]].t}</span>`;
  const head = (ok) => html`<div class="fb-head ${ok ? 'ok' : 'ng'}"><span class="fb-ic">${icon(ok ? 'check' : 'x')}</span><b>${ok ? '答對了' : '答錯了'}</b><small>${c.zh}・第 ${L.q + 1} / 3 題</small></div>`;
  const aiNote = r.aiPaid ? html`<p class="tiny">本格 AI 輔助已扣協助分數 ${r.aiPaid} 分</p>` : '';
  if (r.correct && !r.done) {
    modal(html`${head(true)}<p class="fb-q">${Q.type === 'pick' ? Q.question : '因為有 ＿＿＿，所以要使用 ＿＿＿'}</p>
      <div class="fb-ans">${yours}<small>你的答案</small></div>${aiNote}
      <button class="btn btn-primary btn-block btn-lg mt8" data-on="next">下一題（${L.q + 2} / 3） ${icon('arrowR')}</button>`,
    { cls: 'fb', dismiss: false, handlers: { next: () => { Object.assign(L, { q: L.q + 1, question: r.next, sel: null, slots: [null, null], hintStage: 0 }); go('question'); } } });
  } else if (r.correct && r.done) {
    modal(html`${head(true)}<p class="fb-q">因為有 ＿＿＿，所以要使用 ＿＿＿</p>
      <div class="fb-ans">${yours}<small>你的答案</small></div>
      <div class="fb-note">${r.note}</div>${aiNote}
      <button class="btn btn-primary btn-block btn-lg" data-on="next">本格完成，查看結果 ${icon('arrowR')}</button>`,
    { cls: 'fb', dismiss: false, handlers: { next: () => go('cellResult', { ok: true, r, cell: L.cell }) } });
  } else {
    modal(html`${head(false)}<p class="fb-note plain">很可惜，這題答錯了。<br>任一題答錯，本格即判定失敗，失敗格不能重新挑戰。</p>${aiNote}
      <button class="btn btn-primary btn-block btn-lg mt8" data-on="next">查看本格結果</button>`,
    { cls: 'fb', dismiss: false, handlers: { next: () => go('cellResult', { ok: false, r, cell: L.cell }) } });
  }
}

function saveModal() {
  const L = app.local.q; const c = S().cells[L.cell];
  modal(html`
    <h3 class="pop-title">先回到 Bingo 盤面？</h3>
    <div class="save-cell"><b>${c.zh}</b><span class="chip dashed">${L.q > 0 ? `作答中 ${L.q}/3` : '尚未作答'}</span></div>
    ${L.q > 0 ? html`
      <p class="pop-text">這格會標記為「作答中」，下次點進來會從第 ${L.q + 1} 題繼續。</p>
      <ul class="checks"><li>已答對的第 ${[...Array(L.q).keys()].map((i) => i + 1).join('、')} 題會保留</li><li>AI 提問紀錄會一起保存</li><li>關卡結算時仍是「作答中」的格子，視為未挑戰</li></ul>`
    : html`<p class="pop-text">這格還沒有作答，回到盤面後仍是一般格，隨時可以再挑戰。</p>`}
    <div class="pop-actions row"><button class="btn btn-outline btn-block" data-on="closeModal">繼續作答</button><button class="btn btn-primary btn-block" data-on="save">保存並返回</button></div>`,
  { cls: 'pop', handlers: { save: async () => { await tryAct('cell_pause', { id: L.cell }); go('board'); } } });
}

// ---------- 三階段提示 ----------
const HINT_COST = [2, 5, 8];
function openHint() {
  const L = app.local.q;
  if (L.hintStage > 0) return showHint(L.hintStage);
  askHint(1);
}
export function askHint(stage) {
  const cost = HINT_COST[stage - 1];
  if (S().assist < cost) return popup({ title: '協助分數不足', text: '協助分數不夠使用這個提示了。你還是可以使用 AI 輔助，或試著靠自己作答。' });
  modal(html`<h3 class="pop-title">要看第 ${stage} 階段提示嗎？</h3>
    <p class="pop-text">會扣 ${cost} 點協助分數，不影響學習分數。</p>
    <div class="pop-actions"><button class="btn btn-primary btn-block" data-on="ok">確定使用（−${cost}）</button><button class="btn btn-outline btn-block" data-on="cancel">取消</button></div>`,
  { cls: 'pop', handlers: {
    ok: async () => {
      try { const r = await act('hint', { id: app.local.q.cell, stage, confirm: true }); app.local.q.hintStage = r.max; paint(); hintBox(r); }
      catch (e) { if (e.code === 'assist_low') popup({ title: '協助分數不足', text: '協助分數不夠使用這個提示了。你還是可以使用 AI 輔助，或試著靠自己作答。' }); else popup({ title: '無法完成', text: e.message }); }
    },
    cancel: () => { if (stage > 1) showHint(stage - 1); else closeModal(); },
  } });
}
export async function showHint(stage) {
  const r = await tryAct('hint', { id: app.local.q.cell, stage });
  hintBox(r);
}
function hintBox(r) {
  const s = r.stage; const max = r.max;
  modal(html`<div class="hint-head"><h3>提示</h3><small>第 ${s} 階段／共 3 階段</small></div>
    <div class="hint-bars">${[1, 2, 3].map((k) => html`<i class="${k <= s ? 'on' : ''}"></i>`)}</div>
    <p class="hint-text">${r.hint}</p>
    <div class="hint-nav">
      ${s > 1 ? html`<button class="link" data-on="prev">‹ 看第 ${s - 1} 階段</button>` : ''}
      ${s < 3 ? html`<button class="link" data-on="next">看第 ${s + 1} 階段${s + 1 > max ? `（−${HINT_COST[s]}）` : ''} ›</button>` : ''}
    </div>
    <div class="pop-actions"><button class="btn btn-outline btn-block" data-on="closeModal">回到作答</button></div>`,
  { cls: 'pop', handlers: {
    prev: () => showHint(s - 1),
    next: () => (s + 1 <= max ? showHint(s + 1) : askHint(s + 1)),
  } });
}

// ---------- AI 輔助 ----------
const AI_MODELS = [{ id: 'gpt', name: 'GPT' }, { id: 'gemini', name: 'Gemini' }, { id: 'claude', name: 'Claude' }];
export function openAI() {
  const L = app.local.q;
  const model = L.aiModel || 'claude';
  if (L.aiModels.length) return startAI(model, false);
  modal(html`<h3 class="pop-title">使用 AI 輔助怎麼扣分？</h3>
    <p class="pop-text">開始使用就會計時，依「累計使用時間」扣協助分數，不影響學習分數。</p>
    <div class="ai-rule-table"><div><span>使用時間</span><span>扣協助分數</span></div><div><span>3 分鐘內</span><span>5 分</span></div>
      <div><span>3–6 分鐘</span><span>10 分</span></div><div><span>6–9 分鐘</span><span>15 分</span></div><div><span>之後每多 3 分鐘</span><span>再加 5 分</span></div></div>
    <ul class="checks"><li>同一格內，使用同一個 AI 的時間會跨小題累計。</li><li>收合 AI 時暫停計時，各模型分開累計。</li><li>答完第三題或答錯結束時，一次扣除本格的 AI 協助分數。</li></ul>
    <div class="pop-actions"><button class="btn btn-primary btn-block btn-lg" data-on="ok">開始使用 AI</button><button class="btn btn-outline btn-block btn-lg" data-on="closeModal">取消</button></div>`,
  { cls: 'pop', handlers: { ok: () => startAI(model, true) } });
}
export async function startAI(model, confirm) {
  const L = app.local.q;
  const r = await tryAct('ai_open', { id: L.cell, model, confirm });
  L.aiModel = model;
  if (!L.aiModels.includes(model)) L.aiModels.push(model);
  app.local.ai = { model, base: r.elapsed, since: Date.now(), otherCost: r.otherCost, paidCost: r.paidCost, asks: r.asks };
  go('aiChat', { model });
}
const aiCost = (ms) => 5 * Math.max(1, Math.ceil(ms / 180000));
function pendingAiCost(a, ms) {
  const cost = a.otherCost + aiCost(ms) - a.paidCost;
  return Number.isFinite(cost) ? Math.max(0, cost) : '?';
}
let aiTimer = 0;
register({
  aiChat: {
    render(p) {
      const L = app.local.q; const Q = L.question; const c = S().cells[L.cell]; const A = app.local.ai;
      const key = `${L.cell}-${L.q}-${p.model}`;
      const chat = (app.local.chats ||= {})[key] ||= [];
      const summary = Q.type === 'pick' ? Q.options.map((o, i) => `${LETTERS[i]}. ${o}`).join('　') : `因為有 ＿＿＿，所以要使用 ＿＿＿\n選項：${Q.cards.map((x) => x.t).join('／')}`;
      return html`<div class="ai-screen">
        <aside class="ai-left">
          <button class="btn btn-dark btn-block" data-on="close">${icon('arrowL')} 收合 AI，回到作答</button>
          <div class="ai-q"><small>${c.zh}・QUESTION ${Q.n} / 3</small><p class="en">${Q.question}</p><p class="opts-line">${nl(summary)}</p></div>
          <div class="ai-log"><h4>本題 AI 使用紀錄</h4>
            <div>本格預計扣協助分數：<b id="aiCost">${pendingAiCost(A, A.base)}</b>（本格結束時扣除）</div>
            <div>提問次數：<span id="askN">${A.asks}</span></div>
            <div class="rule">同一格的三小題接續計時，各模型分開累計。3 分鐘內扣 5 分，每多 3 分鐘再加 5 分。</div></div>
          <div class="ai-clock"><span id="aiTime">00:00</span></div>
        </aside>
        <section class="ai-chat">
          <header>${icon('ai')}<b>AI 輔助學習</b>
            <div class="ai-tabs">${AI_MODELS.map((m) => html`<button class="ai-tab ${m.id === p.model ? 'on' : ''}" data-on="switch" data-arg="${m.id}">${m.name}</button>`)}</div></header>
          <div class="chat-log" id="chatLog">${chat.length ? chat.map(bubble) : html`<p class="chat-empty">用自己的話問 AI，或點下方的問題。<br>AI 會給你提示，但不會直接告訴你答案。</p>`}</div>
          <div class="chips">${[['grammar', '這題在考什麼？'], ['keyword', '有哪些關鍵字要注意？'], ['structure', '可以幫我拆這個句子嗎？'], ['example', '給我一個類似的例句']].map(([k, t]) => html`<button class="chip-btn" data-on="ask" data-arg="${k}">${t}</button>`)}</div>
          <form class="chat-input" id="chatForm"><input id="chatText" maxlength="300" placeholder="用你自己的話問 AI…" autocomplete="off"><button class="btn" type="submit" aria-label="送出">${icon('send')}</button></form>
        </section></div>`;
    },
    mount(root) {
      const log = root.querySelector('#chatLog'); log.scrollTop = log.scrollHeight;
      root.querySelector('#chatForm').addEventListener('submit', (e) => {
        e.preventDefault(); const t = root.querySelector('#chatText').value.trim();
        if (t) ask('free', t);
      });
      clearInterval(aiTimer);
      const tick = () => {
        const A = app.local.ai; if (!A) return;
        const ms = A.base + (Date.now() - A.since);
        const s = Math.floor(ms / 1000);
        const t = document.getElementById('aiTime'); if (t) t.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        const c = document.getElementById('aiCost'); if (c) c.textContent = pendingAiCost(A, ms);
      };
      tick(); aiTimer = setInterval(tick, 500);
    },
    leave() { clearInterval(aiTimer); },
    on: {
      close: async () => { await tryAct('ai_close', { id: app.local.q.cell }); go('question'); },
      switch: (m) => { if (m !== app.screen.params.model) startAI(m, true); },
      ask: (k) => ask(k),
    },
  },
});
const ASK_TEXT = { grammar: '這題在考什麼？', keyword: '有哪些關鍵字要注意？', structure: '可以幫我拆這個句子嗎？', example: '給我一個類似的例句' };
function bubble(m) {
  return m.role === 'user'
    ? html`<div class="msg me">${m.content}</div>`
    : html`<div class="msg ai">${m.label ? html`<small>${m.label}</small><br>` : ''}${nl(m.content)}</div>`;
}
let asking = false;
async function ask(kind, text = '') {
  if (asking) return;
  const L = app.local.q; const model = app.screen.params.model;
  const chat = app.local.chats[`${L.cell}-${L.q}-${model}`];
  const history = chat.map((m) => ({ role: m.role, content: m.content }));
  chat.push({ role: 'user', content: kind === 'free' ? text : ASK_TEXT[kind] });
  chat.push({ role: 'assistant', content: '思考中…' });
  asking = true; paint();
  try {
    const r = await api('/api/ai/ask', { cell: L.cell, model, kind, text, history });
    chat.pop(); chat.push({ role: 'assistant', content: r.reply, label: r.kindLabel + (r.offline ? '・離線提示' : '') });
    app.local.ai.asks = r.asks;
  } catch (e) {
    chat.pop(); chat.push({ role: 'assistant', content: `（${e.message}）` });
  }
  asking = false;
  if (app.screen.name === 'aiChat') paint();
}

// ================= 07 / 08 格子結果 =================
register({
  cellResult: {
    render(p) {
      const { r } = p; const st = S();
      const assistSpent = r.assistSpent ?? r.aiPaid ?? 0;
      const assistRow = html`<div class="gain gain-simple"><span>協助分數</span><b class="${assistSpent ? 'neg' : ''}">${assistSpent ? `−${fmt(assistSpent)}` : '0'}</b></div>`;
      if (!p.ok) {
        const w = r.q;
        return html`<div class="result-screen">
          <div class="divider-title">${CT().stages[st.no].bingo.replace('BINGO', 'Bingo')}・一般文法格</div>
          <h2 class="result-title ng">挑戰失敗</h2>
          <div class="result-card panel">
            <h3>3 題需全部答對才算完成此格 <span class="chip ng">未完成</span></h3>
            <ul class="qstatus">${[0, 1, 2].map((i) => html`<li class="${i < w ? 'ok' : i === w ? 'ng' : ''}"><b>第 ${i + 1} 題</b>${i < w ? '答對' : i === w ? '答錯' : '未作答'}</li>`)}</ul>
            ${assistRow}
            <div class="result-foot"><span>任一題答錯即結束本格。此格已標記為失敗格，不能重新挑戰。</span></div>
          </div>
          <button class="btn btn-primary btn-lg" data-on="board">${icon('arrowL')} 返回 Bingo 盤</button>
        </div>`;
      }
      const base = r.learningGain - (r.newLines || []).length * 150;
      return html`<div class="result-screen">
        <div class="divider-title">${CT().stages[st.no].bingo.replace('BINGO', 'Bingo')}・一般文法格</div>
        <h2 class="result-title">格子完成</h2>
        <div class="result-card panel">
          <div class="q3ok">${['Q1', 'Q2', 'Q3'].map((q) => html`<span>${icon('check')}${q}</span>`)}</div>
          <div class="gains">
            <div class="gain gain-simple"><span>學習分數</span><b>+${base}</b></div>
            <div class="gain gain-simple"><span>金幣</span><b>+${r.coinGain}</b></div>
            ${assistRow}
          </div>
          <div class="result-foot"><span>學習分數已加入本關累計</span><span>回盤面查看最新的線索進度</span></div>
        </div>
        <button class="btn btn-primary btn-lg" data-on="board">${icon('arrowL')} 返回 Bingo 盤</button>
      </div>`;
    },
    on: { board: () => go('board', { notices: app.screen.params.ok ? noticesFrom(app.screen.params.r) : [] }) },
  },
});

// ================= 題目回顧 =================
register({
  review: {
    render(p) {
      const R = app.local.review && app.local.review.id === p.id ? app.local.review : null;
      if (!R) {
        tryAct('cell_review', { id: p.id }).then((r) => { app.local.review = r; paint(); }).catch(() => go('board'));
        return html`<div class="loading">載入中…</div>`;
      }
      return html`<div class="review-screen">
        <header class="q-head"><button class="btn btn-dark" data-on="board">${icon('arrowL')} 返回盤面</button><h2>${R.id}｜${R.zh}</h2><span class="chip ok">已完成・回顧本格三題</span></header>
        <section class="panel review-card">
          <div class="eyebrow">REVIEW・題目回顧</div><h3>三題皆已答對</h3>
          <ol class="rv-list">
            <li><small>第 1 題・找出錯誤的句子</small><p class="en">${R.q1}</p></li>
            <li><small>第 2 題・找出錯誤位置並改正</small><p class="en">${R.q2}</p></li>
            <li><small>第 3 題・文法概念推理</small><p>${R.q3}</p></li>
          </ol>
          <div class="fb-note"><b>重點整理</b><br>${R.note}</div>
          <div class="panel-foot"><span></span><button class="btn btn-primary btn-lg" data-on="board">返回盤面</button></div>
        </section></div>`;
    },
    on: { board: () => go('board') },
  },
});

// ================= 故事回顧 =================
export function storyModal() {
  const story = CT().story;
  modal(html`
    <div class="eyebrow">STORY</div><h2 class="panel-title" style="font-weight:700;font-size:26px">故事回顧</h2>
    <div class="story-sec"><h4>故事背景</h4><p>${story.background}</p></div>
    <div class="story-sec"><h4>哥哥留下的紙條</h4><blockquote class="note-quote">${story.note}</blockquote></div>
    <div class="pop-actions row"><button class="btn btn-outline btn-block btn-lg" data-on="video">${icon('play')} 重看開場影片</button><button class="btn btn-primary btn-block btn-lg" data-on="closeModal">關閉，回到盤面</button></div>`,
  { cls: 'story', handlers: { video: () => go('intro', { review: true, back: 'board' }) } });
}

// ================= 線索：查看（16a-D）與放大（16a-Z） =================
export function clueView(i, onClose) {
  const st = S(); const c = st.clues[i];
  if (!c || !c.unlocked) return popup({ title: '線索尚未解鎖', text: '學習分數達到這條線索的門檻後，就會自動解鎖。' });
  modal(html`
    <div class="zoom">
      <div data-on="zoomimg" data-arg="${i}" style="cursor:zoom-in">${photo(c.photo, '', c.img)}</div>
      <div class="zoom-side">
        <div class="zoom-head"><span>線索${ZH[i]}</span><span class="chip">${icon('check')} 已取得</span></div>
        <h3>${c.name}</h3>
        <blockquote class="note-quote">「${c.text}」</blockquote>
        <button class="btn btn-outline btn-lg btn-block zoom-close" data-on="closeModal">關閉</button>
      </div>
    </div>`, { cls: 'zoom-modal', onClose, handlers: { zoomimg: () => { closeModal(true); clueZoom(i, () => clueView(i, onClose)); } } });
}
export function clueZoom(i, onClose) {
  const c = S().clues[i];
  if (!c || !c.unlocked) return popup({ title: '線索尚未解鎖', text: '學習分數達到這條線索的門檻後，就會自動解鎖。' });
  modal(html`<img src="/assets/${c.img}" alt="${c.name}"><button class="imgzoom-x" data-on="closeModal" aria-label="關閉">×</button>`, { cls: 'imgzoom', onClose });
}

register({
  folder: {
    render() {
      const st = S(); const D = CT().stages[st.no];
      return html`<div class="folder-screen">
        <header class="folder-head"><button class="btn btn-dark" data-on="board">${icon('arrowL')} 返回 Bingo 盤面</button><h2>調查資料夾｜第${st.no === 1 ? '一' : '二'}關 ${D.short}</h2><span class="count">已取得 ${st.unlocked} / ${st.clueCount}</span></header>
        <div class="folder-grid n${st.clueCount}">${st.clues.map((c, i) => (c.unlocked ? html`
          <article class="fcard"><div class="fcard-head"><span>線索${ZH[i]}</span><span class="chip sm">${icon('check')} 已取得</span></div>
            <div>${photo(c.photo, '', c.img)}</div><h4>${c.name}</h4><p class="fq">「${c.text}」</p>
            <button class="btn btn-outline btn-block" data-on="zoom" data-arg="${i}">放大查看</button></article>`
          : html`<article class="fcard locked"><div class="fcard-head"><span>線索${ZH[i]}</span><span class="chip sm">${icon('lock')} 未解鎖</span></div>
            <div class="photo locked" style="height:168px;min-height:0">${icon('lock', 'photo-ic')}<span>${fmt(st.thresholds[i])} 分解鎖</span></div><h4>？？？</h4><p class="tiny">學習分數達到 ${fmt(st.thresholds[i])} 分後解鎖。</p></article>`))}</div>
      </div>`;
    },
    on: { board: () => go('board'), zoom: (i) => clueZoom(Number(i)) },
  },
});

// ================= 13 道具商店 =================
register({
  shop: {
    render(p) {
      const st = S(); const items = Object.values(CT().items);
      let selId = app.local.shopSel || 'magnifier';
      if (st.coins < CT().items[selId].price) selId = (items.find((it) => st.coins >= it.price) || CT().items[selId]).id;
      const sel = CT().items[selId];
      const enough = st.coins >= sel.price;
      const fromEvent = p.from === 'event';
      return html`<div class="shop-screen">
        <header class="shop-head">
          <button class="btn btn-dark" data-on="back">${icon('arrowL')} ${fromEvent ? '返回事件準備' : '返回 Bingo 盤面'}</button>
          <h2>調查道具商店<small>道具只能在事件格使用・需在事件開始前購買</small></h2>
          <div class="stat">${icon('coin')}<div><small>目前金幣</small><b>${fmt(st.coins)}</b></div></div>
        </header>
        <div class="shop-body">
          <div class="shop-list panel">${items.map((it) => {
            const off = st.coins < it.price;
            return html`<button class="item-card ${sel.id === it.id ? 'on' : ''} ${off ? 'off' : ''}" ${off ? 'disabled' : ''} data-on="pick" data-arg="${it.id}">
              <div class="ic-img"><img src="/assets/${it.img}" alt=""></div>
              <b>${it.name}</b><small>${it.short}</small>
              <dl><dt>效果</dt><dd>${it.effect}</dd><dt>適用事件</dt><dd>${it.events.length === 1 ? html`<span class="chip">事件 1 限時挑戰</span>` : it.events.map((e) => html`<span class="chip">事件 ${e}</span>`)}</dd></dl>
              <div class="ic-price"><b>${it.price} 金幣</b><small>${off ? html`${icon('lock')} 金幣不足・無法購買` : `背包持有 ×${st.items[it.id]}`}</small></div>
            </button>`;
          })}</div>
          <aside class="shop-detail panel">
            <h4>道具說明</h4>
            <h3>${sel.name}</h3><p>${sel.desc}</p>
            <dl class="kv"><dt>價格</dt><dd>${sel.price} 金幣</dd><dt>${enough ? '購買後剩餘' : '目前金幣'}</dt><dd>${enough ? st.coins - sel.price : st.coins} 金幣</dd></dl>
            <div class="shop-circle"><img src="/assets/${sel.img}" alt=""></div>
            <p class="tiny center">適用：${sel.events.length === 1 ? '事件 1 限時挑戰' : sel.events.map((e) => `事件 ${e}`).join('・')}<br>購買後放入背包，在事件挑戰中點選使用</p>
            <button class="btn ${enough ? 'btn-primary' : 'btn-locked'} btn-lg btn-block" data-on="buy" ${enough ? '' : 'disabled'}>${enough ? '購買並放入背包' : '金幣不足，無法購買'}</button>
          </aside>
        </div></div>`;
    },
    on: {
      pick: (id) => { app.local.shopSel = id; paint(); },
      back: () => (app.screen.params.from === 'event' ? go('eventPrep') : go('board')),
      buy: async () => {
        const before = S().coins; const it = CT().items[app.local.shopSel || 'magnifier'];
        await tryAct('buy', { item: it.id });
        paint();
        toast(html`${icon('check')}<span>購買成功！${it.name} ×1 已放入背包・金幣 ${before} → ${S().coins}</span><button class="link" data-on="bag">查看背包</button>`);
      },
      bag: () => bagModal(),
    },
  },
});

// ================= 14 背包（彈出視窗） =================
export function bagModal(tab) {
  app.local.bagTab = tab || app.local.bagTab || 'items';
  const st = S(); const t = app.local.bagTab;
  const inEvent = st.event && st.event.phase !== 'intro';
  modal(html`
    <div class="bag-head">${icon('bag')}<h2>調查背包</h2><span class="coins">金幣 ${st.coins}</span><button class="bag-x" data-on="closeModal" aria-label="關閉">×</button></div>
    <div class="tabs"><button class="tab ${t === 'items' ? 'on' : ''}" data-on="tab" data-arg="items">道具</button><button class="tab ${t === 'notes' ? 'on' : ''}" data-on="tab" data-arg="notes">事件紙條</button></div>
    <div class="bag-inner">${t === 'items' ? html`
      <div class="bag-items">${Object.values(CT().items).map((it) => html`
        <div class="bag-item ${st.items[it.id] ? '' : 'none'}"><img src="/assets/${it.img}" alt=""><div><b>${it.name}<span>×${st.items[it.id]}</span></b><p>${it.short}${it.id === 'ticket' ? '（每個事件限用一次）' : ''}</p><small>使用時機：${it.when}</small></div>
          ${st.items[it.id] ? '' : html`<span class="chip">未持有</span>`}</div>`)}</div>
      <div class="bag-foot">${icon('alert')}<span>目前在 Bingo 盤面：道具只能在事件挑戰中使用，一般文法格請改用 AI 輔助。</span>
        ${inEvent ? '' : html`<button class="btn btn-primary" data-on="shop">前往道具商店</button>`}</div>`
    : html`
      <p class="tiny">完成事件挑戰後取得的紙條，補充${st.no === 1 ? '兄妹的童年回憶' : '哥哥失散後的經歷'}（不影響主線推理）。</p>
      <div class="bag-notes">${[1, 2, 3].map((no) => {
        const ev = evOf(no); const got = st.notes.includes(no);
        return got ? html`<div class="paper-note"><div class="note-h"><span class="tag-orange">事件 ${no}</span>${icon('check')}</div><small>${ev.title}</small><p>「${ev.note}」</p></div>`
          : html`<div class="paper-note locked"><div class="note-h"><span class="tag-orange">事件 ${no}</span><span class="chip sm">尚未取得</span></div><small>${ev.title}</small><p>${icon('lock')} 完成事件 ${no} 後取得</p></div>`;
      })}</div>
      <p class="tiny" style="margin-top:auto">已取得 ${st.notes.length} / 3 張</p>`}</div>`,
  { cls: 'bag', handlers: { tab: (k) => bagModal(k), shop: () => go('shop', { from: 'board' }) } });
}
void confirmBox;

// 事件格：接受／拒絕、挑戰準備、三種事件玩法、事件結果
import { app, register, html, nl, fmt, icon, go, paint, act, tryAct, popup, modal, closeModal, S, CT, LETTERS, keyMark } from './core.js';
import { noticesFrom } from './screens-board.js';

const EV = () => S().event;
const E = (no) => CT().events[S().no][no || EV().no];
let timerId = 0;

function itemStatus(it, evNo) {
  const st = S();
  if (!it.events.includes(evNo)) return { ok: false, text: '事件 1 限時挑戰才可用' };
  if (!st.items[it.id]) return { ok: false, text: '未持有' };
  return { ok: true, text: '本事件可用' };
}
const WARN = html`<ul class="warn-list"><li>${icon('alert')}不能返回 Bingo 盤面</li><li>${icon('alert')}不能進入道具商店購買</li><li>${icon('alert')}不能使用 AI 輔助</li><li class="ok">${icon('check')}只能使用背包裡已有的道具</li></ul>`;

register({
  // ================= 09 事件格：接受或拒絕 =================
  eventIntro: {
    render() {
      const ev = EV(); const e = E(); const st = S();
      return html`<div class="ev-screen"><div class="panel event-intro">
        <div class="ei-left">
          <div class="ei-tag"><span class="tag-orange">事件 ${e.no}</span><small>BINGO ${st.no}・${ev.cell}</small></div>
          <h2>${e.title}</h2>
          <div class="ei-desc">${nl(e.desc)}</div>
          <div class="ei-chips"><span class="chip dark">特殊玩法：${e.special}</span><span class="chip outline">共 3 題</span></div>
          <div class="ei-rows"><div class="ok"><b>成功</b>+200 學習分數・+20 金幣・取得事件紙條</div><div class="ng"><b>失敗</b>扣 20 金幣・此格標記為失敗格</div></div>
          <p class="tiny">事件格是支線，補充故事背景；不挑戰也能完成主線推理。</p>
        </div>
        <div class="ei-right">
          <h3>要接受這個事件嗎？</h3>
          <small>正式開始後：</small>
          <div class="warn-box">${WARN}</div>
          <button class="btn btn-orange btn-lg btn-block push" data-on="accept">接受挑戰，進入準備 ${icon('arrowR')}</button>
          <button class="btn btn-outline btn-lg btn-block" data-on="refuse">拒絕挑戰，返回盤面</button>
        </div>
      </div></div>`;
    },
    on: {
      accept: async () => { await tryAct('event_accept'); go('eventPrep'); },
      refuse: async () => { await tryAct('event_refuse'); go('board'); },
    },
  },

  // ================= 09a 事件挑戰準備 =================
  eventPrep: {
    render() {
      const e = E(); const st = S();
      return html`<div class="ev-screen"><div class="panel event-prep">
        <div class="ep-left">
          <div class="eyebrow">STEP 2 / 3・挑戰準備</div>
          <h4>確認背包道具</h4>
          ${Object.values(CT().items).map((it) => {
            const s = itemStatus(it, e.no);
            return html`<div class="prep-item ${s.ok ? 'ok' : ''}"><img src="/assets/${it.img}" alt=""><b>${it.name}</b><span class="cnt">×${st.items[it.id]}</span><span class="chip">${s.text}</span></div>`;
          })}
          <button class="btn btn-outline btn-lg btn-block" data-on="shop">前往道具商店</button>
        </div>
        <div class="ep-right">
          <span class="tag-orange">事件 ${e.no}・${e.title}</span>
          <h3>準備好了嗎？</h3>
          <p>確認背包道具，準備好再按「正式開始挑戰」。</p>
          <button class="btn btn-orange btn-lg btn-block" data-on="start">正式開始挑戰</button>
          <button class="btn btn-outline btn-lg btn-block" data-on="back">返回 Bingo 盤面</button>
        </div>
      </div></div>`;
    },
    on: {
      shop: () => go('shop', { from: 'event' }),
      back: async () => { await tryAct('event_close'); go('board'); },
      start: async () => { app.local.evSel = null; await tryAct('event_start'); go('eventPlay'); },
    },
  },

  // ================= 36 / 10 / 37 事件作答 =================
  eventPlay: {
    render() {
      const ev = EV();
      if (!ev || ev.phase !== 'play') { setTimeout(() => go('board')); return html``; }
      const e = E(); const Q = ev.question; const st = S();
      const sel = app.local.evSel ?? (Q.multi ? [] : null);
      const usedNow = Object.entries(ev.used).filter(([, q]) => q === ev.q + 1).map(([k]) => k);
      const USED = { musicbox: '音樂盒已使用：本題作答時間 +20 秒', magnifier: '舊照片放大鏡已使用：排除 2 個錯誤選項', ticket: '時光車票已使用：已換成新的一題（每個事件限用一次）' };
      const def = e.mode === 'timed' ? CT().items.musicbox : e.mode === 'multi' ? CT().items.ticket : CT().items.magnifier;
      const tip = usedNow.length ? usedNow.map((k) => USED[k]).join('\n') : `${def.name}：${def.effect}`;
      return html`<div class="event-play mode-${e.mode}">
        <header class="ep-head"><span class="tag-orange">事件 ${e.no}・${e.modeName}</span><h2>${e.title}</h2>
          <span class="chip lockchip">${icon('lock')} 挑戰中・無法離開・AI 已停用</span><b class="ep-n">第 ${Q.q + 1} / 3 題</b></header>
        ${Q.limit != null ? html`<div class="timer-bar"><span class="tb-ic">${icon('timer')}</span><b id="tLeft">${mmss(Q.remaining)}</b>
          <div class="tb-track"><div class="tb-fill" id="tFill" style="width:${(Q.remaining / Q.limit) * 100}%"></div></div><small>剩餘時間（${ev.used.musicbox === ev.q + 1 ? '已延長 +20 秒' : '本題 60 秒'}）</small></div>` : ''}
        <section class="ep-card panel">
          <div class="q-meta"><span>${e.mode === 'timed' ? '限時挑戰・4 選 1' : e.mode === 'six' ? '增加選項・6 選 1' : html`多選題・答案不只一個　<b class="accent">要全部選對才算答對</b>`}</span><span>${e.instruction}</span></div>
          ${Q.text ? html`<p class="q-text serif">${Q.text}</p>` : ''}
          <div class="opts ${Q.multi ? 'multi' : ''} n${Q.options.length}">${Q.options.map((o, i) => {
            const out = Q.eliminated.includes(i);
            const on = Q.multi ? sel.includes(i) : sel === i;
            return html`<button class="opt ${on ? 'sel' : ''} ${out ? 'out' : ''}" ${out ? 'disabled' : ''} data-on="sel" data-arg="${i}" aria-pressed="${on}">
              <span class="opt-l">${Q.multi ? (on ? icon('check') : '') : LETTERS[i]}</span><span>${o}</span>${out ? html`<small>已排除</small>` : ''}${keyMark(Array.isArray(Q.key) ? Q.key.includes(i) : Q.key === i)}</button>`;
          })}</div>
          ${Q.eliminated.length ? html`<div class="elim-note">舊照片放大鏡已排除 2 個錯誤選項</div>` : ''}
          <div class="q-foot"><span class="grow"></span><button class="btn btn-primary btn-lg w200" data-on="submit">送出答案</button></div>
        </section>
        <aside class="ep-side">
          <div class="ep-rule"><small>事件規則</small><p>${e.rule}</p></div>
          <small class="ep-label">背包道具（只能用事前準備的）</small>
          <div class="ep-items">${Object.values(CT().items).map((it) => {
            const usable = it.events.includes(e.no) && st.items[it.id] > 0 && !ev.used[it.id];
            return html`<button class="ep-item ${usable ? '' : 'off'}" ${usable ? '' : 'disabled'} data-on="item" data-arg="${it.id}">
              <span class="cnt">${ev.used[it.id] ? '已使用' : `×${st.items[it.id]}`}</span><img src="/assets/${it.img}" alt=""><b>${it.name}</b>${it.id === 'musicbox' && e.mode !== 'timed' ? html`<small>非限時</small>` : ''}</button>`;
          })}</div>
          <div class="ep-tip">${nl(tip)}</div>
        </aside>
      </div>`;
    },
    mount() {
      clearInterval(timerId);
      const ev = EV(); if (!ev || !ev.question || ev.question.limit == null) return;
      const end = Date.now() + ev.question.remaining * 1000; const limit = ev.question.limit;
      timerId = setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        const t = document.getElementById('tLeft'); const f = document.getElementById('tFill');
        if (t) { t.textContent = mmss(left); t.classList.toggle('urgent', left <= 10); }
        if (f) f.style.width = (left / limit) * 100 + '%';
        if (left <= 0) { clearInterval(timerId); submitEvent(true); }
      }, 250);
    },
    leave() { clearInterval(timerId); },
    on: {
      sel: (i) => {
        i = Number(i); const Q = EV().question;
        if (Q.multi) { const s = new Set(app.local.evSel || []); s.has(i) ? s.delete(i) : s.add(i); app.local.evSel = [...s].sort(); }
        else app.local.evSel = i;
        paintKeepTimer();
      },
      submit: () => submitEvent(false),
      item: (id) => useItem(id),
    },
  },

  // ================= 11 / 12 事件結果 =================
  eventResult: {
    render(p) {
      const r = p.r; const e = E(r.event); const st = S();
      const bingo = `Bingo ${st.no} 事件格`;
      if (r.success) {
        return html`<div class="result-screen">
          <div class="divider-title">${bingo}</div>
          <h2 class="result-title">事件挑戰成功</h2>
          <div class="result-card panel">
            <h3>${e.title}<span class="tag-orange">${e.modeName}</span></h3>
            <div class="paper-note"><small>${e.successTitle}</small><p>「${e.note}」</p></div>
            <div class="gain-chips"><span>${icon('check')}${e.okWord || '整理完成'}</span><span>學習分數 +200</span><span>金幣 +${r.coinGain}</span></div>
            <p class="tiny center">紙條已放進背包的「事件紙條」，可隨時回顧</p>
          </div>
          <button class="btn btn-primary btn-lg" data-on="board">${icon('arrowL')} 返回 Bingo 盤</button>
        </div>`;
      }
      return html`<div class="result-screen">
        <div class="divider-title">${bingo}</div>
        <h2 class="result-title ng">挑戰失敗</h2>
        <div class="result-card panel">
          <h3>${e.title}<span class="chip ng">${r.timeout ? '時間到' : e.ngWord || '整理失敗'}</span></h3>
          <p class="pop-text center" style="margin:8px 0">${nl(e.failText)}</p>
          <p class="tiny center">看來這次還不夠仔細……</p>
          <div class="gain-chips"><span class="neg">金幣 ${r.coinGain < 0 ? '−' + Math.abs(r.coinGain) : '±0'}</span></div>
        </div>
        <button class="btn btn-primary btn-lg" data-on="board">${icon('arrowL')} 返回 Bingo 盤</button>
      </div>`;
    },
    on: { board: () => go('board', { notices: app.screen.params.r.success ? noticesFrom(app.screen.params.r) : [] }) },
  },
});

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function paintKeepTimer() {
  const ev = EV();
  if (ev && ev.question && ev.question.limit != null) {
    const t = document.getElementById('tLeft');
    if (t) { const [m, s] = t.textContent.split(':').map(Number); ev.question.remaining = m * 60 + s; }
  }
  paint();
}

let submitting = false;
async function submitEvent(timeout) {
  if (submitting) return;
  const ev = EV(); const Q = ev.question; const sel = app.local.evSel;
  if (!timeout && (Q.multi ? !(sel && sel.length) : sel == null)) {
    return popup({ title: '請先選擇答案', text: Q.multi ? '選出所有正確的句子，再按送出。' : '先點選一個選項，再按送出。' });
  }
  submitting = true; clearInterval(timerId);
  try {
    const r = await act('event_answer', { q: Q.q, answer: timeout ? null : sel });
    app.local.evSel = null;
    if (r.finished) { closeModal(true); go('eventResult', { r }); }
    else { go('eventPlay'); flash('答對了！', `進入第 ${r.q + 2} 題`); }
  } catch (e) {
    popup({ title: '無法送出', text: e.message });
    if (EV()) go('eventPlay'); else go('board');
  } finally { submitting = false; }
}

function flash(title, sub) {
  const el = document.createElement('div');
  el.className = 'flash';
  el.innerHTML = `<b>${title}</b><small>${sub}</small>`;
  document.getElementById('stage').appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

const USE_TEXT = {
  musicbox: '本題作答時間延長 20 秒。',
  magnifier: '排除這一題的 2 個錯誤選項。',
  ticket: '把這一題換成新的一題事件題。',
};
function useItem(id) {
  const it = CT().items[id];
  modal(html`<h3 class="pop-title">要使用${it.name}嗎？</h3>
    <p class="pop-text">${USE_TEXT[id]}使用後背包數量 −1，每個事件限用一次，用了就不能收回。<br>同一題可以再搭配其他道具一起使用。</p>
    <div class="pop-actions"><button class="btn btn-primary btn-block" data-on="ok">確定使用</button><button class="btn btn-outline btn-block" data-on="closeModal">取消</button></div>`,
  { cls: 'pop', handlers: {
    ok: async () => {
      closeModal(true);
      try {
        const keep = document.getElementById('tLeft');
        await act('event_use', { item: id });
        if (id === 'ticket') app.local.evSel = null;
        if (id === 'magnifier' && app.local.evSel != null) {
          const elim = EV().question.eliminated;
          app.local.evSel = Array.isArray(app.local.evSel) ? app.local.evSel.filter((i) => !elim.includes(i)) : (elim.includes(app.local.evSel) ? null : app.local.evSel);
        }
        void keep;
        go('eventPlay');
      } catch (err) { popup({ title: '無法使用這個道具', text: err.message }); }
    },
  } });
}
void fmt;

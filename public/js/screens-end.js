// 推理、推理後選擇、分流、補救學習、真相影片、本關結算
import { app, register, html, nl, fmt, icon, go, paint, api, tryAct, popup, modal, closeModal, S, CT, LETTERS, keyMark, isTester } from './core.js';
import { playerHTML, mountPlayer } from './video.js';
import { clueView } from './screens-board.js';
import { videoReview } from './screens-start.js';

const ZH = ['一', '二', '三', '四', '五'];
let stop = () => {};

register({
  // ================= 17 / 17W 推理 =================
  reasoning: {
    render() {
      const st = S(); const D = CT().stages[st.no];
      const sel = app.local.reasonSel;
      return html`<div class="reason-screen">
        <header class="rs-head"><h2>${D.reasonTitle}</h2></header>
        <aside class="rs-evidence panel"><h4>已取得的證據</h4>
          <ul>${st.clues.map((c, i) => html`<li><div><b>線索${ZH[i]}</b><span>${c.brief}</span></div><button class="btn btn-primary btn-xs" data-on="clue" data-arg="${i}">查看 ›</button></li>`)}</ul></aside>
        <section class="rs-main panel">
          <h3>${D.reasonQ}</h3>
          <p class="warn-line">本關只能推理一次，送出後無法更改。答案將在結果影片中揭曉。</p>
          <div class="ropts">${D.options.map((o, i) => html`<button class="ropt ${sel === i ? 'sel' : ''}" data-on="sel" data-arg="${i}" aria-pressed="${sel === i}"><span class="opt-l">${LETTERS[i]}</span><span>${o}</span>${keyMark(st.devAnswer === i)}</button>`)}</div>
          <div class="q-foot"><span class="grow"></span><button class="btn btn-primary btn-lg" data-on="submit">${icon('send')} 送出推理</button></div>
        </section></div>`;
    },
    on: {
      clue: (i) => clueView(Number(i)),
      sel: (i) => { app.local.reasonSel = Number(i); paint(); },
      submit: () => {
        const i = app.local.reasonSel; const D = CT().stages[S().no];
        if (i == null) return popup({ title: '請先選擇答案', text: '先點選一個推理選項，再按送出。' });
        modal(html`<h3 class="pop-title">確定送出推理嗎？</h3>
          <div class="pop-choice"><small>你選擇的推理</small><div class="ropt sel mt8"><span class="opt-l">${LETTERS[i]}</span><span>${D.options[i]}</span></div></div>
          <ul class="checks"><li>每一關只能正式推理一次，送出後不能修改。</li><li>答案不會馬上公布，會在結果影片中揭曉。</li><li>送出後可以選擇直接結算，或繼續挑戰剩餘格子。</li></ul>
          <div class="pop-actions row"><button class="btn btn-outline btn-block" data-on="closeModal">再想想</button><button class="btn btn-primary btn-block" data-on="ok">確定送出</button></div>`,
        { cls: 'pop wide-pop', handlers: { ok: async () => { closeModal(true); await tryAct('reason_submit', { choice: i }); app.local.reasonSel = null; go('afterReason'); } } });
      },
    },
  },

  // ================= 18 / 18W 推理後的選擇 =================
  afterReason: {
    render() {
      const st = S(); const left = 25 - st.challenged;
      return html`<div class="after-reason">
        <div class="eyebrow">${icon('check')} 推理已記錄・第${st.no === 1 ? '一關過關' : '二關'}</div>
        <h2>接下來要怎麼做？</h2>
        <p>答案會在結果影片中揭曉。繼續挑戰可以累積更多學習分數。</p>
        <div class="ar-grid">
          <button class="ar-card" data-on="truth">${icon('video')}<h3>直接進入結果</h3>
            <p>${st.no === 1 ? '播放失蹤真相影片，公布正確答案，接著進入第一關結算。' : '播放第二關真相影片，公布正確答案，接著進入最終結算。'}</p>
            <span class="go">揭曉真相 ${icon('arrowR')}</span></button>
          <button class="ar-card dark ${left ? '' : 'off'}" data-on="board" ${left ? '' : 'disabled'}>${icon('grid')}<h3>繼續挑戰剩餘格子</h3>
            <p>${left ? '還有未完成的格子。返回盤面累積學習分數，不能再推理；盤面上會一直有「進入結算」按鈕。' : '所有格子都已挑戰完了。'}</p>
            <span class="go">返回 Bingo 盤 ${icon('arrowR')}</span></button>
        </div></div>`;
    },
    on: { truth: () => go('truth'), board: () => go('board') },
  },

  // ================= 20a 未達推理門檻分流 =================
  outcome: {
    render() {
      const st = S(); const o = st.outcome;
      return html`<div class="paper-screen"><div class="panel outcome">
        <div class="eyebrow">BINGO ${st.no}・25 / 25 格已挑戰</div>
        <h2 class="panel-title">${o === 'remedial' ? '再複習一下，就能揭曉真相' : '調查結束，直接揭曉真相'}</h2>
        <div class="oc-stats"><div><small>你的學習分數</small><b>${fmt(st.learning)}</b></div><div><small>推理門檻</small><b>1,500</b></div><div><small>最低學習門檻</small><b>800</b></div></div>
        <ul class="oc-rows">
          <li><b>1,500 分以上</b><span>完成推理後進入結果</span></li>
          <li class="${o === 'direct' ? 'me' : ''}"><b>800–1,499 分</b><span>跳過推理，直接播放真相並結算</span>${o === 'direct' ? html`<em>你的情況</em>` : ''}</li>
          <li class="${o === 'remedial' ? 'me' : ''}"><b>800 分以下</b><span>先完成 3 題補救學習，再揭曉</span>${o === 'remedial' ? html`<em>你的情況</em>` : ''}</li>
        </ul>
        <p class="tiny mt8">${o === 'remedial' ? '本關不進行推理；完成補救學習後揭曉真相。' : '本關不進行推理，也不需要補救學習。'}</p>
        <div class="panel-foot"><span></span>${o === 'remedial'
          ? html`<button class="btn btn-orange btn-lg" data-on="remedial">前往補救學習 ${icon('arrowR')}</button>`
          : html`<button class="btn btn-orange btn-lg" data-on="truth">${st.no === 1 ? '播放真相影片並結算' : '揭曉真正的哥哥並結算'} ${icon('arrowR')}</button>`}</div>
      </div></div>`;
    },
    on: { truth: () => go('truth'), remedial: () => go('remedialStart') },
  },

  // ================= 32–35 補救學習 =================
  remedialStart: {
    render() {
      const st = S();
      return html`<div class="paper-screen"><div class="panel remedial-start">
        <div class="eyebrow">BINGO ${st.no}・調查暫停</div>
        <h2 class="panel-title">補強學習｜調查員，再複習一下吧</h2>
        <div class="oc-stats"><div><small>已挑戰格子</small><b>${st.challenged} / 25</b></div><div><small>學習分數（最低門檻 800）</small><b class="ng">${fmt(st.learning)}</b></div></div>
        <p>盤面已全部挑戰完，但學習分數還沒到 800。完成 3 題補救題，每題都會告訴你正確答案和原因，完成後就能看到本關真相。</p>
        <h4 class="mt8" style="font-weight:400">本次複習的文法</h4><div class="ei-chips">${CT().remedial.map((r) => html`<span class="chip">${r.topic}</span>`)}</div>
        <p class="tiny">補救題不計分、不需全部答對，答完 3 題就完成；之後不進行推理，直接揭曉。</p>
        <div class="panel-foot"><span></span><button class="btn btn-orange btn-lg" data-on="go">${st.remedial && st.remedial.answered ? `繼續補救學習（第 ${st.remedial.answered + 1} 題）` : '開始補救學習（3 題）'}</button></div>
      </div></div>`;
    },
    on: { go: () => { const st = S(); if (st.remedial.done) return go('remedialDone'); app.local.rem = { i: st.remedial.answered, sel: null, res: null }; go('remedial'); } },
  },
  remedial: {
    render() {
      const L = app.local.rem; const Q = CT().remedial[L.i]; const r = L.res;
      return html`<div class="paper-screen"><div class="panel remedial">
        <header class="rm-head"><b>補救學習</b>${dotsN(L.i, 3)}<span>${L.i + 1} / 3</span></header>
        <div class="eyebrow">REVIEW ${L.i + 1}・${Q.topic}</div>
        <p class="q-text serif">${Q.q}</p>
        <div class="opts">${Q.o.map((o, i) => {
          const cls = r ? (i === r.correctIndex ? 'right' : i === r.answer ? 'wrong' : 'dim') : L.sel === i ? 'sel' : '';
          return html`<button class="opt ${cls}" data-on="sel" data-arg="${i}" ${r ? 'disabled' : ''}><span class="opt-l">${LETTERS[i]}</span><span>${o}</span>
            ${r && i === r.answer && i !== r.correctIndex ? html`<small>你的答案</small>` : ''}${r && i === r.correctIndex ? html`<small>${i === r.answer ? '答對了' : '正確答案'}</small>` : ''}${r ? '' : keyMark(S().devRemedial && S().devRemedial[L.i] === i)}</button>`;
        })}</div>
        ${r ? html`<div class="explain">
          ${r.correct ? '' : html`<div><b>錯誤原因</b><p>${r.why}</p></div>`}
          <div><b>文法重點</b><p>${r.point}</p></div><div><b>相關例句</b><p class="en">${r.ex}</p></div></div>` : ''}
        <div class="q-foot"><small class="tiny">補救題不計分，系統只記錄是否完成</small><span class="grow"></span>
          ${r ? html`<button class="btn btn-primary btn-lg w200" data-on="next">${L.i < 2 ? '下一題' : '完成補救學習'}</button>` : html`<button class="btn btn-primary btn-lg w200" data-on="submit">確認答案</button>`}</div>
      </div></div>`;
    },
    on: {
      sel: (i) => { app.local.rem.sel = Number(i); paint(); },
      submit: async () => {
        const L = app.local.rem;
        if (L.sel == null) return popup({ title: '請先選擇答案', text: '先點選一個選項，再按確認答案。' });
        L.res = await tryAct('remedial_answer', { i: L.i, answer: L.sel }); paint();
      },
      next: () => { const L = app.local.rem; if (L.i >= 2) return go('remedialDone'); app.local.rem = { i: L.i + 1, sel: null, res: null }; paint(); },
    },
  },
  remedialDone: {
    render: () => html`<div class="result-screen">
      <div class="divider-title">補救學習</div><h2 class="result-title">複習完成</h2>
      <div class="result-card panel">
        <ul class="qstatus">${CT().remedial.map((r, i) => html`<li class="ok"><b>第 ${i + 1} 題</b>${r.topic}</li>`)}</ul>
        <div class="result-foot"><span>補救學習已完成（只看是否作答完，不看對錯）。本關不進行推理猜測，接下來直接揭曉真相。</span></div>
      </div>
      <button class="btn btn-orange btn-lg" data-on="truth">揭曉真相 ${icon('arrowR')}</button></div>`,
    on: { truth: () => go('truth') },
  },

  // ================= 19 / 20g 真相影片 =================
  truth: {
    render() {
      const st = S(); const D = CT().stages[st.no];
      return html`<div class="video-screen">
        ${playerHTML({ name: D.video, poster: D.poster })}
        ${st.truthWatched || isTester() ? html`<button class="btn btn-ghost btn-sm video-skip" data-on="skip">略過 ›</button>` : ''}
      </div>`;
    },
    mount() {
      const st = S(); const D = CT().stages[st.no];
      stop = mountPlayer({
        duration: D.duration, beats: D.truthBeats, seekable: true,
        onEnd: async () => { if (!S().truthWatched) await tryAct('truth_done'); go('truthReview'); },
      });
    },
    leave: () => stop(),
    on: { skip: async () => { if (!S().truthWatched && S().outcome) await tryAct('truth_done'); go('truthReview'); } },
  },
  // ================= 19b / 20g-2 真相：影片回顧 =================
  truthReview: {
    render() {
      const D = CT().stages[S().no];
      return videoReview({ poster: D.poster, text: D.truthSummary, btn: D.reviewBtn });
    },
    on: {
      replay: () => go('truth'),
      next: async () => {
        await tryAct('settle');
        if (S().no === 2) { await tryAct('finish'); return go('final'); } // 第二關：直接進入最終結算
        await tryAct('next_stage');
        go('stage2Start');
      },
    },
  },

  // ================= 20 本關結算 =================
  settle: {
    render(p) {
      const no = p.stage || S().no;
      const st = no === 1 ? app.state.run.stage1 : app.state.run.stage2;
      const D = CT().stages[no];
      const rv = app.local.reveal && app.local.reveal.no === no ? app.local.reveal : null;
      if (!rv) {
        api(`/api/reveal?stage=${no}`).then((r) => { app.local.reveal = { no, ...r }; paint(); }).catch(() => { app.local.reveal = { no, answer: null, wrongWhy: [] }; paint(); });
        return html`<div class="loading">結算中…</div>`;
      }
      const r = st.reason;
      const stamp = st.outcome === 'reason' ? (r.correct ? ['', '推理正確'] : ['ng', '推理錯誤']) : st.outcome === 'remedial' ? ['', '補救完成'] : ['', '未進行推理'];
      return html`<div class="settle-screen">
        <h2>第${no === 1 ? '一' : '二'}關結算｜${D.short}</h2>
        <section class="st-main panel">
          <span class="stamp ${stamp[0]}">${stamp[1]}</span>
          <div class="st-truth"><small>真相揭曉</small><p>${nl(D.truthHeadline)}</p></div>
          ${r ? html`
            <div class="st-reason"><small>你的推理</small><div class="ropt ${r.correct ? 'right' : 'wrong'}"><span class="opt-l">${LETTERS[r.choice]}</span><span>${D.options[r.choice]}</span></div>
              ${!r.correct && rv.answer != null ? html`<small>正確答案</small><div class="ropt right"><span class="opt-l">${LETTERS[rv.answer]}</span><span>${D.options[rv.answer]}</span></div>
                <p class="why">${rv.wrongWhy[r.choice]}</p>` : ''}</div>
            <p class="st-story">${D.truthStory}</p>`
          : st.outcome === 'remedial' ? html`<p class="st-skip">學習分數 ${fmt(st.learning)}，低於 800。已完成 <b>3 題補救學習</b>（只看是否作答完，不看對錯）。<br>本關不進行推理，直接揭曉真相。</p>`
          : html`<p class="st-skip">25 格已全部挑戰，學習分數 ${fmt(st.learning)}（介於 800–1,499）。<br>依規則本關 <b>跳過推理</b>，直接播放真相並結算。</p>`}
          ${no === 1 ? html`<p class="teaser">${nl(D.teaserNext)}</p>` : ''}
        </section>
        <aside class="st-side">
          <div class="st-scores">
            <div class="sbox"><small>學習分數</small><b>${fmt(st.learning)}</b><span>${st.outcome === 'remedial' ? `補救題不加分・Bingo 連線 ${st.lines.length} 條` : `完成 ${st.done} 格・Bingo 連線 ${st.lines.length} 條`}</span></div>
            <div class="sbox"><small>遊戲分數</small><b>${st.gameScore == null ? '—' : fmt(st.gameScore)}</b><span>${st.outcome === 'reason' ? `選擇 ${st.clueCount} 個線索：基礎 ${fmt(st.base)} ＋ 推理${r.correct ? '正確 200' : '錯誤 0'}` : '未進行推理，不計推理加分'}</span></div>
            <div class="sbox row"><small>協助分數</small><b>剩 ${fmt(st.assist)}（AI ${st.aiUses} 次・提示 ${st.hintUses} 次）</b></div>
          </div>
          <p>${no === 1 ? '本關紀錄已保存。進入第二關後，學習分數、遊戲分數、金幣與道具將重新計算。' : '第二關紀錄已保存。'}</p>
          ${p.review ? html`<button class="btn btn-primary btn-lg btn-block" data-on="home">返回首頁</button>`
            : no === 1 ? html`<button class="btn btn-orange btn-lg btn-block" data-on="next">進入第二關｜WHO ${icon('arrowR')}</button>`
            : html`<button class="btn btn-orange btn-lg btn-block" data-on="final">查看最終結算 ${icon('arrowR')}</button>`}
        </aside>
      </div>`;
    },
    on: {
      home: () => go('home'),
      next: async () => { await tryAct('next_stage'); go('stage2Start'); },
      final: async () => { await tryAct('finish'); go('final'); },
    },
  },
});

function dotsN(i, n) {
  return html`<div class="qdots">${[...Array(n)].map((_, k) => html`${k ? html`<i class="qdash"></i>` : ''}<span class="qdot ${k < i ? 'ok' : k === i ? 'cur' : ''}">${k < i ? icon('check') : k + 1}</span>`)}</div>`;
}

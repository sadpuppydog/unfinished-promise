// 登入、首頁、開場影片、規則、選擇線索、第二關開始、最終結算、學習紀錄
import { app, register, html, nl, fmt, icon, brand, go, api, act, tryAct, popup, confirmBox, modal, closeModal, S, CT, stars, starCount, photo, isTester , track, flushLog } from './core.js';
import { playerHTML, mountPlayer } from './video.js';

let stopPlayer = () => {};
const NO = ['', '一', '二'];

register({
  // ================= 01 登入 =================
  login: {
    render: () => html`
      <div class="login-wrap">
        <div class="login-left">
          ${brand()}
          <p class="login-slogan">用英文，找回失散的家人。<br>完成 Grammar Bingo，蒐集線索，<br>找出二十年前的真相。</p>
          <img class="login-photo" src="/assets/intro.jpg" alt="">
        </div>
        <form class="login-card" id="loginForm" novalidate>
          <h2>登入</h2>
          <div class="form-alert" id="loginAlert" hidden></div>
          <label class="field"><span>學號</span>
            <input id="sid" name="sid" autocomplete="username" placeholder="輸入學號">
            <small class="field-err">請輸入學號</small></label>
          <label class="field"><span>密碼</span>
            <input id="pw" name="password" type="password" autocomplete="current-password" placeholder="輸入密碼">
            <small class="field-err">請輸入密碼</small></label>
          <button class="btn btn-primary btn-block btn-lg" id="loginBtn" type="submit">登入</button>
          ${CT().guestEnabled === false ? '' : html`
            <div class="login-divider"><span>或直接體驗</span></div>
            <div class="quick-login">
              <button class="btn btn-primary btn-block explore" type="button" data-quick-mode="explore"><b>全覽模式</b><small>自由跳轉並查看所有畫面</small></button>
              <button class="btn btn-outline btn-block" type="button" data-quick-mode="guest"><b>訪客模式</b><small>免帳密，從頭遊玩</small></button>
              <button class="btn btn-orange btn-block" type="button" data-quick-mode="perfect"><b>滿分模式</b><small>直接查看滿分結算</small></button>
            </div>`}
          <p class="login-help">帳號由老師（管理者）設定。忘記密碼請洽老師重設。</p>
        </form>
      </div>`,
    mount(root) {
      const form = root.querySelector('#loginForm');
      const alert = root.querySelector('#loginAlert');
      form.addEventListener('input', (e) => e.target.closest('.field')?.classList.remove('err'));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const sid = form.sid.value.trim(); const pw = form.password.value;
        form.querySelectorAll('.field').forEach((f) => f.classList.remove('err'));
        alert.hidden = true;
        if (!sid || !pw) {
          if (!sid) form.sid.closest('.field').classList.add('err');
          if (!pw) form.password.closest('.field').classList.add('err');
          alert.textContent = '還有欄位沒有填寫，請完成後再送出。'; alert.hidden = false;
          return;
        }
        const btn = root.querySelector('#loginBtn'); btn.disabled = true; btn.textContent = '登入中…';
        try {
          await api('/api/login', { sid, password: pw });
          go(resumeScreen());
          import('./devtools.js').then((m) => m.renderDev());
        } catch (err) {
          btn.disabled = false; btn.textContent = '登入';
          if (err.code === 'invalid') {
            popup({ title: '學號或密碼錯誤', text: '請確認學號與密碼後重新輸入。', btn: '再試一次', icon: 'x',
              onClose: () => { const p = document.getElementById('pw'); if (p) { p.value = ''; p.focus(); } } });
          } else { alert.textContent = err.message; alert.hidden = false; }
        }
      });
      root.querySelectorAll('[data-quick-mode]').forEach((btn) => btn.addEventListener('click', async () => {
        const mode = btn.dataset.quickMode;
        const buttons = root.querySelectorAll('button');
        buttons.forEach((button) => { button.disabled = true; });
        alert.hidden = true;
        const old = btn.innerHTML;
        btn.textContent = mode === 'perfect' ? '建立滿分紀錄中…' : mode === 'explore' ? '開啟全覽工具中…' : '進入訪客模式中…';
        try {
          await api('/api/guest-login', { mode });
          go(mode === 'perfect' ? 'final' : resumeScreen());
          import('./devtools.js').then((m) => m.renderDev());
        } catch (err) {
          buttons.forEach((button) => { button.disabled = false; });
          btn.innerHTML = old;
          alert.textContent = err.message; alert.hidden = false;
        }
      }));
      setTimeout(() => form.sid.focus(), 50);
    },
  },

  // ================= 02 首頁 =================
  home: {
    render() {
      const { run, user } = app.state;
      const s1 = run.stage1; const s2 = run.stage2;
      const explore = user.exploreMode;
      const first = !explore && !(run.introWatched && run.rulesRead);
      const next = first ? 0 : !s1.settled ? 1 : !(s2 && s2.settled) ? 2 : 0;
      return html`
        <div class="home">
          <header class="home-top">${brand()}
            <div class="who">${icon('user', 'who-ic')}<span>調查員 ${user.name}</span><button class="btn btn-outline btn-sm" data-on="logout">登出</button></div>
          </header>
          <section class="home-left">
            <h1 class="home-title">二十年前的失蹤<br>真相藏在 Bingo 盤中</h1>
            ${explore ? html`
              <div class="next-tag">全覽模式・兩關皆已解鎖</div>
              <p class="home-sub">直接從右側選擇想查看的關卡；進關後所有線索、道具與推理功能都可使用。</p>
              <button class="btn btn-outline btn-lg btn-block mt8" data-on="rewatch">${icon('play')} 查看開場影片與規則</button>`
            : first ? html`
              <div class="next-tag">初次調查・從這裡開始 ↓</div>
              <button class="btn btn-orange btn-xl btn-block" data-on="startIntro">${icon('play')} 開始調查（播放開場影片）</button>`
            : run.finished ? html`
              <div class="next-tag">兩關都完成了</div>
              <button class="btn btn-orange btn-xl btn-block" data-on="replay">${icon('play')} 重新遊玩（從頭開始）</button>
              <button class="btn btn-outline btn-block mt8" data-on="records">查看學習紀錄 ›</button>
              <p class="tiny">重新遊玩會開始新的一輪；之前每一輪的成績都保留在學習紀錄。</p>`
            : html`
              <div class="next-tag">下一步：${next === 2 ? (s2 ? '繼續第二關' : '開始第二關') : '繼續第一關'} →</div>
              <button class="btn btn-outline btn-lg btn-block" data-on="rewatch">${icon('play')} 重看開場影片與規則</button>`}
          </section>
          <section class="home-cards">
            ${stageCard(1, s1, explore ? false : first, explore ? false : next === 1)}
            ${stageCard(2, s2, explore ? false : !s1.settled, explore ? false : next === 2)}
          </section>
        </div>`;
    },
    on: {
      logout: async () => { await flushLog(); await api('/api/logout', {}); app.state = null; go('login'); import('./devtools.js').then((m) => m.renderDev()); },
      startIntro: () => go('intro', { first: !app.state.run.introWatched }),
      rewatch: () => go('intro', { review: true }),
      replay: () => confirmBox({
        title: '開始新的一輪？', text: '會從開場影片重新開始。之前的成績都會保留在學習紀錄裡。', ok: '重新遊玩',
        onOk: async () => { await tryAct('replay'); go('intro', { first: true }); },
      }),
      records: () => go('records', { from: 'home' }),
      enter: async (no) => {
        no = Number(no);
        if (app.state.user.exploreMode) await tryAct('explore_stage', { no });
        enterStage(no);
      },
      review: (no) => go('settle', { stage: Number(no), review: true }),
    },
  },

  // ================= 02a 開場影片 =================
  intro: {
    render: (p) => html`
      <div class="video-screen">
        ${playerHTML({ name: 'intro', poster: CT().intro.poster })}
        ${p.first && !isTester() ? '' : html`<button class="btn btn-ghost btn-sm video-skip" data-on="skip">略過 ›</button>`}
      </div>`,
    mount(root, p) {
      stopPlayer = mountPlayer({
        duration: CT().intro.duration, beats: CT().intro.beats, seekable: !p.first || isTester(),
        onEnd: () => afterIntro(p),
      });
    },
    leave: () => stopPlayer(),
    on: { skip: () => afterIntro(app.screen.params) },
  },
  // ================= 02a-2 開場影片回顧 =================
  introReview: {
    render: (p) => videoReview({
      poster: CT().intro.poster,
      video: 'intro',
      frame: 3,
      text: CT().story.background,
      btn: p.back === 'board' ? '返回 Bingo 盤面 ›' : '閱讀遊戲規則 ›',
    }),
    mount(root) {
      const video = root.querySelector('.vr-frame');
      if (!video) return;
      const seekToFrame = () => { video.currentTime = Number(video.dataset.frame || 0); };
      if (video.readyState >= 1) seekToFrame();
      else video.addEventListener('loadedmetadata', seekToFrame, { once: true });
    },
    on: {
      replay: () => go('intro', { ...app.screen.params, review: true }),
      next: () => go(app.screen.params.back === 'board' ? 'board' : 'rules', {}),
    },
  },

  // ================= 03 遊戲規則 / 03-2 評分標準 =================
  rules: {
    render: () => html`<div class="paper-screen">${rulesListPanel(html`
      <button class="btn btn-primary btn-lg" data-on="next">下一頁：評分標準 ${icon('arrowR')}</button>`)}</div>`,
    on: { next: () => go('scoring', {}), rule: (i) => ruleDetail(Number(i)) },
  },
  scoring: {
    render: () => html`<div class="paper-screen">${scoringPanel(html`
      <button class="btn btn-outline btn-lg" data-on="prev">← 上一頁</button>
      <button class="btn btn-primary btn-lg" data-on="next">前往選擇線索 ${icon('arrowR')}</button>`)}</div>`,
    on: {
      prev: () => go('rules', {}),
      next: async () => {
        if (!app.state.run.rulesRead) await tryAct('rules_done');
        const st = S();
        if (st && st.phase === 'mission') go('mission', {}); else go('home');
      },
    },
  },

  // ================= 04 / 20e 任務說明＋選擇線索 =================
  mission: {
    render() {
      const st = S(); const D = CT().stages[st.no];
      const n = app.local.clueN || null;
      const th = n ? [...Array(n).keys()].map((i) => Math.round((1500 * (i + 1)) / n)) : [300, 600, 900, 1200, 1500];
      return html`
        <div class="mission">
          <div class="dossier">
            <div class="dossier-tag">MISSION 0${st.no}</div><div class="stamp-secret">機密</div>
            <h2>第${NO[st.no]}關｜${D.code}<br>${D.title}</h2>
            <div class="dossier-goal"><b>${st.no === 1 ? '調查目標' : '目前狀況'}</b><p>${nl(D.question)}</p></div>
            <div class="dossier-task"><b>你的任務</b><p>${D.task}</p></div>
          </div>
          <div class="clue-chooser">
            <h3>選擇本關要取得的線索數量</h3>
            <p>線索＝推理時可以看的證據。學習分數每到一個門檻就解鎖一個線索，滿 1,500 分就能開始推理。</p>
            <div class="nchoose" role="radiogroup">${[1, 2, 3, 4, 5].map((k) => html`
              <button class="nbtn ${n === k ? 'on' : ''}" role="radio" aria-checked="${n === k}" data-on="pick" data-arg="${k}"><b>${k}</b><span>${n === k ? '✓ 已選擇' : '個線索'}</span></button>`)}</div>
            <div class="thresholds ${n ? 'set' : ''}">
              <p>${n ? `你選了 ${n} 個線索：學習分數到達以下分數，就解鎖一個線索` : '選擇線索數量後，這裡會顯示每個線索的解鎖分數'}</p>
              <div class="th-line">${th.map((t) => html`<div class="th-dot">${icon('check')}<span>${fmt(t)} 分</span></div>`)}</div>
            </div>
            <div class="mission-stats">
              <div><small>推理開放門檻</small><b>1,500 分</b></div>
              <div><small>可得遊戲分數（猜錯／猜對）</small><b>${n ? `${fmt(1000 - n * 200)} ／ ${fmt(1200 - n * 200)}` : '— ／ —'}</b></div>
            </div>
            <div class="howto">怎麼選？<br>拿多一點線索 → 證據多，比較好猜，但猜對拿到的遊戲分數少<br>拿少一點線索 → 要自己多想，但猜對拿到的遊戲分數多</div>
            <div class="mission-go"><button class="btn btn-orange btn-lg" data-on="enter" ${n ? '' : 'disabled'}>進入 Bingo ${st.no} ${icon('arrowR')}</button></div>
          </div>
        </div>`;
    },
    on: {
      pick: (k) => { app.local.clueN = Number(k); go('mission', {}); },
      enter: async () => {
        const n = app.local.clueN;
        if (!n) return popup({ title: '請先選擇線索數量', text: '點 1–5 選擇本關要取得幾個線索。' });
        await tryAct('choose_clues', { n });
        app.local.clueN = null;
        go('board');
      },
    },
  },

  // ================= 20d 第二關開始 =================
  stage2Start: {
    render() {
      const s1 = app.state.run.stage1; const r = s1.reason;
      return html`
        <div class="paper-screen"><div class="panel s2start">
          <div class="eyebrow">STAGE 02・WHO</div>
          <h2 class="panel-title">第一關完成，準備進入第二關</h2>
          <div class="s2-grid">
            <div class="s2-box"><h4>第一關成績</h4>
              <dl class="kv"><dt>學習分數</dt><dd>${fmt(s1.learning)}</dd><dt>遊戲分數</dt><dd>${fmt(s1.gameScore)}</dd>
              <dt>金幣</dt><dd>${fmt(s1.coins)}</dd><dt>協助分數</dt><dd>${fmt(s1.assist)}</dd></dl>
              <div class="reason-pill ${r ? (r.correct ? 'ok' : 'ng') : ''}">推理結果　${r ? (r.correct ? '✓ 推理正確' : '✕ 推理錯誤') : '未進行推理'}</div>
              <p class="tiny mt8">兩關的成績最後會一起算總分喔！</p></div>
            <div class="s2-box reset"><h4>第二關重置</h4>
              <dl class="kv"><dt>學習分數</dt><dd>0</dd><dt>遊戲分數</dt><dd>0</dd><dt>協助分數</dt><dd>1,500</dd><dt>金幣</dt><dd>0</dd><dt>背包道具</dt><dd>清空</dd></dl></div>
            <div class="s2-box"><div class="eyebrow">MISSION 02</div><h4 class="mt8">找出真正的哥哥</h4>
              <p class="small">失蹤原因已經確認：子丹是搭錯車才走失的。<br>現在，四位回覆者之中，誰才是當年的哥哥？</p>
              <ul class="respondents">${CT().story.respondents.map((x) => html`<li><b>${x.name}</b><span>${x.job}</span></li>`)}</ul></div>
          </div>
          <div class="panel-foot"><span></span><button class="btn btn-orange btn-lg" data-on="go">選擇本關線索數量 ${icon('arrowR')}</button></div>
        </div></div>`;
    },
    on: { go: async () => { await tryAct('stage2_ack'); go('mission', {}); } },
  },

  // ================= 21 最終結算 =================
  final: {
    render() {
      const h = app.state.history.find((x) => x.id === app.state.run.id);
      const s = h.stages; const n = starCount(h.totalLearning);
      const res = (x) => (x.reason ? `${x.reason.correct ? '正確' : '錯誤'}（${x.clueCount} 線索）` : x.outcome === 'remedial' ? '補救學習後揭曉' : '未推理');
      return html`
        <div class="final-screen">
          <div class="final-top"><div class="eyebrow">PROMISE KEPT</div><h2>約定終於完成</h2>
            <div class="final-stars">星級評價 ${stars(n)} <span>${n} / 5</span></div></div>
          <div class="final-left panel">
            <small>真正的哥哥</small>
            <div class="brother-card">${photo('林子謙', '', 'brother.jpg')}<div><b>林子謙</b><span>車站管理員</span></div></div>
            <p>他就是二十年前搭錯車走失的陳子丹，<br>被收養後改名林子謙。<br>兄妹一起修好了奶奶的音樂盒。</p>
          </div>
          <div class="final-right panel">
            <table class="score-table"><thead><tr><th>關卡</th><th>推理結果</th><th>學習分數</th><th>遊戲分數</th></tr></thead>
              <tbody>
                <tr><td>第一關｜失蹤真相</td><td>${res(s[0])}</td><td>${fmt(s[0].learning)}</td><td>${fmt(s[0].gameScore)}</td></tr>
                <tr><td>第二關｜真正的哥哥</td><td>${res(s[1])}</td><td>${fmt(s[1].learning)}</td><td>${fmt(s[1].gameScore)}</td></tr>
              </tbody>
              <tfoot><tr><td>總計</td><td></td><td>${fmt(h.totalLearning)}</td><td>${fmt(h.totalGame)}</td></tr></tfoot></table>
            <p class="tiny">星級依兩關學習分數合計：<br>5★ 4,000 以上・4★ 3,200–3,999・3★ 2,400–3,199<br>2★ 1,600–2,399・1★ 1,599 以下<br>
              協助分數：第一關剩 ${fmt(s[0].assist)}・第二關剩 ${fmt(s[1].assist)}（不計入星級，提供學習分析使用）</p>
          </div>
          <div class="final-btns"><button class="btn btn-primary btn-lg" data-on="records">查看學習紀錄</button><button class="btn btn-primary btn-lg" data-on="home">返回首頁</button></div>
        </div>`;
    },
    on: { records: () => go('records', { from: 'final' }), home: () => go('home') },
  },

  // ================= 22 學習紀錄 =================
  records: {
    render(p) {
      const hist = app.state.history.filter((h) => h.stages[0]);
      const sel = hist.find((h) => h.id === p.run) || hist.filter((h) => h.finishedAt).slice(-1)[0] || hist.slice(-1)[0];
      const box = (x, title) => (x ? html`
        <div class="rec-box"><h4>${title}</h4>
          <dl class="kv"><dt>學習分數</dt><dd>${fmt(x.learning)}</dd><dt>遊戲分數</dt><dd>${fmt(x.gameScore)}</dd>
          <dt>完成格數・連線</dt><dd>${x.done} 格・${x.lines} 條</dd><dt>協助分數</dt><dd>剩 ${fmt(x.assist)}</dd>
          <dt>AI・提示使用</dt><dd>${x.aiUses} 次・${x.hintUses} 次</dd></dl>
          <div class="reason-pill ${x.reason ? (x.reason.correct ? 'ok' : 'ng') : ''}">推理結果　${x.reason ? (x.reason.correct ? '✓ 推理正確' : '✕ 推理錯誤') : x.settled ? '未進行推理' : '進行中'}</div>
          <p class="tiny">AI 與提示的使用紀錄會存入學習分析</p>
        </div>` : html`<div class="rec-box empty"><h4>${title}</h4><p class="muted">尚未開始</p></div>`);
      return html`
        <div class="paper-screen"><div class="panel records">
          <div class="eyebrow">LEARNING RECORD</div><h2 class="panel-title">學習紀錄</h2>
          ${hist.length > 1 ? html`<div class="tabs light">${hist.map((h) => html`<button class="tab ${h.id === sel.id ? 'on' : ''}" data-on="pick" data-arg="${h.id}">第 ${h.round} 輪${h.finishedAt ? '' : '（進行中）'}</button>`)}</div>` : ''}
          <div class="rec-grid">
            ${box(sel.stages[0], '第一關｜失蹤真相')}
            ${box(sel.stages[1], '第二關｜真正的哥哥')}
            <div class="rec-box total"><h4>兩關總計</h4>
              <dl class="kv"><dt>總學習分數</dt><dd>${fmt(sel.totalLearning)}</dd><dt>總遊戲分數</dt><dd>${fmt(sel.totalGame)}</dd>
              <dt>星級評價</dt><dd>${sel.finishedAt ? stars(sel.stars) : '—'}</dd><dt>AI・提示使用（不計星級）</dt><dd>${sel.aiUses} 次・${sel.hintUses} 次</dd></dl></div>
          </div>
          <div class="panel-foot"><button class="btn btn-outline btn-lg" data-on="back">← ${p.from === 'final' ? '返回結算' : '返回首頁'}</button></div>
        </div></div>`;
    },
    on: {
      pick: (id) => go('records', { ...app.screen.params, run: id }),
      back: () => go(app.screen.params.from === 'final' ? 'final' : 'home'),
    },
  },
});

// ---------- 共用 ----------
async function afterIntro(p) {
  if (!app.state.run.introWatched) await act('intro_done');
  // 從故事回顧重看時也先顯示播放完成頁，讓使用者自行選擇重播或返回。
  go('introReview', p);
}

// 影片回顧（開場、真相共用）
export function videoReview({ poster, video, frame = 0, text, btn }) {
  return html`<div class="vreview">
    <div class="vr-media">${video && app.media[video]
      ? html`<video class="vr-frame" src="/media/${video}.mp4" data-frame="${frame}" muted playsinline preload="auto"></video>`
      : html`<img src="/assets/${poster}" alt="">`}<div class="vr-done">影片播放完畢</div>
      <button class="vr-replay" data-on="replay">${icon('play')}<span>再看一次</span></button></div>
    <div class="vr-foot"><p>${text}</p><button class="btn btn-primary btn-lg" data-on="next">${btn}</button></div>
  </div>`;
}

function stageCard(no, st, locked, isNext) {
  const D = CT().stages[no];
  const settled = st && st.settled;
  let badge; let btn;
  if (locked) {
    badge = html`${icon('lock')} ${no === 1 ? '看完影片與規則後開放' : '完成第一關後解鎖'}`;
    btn = html`<button class="btn btn-locked btn-block" aria-disabled="true" data-on="locked" data-arg="${no}">${icon('lock')} 尚未開放</button>`;
  } else if (settled) {
    badge = '✓ 已完成';
    btn = html`<button class="btn btn-outline btn-block" data-on="review" data-arg="${no}">回顧第${NO[no]}關結果 ›</button>`;
  } else {
    const playing = st && st.phase === 'board';
    badge = playing ? `進行中・已完成 ${st.done} 格` : '已解鎖';
    btn = html`<button class="btn btn-primary btn-block" data-on="enter" data-arg="${no}">${playing ? '繼續' : '開始'}第${NO[no]}關 ›</button>`;
  }
  return html`
    <article class="stage-card ${locked ? 'locked' : ''} ${isNext ? 'next' : ''}">
      <div class="sc-head"><b>第${NO[no]}關</b><span class="sc-badge">${badge}</span></div>
      <div class="sc-code">${D.code}</div>
      <h3>${D.title}</h3>
      <p>${D.teaser}</p>
      <div class="sc-btn">${btn}</div>
    </article>`;
}

export function enterStage(no) {
  const run = app.state.run;
  const st = no === 1 ? run.stage1 : run.stage2;
  if (!st) {
    if (no === 2 && run.stage1.settled) return tryAct('next_stage').then(() => go('stage2Start'));
    return;
  }
  if (st.phase === 'start') return go('stage2Start');
  if (st.phase === 'mission') return go('mission', {});
  if (st.event && st.event.phase === 'play') return go('eventPlay');
  return go('board');
}

export function resumeScreen() {
  const st = S();
  if (st && st.event && st.event.phase === 'play') return 'eventPlay';
  return 'home';
}

export function ruleCard(n, title, body) {
  return html`<div class="rule-card"><h4><span class="num">${n}</span>${title}</h4><div class="rule-body">${body}</div></div>`;
}
// 六條規則（03 清單＋小視窗、03b 遊戲中查看共用）
const RULES = [
  ['Grammar Bingo', () => html`每關一個 5×5 盤面，自由選格挑戰。<br><br>一般文法格：3 題，每題答完立即判斷；答錯即失敗，不能重新挑戰。<br><br>事件格：補充故事背景，可選擇挑戰或略過。`],
  ['學習分數', () => html`用來解鎖線索、開放推理<br>(用提示或 AI 不會扣學習分數)<br><br>一般格三題全對 + 100<br>事件格成功 + 200<br>連成一條 Bingo + 150`],
  ['線索與推理', () => html`進關前選擇要拿幾個線索（1–5 個），1,500 分為推理門檻，依選的數量平均切出解鎖點。<br>線索以「照片＋文字說明」呈現：解鎖時會跳出新線索，之後可在盤面右側「調查進度」按「查看」放大，或到調查資料夾回顧。<br>集滿線索、到達 1,500 分，可推理一次。`],
  ['遊戲分數', () => html`選越少線索，基礎分越高：<br><br>1000 − 線索數 × 200<br><br>推理猜對再 +200。`],
  ['金幣與道具', () => html`金幣用來買道具，道具只能在事件格使用；同一題可搭配不同道具，每種道具每個事件限用一次。<br>每關開始金幣為 0<br>完成一般格 +5<br>事件成功 +20<br>事件失敗 −20（一般格答錯不扣）`],
  ['協助分數', () => html`記錄使用 AI 與提示的情況，不影響學習分數。<br>每關初始 1,500 分，第二關重新計算。<br>提示分三階段：−2／−5／−8，每階段都要確認<br>AI 計時：3 分鐘內 −5，每多 3 分鐘再 −5<br>AI 的扣分在本題作答結束後才扣<br>事件格不可使用 AI 與提示`],
];
// 03-規則 1～6：點清單項目後跳出的小視窗
export function ruleDetail(i) {
  const [title, body] = RULES[i];
  modal(html`${ruleCard(i + 1, title, body())}
    <div class="rule-pop-foot"><button class="btn btn-primary" data-on="closeModal">返回規則頁</button></div>`, { cls: 'rule-pop' });
}
// 03 遊戲規則說明：清單版（點選項目查看詳細規則）
export function rulesListPanel(foot) {
  return html`<div class="rules-panel">
    <div class="rules-head"><h2 class="panel-title">遊戲規則</h2><span class="rules-sub">點選下方項目，查看詳細規則</span></div>
    <div class="rule-list">${RULES.map(([title], i) => html`
      <button class="rule-row" data-on="rule" data-arg="${i}"><span class="num">${i + 1}</span><b>${title}</b><em>點開查看 ›</em></button>`)}
    </div>
    <div class="panel-foot"><span></span>${foot}</div>
  </div>`;
}
export function rulesPanel(foot) {
  return html`<div class="rules-panel">
    <h2 class="panel-title">遊戲規則</h2>
    <div class="rule-grid">${RULES.map(([title, body], i) => ruleCard(i + 1, title, body()))}</div>
    <div class="panel-foot"><span></span>${foot}</div>
  </div>`;
}
export function scoringPanel(foot) {
  return html`<div class="rules-panel">
    <h2 class="panel-title">評分標準</h2>
    <div class="rule-grid two">
      ${ruleCard(1, '星級評價', html`依兩關學習分數合計給星：<br>
        <span class="star-row">★★★★★</span> 4,000 分以上<br><span class="star-row">★★★★</span> 3,200–3,999 分<br>
        <span class="star-row">★★★</span> 2,400–3,199 分<br><span class="star-row">★★</span> 1,600–2,399 分<br>
        <span class="star-row">★</span> 1,599 分以下<br>協助分數不列入星級。`)}
      ${ruleCard(2, '盤面挑戰完的三種結果', html`25 格都挑戰完時，依學習分數決定：<br>・1,500 分以上：可以推理一次<br>・800–1,499 分：跳過推理，直接看真相影片<br>・800 分以下：先完成補救學習，再看真相影片`)}
      ${ruleCard(3, '什麼時候會進入補救學習', html`盤面 25 格都挑戰完，但學習分數還不到 800 分時進入。<br>共 3 題，不計分、不用全對，每題都會說明正確答案和原因。<br>完成後不進行推理，直接揭曉本關真相。`)}
      ${ruleCard(4, '推理與進入下一關', html`每關只能推理一次，送出後不能修改。<br>推理後可以直接看結果，或繼續挑戰剩下的格子（不能再推理）。<br>進入第二關時，學習分數、遊戲分數、金幣與道具重新計算。`)}
    </div>
    <div class="panel-foot">${foot}</div>
  </div>`;
}
// 遊戲中查看規則（03b ↔ 03-2b）
export function rulesModal(page = 1) {
  const handlers = { next: () => rulesModal(2), prev: () => rulesModal(1) };
  if (page === 1) {
    modal(rulesPanel(html`<button class="btn btn-outline btn-lg" data-on="closeModal">返回遊戲</button>
      <button class="btn btn-primary btn-lg" data-on="next">下一頁：評分標準 ${icon('arrowR')}</button>`), { cls: 'bare', handlers });
  } else {
    modal(scoringPanel(html`<span></span><button class="btn btn-primary btn-lg" data-on="prev">返回遊戲規則</button>`), { cls: 'bare', handlers });
  }
}
// 避免未使用警告
void closeModal;

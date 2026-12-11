// =============================================================
//  影片播放器：第一次觀看不能快轉，看完才會繼續
//  - 若 /media/<name>.mp4 存在就播放真正的影片
//  - 否則以「劇照＋字幕」模式播放（素材到位前可完整走流程）
// =============================================================
import { app, html, icon, esc, ICONS } from './core.js';
const ic = (n) => `<span class="ic">${ICONS[n]}</span>`;

// 瀏覽器能不能播 H.264 MP4（不能就改用劇照模式，避免第一次觀看卡住）
const canMp4 = (() => { try { return !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'); } catch { return false; } })();

export function playerHTML({ name, poster, label }) {
  const real = app.media[name] && canMp4;
  return html`
    <div class="player" id="player" data-name="${name}">
      ${real
        ? html`<video id="pv" src="/media/${name}.mp4" poster="/assets/${poster}" playsinline preload="metadata"></video>`
        : html`<div class="pv-sim"><img src="/assets/${poster}" alt="" class="pv-img"><div class="pv-cap" id="pvCap"></div></div>`}
      ${label ? html`<div class="pv-label">${label}</div>` : ''}
      <button class="pv-big" id="pvBig" aria-label="播放">${icon('play')}</button>
      <div class="pv-bar">
        <button class="pv-btn" id="pvPlay" aria-label="播放／暫停">${icon('play')}</button>
        <span class="pv-time" id="pvTime">0:00 / 0:00</span>
        <div class="pv-track" id="pvTrack"><div class="pv-fill" id="pvFill"></div><div class="pv-knob" id="pvKnob"></div></div>
        <button class="pv-btn" id="pvVol" aria-label="音量">${icon('vol')}</button>
        <button class="pv-btn" id="pvFull" aria-label="全螢幕">${icon('full')}</button>
      </div>
    </div>`;
}

// 啟動播放器；回傳 stop()
export function mountPlayer({ duration, beats = [], seekable = false, autoplay = true, onEnd }) {
  const el = document.getElementById('player');
  if (!el) return () => {};
  const video = el.querySelector('video');
  const cap = el.querySelector('#pvCap');
  const fill = el.querySelector('#pvFill'); const knob = el.querySelector('#pvKnob');
  const timeEl = el.querySelector('#pvTime'); const playBtn = el.querySelector('#pvPlay'); const big = el.querySelector('#pvBig');
  const track = el.querySelector('#pvTrack');
  let dur = app.fast ? Math.max(3, duration / 10) : duration;
  let t = 0; let playing = false; let raf = 0; let last = 0; let ended = false; let maxSeen = 0;
  const f = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  if (!seekable) track.classList.add('locked');

  function draw() {
    // 真實影片可能被瀏覽器、鍵盤或原生媒體控制暫停；畫面狀態要以影片本身為準。
    if (video) playing = !video.paused && !video.ended;
    const cur = video ? video.currentTime : t;
    const d = video ? (video.duration || dur) : dur;
    const p = Math.min(1, cur / d || 0);
    fill.style.width = p * 100 + '%'; knob.style.left = p * 100 + '%';
    timeEl.textContent = `${f(cur)} / ${f(d)}`;
    if (cap && beats.length) {
      const i = Math.max(0, Math.min(beats.length - 1, Math.floor(p * beats.length)));
      const b = beats[i];
      const html2 = `<b>${esc(b.t)}</b><span>${esc(b.d)}</span>`;
      if (cap.dataset.i !== String(i)) { cap.innerHTML = html2; cap.dataset.i = i; cap.classList.remove('in'); void cap.offsetWidth; cap.classList.add('in'); }
    }
    playBtn.innerHTML = ic(playing ? 'pause' : 'play');
    big.style.display = playing ? 'none' : '';
    el.classList.toggle('playing', playing);
  }
  function tick(now) {
    if (!playing) return;
    if (!video) {
      t += Math.max(0, now - last) / 1000; last = Math.max(last, now);
      if (t >= dur) { t = dur; finish(); return; }
    }
    maxSeen = Math.max(maxSeen, video ? video.currentTime : t);
    draw();
    raf = requestAnimationFrame(tick);
  }
  function play() {
    if (ended && seekable) { t = 0; if (video) video.currentTime = 0; ended = false; }
    if (ended) return;
    playing = true; last = performance.now();
    if (video) video.play().then(draw).catch(() => { playing = false; draw(); });
    raf = requestAnimationFrame(tick);
  }
  function pause() { playing = false; cancelAnimationFrame(raf); if (video) video.pause(); draw(); }
  function finish() { playing = false; ended = true; cancelAnimationFrame(raf); draw(); el.classList.add('ended'); onEnd && onEnd(); }
  const toggle = () => (video ? (video.paused ? play() : pause()) : (playing ? pause() : play()));
  playBtn.onclick = toggle; big.onclick = toggle;
  (video || el.querySelector('.pv-sim')).onclick = toggle;
  el.querySelector('#pvVol').onclick = (e) => {
    const muted = video ? (video.muted = !video.muted) : (el.dataset.muted = el.dataset.muted ? '' : '1');
    e.currentTarget.innerHTML = ic(muted ? 'mute' : 'vol');
  };
  el.querySelector('#pvFull').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen && el.requestFullscreen();
  };
  track.onclick = (e) => {
    if (!seekable) return;
    const r = track.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    ended = false; el.classList.remove('ended');
    if (video) video.currentTime = p * (video.duration || dur); else t = p * dur;
    cancelAnimationFrame(raf);
    play();
  };
  if (video) {
    // 影片載入失敗 → 改用劇照模式重新播放
    video.addEventListener('error', () => {
      const n = el.dataset.name; app.media[n] = false;
      playing = false; cancelAnimationFrame(raf);
      const wrap = document.createElement('div'); wrap.className = 'pv-sim';
      wrap.innerHTML = `<img src="${video.getAttribute('poster')}" alt="" class="pv-img"><div class="pv-cap" id="pvCap"></div>`;
      video.replaceWith(wrap);
      mountPlayer({ duration, beats, seekable, autoplay: true, onEnd });
    });
    video.addEventListener('loadedmetadata', () => { dur = video.duration; draw(); });
    if (app.fast) { video.playbackRate = 10; video.muted = true; } // 檢查用 10 倍速
    video.addEventListener('play', () => { playing = true; draw(); });
    video.addEventListener('pause', () => { playing = false; draw(); });
    video.addEventListener('ended', finish);
    // 防止用鍵盤或其他方式快轉
    video.addEventListener('seeking', () => { if (!seekable && video.currentTime > maxSeen + 0.5) video.currentTime = maxSeen; });
  }
  draw();
  if (autoplay) play();
  return () => { playing = false; cancelAnimationFrame(raf); if (video) video.pause(); };
}

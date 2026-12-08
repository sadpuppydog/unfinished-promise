// 進入點：載入內容與狀態，決定第一個畫面
import { app, api, go, fitStage } from './core.js';
import { resumeScreen } from './screens-start.js';
import './screens-board.js';
import './screens-event.js';
import './screens-end.js';
import { renderDev } from './devtools.js';

async function boot() {
  fitStage();
  try {
    const [content, media] = await Promise.all([api('/api/content'), api('/api/media')]);
    app.content = content; app.media = media;
  } catch (e) {
    document.getElementById('stage').innerHTML = '<div class="loading">無法連線到伺服器，請稍後重新整理。</div>';
    return;
  }
  try {
    await api('/api/state');
    go(resumeScreen());
    renderDev();
  } catch {
    go('login');
  }
}
boot();

// 開發用：在網址加上 ?fast 可讓影片 10 倍速播完

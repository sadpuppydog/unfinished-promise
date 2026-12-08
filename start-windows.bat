@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 找不到 Node.js，請先到 https://nodejs.org 下載安裝 LTS 版，裝好後再雙擊這個檔案。
  start https://nodejs.org
  pause
  exit /b
)
echo 遊戲啟動中，瀏覽器會自動打開 http://localhost:8080
echo 要關閉遊戲時，關掉這個黑色視窗即可。
start "" http://localhost:8080
node server/index.js
pause

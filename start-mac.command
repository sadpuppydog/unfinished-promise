#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "找不到 Node.js，請先到 https://nodejs.org 下載安裝 LTS 版，裝好後再雙擊這個檔案。"
  open https://nodejs.org
  read -p "按 Enter 關閉"
  exit 1
fi
echo "遊戲啟動中，瀏覽器會自動打開 http://localhost:8080"
echo "要關閉遊戲時，關掉這個視窗即可。"
(sleep 1.5 && open http://localhost:8080) &
node server/index.js

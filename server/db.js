'use strict';
// 簡單的 JSON 檔資料庫：整份資料放在記憶體，變更後延遲寫回磁碟（先寫暫存檔再改名，避免寫到一半損毀）。
// 適合一個班級到數百人規模；若要更大量可替換成 SQLite / MySQL，介面維持 get/save 即可。
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

let data = { users: {}, sessions: {}, runs: {}, aiLogs: [], seq: 1 };
let timer = null;

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    try {
      data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
    } catch (e) {
      const bad = FILE + '.corrupt-' + Date.now();
      fs.copyFileSync(FILE, bad);
      console.error('[db] db.json 無法解析，已備份到', bad);
    }
  }
  return data;
}

function flush() {
  clearTimeout(timer); timer = null;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, FILE);
}

function save() {
  if (!timer) timer = setTimeout(flush, 300);
}

function nextId(prefix) { return prefix + (data.seq++).toString(36) + Math.random().toString(36).slice(2, 6); }

process.on('SIGINT', () => { try { flush(); } finally { process.exit(0); } });
process.on('SIGTERM', () => { try { flush(); } finally { process.exit(0); } });

module.exports = { load, save, flush, nextId, get data() { return data; } };

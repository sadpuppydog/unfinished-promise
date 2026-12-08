// 從 CSV 批次建立帳號：node scripts/add-users.js students.csv
// CSV 每行：學號,密碼,調查員名稱（名稱可省略）。請在伺服器「停止」時執行。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const file = process.argv[2];
if (!file) { console.log('用法：node scripts/add-users.js students.csv'); process.exit(1); }
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : { users: {}, sessions: {}, runs: {}, aiLogs: [], seq: 1 };
const exists = new Set(Object.values(db.users).map((u) => u.sid.toLowerCase()));
let n = 0;
for (const line of fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
  const [sid, pw, name] = line.split(/[,\t]/).map((s) => (s || '').trim());
  if (!sid || !pw || sid === '學號') continue;
  if (exists.has(sid.toLowerCase())) { console.log('略過（已存在）', sid); continue; }
  const salt = crypto.randomBytes(16).toString('hex');
  const id = 'u' + (db.seq++).toString(36) + crypto.randomBytes(2).toString('hex');
  db.users[id] = { id, sid, name: (name || sid).slice(0, 12), salt, hash: crypto.scryptSync(pw, salt, 32).toString('hex'), createdAt: Date.now(), runs: [] };
  exists.add(sid.toLowerCase()); n++;
}
fs.writeFileSync(DB, JSON.stringify(db));
console.log(`完成，新增 ${n} 位。`);

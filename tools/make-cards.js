#!/usr/bin/env node
/*
 * 把卡圖加密成 cards/cards.bin（要密碼才看得到）
 *
 * 用法（要先裝 Node.js）：
 *   node tools/make-cards.js <放 13 張卡圖 PNG 的資料夾> <新密碼>
 * 例：
 *   node tools/make-cards.js ~/my-cards DDR2026
 *
 * 卡圖檔名要和卡牌種類一樣：first.png、culprit.png、alibi.png、accomplice.png、
 * detective.png、dog.png、witness.png、ordinary.png、exchange.png、rumor.png、
 * trade.png、inspector.png、boy.png
 *
 * 做好後把新的 cards/cards.bin 上傳到 GitHub 覆蓋舊的。
 * 換密碼後，每支手機要重新輸入一次新密碼。
 *
 * 檔案格式：'CDC1'(4) | salt(16) | iv(12) | AES-256-GCM 密文（最後 16 bytes 是驗證碼）
 * 金鑰：PBKDF2-SHA256（密碼去掉空白、轉大寫），次數見 ITER，必須和 lock.js 一樣
 * 明文：索引長度(4, big-endian) | 索引 JSON {種類: [位移, 長度, 類型]} | 圖片資料
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ITER = 200000;
const TYPES = ['first', 'culprit', 'alibi', 'accomplice', 'detective', 'dog', 'witness',
  'ordinary', 'exchange', 'rumor', 'trade', 'inspector', 'boy'];
const MIME = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const norm = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();

function main() {
  const [dir, pass] = process.argv.slice(2);
  if (!dir || !pass) {
    console.error('用法：node tools/make-cards.js <卡圖資料夾> <新密碼>');
    process.exit(1);
  }
  if (norm(pass).length < 4) { console.error('密碼至少要 4 個字。'); process.exit(1); }

  const index = {};
  const parts = [];
  let off = 0;
  for (const ty of TYPES) {
    const file = Object.keys(MIME).map((ext) => path.join(dir, ty + ext)).find((f) => fs.existsSync(f));
    if (!file) { console.error(`找不到 ${ty} 的卡圖（${ty}.png）`); process.exit(1); }
    const data = fs.readFileSync(file);
    index[ty] = [off, data.length, MIME[path.extname(file).toLowerCase()]];
    parts.push(data);
    off += data.length;
  }
  const idx = Buffer.from(JSON.stringify(index), 'utf8');
  const len = Buffer.alloc(4); len.writeUInt32BE(idx.length, 0);
  const plain = Buffer.concat([len, idx, ...parts]);

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(norm(pass), salt, ITER, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  const out = Buffer.concat([Buffer.from('CDC1', 'ascii'), salt, iv, enc]);

  const target = path.join(__dirname, '..', 'cards', 'cards.bin');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, out);
  console.log(`完成：${target}（${(out.length / 1024).toFixed(0)} KB，${TYPES.length} 張卡圖）`);
}

main();

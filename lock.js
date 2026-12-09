/*
 * 密碼鎖
 *  卡圖加密存放在 cards/cards.bin，輸入正確密碼才解得開（解開後只存在這支手機的記憶體裡）。
 *  密碼正確後，這支手機會記住金鑰（localStorage 的 cd-key），之後打開就不用再輸入。
 *  要換密碼：見 tools/make-cards.js。
 *  沒有載入這個檔案時（例如 Claude 裡的練習預覽版），遊戲直接用 cards/<種類>.png。
 */
(function () {
  'use strict';
  const KEY_STORE = 'cd-key';
  const BIN = 'cards/cards.bin';
  const ITER = 200000;           // 必須和 tools/make-cards.js 一樣
  const I = window.CDI18n;
  const $app = document.getElementById('app');
  const waiters = [];
  let isReady = false;
  let fileBuf = null;
  let busy = false;
  let msg = null;                 // { key, bad }

  const norm = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
  const fromB64 = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) {} };

  function lang() { try { return JSON.parse(lsGet('cd-lang')) === 'en' ? 'en' : 'zh'; } catch (e) { return 'zh'; } }
  const t = (k) => { I.setLang(lang()); return I.t(k); };

  function netErr() { const e = new Error('net'); e.net = true; return e; }

  async function getFile() {
    if (fileBuf) return fileBuf;
    let r;
    try { r = await fetch(BIN, { cache: 'no-cache' }); } catch (e) { throw netErr(); }
    if (!r.ok) throw netErr();
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length < 48 || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'CDC1') throw netErr();
    fileBuf = buf;
    return buf;
  }

  async function deriveRaw(pass) {
    const buf = await getFile();
    const salt = buf.slice(4, 20);
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(norm(pass)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, 256);
    return new Uint8Array(bits);
  }

  /** 用金鑰解開卡圖 → { 種類: blob 網址 }；金鑰錯誤會丟出錯誤 */
  async function openWith(raw) {
    const buf = await getFile();
    const iv = buf.slice(20, 32);
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, buf.slice(32)));
    const n = new DataView(plain.buffer).getUint32(0);
    const index = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + n)));
    const start = 4 + n;
    const urls = {};
    Object.keys(index).forEach((ty) => {
      const [off, len, mime] = index[ty];
      urls[ty] = URL.createObjectURL(new Blob([plain.subarray(start + off, start + off + len)], { type: mime || 'image/png' }));
    });
    return urls;
  }

  function finish(urls) {
    window.CD_CARD_URL = urls;
    isReady = true;
    document.documentElement.classList.remove('locked');
    waiters.splice(0).forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  }

  // ---------- 畫面 ----------
  function render() {
    const L = lang();
    document.documentElement.lang = L === 'en' ? 'en' : 'zh-Hant';
    const old = document.getElementById('lockPass');
    const val = old ? old.value : '';
    $app.innerHTML = `
    <div class="home lock">
      <div class="home-lang"><button type="button" class="btn tiny ghost" id="lockLang">🌐 ${esc(t('langBtn'))}</button></div>
      <div class="logo">🕺</div>
      <h1>${esc(t('appTitle'))}</h1>
      <p class="sub">${esc(t('appSub'))}</p>
      <form id="lockForm" autocomplete="off" novalidate>
        <label class="field"><span>🔒 ${esc(t('lockHint'))}</span>
          <input id="lockPass" class="lockpass" type="text" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="${esc(t('lockPh'))}" value="${esc(val)}" ${busy ? 'disabled' : ''}>
        </label>
        <button class="btn primary wide" type="submit" ${busy ? 'disabled' : ''}>${esc(busy ? t('lockChecking') : t('lockBtn'))}</button>
      </form>
      <p class="lock-msg ${msg && msg.bad ? 'bad' : ''}" aria-live="polite">${msg ? esc(t(msg.key)) : ''}</p>
      <p class="foot">${esc(t('lockNote'))}</p>
    </div>`;
    document.getElementById('lockLang').onclick = () => {
      lsSet('cd-lang', JSON.stringify(lang() === 'en' ? 'zh' : 'en'));
      render();
    };
    document.getElementById('lockForm').onsubmit = (e) => { e.preventDefault(); submit(); };
  }

  function renderLoading() {
    $app.innerHTML = `<div class="home lock"><div class="logo">🕺</div><h1>${esc(t('appTitle'))}</h1><p class="sub">${esc(t('lockLoading'))}</p></div>`;
  }

  async function submit() {
    const input = document.getElementById('lockPass');
    const pass = input ? input.value : '';
    if (busy) return;
    if (!norm(pass)) { msg = { key: 'lockHint', bad: true }; render(); focus(); return; }
    busy = true; msg = null; render();
    try {
      const raw = await deriveRaw(pass);
      const urls = await openWith(raw);
      lsSet(KEY_STORE, toB64(raw));
      busy = false;
      finish(urls);
    } catch (e) {
      busy = false;
      msg = { key: e && e.net ? 'lockFail' : 'lockWrong', bad: true };
      render();
      const el = document.getElementById('lockPass');
      if (el && !(e && e.net)) { el.classList.add('shake'); el.select(); }
      focus();
    }
  }

  function focus() { const el = document.getElementById('lockPass'); if (el) try { el.focus(); } catch (e) {} }

  async function start() {
    if (window.CD_FRAMED) return;   // 被放進別的網站的框架裡 → 不啟動（見 guard.js）
    document.documentElement.classList.add('locked');
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) { msg = { key: 'lockNoCrypto', bad: true }; render(); return; }
    const saved = lsGet(KEY_STORE);
    if (saved) {
      renderLoading();
      try { finish(await openWith(fromB64(saved))); return; } catch (e) {
        if (e && e.net) { msg = { key: 'lockFail', bad: true }; render(); return; }
        lsDel(KEY_STORE);   // 密碼換過了 → 請重新輸入
      }
    }
    render();
    focus();
  }

  window.CDLock = {
    /** 解鎖後才執行 fn（已經解鎖就馬上執行） */
    ready(fn) { if (isReady) fn(); else waiters.push(fn); },
    /** 忘記這支手機記住的密碼 */
    forget() { lsDel(KEY_STORE); },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/*
 * 安全守門（最先載入）
 *  不允許被放進別的網站的框架（iframe）裡執行，避免有人把遊戲包在他的網站裡、
 *  騙你在上面點按鈕（點擊劫持）。被框住時只顯示一個「另開視窗」的連結，遊戲不會啟動。
 *  GitHub Pages 無法設定 HTTP 標頭（frame-ancestors），所以用這個方式處理。
 */
(function () {
  'use strict';
  let framed = false;
  try { framed = window.top !== window.self; } catch (e) { framed = true; }
  if (!framed) return;
  window.CD_FRAMED = true;
  document.addEventListener('DOMContentLoaded', () => {
    const app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = '<div class="page center"><h2>⚠️</h2><p>這個遊戲不能在別的網站裡開啟。<br>This game cannot run inside another website.</p>'
      + '<p><a class="btn primary" id="cdOpenTop" target="_blank" rel="noopener noreferrer">開啟遊戲 · Open the game</a></p></div>';
    const a = document.getElementById('cdOpenTop');
    if (a) a.href = location.origin + location.pathname;
  });
})();

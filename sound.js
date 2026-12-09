/*
 * 音效（Web Audio）
 * 音效檔放在 sounds/ 資料夾（mp3）。來源：SFX Kit by Wyzowl，CC0（公眾領域，免費使用、不必標示出處）。
 * 想換成自己的音效：用同樣檔名覆蓋即可。
 * 加分項：狗叫聲 → 見下方 GAIN 裡的 dog 說明。
 */
(function (root) {
  'use strict';

  // 音效代號 → 相對音量（依原始響度調整，讓各音效大小接近）
  const GAIN = {
    tap: 0.89, select: 0.79, play: 1.58, flip: 1.41, flipslow: 1.58, whoosh: 0.84, swish: 1.12,
    receive: 1.12, turn: 1.41, suspense: 1.41, hit: 1.41, win: 1.5, good: 1.33, miss: 1.33,
    lose: 1.33, escape: 1.5, start: 1.41, sneak: 1.26, stamp: 1.12, peek: 1.41, rumor: 1.78,
    popper: 1.12, error: 1.26, join: 1.12, ready: 0.89,
    // 計分表（每局結束）
    board: 1.3, countup: 1.4, land: 1.1,
    // 總結看板（有人到達目標分數）
    podium: 1.0, fanfare: 1.25, fireworks: 0.9, applause: 0.85,
    // 想讓神犬出場時有狗叫聲：把檔案存成 sounds/dog.mp3，再把下一行開頭的 // 刪掉
    // dog: 1.0,
  };

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };

  let ctx = null, master = null, loading = null;
  const buffers = {};
  let enabled = store.get('cd-sound', true) !== false;
  let disabledForTests = /[?&](fast=1|sound=0)\b/.test(location.search);

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      // 壓縮器：避免好幾個音效同時響時爆音
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
      comp.attack.value = 0.003; comp.release.value = 0.2;
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(comp);
      comp.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function decode(ab) {
    return new Promise((res, rej) => {
      try {
        const p = ctx.decodeAudioData(ab, res, rej);   // 舊版 Safari 只支援 callback 寫法
        if (p && p.then) p.then(res, rej);
      } catch (e) { rej(e); }
    });
  }

  function preload() {
    if (loading || !ctx) return loading;
    loading = Promise.all(Object.keys(GAIN).map((id) =>
      fetch(`sounds/${id}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
        .then(decode)
        .then((buf) => { buffers[id] = buf; })
        .catch(() => {})));
    return loading;
  }

  /** 手機瀏覽器要「使用者點一下」之後才能出聲：第一次觸碰時解鎖 */
  function unlock() {
    if (disabledForTests || !enabled) return;
    if (!ensure()) return;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    // iOS：播一個無聲的音，確保真的解鎖
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) {}
    preload();
  }
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx && ctx.state === 'suspended' && enabled) { try { ctx.resume(); } catch (e) {} }
  });

  /**
   * 播放音效
   * @param {string} id 音效代號
   * @param {{delay?:number, vol?:number, rate?:number, vary?:boolean}} o delay 毫秒；vary＝音高稍微隨機，重複播放不單調
   */
  function play(id, o) {
    if (!enabled || disabledForTests || !ctx || ctx.state !== 'running') return;
    const buf = buffers[id];
    if (!buf) return;
    o = o || {};
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      let rate = o.rate || 1;
      if (o.vary) rate *= 0.94 + Math.random() * 0.12;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = (GAIN[id] || 1) * (o.vol == null ? 1 : o.vol);
      src.connect(g); g.connect(master);
      src.start(ctx.currentTime + Math.max(0, (o.delay || 0) / 1000));
      return src;   // 呼叫端可以 .stop()（例如提早揭曉時停掉懸疑音）
    } catch (e) { return null; }
  }

  /** 依序播放：[[id, delay, vol?], ...] */
  function seq(list) { (list || []).forEach((x) => x && play(x[0], { delay: x[1] || 0, vol: x[2], vary: x[3] })); }

  function setEnabled(on) {
    enabled = !!on;
    store.set('cd-sound', enabled);
    if (enabled) unlock();
    else if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} }
  }

  root.CDSound = { play, seq, unlock, setEnabled, isEnabled: () => enabled, has: (id) => !!buffers[id] };
})(typeof self !== 'undefined' ? self : this);

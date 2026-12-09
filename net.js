/*
 * 連線層：主持裝置（Host）⇄ 玩家手機（Client）
 *
 * 預設用 PeerJS（WebRTC 點對點）：
 *   - 主持裝置用「房號」註冊一個 Peer ID，玩家用房號連進來。
 *   - 不需要自己的伺服器；PeerJS 免費的公開伺服器只負責「牽線」，
 *     牽好之後資料直接在裝置之間傳。
 *
 * 測試用：網址加上 ?net=local 會改用 BroadcastChannel，
 *   同一個瀏覽器開多個分頁就能模擬多支手機（不需要網路）。
 *
 * 安全：
 *   - 測試用的網址參數（?net=local、?peer=、?fast=1）只在開發電腦上（localhost）有效。
 *     正式網站一律忽略，免得有人做假的邀請連結，把手機引到他自己的伺服器。
 *   - 主持端限制連線數量、每則訊息大小、每秒訊息數；連上後 10 秒內沒報名字就斷線。
 */
(function (root) {
  'use strict';
  const PREFIX = 'criminal-dance-tw-v1-';
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  /** 隨機數：用瀏覽器的安全亂數（沒有才退回 Math.random） */
  function rand(n) {
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; } catch (e) { return Math.floor(Math.random() * n); }
  }
  function makeCode(len) {
    let s = '';
    for (let i = 0; i < (len || 5); i++) s += CODE_CHARS[rand(CODE_CHARS.length)];
    return s;
  }
  function normCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }

  /** 是否在開發電腦上（localhost／本機檔案）。只有這時才接受測試用的網址參數。 */
  const IS_DEV = (() => {
    try {
      const h = location.hostname;
      return location.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1' || /\.localhost$/.test(h);
    } catch (e) { return false; }
  })();
  function devParam(name) {
    if (!IS_DEV) return null;
    try { return new URLSearchParams(location.search).get(name); } catch (e) { return null; }
  }
  function useLocal() { return devParam('net') === 'local'; }

  // 進階（只限開發電腦）：自架 PeerJS 伺服器時，網址加上 ?peer=主機:埠 （例：?peer=localhost:9000）
  function peerOptions() {
    const o = { debug: 1 };
    const m = /^([a-z0-9.-]{1,100})(?::(\d{1,5}))?$/i.exec(devParam('peer') || '');
    if (m) {
      o.host = m[1];
      o.port = Number(m[2] || 443);
      o.path = '/';
      o.secure = o.port === 443;
    }
    return o;
  }

  // ===================== 主持端的保護（兩種連線方式共用） =====================
  const LIMITS = { maxConns: 16, maxBytes: 4096, burst: 20, perMs: 2000, helloMs: 10000 };
  /** 把主持端收到的事件先過濾一次：連線太多、訊息太大、洗訊息、遲遲不報名字 → 斷線 */
  function guardHost(h) {
    const info = new Map();
    const g = {
      transport: null,
      kill(id) {
        const rec = info.get(id);
        if (rec) { clearTimeout(rec.timer); info.delete(id); }
        if (g.transport) g.transport.drop(id);
        if (rec) h.onClose(id);
      },
      onReady: (c) => h.onReady(c),
      onError: (a, f) => h.onError(a, f),
      onOpen(id) {
        if (info.has(id)) return;
        if (info.size >= LIMITS.maxConns) { if (g.transport) g.transport.drop(id); return; }
        const rec = { hits: [], hello: false };
        rec.timer = setTimeout(() => { if (!rec.hello && info.get(id) === rec) g.kill(id); }, LIMITS.helloMs);
        info.set(id, rec);
        h.onOpen(id);
      },
      onMessage(id, msg) {
        const rec = info.get(id);
        if (!rec) return;
        const now = Date.now();
        rec.hits = rec.hits.filter((x) => now - x < LIMITS.perMs);
        rec.hits.push(now);
        if (rec.hits.length > LIMITS.burst) { console.warn('drop: too many messages', id); g.kill(id); return; }
        let size = 0;
        try { size = JSON.stringify(msg).length; } catch (e) { g.kill(id); return; }
        if (size > LIMITS.maxBytes) { console.warn('drop: message too big', id); g.kill(id); return; }
        if (msg && msg.t === 'hello') rec.hello = true;
        h.onMessage(id, msg);
      },
      onClose(id) {
        const rec = info.get(id);
        if (!rec) return;
        clearTimeout(rec.timer); info.delete(id);
        h.onClose(id);
      },
    };
    return g;
  }
  function createHost(code, h) {
    const g = guardHost(h);
    const tr = useLocal() ? new LocalHost(code, g) : new PeerHost(code, g);
    g.transport = tr;
    tr.kill = (id) => g.kill(id);
    return tr;
  }

  // ===================== PeerJS =====================
  class PeerHost {
    /** h: { onReady(code), onOpen(cid), onMessage(cid, msg), onClose(cid), onError([訊息代碼, ...參數], fatal) } */
    constructor(code, h) { this.code = code; this.h = h; this.conns = new Map(); this.seq = 0; this.destroyed = false; this.tries = 0; }
    start() {
      if (typeof Peer === 'undefined') { this.h.onError(['netNoPeer'], true); return; }
      this.peer = new Peer(PREFIX + this.code, peerOptions());
      this.peer.on('open', () => { this.tries = 0; this.h.onReady(this.code); });
      this.peer.on('connection', (conn) => {
        const id = 'c' + (++this.seq);
        conn.on('open', () => { this.conns.set(id, conn); this.h.onOpen(id); });
        conn.on('data', (d) => { try { this.h.onMessage(id, typeof d === 'string' ? JSON.parse(d) : d); } catch (e) { console.warn(e); } });
        conn.on('close', () => { if (this.conns.get(id) === conn) { this.conns.delete(id); this.h.onClose(id); } });
        conn.on('error', () => {});
      });
      this.peer.on('disconnected', () => {
        if (this.destroyed) return;
        setTimeout(() => { try { if (!this.destroyed && this.peer.disconnected) this.peer.reconnect(); } catch (e) {} }, 1500);
      });
      this.peer.on('error', (e) => {
        if (e.type === 'unavailable-id') {
          // 房號被佔用（可能是剛重新整理，舊連線還沒釋放）→ 稍後重試
          if (++this.tries <= 6) {
            this.h.onError(['netCodeBusy', this.code, this.tries], false);
            try { this.peer.destroy(); } catch (x) {}
            setTimeout(() => !this.destroyed && this.start(), 2500);
          } else {
            this.h.onError(['netCodeTaken', this.code], true);
          }
        } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed') {
          this.h.onError(['netServer'], false);
        } else if (e.type === 'browser-incompatible') {
          this.h.onError(['netBrowser'], true);
        } else {
          console.warn('peer error', e.type, e);
        }
      });
    }
    send(id, msg) { const c = this.conns.get(id); if (c && c.open) { try { c.send(msg); } catch (e) {} } }
    drop(id) { const c = this.conns.get(id); if (c) { this.conns.delete(id); try { c.close(); } catch (e) {} } }
    wake() { try { if (this.peer && this.peer.disconnected && !this.destroyed) this.peer.reconnect(); } catch (e) {} }
    destroy() { this.destroyed = true; try { this.peer && this.peer.destroy(); } catch (e) {} }
  }

  class PeerClient {
    /** h: { onOpen(), onMessage(msg), onClose(), onError([訊息代碼, ...參數], fatal) } */
    constructor(code, h) { this.code = code; this.h = h; this.conn = null; this.destroyed = false; this.retry = null; this.everOpened = false; }
    start() {
      if (typeof Peer === 'undefined') { this.h.onError(['netNoPeer'], true); return; }
      this.peer = new Peer(peerOptions());
      this.peer.on('open', () => this.connect());
      this.peer.on('disconnected', () => {
        if (!this.destroyed) setTimeout(() => { try { if (this.peer.disconnected) this.peer.reconnect(); } catch (e) {} }, 1500);
      });
      this.peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') {
          this.h.onError(this.everOpened ? ['netHostLost'] : ['netNoRoom', this.code], false);
          this.scheduleRetry(3000);
        } else if (e.type === 'browser-incompatible') {
          this.h.onError(['netBrowser'], true);
        } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed') {
          this.h.onError(['netUnstable'], false);
          this.scheduleRetry(3000);
        } else {
          console.warn('peer error', e.type, e);
        }
      });
    }
    connect() {
      if (this.destroyed) return;
      if (this.peer.disconnected) { try { this.peer.reconnect(); } catch (e) {} return; }
      const conn = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => { this.everOpened = true; this.h.onOpen(); });
      conn.on('data', (d) => { try { this.h.onMessage(typeof d === 'string' ? JSON.parse(d) : d); } catch (e) { console.warn(e); } });
      conn.on('close', () => { if (this.conn === conn) { this.h.onClose(); this.scheduleRetry(1500); } });
      conn.on('error', () => {});
    }
    scheduleRetry(ms) {
      if (this.destroyed || this.retry) return;
      this.retry = setTimeout(() => { this.retry = null; if (!this.conn || !this.conn.open) this.connect(); }, ms);
    }
    get open() { return !!(this.conn && this.conn.open); }
    send(msg) { if (this.open) { try { this.conn.send(msg); return true; } catch (e) {} } return false; }
    wake() {
      try { if (this.peer && this.peer.disconnected) this.peer.reconnect(); } catch (e) {}
      if (!this.open) this.scheduleRetry(300);
    }
    destroy() { this.destroyed = true; try { this.peer && this.peer.destroy(); } catch (e) {} }
  }

  // ===================== BroadcastChannel（測試用） =====================
  class LocalHost {
    constructor(code, h) { this.code = code; this.h = h; this.known = new Set(); }
    start() {
      this.ch = new BroadcastChannel('cd-local-' + this.code);
      this.ch.onmessage = (ev) => {
        const m = ev.data;
        if (!m || m.to !== 'host') return;
        if (m.kind === 'open') { this.known.add(m.from); this.h.onOpen(m.from); this.ch.postMessage({ to: m.from, kind: 'opened' }); }
        else if (m.kind === 'msg') { if (!this.known.has(m.from)) { this.known.add(m.from); this.h.onOpen(m.from); } this.h.onMessage(m.from, m.data); }
        else if (m.kind === 'close') { this.known.delete(m.from); this.h.onClose(m.from); }
      };
      setTimeout(() => this.h.onReady(this.code), 50);
    }
    send(id, msg) { this.ch.postMessage({ to: id, kind: 'msg', data: JSON.parse(JSON.stringify(msg)) }); }
    drop(id) { this.known.delete(id); this.ch.postMessage({ to: id, kind: 'kick' }); }
    wake() {}
    destroy() { try { this.ch.close(); } catch (e) {} }
  }
  class LocalClient {
    constructor(code, h) { this.code = code; this.h = h; this.id = 'L' + Math.random().toString(36).slice(2, 9); this.isOpen = false; }
    start() {
      this.ch = new BroadcastChannel('cd-local-' + this.code);
      this.ch.onmessage = (ev) => {
        const m = ev.data;
        if (!m || m.to !== this.id) return;
        if (m.kind === 'opened') { if (!this.isOpen) { this.isOpen = true; this.h.onOpen(); } }
        else if (m.kind === 'msg') this.h.onMessage(m.data);
        else if (m.kind === 'kick') { this.isOpen = false; this.h.onClose(); }
      };
      this.ch.postMessage({ to: 'host', from: this.id, kind: 'open' });
      this.timer = setInterval(() => { if (!this.isOpen) this.ch.postMessage({ to: 'host', from: this.id, kind: 'open' }); }, 1000);
      addEventListener('pagehide', () => this.ch.postMessage({ to: 'host', from: this.id, kind: 'close' }));
    }
    get open() { return this.isOpen; }
    send(msg) { this.ch.postMessage({ to: 'host', from: this.id, kind: 'msg', data: JSON.parse(JSON.stringify(msg)) }); return true; }
    wake() {}
    destroy() { clearInterval(this.timer); try { this.ch.close(); } catch (e) {} }
  }

  root.CDNet = {
    makeCode, normCode, useLocal, isDev: IS_DEV, devParam, rand,
    createHost,
    createClient: (code, h) => (useLocal() ? new LocalClient(code, h) : new PeerClient(code, h)),
  };
})(typeof self !== 'undefined' ? self : this);

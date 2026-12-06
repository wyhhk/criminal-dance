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
 */
(function (root) {
  'use strict';
  const PREFIX = 'criminal-dance-tw-v1-';
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function makeCode(len) {
    let s = '';
    for (let i = 0; i < (len || 4); i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return s;
  }
  function normCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function useLocal() { return /[?&]net=local\b/.test(location.search); }

  // 進階：自架 PeerJS 伺服器時，網址加上 ?peer=主機:埠 （例：?peer=myserver.com:443）
  function peerOptions() {
    const o = { debug: 1 };
    const m = /[?&]peer=([^&]+)/.exec(location.search);
    if (m) {
      const [host, port] = decodeURIComponent(m[1]).split(':');
      o.host = host;
      o.port = Number(port || 443);
      o.path = '/';
      o.secure = o.port === 443;
    }
    return o;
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
    makeCode, normCode, useLocal,
    createHost: (code, h) => (useLocal() ? new LocalHost(code, h) : new PeerHost(code, h)),
    createClient: (code, h) => (useLocal() ? new LocalClient(code, h) : new PeerClient(code, h)),
  };
})(typeof self !== 'undefined' ? self : this);

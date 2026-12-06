/*
 * 犯人在跳舞 — 畫面與流程
 *  模式：
 *   host     ＝ 主持裝置（建立房間、保存完整遊戲狀態；可選擇自己也當玩家）
 *   client   ＝ 玩家手機（只收到自己該看的資訊）
 *   practice ＝ 單機練習（你 + 電腦玩家，不需網路）
 */
(function () {
  'use strict';
  const { Game, CARD_INFO, BASE_COUNTS } = CDEngine;
  const $app = document.getElementById('app');
  const $toasts = document.getElementById('toasts');
  const $modal = document.getElementById('modal');
  const params = new URLSearchParams(location.search);
  const FAST = params.get('fast') === '1';

  // ---------- 小工具 ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  // 測試模式（?net=local，同一瀏覽器開多分頁）時，「上次的房間」記在各分頁自己的 sessionStorage
  const roomStore = {
    st() { try { return CDNet.useLocal() ? sessionStorage : localStorage; } catch (e) { return null; } },
    get() { try { const v = this.st().getItem('cd-last-room'); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set(v) { try { this.st().setItem('cd-last-room', JSON.stringify(v)); } catch (e) {} },
    del() { try { this.st().removeItem('cd-last-room'); } catch (e) {} },
  };
  function myCid() {
    const key = 'cd-cid';
    try {
      const st = CDNet.useLocal() ? sessionStorage : localStorage;
      let c = st.getItem(key);
      if (!c) { c = 'u' + Math.random().toString(36).slice(2, 10); st.setItem(key, c); }
      return c;
    } catch (e) { return window.__cdcid || (window.__cdcid = 'u' + Math.random().toString(36).slice(2, 10)); }
  }
  const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  // ---------- 中文 / English ----------
  const I = CDI18n;
  const t = (...a) => I.t(...a);
  const cname = (ty) => I.cardName(ty);
  const ctext = (ty) => I.cardText(ty);
  const cb = (ty) => I.cb(ty);
  /** 狀態訊息：{ a: [代碼, ...參數], fatal } → 目前語言的文字 */
  const snd = (id, o) => { try { window.CDSound && CDSound.play(id, o); } catch (e) {} };
  const sndSeq = (list) => { try { window.CDSound && CDSound.seq(list); } catch (e) {} };
  const stx = (st) => (st && st.a ? (st.fatal ? '⚠️ ' : '') + t(...st.a) : (typeof st === 'string' ? st : ''));
  function applyLang(l) {
    I.setLang(l);
    document.documentElement.lang = I.getLang() === 'en' ? 'en' : 'zh-Hant';
    document.title = I.getLang() === 'en' ? 'Criminal Dance · phone edition' : '犯人在跳舞・手機連線版';
  }
  applyLang((() => { try { return JSON.parse(localStorage.getItem('cd-lang')) || 'zh'; } catch (e) { return 'zh'; } })());

  function joinLink(code) {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    u.searchParams.set('room', code);
    if (CDNet.useLocal()) u.searchParams.set('net', 'local');
    if (params.get('peer')) u.searchParams.set('peer', params.get('peer'));
    return u.toString();
  }

  // ---------- 保持螢幕常亮（減少手機休眠斷線） ----------
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch (e) { /* 不支援就算了 */ }
  }

  // =====================================================================
  //  Room：主持端（也用在單機練習）
  // =====================================================================
  class Room {
    constructor(o) {
      this.code = o.code;
      this.practice = !!o.practice;
      this.hostPlays = o.hostPlays !== false;
      this.settings = Object.assign({ inspector: false, boy: false, target: 5 }, o.settings || {});
      this.members = [];  // { cid, name, kind: 'local'|'remote'|'bot', conn, online, total, autopilot }
      this.game = null;
      this.round = 0;
      this.scored = false;
      this.matchOver = false;
      this.status = this.practice ? '' : { a: ['creatingRoom'] };
      this.bots = new Map();
      this.transport = null;
      this.onLocal = o.onLocal || (() => {});
    }

    // ----- 存檔：主持裝置重新整理也能恢復 -----
    serialize() {
      return {
        code: this.code, hostPlays: this.hostPlays, settings: this.settings, round: this.round,
        scored: this.scored, matchOver: this.matchOver, savedAt: Date.now(),
        members: this.members.map((m) => ({ cid: m.cid, name: m.name, kind: m.kind, total: m.total, autopilot: !!m.autopilot })),
        game: this.game ? this.game.toJSON() : null,
      };
    }
    static restore(data, onLocal) {
      const r = new Room({ code: data.code, hostPlays: data.hostPlays, settings: data.settings, onLocal });
      Object.assign(r, { round: data.round, scored: data.scored, matchOver: data.matchOver });
      r.members = data.members.map((m) => Object.assign({}, m, { conn: null, online: m.kind !== 'remote' }));
      r.game = data.game ? Game.restore(data.game) : null;
      return r;
    }
    save() { if (!this.practice) store.set('cd-host-room', this.serialize()); }

    // ----- 連線 -----
    startNet() {
      if (this.practice) return;
      this.transport = CDNet.createHost(this.code, {
        onReady: () => { this.status = ''; this.broadcast(); },
        onOpen: () => {},
        onMessage: (id, msg) => this.onMessage(id, msg),
        onClose: (id) => this.onClose(id),
        onError: (a, fatal) => { this.status = { a, fatal }; this.broadcast(); },
      });
      this.transport.start();
    }
    send(m, payload) { if (this.transport && m.conn) this.transport.send(m.conn, payload); }

    onMessage(connId, msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') return this.hello(connId, msg);
      const idx = this.members.findIndex((m) => m.kind === 'remote' && m.conn === connId);
      if (idx < 0) return;
      if (msg.t === 'act') {
        const r = this.act(idx, msg.a || {});
        if (!r.ok) this.transport.send(connId, { t: 'error', code: r.error, card: r.card || null });
      }
    }
    hello(connId, msg) {
      const cid = String(msg.cid || '').slice(0, 40);
      const name = cleanName(msg.name) || t('defaultPlayer');
      const idx = this.members.findIndex((m) => m.kind === 'remote' && m.cid === cid);
      if (idx >= 0) {
        const m = this.members[idx];
        m.conn = connId; m.online = true; m.autopilot = false;
        if (!this.game && name !== m.name) m.name = this.uniqueName(name, idx);
        this.broadcast();
        return;
      }
      if (this.game) return this.reject(connId, 'errGameRunning');
      if (this.members.length >= 8) return this.reject(connId, 'errFull');
      this.members.push({ cid, name: this.uniqueName(name), kind: 'remote', conn: connId, online: true, total: 0 });
      this.broadcast();
    }
    reject(connId, code) {
      this.transport.send(connId, { t: 'error', code, fatal: true });
      setTimeout(() => this.transport.drop(connId), 800);
    }
    onClose(connId) {
      const m = this.members.find((x) => x.conn === connId);
      if (!m) return;
      m.conn = null; m.online = false;
      this.broadcast();
    }
    uniqueName(name, selfIdx) {
      let n = name, k = 2;
      while (this.members.some((m, i) => i !== selfIdx && m.name === n)) n = `${name}${k++}`;
      return n;
    }

    // ----- 成員管理（只在大廳） -----
    addLocal(name) { this.members.push({ cid: 'host', name: this.uniqueName(cleanName(name) || t('defaultHost')), kind: 'local', online: true, total: 0 }); }
    addBot() {
      if (this.game || this.members.length >= 8) return;
      const used = new Set(this.members.map((m) => m.name));
      const nm = I.BOT_NAMES[I.getLang()].find((x) => !used.has('🤖' + x)) || t('botFallback');
      this.members.push({ cid: 'bot-' + Math.random().toString(36).slice(2, 8), name: this.uniqueName('🤖' + nm), kind: 'bot', online: true, total: 0 });
      this.broadcast();
    }
    kick(i) {
      if (this.game) return;
      const m = this.members[i];
      if (!m || m.kind === 'local') return;
      if (m.kind === 'remote' && m.conn) { this.transport.send(m.conn, { t: 'error', code: 'errKicked', fatal: true }); const c = m.conn; setTimeout(() => this.transport.drop(c), 500); }
      this.members.splice(i, 1);
      this.broadcast();
    }
    move(i, d) {
      if (this.game) return;
      const j = i + d;
      if (j < 0 || j >= this.members.length) return;
      [this.members[i], this.members[j]] = [this.members[j], this.members[i]];
      this.broadcast();
    }
    shuffleSeats() {
      if (this.game) return;
      CDEngine.shuffle(this.members, Math.random);
      this.broadcast();
    }
    setSetting(k, v) { if (this.game) return; this.settings[k] = v; this.broadcast(); }
    toggleAutopilot(i) { const m = this.members[i]; if (m && m.kind === 'remote') { m.autopilot = !m.autopilot; this.broadcast(); } }

    // ----- 遊戲流程 -----
    startRound() {
      if (this.members.length < 3) return { ok: false, error: 'errMin3' };
      if (this.members.length > 8) return { ok: false, error: 'errMax8' };
      if (this.matchOver) { this.members.forEach((m) => { m.total = 0; }); this.matchOver = false; this.round = 0; }
      this.round++;
      this.scored = false;
      this.bots.clear();
      this.game = new Game(this.members.map((m) => m.name), { inspector: this.settings.inspector, boy: this.settings.boy });
      this.broadcast();
      return { ok: true };
    }
    newMatch() { this.members.forEach((m) => { m.total = 0; }); this.matchOver = false; this.round = 0; return this.startRound(); }
    toLobby() { this.game = null; this.broadcast(); }

    act(idx, a) {
      const g = this.game;
      if (!g) return { ok: false, error: 'errNotStarted' };
      let r;
      if (a.k === 'play') r = g.play(idx, Number(a.cardId), a.target == null ? undefined : Number(a.target), Number(a.slot) || 0);
      else if (a.k === 'choose') r = g.choose(idx, Number(a.cardId));
      else r = { ok: false, error: 'errUnknownAction' };
      if (r.ok) this.afterChange();
      return r;
    }
    afterChange() {
      const g = this.game;
      if (g && g.phase === 'ended' && !this.scored) {
        this.scored = true;
        g.result.points.forEach((p, i) => { this.members[i].total += p; });
        if (this.members.some((m) => m.total >= this.settings.target)) this.matchOver = true;
      }
      this.broadcast();
    }
    champions() {
      if (!this.matchOver) return [];
      const best = Math.max(...this.members.map((m) => m.total));
      return this.members.map((m, i) => (m.total === best ? i : -1)).filter((i) => i >= 0);
    }

    payload(idx) {
      return {
        t: 'state',
        room: {
          code: this.code, practice: this.practice, round: this.round, target: this.settings.target,
          settings: Object.assign({}, this.settings), hostPlays: this.hostPlays, status: this.status,
          stage: this.game ? 'game' : 'lobby',
          members: this.members.map((m) => ({ name: m.name, kind: m.kind, online: m.kind !== 'remote' || m.online, total: m.total, autopilot: !!m.autopilot })),
          you: idx, matchOver: this.matchOver, champions: this.champions(),
        },
        view: this.game ? this.game.view(idx) : null,
      };
    }
    broadcast() {
      this.members.forEach((m, i) => { if (m.kind === 'remote' && m.conn) this.send(m, this.payload(i)); });
      const li = this.members.findIndex((m) => m.kind === 'local');
      this.onLocal(this.payload(li >= 0 ? li : null));
      this.driveBots();
      this.save();
    }

    // ----- 電腦玩家 / 代打 -----
    driveBots() {
      const g = this.game;
      if (!g || g.phase === 'ended') return;
      this.members.forEach((m, i) => {
        if (m.kind !== 'bot' && !(m.kind === 'remote' && m.autopilot)) return;
        let b = this.bots.get(m.cid);
        if (!b || b.round !== this.round) { b = { bot: new CDBot.Bot(i), timer: null, round: this.round }; this.bots.set(m.cid, b); }
        if (b.timer) return;
        const v = g.view(i);
        const need = (v.phase === 'play' && v.turn === i) || (v.phase === 'choose' && v.pending && v.pending.mine);
        if (!need) { b.bot.learn(v); return; }
        const delay = FAST ? 40 : (900 + Math.random() * 900) * speedInfo().m;
        const fire = () => {
          if (!this.game || b.round !== this.round) { b.timer = null; return; }
          // 等大家看完出牌動畫，再「想一下」才出牌
          if (Stage.busy()) { b.waited = true; b.timer = setTimeout(fire, 400); return; }
          if (b.waited) { b.waited = false; b.timer = setTimeout(fire, (700 + Math.random() * 900) * speedInfo().m); return; }
          b.timer = null;
          const vv = this.game.view(i);
          let a = b.bot.decide(vv);
          let r = a ? this.act(i, a) : { ok: false };
          if (!r.ok) {  // 保險：退回第一個合法動作
            if (vv.phase === 'choose') a = { k: 'choose', cardId: vv.hand[0].id };
            else {
              const id = Number(Object.keys(vv.options)[0]);
              const o = vv.options[id];
              a = o ? { k: 'play', cardId: id, target: o.targets ? o.targets[0] : undefined, slot: 0 } : null;
            }
            if (a) this.act(i, a);
          }
        };
        b.timer = setTimeout(fire, delay);
      });
    }

    destroy() {
      this.bots.forEach((b) => b.timer && clearTimeout(b.timer));
      if (this.transport) this.transport.destroy();
    }
  }

  // =====================================================================
  //  Client：玩家手機
  // =====================================================================
  class Client {
    constructor(code, name) { this.code = code; this.name = name; this.status = { a: ['connecting'] }; this.fatal = false; }
    start() {
      this.t = CDNet.createClient(this.code, {
        onOpen: () => { this.status = ''; this.t.send({ t: 'hello', cid: myCid(), name: this.name }); render(); },
        onMessage: (m) => {
          if (m.t === 'state') { this.status = ''; onPayload(m); }
          else if (m.t === 'error') {
            if (m.fatal) { this.fatal = true; this.status = { a: [m.code], fatal: true }; this.t.destroy(); render(); }
            else toast(t(m.code, m.card ? cb(m.card) : ''), 'warn');
          }
        },
        onClose: () => { if (!this.fatal) { this.status = { a: ['disconnected'] }; render(); } },
        onError: (a, fatal) => { if (!this.fatal) { this.status = { a, fatal }; if (fatal) this.fatal = true; render(); } },
      });
      this.t.start();
    }
    act(a) { if (!this.t.send({ t: 'act', a })) toast(t('notConnected'), 'warn'); }
    destroy() { if (this.t) this.t.destroy(); }
  }

  // =====================================================================
  //  畫面狀態
  // =====================================================================
  const S = {
    screen: 'home',      // home | hostSetup | join | practiceSetup | room
    mode: null,          // host | client | practice
    room: null,
    client: null,
    payload: null,
    ui: { sel: null, target: null, confirm: null },
    seen: { round: -1, id: 0 },
    setup: { hostPlays: true, inspector: false, boy: false, target: 5, bots: 3 },
    joinCode: CDNet.normCode(params.get('room') || ''),
  };
  if (S.joinCode) S.screen = 'join';
  const isHostSide = () => S.mode === 'host' || S.mode === 'practice';

  function sendAction(a) {
    if (isHostSide()) {
      const idx = S.payload && S.payload.room.you;
      if (idx == null) return;
      const r = S.room.act(idx, a);
      if (!r.ok) toast(t(r.error, r.card ? cb(r.card) : ''), 'warn');
    } else if (S.client) {
      S.client.act(a);
    }
  }

  function onPayload(p) {
    const prevP = S.payload;
    const prev = prevP && prevP.view;
    S.payload = p;
    const v = p.view;
    if (!v && prevP && !prevP.view && p.room.members.length > prevP.room.members.length) snd('join');
    if (v && prev && v.pending && prev.pending && v.pending.done.length > prev.pending.done.length) snd('ready', { vary: true });
    if (v) {
      // 新拿到的牌：在手牌上標示「新」，直到你下一次出牌／選牌
      if (prev && prev.hand && v.hand && prevP.room.round === p.room.round) {
        const old = new Set(prev.hand.map((c) => c.id));
        const added = v.hand.filter((c) => !old.has(c.id)).map((c) => c.id);
        if (added.length) S.newIds = new Set(added);
        else if (S.newIds) S.newIds = new Set([...S.newIds].filter((id) => v.hand.some((c) => c.id === id)));
      } else if (!prev || prevP.room.round !== p.room.round) {
        S.newIds = null;
      }
      if (S.ui.sel != null && !(v.hand || []).some((c) => c.id === S.ui.sel)) S.ui.sel = null;
      if (!v.pending) { S.liveDone = null; S.lastGiven = null; }
      if (prev && (prev.turn !== v.turn || prev.phase !== v.phase)) { S.ui.sel = null; S.ui.target = null; }
      if (p.room.round !== S.seen.round) S.seen = { round: p.room.round, id: 0 };
      const fresh = v.log.filter((e) => e.id > S.seen.id);
      if (fresh.length) S.seen.id = fresh[fresh.length - 1].id;
      // 剛加入／重新整理（prev 為空）時，不重播舊的出牌動畫（除非這局剛開始）
      if (prev || v.played.length === 0) Stage.push(buildScenes(fresh, v, p.room));
      if (v.me != null && v.phase === 'play' && v.turn === v.me && (!prev || prev.turn !== v.me || prev.phase !== 'play')) {
        S.scrollToLegal = true;   // 輪到你：把手牌捲到第一張能出的牌
        Stage.push([{ kind: 'turn', title: t('yourTurnTitle'), sub: t('yourTurnSub'), duration: 1400, buzz: true, sfx: [['turn', 0]] }]);
        if (!Stage.enabled()) { try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
      }
    } else {
      S.ui = { sel: null, target: null, confirm: null };
    }
    if (S.screen !== 'room') S.screen = 'room';
    render();
  }

  // ---------- 提示 / 彈窗 ----------
  function toast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    if (kind === 'warn') snd('error');
    el.textContent = text;
    $toasts.appendChild(el);
    while ($toasts.children.length > 2) $toasts.removeChild($toasts.firstChild);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, kind === 'private' ? 5000 : 3200);
  }
  function showModal(html) {
    $modal.innerHTML = `<div class="modal-box">${html}<button class="btn primary wide" data-close>${t('ok')}</button></div>`;
    $modal.classList.remove('hidden');
  }
  $modal.addEventListener('click', (e) => {
    if (e.target === $modal || e.target.closest('[data-close]')) { $modal.classList.add('hidden'); $modal.innerHTML = ''; }
  });



  // =====================================================================
  //  出牌「舞台」：每次出牌都用動畫演出來，讓大家跟得上發生了什麼
  // =====================================================================
  const SPEEDS = [
    { k: 'slow', m: 1.5 },
    { k: 'normal', m: 1 },
    { k: 'fast', m: 0.55 },
    { k: 'tap', m: 1, manual: true },   // 不自動換下一則，點一下才繼續
  ];
  /** 下一個節奏（舊版用 indexOf 比對物件，永遠找不到，所以一直跳回「慢」） */
  function nextSpeedKey() {
    const i = SPEEDS.findIndex((x) => x.k === speedInfo().k);
    return SPEEDS[(i + 1) % SPEEDS.length].k;
  }
  const DEFAULT_SPEED = 'tap';   // 預設「手動」：每則動畫點一下才繼續（在 ⏱ 選單換過的手機會記住自己的選擇）
  function speedInfo() {
    const k = store.get('cd-speed', DEFAULT_SPEED);
    const sp = SPEEDS.find((x) => x.k === k) || SPEEDS.find((x) => x.k === DEFAULT_SPEED);
    return Object.assign({ label: t('sp_' + sp.k) }, sp);
  }
  const $stage = document.getElementById('stage');
  const vibrate = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

  const Stage = {
    q: [], cur: null, t1: null, t2: null, revealed: false,
    enabled() { return !FAST && !!$stage; },
    busy() { return !!this.cur || this.q.length > 0; },
    push(list) {
      if (!this.enabled() || !list || !list.length) return;
      this.q.push(...list);
      if (!this.cur) this.next();
    },
    next() {
      clearTimeout(this.t1); clearTimeout(this.t2);
      if (this.riser) { try { this.riser.stop(); } catch (e) {} this.riser = null; }
      this.cur = this.q.shift() || null;
      if (!this.cur) { $stage.classList.add('hidden'); $stage.innerHTML = ''; render(); return; }
      const sc = this.cur, m = speedInfo().m;
      this.revealed = false;
      const dur = Math.round(sceneDuration(sc) * m);
      const manual = !!speedInfo().manual && sc.kind !== 'turn';
      $stage.innerHTML = sceneHTML(sc, dur, manual);
      $stage.classList.remove('hidden');
      if (sc.buzz) vibrate(60);
      sndSeq(sc.sfx);
      const revealAt = Math.round((sc.suspense || 1200) * m);
      // 懸疑音：讓它的最高點剛好落在揭曉的那一刻
      this.riser = sc.riser && window.CDSound ? CDSound.play('suspense', { delay: Math.max(0, revealAt - 980) }) : null;
      if (sc.reveal && sc.reveal.length) this.t2 = setTimeout(() => this.reveal(), revealAt);
      if (!manual) this.t1 = setTimeout(() => this.next(), dur);
    },
    reveal() {
      if (this.revealed || !this.cur) return;
      this.revealed = true;
      const box = $stage.querySelector('.stage-box');
      if (box) box.classList.add('revealed');
      if (this.riser) { try { this.riser.stop(); } catch (e) {} this.riser = null; }
      sndSeq(this.cur.sfxReveal);
      if (this.cur.reveal.some((r) => r.tone === 'win' || r.tone === 'lose')) vibrate([80, 60, 160]);
    },
    tap() {
      if (!this.cur) return;
      if (this.cur.reveal && this.cur.reveal.length && !this.revealed) {
        // 第一下：直接揭曉；第二下才換下一幕
        clearTimeout(this.t1); clearTimeout(this.t2);
        this.reveal();
        if (speedInfo().manual) return;   // 手動模式：揭曉後等你再點一下
        const rest = Math.round(2200 * speedInfo().m);
        const bar = $stage.querySelector('.bar i');
        if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = `grow ${rest}ms linear forwards`; }
        this.t1 = setTimeout(() => this.next(), rest);
      } else {
        this.next();
      }
    },
    skipAll() { this.q = []; if (this.riser) { try { this.riser.stop(); } catch (e) {} this.riser = null; } this.next(); },
    clear() {
      this.q = []; this.cur = null;
      clearTimeout(this.t1); clearTimeout(this.t2);
      if ($stage) { $stage.classList.add('hidden'); $stage.innerHTML = ''; }
    },
  };
  if ($stage) $stage.addEventListener('click', (e) => {
    const sp = e.target.closest('[data-speed]');
    if (sp) {   // 動畫播放中也能換節奏（不會跳到下一幕）
      store.set('cd-speed', nextSpeedKey());
      sp.textContent = '⏱ ' + speedInfo().label;
      return;
    }
    if (e.target.closest('[data-skip]')) Stage.skipAll(); else Stage.tap();
  });

  function sceneDuration(sc) {
    if (sc.duration) return sc.duration;
    return sc.reveal && sc.reveal.length ? 4300 : 2700;
  }

  /** 把新的遊戲紀錄整理成一幕一幕 */
  function buildScenes(fresh, v, R) {
    const me = v.me;
    const N = (i) => `<span class="nm ${i === me ? 'me' : ''}">${i === me ? t('you') : esc(v.names[i])}</span>`;
    // 句子中當受詞的「你」：英文用小寫 you
    const No = (i) => (i === me ? `<span class="nm me">${t('youObj')}</span>` : N(i));
    const chip = (i, role) => `<span class="who-chip ${role} ${i === me ? 'me' : ''}">${i === me ? t('you') : esc(v.names[i])}</span>`;
    const who = (a, tg) => chip(a, 'actor') + (tg != null ? ` <span class="who-arrow">➜</span> ${chip(tg, 'target')}` : '');
    const out = [];
    let cur = null;
    let pend = [];

    for (const e of fresh) {
      const d = e.data || {};
      if (e.private) {
        const part = { text: '🔒 ' + esc(I.logText(e.m, v.names)), cards: [], d };
        const rumor = /^rumor/.test(e.m.k);
        if (d.kind === 'got') Object.assign(part, { text: t('gotFrom', N(d.from), rumor), cards: [d.type], mini: true });
        else if (d.kind === 'gave') Object.assign(part, { text: t('gaveTo', N(d.to), rumor), cards: [d.type], mini: true });
        else if (d.kind === 'trade') Object.assign(part, { text: t('tradeMine'), cards: [d.gave, d.got], arrow: true });
        else if (d.kind === 'witness') Object.assign(part, { text: t('witnessHand', N(d.target)), cards: d.cards });
        else if (d.kind === 'boy') part.tone = 'secret';
        if (cur && cur.acceptPrivate) (cur.reveal = cur.reveal || []).push(part);
        else pend.push(part);
        continue;
      }
      if (d.kind === 'play') {
        const ty = d.type;
        const noEffect = !!d.noEffect;
        cur = { kind: 'play', type: ty, who: who(d.seat, d.target), title: esc(t('sPlays', cb(ty))), note: ctext(ty), acceptPrivate: ty === 'witness' };
        if (noEffect) { cur.sub = t('sNoEffect'); cur.acceptPrivate = false; cur.noEffect = true; }
        else switch (ty) {
          case 'first': cur.sub = t('sFirst'); break;
          case 'accomplice': cur.sub = t('sAccomplice', N(d.seat)); break;
          case 'witness': cur.sub = t('sWitness', No(d.target), d.target === me); break;
          case 'rumor': cur.sub = t('sRumor'); break;
          case 'exchange': cur.sub = t('sExchange'); break;
          case 'trade': cur.sub = t('sTrade', No(d.target)); break;
          case 'inspector': cur.sub = t('sInspector', No(d.target)); break;
          case 'culprit':
            cur.title = t('sCulpritTitle');
            cur.flip = true; cur.note = '';
            cur.reveal = [{ text: esc(t('sCulpritReveal', cb('culprit'))), tone: 'lose' }];
            cur.suspense = 1500; cur.duration = 3600;
            break;
        }
        out.push(cur);
      } else if (d.kind === 'detective') {
        cur = {
          kind: 'detective', type: 'detective', who: who(d.seat, d.target), title: esc(t('sPlays', cb('detective'))), note: ctext('detective'),
          sub: d.target === me ? t('sAskYou') : t('sAsk', esc(v.names[d.target])),
          reveal: [d.caught ? { text: t('sCaught', No(d.target)), tone: 'win' } : { text: t('sNotMe', N(d.target)), tone: 'calm' }],
          suspense: 1700, duration: 4400,
        };
        out.push(cur);
      } else if (d.kind === 'dog') {
        const caught = d.type === 'culprit';
        cur = {
          kind: 'dog', type: 'dog', who: who(d.seat, d.target), title: esc(t('sDogTitle', cb('dog'))), sub: t('sDogSub', No(d.target), d.target === me), note: ctext('dog'),
          reveal: [{ text: esc(caught ? t('sDogCaught', cb('culprit')) : t('sDogMiss', cb(d.type))), cards: [d.type], flip: true, tone: caught ? 'win' : 'calm' }],
          suspense: 1700, duration: 4600,
        };
        if (!caught) cur.reveal.push({ text: t('sDogNow', No(d.target)) });
        out.push(cur);
      } else if (d.kind === 'info' && d.move) {
        // 牌在玩家之間移動：畫一張圓桌，讓牌飛過去
        const mineGave = pend.find((x) => x.d && (x.d.kind === 'gave' || x.d.kind === 'trade'));
        const mineGot = pend.find((x) => x.d && (x.d.kind === 'got' || x.d.kind === 'trade'));
        const a = d.moves[0] ? d.moves[0][0] : null, bb = d.moves[0] ? d.moves[0][1] : null;
        out.push({
          kind: 'move', move: d.moves.length ? d.move : 'none', moves: d.moves,
          title: { exchange: t('mvExchange'), rumor: t('mvRumor'), trade: t('mvTrade') }[d.move],
          sub: { exchange: t('mvSubExchange'), rumor: t('mvSubRumor'), trade: a != null ? t('mvSubTrade', N(a), No(bb)) : '' }[d.move],
          table: { n: v.n, me: v.me, names: v.names.slice() },
          myGave: mineGave ? (mineGave.d.kind === 'trade' ? mineGave.d.gave : mineGave.d.type) : null,
          myGot: mineGot ? (mineGot.d.kind === 'trade' ? mineGot.d.got : mineGot.d.type) : null,
          reveal: pend.length ? pend : null,
          suspense: 2100 + d.moves.length * 90, duration: pend.length ? 5600 : 3600,
        });
        pend = [];
        cur = null;
      } else if (d.kind === 'info') {
        const isEx = e.m.k === 'exDone';
        out.push({ kind: 'info', type: isEx ? 'exchange' : 'trade', title: isEx ? t('exDoneTitle') : esc(I.logText(e.m, v.names)), reveal: pend.length ? pend : null, suspense: 600, duration: pend.length ? 4200 : 2000 });
        pend = [];
        cur = null;
      } else if (d.kind === 'end') {
        const r = v.result;
        out.push({
          kind: 'end', type: r.kind === 'culprit' && r.inspector == null ? 'culprit' : (r.kind === 'dog' ? 'dog' : r.kind === 'detective' ? 'detective' : 'inspector'),
          title: t('endTitle'), sub: I.headline(r, (i) => esc(v.names[i])),
          sub2: me != null ? t('endYou', r.points[me]) : '',
          duration: 4600,
        });
        cur = null;
      } else if (e.id === 1) {
        const starter = v.played.length ? v.played[0].seat : v.turn;
        cur = { kind: 'start', type: 'first', title: t('startTitle', R.round), sub: t('startSub', N(starter)), acceptPrivate: true, duration: 2600 };
        out.push(cur);
      } else if (cur && cur.kind === 'start') {
        cur.sub2 = esc(I.logText(e.m, v.names));
      }
    }
    if (pend.length) out.push({ kind: 'info', title: t('onlyYou'), reveal: pend, suspense: 500, duration: 3800 });
    // 有私人資訊的一般出牌：多留一點時間看
    out.forEach((sc) => { if (sc.kind === 'start' && sc.reveal) { sc.duration = 4800; sc.suspense = 1200; } });
    out.forEach((sc) => attachSfx(sc, v, R));
    return out;
  }

  /** 每一幕要配的音效：sfx＝出場時，sfxReveal＝揭曉時；[代號, 延遲毫秒, 音量, 音高微變] */
  function attachSfx(sc, v, R) {
    const me = v.me;
    const cardIn = [['whoosh', 0, 0.55], ['play', 160, 1, true]];
    switch (sc.kind) {
      case 'start':
        sc.sfx = [['start', 0]];
        if (sc.reveal) sc.sfxReveal = [['peek', 0]];
        break;
      case 'turn':
        sc.sfx = [['turn', 0]];
        break;
      case 'play': {
        const extra = {
          first: ['stamp', 650, 0.7], accomplice: ['sneak', 600], inspector: ['stamp', 650],
          witness: ['peek', 650], rumor: ['rumor', 600], exchange: ['swish', 600, 0.8], trade: ['swish', 600, 0.8],
        }[sc.type];
        sc.sfx = cardIn.concat(extra && !sc.noEffect ? [extra] : []);
        if (sc.type === 'culprit') { sc.riser = true; sc.sfxReveal = [['flipslow', 0], ['hit', 380]]; }
        else if (sc.reveal) sc.sfxReveal = [['flip', 0, 0.8]];
        break;
      }
      case 'detective':
        sc.sfx = cardIn; sc.riser = true;
        sc.sfxReveal = sc.reveal[0].tone === 'win' ? [['hit', 0], ['win', 420]] : [['miss', 0]];
        break;
      case 'dog': {
        const caught = sc.reveal[0].tone === 'win';
        sc.sfx = cardIn.concat([['whoosh', 650, 0.9], ['dog', 700]]);   // dog＝選用的狗叫聲 sounds/dog.mp3
        sc.riser = true;
        sc.sfxReveal = [['flip', 150]].concat(caught ? [['hit', 450], ['win', 850]] : [['miss', 650]]);
        break;
      }
      case 'move':
        // 每張牌飛出去的「刷」聲、落地的「啪」聲，和動畫時間對齊
        sc.sfx = sc.moves.slice(0, 8).flatMap((mv, k) => [['play', 750 + k * 90, 0.55, true], ['select', 1800 + k * 90, 0.5, true]]);
        if (sc.reveal) sc.sfxReveal = [['receive', 0]];
        break;
      case 'info':
        sc.sfx = sc.reveal ? [['receive', 0, 0.8]] : [['select', 0, 0.6]];
        if (sc.reveal) sc.sfxReveal = [['receive', 0]];
        break;
      case 'end': {
        const r = v.result;
        const p = me != null ? r.points[me] : 1;
        const mine = p >= 2 ? 'win' : p === 1 ? 'good' : 'lose';
        sc.sfx = r.kind === 'culprit' && r.inspector == null ? [['escape', 0], [mine, 1300]] : [[mine, 250]];
        if (R && R.matchOver) sc.sfx.push(['popper', 1500], ['champion', 1700]);
        break;
      }
    }
  }

  /** 圓桌：你在最下面，順時鐘（往左手邊）排其他人；牌從一個人飛到另一個人 */
  function seatPos(n, base, seat, rad) {
    const r = (seat - base + n) % n;
    const a = (90 + (r * 360) / n) * Math.PI / 180;
    return { x: +(50 + rad * Math.cos(a)).toFixed(2), y: +(50 + rad * Math.sin(a)).toFixed(2) };
  }

  /** 選牌期間的圓桌：還沒選的人，牌的「虛影」一直往要傳去的方向飄；選好的人面前放一張蓋著的牌 */
  function liveTableHTML(v) {
    const p = v.pending, n = v.n, base = v.me == null ? 0 : v.me;
    const pos = (s, r) => seatPos(n, base, s, r);
    const moves = p.type === 'exchange' ? p.need.map((s) => [s, (s + 1) % n]) : [[p.by, p.target], [p.target, p.by]];
    const prevDone = S.liveDone || new Set();
    const chips = v.names.map((nm, i) => {
      const q = pos(i, 40);
      const inv = p.need.includes(i), done = p.done.includes(i);
      return `<div class="tchip ${i === v.me ? 'me' : ''} ${inv ? (done ? 'done' : 'waiting') : 'idle'}" style="left:${q.x}%;top:${q.y}%">${i === v.me ? t('you') : esc(nm)}${inv ? (done ? ' ✓' : '') : ''}</div>`;
    }).join('');
    const items = moves.map(([f, to], k) => {
      const a = pos(f, 23), b = pos(to, 23);
      if (p.done.includes(f)) {
        const mine = f === v.me && S.lastGiven ? cardHTML(S.lastGiven, { cls: 'flyc' }) : backHTML('flyc');
        return `<div class="ready ${prevDone.has(f) ? '' : 'pop'}" style="left:${a.x}%;top:${a.y}%">${mine}</div>`;
      }
      return `<div class="ghost-card" style="--x0:${a.x}%;--y0:${a.y}%;--x1:${b.x}%;--y1:${b.y}%;animation-delay:${(k % 4) * 260}ms">${backHTML('flyc')}</div>`;
    }).join('');
    S.liveDone = new Set(p.done);
    return `<div class="table-ring live"><div class="table-felt"><span class="table-dir">${p.type === 'trade' ? '⇄' : '↻'}</span><small>${t('tReady', p.done.length, p.need.length)}</small></div>${chips}${items}</div>`;
  }

  function tableHTML(sc) {
    const T = sc.table;
    const base = T.me == null ? 0 : T.me;
    const pos = (seat, rad) => seatPos(T.n, base, seat, rad || 40);
    const chips = T.names.map((nm, i) => {
      const p = pos(i);
      const involved = sc.moves.some(([f, to]) => f === i || to === i);
      return `<div class="tchip ${i === T.me ? 'me' : ''} ${involved ? 'inv' : ''}" style="left:${p.x}%;top:${p.y}%">${i === T.me ? t('you') : esc(nm)}</div>`;
    }).join('');
    const flies = sc.moves.map(([f, to], k) => {
      let type = null;
      if (T.me != null && f === T.me) type = sc.myGave;
      if (T.me != null && to === T.me) type = sc.myGot;
      const p0 = pos(f, 22), p1 = pos(to, 22);   // 牌在內圈飛，不會擋住名字
      const delay = 500 + k * 90;
      // 交易：兩張牌走不同弧線，擦身而過；其他：稍微往桌子中間彎
      const dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1;
      const bend = sc.move === 'trade' ? 40 : -18;
      const bx = (-dy / len) * bend, by = (dx / len) * bend;
      return `<div class="fly ${type ? 'mine' : ''}" style="--x0:${p0.x}%;--y0:${p0.y}%;--x1:${p1.x}%;--y1:${p1.y}%;--bx:${bx.toFixed(1)}px;--by:${by.toFixed(1)}px;animation-delay:${delay}ms">${type ? cardHTML(type, { cls: 'flyc' }) : backHTML('flyc')}</div>`;
    }).join('');
    const center = sc.move === 'trade' ? '⇄' : sc.move === 'none' ? '—' : '↻';
    // ↻ 在螢幕上是順時鐘；你坐在最下面，左手邊（下一位）在畫面左側
    return `<div class="table-ring"><div class="table-felt"><span class="table-dir">${center}</span><small>${sc.move === 'trade' ? t('tSwap') : t('tClockwise')}</small></div>${chips}${flies}</div>`;
  }

  function sceneHTML(sc, dur, manual) {
    const hasRv = sc.reveal && sc.reveal.length;
    const card = sc.kind === 'move' ? tableHTML(sc) : sc.type ? (sc.flip ? flipHTML(sc.type, 'stage') : cardHTML(sc.type, { cls: 'stage' })) : '';
    const cols = hasRv && sc.reveal.length > 1 && sc.reveal.every((r) => r.mini);
    const rv = hasRv ? `<div class="stage-wait"><i></i><i></i><i></i></div><div class="stage-reveal ${cols ? 'cols' : ''}">${sc.reveal.map((r) => `
        <div class="rv ${r.tone || ''}"><div class="rv-text">${r.text}</div>${r.cards && r.cards.length
          ? `<div class="rv-cards">${r.cards.map((ty, k) => (r.arrow && k === 1 ? '<span class="rv-arrow">➜</span>' : '') + (r.flip ? flipHTML(ty, 'rv') : cardHTML(ty, { cls: 'rv' }))).join('')}</div>` : ''}</div>`).join('')}</div>` : '';
    const rvCards = hasRv && sc.reveal.some((r) => r.cards && r.cards.length);
    return `<div class="stage-box kind-${sc.kind} ${hasRv ? 'has-reveal' : ''} ${rvCards ? 'has-rv-cards' : ''}">
      ${sc.who ? `<div class="stage-who">${sc.who}</div>` : ''}
      ${card ? `<div class="stage-card">${card}</div>` : ''}
      <div class="stage-title">${sc.title}</div>
      ${sc.sub ? `<div class="stage-sub">${sc.sub}</div>` : ''}
      ${sc.sub2 ? `<div class="stage-sub small">${sc.sub2}</div>` : ''}
      ${sc.note ? `<div class="stage-note">📝 ${esc(sc.note)}</div>` : ''}
      ${rv}
      <div class="stage-foot ${manual ? 'manual' : ''}">${manual ? '' : `<div class="bar"><i style="animation-duration:${dur}ms"></i></div>`}
        <div class="stage-hint"><span class="${manual ? 'tap-next' : ''}">${manual ? t('tapNext') : t('tapContinue')}</span><span class="stage-btns"><button class="btn tiny ghost" data-speed>⏱ ${speedInfo().label}</button><button class="btn tiny ghost" data-skip>${t('skipAll')}</button></span></div></div>
    </div>`;
  }

  // =====================================================================
  //  卡牌 HTML
  // =====================================================================
  // 卡面圖片：有密碼鎖時用解密後的圖片（lock.js），否則用 cards/<種類>.png；圖片載入失敗時會顯示文字版卡面
  const cardSrc = (type) => (window.CD_CARD_URL && window.CD_CARD_URL[type]) || `cards/${type}.png`;
  function cardHTML(type, o) {
    o = o || {};
    const c = CARD_INFO[type];
    const nm = esc(cname(type));
    // 英文模式：卡圖上的中文卡名下面，加一條英文卡名
    const en = I.getLang() === 'en' ? `<span class="card-en">${nm}</span>` : '';
    return `<div class="card img ${o.cls || ''}" style="--c:${c.color}" ${o.attrs || ''}>
      <div class="card-name">${nm}</div><div class="card-icon">${c.icon}</div>
      <img src="${cardSrc(type)}" alt="${nm}" draggable="false">${en}</div>`;
  }
  // 牌背（神犬盲抽、犯人翻牌用）
  function backHTML(cls, attrs) {
    return `<div class="card back ${cls || ''}" ${attrs || ''}><div class="card-icon">?</div></div>`;
  }
  function flipHTML(type, cls) {
    return `<div class="flipper ${cls}"><div class="face f-back">${backHTML(cls)}</div><div class="face f-front">${cardHTML(type, { cls })}</div></div>`;
  }
  document.addEventListener('error', (e) => {
    const el = e.target;
    if (el && el.tagName === 'IMG' && el.closest('.card')) el.remove();
  }, true);
  // 預先載入卡圖，動畫時不會閃
  const preloadCards = () => Object.keys(CARD_INFO).forEach((ty) => { const im = new Image(); im.src = cardSrc(ty); });

  // =====================================================================
  //  各個畫面
  // =====================================================================
  function homeHTML() {
    const name = esc(store.get('cd-name', ''));
    const saved = store.get('cd-host-room', null);
    const lastRoom = roomStore.get();
    const fresh = (x) => x && Date.now() - (x.savedAt || x.at || 0) < 6 * 3600 * 1000;
    return `
    <div class="home">
      <div class="home-lang"><button class="btn tiny ghost" data-act="sound">${window.CDSound && CDSound.isEnabled() ? '🔊' : '🔇'}</button> <button class="btn tiny ghost" data-act="lang">🌐 ${t('langBtn')}</button></div>
      <div class="logo">🕺</div>
      <h1>${t('appTitle')}</h1>
      <p class="sub">${t('appSub')}</p>
      <label class="field"><span>${t('nickname')}</span><input id="name" maxlength="12" placeholder="${t('nickPh')}" value="${name}"></label>
      ${window.CD_PRACTICE_ONLY ? `
      <button class="btn primary wide" data-act="goPractice">${t('btnPractice')}</button>
      <p class="hint">${t('previewOnly')}</p>` : `
      <button class="btn primary wide" data-act="goHost">${t('btnHost')}</button>
      <button class="btn wide" data-act="goJoin">${t('btnJoin')}</button>
      <button class="btn wide" data-act="goPractice">${t('btnPractice')}</button>`}
      <button class="btn ghost wide" data-act="rules">${t('btnRules')}</button>
      ${fresh(saved) && !window.CD_PRACTICE_ONLY ? `<button class="btn ghost wide" data-act="resumeHost">${t('resumeHost', esc(saved.code))}</button>` : ''}
      ${fresh(lastRoom) && !window.CD_PRACTICE_ONLY ? `<button class="btn ghost wide" data-act="rejoin">${t('rejoin', esc(lastRoom.code))}</button>` : ''}
      <p class="foot">${t('homeFoot')}</p>
    </div>`;
  }

  function toggle(key, label, on, hint, act) {
    return `<button class="toggle ${on ? 'on' : ''}" data-act="${act || 'setup'}" data-k="${key}"><span class="knob"></span><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span></button>`;
  }
  function targetPicker(val, act) {
    return `<div class="seg">${[5, 10].map((pt) => `<button class="${val === pt ? 'on' : ''}" data-act="${act}" data-v="${pt}">${t('targetOpt', pt)}</button>`).join('')}</div>`;
  }

  function hostSetupHTML() {
    const s = S.setup;
    return `<div class="page">
      <div class="page-top"><button class="back" data-act="home">${t('back')}</button><button class="btn tiny ghost" data-act="lang">🌐 ${t('langBtn')}</button></div>
      <h2>${t('hostTitle')}</h2>
      ${toggle('hostPlays', t('hostPlays'), s.hostPlays, t('hostPlaysHint'))}
      <h3>${t('expansionsRec')}</h3>
      ${toggle('inspector', t('useInspector'), s.inspector, t('replaceDog'))}
      ${toggle('boy', t('useBoy'), s.boy, t('replaceWitness'))}
      <h3>${t('winScore')}</h3>
      ${targetPicker(s.target, 'setupTarget')}
      <button class="btn primary wide" data-act="createRoom">${t('createRoom')}</button>
    </div>`;
  }

  function joinHTML() {
    return `<div class="page">
      <div class="page-top"><button class="back" data-act="home">${t('back')}</button><button class="btn tiny ghost" data-act="lang">🌐 ${t('langBtn')}</button></div>
      <h2>${t('joinTitle')}</h2>
      <label class="field"><span>${t('nickname')}</span><input id="name" maxlength="12" placeholder="${t('nickPh')}" value="${esc(store.get('cd-name', ''))}"></label>
      <label class="field"><span>${t('codeLabel')}</span><input id="code" class="code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="ABCD" value="${esc(S.joinCode)}"></label>
      <button class="btn primary wide" data-act="doJoin">${t('joinBtn')}</button>
    </div>`;
  }

  function practiceSetupHTML() {
    const s = S.setup;
    return `<div class="page">
      <div class="page-top"><button class="back" data-act="home">${t('back')}</button><button class="btn tiny ghost" data-act="lang">🌐 ${t('langBtn')}</button></div>
      <h2>${t('practiceTitle')}</h2>
      <p class="hint">${t('practiceHint')}</p>
      <h3>${t('botCount')}</h3>
      <div class="seg">${[2, 3, 4, 5, 6, 7].map((k) => `<button class="${s.bots === k ? 'on' : ''}" data-act="setBots" data-v="${k}">${k}</button>`).join('')}</div>
      <p class="hint">${t('totalPlayers', s.bots + 1)}</p>
      <h3>${t('expansions')}</h3>
      ${toggle('inspector', t('useInspector'), s.inspector, t('replaceDog'))}
      ${toggle('boy', t('useBoy'), s.boy, t('replaceWitness'))}
      <h3>${t('winScore')}</h3>
      ${targetPicker(s.target, 'setupTarget')}
      <button class="btn primary wide" data-act="startPractice">${t('start')}</button>
    </div>`;
  }

  function speedMenuHTML() {
    const cur = speedInfo().k;
    return `<div class="panel speed-menu"><div class="menu-title">⏱ ${t('speedTitle')}</div>
      ${SPEEDS.map((x) => `<button class="speed-opt ${x.k === cur ? 'on' : ''}" data-act="setSpeed" data-k="${x.k}"><b>${t('sp_' + x.k)}</b><small>${t('sp_' + x.k + '_d')}</small></button>`).join('')}
      <button class="btn tiny ghost" data-act="closeMenu">${t('close')}</button></div>`;
  }

  function topbarHTML(R) {
    const status = stx(isHostSide() ? R.status : (S.client && S.client.status));
    const label = R.practice ? t('practiceLabel') : t('roomLabel', esc(R.code));
    return `<div class="topbar">
      <div>${label}${R.round ? ` · ${t('roundN', R.round)}` : ''} · ${t('firstTo', R.target)}</div>
      <div class="tb-btns"><button class="btn tiny ghost" data-act="lang">${I.getLang() === 'en' ? '中' : 'EN'}</button><button class="btn tiny ghost" data-act="sound" aria-label="sound">${window.CDSound && CDSound.isEnabled() ? '🔊' : '🔇'}</button><button class="btn tiny ghost ${S.ui.menu === 'speed' ? 'on' : ''}" data-act="speed">⏱ ${speedInfo().label}</button><button class="btn tiny ghost" data-act="rules">${t('rulesBtn')}</button>${S.ui.confirm === 'leave'
        ? `<button class="btn tiny danger" data-act="leaveYes">${t('leaveYes')}</button><button class="btn tiny" data-act="cancelConfirm">${t('cancel')}</button>`
        : `<button class="btn tiny ghost" data-act="leave">${t('leave')}</button>`}</div>
    </div>${S.ui.menu === 'speed' ? speedMenuHTML() : ''}${status ? `<div class="netstatus">${esc(status)}</div>` : ''}`;
  }

  function lobbyHTML(P) {
    const R = P.room;
    const host = isHostSide();
    const link = joinLink(R.code);
    let qr = '';
    if (host && typeof qrcode !== 'undefined') {
      try { const q = qrcode(0, 'M'); q.addData(link); q.make(); qr = `<img class="qr" alt="QR code" src="${q.createDataURL(5, 2)}">`; } catch (e) {}
    }
    const n = R.members.length;
    const list = R.members.map((m, i) => `
      <li class="${m.online ? '' : 'offline'}">
        <span class="no">${i + 1}</span>
        <span class="nm">${esc(m.name)}${m.kind === 'local' ? ` <small>${t('hostTag')}</small>` : ''}${i === R.you ? ` <small>${t('youTag')}</small>` : ''}${m.online ? '' : ` <small>${t('offline')}</small>`}</span>
        ${host ? `<span class="ops">
          <button data-act="move" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button data-act="move" data-i="${i}" data-d="1" ${i === n - 1 ? 'disabled' : ''}>↓</button>
          ${m.kind !== 'local' ? `<button data-act="kick" data-i="${i}">✕</button>` : ''}
        </span>` : ''}
      </li>`).join('');
    const st = R.settings;
    return `<div class="page">
      ${host ? `<div class="joinbox">
          <div>${t('joinPrompt')}</div>
          <div class="bigcode">${esc(R.code)}</div>
          ${qr}
          <div class="linkrow"><input readonly value="${esc(link)}"><button class="btn tiny" data-act="copyLink">${t('copyLink')}</button></div>
        </div>` : `<div class="joinbox"><div>${t('joined')}</div><div class="bigcode">${esc(R.code)}</div><div class="hint">${t('waitHost')}</div></div>`}
      <h3>${t('playersTitle', n)}</h3>
      <p class="hint">${t('seatHint')}</p>
      <ol class="members">${list || `<li class="hint">${t('noOne')}</li>`}</ol>
      ${host ? `<div class="row">
          <button class="btn small" data-act="addBot" ${n >= 8 ? 'disabled' : ''}>${t('addBot')}</button>
          <button class="btn small" data-act="shuffleSeats" ${n < 2 ? 'disabled' : ''}>${t('shuffleSeats')}</button>
        </div>
        <h3>${t('settings')}</h3>
        ${toggle('inspector', t('useInspector'), st.inspector, t('replaceDog'), 'roomSetting')}
        ${toggle('boy', t('useBoy'), st.boy, t('replaceWitness'), 'roomSetting')}
        ${targetPicker(st.target, 'roomTarget')}
        ${R.matchOver ? `<p class="hint">${t('matchReset')}</p>` : (R.round ? `<p class="hint">${t('roundsSoFar', R.round)}</p>` : '')}
        <button class="btn primary wide" data-act="startRound" ${n < 3 ? 'disabled' : ''}>${n < 3 ? t('needMore', 3 - n) : t('startGame')}</button>`
      : `<p class="hint">${t('settingsLine', st.inspector, st.boy, st.target)}</p>`}
    </div>`;
  }

  function seatsHTML(v, R) {
    const me = v.me;
    const chips = v.names.map((nm, i) => {
      const m = R.members[i] || {};
      const cls = ['seat'];
      if (i === v.turn && v.phase === 'play') cls.push('turn');
      if (i === me) cls.push('me');
      if (v.counts[i] === 0) cls.push('empty');
      if (!m.online) cls.push('offline');
      const b = [];
      if (v.accomplice[i]) b.push(`<span class="bdg acc">${t('bAccomplice')}</span>`);
      if (v.inspector && v.inspector.target === i) b.push(`<span class="bdg insp">${t('bWatched')}</span>`);
      if (v.inspectorHolder === i) b.push(`<span class="bdg">${t('bHoldsInsp')}</span>`);
      if (v.pending && v.pending.need.includes(i)) b.push(v.pending.done.includes(i) ? `<span class="bdg ok">${t('bChosen')}</span>` : `<span class="bdg wait">${t('bChoosing')}</span>`);
      if (!m.online) b.push(`<span class="bdg off">${m.autopilot ? t('bAuto') : t('offline')}</span>`);
      let rel = '';
      if (me != null) {
        if (i === me) rel = t('relYou');
        else if (i === (me + 1) % v.n) rel = t('relLeft');
        else if (i === (me - 1 + v.n) % v.n) rel = t('relRight');
      }
      return `<div class="${cls.join(' ')}">
        <div class="seat-name">${esc(nm)}</div>
        <div class="seat-rel">${rel || '&nbsp;'}</div>
        <div class="seat-cards">${'<i></i>'.repeat(v.counts[i]) || `<span class="none">${t('noCards')}</span>`}</div>
        <div class="seat-badges">${b.join('')}</div>
        <div class="seat-score">${t('pts', m.total || 0)}</div>
      </div>`;
    });
    return `<div class="seats-title">${t('turnOrder')}</div><div class="seats">${chips.join('<div class="arrow">➜</div>')}<div class="arrow loop">↩︎</div></div>`;
  }

  function statusHTML(v, R) {
    const me = v.me;
    const nm = (i) => `<b>${esc(v.names[i])}</b>`;
    if (v.phase === 'ended') return `<div class="status end">🎬 ${I.headline(v.result, (i) => esc(v.names[i]))}</div>`;
    if (v.phase === 'choose') {
      const p = v.pending;
      const left = p.need.filter((s) => !p.done.includes(s));
      if (p.mine) return '';
      const line = !left.length ? '' : p.type === 'exchange'
        ? t('waitEx', left.map(nm).join(t('listSep')))
        : t('waitTrade', nm(p.by), nm(p.target), left.map(nm).join(t('listSep')));
      return `<div class="status live-status">${line}${liveTableHTML(v)}</div>`;
    }
    if (v.turn === me) return '';
    const m = R && R.members[v.turn];
    if (m && (m.kind === 'bot' || m.autopilot)) return `<div class="status thinking">${t('thinking', nm(v.turn))}<span class="dots"><i>.</i><i>.</i><i>.</i></span></div>`;
    return `<div class="status">${t('turnOf', nm(v.turn), !v.firstPlayed)}</div>`;
  }

  function lastPlayedHTML(v) {
    const last = v.played[v.played.length - 1];
    if (!last) return '';
    return `<div class="lastplay">${cardHTML(last.type, { cls: 'mini' })}<div><small>${t('lastPlayed')}</small><div>${esc(v.names[last.seat])}${last.target != null ? ` ➜ ${esc(v.names[last.target])}` : ''}</div></div>
      <div class="pile">${t('playedN', v.played.length)} <button class="btn tiny ghost" data-act="showPile">${t('viewLog')}</button></div></div>`;
  }

  function chooseTarget(v) {
    const p = v.pending;
    return p.type === 'exchange' ? (v.me + 1) % v.n : (v.me === p.by ? p.target : p.by);
  }

  /** 手牌上方的提示（輪到你／要選牌） */
  function promptHTML(v) {
    if (v.me == null || v.phase === 'ended') return '';
    if (Stage.busy()) return `<div class="panel prompt-panel"><div class="hint">${t('playing')}</div></div>`;
    if (v.phase === 'choose' && v.pending && v.pending.mine) {
      const p = v.pending;
      const to = chooseTarget(v);
      const sel = S.ui.sel != null ? v.hand.find((c) => c.id === S.ui.sel) : null;
      const rider = sel ? cardHTML(sel.type, { cls: 'pc' }) : backHTML('pc');
      return `<div class="panel prompt-panel glow">
        <div class="prompt">${t('chooseLine', p.type === 'exchange' ? t('chooseEx') : t('chooseTrade'), `<span class="nm big">${esc(v.names[to])}</span>`)}${p.type === 'exchange' ? `<small>${t('leftNext')}</small>` : ''}</div>
        <div class="pass-line ${p.type}"><span class="pchip me">${t('you')}</span><span class="pass-track"><i class="pass-card">${rider}</i>${p.type === 'trade' ? `<i class="pass-card back-way">${backHTML('pc')}</i>` : ''}</span><span class="pchip to">${esc(v.names[to])}</span></div>
        <div class="hint">${sel ? t('confirmBelow') : t('tapToChoose')}</div></div>`;
    }
    if (v.phase === 'play' && v.turn === v.me && S.ui.sel == null) {
      return `<div class="panel prompt-panel glow"><div class="prompt">${t('yourTurnTap')}</div></div>`;
    }
    return '';
  }

  /** 手牌下方：選好牌之後的目標與按鈕 */
  function actionHTML(v) {
    if (v.me == null || v.phase === 'ended' || Stage.busy()) return '';
    const sel = S.ui.sel;
    const card = sel != null ? v.hand.find((c) => c.id === sel) : null;
    if (!card) return '';
    const info = CARD_INFO[card.type];
    const cbr = esc(cb(card.type));
    // 情報交換 / 交易：選牌
    if (v.phase === 'choose' && v.pending && v.pending.mine) {
      const to = chooseTarget(v);
      return `<div class="panel action glow"><button class="btn primary wide" data-act="choose">${t('giveBtn', cbr, esc(v.names[to]))}</button></div>`;
    }
    if (!(v.phase === 'play' && v.turn === v.me)) return '';
    let body = `<div class="sel-line">${t('selected')}<b>${info.icon} ${esc(cname(card.type))}</b> <button class="btn tiny ghost" data-act="deselect">${t('cancel')}</button></div>`;
    const o = v.options[sel];
    if (!o) body += `<div class="warn">${esc(t(v.whyNot[sel], cb(card.type)))}</div>`;
    else if (o.noEffect) body += `<button class="btn primary wide" data-act="play">${t('playNoEffect')}</button>`;
    else if (o.targets) {
      body += `<div class="prompt-sm">${t('chooseTarget')}</div><div class="targets">${o.targets.map((tg) => `<button class="btn tgt ${S.ui.target === tg ? 'on' : ''}" data-act="target" data-t="${tg}">${esc(v.names[tg])}<small>${t('nCards', v.counts[tg])}</small></button>`).join('')}</div>`;
      if (S.ui.target != null && o.targets.includes(S.ui.target)) {
        if (o.pickSlot) {
          body += `<div class="prompt-sm">${t('dogPick', esc(v.names[S.ui.target]))}</div><div class="slots hand fit" style="--n:${v.counts[S.ui.target]}">${Array.from({ length: v.counts[S.ui.target] }, (_, k) => backHTML('xl', `data-act="slot" data-s="${k}"`)).join('')}</div>`;
        } else {
          body += `<button class="btn primary wide" data-act="play">${t('playOn', esc(v.names[S.ui.target]), cbr)}</button>`;
        }
      }
    } else body += `<button class="btn primary wide" data-act="play">${t('playCard', cbr)}</button>`;
    return `<div class="panel action glow">${body}</div>`;
  }

  function handHTML(v) {
    if (v.me == null) return '';
    const myTurn = v.phase === 'play' && v.turn === v.me;
    const choosing = v.phase === 'choose' && v.pending && v.pending.mine;
    const selType = S.ui.sel != null ? (v.hand.find((c) => c.id === S.ui.sel) || {}).type : null;
    const cards = v.hand.map((c) => {
      const cls = ['hand-item'];
      if (S.ui.sel === c.id) cls.push('sel');
      if (myTurn) cls.push(v.options[c.id] ? 'legal' : 'dim');
      if (choosing) cls.push('legal');
      if (S.newIds && S.newIds.has(c.id)) cls.push('new');
      return `<div class="${cls.join(' ')}" data-act="card" data-id="${c.id}" data-new="${t('newBadge')}">${cardHTML(c.type, { cls: 'xl' })}</div>`;
    }).join('');
    // 卡片說明：放在卡片外面，同種類的牌只列一次
    const types = [...new Set(v.hand.map((c) => c.type))];
    const notes = types.map((ty) => {
      const info = CARD_INFO[ty];
      return `<div class="note-line ${ty === selType ? 'on' : ''}"><b>${info.icon} ${esc(cname(ty))}</b><span>${esc(ctext(ty))}</span></div>`;
    }).join('');
    return `<div class="hand-wrap"><div class="hand-title">${t('yourHand', v.hand.length)}${v.hand.some((c) => c.type === 'culprit') ? `<span class="you-culprit">${t('youCulprit')}</span>` : ''}</div>
      ${cards ? `<div class="hand fit" style="--n:${v.hand.length}">${cards}</div><div class="card-notes">${notes}</div>` : `<div class="hint">${t('noHand')}</div>`}</div>`;
  }

  function logHTML(v) {
    const line = (e) => (e.m && e.m.k === 'end' && v.result ? I.headline(v.result, (i) => v.names[i]) : I.logText(e.m, v.names));
    const items = v.log.slice().reverse().slice(0, 40).map((e) => `<li class="${e.private ? 'priv' : ''}">${e.private ? '🔒 ' : ''}${esc(line(e))}</li>`).join('');
    return `<div class="panel log"><div class="log-title">${t('logTitle')}</div><ul>${items}</ul></div>`;
  }

  function resultHTML(v, R) {
    const r = v.result;
    const role = (i) => {
      const tags = [];
      if (i === r.culprit) tags.push(t('rCulprit'));
      if (r.accomplices.includes(i)) tags.push(t('rAccomplice'));
      if (r.by === i) tags.push(r.kind === 'detective' ? t('rDetective') : t('rDog'));
      if (r.inspector === i) tags.push(t('rInspector'));
      return tags.join(' ');
    };
    const rows = v.names.map((nm, i) => `<tr class="${r.points[i] >= 2 ? 'win' : ''}">
      <td>${esc(nm)}</td><td>${role(i)}</td><td class="pts">+${r.points[i]}</td><td class="tot">${(R.members[i] || {}).total || 0}</td></tr>
      <tr class="handrow"><td colspan="4">${r.hands[i].map((ty) => cardHTML(ty, { cls: 'micro' })).join('') || `<small>${t('noHandShort')}</small>`}</td></tr>`).join('');
    let champ = '';
    if (R.matchOver) champ = `<div class="champ">${t('champion', R.champions.map((i) => esc(R.members[i].name)).join(t('listSep')))}</div>`;
    return `<div class="panel result"><div class="headline">${I.headline(r, (i) => esc(v.names[i]))}</div>${champ}
      <table><tr><th>${t('thPlayer')}</th><th>${t('thRole')}</th><th>${t('thRound')}</th><th>${t('thTotal')}</th></tr>${rows}</table>
      <div class="hint">${t('handsHint')}</div></div>`;
  }

  function hostControlsHTML(P) {
    if (!isHostSide()) return '';
    const R = P.room, v = P.view;
    let b = '';
    if (v.phase === 'ended') {
      b += R.matchOver ? `<button class="btn primary" data-act="newMatch">${t('newMatch')}</button>` : `<button class="btn primary" data-act="nextRound">${t('nextRound')}</button>`;
      if (!R.practice) b += `<button class="btn" data-act="toLobby">${t('toLobby')}</button>`;
    } else {
      R.members.forEach((m, i) => {
        if (m.kind === 'remote' && !m.online) b += `<button class="btn small" data-act="autopilot" data-i="${i}">${m.autopilot ? t('autoOff', esc(m.name)) : t('autoOn', esc(m.name))}</button>`;
      });
      b += S.ui.confirm === 'abort'
        ? `<button class="btn small danger" data-act="abortYes">${t('abortConfirm')}</button><button class="btn small" data-act="cancelConfirm">${t('no')}</button>`
        : `<button class="btn small ghost" data-act="abort">${t('abort')}</button>`;
    }
    return `<div class="panel host"><div class="host-title">${R.practice ? t('practiceControls') : t('hostControls')}</div><div class="row">${b}</div></div>`;
  }

  function gameHTML(P) {
    const v = P.view, R = P.room;
    const spectator = v.me == null;
    return `<div class="game ${spectator ? 'table-view' : ''}">
      ${seatsHTML(v, R)}
      ${statusHTML(v, R)}
      ${v.phase === 'ended' ? resultHTML(v, R) : ''}
      ${hostControlsHTML(P)}
      ${promptHTML(v)}
      ${handHTML(v)}
      ${actionHTML(v)}
      ${v.phase === 'choose' && v.pending && v.pending.mine && !Stage.busy() ? `<div class="status live-status">${liveTableHTML(v)}</div>` : ''}
      ${lastPlayedHTML(v)}
      ${logHTML(v)}
    </div>`;
  }

  function roomHTML() {
    const P = S.payload;
    if (!P) {
      const st = stx(S.client ? S.client.status : (S.room ? S.room.status : ''));
      return `<div class="page center"><div class="spinner"></div><p>${esc(st || t('connecting'))}</p><button class="btn ghost" data-act="leaveYes">${t('cancel')}</button></div>`;
    }
    return topbarHTML(P.room) + (P.view ? gameHTML(P) : lobbyHTML(P));
  }

  // ---------- 規則說明 ----------
  function rulesHTML() {
    const cnt = Object.assign({}, BASE_COUNTS, { inspector: 1, boy: 1 });
    const cards = Object.keys(CARD_INFO).map((ty) => `<div class="rule-card">${cardHTML(ty, { cls: 'mini' })}<div><b>${esc(cname(ty))}</b> ×${cnt[ty]}<p>${esc(ctext(ty))}</p></div></div>`).join('');
    return I.rulesHTML(cards);
  }

  // =====================================================================
  //  render + 事件
  // =====================================================================
  function render() {
    let html = '';
    switch (S.screen) {
      case 'home': html = homeHTML(); break;
      case 'hostSetup': html = hostSetupHTML(); break;
      case 'join': html = joinHTML(); break;
      case 'practiceSetup': html = practiceSetupHTML(); break;
      case 'room': html = roomHTML(); break;
    }
    const keep = [...$app.querySelectorAll('.hand')].map((h) => h.scrollLeft);
    $app.innerHTML = html;
    [...$app.querySelectorAll('.hand')].forEach((h, i) => { if (keep[i]) h.scrollLeft = keep[i]; });
    if (S.scrollToLegal) {
      S.scrollToLegal = false;
      const h = $app.querySelector('.hand');
      const c = h && h.querySelector('.card.legal');
      if (c) h.scrollLeft = Math.max(0, c.offsetLeft - 8);
    }
    if (S.scrollToAction) {
      S.scrollToAction = false;
      const a = $app.querySelector('.panel.action');
      if (a) setTimeout(() => a.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
    }
  }

  function readName() {
    const el = document.getElementById('name');
    const n = cleanName(el ? el.value : store.get('cd-name', ''));
    if (n) store.set('cd-name', n);
    return n;
  }

  function leave() {
    Stage.clear();
    if (S.room) { S.room.destroy(); if (S.mode === 'host') store.del('cd-host-room'); }
    if (S.client) { S.client.destroy(); roomStore.del(); }
    S.room = null; S.client = null; S.payload = null; S.mode = null;
    S.ui = { sel: null, target: null, confirm: null };
    S.screen = 'home';
    if (params.has('room')) history.replaceState(null, '', location.pathname + (CDNet.useLocal() ? '?net=local' : ''));
    render();
  }

  function startHost(room) {
    S.mode = 'host';
    S.room = room;
    S.screen = 'room';
    room.onLocal = onPayload;
    room.startNet();
    room.broadcast();
    keepAwake();
  }

  function startClient(code, name) {
    S.mode = 'client';
    S.screen = 'room';
    S.payload = null;
    S.client = new Client(code, name);
    roomStore.set({ code, at: Date.now() });
    render();
    S.client.start();
    keepAwake();
  }

  const handlers = {
    home() { S.screen = 'home'; render(); },
    goHost() { readName(); S.screen = 'hostSetup'; render(); },
    goJoin() { readName(); S.screen = 'join'; render(); },
    goPractice() { readName(); S.screen = 'practiceSetup'; render(); },
    rules() { showModal(rulesHTML()); },
    lang() {
      const nl = I.getLang() === 'en' ? 'zh' : 'en';
      store.set('cd-lang', nl);
      applyLang(nl);
      render();
    },
    speed() { S.ui.menu = S.ui.menu === 'speed' ? null : 'speed'; render(); },
    setSpeed(d) { store.set('cd-speed', d.k); S.ui.menu = null; render(); },
    closeMenu() { S.ui.menu = null; render(); },
    sound() {
      const on = !(window.CDSound && CDSound.isEnabled());
      if (window.CDSound) CDSound.setEnabled(on);
      toast(on ? t('soundOn') : t('soundOff'));
      if (on) snd('select');
      render();
    },
    setup(d) { S.setup[d.k] = !S.setup[d.k]; render(); },
    setupTarget(d) { S.setup.target = Number(d.v); render(); },
    setBots(d) { S.setup.bots = Number(d.v); render(); },

    createRoom() {
      const name = store.get('cd-name', '') || t('defaultHost');
      const s = S.setup;
      const room = new Room({ code: CDNet.makeCode(4), hostPlays: s.hostPlays, settings: { inspector: s.inspector, boy: s.boy, target: s.target } });
      if (s.hostPlays) room.addLocal(name);
      startHost(room);
    },
    resumeHost() {
      const data = store.get('cd-host-room', null);
      if (!data) return;
      startHost(Room.restore(data));
      toast(t('restored'));
    },
    doJoin() {
      const name = readName();
      const code = CDNet.normCode(document.getElementById('code').value);
      if (!name) return toast(t('enterName'), 'warn');
      if (code.length < 4) return toast(t('enterCode'), 'warn');
      S.joinCode = code;
      startClient(code, name);
    },
    rejoin() {
      const last = roomStore.get();
      const name = readName() || store.get('cd-name', '') || t('defaultPlayer');
      if (last) startClient(last.code, name);
    },
    startPractice() {
      const name = store.get('cd-name', '') || t('defaultMe');
      const s = S.setup;
      const room = new Room({ code: 'LOCAL', practice: true, settings: { inspector: s.inspector, boy: s.boy, target: s.target } });
      room.addLocal(name);
      for (let i = 0; i < s.bots; i++) room.addBot();
      CDEngine.shuffle(room.members, Math.random);
      S.mode = 'practice';
      S.room = room;
      S.screen = 'room';
      room.onLocal = onPayload;
      room.startRound();
    },

    // 大廳（主持）
    move(d) { S.room && S.room.move(Number(d.i), Number(d.d)); },
    kick(d) { S.room && S.room.kick(Number(d.i)); },
    addBot() { S.room && S.room.addBot(); },
    shuffleSeats() { S.room && S.room.shuffleSeats(); },
    roomTarget(d) { S.room && S.room.setSetting('target', Number(d.v)); },
    roomSetting(d) { S.room && S.room.setSetting(d.k, !S.room.settings[d.k]); },
    startRound() { if (S.room) { const r = S.room.startRound(); if (!r.ok) toast(t(r.error), 'warn'); } },
    copyLink() {
      const link = joinLink(S.payload.room.code);
      const ok = () => toast(t('copied'));
      try { navigator.clipboard.writeText(link).then(ok, () => toast(link)); } catch (e) { toast(link); }
    },

    // 遊戲中
    card(d) {
      const v = S.payload && S.payload.view;
      if (!v || S.sending) return;
      const canAct = (v.phase === 'play' && v.turn === v.me) || (v.phase === 'choose' && v.pending && v.pending.mine);
      if (!canAct) return;
      const id = Number(d.id);
      S.ui.sel = S.ui.sel === id ? null : id;
      S.ui.target = null;
      snd('select', { vary: true });
      S.scrollToAction = S.ui.sel != null;
      render();
    },
    deselect() { S.ui.sel = null; S.ui.target = null; render(); },
    target(d) { S.ui.target = Number(d.t); S.scrollToAction = true; snd('tap'); render(); },
    play() {
      const v = S.payload.view;
      const o = v.options[S.ui.sel];
      if (!o) return;
      S.newIds = null;
      sendAction({ k: 'play', cardId: S.ui.sel, target: o.targets && !o.noEffect ? S.ui.target : undefined });
      S.ui.sel = null; S.ui.target = null;
      render();
    },
    slot(d) {
      S.newIds = null;
      sendAction({ k: 'play', cardId: S.ui.sel, target: S.ui.target, slot: Number(d.s) });
      S.ui.sel = null; S.ui.target = null;
      render();
    },
    choose() {
      if (S.ui.sel == null || S.sending) return;
      const v = S.payload.view;
      const id = S.ui.sel;
      const card = v.hand.find((c) => c.id === id);
      S.lastGiven = card ? card.type : null;
      S.newIds = null;
      S.sending = true;
      const el = $app.querySelector(`.hand-item[data-id="${id}"]`);
      if (el) el.classList.add(v.pending && v.pending.type === 'trade' ? 'leaving-up' : 'leaving');
      snd('swish');
      setTimeout(() => {
        S.sending = false;
        sendAction({ k: 'choose', cardId: id });
        S.ui.sel = null;
        render();
      }, el ? 420 : 0);
    },
    showPile() {
      const v = S.payload.view;
      const rows = v.played.map((p, i) => `<li>${i + 1}. ${esc(v.names[p.seat])}：${esc(cb(p.type))}${p.target != null ? ` ➜ ${esc(v.names[p.target])}` : ''}</li>`).join('');
      showModal(`<h3>${t('historyTitle')}</h3><ol class="pile-list">${rows}</ol>`);
    },
    nextRound() { S.room && S.room.startRound(); },
    newMatch() { S.room && S.room.newMatch(); },
    toLobby() { S.room && S.room.toLobby(); },
    autopilot(d) { S.room && S.room.toggleAutopilot(Number(d.i)); },
    abort() { S.ui.confirm = 'abort'; render(); },
    abortYes() { S.ui.confirm = null; if (S.room) { if (S.room.practice) { S.room.startRound(); } else S.room.toLobby(); } },
    leave() { S.ui.confirm = 'leave'; render(); },
    leaveYes() { leave(); },
    cancelConfirm() { S.ui.confirm = null; render(); },
  };

  $app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = handlers[el.dataset.act];
    if (fn && !['card', 'target', 'slot', 'choose', 'sound', 'play'].includes(el.dataset.act)) snd('tap', { vol: 0.8 });
    if (fn) fn(el.dataset, el);
  });
  $app.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'code') handlers.doJoin();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (S.mode) keepAwake();
    if (S.client && S.client.t) S.client.t.wake();
    if (S.room && S.room.transport) S.room.transport.wake();
  });

  // 給自動測試用的掛勾
  window.__cd = { S, handlers, render };

  function boot() {
    // 密碼畫面上可能換過語言
    applyLang((() => { try { return JSON.parse(localStorage.getItem('cd-lang')) || 'zh'; } catch (e) { return 'zh'; } })());
    preloadCards();
    // 從邀請連結進來、而且剛剛就在這個房間（例如手機重新整理）→ 自動重新連線
    const last = roomStore.get();
    const savedName = store.get('cd-name', '');
    if (S.joinCode && last && last.code === S.joinCode && savedName && Date.now() - last.at < 6 * 3600 * 1000) {
      startClient(S.joinCode, savedName);
    } else {
      render();
    }
  }
  // 有密碼鎖（lock.js）→ 解鎖後才開始；沒有（練習預覽版）→ 直接開始
  if (window.CDLock) CDLock.ready(boot); else boot();
})();

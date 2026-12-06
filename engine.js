/*
 * 犯人在跳舞 — 規則引擎 (rules engine)
 * 純邏輯，不碰畫面；瀏覽器與 Node.js 都能用。
 *
 * 座位方向：座位 0 → 1 → 2 … 是「順時鐘」出牌順序。
 *   下一位 = 左邊 (seat + 1)，上一位 = 右邊 (seat - 1)。
 *   情報交換：傳給左邊（下一位）；謠言：從右邊（上一位）抽。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CDEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- 卡牌資料 ----------
  const CARD_INFO = {
    first:      { name: '第一發現者', icon: '😱', color: '#d8642c', text: '持有者是起始玩家，第一回合必須先打出這張。沒有其他效果。' },
    culprit:    { name: '犯人',       icon: '🕺', color: '#1d8fb0', text: '只有手上只剩這一張時才能打出。打出＝犯人（和共犯）獲勝！' },
    alibi:      { name: '不在場證明', icon: '🛡️', color: '#7a4bb0', text: '同時持有【犯人】和這張時，被偵探指認也能說「我不是犯人」。打出沒有效果。' },
    accomplice: { name: '共犯',       icon: '🦹', color: '#2747a8', text: '打出後你成為共犯：犯人贏你就贏、犯人輸你就輸。（共犯本身不是犯人）' },
    detective:  { name: '偵探',       icon: '🔍', color: '#26306e', text: '手牌 3 張以下才能打出。指定一位玩家：他有犯人卡且沒有不在場證明 → 你獲勝！' },
    dog:        { name: '神犬',       icon: '🐕', color: '#9a6431', text: '指定一位玩家，從他手牌盲抽一張丟掉並公開。是犯人卡 → 你獲勝！神犬卡交給那位玩家。' },
    witness:    { name: '目擊者',     icon: '👀', color: '#1b86a6', text: '指定一位玩家，偷看他全部的手牌。' },
    ordinary:   { name: '普通人',     icon: '🙂', color: '#4b9fd6', text: '沒有任何效果。' },
    exchange:   { name: '情報交換',   icon: '🔄', color: '#5aa83a', text: '所有有手牌的玩家各選一張，同時傳給左邊（下一位）玩家。' },
    rumor:      { name: '謠言',       icon: '🗣️', color: '#d63c86', text: '所有玩家同時從右邊（上一位）玩家手中隨機抽一張。' },
    trade:      { name: '交易',       icon: '🤝', color: '#2e7d4a', text: '指定一位有手牌的玩家，雙方各選一張手牌面朝下互換。' },
    inspector:  { name: '警部',       icon: '👮', color: '#8a5a2b', text: '（擴充）持有時大家都看得到。手牌 3 張以下才能打出：放在一位玩家面前，遊戲結束時他是犯人 → 你獲勝（3 分）。' },
    boy:        { name: '少年',       icon: '👦', color: '#e2b417', text: '（擴充）開局時，你和犯人卡持有者會互相知道對方是誰。打出沒有效果。' },
  };

  // 32 張普通角色卡
  const BASE_COUNTS = {
    first: 1, culprit: 1, alibi: 5, accomplice: 2, detective: 4, witness: 3,
    ordinary: 2, dog: 1, exchange: 4, rumor: 5, trade: 4,
  };

  // 各人數的必要卡片（其餘隨機補到 每人 4 張）
  const REQUIRED = {
    3: { first: 1, culprit: 1, detective: 1, alibi: 1 },
    4: { first: 1, culprit: 1, detective: 1, alibi: 1, accomplice: 1 },
    5: { first: 1, culprit: 1, detective: 1, alibi: 2, accomplice: 1 },
    6: { first: 1, culprit: 1, detective: 2, alibi: 2, accomplice: 2 },
    7: { first: 1, culprit: 1, detective: 2, alibi: 3, accomplice: 2 },
  };

  const HAND_SIZE = 4;

  // ---------- 小工具 ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function deckCounts(options) {
    const c = Object.assign({}, BASE_COUNTS);
    if (options && options.inspector) { c.dog = 0; c.inspector = 1; }   // 警部 → 替換神犬
    if (options && options.boy) { c.witness -= 1; c.boy = 1; }         // 少年 → 替換 1 張目擊者
    return c;
  }

  /** 依人數組牌，回傳洗好的 4n 張牌（每張 {id, type}） */
  function buildDeck(n, options, rng) {
    if (n < 3 || n > 8) throw new Error('3-8 players');
    const counts = deckCounts(options);
    const all = [];
    for (const [type, k] of Object.entries(counts)) for (let i = 0; i < k; i++) all.push({ type });
    let deck;
    if (n === 8) {
      deck = all;
    } else {
      const pool = all.slice();
      deck = [];
      for (const [type, k] of Object.entries(REQUIRED[n])) {
        for (let i = 0; i < k; i++) {
          const idx = pool.findIndex((c) => c.type === type);
          deck.push(pool.splice(idx, 1)[0]);
        }
      }
      shuffle(pool, rng);
      deck.push(...pool.slice(0, n * HAND_SIZE - deck.length));
    }
    shuffle(deck, rng);
    // 洗牌後才編號，id 不會透露牌的種類
    deck.forEach((c, i) => { c.id = i + 1; });
    return deck;
  }

  // ---------- 遊戲本體 ----------
  class Game {
    /**
     * @param {string[]} names 依座位順序（順時鐘）
     * @param {{inspector?:boolean, boy?:boolean}} options
     * @param {number} [seed] 指定亂數種子（測試用）
     */
    constructor(names, options, seed) {
      if (!names) return; // 給 restore / custom 用
      const n = names.length;
      if (n < 3 || n > 8) throw new Error('3-8 players');
      this._init(names, options, seed);
      const deck = buildDeck(n, this.options, this.rng);
      this.hands = names.map((_, i) => deck.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE));
      this._start();
    }

    _init(names, options, seed) {
      this.n = names.length;
      this.names = names.slice();
      this.options = { inspector: !!(options && options.inspector), boy: !!(options && options.boy) };
      this.seed = seed;
      this.rng = seed == null ? Math.random : mulberry32(seed);
      this.accomplice = Array(this.n).fill(false);
      this.inspector = null;   // { by, target, card }
      this.played = [];        // 公開的出牌紀錄 { seat, type, target, noEffect }
      this.discard = [];       // 棄牌堆（實體卡）
      this.log = [];           // { id, text, to: null | seat[], data }
      this.logSeq = 0;
      this.pending = null;     // 情報交換 / 交易 等待選牌
      this.phase = 'play';     // play | choose | ended
      this.result = null;
      this.firstPlayed = false;
      this.version = 0;
      this.turnNo = 0;
    }

    _start() {
      const starter = this.hands.findIndex((h) => h.some((c) => c.type === 'first'));
      this.turn = starter;
      this._log({ k: 'start', p: { s: starter } });
      // 少年：開局時與犯人卡持有者互相確認
      const boySeat = this.hands.findIndex((h) => h.some((c) => c.type === 'boy'));
      if (boySeat >= 0) {
        const culpritSeat = this.holderOf('culprit');
        this._log({ k: 'boyPublic' });
        if (boySeat === culpritSeat) {
          this._log({ k: 'boySelf' }, [boySeat], { kind: 'boy', culprit: boySeat, boy: boySeat, modal: true });
        } else {
          this._log({ k: 'boyKnows', p: { c: culpritSeat } }, [boySeat], { kind: 'boy', culprit: culpritSeat, boy: boySeat, modal: true });
          this._log({ k: 'boySeen', p: { b: boySeat } }, [culpritSeat], { kind: 'boy', culprit: culpritSeat, boy: boySeat, modal: true });
        }
      }
      this.version++;
    }

    /** 測試 / 教學用：直接指定每個人的手牌種類 */
    static custom(names, handTypes, opts) {
      const g = new Game();
      g._init(names, opts && opts.options, opts && opts.seed);
      let id = 1;
      g.hands = handTypes.map((h) => h.map((type) => ({ id: id++, type })));
      if (opts && opts.skipFirst) {
        g.turn = opts.turn || 0;
        g.firstPlayed = true;
        g.version++;
      } else {
        g._start();
      }
      return g;
    }

    toJSON() {
      const o = {};
      for (const k of Object.keys(this)) if (k !== 'rng') o[k] = this[k];
      return o;
    }
    static restore(obj) {
      const g = new Game();
      Object.assign(g, JSON.parse(JSON.stringify(obj)));
      g.rng = Math.random;
      return g;
    }

    /** m = { k: 訊息代碼, p: 參數 }；文字由各裝置依自己的語言組出來（i18n.js） */
    _log(m, to, data) {
      this.log.push({ id: ++this.logSeq, m, to: to || null, data: data || null });
    }

    holderOf(type) {
      return this.hands.findIndex((h) => h.some((c) => c.type === type));
    }
    _has(seat, type) { return this.hands[seat].some((c) => c.type === type); }
    _others(seat) { const r = []; for (let i = 0; i < this.n; i++) if (i !== seat) r.push(i); return r; }
    _othersWithCards(seat) { return this._others(seat).filter((s) => this.hands[s].length > 0); }
    left(seat) { return (seat + 1) % this.n; }
    right(seat) { return (seat - 1 + this.n) % this.n; }

    /**
     * 目前這位玩家每張牌能怎麼打。
     * 回傳 { [cardId]: { type, targets: seat[] | null, pickSlot: bool, noEffect: bool } }
     * 不在表裡的牌 = 現在不能打。
     */
    playOptions(seat) {
      const out = {};
      if (this.phase !== 'play' || seat !== this.turn) return out;
      const hand = this.hands[seat];
      if (!this.firstPlayed) {
        for (const c of hand) if (c.type === 'first') out[c.id] = { type: c.type, targets: null, pickSlot: false, noEffect: false };
        return out;
      }
      const size = hand.length;
      for (const c of hand) {
        const t = c.type;
        let o = null;
        switch (t) {
          case 'culprit':
            if (size === 1) o = { targets: null };
            break;
          case 'detective':
          case 'inspector':
            if (size <= 3) o = { targets: this._others(seat) };
            break;
          case 'witness': {
            const ts = this._othersWithCards(seat);
            o = ts.length ? { targets: ts } : { targets: null, noEffect: true };
            break;
          }
          case 'dog': {
            const ts = this._othersWithCards(seat);
            o = ts.length ? { targets: ts, pickSlot: true } : { targets: null, noEffect: true };
            break;
          }
          case 'trade': {
            const ts = this._othersWithCards(seat);
            o = size >= 2 && ts.length ? { targets: ts } : { targets: null, noEffect: true };
            break;
          }
          default:
            o = { targets: null };
        }
        if (o) out[c.id] = Object.assign({ type: t, targets: null, pickSlot: false, noEffect: false }, o);
      }
      // 附加規則：手上 4 張且全是 偵探／警部／犯人（沒有牌能出）→ 偵探（或警部）可以打出，但沒有效果
      if (Object.keys(out).length === 0) {
        for (const c of hand) {
          if (c.type === 'detective' || c.type === 'inspector') {
            out[c.id] = { type: c.type, targets: null, pickSlot: false, noEffect: true };
          }
        }
      }
      return out;
    }

    /** 為什麼這張牌現在不能打（給介面顯示用） */
    whyNot(seat, cardId) {
      const c = this.hands[seat].find((x) => x.id === cardId);
      if (!c) return 'errNoCard';
      if (this.phase === 'ended') return 'errEnded';
      if (this.phase === 'choose') return 'errChoosing';
      if (seat !== this.turn) return 'errNotTurn';
      if (!this.firstPlayed) return 'errFirst';
      if (c.type === 'culprit') return 'errCulprit';
      if (c.type === 'detective' || c.type === 'inspector') return 'errThree';
      return 'errCannot';
    }

    /** 打出一張牌 */
    play(seat, cardId, target, slot) {
      if (this.phase !== 'play') return { ok: false, error: this.phase === 'ended' ? 'errEnded' : 'errChoosing' };
      if (seat !== this.turn) return { ok: false, error: 'errNotTurn' };
      const opts = this.playOptions(seat);
      const o = opts[cardId];
      if (!o) return { ok: false, error: this.whyNot(seat, cardId), card: (this.hands[seat].find((c) => c.id === cardId) || {}).type };
      if (o.targets && !o.targets.includes(target)) return { ok: false, error: 'errTarget' };

      const hand = this.hands[seat];
      const card = hand.splice(hand.findIndex((c) => c.id === cardId), 1)[0];
      const t = card.type;
      this.played.push({ seat, type: t, target: o.targets ? target : null, noEffect: o.noEffect });
      this.turnNo++;

      if (o.noEffect) {
        this.discard.push(card);
        this._log({ k: 'playNoEffect', p: { s: seat, t } }, null, { kind: 'play', seat, type: t, noEffect: true });
        return this._next(seat);
      }

      switch (t) {
        case 'first':
          this.firstPlayed = true;
          this.discard.push(card);
          this._log({ k: 'playFirst', p: { s: seat } }, null, { kind: 'play', seat, type: t });
          return this._next(seat);

        case 'ordinary':
        case 'alibi':
        case 'boy':
          this.discard.push(card);
          this._log({ k: 'play', p: { s: seat, t } }, null, { kind: 'play', seat, type: t });
          return this._next(seat);

        case 'accomplice':
          this.discard.push(card);
          this.accomplice[seat] = true;
          this._log({ k: 'playAccomplice', p: { s: seat } }, null, { kind: 'play', seat, type: t });
          return this._next(seat);

        case 'culprit':
          this.discard.push(card);
          this._log({ k: 'playCulprit', p: { s: seat } }, null, { kind: 'play', seat, type: t });
          return this._end('culprit', { culprit: seat });

        case 'detective': {
          this.discard.push(card);
          const caught = this._has(target, 'culprit') && !this._has(target, 'alibi');
          if (caught) {
            this._log({ k: 'detCaught', p: { s: seat, t: target } }, null, { kind: 'detective', seat, target, caught: true });
            return this._end('detective', { culprit: target, by: seat });
          }
          this._log({ k: 'detMiss', p: { s: seat, t: target } }, null, { kind: 'detective', seat, target, caught: false });
          return this._next(seat);
        }

        case 'witness': {
          this.discard.push(card);
          const seen = this.hands[target].map((c) => c.type);
          this._log({ k: 'witness', p: { s: seat, t: target } }, null, { kind: 'play', seat, type: t, target });
          this._log({ k: 'witnessSaw', p: { t: target, cards: seen } }, [seat], { kind: 'witness', target, cards: seen, modal: true });
          this._log({ k: 'seen', p: { s: seat } }, [target], { kind: 'seen', by: seat });
          return this._next(seat);
        }

        case 'dog': {
          const th = this.hands[target];
          const order = shuffle(th.map((_, i) => i), this.rng);
          const idx = order[(Number.isInteger(slot) ? Math.abs(slot) : 0) % th.length];
          const taken = th.splice(idx, 1)[0];
          this.discard.push(taken);
          if (taken.type === 'culprit') {
            this._log({ k: 'dogCaught', p: { s: seat, t: target } }, null, { kind: 'dog', seat, target, type: taken.type });
            this.hands[target].push(card);
            return this._end('dog', { culprit: target, by: seat });
          }
          this.hands[target].push(card); // 神犬卡交給該玩家
          this._log({ k: 'dogMiss', p: { s: seat, t: target, c: taken.type } }, null, { kind: 'dog', seat, target, type: taken.type });
          return this._next(seat);
        }

        case 'rumor': {
          this.discard.push(card);
          this._log({ k: 'playRumor', p: { s: seat } }, null, { kind: 'play', seat, type: t });
          const picks = [];
          for (let s = 0; s < this.n; s++) {
            const from = this.right(s);
            const src = this.hands[from];
            picks[s] = src.length ? src[Math.floor(this.rng() * src.length)] : null;
          }
          for (let s = 0; s < this.n; s++) {
            if (!picks[s]) continue;
            const from = this.right(s);
            const src = this.hands[from];
            src.splice(src.indexOf(picks[s]), 1);
          }
          for (let s = 0; s < this.n; s++) {
            if (!picks[s]) continue;
            const from = this.right(s);
            this.hands[s].push(picks[s]);
            this._log({ k: 'rumorGot', p: { f: from, c: picks[s].type } }, [s], { kind: 'got', from, type: picks[s].type });
            this._log({ k: 'rumorGave', p: { to: s, c: picks[s].type } }, [from], { kind: 'gave', to: s, type: picks[s].type });
          }
          // 公開資訊：誰從誰手上抽了牌（給畫面做移動動畫，不含牌面）
          const moves = [];
          for (let s = 0; s < this.n; s++) if (picks[s]) moves.push([this.right(s), s]);
          this._log({ k: 'rumorDone' }, null, { kind: 'info', move: 'rumor', moves });
          return this._next(seat);
        }

        case 'exchange': {
          this.discard.push(card);
          const need = [];
          for (let s = 0; s < this.n; s++) if (this.hands[s].length) need.push(s);
          this._log({ k: 'playExchange', p: { s: seat } }, null, { kind: 'play', seat, type: t });
          this.pending = { type: 'exchange', by: seat, need, choices: {} };
          this.phase = 'choose';
          this.version++;
          return { ok: true };
        }

        case 'trade': {
          this.discard.push(card);
          this._log({ k: 'playTrade', p: { s: seat, t: target } }, null, { kind: 'play', seat, type: t, target });
          this.pending = { type: 'trade', by: seat, target, need: [seat, target], choices: {} };
          this.phase = 'choose';
          this.version++;
          return { ok: true };
        }

        case 'inspector':
          this.inspector = { by: seat, target, card };
          this._log({ k: 'playInspector', p: { s: seat, t: target } }, null, { kind: 'play', seat, type: t, target });
          return this._next(seat);
      }
      return { ok: false, error: 'errUnknown' };
    }

    /** 情報交換 / 交易：選一張要給出去的牌 */
    choose(seat, cardId) {
      const p = this.pending;
      if (this.phase !== 'choose' || !p) return { ok: false, error: 'errNoChoose' };
      if (!p.need.includes(seat)) return { ok: false, error: 'errNotYouChoose' };
      if (p.choices[seat] != null) return { ok: false, error: 'errChosen' };
      if (!this.hands[seat].some((c) => c.id === cardId)) return { ok: false, error: 'errNoCard' };
      p.choices[seat] = cardId;
      this.version++;
      if (p.need.every((s) => p.choices[s] != null)) this._resolvePending();
      return { ok: true };
    }

    _take(seat, cardId) {
      const h = this.hands[seat];
      return h.splice(h.findIndex((c) => c.id === cardId), 1)[0];
    }

    _resolvePending() {
      const p = this.pending;
      if (p.type === 'exchange') {
        const moving = p.need.map((s) => ({ s, card: this._take(s, p.choices[s]) }));
        for (const { s, card } of moving) {
          const to = this.left(s);
          this.hands[to].push(card);
          this._log({ k: 'exGave', p: { to, c: card.type } }, [s], { kind: 'gave', to, type: card.type });
          this._log({ k: 'exGot', p: { f: s, c: card.type } }, [to], { kind: 'got', from: s, type: card.type });
        }
        this._log({ k: 'exDone' }, null, { kind: 'info', move: 'exchange', moves: p.need.map((s) => [s, this.left(s)]) });
      } else if (p.type === 'trade') {
        const a = p.by, b = p.target;
        const ca = this._take(a, p.choices[a]);
        const cb = this._take(b, p.choices[b]);
        this.hands[a].push(cb);
        this.hands[b].push(ca);
        this._log({ k: 'tradeMine', p: { o: b, g: ca.type, r: cb.type } }, [a], { kind: 'trade', other: b, gave: ca.type, got: cb.type });
        this._log({ k: 'tradeMine', p: { o: a, g: cb.type, r: ca.type } }, [b], { kind: 'trade', other: a, gave: cb.type, got: ca.type });
        this._log({ k: 'tradeDone', p: { a, b } }, null, { kind: 'info', move: 'trade', moves: [[a, b], [b, a]] });
      }
      const by = p.by;
      this.pending = null;
      this.phase = 'play';
      this._next(by);
    }

    _next(fromSeat) {
      // 順時鐘找下一位有手牌的玩家（沒手牌就跳過）
      for (let k = 1; k <= this.n; k++) {
        const s = (fromSeat + k) % this.n;
        if (this.hands[s].length > 0) { this.turn = s; break; }
      }
      this.version++;
      return { ok: true };
    }

    _end(kind, info) {
      const n = this.n;
      const culprit = info.culprit;
      const insp = this.inspector && this.inspector.target === culprit ? this.inspector.by : null;
      const team = new Set([culprit]);
      this.accomplice.forEach((a, s) => { if (a) team.add(s); });
      const points = Array(n).fill(0);
      let winners = [];

      if (kind === 'culprit' && insp === null) {
        team.forEach((s) => { points[s] = 2; });
        winners = [...team];
      } else {
        for (let s = 0; s < n; s++) points[s] = team.has(s) ? 0 : 1;
        if (kind === 'detective' && !team.has(info.by)) { points[info.by] = 2; winners.push(info.by); }
        if (kind === 'dog' && !team.has(info.by)) { points[info.by] = 3; winners.push(info.by); }
        if (insp !== null && !team.has(insp)) { points[insp] = Math.max(points[insp], 3); if (!winners.includes(insp)) winners.push(insp); }
      }

      this.phase = 'ended';
      this.pending = null;
      this.result = {
        kind, culprit, by: info.by != null ? info.by : null, inspector: insp,
        accomplices: this.accomplice.map((a, s) => (a ? s : -1)).filter((s) => s >= 0),
        winners, points,
        hands: this.hands.map((h) => h.map((c) => c.type)),
      };
      this._log({ k: 'end' }, null, { kind: 'end' });   // 標題由畫面依語言組（i18n.headline）
      this.version++;
      return { ok: true, ended: true };
    }

    /** 給某位玩家（或觀戰者 seat = null）看的畫面資料，只含他該知道的資訊 */
    view(seat) {
      const me = seat == null ? null : seat;
      const p = this.pending;
      const inspectorHolder = this.holderOf('inspector');
      return {
        version: this.version,
        n: this.n,
        names: this.names,
        me,
        phase: this.phase,
        turn: this.turn,
        firstPlayed: this.firstPlayed,
        counts: this.hands.map((h) => h.length),
        accomplice: this.accomplice.slice(),
        inspector: this.inspector ? { by: this.inspector.by, target: this.inspector.target } : null,
        inspectorHolder: inspectorHolder >= 0 ? inspectorHolder : null,
        hand: me == null ? null : this.hands[me].map((c) => ({ id: c.id, type: c.type })),
        options: me == null ? null : this.playOptions(me),
        whyNot: me == null ? null : Object.fromEntries(this.hands[me].map((c) => [c.id, this.whyNot(me, c.id)])),
        pending: p ? {
          type: p.type, by: p.by, target: p.target != null ? p.target : null,
          need: p.need.slice(), done: p.need.filter((s) => p.choices[s] != null),
          mine: me != null && p.need.includes(me) && p.choices[me] == null,
        } : null,
        played: this.played.map((x) => ({ seat: x.seat, type: x.type, target: x.target })),
        log: this.log.filter((e) => !e.to || (me != null && e.to.includes(me))).slice(-80)
          .map((e) => ({ id: e.id, m: e.m, private: !!e.to, data: e.data })),
        result: this.result,
        gameOptions: this.options,
      };
    }
  }

  function legendText() {
    return Object.entries(CARD_INFO).map(([k, v]) => `${v.name}：${v.text}`).join('\n');
  }

  return { Game, CARD_INFO, BASE_COUNTS, REQUIRED, HAND_SIZE, buildDeck, deckCounts, mulberry32, shuffle, legendText };
});

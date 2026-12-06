/*
 * 電腦玩家（單機練習用）。只看得到自己該看的資訊（和真人一樣的 view）。
 * 策略很簡單：記住從目擊者／少年／交換得知的犯人位置，其餘隨機。
 */
(function (root) {
  'use strict';
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  class Bot {
    constructor(seat) { this.seat = seat; this.suspect = null; this.seenLog = 0; }

    learn(v) {
      for (const e of v.log) {
        if (e.id <= this.seenLog) continue;
        this.seenLog = e.id;
        const d = e.data;
        if (!d) continue;
        if (d.kind === 'boy' && d.culprit !== this.seat) this.suspect = d.culprit;
        if (d.kind === 'witness') {
          if (d.cards.includes('culprit') && !d.cards.includes('alibi')) this.suspect = d.target;
          else if (this.suspect === d.target) this.suspect = null;
        }
        if (d.kind === 'gave' && d.type === 'culprit') this.suspect = d.to;
        if (d.kind === 'trade' && d.gave === 'culprit') this.suspect = d.other;
        if ((d.kind === 'got' && d.type === 'culprit') || (d.kind === 'trade' && d.got === 'culprit')) this.suspect = null;
        if (d.kind === 'detective' && !d.caught && this.suspect === d.target) {
          // 對方說不是犯人：可能有不在場證明，先保留懷疑
        }
      }
      if (this.suspect != null && v.counts[this.suspect] === 0) this.suspect = null;
    }

    /** 回傳要做的動作，或 null（現在不用動作） */
    decide(v) {
      this.learn(v);
      const me = this.seat;
      if (v.phase === 'choose' && v.pending && v.pending.mine) {
        const hand = v.hand;
        const culprit = hand.find((c) => c.type === 'culprit');
        const hasAlibi = hand.some((c) => c.type === 'alibi');
        let card;
        if (culprit && !hasAlibi && Math.random() < 0.7) card = culprit;               // 趁機把犯人卡推出去
        else {
          const keep = new Set(['alibi', 'detective', 'dog', 'inspector']);
          const cand = hand.filter((c) => c.type !== 'culprit' && !keep.has(c.type));
          card = pick(cand.length ? cand : hand.filter((c) => c.type !== 'culprit').length ? hand.filter((c) => c.type !== 'culprit') : hand);
        }
        return { k: 'choose', cardId: card.id };
      }
      if (v.phase !== 'play' || v.turn !== me) return null;
      const opts = v.options || {};
      const ids = Object.keys(opts).map(Number);
      if (!ids.length) return null;
      const holdCulprit = v.hand.some((c) => c.type === 'culprit');
      const byType = (t) => ids.filter((id) => opts[id].type === t && !opts[id].noEffect);

      // 1) 確定知道犯人在誰手上 → 偵探 / 神犬
      if (this.suspect != null && this.suspect !== me) {
        for (const t of ['detective', 'dog']) {
          const c = byType(t).find((id) => opts[id].targets.includes(this.suspect));
          if (c) return { k: 'play', cardId: c, target: this.suspect, slot: Math.floor(Math.random() * 4) };
        }
      }
      // 2) 依權重隨機挑一張
      const weight = (o) => {
        if (o.type === 'culprit') return 100;
        if (o.noEffect) return 0.5;
        if (holdCulprit) {
          if (o.type === 'alibi') return 0.1;
          if (o.type === 'exchange' || o.type === 'trade') return 4;
          if (o.type === 'detective' || o.type === 'dog') return 1.5;
        }
        if (o.type === 'detective') return this.suspect != null ? 3 : 1.2;
        if (o.type === 'witness') return 2;
        return 1;
      };
      let total = 0;
      for (const id of ids) total += weight(opts[id]);
      let r = Math.random() * total, chosen = ids[0];
      for (const id of ids) { r -= weight(opts[id]); if (r <= 0) { chosen = id; break; } }
      const o = opts[chosen];
      let target;
      if (o.targets) {
        target = (this.suspect != null && o.targets.includes(this.suspect) && o.type !== 'witness') ? this.suspect : pick(o.targets);
      }
      return { k: 'play', cardId: chosen, target, slot: Math.floor(Math.random() * 4) };
    }
  }

  const BOT_NAMES = ['小黑', '阿福', '咪咪', '大偵', '老王', '花花', '阿柴', '豆豆'];
  root.CDBot = { Bot, BOT_NAMES };
})(typeof self !== 'undefined' ? self : this);

// 執行：node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const { Game, buildDeck, mulberry32, BASE_COUNTS } = require('../engine.js');

const NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const types = (g, s) => g.hands[s].map((c) => c.type).sort();
const idOf = (g, s, type) => g.hands[s].find((c) => c.type === type).id;
const countAll = (g) => g.hands.reduce((a, h) => a + h.length, 0) + g.discard.length + (g.inspector ? 1 : 0);

test('基本牌組 32 張', () => {
  assert.equal(Object.values(BASE_COUNTS).reduce((a, b) => a + b, 0), 32);
});

test('各人數組牌：張數與必要卡', () => {
  const rng = mulberry32(1);
  const need = {
    3: { first: 1, culprit: 1, detective: 1, alibi: 1 },
    4: { accomplice: 1 },
    5: { alibi: 2, accomplice: 1 },
    6: { detective: 2, alibi: 2, accomplice: 2 },
    7: { detective: 2, alibi: 3, accomplice: 2 },
  };
  for (let n = 3; n <= 8; n++) {
    for (let k = 0; k < 50; k++) {
      for (const options of [{}, { inspector: true, boy: true }]) {
        const deck = buildDeck(n, options, rng);
        assert.equal(deck.length, 4 * n);
        const c = {};
        deck.forEach((x) => { c[x.type] = (c[x.type] || 0) + 1; });
        assert.equal(c.first, 1);
        assert.equal(c.culprit, 1);
        assert.equal(new Set(deck.map((x) => x.id)).size, 4 * n);
        for (const [t, m] of Object.entries(need[n] || {})) assert.ok((c[t] || 0) >= m, `${n}人 ${t}`);
        if (options.inspector) assert.ok(!c.dog);
        if (n === 8) {
          assert.equal(c.alibi, 5);
          assert.equal(c.rumor, 5);
          if (options.inspector) assert.equal(c.inspector, 1);
          if (options.boy) { assert.equal(c.boy, 1); assert.equal(c.witness, 2); }
        }
      }
    }
  }
});

test('第一發現者先出，且第一回合只能出它', () => {
  const g = new Game(NAMES.slice(0, 4), {}, 7);
  const starter = g.turn;
  assert.ok(g.hands[starter].some((c) => c.type === 'first'));
  const opts = g.playOptions(starter);
  assert.deepEqual(Object.values(opts).map((o) => o.type), ['first']);
});

test('偵探：抓到犯人；有不在場證明就抓不到；手牌 4 張不能出', () => {
  let g = Game.custom(['A', 'B', 'C'], [['detective', 'ordinary', 'rumor'], ['culprit', 'trade'], ['alibi', 'witness']], { skipFirst: true });
  let r = g.play(0, idOf(g, 0, 'detective'), 1);
  assert.ok(r.ok && r.ended);
  assert.equal(g.result.kind, 'detective');
  assert.deepEqual(g.result.points, [2, 0, 1]);

  g = Game.custom(['A', 'B', 'C'], [['detective', 'ordinary', 'rumor'], ['culprit', 'alibi'], ['trade', 'witness']], { skipFirst: true });
  r = g.play(0, idOf(g, 0, 'detective'), 1);
  assert.ok(r.ok && !r.ended);
  assert.equal(g.turn, 1);

  g = Game.custom(['A', 'B', 'C'], [['detective', 'ordinary', 'rumor', 'trade'], ['culprit'], ['witness']], { skipFirst: true });
  assert.equal(g.play(0, idOf(g, 0, 'detective'), 1).ok, false);
});

test('附加規則：4 張偵探 / 3 偵探 + 犯人 可以打出但沒效果', () => {
  const g = Game.custom(['A', 'B', 'C'], [['detective', 'detective', 'detective', 'culprit'], ['alibi'], ['witness']], { skipFirst: true });
  const opts = g.playOptions(0);
  const vals = Object.values(opts);
  assert.equal(vals.length, 3);
  assert.ok(vals.every((o) => o.type === 'detective' && o.noEffect));
  const r = g.play(0, Number(Object.keys(opts)[0]));
  assert.ok(r.ok && !r.ended);
});

test('犯人只能最後一張出；打出時共犯一起得分', () => {
  const g = Game.custom(['A', 'B', 'C', 'D'], [['culprit', 'ordinary'], ['accomplice', 'rumor'], ['alibi'], ['witness']], { skipFirst: true, turn: 1 });
  g.play(1, idOf(g, 1, 'accomplice'));
  assert.equal(g.accomplice[1], true);
  assert.equal(g.turn, 2);
  g.play(2, idOf(g, 2, 'alibi'));
  g.play(3, idOf(g, 3, 'witness'), 0);
  assert.equal(g.turn, 0);
  assert.equal(g.playOptions(0)[idOf(g, 0, 'culprit')], undefined);
  g.play(0, idOf(g, 0, 'ordinary'));
  // B 還有謠言
  assert.equal(g.turn, 1);
  g.play(1, idOf(g, 1, 'rumor'));
  // 謠言後：A 從 D 抽(D 沒牌) → A 沒拿到；B 從 A 抽走犯人
  assert.deepEqual(types(g, 1), ['culprit']);
  assert.equal(g.hands[0].length, 0);
  // 輪到下一位有牌的人：C 沒牌、D 沒牌、A 沒牌 → B
  assert.equal(g.turn, 1);
  const r = g.play(1, idOf(g, 1, 'culprit'));
  assert.ok(r.ended);
  assert.equal(g.result.kind, 'culprit');
  assert.deepEqual(g.result.points, [0, 2, 0, 0]);
});

test('共犯：犯人被抓時得 0 分（即使共犯就是偵探）', () => {
  const g = Game.custom(['A', 'B', 'C', 'D'], [['detective', 'ordinary'], ['culprit', 'trade'], ['ordinary'], ['rumor']], { skipFirst: true });
  g.accomplice[0] = true;
  g.play(0, idOf(g, 0, 'detective'), 1);
  assert.deepEqual(g.result.points, [0, 0, 1, 1]);
});

test('神犬：咬出犯人得 3 分；沒咬中時神犬交給對方', () => {
  let g = Game.custom(['A', 'B', 'C'], [['dog', 'ordinary'], ['culprit'], ['rumor']], { skipFirst: true });
  g.play(0, idOf(g, 0, 'dog'), 1, 0);
  assert.equal(g.result.kind, 'dog');
  assert.deepEqual(g.result.points, [3, 0, 1]);

  g = Game.custom(['A', 'B', 'C'], [['dog', 'ordinary'], ['alibi'], ['culprit', 'rumor']], { skipFirst: true });
  g.play(0, idOf(g, 0, 'dog'), 1, 0);
  assert.equal(g.phase, 'play');
  assert.deepEqual(types(g, 1), ['dog']);
  assert.equal(g.discard.at(-1).type, 'alibi');
});

test('情報交換：傳給左邊（下一位），大家同時', () => {
  const g = Game.custom(['A', 'B', 'C'], [['exchange', 'ordinary'], ['culprit', 'alibi'], ['rumor', 'witness']], { skipFirst: true });
  g.play(0, idOf(g, 0, 'exchange'));
  assert.equal(g.phase, 'choose');
  assert.deepEqual(g.pending.need, [0, 1, 2]);
  g.choose(0, idOf(g, 0, 'ordinary'));
  g.choose(1, idOf(g, 1, 'culprit'));
  assert.equal(g.phase, 'choose');
  g.choose(2, idOf(g, 2, 'witness'));
  assert.equal(g.phase, 'play');
  assert.deepEqual(types(g, 0), ['witness']);
  assert.deepEqual(types(g, 1), ['alibi', 'ordinary']);
  assert.deepEqual(types(g, 2), ['culprit', 'rumor']);
  assert.equal(g.turn, 1);
});

test('謠言：從右邊（上一位）抽，抽到的牌不會被再抽走', () => {
  const g = Game.custom(['A', 'B', 'C'], [['rumor', 'culprit'], ['alibi'], ['witness']], { skipFirst: true, seed: 3 });
  g.play(0, idOf(g, 0, 'rumor'));
  // A 從 C 抽 witness；B 從 A 抽 culprit；C 從 B 抽 alibi
  assert.deepEqual(types(g, 0), ['witness']);
  assert.deepEqual(types(g, 1), ['culprit']);
  assert.deepEqual(types(g, 2), ['alibi']);
});

test('交易：雙方互換；對方沒牌不能選', () => {
  const g = Game.custom(['A', 'B', 'C'], [['trade', 'culprit'], ['alibi', 'rumor'], []], { skipFirst: true });
  const o = g.playOptions(0)[idOf(g, 0, 'trade')];
  assert.deepEqual(o.targets, [1]);
  assert.equal(g.play(0, idOf(g, 0, 'trade'), 2).ok, false);
  g.play(0, idOf(g, 0, 'trade'), 1);
  g.choose(1, idOf(g, 1, 'alibi'));
  g.choose(0, idOf(g, 0, 'culprit'));
  assert.deepEqual(types(g, 0), ['alibi']);
  assert.deepEqual(types(g, 1), ['culprit', 'rumor']);
});

test('交易：手上只剩交易一張 → 沒有效果', () => {
  const g = Game.custom(['A', 'B', 'C'], [['trade'], ['culprit', 'rumor'], ['alibi']], { skipFirst: true });
  const o = g.playOptions(0)[idOf(g, 0, 'trade')];
  assert.equal(o.noEffect, true);
  g.play(0, idOf(g, 0, 'trade'));
  assert.equal(g.turn, 1);
});

test('警部：犯人打出犯人卡時被警部押中 → 警部 3 分、犯人陣營 0', () => {
  const g = Game.custom(['A', 'B', 'C', 'D'], [['inspector', 'ordinary'], ['culprit', 'rumor'], ['accomplice', 'alibi'], ['witness']],
    { skipFirst: true, options: { inspector: true } });
  g.play(0, idOf(g, 0, 'inspector'), 1);
  assert.deepEqual(g.inspector && [g.inspector.by, g.inspector.target], [0, 1]);
  g.play(1, idOf(g, 1, 'rumor'));
  // 謠言把牌打亂了；直接設定讓 B 只剩犯人卡來測結算
  g.hands = [[{ id: 90, type: 'ordinary' }], [{ id: 91, type: 'culprit' }], [{ id: 92, type: 'alibi' }], []];
  g.accomplice[2] = true;
  g.turn = 1;
  g.play(1, 91);
  assert.equal(g.result.inspector, 0);
  assert.deepEqual(g.result.points, [3, 0, 0, 1]);
});

test('少年：開局互相知道', () => {
  const g = Game.custom(['A', 'B', 'C'], [['first', 'boy'], ['culprit'], ['alibi']], { options: { boy: true } });
  const a = g.view(0).log.filter((e) => e.private);
  const b = g.view(1).log.filter((e) => e.private);
  const c = g.view(2).log.filter((e) => e.private);
  assert.ok(a.some((e) => e.data.kind === 'boy' && e.data.culprit === 1));
  assert.ok(b.some((e) => e.data.kind === 'boy' && e.data.boy === 0));
  assert.equal(c.length, 0);
});

test('沒有手牌的人被跳過', () => {
  const g = Game.custom(['A', 'B', 'C', 'D'], [['ordinary', 'alibi'], [], ['culprit', 'rumor'], []], { skipFirst: true });
  g.play(0, idOf(g, 0, 'ordinary'));
  assert.equal(g.turn, 2);
});

test('view 不洩漏別人的手牌', () => {
  const g = new Game(NAMES.slice(0, 5), {}, 11);
  for (let s = 0; s < 5; s++) {
    const v = g.view(s);
    assert.equal(v.hand.length, 4);
    const json = JSON.stringify(v);
    for (let o = 0; o < 5; o++) {
      if (o === s) continue;
      for (const c of g.hands[o]) assert.ok(!json.includes(`{"id":${c.id},"type":"${c.type}"}`), 'leaked card');
    }
  }
  const spect = g.view(null);
  assert.equal(spect.hand, null);
});

// ---------- 隨機模擬：大量亂打，檢查不會卡住、牌不會變多變少 ----------
function randomPlayout(n, seed, options) {
  const rng = mulberry32(seed);
  const g = new Game(NAMES.slice(0, n), options, seed);
  let steps = 0;
  while (g.phase !== 'ended') {
    steps++;
    if (steps > 2000) throw new Error('遊戲卡住');
    assert.equal(countAll(g), 4 * n, 'card count changed');
    assert.ok(g.hands.some((h) => h.length > 0));
    // 犯人卡一定還在某人手上
    assert.ok(g.holderOf('culprit') >= 0, 'culprit missing');
    for (const h of g.hands) assert.ok(h.length <= 4, 'hand > 4');
    if (g.phase === 'play') {
      const s = g.turn;
      assert.ok(g.hands[s].length > 0, 'turn player has no cards');
      const opts = g.playOptions(s);
      const ids = Object.keys(opts).map(Number);
      assert.ok(ids.length > 0, `no legal play: ${g.hands[s].map((c) => c.type)}`);
      const id = ids[Math.floor(rng() * ids.length)];
      const o = opts[id];
      const target = o.targets ? o.targets[Math.floor(rng() * o.targets.length)] : undefined;
      const r = g.play(s, id, target, Math.floor(rng() * 4));
      assert.ok(r.ok, r.error);
    } else if (g.phase === 'choose') {
      for (const s of g.pending.need) {
        if (g.pending && g.pending.choices[s] == null) {
          const h = g.hands[s];
          const r = g.choose(s, h[Math.floor(rng() * h.length)].id);
          assert.ok(r.ok, r.error);
        }
      }
    }
  }
  assert.equal(countAll(g), 4 * n);
  const pts = g.result.points;
  assert.equal(pts.length, n);
  assert.ok(pts.every((p) => [0, 1, 2, 3].includes(p)));
  return g;
}

test('隨機模擬 6000 局（3–8 人、含擴充）', () => {
  const kinds = {};
  let seed = 1;
  for (let n = 3; n <= 8; n++) {
    for (let k = 0; k < 500; k++) {
      for (const options of [{}, { inspector: true, boy: true }]) {
        const g = randomPlayout(n, seed++, options);
        kinds[g.result.kind] = (kinds[g.result.kind] || 0) + 1;
        if (g.result.inspector != null) kinds.inspectorHit = (kinds.inspectorHit || 0) + 1;
      }
    }
  }
  console.log('結局分布', kinds);
  assert.ok(kinds.culprit && kinds.detective && kinds.dog && kinds.inspectorHit);
});

test('存檔 / 讀檔', () => {
  const g = new Game(NAMES.slice(0, 4), { boy: true }, 5);
  const json = JSON.parse(JSON.stringify(g));
  const g2 = Game.restore(json);
  assert.deepEqual(g2.view(1), g.view(1));
  const s = g2.turn;
  const id = Number(Object.keys(g2.playOptions(s))[0]);
  assert.ok(g2.play(s, id).ok);
});

test('移動資訊：情報交換／謠言／交易會公開「誰傳給誰」（不含牌面）', () => {
  let g = Game.custom(['A', 'B', 'C'], [['exchange', 'ordinary'], ['culprit', 'alibi'], ['rumor', 'witness']], { skipFirst: true });
  g.play(0, idOf(g, 0, 'exchange'));
  g.choose(0, idOf(g, 0, 'ordinary')); g.choose(1, idOf(g, 1, 'culprit')); g.choose(2, idOf(g, 2, 'witness'));
  let mv = g.view(null).log.find((e) => e.data && e.data.move === 'exchange');
  assert.deepEqual(mv.data.moves, [[0, 1], [1, 2], [2, 0]]);
  assert.ok(!JSON.stringify(mv.data).includes('type'));

  g = Game.custom(['A', 'B', 'C'], [['rumor', 'culprit'], ['alibi'], []], { skipFirst: true, seed: 2 });
  g.play(0, idOf(g, 0, 'rumor'));
  mv = g.view(null).log.find((e) => e.data && e.data.move === 'rumor');
  // A 從 C(沒牌) 抽不到；B 從 A 抽；C 從 B 抽
  assert.deepEqual(mv.data.moves, [[0, 1], [1, 2]]);

  g = Game.custom(['A', 'B', 'C'], [['trade', 'culprit'], ['alibi', 'rumor'], ['witness']], { skipFirst: true });
  g.play(0, idOf(g, 0, 'trade'), 1);
  g.choose(0, idOf(g, 0, 'culprit')); g.choose(1, idOf(g, 1, 'alibi'));
  mv = g.view(2).log.find((e) => e.data && e.data.move === 'trade');
  assert.deepEqual(mv.data.moves, [[0, 1], [1, 0]]);
});

// ---------- 中英文字典 ----------
const I18N = require('../i18n.js');

test('字典：中英文的介面文字與紀錄樣板一一對應', () => {
  const zk = Object.keys(I18N.UI.zh).sort(), ek = Object.keys(I18N.UI.en).sort();
  assert.deepEqual(ek, zk);
  assert.deepEqual(Object.keys(I18N.LOG.en).sort(), Object.keys(I18N.LOG.zh).sort());
  for (const t of Object.keys(require('../engine.js').CARD_INFO)) {
    assert.ok(I18N.CARDS.zh[t] && I18N.CARDS.en[t], t);
  }
});

test('字典：隨機對局裡每一則紀錄都能翻成中英文', () => {
  const rng = mulberry32(99);
  const seenKeys = new Set();
  for (let k = 0; k < 400; k++) {
    const n = 3 + (k % 6);
    const g = new Game(NAMES.slice(0, n), { inspector: k % 2 === 0, boy: k % 3 === 0 }, 1000 + k);
    let steps = 0;
    while (g.phase !== 'ended' && steps++ < 2000) {
      if (g.phase === 'play') {
        const opts = g.playOptions(g.turn); const ids = Object.keys(opts).map(Number);
        const id = ids[Math.floor(rng() * ids.length)]; const o = opts[id];
        g.play(g.turn, id, o.targets ? o.targets[Math.floor(rng() * o.targets.length)] : undefined, 0);
      } else {
        for (const s of g.pending.need) if (g.pending && g.pending.choices[s] == null) g.choose(s, g.hands[s][0].id);
      }
    }
    for (const e of g.log) {
      if (e.m.k === 'end') continue;
      seenKeys.add(e.m.k);
      for (const lang of ['zh', 'en']) {
        I18N.setLang(lang);
        const txt = I18N.logText(e.m, g.names);
        assert.ok(txt && txt !== e.m.k && !/undefined/.test(txt), `${lang} ${e.m.k}: ${txt}`);
      }
    }
    for (const lang of ['zh', 'en']) {
      I18N.setLang(lang);
      const h = I18N.headline(g.result, (i) => g.names[i]);
      assert.ok(h && !/undefined/.test(h), h);
    }
  }
  I18N.setLang('zh');
  assert.ok(seenKeys.size >= 20, `only ${seenKeys.size} kinds of log seen`);
});

test('英文：用字一致、簡單（禁用舊詞／難字，"You" 不會接錯動詞）', () => {
  I18N.setLang('en');
  const texts = [];
  const fill = (f) => (typeof f === 'function' ? f('You', 'You', 'You') : f);
  for (const v of Object.values(I18N.UI.en)) texts.push(String(fill(v)));
  for (const c of Object.values(I18N.CARDS.en)) texts.push(c.name, c.text);
  const names = ['Ann', 'Ben', 'Cat'];
  const h = { n: (i) => names[i] || 'Ann', c: I18N.cb };
  for (const [k, f] of Object.entries(I18N.LOG.en)) {
    const cardT = k === 'play' || k === 'playNoEffect';   // 這兩種的 t 是卡牌種類，其他是玩家
    texts.push(f({ s: 0, t: cardT ? 'alibi' : 1, c: 'alibi', f: 1, to: 2, b: 1, o: 1, g: 'alibi', r: 'rumor', a: 0, cards: ['alibi'] }, h));
  }
  texts.push(I18N.rulesHTML(''));
  const all = texts.join('\n');
  // 固定名稱：犯人 = Culprit、共犯 = Accomplice、神犬 = Wonder Dog
  const plain = all.replace(/Criminal Dance/g, '');
  const banned = ['Criminal', 'Partner', 'Discoverer', 'Bystander', 'Police', 'Pace', 'your hand', 'match', 'dug', 'sniff', 'pounce', 'Expansion', 'discard', 'Autoplay', 'resolve', 'blindly'];
  for (const w of banned) assert.ok(!plain.includes(w), `English still uses "${w}"`);
  assert.ok(!/(?<!Wonder )\bDog\b/.test(plain), 'English uses "Dog" without "Wonder"');
  assert.equal(I18N.CARDS.en.culprit.name, 'Culprit');
  assert.equal(I18N.CARDS.en.accomplice.name, 'Accomplice');
  assert.equal(I18N.CARDS.en.dog.name, 'Wonder Dog');
  for (const bad of ['You is', 'You has', 'You’s', "You's", 'You was', 'You gets', 'You plays']) {
    assert.ok(!all.includes(bad), `grammar: "${bad}"`);
  }
  // 卡名在句子裡一律用 [方括號]
  for (const t of Object.keys(I18N.CARDS.en)) assert.equal(I18N.cb(t), `[${I18N.CARDS.en[t].name}]`);
  I18N.setLang('zh');
});

/*
 * 中文 / English 字典
 * 每台裝置自己選語言；規則引擎只送「訊息代碼」，由這裡翻成文字。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CDI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------- 卡牌 ----------------
  const CARDS = {
    zh: {
      first:      { name: '第一發現者', text: '持有者是起始玩家，第一回合必須先打出這張。沒有其他效果。' },
      culprit:    { name: '犯人',       text: '只有手上只剩這一張時才能打出。打出＝犯人（和共犯）獲勝！' },
      alibi:      { name: '不在場證明', text: '同時持有【犯人】和這張時，被偵探指認也能說「我不是犯人」。打出沒有效果。' },
      accomplice: { name: '共犯',       text: '打出後你成為共犯：犯人贏你就贏、犯人輸你就輸。（共犯本身不是犯人）' },
      detective:  { name: '偵探',       text: '手牌 3 張以下才能打出。指定一位玩家：他有犯人卡且沒有不在場證明 → 你獲勝！' },
      dog:        { name: '神犬',       text: '指定一位玩家，從他手牌盲抽一張丟掉並公開。是犯人卡 → 你獲勝！神犬卡交給那位玩家。' },
      witness:    { name: '目擊者',     text: '指定一位玩家，偷看他全部的手牌。' },
      ordinary:   { name: '普通人',     text: '沒有任何效果。' },
      exchange:   { name: '情報交換',   text: '所有有手牌的玩家各選一張，同時傳給左邊（下一位）玩家。' },
      rumor:      { name: '謠言',       text: '所有玩家同時從右邊（上一位）玩家手中隨機抽一張。' },
      trade:      { name: '交易',       text: '指定一位有手牌的玩家，雙方各選一張手牌面朝下互換。' },
      inspector:  { name: '警部',       text: '（擴充）持有時大家都看得到。手牌 3 張以下才能打出：放在一位玩家面前，遊戲結束時他是犯人 → 你獲勝（3 分）。' },
      boy:        { name: '少年',       text: '（擴充）開局時，你和犯人卡持有者會互相知道對方是誰。打出沒有效果。' },
    },
    en: {
      // 固定詞彙：[卡名] 用方括號；角色 the Culprit / an Accomplice；
      // 動作：play 打出、choose 選、pass 傳（情報交換）、take 拿（謠言）、swap 換（交易）、
      //       look at 看（目擊者）、find 找到（神犬）、catch 抓到（偵探）、throw away 丟掉
      first:      { name: 'First Finder',  text: 'You go first. You must play this card on your first turn. It has no other effect.' },
      culprit:    { name: 'Culprit',      text: 'You can only play this as your last card. When you play it, the Culprit and Accomplices win!' },
      alibi:      { name: 'Alibi',         text: 'If you have this and [Culprit], the Detective cannot catch you. No effect when you play it.' },
      accomplice: { name: 'Accomplice',       text: 'Play it to become the Culprit’s Accomplice. You win or lose with the Culprit. (You are not the Culprit.)' },
      detective:  { name: 'Detective',     text: 'Play only when you have 3 cards or fewer. Choose a player. If they have [Culprit] and no [Alibi], you win!' },
      dog:        { name: 'Wonder Dog',           text: 'Choose a player. Take one of their cards without looking. Everyone sees it. If it is [Culprit], you win! If not, it is thrown away and that player gets [Wonder Dog].' },
      witness:    { name: 'Witness',       text: 'Choose a player. Look at all of their cards.' },
      ordinary:   { name: 'Citizen',       text: 'No effect.' },
      exchange:   { name: 'Info Exchange', text: 'Everyone chooses one card and passes it to the left (next player) at the same time.' },
      rumor:      { name: 'Rumor',         text: 'Everyone takes one card at random from the right (previous player) at the same time.' },
      trade:      { name: 'Trade',         text: 'Choose a player who has cards. You both choose one card and swap.' },
      inspector:  { name: 'Inspector',     text: '(Extra card) Everyone can see who has it. Play only when you have 3 cards or fewer. Put it in front of a player. If that player is the Culprit at the end, you win (3 points).' },
      boy:        { name: 'Boy',           text: '(Extra card) At the start, you and the player with [Culprit] see each other. No effect when you play it.' },
    },
  };

  // ---------------- 介面文字 ----------------
  const UI = {
    zh: {
      appTitle: '犯人在跳舞', appSub: '手機連線版（自製・非官方）',
      lockHint: '請輸入密碼', lockPh: '密碼', lockBtn: '開始', lockChecking: '檢查中…', lockLoading: '載入卡牌中…',
      lockWrong: '密碼不對，請再試一次。', lockFail: '卡牌載入失敗，請檢查網路後再試一次。',
      lockNote: '每支手機只要輸入一次，之後會記住。大小寫都可以。',
      lockNoCrypto: '這個瀏覽器打不開加密的卡牌。請用 https 網址開啟，或更新瀏覽器。',
      langBtn: 'English', nickname: '你的暱稱', nickPh: '例如：小明',
      btnHost: '🏠 開房間（我是主持）', btnJoin: '📱 加入房間', btnPractice: '🤖 單機練習（和電腦玩）', btnRules: '📖 規則說明',
      previewOnly: '這個預覽版只有單機練習。多人連線版請用部署在 GitHub Pages 的網址開啟。',
      resumeHost: (c) => `↩︎ 恢復主持中的房間 ${c}`, rejoin: (c) => `↩︎ 重新加入房間 ${c}`,
      homeFoot: '玩家：3–8 人．每人一支手機看自己的手牌<br>主持裝置可以是其中一人的手機，或放在桌上的平板／電腦',
      back: '‹ 返回', hostTitle: '開房間', hostPlays: '這台裝置也要當玩家', hostPlaysHint: '關掉＝這台只當「桌面顯示」（適合平板／電腦放桌上）',
      expansionsRec: '擴充卡（說明書建議用法）', expansions: '擴充卡',
      useInspector: '使用【警部】', replaceDog: '替換【神犬】', useBoy: '使用【少年】', replaceWitness: '替換 1 張【目擊者】',
      winScore: '勝利分數', targetOpt: (t) => `先到 ${t} 分${t === 5 ? '（約 3–4 局）' : '（約 6–8 局）'}`,
      createRoom: '建立房間', joinTitle: '加入房間', codeLabel: '房號（主持人畫面上的 5 個字）', joinBtn: '加入',
      practiceTitle: '單機練習', practiceHint: '你和電腦玩家一起玩，不需要網路，適合先熟悉規則。', botCount: '電腦玩家人數',
      totalPlayers: (n) => `總人數：${n} 人`, start: '開始', practiceLabel: '單機練習',
      roomLabel: (c) => `房號 <b class="code-pill">${c}</b>`, roundN: (n) => `第 ${n} 局`, firstTo: (t) => `先到 ${t} 分`,
      speedBtn: (l) => `節奏：${l}`, sp_slow: '慢', sp_normal: '標準', sp_fast: '快', sp_tap: '手動',
      speedToast: (l) => `出牌節奏：${l}`, speedTitle: '出牌動畫節奏', sp_slow_d: '動畫停留比較久，看得比較清楚', sp_normal_d: '一般速度', sp_fast_d: '動畫比較短', sp_tap_d: '每一則都停住，點一下才看下一則', soundOn: '🔊 音效：開', soundOff: '🔇 音效：關', close: '關閉', speedToastManual: '出牌節奏：手動（每一則都要點一下才會繼續）',
      rulesBtn: '規則', leave: '離開', leaveYes: '確定離開', cancel: '取消',
      hostTag: '(主持)', youTag: '(你)', offline: '離線',
      joinPrompt: '請大家用手機加入：', copyLink: '複製連結', joined: '已加入房間', waitHost: '等待主持人開始遊戲…',
      playersTitle: (n) => `玩家（${n}/8）— 順時鐘座位順序`,
      seatHint: '請照實際圍坐的順序排（↑↓ 調整）。「左邊＝下一位」、「右邊＝上一位」會照這個順序算。',
      noOne: '還沒有人加入', addBot: '＋ 電腦玩家', shuffleSeats: '🔀 隨機座位', settings: '設定',
      matchReset: '上一場已結束，開始後分數會歸零。', roundsSoFar: (n) => `目前已玩 ${n} 局，分數會延續。`,
      needMore: (k) => `還差 ${k} 人才能開始`, startGame: '開始遊戲',
      settingsLine: (i, b, t) => `設定：警部 ${i ? '✔' : '✘'}　少年 ${b ? '✔' : '✘'}　先到 ${t} 分`,
      bAccomplice: '🦹共犯', bWatched: '👮被盯上', bHoldsInsp: '持有👮', bChosen: '已選', bChoosing: '選牌中', bAuto: '電腦代打',
      relYou: '你', relLeft: '左邊‧下一位', relRight: '右邊‧上一位', noCards: '沒牌', pts: (n) => `${n} 分`,
      turnOrder: '出牌順序（順時鐘 ➜）', listSep: '、',
      waitEx: (names) => `🔄 情報交換中：等待 ${names} 選牌`,
      waitTrade: (a, b, names) => `🤝 ${a} 和 ${b} 正在交易，等待 ${names} 選牌`,
      thinking: (n) => `🤔 ${n} 思考中`, turnOf: (n, mustFirst) => `⏳ 輪到 ${n} 出牌${mustFirst ? '（必須先打出第一發現者）' : ''}`,
      lastPlayed: '最後打出', playedN: (n) => `已出 ${n} 張`, viewLog: '看紀錄', playing: '🎬 播放中…',
      chooseEx: '🔄 情報交換', chooseTrade: '🤝 交易', chooseLine: (title, n) => `${title}：選一張牌給 ${n}`, leftNext: '（左邊‧下一位）',
      you: '你', confirmBelow: '按下方按鈕確定', tapToChoose: '點一張手牌來選擇', yourTurnTap: '👉 輪到你了！點一張發亮的牌',
      giveBtn: (c, n) => `把${c}給 ${n}`, selected: '已選：', playNoEffect: '打出（沒有效果）', chooseTarget: '選擇目標玩家：',
      nCards: (n) => `${n} 張`, dogPick: (n) => `🐕 從 ${n} 的手牌盲抽一張：`, playOn: (n, c) => `對 ${n} 打出${c}`, playCard: (c) => `打出${c}`,
      yourHand: (n) => `你的手牌（${n}）`, youCulprit: '你拿著犯人卡！', noHand: '你沒有手牌了（輪到你時會被跳過）。',
      logTitle: '遊戲紀錄（🔒＝只有你看得到）',
      rCulprit: '🕺犯人', rAccomplice: '🦹共犯', rDetective: '🔍偵探', rDog: '🐕神犬', rInspector: '👮警部',
      noHandShort: '（沒手牌）', champion: (names) => `🏆 總冠軍：${names}！`,
      thPlayer: '玩家', thRole: '身分', thRound: '本局', thTotal: '總分', handsHint: '下方小卡＝結束時每個人手上的牌',
      newMatch: '再來一場（分數歸零）', nextRound: '下一局 ➜', toLobby: '回到大廳（加人／換座位）',
      sbBtn: '計分', sbTitle: '計分表', sbKicker: (n) => `第 ${n} 局結束`, sbRounds: (n) => `每局得分（共 ${n} 局）`,
      sbWaitHost: '等房主開始下一局…', sbSeeRound: '看本局結果',
      toSettings: '⚙️ 回到設定', toSettingsRestart: '⚙️ 改設定重來',
      dashTitle: '比賽結束', dashKicker: (n) => `共玩了 ${n} 局`, dashChamp: '冠軍', dashChamps: '並列冠軍', dashYouWin: '你是冠軍！🎉',
      dashChart: '分數走勢', chartGoal: (n) => `目標 ${n} 分`, chartRounds: '第幾局 →', chartStart: '開始時',
      dashAwards: '本場之最', awCatch: '抓到犯人最多次', awEscape: '犯人逃脫最多次', awCulprit: '最常拿到犯人牌', awTimes: (n) => `${n} 次`,
      dashFinal: '最終排名', dashAgain: '🔁 再來一場（同樣設定）', dashWaitHost: '等房主選擇：再來一場，或回到設定',
      dashSeeLast: '看最後一局結果', dashOpen: '看總結',
      autoOn: (n) => `🤖 電腦代打：${n}`, autoOff: (n) => `取消代打：${n}`,
      abortConfirm: '確定中止本局？', no: '不要', abort: '中止本局', practiceControls: '練習控制', hostControls: '主持人控制',
      connecting: '連線中…', creatingRoom: '正在建立房間…', disconnected: '連線中斷，正在重新連線…', notConnected: '還沒連上主持裝置，請稍候',
      ok: '知道了', defaultPlayer: '玩家', defaultHost: '主持人', defaultMe: '我', botFallback: '電腦',
      restored: '已恢復房間，等待玩家自動重新連線…', enterName: '請輸入暱稱', enterCode: '請輸入房號', errBadHello: '連線資料不正確，請重新整理後再試一次。',
      copied: '已複製連結，傳給朋友吧！', historyTitle: '出牌紀錄',
      // 錯誤
      errGameRunning: '遊戲進行中，請等主持人「回到大廳」後再加入。', errFull: '房間已滿（最多 8 人）。', errKicked: '你被主持人移出房間了。',
      errMin3: '至少要 3 位玩家', errMax8: '最多 8 位玩家', errNotStarted: '遊戲還沒開始', errUnknownAction: '未知的動作',
      errNoCard: '你沒有這張牌', errEnded: '這局已結束', errChoosing: '正在等待大家選牌', errNotTurn: '還沒輪到你',
      errFirst: '第一回合必須先打出【第一發現者】', errCulprit: '【犯人】只有在手上只剩這一張時才能打出',
      errThree: (c) => `${c}要手牌 3 張以下才能打出`, errCannot: '現在不能打這張', errTarget: '請選擇一位有效的目標玩家',
      errNoChoose: '現在不需要選牌', errNotYouChoose: '這次不需要你選牌', errChosen: '你已經選好了', errUnknown: '未知的卡牌',
      netNoPeer: '無法載入連線元件（PeerJS），請確認網路。', netCodeBusy: (c, k) => `房號 ${c} 暫時被佔用，重試中…（${k}/6）`,
      netCodeTaken: (c) => `房號 ${c} 已被使用，請換一個房號。`, netServer: '連線伺服器有問題，重試中…',
      netBrowser: '這個瀏覽器不支援 WebRTC，請改用 Safari / Chrome。', netHostLost: '暫時連不到主持裝置，重試中…',
      netNoRoom: (c) => `找不到房間 ${c}，重試中…（請確認房號、主持裝置是否開著）`, netUnstable: '網路不穩，重試中…',
      // 動畫
      yourTurnTitle: '👉 輪到你了！', yourTurnSub: '選一張發亮的牌打出',
      tapNext: '👆 點一下看下一則', tapContinue: '點一下繼續', skipAll: '全部略過 ⏩',
      sPlays: (c) => `打出${c}`, sNoEffect: '（沒有效果）', sFirst: '「發生了一起案件！犯人就在我們之中！」',
      sAccomplice: (n) => `${n}成為共犯了！`, sWitness: (n) => `偷看 ${n} 的手牌…`, youObj: '你',
      sRumor: '大家同時從右邊（上一位）玩家抽一張牌', sExchange: '每人選一張牌，傳給左邊（下一位）玩家',
      sTrade: (n) => `和 ${n} 各選一張牌交換`, sInspector: (n) => `放在 ${n} 面前：「我盯上你了。」`,
      sCulpritTitle: '打出最後一張牌…', sCulpritReveal: (c) => `是${c}！`,
      sAskYou: '「你是犯人嗎？」', sAsk: (n) => `「${n}，你是犯人嗎？」`,
      sCaught: (n) => `🎯 抓到了！${n}就是犯人！`, sNotMe: (n) => `${n}：「我不是犯人。」`,
      sDogTitle: (c) => `放出${c}！`, sDogSub: (n) => `撲向 ${n} 的手牌…`, sDogCaught: (c) => `🐕 咬出了${c}！`,
      sDogMiss: (c) => `咬出了${c}（丟棄）`, sDogNow: (n) => `神犬卡現在在 ${n} 手上`,
      mvExchange: '🔄 情報交換', mvRumor: '🗣️ 謠言', mvTrade: '🤝 交易',
      mvSubExchange: '每人把一張牌傳給左邊（下一位）', mvSubRumor: '每人從右邊（上一位）抽走一張牌', mvSubTrade: (a, b) => `${a} ⇄ ${b} 各給對方一張牌`,
      gotFrom: (n, rumor) => `⬅️ 從 ${n} ${rumor ? '抽到' : '收到'}`, gaveTo: (n, rumor) => (rumor ? `➡️ 被 ${n} 抽走` : `➡️ 傳給 ${n}`),
      tradeMine: '🔒 你給出 ➜ 換到', witnessHand: (n) => `🔒 ${n} 的手牌：`, exDoneTitle: '🔄 情報交換完成',
      endTitle: '🎬 本局結束', endYou: (p) => `你這局 <b>+${p}</b> 分`, startTitle: (n) => `第 ${n} 局開始！`, startSub: (n) => `第一發現者：${n}`,
      onlyYou: '🔒 只有你知道', newBadge: '新', tClockwise: '順時鐘', tSwap: '交換', tReady: (d, n) => `${d}/${n} 已選好`,
      // 結算標題
      hCulprit: (c) => `犯人 ${c} 成功逃脫！犯人陣營獲勝。`, hDetective: (d, c) => `偵探 ${d} 抓到了犯人 ${c}！`,
      hDog: (d, c) => `神犬（${d}）咬出了犯人 ${c}！`, hInspector: (c, i) => `${c} 打出了犯人卡…但警部 ${i} 早就盯上他了！`,
      hInspAlso: (i) => ` 警部 ${i} 也押對了！`,
    },
    en: {
      appTitle: 'Criminal Dance', appSub: 'Phone version (fan-made, not official)',
      lockHint: 'Enter the password', lockPh: 'Password', lockBtn: 'Start', lockChecking: 'Checking…', lockLoading: 'Loading the cards…',
      lockWrong: 'Wrong password. Please try again.', lockFail: 'Could not load the cards. Check your internet and try again.',
      lockNote: 'You only need to type it once on each phone. Capital or small letters both work.',
      lockNoCrypto: 'This browser cannot open the locked cards. Open the https link, or update your browser.',
      langBtn: '中文', nickname: 'Your name', nickPh: 'e.g. Alex',
      btnHost: '🏠 Make a room (I am the host)', btnJoin: '📱 Join a room', btnPractice: '🤖 Practice with computer players', btnRules: '📖 How to play',
      previewOnly: 'This preview has practice only. To play with friends, use the version on GitHub Pages.',
      resumeHost: (c) => `↩︎ Go back to my room ${c}`, rejoin: (c) => `↩︎ Join room ${c} again`,
      homeFoot: '3–8 players. Each player uses their own phone.<br>The host can be one player’s phone, or a tablet or laptop on the table.',
      back: '‹ Back', hostTitle: 'Make a room', hostPlays: 'This device is also a player', hostPlaysHint: 'Off = this device only shows the table (good for a tablet or laptop)',
      expansionsRec: 'Extra cards (as the rulebook suggests)', expansions: 'Extra cards',
      useInspector: 'Use [Inspector]', replaceDog: 'It replaces [Wonder Dog]', useBoy: 'Use [Boy]', replaceWitness: 'It replaces one [Witness]',
      winScore: 'Points to win', targetOpt: (t) => `First to ${t} points${t === 5 ? ' (about 3–4 rounds)' : ' (about 6–8 rounds)'}`,
      createRoom: 'Make room', joinTitle: 'Join a room', codeLabel: 'Room code (5 letters on the host’s screen)', joinBtn: 'Join',
      practiceTitle: 'Practice', practiceHint: 'Play with computer players. You do not need the internet. It is a good way to learn the rules.', botCount: 'Computer players',
      totalPlayers: (n) => `Players in total: ${n}`, start: 'Start', practiceLabel: 'Practice',
      roomLabel: (c) => `Room <b class="code-pill">${c}</b>`, roundN: (n) => `Round ${n}`, firstTo: (t) => `First to ${t} points`,
      speedBtn: (l) => `Speed: ${l}`, sp_slow: 'Slow', sp_normal: 'Normal', sp_fast: 'Fast', sp_tap: 'Tap',
      speedToast: (l) => `Speed: ${l}`, speedTitle: 'Animation speed', sp_slow_d: 'Animations stay longer', sp_normal_d: 'The usual speed', sp_fast_d: 'Shorter animations', sp_tap_d: 'Each message waits until you tap', soundOn: '🔊 Sound: on', soundOff: '🔇 Sound: off', close: 'Close', speedToastManual: 'Speed: Tap (tap the screen to see the next message)',
      rulesBtn: 'Rules', leave: 'Leave', leaveYes: 'Yes, leave', cancel: 'Cancel',
      hostTag: '(host)', youTag: '(you)', offline: 'offline',
      joinPrompt: 'Join on your phone:', copyLink: 'Copy link', joined: 'You joined room', waitHost: 'Waiting for the host to start…',
      playersTitle: (n) => `Players (${n}/8), in seat order (clockwise)`,
      seatHint: 'Put the players in the order you sit, going clockwise (use ↑↓). Left = next player. Right = previous player.',
      noOne: 'No one has joined yet', addBot: '+ Computer player', shuffleSeats: '🔀 Mix up seats', settings: 'Settings',
      matchReset: 'The last game is over. Points go back to 0 when you start.', roundsSoFar: (n) => `${n} round${n === 1 ? '' : 's'} played. Points carry on.`,
      needMore: (k) => `Need ${k} more player${k === 1 ? '' : 's'}`, startGame: 'Start',
      settingsLine: (i, b, t) => `Settings: Inspector ${i ? '✔' : '✘'} · Boy ${b ? '✔' : '✘'} · First to ${t} points`,
      bAccomplice: '🦹 Accomplice', bWatched: '👮 Watched', bHoldsInsp: 'Has 👮', bChosen: 'Ready', bChoosing: 'Choosing', bAuto: 'Auto',
      relYou: 'You', relLeft: 'Left (next)', relRight: 'Right (prev)', noCards: 'No cards', pts: (n) => `${n} point${n === 1 ? '' : 's'}`,
      turnOrder: 'Turn order (clockwise ➜)', listSep: ', ',
      waitEx: (names) => `🔄 Info Exchange: waiting for ${names}`,
      waitTrade: (a, b, names) => `🤝 Trade between ${a} and ${b}: waiting for ${names}`,
      thinking: (n) => `🤔 Thinking: ${n}`, turnOf: (n, mustFirst) => `⏳ Turn: ${n}${mustFirst ? ' (must play [First Finder])' : ''}`,
      lastPlayed: 'Last card played', playedN: (n) => `${n} played`, viewLog: 'List', playing: '🎬 Playing…',
      chooseEx: '🔄 Info Exchange', chooseTrade: '🤝 Trade', chooseLine: (title, n) => `${title}: choose a card for ${n}`, leftNext: '(left, next player)',
      you: 'You', confirmBelow: 'Tap the button below', tapToChoose: 'Tap one of your cards', yourTurnTap: '👉 Your turn! Tap a card that glows',
      giveBtn: (c, n) => `Give ${c} to ${n}`, selected: 'You chose:', playNoEffect: 'Play it (no effect)', chooseTarget: 'Choose a player:',
      nCards: (n) => `${n} card${n === 1 ? '' : 's'}`, dogPick: (n) => `🐕 Take one card from ${n} (you cannot see them):`, playOn: (n, c) => `Play ${c} on ${n}`, playCard: (c) => `Play ${c}`,
      yourHand: (n) => `Your cards (${n})`, youCulprit: 'You have [Culprit]!', noHand: 'You have no cards. Your turns will be skipped.',
      logTitle: 'What happened (🔒 = only you can see)',
      rCulprit: '🕺 Culprit', rAccomplice: '🦹 Accomplice', rDetective: '🔍 Detective', rDog: '🐕 Wonder Dog', rInspector: '👮 Inspector',
      noHandShort: '(no cards)', champion: (names) => `🏆 Winner: ${names}!`,
      thPlayer: 'Player', thRole: 'Role', thRound: 'This round', thTotal: 'Total', handsHint: 'Small cards = the cards each player had at the end',
      newMatch: 'New game (points back to 0)', nextRound: 'Next round ➜', toLobby: 'Back to the room (add players / change seats)',
      sbBtn: 'Scores', sbTitle: 'Score table', sbKicker: (n) => `End of round ${n}`, sbRounds: (n) => `Points in each round (${n} round${n === 1 ? '' : 's'})`,
      sbWaitHost: 'Waiting for the host to start the next round…', sbSeeRound: 'See this round',
      toSettings: '⚙️ Settings', toSettingsRestart: '⚙️ Settings (restart)',
      dashTitle: 'Game over', dashKicker: (n) => `${n} round${n === 1 ? '' : 's'} played`, dashChamp: 'Winner', dashChamps: 'Joint winners', dashYouWin: 'You win! 🎉',
      dashChart: 'Points after each round', chartGoal: (n) => `Goal ${n}`, chartRounds: 'Round →', chartStart: 'Start',
      dashAwards: 'Highlights', awCatch: 'Caught the Culprit most', awEscape: 'Got away as the Culprit most', awCulprit: 'Had the Culprit card most', awTimes: (n) => `${n} time${n === 1 ? '' : 's'}`,
      dashFinal: 'Final ranking', dashAgain: '🔁 Play again (same settings)', dashWaitHost: 'Waiting for the host: play again, or go to settings',
      dashSeeLast: 'See the last round', dashOpen: 'Final results',
      autoOn: (n) => `🤖 Let the computer play for ${n}`, autoOff: (n) => `Stop the computer for ${n}`,
      abortConfirm: 'Stop this round?', no: 'No', abort: 'Stop round', practiceControls: 'Practice controls', hostControls: 'Host controls',
      connecting: 'Connecting…', creatingRoom: 'Making the room…', disconnected: 'Connection lost. Trying again…', notConnected: 'Not connected to the host yet. Please wait.',
      ok: 'OK', defaultPlayer: 'Player', defaultHost: 'Host', defaultMe: 'Me', botFallback: 'Bot',
      restored: 'Your room is back. Waiting for players to connect again…', enterName: 'Please enter your name.', enterCode: 'Please enter the room code.', errBadHello: 'Something is wrong with this connection. Please reload and try again.',
      copied: 'Link copied. Send it to your friends!', historyTitle: 'Cards played',
      errGameRunning: 'A round is being played. Please wait until the host goes back to the room.', errFull: 'The room is full (8 players).', errKicked: 'The host removed you from the room.',
      errMin3: 'You need at least 3 players.', errMax8: 'You can have up to 8 players.', errNotStarted: 'The round has not started.', errUnknownAction: 'Unknown action.',
      errNoCard: 'You do not have this card.', errEnded: 'This round is over.', errChoosing: 'Waiting for everyone to choose.', errNotTurn: 'It is not your turn.',
      errFirst: 'First, you must play [First Finder].', errCulprit: 'You can only play [Culprit] as your last card.',
      errThree: (c) => `You can only play ${c} when you have 3 cards or fewer.`, errCannot: 'You cannot play this card now.', errTarget: 'Please choose a player.',
      errNoChoose: 'There is nothing to choose now.', errNotYouChoose: 'You do not need to choose this time.', errChosen: 'You already chose.', errUnknown: 'Unknown card.',
      netNoPeer: 'Could not load the connection tool (PeerJS). Please check your internet.', netCodeBusy: (c, k) => `The room code (${c}) is busy. Trying again… (${k}/6)`,
      netCodeTaken: (c) => `The room code (${c}) is already used. Please make a new room.`, netServer: 'Problem with the connection server. Trying again…',
      netBrowser: 'This browser cannot connect. Please use Safari or Chrome.', netHostLost: 'Cannot reach the host. Trying again…',
      netNoRoom: (c) => `Cannot find room ${c}. Trying again… (Check the code. Is the host’s screen on?)`, netUnstable: 'The internet is slow. Trying again…',
      // 動畫（名字 n 可能是 "You"，所以句子不用 n 當主詞）
      yourTurnTitle: '👉 Your turn!', yourTurnSub: 'Play a card that glows',
      tapNext: '👆 Tap for the next message', tapContinue: 'Tap to go on', skipAll: 'Skip all ⏩',
      sPlays: (c) => `plays ${c}`, sNoEffect: '(no effect)', sFirst: '“A crime has happened! The Culprit is one of us!”',
      sAccomplice: (n) => `New Accomplice: ${n}!`, sWitness: (n, me) => (me ? 'looks at all your cards…' : `looks at all the cards of ${n}…`), youObj: 'you',
      sRumor: 'Everyone takes one card from the right (previous player)', sExchange: 'Everyone passes one card to the left (next player)',
      sTrade: (n) => `swaps one card with ${n}`, sInspector: (n) => `in front of ${n}: “I am watching you.”`,
      sCulpritTitle: 'plays the last card…', sCulpritReveal: (c) => `It is ${c}!`,
      sAskYou: '“Are you the Culprit?”', sAsk: (n) => `“${n}, are you the Culprit?”`,
      sCaught: (n) => `🎯 Caught! The Culprit is ${n}!`, sNotMe: (n) => `${n}: “I am not the Culprit.”`,
      sDogTitle: (c) => `plays ${c}!`, sDogSub: (n, me) => (me ? 'The Wonder Dog jumps at your cards…' : `The Wonder Dog jumps at the cards of ${n}…`), sDogCaught: (c) => `🐕 The Wonder Dog found ${c}!`,
      sDogMiss: (c) => `The Wonder Dog found ${c}. It is thrown away.`, sDogNow: (n) => `[Wonder Dog] goes to ${n}.`,
      mvExchange: '🔄 Info Exchange', mvRumor: '🗣️ Rumor', mvTrade: '🤝 Trade',
      mvSubExchange: 'Everyone passes one card to the left (next player)', mvSubRumor: 'Everyone takes one card from the right (previous player)', mvSubTrade: (a, b) => `${a} and ${b} swap one card`,
      gotFrom: (n, rumor) => (rumor ? `⬅️ You took from ${n}` : `⬅️ You got from ${n}`), gaveTo: (n, rumor) => (rumor ? `➡️ ${n} took from you` : `➡️ You passed to ${n}`),
      tradeMine: '🔒 You gave ➜ You got', witnessHand: (n) => `🔒 Cards of ${n}:`, exDoneTitle: '🔄 Info Exchange is done',
      endTitle: '🎬 Round over', endYou: (p) => `You get <b>+${p}</b> point${p === 1 ? '' : 's'} this round`, startTitle: (n) => `Round ${n} starts!`, startSub: (n) => `First Finder: ${n}`,
      onlyYou: '🔒 Only you know', newBadge: 'NEW', tClockwise: 'clockwise', tSwap: 'swap', tReady: (d, n) => `${d}/${n} ready`,
      hCulprit: (c) => `The Culprit, ${c}, got away! The Culprit and Accomplices win.`, hDetective: (d, c) => `Detective ${d} caught the Culprit, ${c}!`,
      hDog: (d, c) => `${d} played [Wonder Dog] and found the Culprit, ${c}!`, hInspector: (c, i) => `${c} played [Culprit]… but the Inspector (${i}) was right!`,
      hInspAlso: (i) => ` The Inspector (${i}) was right too!`,
    },
  };

  // ---------------- 遊戲紀錄（引擎送代碼，這裡組句子） ----------------
  // h.n(seat) = 名字；h.c(type) = 【卡名】/[Card]
  const LOG = {
    zh: {
      start: (p, h) => `第一發現者是 ${h.n(p.s)}，遊戲開始！`,
      boyPublic: () => '少年在場：大家閉眼，少年與犯人卡持有者睜眼互看了一眼…',
      boySelf: (p, h) => `你同時拿到${h.c('boy')}和${h.c('culprit')}。`,
      boyKnows: (p, h) => `你是少年：犯人卡在 ${h.n(p.c)} 手上！`,
      boySeen: (p, h) => `少年是 ${h.n(p.b)}——他知道犯人卡在你手上。`,
      playNoEffect: (p, h) => `${h.n(p.s)} 打出${h.c(p.t)}（沒有效果）`,
      playFirst: (p, h) => `${h.n(p.s)} 打出${h.c('first')}：「發生了一起案件！犯人就在我們之中！」`,
      play: (p, h) => `${h.n(p.s)} 打出${h.c(p.t)}`,
      playAccomplice: (p, h) => `${h.n(p.s)} 打出${h.c('accomplice')}，成為共犯！`,
      playCulprit: (p, h) => `${h.n(p.s)} 打出最後一張牌${h.c('culprit')}！`,
      detCaught: (p, h) => `${h.n(p.s)} 打出${h.c('detective')}指著 ${h.n(p.t)}：「你就是犯人！」──抓到了！`,
      detMiss: (p, h) => `${h.n(p.s)} 打出${h.c('detective')}問 ${h.n(p.t)}：「你是犯人嗎？」${h.n(p.t)}：「我不是犯人。」`,
      witness: (p, h) => `${h.n(p.s)} 打出${h.c('witness')}，偷看了 ${h.n(p.t)} 的手牌`,
      witnessSaw: (p, h) => `你看到 ${h.n(p.t)} 的手牌：${p.cards.map(h.c).join('') || '（沒有手牌）'}`,
      seen: (p, h) => `${h.n(p.s)} 看過你的手牌了`,
      dogCaught: (p, h) => `${h.n(p.s)} 放出${h.c('dog')}撲向 ${h.n(p.t)}──咬出了${h.c('culprit')}！`,
      dogMiss: (p, h) => `${h.n(p.s)} 放出${h.c('dog')}撲向 ${h.n(p.t)}，咬出了${h.c(p.c)}（丟棄）。神犬現在在 ${h.n(p.t)} 手上。`,
      playRumor: (p, h) => `${h.n(p.s)} 打出${h.c('rumor')}：大家同時從右邊（上一位）玩家抽一張牌`,
      rumorGot: (p, h) => `謠言：你從 ${h.n(p.f)} 抽到${h.c(p.c)}`,
      rumorGave: (p, h) => `謠言：${h.n(p.to)} 從你手中抽走了${h.c(p.c)}`,
      rumorDone: () => '謠言：大家各從右邊（上一位）抽了一張牌。',
      playExchange: (p, h) => `${h.n(p.s)} 打出${h.c('exchange')}：每人選一張牌傳給左邊（下一位）`,
      playTrade: (p, h) => `${h.n(p.s)} 打出${h.c('trade')}，和 ${h.n(p.t)} 各選一張牌交換`,
      playInspector: (p, h) => `${h.n(p.s)} 把${h.c('inspector')}放在 ${h.n(p.t)} 面前：「我盯上你了。」`,
      exGave: (p, h) => `情報交換：你把${h.c(p.c)}傳給 ${h.n(p.to)}`,
      exGot: (p, h) => `情報交換：你從 ${h.n(p.f)} 收到${h.c(p.c)}`,
      exDone: () => '情報交換完成。',
      tradeMine: (p, h) => `交易：你給 ${h.n(p.o)}${h.c(p.g)}，換到${h.c(p.r)}`,
      tradeDone: (p, h) => `${h.n(p.a)} 和 ${h.n(p.b)} 完成交易。`,
    },
    en: {
      start: (p, h) => `${h.n(p.s)} is the First Finder. The round starts!`,
      boyPublic: () => 'The Boy is in this round. Everyone closed their eyes. The Boy and the Culprit saw each other.',
      boySelf: (p, h) => `You have both ${h.c('boy')} and ${h.c('culprit')}.`,
      boyKnows: (p, h) => `You are the Boy. ${h.n(p.c)} has [Culprit]!`,
      boySeen: (p, h) => `${h.n(p.b)} is the Boy. The Boy knows you have [Culprit].`,
      playNoEffect: (p, h) => `${h.n(p.s)} played ${h.c(p.t)} (no effect)`,
      playFirst: (p, h) => `${h.n(p.s)} played ${h.c('first')}: “A crime has happened! The Culprit is one of us!”`,
      play: (p, h) => `${h.n(p.s)} played ${h.c(p.t)}`,
      playAccomplice: (p, h) => `${h.n(p.s)} played ${h.c('accomplice')} and is now an Accomplice!`,
      playCulprit: (p, h) => `${h.n(p.s)} played the last card: ${h.c('culprit')}!`,
      detCaught: (p, h) => `${h.n(p.s)} played ${h.c('detective')} on ${h.n(p.t)}: “You are the Culprit!” Caught!`,
      detMiss: (p, h) => `${h.n(p.s)} played ${h.c('detective')} on ${h.n(p.t)}: “Are you the Culprit?” ${h.n(p.t)}: “No, I am not.”`,
      witness: (p, h) => `${h.n(p.s)} played ${h.c('witness')} and looked at the cards of ${h.n(p.t)}`,
      witnessSaw: (p, h) => `Cards of ${h.n(p.t)}: ${p.cards.map(h.c).join(' ') || '(no cards)'}`,
      seen: (p, h) => `${h.n(p.s)} looked at your cards`,
      dogCaught: (p, h) => `${h.n(p.s)} played ${h.c('dog')} on ${h.n(p.t)}. The Wonder Dog found ${h.c('culprit')}!`,
      dogMiss: (p, h) => `${h.n(p.s)} played ${h.c('dog')} on ${h.n(p.t)}. The Wonder Dog found ${h.c(p.c)}. It is thrown away. ${h.n(p.t)} now has [Wonder Dog].`,
      playRumor: (p, h) => `${h.n(p.s)} played ${h.c('rumor')}: everyone takes one card from the right`,
      rumorGot: (p, h) => `Rumor: you took ${h.c(p.c)} from ${h.n(p.f)}`,
      rumorGave: (p, h) => `Rumor: ${h.n(p.to)} took ${h.c(p.c)} from you`,
      rumorDone: () => 'Rumor: everyone took one card from the right.',
      playExchange: (p, h) => `${h.n(p.s)} played ${h.c('exchange')}: everyone passes one card to the left`,
      playTrade: (p, h) => `${h.n(p.s)} played ${h.c('trade')}: ${h.n(p.s)} and ${h.n(p.t)} swap one card`,
      playInspector: (p, h) => `${h.n(p.s)} put ${h.c('inspector')} in front of ${h.n(p.t)}: “I am watching you.”`,
      exGave: (p, h) => `Info Exchange: you passed ${h.c(p.c)} to ${h.n(p.to)}`,
      exGot: (p, h) => `Info Exchange: you got ${h.c(p.c)} from ${h.n(p.f)}`,
      exDone: () => 'Info Exchange is done.',
      tradeMine: (p, h) => `Trade: you gave ${h.c(p.g)} to ${h.n(p.o)} and got ${h.c(p.r)}`,
      tradeDone: (p, h) => `${h.n(p.a)} and ${h.n(p.b)} swapped one card.`,
    },
  };

  const BOT_NAMES = {
    zh: ['小黑', '阿福', '咪咪', '大偵', '老王', '花花', '阿柴', '豆豆'],
    en: ['Ace', 'Bella', 'Coco', 'Dex', 'Echo', 'Finn', 'Gigi', 'Hank'],
  };

  let lang = 'zh';
  function setLang(l) { lang = l === 'en' ? 'en' : 'zh'; }
  function getLang() { return lang; }
  function t(key, ...a) {
    let v = UI[lang][key];
    if (v === undefined) v = UI.zh[key];
    if (v === undefined) return key;
    return typeof v === 'function' ? v(...a) : v;
  }
  const cardName = (type) => CARDS[lang][type].name;
  const cardText = (type) => CARDS[lang][type].text;
  /** 卡名加括號：中文【偵探】、英文 [Detective] */
  const cb = (type) => (lang === 'en' ? `[${cardName(type)}]` : `【${cardName(type)}】`);

  /** 把引擎的訊息代碼翻成文字（純文字，名字未跳脫） */
  function logText(m, names) {
    if (!m) return '';
    const f = LOG[lang][m.k] || LOG.zh[m.k];
    if (!f) return m.k;
    const h = { n: (i) => (names[i] != null ? names[i] : '?'), c: cb };
    return f(m.p || {}, h);
  }

  /** 一局結束的標題；fmt(seat) 回傳要顯示的名字（可含 HTML） */
  function headline(r, fmt) {
    let s;
    if (r.kind === 'culprit' && r.inspector == null) s = t('hCulprit', fmt(r.culprit));
    else if (r.kind === 'detective') s = t('hDetective', fmt(r.by), fmt(r.culprit));
    else if (r.kind === 'dog') s = t('hDog', fmt(r.by), fmt(r.culprit));
    else s = t('hInspector', fmt(r.culprit), fmt(r.inspector));
    if (r.inspector != null && r.kind !== 'culprit') s += t('hInspAlso', fmt(r.inspector));
    return s;
  }

  // ---------------- 規則說明 ----------------
  function rulesHTML(cardsHTML) {
    if (lang === 'en') {
      return `<div class="rules">
      <h2>📖 Criminal Dance · How to play</h2>
      <h3>The goal</h3>
      <p>“A crime has happened! The Culprit is one of us!” Each player has 4 cards. Take turns. On your turn, play 1 card and do what it says.</p>
      <p>The Detective tries to catch the Culprit. The Culprit tries to play [Culprit] as the last card. The [Culprit] card can move between players, so the Culprit can change during the round!</p>
      <h3>Before you start (4 cards each)</h3>
      <table class="setup">
        <tr><th>Players</th><th>Cards you must use</th><th>Random cards</th></tr>
        <tr><td>3</td><td>First Finder, Culprit, Detective, Alibi</td><td>8</td></tr>
        <tr><td>4</td><td>The cards for 3 players + Accomplice</td><td>11</td></tr>
        <tr><td>5</td><td>First Finder, Culprit, Detective, 2 Alibi, Accomplice</td><td>14</td></tr>
        <tr><td>6</td><td>First Finder, Culprit, 2 Detective, 2 Alibi, 2 Accomplice</td><td>16</td></tr>
        <tr><td>7</td><td>First Finder, Culprit, 2 Detective, 3 Alibi, 2 Accomplice</td><td>19</td></tr>
        <tr><td>8</td><td colspan="2">All 32 normal cards</td></tr>
      </table>
      <p class="hint">The random cards come from the other normal cards. They can be the same kind as the cards you must use (for example, one more Detective). The app does all this for you.</p>
      <h3>Turns (clockwise)</h3>
      <ol>
        <li>The player with [First Finder] goes first and must play it.</li>
        <li>On your turn, play 1 card and do what it says.</li>
        <li>Then it is the turn of the player on your left (next player). Players with no cards are skipped.</li>
      </ol>
      <h3>Who is the Culprit?</h3>
      <ul>
        <li>You have [Culprit] and no [Alibi] → if the Detective chooses you, you are caught.</li>
        <li>You have [Culprit] and [Alibi] → the Detective cannot catch you.</li>
        <li>You do not have [Culprit] → you are not the Culprit. An Accomplice is not the Culprit.</li>
      </ul>
      <h3>How to win and get points</h3>
      <table class="setup">
        <tr><th>How the round ends</th><th>Points</th></tr>
        <tr><td>🔍 The Detective catches the Culprit</td><td>Detective 2, Culprit and Accomplices 0, everyone else 1</td></tr>
        <tr><td>🐕 The Wonder Dog finds [Culprit]</td><td>Wonder Dog player 3, Culprit and Accomplices 0, everyone else 1</td></tr>
        <tr><td>🕺 The Culprit plays [Culprit]</td><td>Culprit and Accomplices 2 each, everyone else 0</td></tr>
        <tr><td>👮 The Inspector was right (extra card)</td><td>Like the Wonder Dog: Inspector 3, Culprit and Accomplices 0, everyone else 1</td></tr>
      </table>
      <p>Play many rounds. For 3–4 rounds, the first player to get 5 points wins. For 6–8 rounds, the first player to get 10 points wins.</p>
      <h3>All cards</h3>
      <div class="rule-cards">${cardsHTML}</div>
      <h3>Rules this app uses (when the rulebook is not clear)</h3>
      <ul>
        <li><b>Detective / Inspector</b>: you can play it only when you have 3 cards or fewer (before you play). If all 4 of your cards are Detective, Inspector or Culprit, you cannot play anything else. Then you can play a Detective (or Inspector), but it has no effect.</li>
        <li><b>Wonder Dog</b>: you take one card from the player without looking. Everyone sees it. If it is not [Culprit], it is thrown away and that player gets [Wonder Dog]. You can only choose a player who has cards. An Alibi does not stop the Wonder Dog.</li>
        <li><b>Trade</b>: you can only choose a player who has cards. If you have no cards after you play it, it has no effect.</li>
        <li><b>Rumor / Info Exchange</b>: everyone does it at the same time. A card you just got cannot move again in the same turn. Players with no cards still get a card.</li>
        <li><b>Accomplice</b>: an Accomplice always gets the same points as the Culprit. (If an Accomplice catches the Culprit with a Detective, the Accomplice still loses.)</li>
        <li><b>Inspector</b>: if the player with the Inspector in front of them is the Culprit at the end, the Inspector player gets 3 points. If a Detective catches that same player, the Detective gets 2 points and the Inspector player gets 3.</li>
        <li><b>Boy</b>: at the start, the Boy and the player with [Culprit] see each other (like on the card: both open their eyes).</li>
      </ul>
      <p class="hint">This is a fan-made practice app. It is not an official product. We wrote the card texts ourselves.</p>
    </div>`;
    }
    return `<div class="rules">
      <h2>📖 犯人在跳舞・規則</h2>
      <h3>遊戲目標</h3>
      <p>「發生了一起案件！犯人就在我們之中！」每個人拿 4 張牌、輪流打出 1 張並執行效果。偵探想抓犯人；犯人想撐到最後把【犯人】打出來。【犯人】卡會在玩家之間移動，所以「誰是犯人」隨時會變！</p>
      <h3>準備（每人 4 張）</h3>
      <table class="setup">
        <tr><th>人數</th><th>必放的卡</th><th>其餘隨機</th></tr>
        <tr><td>3</td><td>第一發現者、犯人、偵探、不在場證明</td><td>8 張</td></tr>
        <tr><td>4</td><td>＋共犯</td><td>11 張</td></tr>
        <tr><td>5</td><td>第一發現者、犯人、偵探、不在場證明×2、共犯</td><td>14 張</td></tr>
        <tr><td>6</td><td>第一發現者、犯人、偵探×2、不在場證明×2、共犯×2</td><td>16 張</td></tr>
        <tr><td>7</td><td>第一發現者、犯人、偵探×2、不在場證明×3、共犯×2</td><td>19 張</td></tr>
        <tr><td>8</td><td colspan="2">32 張普通角色卡全部使用</td></tr>
      </table>
      <p class="hint">「隨機」的牌從剩下的普通卡中抽，可能和必放的卡同種類（例如多一張偵探）。程式會自動組牌、發牌。</p>
      <h3>回合流程（順時鐘）</h3>
      <ol>
        <li>拿到【第一發現者】的人先開始，第一回合必須打出它。</li>
        <li>輪到你：從手牌打出 1 張，執行效果。</li>
        <li>換左邊（下一位）玩家。沒有手牌的人直接跳過。</li>
      </ol>
      <h3>怎麼算「犯人」？</h3>
      <ul>
        <li>手上有【犯人】且<b>沒有</b>【不在場證明】→ 被偵探指認就是犯人。</li>
        <li>手上同時有【犯人】和【不在場證明】→ 被偵探指認時不算犯人。</li>
        <li>沒有【犯人】卡 → 不是犯人。共犯也不是犯人。</li>
      </ul>
      <h3>勝利方式與計分</h3>
      <table class="setup">
        <tr><th>結束方式</th><th>得分</th></tr>
        <tr><td>🔍 偵探抓到犯人</td><td>偵探 2 分、犯人與共犯 0 分、其他人 1 分</td></tr>
        <tr><td>🐕 神犬咬出犯人卡</td><td>神犬 3 分、犯人與共犯 0 分、其他人 1 分</td></tr>
        <tr><td>🕺 犯人打出【犯人】</td><td>犯人與共犯各 2 分、其他人 0 分</td></tr>
        <tr><td>👮 警部押中（擴充）</td><td>視同神犬：警部 3 分、犯人與共犯 0 分、其他人 1 分</td></tr>
      </table>
      <p>多局累計：玩 3–4 局 → 先到 5 分獲勝；玩 6–8 局 → 先到 10 分獲勝。</p>
      <h3>卡牌一覽</h3>
      <div class="rule-cards">${cardsHTML}</div>
      <h3>本程式的判定方式（說明書沒寫清楚的地方）</h3>
      <ul>
        <li><b>偵探 / 警部</b>：手牌 3 張以下（打出前）才能用。手上 4 張全是偵探／警部／犯人、沒有牌可出時，可以打出偵探（或警部）但沒有效果。</li>
        <li><b>神犬</b>：從目標手牌「盲抽」一張丟棄並公開；不是犯人卡的話，神犬卡交給該玩家。只能指定有手牌的人。不在場證明擋不住神犬。</li>
        <li><b>交易</b>：只能指定有手牌的人；如果打出後你手上沒牌了，就沒有效果。</li>
        <li><b>謠言 / 情報交換</b>：所有人同時進行，剛拿到的牌這次不會再被傳走或抽走。沒有手牌的人也會收到牌。</li>
        <li><b>共犯</b>：一律和犯人同分（就算是共犯自己用偵探抓到犯人，也算輸）。</li>
        <li><b>警部</b>：遊戲結束時，被放警部的人是犯人 → 警部玩家 3 分。如果是偵探抓到同一個人，偵探 2 分、警部 3 分都算。</li>
        <li><b>少年</b>：開局時少年和犯人卡持有者互相知道對方（照卡面「兩人一起睜眼」）。</li>
      </ul>
      <p class="hint">本程式為玩家自製的練習工具，非官方產品；卡牌說明文字為自行整理。</p>
    </div>`;
  }

  return { CARDS, UI, LOG, BOT_NAMES, setLang, getLang, t, cardName, cardText, cb, logText, headline, rulesHTML };
});

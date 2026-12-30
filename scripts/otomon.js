// ═══════════════════════════════════════════════════════
//  OTOMON SYSTEM — scripts/otomon.js
//  オトモン（卵から生まれる相棒）の独立モジュール。
//  設計  : docs/growthquest_otomon_system.md
//  プラン: docs/growthquest_otomon_implementation_plan.md
//
//  方針 : 既存 app.js には触れず、本ファイルに隔離する。
//         app.js からは window.Otomon?.xxx() で呼ぶ（未読込でも落ちない）。
//
//  localStorage キー（既存に非干渉・新規3つ）:
//    gq_eggs        … 保有中の卵 + 孵化ゲージ（配列）
//    gq_hatch_quest … 発生中のオトモンクエスト（1件 or null）
//    gq_otomon      … 図鑑（仲間にした個体）+ お供設定（オブジェクト）
//
//  ★P0: データ土台のみ。UI描画・app.js への差し込みはまだ無し。
//       ブラウザのコンソールで window.Otomon.* を叩いて動作確認できる。
//       例: Otomon.maybeDropEgg(2) → Otomon.useWakeItem(uid,'echo_flute')
//           → Otomon.completeActiveQuest()（満タンで誕生）→ Otomon.getDiscovered()
// ═══════════════════════════════════════════════════════
(function () {
  'use strict';

  // ── 属性（10カテゴリ） ──────────────────────────────
  const ATTRIBUTES = {
    study:'学習', focus:'集中', exercise:'運動', recover:'回復', sleep:'睡眠',
    organize:'整理', social:'交流', restraint:'自制', idea:'発想', adventure:'冒険',
  };

  // ── レア度 → 孵化ゲージ満タンに必要な達成回数 ──────
  const WARM_MINS_PER_PIP = 25;
  const HATCH_GOAL = { N:1, R:3, SR:4, SSR:5, UR:7 };

  // ── 第1弾オトモン（14体）。append するだけで100体まで拡張可 ──
  //  nudge.trigger は「いつ応援が出るか」の予定（実配線はP3）。
  const OTOMON_MASTER = [
    { id:'guide_fairy',     name:'導きの妖精',    rarity:'SSR', attribute:'idea',     role:'ナビゲーター',
      emoji:'🧚', imageBase:'assets/otomon/guide_fairy',
      nudge:{ trigger:'home_open',        text:'今日の最小行動を、一緒に1つ選ぼう' },
      flavorText:'迷ったとき、そっと次の一歩を照らす。' },
    { id:'tsuyukusa_pixie', name:'ツユクサピクシー', rarity:'R', attribute:'study', type:'study',
      subTypes:['morning','encourage'], role:'朝の学習開始サポート役',
      emoji:'🧚', imageBase:'assets/otomon/tsuyukusa_pixie',
      image:{
        original:'assets/otomon/tsuyukusa_pixie/source/tsuyukusa_pixie_original.webp',
        large:'assets/otomon/tsuyukusa_pixie/1024/tsuyukusa_pixie_1024.webp',
        medium:'assets/otomon/tsuyukusa_pixie/256/tsuyukusa_pixie_256.webp',
        small:'assets/otomon/tsuyukusa_pixie/64/tsuyukusa_pixie_64.webp',
      },
      favoriteItem:'はじまりの種',
      wakeItems:['starter_seed','echo_flute','idea_shell'],
      questExample:'朝に5分だけ学習を始める',
      description:'朝露をまとった小さな妖精。青紫の花びらの羽で、眠たい朝にもやさしく背中を押してくれる。最初の一歩を踏み出すと、露草色の光でそっと応援してくれる。',
      nudge:{ trigger:'home_open', text:'朝の最初の一歩を、やさしく応援してくれる' },
      flavorText:'露草色の朝露が、はじまりの一歩をきらめかせる。' },
    { id:'echo_slime',      name:'こだまスライム', rarity:'R',   attribute:'study',    role:'学習開始',
      emoji:'🟢', imageBase:'assets/otomon/echo_slime',
      nudge:{ trigger:'timer_start',      text:'学習を始めると跳ねて応援するよ' },
      flavorText:'学習音に反応して跳ねる相棒。' },
    { id:'hidamari_gorira', name:'ひだまりゴリラ', rarity:'R',   attribute:'recover',  role:'休憩・回復',
      emoji:'🌤', imageBase:'assets/otomon/hidamari_moko',
      nudge:{ trigger:'break_start',      text:'休憩のとき、ぽかぽか包んでくれる' },
      flavorText:'ひだまりのように、あたたかい。' },
    { id:'amedama_slime', name:'あめだまスライム', rarity:'R', attribute:'recover', type:'recover',
      subTypes:['sweet','healing'], role:'甘い香りの回復サポート役',
      emoji:'🍬', imageBase:'assets/otomon/amedama_slime',
      image:{
        original:'assets/otomon/amedama_slime/source/amedama_slime_original.webp',
        large:'assets/otomon/amedama_slime/1024/amedama_slime_1024.webp',
        medium:'assets/otomon/amedama_slime/256/amedama_slime_256.webp',
        small:'assets/otomon/amedama_slime/64/amedama_slime_64.webp',
      },
      favoriteItem:'ひだまりブランケット',
      wakeItems:['sun_blanket','drop_bottle','starter_seed'],
      questExample:'水を一杯飲んで、1分だけ休憩する',
      description:'甘い香りをふわりと漂わせる、あめだまみたいなスライム。疲れた相手のそばでころんと揺れて、少しだけ心と体をゆるめてくれる。',
      nudge:{ trigger:'break_start', text:'甘い香りで、短い休憩をやさしく促してくれる' },
      flavorText:'ひと息つけば、甘い香りが元気を戻す。' },
    { id:'nemuri_hitsuji',  name:'ねむりヒツジ',   rarity:'R',   attribute:'sleep',    role:'睡眠リズム',
      emoji:'🐑', imageBase:'assets/otomon/nemuri_hitsuji',
      nudge:{ trigger:'night',            text:'夜になると、そろそろ休もうと教えてくれる' },
      flavorText:'数えると、まぶたが重くなる。' },
    { id:'mame_drako',      name:'まめドラコ',     rarity:'R',   attribute:'exercise', type:'exercise',
      subTypes:['fire','motivation'], role:'運動・着火',
      emoji:'🐲', imageBase:'assets/otomon/mame_drako',
      image:{
        original:'assets/otomon/mame_drako/source/mame_drako_original.webp',
        large:'assets/otomon/mame_drako/1024/mame_drako_1024.webp',
        medium:'assets/otomon/mame_drako/256/mame_drako_256.webp',
        small:'assets/otomon/mame_drako/64/mame_drako_64.webp',
      },
      favoriteItem:'ちからの木の実',
      wakeItems:['power_nut','starter_seed'],
      questExample:'腕立て5回だけやってみる',
      description:'小さな体で一生懸命に火を吹く幼竜。体を動かす合図にあわせて、ぽっと小さな炎を灯して応援してくれる。元気を出したい時にそばにいてくれる、熱血だけどかわいい相棒。',
      nudge:{ trigger:'session_complete', text:'体を動かすと小さく火を噴いて応援' },
      flavorText:'小さくても、心は炎。' },
    { id:'korokoro_iwamogu', name:'ころころ岩モグ', rarity:'R', attribute:'organize', type:'organize',
      subTypes:['earth','digging'], role:'地道な整備サポート役',
      emoji:'🪨', imageBase:'assets/otomon/korokoro_iwamogu',
      image:{
        original:'assets/otomon/korokoro_iwamogu/source/korokoro_iwamogu_original.webp',
        large:'assets/otomon/korokoro_iwamogu/1024/korokoro_iwamogu_1024.webp',
        medium:'assets/otomon/korokoro_iwamogu/256/korokoro_iwamogu_256.webp',
        small:'assets/otomon/korokoro_iwamogu/64/korokoro_iwamogu_64.webp',
      },
      favoriteItem:'しゅうりキット',
      wakeItems:['repair_kit','tidy_broom','starter_seed'],
      questExample:'散らかりを1つだけ片付ける',
      description:'丸い石の体でころころ転がり、固い地面もコツコツ掘り進む小さなオトモン。散らかった場所や詰まった作業を見つけると、前足のツメで少しずつ道を作ってくれる。',
      nudge:{ trigger:'home_open', text:'詰まった作業の入口を、少しだけ掘り出してくれる' },
      flavorText:'ころころ転がり、次の一歩を掘り出す。' },
    { id:'madoromi_kurage', name:'まどろみクラゲ', rarity:'SR',  attribute:'focus',    role:'集中切れ察知',
      emoji:'🪼', imageBase:'assets/otomon/madoromi_kurage',
      nudge:{ trigger:'long_focus',       text:'集中が切れそうな頃にゆらりと現れる' },
      flavorText:'ゆらゆらと、集中の波を整える。' },
    // ※ tomoshibi_bat（ともしびバット）は100体ロスターから外したため削除（Step3）
    { id:'nemuke_baku',     name:'ねむけバク',     rarity:'R',   attribute:'sleep',    role:'眠気対策',
      emoji:'😪', imageBase:'assets/otomon/nemuke_baku',
      nudge:{ trigger:'drowsy',           text:'眠気を感じたら軽く動くよう促す' },
      flavorText:'眠気を、ぱくりと食べてくれる。' },
    { id:'mayoke_fukurou',  name:'まよけフクロウ', rarity:'SR',  attribute:'restraint',role:'自制・警告',
      emoji:'🦉', imageBase:'assets/otomon/mayoke_fukurou',
      nudge:{ trigger:'temptation',       text:'やらないことを、そっと思い出させてくれる' },
      flavorText:'夜目がきく、賢者のまなざし。' },
    { id:'petit_mimic',     name:'ぷちミミック',   rarity:'R',   attribute:'organize', role:'報酬・宝箱',
      emoji:'🎁', imageBase:'assets/otomon/petit_mimic',
      nudge:{ trigger:'session_complete', text:'片付けると、宝物をちょっとくれる' },
      flavorText:'開けてびっくり、ごほうび箱。' },
    { id:'niji_slime',      name:'にじいろスライム', rarity:'SSR', attribute:'adventure', role:'特別進化',
      emoji:'🌈', imageBase:'assets/otomon/niji_slime',
      nudge:{ trigger:'streak',           text:'続けるほど、虹色に輝いていく' },
      flavorText:'小さな継続が、七色になる。' },

    // ※ 旧・装備ペット6体（pet_cat 等）は正式100体ロスター外のため OTOMON_MASTER から削除。
    //   既存ユーザーの discovered/active は schemaVersion v3 で安全に除去・切替する。
  ];

  // ── 目覚めアイテム（基本10 + 特別5）────────────────
  //  questPool: 発生しうるオトモンクエスト（kind は達成判定の識別子）
  //  favors   : 生まれやすいオトモン（※第1弾に存在するIDのみ記載。他は第2弾以降）
  const WAKE_ITEM_MASTER = [
    // ── 基本（属性つき） ──
    { id:'echo_flute',     name:'こだまの笛',         emoji:'🎵', attribute:'study',
      questPool:[ {kind:'study_5min', text:'5分だけ学習を開始しよう', gauge:+1},
                  {kind:'read_aloud', text:'音読を1分する',          gauge:+1},
                  {kind:'review',     text:'今日の復習を1つする',    gauge:+1} ],
      favors:['echo_slime'] },
    { id:'focus_candle',   name:'集中のロウソク',     emoji:'🕯', attribute:'focus',
      questPool:[ {kind:'notif_off',    text:'通知をオフにする',     gauge:+1},
                  {kind:'focus_5min',   text:'5分だけ集中する',      gauge:+1},
                  {kind:'one_pomodoro', text:'1ポモドーロやってみる', gauge:+1} ],
      favors:['madoromi_kurage'] },
    { id:'power_nut',      name:'ちからの木の実',     emoji:'🌰', attribute:'exercise',
      questPool:[ {kind:'pushup5', text:'腕立て5回',     gauge:+1},
                  {kind:'squat5',  text:'スクワット5回', gauge:+1},
                  {kind:'walk',    text:'少し散歩する',  gauge:+1} ],
      favors:['mame_drako'] },
    { id:'sun_blanket',    name:'ひだまりブランケット', emoji:'🛏', attribute:'recover',
      questPool:[ {kind:'breathe3',     text:'深呼吸を3回する',   gauge:+1},
                  {kind:'drink_water',  text:'水を一杯飲む',      gauge:+1},
                  {kind:'rest',         text:'少しだけ休憩する',  gauge:+1} ],
      favors:['hidamari_gorira','amedama_slime'] },
    { id:'drowse_feather', name:'まどろみの羽',       emoji:'🪶', attribute:'sleep',
      questPool:[ {kind:'bed_prep',   text:'寝る準備を1つする',     gauge:+1},
                  {kind:'phone_away', text:'スマホを少し遠ざける',  gauge:+1} ],
      favors:['nemuri_hitsuji','nemuke_baku'] },
    { id:'smile_bell',     name:'えがおの鈴',         emoji:'🔔', attribute:'social',
      questPool:[ {kind:'greet',  text:'笑顔で挨拶する',     gauge:+1},
                  {kind:'thanks', text:'感謝を1つ伝える',    gauge:+1} ],
      favors:[] /* 第1弾に交流オトモン無し→属性/全体から抽選 */ },
    { id:'tidy_broom',     name:'すっきり小ぼうき',   emoji:'🧹', attribute:'organize',
      questPool:[ {kind:'tidy_desk', text:'机を1分だけ片付ける',   gauge:+1},
                  {kind:'discard',   text:'不要物を1つ捨てる',     gauge:+1} ],
      favors:['petit_mimic','korokoro_iwamogu'] },
    { id:'idea_shell',     name:'ひらめきの貝殻',     emoji:'🐚', attribute:'idea',
      questPool:[ {kind:'memo_idea', text:'アイデアを1つメモする', gauge:+1},
                  {kind:'reflect',   text:'今日を1分振り返る',     gauge:+1} ],
      favors:['petit_mimic'] },
    { id:'ward_charm',     name:'まよけのお守り',     emoji:'🧿', attribute:'restraint',
      questPool:[ {kind:'check_notdo', text:'やらないことリストを確認', gauge:+1},
                  {kind:'avoid',       text:'誘惑を1つ遠ざける',       gauge:+1} ],
      favors:['mayoke_fukurou'] },
    { id:'drop_bottle',    name:'しずくの小びん',     emoji:'💧', attribute:'recover',
      questPool:[ {kind:'drink_water', text:'水を飲む',   gauge:+1},
                  {kind:'wash_face',   text:'顔を洗う',   gauge:+1},
                  {kind:'moisturize',  text:'保湿する',   gauge:+1} ],
      favors:['amedama_slime'] /* 回復: しずく/あめだま系 */ },

    // ── 100体ロスターに合わせた補強（冒険2 / 整理・修理1 / 学習1）──
    //  ★「冒険」属性はこれまでアイテムが無く、冒険系オトモンが孵せなかったため新設。
    { id:'adventure_map',  name:'ぼうけんの地図',     emoji:'🗺', attribute:'adventure',
      questPool:[ {kind:'explore',   text:'5分だけ新しいことに触れる', gauge:+1},
                  {kind:'next_step', text:'次にやることを1つ決める',   gauge:+1} ],
      favors:['niji_slime'] /* 冒険: すなネコマタ/すずめ天狗/ゆらめきウィスプ/こおりづのトナカイ 等 */ },
    { id:'travel_compass', name:'たびのコンパス',     emoji:'🧭', attribute:'adventure',
      questPool:[ {kind:'walk_out',    text:'外に出て少し歩く',             gauge:+1},
                  {kind:'choose_path', text:'やることの優先順位を1つ決める', gauge:+1} ],
      favors:['niji_slime'] /* 冒険: ほたるウルフ/かぜきりツバメ竜/ひみつモモンガ/まよい蝶 等 */ },
    { id:'repair_kit',     name:'しゅうりキット',     emoji:'🔧', attribute:'organize',
      questPool:[ {kind:'fix_one',  text:'散らかりを1つ直す',   gauge:+1},
                  {kind:'sort_one', text:'持ち物を1つ仕分ける', gauge:+1} ],
      favors:['petit_mimic','korokoro_iwamogu'] /* 整理/修理: ねじまきゴーレム/さびネジインプ/からくり系/まるたビーバー 等 */ },
    { id:'read_bookmark',  name:'よみかけのしおり',   emoji:'📑', attribute:'study',
      questPool:[ {kind:'read_page', text:'1ページだけ読む',       gauge:+1},
                  {kind:'recall3',   text:'覚えたことを3つ思い出す', gauge:+1} ],
      favors:['echo_slime'] /* 学習: ルーンとかげ/ひびきコウモリ/クリスタルラビット 等 */ },

    // ── 特別（special フラグで専用処理） ──
    { id:'starter_seed',        name:'はじまりの種',   emoji:'🌱', special:'universal',
      questPool:[ {kind:'just_start', text:'とりあえず1分だけ着手する', gauge:+1} ],
      favors:['guide_fairy','tsuyukusa_pixie','niji_slime'] },
    { id:'confidence_bookmark', name:'自信のしおり',   emoji:'🔖', special:'affirm', attribute:'idea',
      questPool:[ {kind:'affirm',  text:'今日できたことを1つ書く', gauge:+1},
                  {kind:'reflect', text:'自分をひとつ褒める',     gauge:+1} ],
      favors:['guide_fairy'] },
    { id:'rainbow_drop',        name:'にじいろの雫',   emoji:'🌈', special:'evolve',
      questPool:[ {kind:'just_start', text:'小さな一歩を踏み出す', gauge:+1} ],
      favors:['niji_slime'] },
    { id:'bond_ribbon',         name:'きずなのリボン', emoji:'🎀', special:'bond',
      favors:[] /* 孵化用ではなく、仲間との親密度UP用 */ },
    { id:'retry_quill',         name:'再挑戦の羽ペン', emoji:'✒️', special:'retry',
      favors:[] /* 眠った卵を起こす（再挑戦） */ },
  ];

  // ═══ 孵化プール配分（Step E）═══
  //  各目覚めアイテムの favors を設計表どおりに上書き。属性ごとに N/R を広く、
  //  SR少数、SSRは rainbow_drop へ集約（例外:guide_fairy/niji_slime）。
  //  既存13体の導線＋ペット6体の現行配置を維持。
  //  WAKE_ITEM_MASTER のオブジェクトを直接書き換える（WAKE_BY_ID も同一参照のため反映）。
  (function setHatchPools() {
    const POOL = {
      echo_flute: ['kinokorisu', 'ringowaamu', 'echo_slime', 'donguritorent', 'kotukotusukeruton', 'urokorisuryu', 'irukahakase'],
      read_bookmark: ['hapakamereon', 'tsuyukusa_pixie', 'aobadoreiku', 'morinopanpukin', 'echo_slime'],
      focus_candle: ['manmarukouramusi', 'mizugumo', 'hotaruuruhu', 'runetokage', 'tubomimantisu', 'yuramekiwisupu', 'medamarantan', 'madoromi_kurage'],
      power_nut: ['yukidamagoburin', 'doronkoookuretto', 'mame_drako', 'moguransa', 'hinokosaramanda', 'sirotunoboa', 'batibatisupaaku', 'nejiretunoyagi', 'oniuupaaruupaa', 'minaraifenikkusu', 'kimerachiitaa'],
      sun_blanket: ['koripengin', 'awaawatatunoko', 'hidamari_gorira', 'sizukuseiren', 'kaigaramameido', 'amedama_slime'],
      drop_bottle: ['mohumohuyeti', 'amedama_slime', 'sakurasupuraito', 'yoidoresiidora'],
      drowse_feather: ['turaraharinezumi', 'suyasuyanomu', 'kogarasiusagi', 'nemuri_hitsuji', 'huwakumoramu', 'nemuke_baku', 'utatanedoragon', 'mayoityou'],
      smile_bell: ['fuusenporuka', 'honewanko', 'pikapikabii', 'hyoutanntanuki', 'gokigentibinezumi', 'ponpokotanukin', 'wataamebiisuto', 'konpeitoufearii', 'arupakadaitouryou'],
      tidy_broom: ['tenorimanmos', 'korokoro_iwamogu', 'sabinejiinpu', 'petit_mimic', 'kometubugoremu', 'marutabiibaa'],
      repair_kit: ['nejimakigoremu', 'koganekoganemusi', 'karakurinezumi', 'kodaihaniwa', 'petit_mimic', 'korokoro_iwamogu'],
      idea_shell: ['hosikuzukurage', 'mizutamakabankuru', 'kuristalrabit', 'kobinhomunkurusu', 'kaerusennin', 'edisonpanda', 'petit_mimic'],
      confidence_bookmark: ['rubiisasori', 'sirotamayuniko', 'hosizorakitune', 'kiramekiinkoryuu', 'nazonazosufinkusu', 'guide_fairy'],
      ward_charm: ['kogumanaito', 'suzumetengu', 'kuronekosyeido', 'sumirekoboruto', 'patapatagagoiru', 'majinaikarasu', 'komainubebii', 'tibinaaga', 'mayoke_fukurou', 'chibikeruberosu'],
      adventure_map: ['soyokazeferet', 'kohakurizaado', 'chibigurifon', 'koorinotonakai', 'niji_slime'],
      travel_compass: ['sunanekomata', 'himitumomonga', 'kazekiritubaneryu', 'niji_slime'],
      starter_seed: ['tsuyukusa_pixie', 'kinokorisu', 'manmarukouramusi', 'yukidamagoburin', 'koripengin', 'turaraharinezumi', 'tenorimanmos', 'fuusenporuka', 'hapakamereon', 'mizugumo', 'doronkoookuretto', 'mohumohuyeti', 'echo_slime', 'mame_drako', 'nemuri_hitsuji', 'ponpokotanukin', 'hosikuzukurage', 'mizutamakabankuru'],
      rainbow_drop: ['niji_slime', 'guide_fairy', 'gekkabyakko', 'taimuvanpaia', 'piisugenbu', 'kouhukufenikkusu'],
    };
    const byId = {};
    WAKE_ITEM_MASTER.forEach(w => { byId[w.id] = w; });
    Object.keys(POOL).forEach(id => { if (byId[id]) byId[id].favors = POOL[id]; });
  })();

  // ═══ オトモンクエスト questPool（4段階化：outputs/quest_pool_draft.tsv が正）═══
  //  各目覚めアイテムの questPool を {N,R,SR,SSR} 構造へ上書き。
  //  孵化候補オトモンの rarity と同じ帯から抽選（無ければ1段下へフォールバック）。
  //  配列要素 = [text, 目安分, tag, note]。tag は達成カテゴリも兼ねる。
  (function setQuestPools() {
    const QP = {
      echo_flute: {
        N: [ [ '教科書やノートを開くだけ', 1, 'start', '開けたら達成' ], [ '今日やる範囲を1つ決める', 1, 'start', '' ] ],
        R: [ [ '1ページだけ読む', 3, 'focus', '' ], [ '覚えたい単語を5個だけ見る', 4, 'focus', '' ] ],
        SR: [ [ '1項目を最後まで通して学ぶ', 8, 'focus', '' ], [ '昨日の内容を5分で復習する', 6, 'focus', '' ] ],
        SSR: [ [ '25分ポモドーロを1本完走する', 25, 'pomodoro', '💥基本運用' ], [ '学んだことを誰かに一言教える', 15, 'connect', '💛相手がいなければ未来の自分への説明メモでOK' ], [ '1テーマを15分かけて深掘りする', 18, 'focus', '' ] ],
      },
      read_bookmark: {
        N: [ [ 'しおりの続きのページを開く', 1, 'start', '' ], [ '今読みたい本を1冊手に取る', 1, 'start', '' ] ],
        R: [ [ '1ページだけ読む', 3, 'focus', '' ], [ '目次から気になる項目を1つ選ぶ', 3, 'focus', '' ] ],
        SR: [ [ '覚えたことを3つ思い出して書く', 7, 'focus', '' ], [ '5分だけ読み進める', 6, 'focus', '' ] ],
        SSR: [ [ '25分読書に集中する', 25, 'pomodoro', '💥' ], [ '面白かった内容を大切な人に話す', 15, 'connect', '💛相手がいなければ感想を下書きメモに残す' ], [ '1章を最後まで読み切る', 20, 'focus', '' ] ],
      },
      focus_candle: {
        N: [ [ '通知をオフにする', 1, 'focus', '' ], [ '机の上を1つだけ片付けて始める', 2, 'start', '' ] ],
        R: [ [ 'スマホを別の部屋に置いて2分座る', 3, 'focus', '' ], [ '3分だけ1つの作業に向き合う', 4, 'focus', '' ] ],
        SR: [ [ '通知オフで10分1タスクに集中', 10, 'focus', '' ], [ 'タイマー5分で気が散らずに進める', 6, 'focus', '' ] ],
        SSR: [ [ '25分ポモドーロを1本完走する', 25, 'pomodoro', '💥基本運用' ], [ '25分の集中を1本、区切りまでやり切る', 25, 'pomodoro', '' ], [ '集中して終えた成果を誰かに共有する', 15, 'connect', '💛相手がいなければ達成メモを未来の自分へ' ] ],
      },
      power_nut: {
        N: [ [ 'その場で10秒伸びをする', 1, 'body', '' ], [ '肩を10回まわす', 1, 'body', '' ] ],
        R: [ [ 'スクワットか腕立てを5回', 3, 'body', '' ], [ 'ラジオ体操を1曲する', 4, 'body', '' ] ],
        SR: [ [ '5分散歩する', 7, 'body', '' ], [ '軽い筋トレを1種じっくり', 8, 'body', '' ] ],
        SSR: [ [ '15〜20分ウォーキングする', 20, 'body', '' ], [ '好きな運動を15分続ける', 18, 'body', '' ], [ '大切な人を散歩や運動に誘う', 20, 'connect', '💛相手がいなければ今度誘いたい人をメモ' ] ],
      },
      sun_blanket: {
        N: [ [ '深呼吸を3回する', 1, 'rest', '' ], [ '目を閉じて10秒休む', 1, 'rest', '' ] ],
        R: [ [ '温かい飲み物を1杯ゆっくり飲む', 5, 'rest', '' ], [ '肩の力を抜いて3分ぼーっとする', 3, 'rest', '' ] ],
        SR: [ [ '5分間なにもせず休む', 5, 'rest', '' ], [ '軽くストレッチして体をゆるめる', 7, 'rest', '' ] ],
        SSR: [ [ '15分の意図的な休息をとる', 15, 'rest', '' ], [ '頑張っている人に「無理しないでね」と伝える', 15, 'connect', '💛相手がいなければ自分に労いの言葉を書く' ], [ 'スマホを置いて20分ゆっくり過ごす', 20, 'rest', '' ] ],
      },
      drop_bottle: {
        N: [ [ '水を一杯飲む', 1, 'rest', '' ], [ '顔を洗う', 2, 'rest', '' ] ],
        R: [ [ '保湿やスキンケアをする', 4, 'rest', '' ], [ '白湯やお茶を淹れて飲む', 5, 'rest', '' ] ],
        SR: [ [ '5分ストレッチで体をゆるめる', 7, 'rest', '' ], [ '軽く体を動かして水分補給する', 6, 'rest', '' ] ],
        SSR: [ [ 'ゆっくり入浴して心身を整える', 20, 'rest', '' ], [ '20分の休息で明日に備える', 20, 'rest', '' ], [ 'お世話になった人に元気か一言気にかける', 15, 'connect', '💛相手がいなければ自分の体調を1つ気遣う' ] ],
      },
      drowse_feather: {
        N: [ [ '明日の寝る時間を決める', 1, 'sleep', '' ], [ '枕元を軽く整える', 2, 'sleep', '' ] ],
        R: [ [ '寝る1時間前に画面を暗くする', 3, 'sleep', '' ], [ '部屋の照明を少し落とす', 3, 'sleep', '' ] ],
        SR: [ [ '布団に入る準備を全部済ませる', 8, 'sleep', '' ], [ '寝る前のストレッチを5分する', 6, 'sleep', '' ] ],
        SSR: [ [ 'いつもより30分早く布団に入る', 20, 'sleep', '' ], [ '大切な人に「おやすみ」を伝える', 15, 'connect', '💛相手がいなければ今日の自分に「おつかれさま」' ], [ '画面を消して15分リラックスして眠る', 15, 'sleep', '' ] ],
      },
      smile_bell: {
        N: [ [ '誰か1人の顔を思い浮かべて、心の中でありがとうと言う', 1, 'connect', '💛' ], [ '最近助けてもらったことを1つ思い出す', 2, 'connect', '💛' ], [ '過去に助けてくれた人を思い出してメモする', 2, 'connect', '💛相手不要の代替案' ] ],
        R: [ [ '家族・友人・同僚に短い感謝メッセージを送る', 4, 'connect', '💛' ], [ '誰かの話を途中で遮らずに聞く', 5, 'connect', '💛' ], [ '誰かに送る前提で感謝文を下書きする', 4, 'connect', '💛相手不要の代替案' ] ],
        SR: [ [ '普段言えていないありがとうを1人に伝える', 8, 'connect', '💛' ], [ '大切な人のために5〜10分でできることを1つする', 10, 'connect', '💛' ], [ '未来の自分に一言、励ましを書く', 6, 'connect', '💛相手不要の代替案' ] ],
        SSR: [ [ '大切な人に普段言えていない感謝を言葉で伝える', 15, 'connect', '💛' ], [ '誰かのためになる行動を25分かけて1つやる', 25, 'connect', '💛' ], [ '25分ポモドーロを1本完走する', 25, 'pomodoro', '💥' ], [ 'お世話になった人へ感謝の手紙を書く', 20, 'connect', '💛相手がいなくても下書きで達成OK' ] ],
      },
      tidy_broom: {
        N: [ [ '目の前のゴミを1つ捨てる', 1, 'tidy', '' ], [ '机の上を1つだけ元に戻す', 1, 'tidy', '' ] ],
        R: [ [ '机を1分リセットする', 3, 'tidy', '' ], [ '使ったものを3つ元の場所へ', 4, 'tidy', '' ] ],
        SR: [ [ '引き出しかカバンを1つ整理する', 8, 'tidy', '' ], [ '散らかったエリアを5分片付ける', 6, 'tidy', '' ] ],
        SSR: [ [ '部屋の1エリアを15分片付ける', 15, 'tidy', '' ], [ '家族の共用スペースを少し整える', 15, 'connect', '💛相手がいなければ一番気になる場所を整える' ], [ 'たまった書類やデータを20分整理する', 20, 'tidy', '' ] ],
      },
      repair_kit: {
        N: [ [ '散らかりを1つ直す', 1, 'tidy', '' ], [ '持ち物を1つ元に戻す', 1, 'tidy', '' ] ],
        R: [ [ '持ち物を1つ仕分ける', 4, 'tidy', '' ], [ 'ほつれやゆるみを1つ手直しする', 4, 'tidy', '' ] ],
        SR: [ [ '壊れた・放置した物を1つ手入れする', 8, 'tidy', '' ], [ '使いにくい場所を5分改善する', 7, 'tidy', '' ] ],
        SSR: [ [ '気になっていた物を15分かけて直す', 15, 'tidy', '' ], [ '誰かの物の修理や手入れを手伝う', 20, 'connect', '💛相手がいなければ家族共用の物を直す' ], [ '放置していた場所を20分かけて直す', 20, 'tidy', '' ] ],
      },
      idea_shell: {
        N: [ [ '思いつきを1つメモする', 1, 'idea', '' ], [ '今日を1分振り返る', 2, 'idea', '' ] ],
        R: [ [ '気になることを3分調べる', 4, 'idea', '' ], [ 'やりたいことを3つ書き出す', 4, 'idea', '' ] ],
        SR: [ [ 'アイデアを5分書き出す', 7, 'idea', '' ], [ '1つの問いについて5分考える', 6, 'idea', '' ] ],
        SSR: [ [ '1テーマで15分自由に発想する', 15, 'idea', '' ], [ '浮かんだアイデアを誰かに話してみる', 15, 'connect', '💛相手がいなければ未来の自分へ提案として書く' ], [ '考えをまとめて20分で形にする', 20, 'idea', '' ] ],
      },
      ward_charm: {
        N: [ [ '「今やめる」を1回選ぶ', 1, 'self_control', '' ], [ 'やらないことリストを確認する', 2, 'self_control', '' ] ],
        R: [ [ '5分だけ我慢を先延ばしにする', 4, 'self_control', '' ], [ '誘惑を1つ手の届かない場所へ', 3, 'self_control', '' ] ],
        SR: [ [ '誘惑を遠ざけて10分過ごす', 10, 'self_control', '' ], [ '決めたルールを5分守り抜く', 6, 'self_control', '' ] ],
        SSR: [ [ '決めた時間まで我慢を貫く', 20, 'self_control', '' ], [ '浮いた時間を大切な人のために使う', 20, 'connect', '💛相手がいなければ自分の将来のために使う' ], [ '誘惑を断って25分やるべきことに集中', 25, 'pomodoro', '💥' ] ],
      },
      adventure_map: {
        N: [ [ 'いつもと違う道を選ぶ', 1, 'adventure', '' ], [ '今日の小さな冒険を1つ決める', 2, 'adventure', '' ] ],
        R: [ [ '未経験の小さいことを1つ試す', 5, 'adventure', '' ], [ '気になっていた場所を調べる', 4, 'adventure', '' ] ],
        SR: [ [ '初めての場所ややり方に挑戦する', 10, 'adventure', '' ], [ '新しいお店やルートを試す', 8, 'adventure', '' ] ],
        SSR: [ [ '前からやりたかったことに一歩踏み出す', 20, 'adventure', '' ], [ '新しい挑戦を誰かと一緒にやってみる', 20, 'connect', '💛相手がいなければ挑戦の計画を15分立てる' ], [ '未体験のことに15〜20分チャレンジ', 18, 'adventure', '' ] ],
      },
      travel_compass: {
        N: [ [ '外に出て少し歩く', 2, 'adventure', '' ], [ '窓を開けて外の空気を吸う', 1, 'adventure', '' ] ],
        R: [ [ 'やることの優先順位を1つ決める', 3, 'adventure', '' ], [ '行き先の候補を1つ探す', 4, 'adventure', '' ] ],
        SR: [ [ '行ったことのない場所へ5分行ってみる', 8, 'adventure', '' ], [ 'いつもと違うルートで出かける', 7, 'adventure', '' ] ],
        SSR: [ [ '大切な人を誘って新しい体験を一緒にする', 20, 'connect', '💛相手がいなければ次の休日の計画を立てる' ], [ '行きたかった場所へ15〜20分足を延ばす', 20, 'adventure', '' ], [ '小さな旅の準備を20分整える', 20, 'adventure', '' ] ],
      },
      starter_seed: {
        N: [ [ 'とりあえず1分だけ着手する', 1, 'start', 'special万能・全属性で使用可' ], [ '今いちばん気になることを1つ始める', 2, 'start', '' ] ],
        R: [ [ '小さな一歩を3分だけ進める', 3, 'start', '' ] ],
        SR: [ [ '迷っていたことに5分取りかかる', 7, 'start', '' ] ],
        SSR: [ [ '後回しにしていたことに25分向き合う', 25, 'pomodoro', '💥' ], [ '始めたことを誰かに宣言する', 15, 'connect', '💛相手がいなければ未来の自分に宣言を書く' ] ],
      },
      confidence_bookmark: {
        N: [ [ '今日できたことを1つ書く', 1, 'idea', 'affirm自己肯定' ], [ '自分を1つ褒める', 1, 'idea', '' ] ],
        R: [ [ '今日の小さな成長を3つ書く', 4, 'idea', '' ], [ '頑張った自分に小さなごほうび', 4, 'rest', '' ] ],
        SR: [ [ '最近できるようになったことを5分書き出す', 7, 'idea', '' ], [ '未来の自分に一言、励ましを書く', 6, 'connect', '💛相手不要の代替つながり' ] ],
        SSR: [ [ '最近感謝したい人に、自分と相手の両方を認める言葉を送る', 15, 'connect', '💛相手がいなければ自分への感謝を書く' ], [ 'この1週間の成長を15分振り返ってまとめる', 15, 'idea', '' ] ],
      },
      rainbow_drop: {
        N: [ [ '小さな一歩を踏み出す', 1, 'start', 'special進化・SSR孵化用' ] ],
        R: [ [ '相棒との思い出を3分振り返る', 3, 'connect', '💛' ] ],
        SR: [ [ '大きく育てたいオトモンのために5分行動する', 7, 'start', '' ] ],
        SSR: [ [ '特別な挑戦を25分やり切って絆を深める', 25, 'pomodoro', '💥' ], [ '相棒に見せたい成果を20分かけて作る', 20, 'special', '' ] ],
      },
    };
    const byId = {};
    WAKE_ITEM_MASTER.forEach(w => { byId[w.id] = w; });
    const mk = (a, r) => ({ kind: a[2], text: a[0], gauge: 1, mins: a[1], tag: a[2], note: a[3] || '', rarity: r });
    Object.keys(QP).forEach(id => {
      if (!byId[id]) return;
      const t = QP[id]; const out = {};
      ['N','R','SR','SSR'].forEach(r => { out[r] = (t[r] || []).map(a => mk(a, r)); });
      byId[id].questPool = out;
    });
  })();


  // ── 卵（旅先別）。rarity → HATCH_GOAL で満タン回数が決まる ──
  //  accepts: その卵に使える目覚めアイテム（universal特別は自動で常に使用可）
  const EGG_MASTER = [
    { id:'starter_egg', name:'はじまりの卵', habitat:null, emoji:'🥚', rarity:'N', accepts:['starter_seed'], goal:2, pipMins:5 },   // 5分の集中2回で生まれる（UX評価 G-6）
    // 森
    { id:'leaf_egg',     name:'はっぱの卵',   habitat:'forest', emoji:'🥚', rarity:'R',  accepts:['power_nut','sun_blanket'] },
    { id:'komorebi_egg', name:'こもれびの卵', habitat:'forest', emoji:'🥚', rarity:'R',  accepts:['sun_blanket','smile_bell'] },
    // 洞窟
    { id:'echo_egg',     name:'こだまの卵',   habitat:'cave',   emoji:'🥚', rarity:'R',  accepts:['echo_flute','focus_candle'] },
    { id:'crystal_egg',  name:'クリスタルの卵', habitat:'cave', emoji:'🥚', rarity:'SR', accepts:['focus_candle','idea_shell'] },
    // 雪原
    { id:'ice_egg',      name:'こおりの卵',   habitat:'snow',   emoji:'🥚', rarity:'R',  accepts:['drop_bottle','ward_charm'] },
    { id:'drowse_egg',   name:'まどろみの卵', habitat:'snow',   emoji:'🥚', rarity:'R',  accepts:['drowse_feather'] },
    // 砂漠
    { id:'sand_egg',     name:'すなの卵',     habitat:'desert', emoji:'🥚', rarity:'R',  accepts:['power_nut','tidy_broom','adventure_map'] },
    { id:'starry_egg',   name:'ほしぞらの卵', habitat:'desert', emoji:'🥚', rarity:'SR', accepts:['idea_shell','confidence_bookmark','adventure_map','travel_compass'] },
    // 遺跡
    { id:'karakuri_egg', name:'からくりの卵', habitat:'ruins',  emoji:'🥚', rarity:'R',  accepts:['tidy_broom','idea_shell','repair_kit'] },
    { id:'rune_egg',     name:'ルーンの卵',   habitat:'ruins',  emoji:'🥚', rarity:'SR', accepts:['echo_flute','idea_shell','read_bookmark'] },
    // 海辺
    { id:'drop_egg',     name:'しずくの卵',   habitat:'shore',  emoji:'🥚', rarity:'R',  accepts:['drop_bottle','sun_blanket'] },
    { id:'bubble_egg',   name:'あわの卵',     habitat:'shore',  emoji:'🥚', rarity:'R',  accepts:['drop_bottle','smile_bell'] },
    // 神社
    { id:'ward_egg',     name:'まよけの卵',   habitat:'shrine', emoji:'🥚', rarity:'SR', accepts:['ward_charm'] },
    { id:'shirotsu_egg', name:'しろつの卵',   habitat:'shrine', emoji:'🥚', rarity:'R',  accepts:['confidence_bookmark','smile_bell'] },
    // ギルド
    { id:'random_egg',   name:'ランダム卵',   habitat:'guild',  emoji:'🥚', rarity:'R',  accepts:['echo_flute','power_nut','sun_blanket','drowse_feather','tidy_broom','smile_bell','ward_charm','read_bookmark','repair_kit','adventure_map','travel_compass'] },
    { id:'nushi_egg',   name:'ぬしの卵',   habitat:null,  emoji:'🥚', rarity:'SR',  accepts:['echo_flute','power_nut','sun_blanket','drowse_feather','tidy_broom','smile_bell','ward_charm','read_bookmark','repair_kit','adventure_map','travel_compass'] },
    { id:'special_egg',  name:'特別卵',       habitat:'guild',  emoji:'🥚', rarity:'SSR',accepts:['confidence_bookmark','rainbow_drop'] },
  ];

  // ── 旅先（双六ステージ）の定義 ──────────────────────
  const HABITATS = ['forest','cave','snow','desert','ruins','shore','shrine','guild'];
  const HABITAT_LABEL = {
    forest:'森', cave:'洞窟', snow:'雪原', desert:'砂漠',
    ruins:'遺跡', shore:'海辺', shrine:'神社', guild:'ギルド',
  };
  // 旅先 → その旅先で出る卵ID（EGG_MASTER から自動生成）
  const HABITAT_EGGS = {};
  EGG_MASTER.forEach(e => {
    if (!e.habitat) return;
    if (!HABITAT_EGGS[e.habitat]) HABITAT_EGGS[e.habitat] = [];
    HABITAT_EGGS[e.habitat].push(e.id);
  });

  // 検索用インデックス
  // ═══ 100体ロスター統合（Step3+F：id/name/image/emoji ＋ attribute/rarity）═══
  //  _attr_rarity_draft.tsv を正とする。既存idは画像のみ roster に統一し、
  //  属性/レア度はマスター定義の現行値を維持。未定義の子は最小構成＋属性/レア度で追加。
  //  画像は単一PNGを全サイズ流用。孵化プール/クエストは未反映（後工程）。
  //  [id, no, name, attribute, rarity]
  const _ROSTER_100 = [
    ['guide_fairy', 1, '導きの妖精', 'idea', 'SSR', "道に迷うと、少し先で灯りをともす。行き先を決めるのはきみ。その一歩を見届けるのが、この子の仕事。"],
    ['hidamari_gorira', 2, 'ひだまりゴリラ', 'recover', 'R', "日なたのいちばん暖かい場所を覚えている。がんばった相手には、何も聞かずに隣を空けてくれる。"],
    ['echo_slime', 3, 'こだまスライム', 'study', 'R', "覚えた言葉を、ぷるんと揺れてまねする。難しい言葉ほど何度も練習するので、いつの間にか一緒に復習できる。"],
    ['tsuyukusa_pixie', 4, 'ツユクサピクシー', 'study', 'R', "朝露を集めて、眠そうな机にきらめきを置く。最初の一ページが開くと、花びらの羽がうれしそうに震える。"],
    ['mame_drako', 5, 'まめドラコ', 'exercise', 'R', "やる気が出ると、鼻先に小さな火がともる。張り切りすぎてくしゃみをすると、自分でもびっくりする。"],
    ['korokoro_iwamogu', 6, 'ころころ岩モグ', 'organize', 'R', "山ほどの片付けも、小石ひとつから始める。きれいになった場所でころんと丸まるのが、いちばんの楽しみ。"],
    ['hosikuzukurage', 7, 'ホシクズクラゲ', 'idea', 'R', "思いついたばかりの考えに引かれて漂ってくる。忘れそうなひらめきは、傘の内側でしばらく光っている。"],
    ['nejimakigoremu', 8, 'ねじまきゴーレム', 'organize', 'R', "決まった時間に、こつこつ動く小さな働き者。休む時間まできちんと守るところが、ひそかな自慢。"],
    ['kinokorisu', 9, 'きのこリス', 'study', 'N', "読みかけの本に、どんぐりのしおりを挟む。隠し場所を忘れても、好きなページだけは覚えている。"],
    ['soyokazeferet', 10, 'そよ風フェレット', 'adventure', 'R', "開いた窓から、新しい道の匂いを連れてくる。知らないことを見つけると、振り返ってきみを待つ。"],
    ['amedama_slime', 11, 'あめだまスライム', 'recover', 'R', "ひと息つくころ、ふわりと甘い香りがする。そばでころころ揺れていると、こわばった肩も少しほどける。"],
    ['koripengin', 12, 'こおりペンギン', 'recover', 'N', "ひんやりしたおなかで、熱くなった頭を冷ます。急いで滑ってきたのに、着いたらのんびり歩き始める。"],
    ['ponpokotanukin', 13, 'ぽんぽこタヌキン', 'social', 'R', "うれしい知らせは、おなかの太鼓でお祝いする。小さな「できた」でも、つい大きな音が出てしまう。"],
    ['chibigurifon', 14, 'ちびグリフォン', 'adventure', 'SR', "高いところへ飛ぶ前に、何度も風を確かめる。こわい気持ちも連れたまま、今日も羽を広げてみる。"],
    ['nemuri_hitsuji', 15, 'ねむりヒツジ', 'sleep', 'R', "数えられるたび、本人もだんだん眠くなる。最後まで起きて見守ろうとして、いつも先にまぶたが閉じる。"],
    ['hapakamereon', 16, 'はっぱカメレオン', 'study', 'N', "本の色に合わせて体を変える、静かな読書仲間。夢中になると色を変え忘れ、ページの上で見つかる。"],
    ['mizutamakabankuru', 17, 'みずたまカーバンクル', 'idea', 'SR', "額の宝石に、今日見つけた不思議を映す。答えが出ない夜も、その問いを大切そうに抱いて眠る。"],
    ['sabinejiinpu', 18, 'さびネジインプ', 'organize', 'R', "捨てられたネジにも、まだ出番があると信じている。直った道具を渡すときだけ、少し得意げな顔になる。"],
    ['moguransa', 19, 'もぐらランサー', 'exercise', 'R', "地面の下で毎日こっそり素振りしている。昨日より深く掘れた穴を見ると、槍を掲げて報告にくる。"],
    ['sirotamayuniko', 20, 'しろたまユニコ', 'idea', 'SR', "まだ形のない願いに、そっと角を寄せる。背中に乗せるのは苦手だけれど、隣を歩くのは得意。"],
    ['hotaruuruhu', 21, 'ホタルウルフ', 'focus', 'R', "集中が深まると、足元の灯りも静かになる。区切りが来るまで、机のそばで丸くなって待っている。"],
    ['kazekiritubaneryu', 22, 'かぜきりツバメ竜', 'adventure', 'SR', "向かい風の日ほど、翼の使い方をよく考える。新しい景色を見つけたら、最初にきみに知らせたい。"],
    ['kuristalrabit', 23, 'クリスタルラビット', 'idea', 'SR', "耳を澄ますと、考えがつながる小さな音を聞き取る。ひらめいた瞬間には、きみより先に耳が立つ。"],
    ['donguritorent', 24, 'どんぐりトレント', 'study', 'R', "毎日の学びを、年輪のようにゆっくり蓄える。芽が出ない日も、土の中では根が伸びていると知っている。"],
    ['huwakumoramu', 25, 'ふわ雲ラム', 'sleep', 'R', "眠る場所を探して、枕の上をふわふわ漂う。気に入った夜は、夢の端にも小さな雲が浮かぶ。"],
    ['hinokosaramanda', 26, 'ひのこサラマンダー', 'exercise', 'R', "一度に大きな炎は出せないけれど、火種を守るのは上手。小さく始めたことを、じっと温め続ける。"],
    ['koganekoganemusi', 27, 'こがねコガネムシ', 'organize', 'R', "散らかった場所から、大切なものを見つける名人。ぴかぴかの宝物より、使い込んだ道具がお気に入り。"],
    ['mohumohuyeti', 28, 'もふもふイエティ', 'recover', 'N', "大きな体で、ちょうどよい日陰をつくってくれる。抱きつかれると照れて、雪のほうを向いてしまう。"],
    ['sunanekomata', 29, 'すなネコマタ', 'adventure', 'R', "砂に残った足跡をたどって、寄り道を楽しむ。帰り道では二本のしっぽを立てて、きみの目印になる。"],
    ['mayoke_fukurou', 30, 'まよけフクロウ', 'restraint', 'SR', "つい伸びた手の先で、こほんと小さく咳をする。何を大切にしたかったか、思い出すまで待ってくれる。"],
    ['runetokage', 31, 'ルーンとかげ', 'focus', 'R', "静かに考える人のそばで、背中の文字が光る。読めない印も多いけれど、本人は全部わかっている顔。"],
    ['petit_mimic', 32, 'ぷちミミック', 'organize', 'R', "集めた宝物を、毎晩きちんと並べ直す。いちばん奥には、初めてきみからもらったものが入っている。"],
    ['minaraifenikkusu', 33, 'みならいフェニックス', 'exercise', 'SR', "まだ格好よく飛び立てず、灰をかぶる日もある。それでも翌朝には、羽づくろいをして練習を始める。"],
    ['nemuke_baku', 34, 'ねむけバク', 'sleep', 'R', "夜更かしの気配を嗅ぎつけ、そっとあくびを食べにくる。食べ終わるころには、自分も大あくび。"],
    ['yukidamagoburin', 35, 'ゆきだまゴブリン', 'exercise', 'N', "転がした雪玉の大きさで、今日のがんばりを測る。うまく丸まらない日も、雪遊びは最後まで楽しむ。"],
    ['sizukuseiren', 36, 'しずくセイレーン', 'recover', 'R', "言葉にならない疲れに、小さな鼻歌を添える。歌の切れ目には、水滴が落ちる音だけが聞こえる。"],
    ['tubomimantisu', 37, 'つぼみマンティス', 'focus', 'R', "花が開く瞬間を、じっと待つことができる。急がず構えるその姿は、集中するきみとよく似ている。"],
    ['hosizorakitune', 38, 'ほしぞらキツネ', 'idea', 'SR', "夜空に浮かんだ疑問を、しっぽでひとつずつなぞる。答えより先に、面白い問いを見つけることが多い。"],
    ['karakurinezumi', 39, 'からくりネズミ', 'organize', 'R', "机の隅で、使いやすい順番をこっそり研究している。鉛筆が取りやすい場所にあったら、この子の仕業かも。"],
    ['kogumanaito', 40, 'こぐまナイト', 'restraint', 'R', "小さな盾を磨いて、今日の約束を守る。誘惑に負けそうな日は、きみと一緒に盾の陰でひと休み。"],
    ['aobadoreiku', 41, 'あおばドレイク', 'study', 'R', "新しく覚えたことがあると、若葉が少し元気になる。わからない言葉には、首をかしげて一緒に向き合う。"],
    ['madoromi_kurage', 42, 'まどろみクラゲ', 'focus', 'SR', "集中と眠りのあいだを、ゆっくり泳いでいる。頭が疲れると目の前を横切り、休憩の潮時を教える。"],
    ['rubiisasori', 43, 'ルビーサソリ', 'idea', 'R', "面白いものを見つけると、しっぽの先が赤くきらめく。気に入った考えは、小石と一緒に大事に持ち帰る。"],
    ['sirotunoboa', 44, 'しろつのボア', 'exercise', 'R', "走り出す前に、足で地面をとんとん確かめる。勢い余って通り過ぎても、ちゃんと戻って迎えにくる。"],
    ['suzumetengu', 45, 'すずめ天狗', 'restraint', 'R', "風に流されそうになると、小さな羽うちわで踏ん張る。胸を張っているが、ときどき自分の風によろける。"],
    ['kobinhomunkurusu', 46, 'こびんホムンクルス', 'idea', 'SR', "小さな瓶の中で、大きな実験を考えている。失敗した泡の形まで、忘れないように指で描いている。"],
    ['kuronekosyeido', 47, 'くろねこシェイド', 'restraint', 'R', "静かな場所を見つけると、影の中から手招きする。やめると決めたものの前には、さりげなく座り込む。"],
    ['fuusenporuka', 48, 'ふうせんポルカ', 'social', 'N', "楽しそうな声に合わせて、ふわりとステップを踏む。話すのが苦手な相手にも、同じ高さで寄り添う。"],
    ['manmarukouramusi', 49, 'まんまる甲羅虫', 'focus', 'N', "気になるものがあっても、まずは今の一歩を進む。休むときは甲羅に引っ込み、きちんと静かになる。"],
    ['kohakurizaado', 50, 'こはくリザード', 'adventure', 'R', "初めて見た景色を、こはく色の瞳に焼き付ける。何度も通る道でも、昨日と違うものを見つけてくる。"],
    ['utatanedoragon', 51, 'うたたねドラゴン', 'sleep', 'R', "宝の山より、日当たりのよい寝床を探している。寝息に混じる小さな炎で、お茶がぬるく温まる。"],
    ['sakurasupuraito', 52, 'さくらスプライト', 'recover', 'R', "ひと息ついた肩に、花びらを一枚のせていく。散ってしまったあとも、ほのかな春の匂いが残る。"],
    ['batibatisupaaku', 53, 'ばちばちスパーク', 'exercise', 'R', "動きたくてうずうずすると、小さな火花が跳ねる。準備運動を覚えてからは、放電も少し上手になった。"],
    ['doronkoookuretto', 54, 'どろんこオークレット', 'exercise', 'N', "ころんだ場所の泥まで、冒険のお土産にしてしまう。帰ってきたらまず手を洗い、今日の話を始める。"],
    ['ringowaamu', 55, 'りんごワーム', 'study', 'N', "本の虫になろうとして、りんごのそばで読書中。難しいページでは、体を疑問符の形に曲げている。"],
    ['kiramekiinkoryuu', 56, 'きらめきインコ竜', 'idea', 'SR', "気に入った言葉を覚えて、少し違う調子で歌う。何げない一言も、この子が歌うと新しい発見になる。"],
    ['kotukotusukeruton', 57, 'こつこつスケルトン', 'study', 'R', "毎日の練習で、骨がこつこつ小さく鳴る。昨日つまずいたところも、今日は最初から確かめている。"],
    ['himitumomonga', 58, 'ひみつモモンガ', 'adventure', 'R', "知らない道の地図を、こっそり集めている。とっておきの寄り道は、仲よくなった相手だけに教える。"],
    ['wataamebiisuto', 59, 'わたあめビースト', 'social', 'R', "迫力のある声を練習しても、出るのはふわふわの鳴き声。そばで笑ってもらえると、ついもう一度やる。"],
    ['konpeitoufearii', 60, 'こんぺいとうフェアリー', 'social', 'R', "やさしい言葉を聞くと、小さな星をくるくる回す。誰にも聞こえなかった親切も、どこかで見つけてくる。"],
    ['sumirekoboruto', 61, 'すみれコボルト', 'restraint', 'R', "小さな庭の手入れを、毎朝欠かさず続けている。花を摘みたくなっても、咲いたまま眺める日をつくる。"],
    ['kaigaramameido', 62, 'かいがらマーメイド', 'recover', 'R', "大切な貝殻には、穏やかな波の音をしまってある。疲れた日に耳を寄せると、少しだけ海が近くなる。"],
    ['yuramekiwisupu', 63, 'ゆらめきウィスプ', 'focus', 'R', "手元に意識を戻すと、炎もすっとまっすぐになる。気が散ったときは揺れながら、帰りを待っている。"],
    ['turaraharinezumi', 64, 'つららハリネズミ', 'sleep', 'N', "静かな夜には、つららの針がかすかに鳴る。安心して丸くなると、その音もそっと小さくなる。"],
    ['patapatagagoiru', 65, 'ぱたぱたガーゴイル', 'restraint', 'R', "見張りの練習に張り切る、小さな守り手。怖がらせる顔より、おかえりの顔のほうが上手らしい。"],
    ['chibikeruberosu', 66, 'ちびケルベロス', 'restraint', 'SR', "三つの頭で、見張りと応援と居眠りを分担する。たまに全員が眠ってしまうが、呼べば一斉に起きる。"],
    ['morinopanpukin', 67, '森のパンプキン', 'study', 'R', "森で聞いた話を、おなかの中にたっぷり蓄える。秋の夜には、覚えた話をぽつぽつ聞かせてくれる。"],
    ['kometubugoremu', 68, 'こめつぶゴーレム', 'organize', 'R', "小さすぎて見落としそうな仕事にも、せっせと取り組む。ひと粒ずつ片付けたあとを、誇らしげに振り返る。"],
    ['awaawatatunoko', 69, 'あわあわタツノコ', 'recover', 'N', "深呼吸に合わせて、丸い泡をひとつ吐く。うまく丸くならなくても、次の息でまた試してみる。"],
    ['tenorimanmos', 70, 'てのりマンモス', 'organize', 'N', "大きな荷物を運ぶ夢を見ている、小さな力持ち。机の消しゴムを押すときも、真剣な顔は変わらない。"],
    ['majinaikarasu', 71, 'まじないカラス', 'restraint', 'R', "大切な約束を忘れないよう、小枝を一本並べておく。おまじないの効き目は、一緒に確かめていきたい。"],
    ['urokorisuryu', 72, 'うろこリス竜', 'study', 'R', "集めた木の実と、覚えた知識を大事にしまう。ときどき取り出して確かめるので、忘れ物は意外に少ない。"],
    ['kodaihaniwa', 73, '古代ハニワ', 'organize', 'R', "はるか昔から、同じ場所で人の営みを眺めてきた。急ぐ日にも、その歩幅だけは変わらない。"],
    ['kaerusennin', 74, 'カエル仙人', 'idea', 'SR', "難しい問いにも、まずは池をひと眺めする。ぽちゃんと波紋が広がるころ、思いがけない一言をくれる。"],
    ['suyasuyanomu', 75, 'すやすやノーム', 'sleep', 'N', "夜になると道具をしまい、寝床を整え始める。明日も働けるようにと、眠る支度にも手を抜かない。"],
    ['irukahakase', 76, 'イルカ博士', 'study', 'SR', "わからないことに出会うと、うれしそうに跳ねる。説明は得意だが、話が面白くなると潮を吹いてしまう。"],
    ['kogarasiusagi', 77, 'こがらしうさぎ', 'sleep', 'N', "冷たい風の日には、落ち葉を集めて寝床をつくる。ひとりぶんより少し広いのは、誰かを待っているから。"],
    ['honewanko', 78, 'ほねワンコ', 'social', 'N', "大好きな相手が来ると、全身をかたかた鳴らして喜ぶ。拾ってきた骨は、見せたあとで大事に持ち帰る。"],
    ['mizugumo', 79, 'みずぐも', 'focus', 'N', "水面の小さな揺れを読み、そっと足を運ぶ。焦って波を立てた日は、静まるまで一緒に待っている。"],
    ['medamarantan', 80, 'めだまランタン', 'focus', 'R', "手元だけを照らす、気配り上手な灯り。きみが顔を上げると、まぶしくないよう少し目を細める。"],
    ['koorinotonakai', 81, 'こおりのトナカイ', 'adventure', 'SR', "雪に隠れた道を、一歩ずつ確かめて進む。振り返るたび、きみの足跡があるか見ている。"],
    ['yoidoresiidora', 82, 'よいどれシードラ', 'recover', 'R', "波に揺られているうちに、すっかりいい気分。大事な話をするときだけ、ぴんと姿勢を正そうとする。"],
    ['marutabiibaa', 83, 'まるたビーバー', 'organize', 'R', "大きな橋も、手に持てる一本からつくり始める。渡り終えたあとまで、ぐらつきがないか気にしている。"],
    ['nazonazosufinkusu', 84, 'なぞなぞスフィンクス', 'idea', 'SR', "答えを当ててもらうのが好きなのに、ついヒントを出す。考えている顔を見ると、うれしくて待ちきれない。"],
    ['pikapikabii', 85, 'ぴかぴかビー', 'social', 'N', "誰かのよいところを見つけると、おなかが光る。本人の背中は見えないので、光っていると教えてあげよう。"],
    ['hyoutanntanuki', 86, 'ひょうたんタヌキ', 'social', 'N', "ひょうたんをぽんと鳴らして、話の輪に加わる。中に何が入っているかは、その日の気分で変わるらしい。"],
    ['nejiretunoyagi', 87, 'ねじれ角ヤギ', 'exercise', 'R', "まっすぐ登れない坂では、足場を変えてみる。遠回りして着いた頂上でも、胸を張って景色を見せる。"],
    ['komainubebii', 88, '狛犬ベビー', 'restraint', 'R', "まだ小さな声で、大切な場所を守っている。きみが帰る足音だけは、遠くからでも聞き分ける。"],
    ['tibinaaga', 89, 'ちびナーガ', 'restraint', 'R', "自分のしっぽで、守りたいものをそっと囲む。力を込めすぎない抱き方を、毎日練習している。"],
    ['oniuupaaruupaa', 90, 'おにウーパールーパー', 'exercise', 'R', "小さな角を立てて、やるぞの顔を見せる。泳ぎ疲れたら、ぷかりと浮かんで上手に休む。"],
    ['arupakadaitouryou', 91, 'アルパカ大統領', 'social', 'SR', "みんなの話を聞くうちに、会議がよく長引く。最後には必ず、いちばん静かだった子にも顔を向ける。"],
    ['mayoityou', 92, 'まよい蝶', 'sleep', 'R', "行き先を決めかねて、夜の花の周りをひらひら巡る。ひと休みする場所は、不思議といつもきみのそば。"],
    ['edisonpanda', 93, 'エジソンパンダ', 'idea', 'SR', "思いついた道具をつくっては、首をかしげて直している。うまくいかなかった部品にも、次の出番を考える。"],
    ['gekkabyakko', 94, '月下白虎', 'adventure', 'SSR', "月明かりの道を、音もなく隣で歩く。立ち止まった夜には、きみがまた歩き出すまで空を見ている。"],
    ['kimerachiitaa', 95, 'キメラチーター', 'exercise', 'SR', "走るのが大好きで、風の匂いをよく覚えている。きみと歩く日は、ゆっくり進む景色も楽しんでいる。"],
    ['taimuvanpaia', 96, 'タイムヴァンパイア', 'restraint', 'SSR', "永い時間を知っているから、小さな一分を粗末にしない。きみと過ごした時間は、古い時計にそっと刻む。"],
    ['piisugenbu', 97, 'ピース玄武', 'recover', 'SSR', "急な雨にも動じず、甲羅の下に場所を空ける。雨がやむまで話すのも、黙っているのも好き。"],
    ['kouhukufenikkusu', 98, '幸福フェニックス', 'recover', 'SSR', "消えかけた火にも、まだ温もりがあると知っている。もう一度始める朝、その羽はやわらかく輝く。"],
    ['gokigentibinezumi', 99, 'ごきげんちびネズミ', 'social', 'N', "今日あった小さないいことを、指折り数える。指が足りなくなると、しっぽまで使おうとする。"],
    ['niji_slime', 100, 'にじいろスライム', 'adventure', 'SSR', "一緒に過ごした日々が、体の中で少しずつ色になる。何色になるかは、この子もまだ知らない。"],
  ];
  (function attachRoster100() {
    const byId = {};
    OTOMON_MASTER.forEach(o => { byId[o.id] = o; });
    _ROSTER_100.forEach(([id, no, name, attribute, rarity, description]) => {
      const p = 'assets/otomon/roster/pet_' + String(no).padStart(3, '0') + '.webp';
      const img = { small: p, medium: p, large: p, original: p };
      if (byId[id]) {
        byId[id].image = img;            // 既存：属性/レア度は維持
        byId[id].description = description;
      } else {
        OTOMON_MASTER.push({             // 新規：最小構成＋属性/レア度で追加
          id, name, emoji: '🐾', rarity, attribute, image: img, description, rosterOnly: true,
        });
      }
    });
  })();
  const OTOMON_BY_ID = Object.fromEntries(OTOMON_MASTER.map(o => [o.id, o]));
  const WAKE_BY_ID   = Object.fromEntries(WAKE_ITEM_MASTER.map(w => [w.id, w]));
  const EGG_BY_ID    = Object.fromEntries(EGG_MASTER.map(e => [e.id, e]));

  // ── 小道具（app.js に依存しない自前実装）──────────────
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const todayKey = () => dayKey(new Date());
  const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
  const newUid = () => 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const pick   = arr => arr[Math.floor(Math.random() * arr.length)];

  // ── UI層（第2 IIFE）への変更通知フック。未設定なら何もしない ──
  //  state を保存するたびに notifyChange() を呼び、UIが自動で再描画される。
  let _onChange = null;
  function setOnChange(fn) { _onChange = (typeof fn === 'function') ? fn : null; }
  function notifyChange() { if (_onChange) { try { _onChange(); } catch (_) {} } }

  // ── localStorage（既存パターンに合わせて load/save 一対）──
  function loadEggs() { try { return JSON.parse(localStorage.getItem('gq_eggs') || '[]') || []; } catch { return []; } }
  function saveEggs() { const ok = safeSetItem('gq_eggs', JSON.stringify(eggs)); notifyChange(); return ok; }
  let eggs = loadEggs();

  function loadHatchQuest() { try { return JSON.parse(localStorage.getItem('gq_hatch_quest') || 'null'); } catch { return null; } }
  function saveHatchQuest() { safeSetItem('gq_hatch_quest', JSON.stringify(hatchQuest)); notifyChange(); }
  let hatchQuest = loadHatchQuest();

  const DEFAULT_OTOMON = { discovered:{}, active:'', nudgeOn:true, nushiGranted:[] };
  function loadOtomon() {
    try { return Object.assign({}, DEFAULT_OTOMON, JSON.parse(localStorage.getItem('gq_otomon') || '{}')); }
    catch { return { ...DEFAULT_OTOMON, discovered:{} }; }
  }
  function saveOtomon() { safeSetItem('gq_otomon', JSON.stringify(otomonState)); notifyChange(); }
  let otomonState = loadOtomon();

  function getRecentLines() {
    const recent = otomonState.recentLines;
    return Array.isArray(recent) ? recent.filter(id => typeof id === 'string').slice(-3) : [];
  }
  function pushRecentLine(id) {
    otomonState.recentLines = [...getRecentLines(), id].slice(-3);
    saveOtomon();
  }

  function getHomeLineState() {
    return {
      homeTurn: { ...otomonState.homeTurn },
      homeLastTopic: otomonState.homeLastTopic ?? '',
      homePush: otomonState.homePush ? { ...otomonState.homePush } : null,
    };
  }

  function saveHomeLineState({ homeTurn, homeLastTopic, homePush }) {
    otomonState.homeTurn = { ...homeTurn };
    otomonState.homeLastTopic = homeLastTopic;
    otomonState.homePush = homePush ? { ...homePush } : null;
    saveOtomon();
  }

  // ── 目覚めアイテムの在庫（消費型）── localStorage: gq_wake_items = { id: 個数 }
  //  初回のみスターターセットを配布。使うと1個ずつ減る。補充は grantWakeItem。
  const STARTER_WAKE = {
    echo_flute:5, focus_candle:5, power_nut:5, sun_blanket:5, drowse_feather:5,
    smile_bell:5, tidy_broom:5, idea_shell:5, ward_charm:5, drop_bottle:5,
    adventure_map:3, travel_compass:3, repair_kit:3, read_bookmark:3,
    starter_seed:3, retry_quill:2,
  };
  function loadWakeItems() { try { return JSON.parse(localStorage.getItem('gq_wake_items') || 'null'); } catch { return null; } }
  function saveWakeItems() { safeSetItem('gq_wake_items', JSON.stringify(wakeItems)); notifyChange(); }
  let wakeItems = loadWakeItems();
  if (!wakeItems || typeof wakeItems !== 'object') {
    wakeItems = { ...STARTER_WAKE };
    // 保存側(setItem)は例外を想定していない。ここで飛ぶと otomon.js が
    // 途中で止まるので、初期化だけは失敗しても続行できるようにする
    try { saveWakeItems(); } catch (e) { console.warn('[GQ] 目覚めアイテムの初期保存に失敗', e && e.name); }
  }

  function getWakeCount(id)     { return wakeItems[id] || 0; }
  function grantWakeItem(id, n) { if (!WAKE_BY_ID[id]) return false; wakeItems[id] = getWakeCount(id) + (n || 1); saveWakeItems(); return true; }
  function consumeWakeItem(id)  { if (getWakeCount(id) <= 0) return false; wakeItems[id] -= 1; saveWakeItems(); return true; }
  function getWakeInventory()   { return WAKE_ITEM_MASTER.map(w => ({ ...w, count: getWakeCount(w.id) })); }

  // ── B: すごろくのアイテムマスで一定確率「目覚めアイテム」を拾う ──
  //  app.js の item マスから呼ぶ。当たれば在庫に1個足し、到着演出用の説明を返す。
  const SUGOROKU_WAKE_RATE = 0.5;   // アイテムマスの約半分で目覚めアイテム
  // 確定で目覚めアイテムを1つ渡す（すごろくの装備報酬置換などから使う）
  // いま持っている卵が受け付ける種類を集める（accepts の和集合）。
  //  卵が1つも無ければ空を返し、呼び出し側は従来どおり全体から配る。
  function wantedWakeIds() {
    const want = new Set();
    eggs.forEach(e => {
      const def = EGG_BY_ID[e.eggId];
      (def && Array.isArray(def.accepts) ? def.accepts : []).forEach(id => want.add(id));
    });
    return want;
  }

  // ⚠️ 手持ちの卵が「使える種類」を優先して配る。これが無いと、持っていても
  //    使えないアイテムばかり出る（2026-10-23 実測：卵1個のとき82%が無駄。
  //    まよけ/ねむりの卵は受け付けが1種しかなく、孵すのに292セッション相当だった）。
  //    孵る側の candidatePoolIds に入っている「未所持を優先」と同じ発想を、
  //    配る側にも入れる。**もらえる個数は増やさない**（無駄を減らすだけなので、
  //    判断基準1「努力を要求しない報酬を与えない」に触れない）。
  function grantRandomWakeItem() {
    const pool = WAKE_ITEM_MASTER.filter(w => !w.special && w.questPool);
    if (!pool.length) return null;
    const want      = wantedWakeIds();
    const preferred = pool.filter(w => want.has(w.id));
    const it = pick(preferred.length ? preferred : pool);   // 使える種が無ければ従来どおり
    grantWakeItem(it.id, 1);
    return {
      name: it.name, emoji: it.emoji, rarity: 'common',
      effect: { desc: 'オトモンの卵を起こすのに使える' },
      flavorText: '目覚めアイテム（孵化クエスト用）', _wakeItem: it.id,
    };
  }
  function maybeGrantWakeItem(/* stage */) {
    if (Math.random() > SUGOROKU_WAKE_RATE) return null;
    return grantRandomWakeItem();
  }

  // ═══ 節目の特別報酬（特別卵＝SSRを起こすための唯一の入手経路）═══
  //  「特別卵」が受け付ける 自信のしおり / にじいろの雫 は、どちらも special 扱いで
  //  随時ドロップから外してある（＝ばらまかない）。その代わり、本当に積み上げた
  //  節目にだけ渡す。合計5個＝特別卵1個ぶん（HATCH_GOAL.SSR）にそろえてある。
  //
  //  ⚠️ バッジ側（settings-genre.js）から配らないこと。checkBadges() は boot.js の
  //     読み込み時にも走るが、その時点で otomon.js はまだ読み込まれていない（掟2）。
  //     最後に読まれるこちらから gq_badges を直読みして判定する。
  //  ⚠️ バッジは一度取ると再発火しないので、すでに達成済みの人にも1回だけ遡って配る。
  //     配ったかどうかは gq_milestone_rewards に残す（gq_ 接頭辞なのでバックアップ対象）。
  const MILESTONE_REWARDS = [
    { badge:'sk_10',  item:'confidence_bookmark', n:2, label:'世界樹に実を10個ならせた' },
    { badge:'st_30',  item:'rainbow_drop',        n:2, label:'30日つづけた' },
    { badge:'st_100', item:'rainbow_drop',        n:1, label:'100日つづけた' },
  ];
  function loadMilestoneClaims() {
    try { return JSON.parse(localStorage.getItem('gq_milestone_rewards') || '{}') || {}; }
    catch (e) { return {}; }
  }
  //  受け取っていない節目の報酬を配る。配った分を配列で返す（空なら何も起きていない）。
  function claimMilestoneRewards() {
    let badges;
    try { badges = JSON.parse(localStorage.getItem('gq_badges') || '{}') || {}; }
    catch (e) { return [];  }
    const claimed = loadMilestoneClaims();
    const got = [];
    MILESTONE_REWARDS.forEach(m => {
      if (!badges[m.badge] || claimed[m.badge]) return;   // 未達成／配布済みは飛ばす
      grantWakeItem(m.item, m.n);
      claimed[m.badge] = Date.now();
      const def = WAKE_BY_ID[m.item] || {};
      got.push({ badge:m.badge, item:m.item, n:m.n, label:m.label,
                 name:def.name || m.item, emoji:def.emoji || '🎁' });
    });
    if (got.length) safeSetItem('gq_milestone_rewards', JSON.stringify(claimed));
    return got;
  }

  // ── 誕生時フック（UI層が「誕生演出」を出すために使う。未設定なら何もしない）──
  let _onHatch = null;
  function setOnHatch(fn)        { _onHatch = (typeof fn === 'function') ? fn : null; }
  function notifyHatch(otomon)   { if (_onHatch) { try { _onHatch(otomon); } catch (_) {} } }

  // ── なつき段階の昇格フック（UI層が昇格トーストを出す。未設定なら何もしない）──
  let _onBondUp = null;
  function setOnBondUp(fn)             { _onBondUp = (typeof fn === 'function') ? fn : null; }
  function notifyBondUp(otomon, tier, prevTier)  { if (_onBondUp) { try { _onBondUp(otomon, tier, prevTier); } catch (_) {} } }

  // ── 連続ふれあい節目フック（UI層が祝福トーストを出す。未設定なら何もしない）──
  let _onStreak = null;
  function setOnStreak(fn)                { _onStreak = (typeof fn === 'function') ? fn : null; }
  function notifyStreak(otomon, streak)  { if (_onStreak) { try { _onStreak(otomon, streak); } catch (_) {} } }

  // ═══ ① 卵入手 ═════════════════════════════════════════
  // 双六ステージ → 旅先 を循環で対応づけ（stage1=森, 2=洞窟 … 8=ギルド, 以降くり返し）
  function habitatForStage(stage) {
    const st = window.Areas && window.Areas.continentForStage
      ? window.Areas.continentForStage(stage) : null;
    if (st && st.habitat && HABITATS.includes(st.habitat)) return st.habitat;
    const i = ((Number(stage) || 1) - 1) % HABITATS.length;
    return HABITATS[i < 0 ? 0 : i];
  }
  // 卵を1つ拾って gq_eggs に追加。戻り値は app.js の到着GET演出に流せる形（P1で接続）。
  function maybeDropEgg(stage) {
    const hab  = habitatForStage(stage);
    const pool = (HABITAT_EGGS[hab] || []).map(id => EGG_BY_ID[id]).filter(Boolean);
    if (!pool.length) return null;
    const def = pick(pool);
    const egg = {
      uid: newUid(), eggId: def.id, gauge: 0, goal: def.goal ?? HATCH_GOAL[def.rarity],
      usedItem: null, sleeping: false, gotAt: Date.now(),
    };
    eggs.push(egg); saveEggs();
    return {
      name: def.name, emoji: def.emoji, rarity: 'common',
      effect: { desc: `${HABITAT_LABEL[hab]}で見つけた卵` },
      flavorText: '静かに震えている……', _eggUid: egg.uid,
    };
  }

  function nushiGrantedSet() {
    const set = new Set(Array.isArray(otomonState.nushiGranted) ? otomonState.nushiGranted : []);
    eggs.forEach(e => { if (e.nushiOf) set.add(e.nushiOf); });
    Object.values(otomonState.discovered).forEach(r => { if (r && r.nushiOf) set.add(r.nushiOf); });
    return set;
  }
  function grantNushiEgg(stageNo) {
    const st = window.Areas && window.Areas.continentForStage(stageNo);
    if (!st || !st.nushi || !OTOMON_BY_ID[st.nushi]) return null;
    if (nushiGrantedSet().has(st.id)) return grantRandomWakeItem();
    const rarity = OTOMON_BY_ID[st.nushi].rarity;
    const egg = { uid:newUid(), eggId:'nushi_egg', gauge:0, goal:HATCH_GOAL[rarity] || 4,
      usedItem:null, sleeping:false, gotAt:Date.now(), pendingId:st.nushi, nushiOf:st.id };
    eggs.push(egg);
    if (!saveEggs()) {
      eggs = eggs.filter(x => x.uid !== egg.uid);
      notifyChange();
      return null;
    }
    const g = Array.isArray(otomonState.nushiGranted) ? otomonState.nushiGranted : [];
    if (!g.includes(st.id)) g.push(st.id);
    otomonState.nushiGranted = g; saveOtomon();
    return { name:'ぬしの卵', emoji:'🥚', rarity:'rare',
      effect:{ desc:`${st.name}のぬしが眠っている` },
      flavorText:'大陸を歩ききった者にだけ託される卵。', _eggUid:egg.uid };
  }
  function grantMissedNushiEggs(pos) {
    let n = 0;
    const done = Math.min(Math.floor(Math.max(0, Number(pos) || 0) / 100), 8);
    for (let k = 1; k <= done; k++) {
      const st = window.Areas && window.Areas.continentForStage(k);
      if (st && !nushiGrantedSet().has(st.id) && grantNushiEgg(k)) n++;
    }
    return n;
  }

  function listEggs() { return eggs.slice(); }
  function getEgg(uid) { return eggs.find(e => e.uid === uid) || null; }

  // その卵に使える目覚めアイテム（accepts + universal特別）を返す
  function acceptedItems(uid) {
    const e = getEgg(uid); if (!e) return [];
    const def = EGG_BY_ID[e.eggId];
    const ids = (def && Array.isArray(def.accepts)) ? def.accepts.slice() : [];
    WAKE_ITEM_MASTER.forEach(w => { if (w.special === 'universal' && !ids.includes(w.id)) ids.push(w.id); });
    return ids.map(id => WAKE_BY_ID[id]).filter(Boolean);
  }

  // ── 集中時間で卵を温める ──
  let lastWarm = null;
  function getLastWarm() { return lastWarm; }
  function getWarmingEgg() { return eggs.find(e => e.warming) || null; }

  function setWarming(uid) {
    const egg = getEgg(uid);
    if (!egg) return false;
    for (const e of eggs) {
      if (e === egg) e.warming = true;
      else if (e.warming) e.warming = false;
    }
    saveEggs();
    return true;
  }

  function warmResult(egg, before, autoPicked = false) {
    const { uid, eggId, gauge: after, goal } = egg;
    return { uid, eggId, before, after, goal, full: after >= goal, autoPicked };
  }

  function warmEgg(mins) {
    if (!Number.isFinite(mins) || mins < 1 || !eggs.length) return null;
    let egg = getWarmingEgg();
    const autoPicked = !egg;
    if (autoPicked) {
      egg = eggs.reduce((oldest, e) => e.gotAt < oldest.gotAt ? e : oldest);
      egg.warming = true;
    }
    const before = egg.gauge || 0;
    const pipMins = EGG_BY_ID[egg.eggId]?.pipMins ?? WARM_MINS_PER_PIP;
    const total = (egg.warmMins || 0) + mins;
    egg.gauge = Math.min(egg.goal, before + Math.floor(total / pipMins));
    egg.warmMins = egg.gauge >= egg.goal ? 0 : total % pipMins;
    saveEggs();
    return warmResult(egg, before, autoPicked);
  }

  function shortcutItemIds(uid) {
    return getEgg(uid) ? [...acceptedItems(uid).map(item => item.id), 'retry_quill'] : [];
  }

  function pickShortcutItem(uid) {
    let best = null;
    let bestCount = 0;
    for (const id of shortcutItemIds(uid)) {
      const count = getWakeCount(id);
      if (count > bestCount) {
        best = id;
        bestCount = count;
      }
    }
    return best;
  }

  function applyShortcut(uid, itemId) {
    const egg = getWarmingEgg();
    if (!egg || egg.uid !== uid) return { error: '温め中の卵を選んでください' };
    const before = egg.gauge || 0;
    if (before >= egg.goal) return { error: 'この卵はすでに満タンです' };
    if (!shortcutItemIds(uid).includes(itemId)) return { error: 'この卵には、その目覚めアイテムは使えません' };
    if (!consumeWakeItem(itemId)) return { error: 'その目覚めアイテムを持っていません' };
    egg.gauge = before + 1;
    if (egg.gauge >= egg.goal) egg.warmMins = 0;
    saveEggs();
    return warmResult(egg, before);
  }

  function hatchWarming() {
    const egg = getWarmingEgg();
    if (!egg || !(egg.gauge >= egg.goal)) return null;
    return hatch(egg.uid, true);
  }

  function candidateEggs(n = 3) {
    const seen = new Set();
    const byRarity = new Map();
    for (const egg of eggs) {
      if (egg.warming || seen.has(egg.eggId)) continue;
      seen.add(egg.eggId);
      const rarity = EGG_BY_ID[egg.eggId]?.rarity;
      if (!byRarity.has(rarity)) byRarity.set(rarity, []);
      byRarity.get(rarity).push(egg);
    }
    const mixed = [];
    for (const group of byRarity.values()) {
      group.forEach((egg, i) => {
        if (!mixed[i]) mixed[i] = [];
        mixed[i].push(egg);
      });
    }
    return mixed.flat().slice(0, Math.max(0, n));
  }

  function grantStarterEggIfNeeded() {
    if (eggs.length || otomonState.starterGranted || Object.keys(otomonState.discovered).length) return null;
    const def = EGG_BY_ID.starter_egg;
    // 渡した時点で温め中にする（召喚の最後に渡すと、1回目の旅から一緒に歩ける。UX評価 G-2）
    const egg = {
      uid: newUid(), eggId: def.id, gauge: 0, goal: def.goal,
      usedItem: null, sleeping: false, gotAt: Date.now(), warming: true,
    };
    for (const e of eggs) e.warming = false;
    eggs.push(egg);
    if (!saveEggs()) {
      eggs = eggs.filter(e => e !== egg);
      notifyChange();
      return null;
    }
    otomonState.starterGranted = true;
    saveOtomon();
    return egg;
  }

  // ═══ ② 目覚めアイテムを使う → ③ クエスト発生 ═══════════
  function useWakeItem(eggUid, itemId) {
    const item = WAKE_BY_ID[itemId];
    if (!item) return { error: 'アイテムが見つかりません' };
    if (getWakeCount(itemId) <= 0) return { error: `${item.name}を持っていません` };
    // きずなのリボンは「卵」ではなく「お供オトモン」に使う特別アイテム。
    // 卵チェックより前で処理する（eggUid は不要）。
    if (item.special === 'bond') return applyBondRibbon(itemId);

    const e = getEgg(eggUid);
    if (!e) return { error: '卵が見つかりません' };
    // オトモンクエストは同時に1つだけ（先に達成してから次へ）
    if (hatchQuest && !hatchQuest.done)
      return { error: '進行中のオトモンクエストがあります。先にそれを達成してね' };

    // 再挑戦の羽ペン：眠った卵を起こすだけ（クエストは作らない）
    if (item.special === 'retry') {
      if (!e.sleeping) return { error: 'この卵は眠っていません' };
      consumeWakeItem(itemId); e.sleeping = false; saveEggs();
      return { retry: true, eggUid };
    }

    const def = EGG_BY_ID[e.eggId];
    const universal = item.special === 'universal';
    if (!universal && def && Array.isArray(def.accepts) && !def.accepts.includes(itemId))
      return { error: 'この卵には、その目覚めアイテムは使えません' };

    // ── 孵化候補を確定して卵に記録（クエスト帯＝候補オトモンのレア度）──
    //  この卵で最初にアイテムを使った時に1体決めて固定。以後 hatch() もこれを使う。
    if (!e.pendingId) { e.pendingId = candidateFor(item); }
    const rarity = (OTOMON_BY_ID[e.pendingId] && OTOMON_BY_ID[e.pendingId].rarity) || 'N';

    const q = pickQuestByRarity(item, rarity);
    consumeWakeItem(itemId);                 // 消費型：1個減らす
    e.usedItem = itemId; e.sleeping = false; saveEggs();
    hatchQuest = {
      eggUid, itemId, kind: q.kind, text: q.text, gauge: q.gauge || 1,
      questRarity: q.rarity, tag: q.tag, note: q.note || '',
      issuedDate: todayKey(), done: false,
    };
    saveHatchQuest();
    return { quest: hatchQuest };
  }

  // ── 孵化候補プールの決定（favors → 属性一致 → 全体）: hatch と共通 ──
  //
  // ⚠️ まだ仲間になっていない子を優先する。これが無いと同じ子ばかり孵る。
  //    目覚めアイテム19種のうち11種は favors が1体しかなく、favors を
  //    無条件に最優先すると **100%その子が出る**（2026-09-08 ヨージ報告）。
  //    所持済みを外して1段広げることで、同じアイテムでも次は別の子に出会える。
  //    全100体そろったときだけ、元のプールに戻して重複を許す（count が増える）。
  function isOwned(id) { return !!otomonState.discovered[id]; }

  const NUSHI_IDS = () => window.Areas ? window.Areas.STAGES.map(s => s.nushi).filter(Boolean) : [];
  function candidatePoolIds(item) {
    const nushi = new Set(NUSHI_IDS());
    const favors = (item && item.favors || []).filter(id => OTOMON_BY_ID[id] && !nushi.has(id));
    const byAttr = (item && item.attribute)
      ? OTOMON_MASTER.filter(o => o.attribute === item.attribute && !nushi.has(o.id)).map(o => o.id)
      : [];
    const all = OTOMON_MASTER.filter(o => !nushi.has(o.id)).map(o => o.id);

    // 未所持を優先して、favors → 属性 → 全体 の順に降りていく
    for (const tier of [favors, byAttr, all]) {
      const fresh = tier.filter(id => !isOwned(id));
      if (fresh.length) return fresh;
    }
    // ここに来るのは「候補が全部そろっている」とき。従来どおりの優先順で返す
    if (favors.length) return favors;
    if (byAttr.length) return byAttr;
    return all;
  }
  function candidateFor(item) { return pick(candidatePoolIds(item)); }

  // ── レア度帯からクエストを抽選（無ければ1段下へフォールバック）──
  //  questPool が {N,R,SR,SSR} 構造。旧・配列形にも後方互換で対応。
  const RARITY_FALLBACK = { UR:'SSR', SSR:'SR', SR:'R', R:'N', N:'N' };
  const GENERIC_QUEST = { kind:'start', text:'1分だけ着手する', gauge:1, mins:1, tag:'start', note:'', rarity:'N' };
  function pickQuestByRarity(item, rarity) {
    const qp = item && item.questPool;
    if (Array.isArray(qp)) return qp.length ? pick(qp) : GENERIC_QUEST;   // 旧・フラット形の保険
    if (!qp || typeof qp !== 'object') return GENERIC_QUEST;
    let r = (rarity === 'UR') ? 'SSR' : rarity;                            // UR は SSR 帯を流用
    const seen = {};
    while (r && !seen[r]) {
      seen[r] = true;
      const arr = qp[r];
      if (arr && arr.length) return pick(arr);
      r = RARITY_FALLBACK[r];                                             // 候補が無ければ1段下へ
    }
    return GENERIC_QUEST;                                                 // N も無い → 汎用N
  }

  function getActiveQuest() { return hatchQuest; }

  // ═══ ④ 達成 → 孵化ゲージ → ⑤ 誕生 ════════════════════
  function completeActiveQuest() {
    if (!hatchQuest || hatchQuest.done) return { error: '達成できるクエストがありません' };
    const e = getEgg(hatchQuest.eggUid);
    if (!e) { hatchQuest = null; saveHatchQuest(); return { error: '対象の卵が見つかりません' }; }
    e.gauge = Math.min(e.goal, (e.gauge || 0) + (hatchQuest.gauge || 1));
    saveEggs();
    const res = { eggUid: e.uid, gauge: e.gauge, goal: e.goal, hatched: null };
    if (e.gauge >= e.goal) res.hatched = hatch(e.uid);  // ⑤ 誕生
    hatchQuest = null; saveHatchQuest();                // クエストは消費
    if (res.hatched) notifyHatch(res.hatched);          // UIへ誕生演出を依頼
    return res;
  }

  function warmingHatchPool(egg) {
    const nushi = new Set(NUSHI_IDS());
    const accepts = EGG_BY_ID[egg.eggId]?.accepts || [];
    const favors = [...new Set(accepts.flatMap(id => WAKE_BY_ID[id]?.favors || []))]
      .filter(id => OTOMON_BY_ID[id] && !nushi.has(id));
    const fresh = favors.filter(id => !isOwned(id));
    return fresh.length ? fresh : favors;
  }

  // 孵化：確定済みの候補を優先。温めで孵す場合は卵の種類から候補を選ぶ。
  function hatch(eggUid, warming = false) {
    const e = getEgg(eggUid); if (!e) return null;
    const item = WAKE_BY_ID[e.usedItem];
    // useWakeItem 時に確定した候補を最優先（クエスト帯と孵る子を一致させる）。
    // ただし、その子が既に仲間になっているなら引き直す。
    // この卵は重複対策（2026-09-08）より前に候補が決まっていた可能性があるため。
    // pendingId は孵化するまで画面に出ないので、引き直しても体験は変わらない。
    let id = (e.pendingId && OTOMON_BY_ID[e.pendingId]) ? e.pendingId : null;
    if (!id || (!e.nushiOf && (isOwned(id) || NUSHI_IDS().includes(id)))) {
      const warmingPool = warming && !e.pendingId ? warmingHatchPool(e) : [];
      const retry = pick(warmingPool.length ? warmingPool : candidatePoolIds(item));
      if (retry) id = retry;
    }

    const rec = otomonState.discovered[id] || makeRecord();  // 新規は統一スキーマで生成
    if (e.nushiOf && !rec.nushiOf) rec.nushiOf = e.nushiOf;
    rec.count = (rec.count || 0) + 1;                          // 入手回数+1（既存も新規も）
    otomonState.discovered[id] = rec;                         // 既存なら firstMetAt 等は保持
    if (!otomonState.active) otomonState.active = id;   // 最初の1体は自動でお供に
    saveOtomon();

    eggs = eggs.filter(x => x.uid !== eggUid); saveEggs();  // 卵を消費
    return OTOMON_BY_ID[id];
  }

  // 旧データの卵を起こす。進行中のクエストは日付をまたいでも残す。
  function sleepStaleEggs() {
    const sleeping = eggs.filter(e => e.sleeping === true);
    if (!sleeping.length) return;
    sleeping.forEach(e => { e.sleeping = false; });
    saveEggs();
  }

  // ═══ ⑦ 達成フック（※app.js への配線は P1 以降。中身だけ用意）═══
  //  「開始系・学習系」のクエストは、1セッション完了で達成扱い。
  //  「腕立て5回」など現実行動系は手動の達成ボタン（P1のUIで completeActiveQuest を呼ぶ）。
  //  kind は questPool の tag（着手/集中/ポモドーロ等）。机に向かって進むタイプは
  //  タイマー完了で自動達成、現実行動系（運動/交流/整理…）は手動の達成ボタン。
  //  旧 kind（study_5min 等）は移行中の hatchQuest 保険として残す。
  const SESSION_COMPLETE_KINDS = new Set([
    'start', 'focus', 'pomodoro',
    'study_5min', 'read_aloud', 'review', 'focus_5min', 'one_pomodoro', 'just_start',
  ]);
  function onTimerStart() {
    // P3: お供オトモンの応援トーストをここで出す予定。開始だけでは達成にしない。
    return null;
  }

  // ═══ なつき度（bond）システム ═══════════════════════════
  //  bond はクエスト達成では上げず、「一緒に過ごした実績」で上がる。
  //  起点は3つ：①お供中の学習セッション完了（STEP1・ここ）
  //            ②きずなのリボン使用（STEP2）③1日1回のふれあい（STEP3）
  //  ── なつき段階（bond → 段階）。UI表示や演出はこの表を正とする ──
  const BOND_TIERS = [
    { min:0,   name:'であったばかり', face:'🥚' },
    { min:10,  name:'きになる',       face:'👀' },
    { min:30,  name:'なかよし',       face:'🙂' },
    { min:60,  name:'しんらい',       face:'😊' },
    { min:100, name:'相棒',           face:'💛' },
  ];
  function bondTier(bond) {
    const b = Math.max(0, bond || 0);
    let t = BOND_TIERS[0];
    for (const x of BOND_TIERS) { if (b >= x.min) t = x; }
    const next = BOND_TIERS.find(x => x.min > b) || null;  // 次段階（MAXなら null）
    const level = BOND_TIERS.indexOf(t) + 1;               // 段階番号（1〜5）
    return { ...t, bond: b, next, level };
  }

  // ── bond加算の共通関数（蛇口）。所持している子だけ加算し 0 未満にしない ──
  //  opts.noSave: 呼び出し側でまとめて保存したい時に true。
  function addBond(id, amount, opts) {
    opts = opts || {};
    const rec = id && otomonState.discovered[id];
    if (!rec) return null;                       // 未所持なら何もしない（エラーにしない）
    const amt = Number(amount) || 0;
    const prevTier = bondTier(rec.bond);         // 加算前の段階
    rec.bond = Math.max(0, (rec.bond || 0) + amt);
    const afterTier = bondTier(rec.bond);        // 加算後の段階
    // 段階が上がった時だけ、最終到達段階の昇格を1回通知（複数段飛びも1回）
    if (amt > 0 && afterTier.min > prevTier.min) notifyBondUp(OTOMON_BY_ID[id], afterTier, prevTier);
    if (!opts.noSave) saveOtomon();
    return rec.bond;
  }

  // ── ①お供中の学習セッション完了 → bond ＆ totalMins ──
  //  25分以上=+3 / 未満=+2。セッション由来のbondは1日 +6 まで（グラインド防止）。
  //  totalMins は上限に関係なく毎回加算する。お供がいなければ安全に無処理。
  const SESSION_BOND_DAILY_CAP = 6;
  function grantSessionBond(mins) {
    const id = otomonState.active;
    const rec = id && otomonState.discovered[id];
    if (!rec) return null;                       // お供未設定 → 何もしない
    const m = Math.max(0, Number(mins) || 0);
    rec.totalMins = (rec.totalMins || 0) + m;    // 過ごした時間の実績（上限なし）

    const today = todayKey();
    let sb = otomonState.sessionBond;
    if (!sb || sb.date !== today) { sb = { date: today, amount: 0 }; otomonState.sessionBond = sb; }
    const want = (m >= 25) ? 3 : 2;              // 25分以上=+3 / 未満=+2
    const give = Math.min(want, Math.max(0, SESSION_BOND_DAILY_CAP - sb.amount));
    if (give > 0) { addBond(id, give, { noSave:true }); sb.amount += give; }
    saveOtomon();
    return { id, gained: give, totalMins: rec.totalMins, bond: rec.bond, dailyUsed: sb.amount };
  }

  // ── ②きずなのリボン使用 → お供オトモンへ bond +10 ──
  //  卵ではなくお供に使う。お供未設定なら消費せずメッセージ。所持0は呼び出し前(useWakeItem)で弾く。
  //  totalMins/metDays/lastSeen は触らない。1日上限なし（乱用防止はアイテム所持数に任せる）。
  const BOND_RIBBON_AMOUNT = 10;
  function applyBondRibbon(itemId) {
    const id = otomonState.active;
    const rec = id && otomonState.discovered[id];
    if (!rec) return { error: 'お供オトモンを選んでから使ってね' };   // 消費しない
    consumeWakeItem(itemId);                                        // 所持数 -1
    const bond = addBond(id, BOND_RIBBON_AMOUNT);                   // +10（保存も実施）
    return { bond, tier: bondTier(bond), gained: BOND_RIBBON_AMOUNT, otomon: OTOMON_BY_ID[id], usedItem: itemId };
  }

  // ── ③1日1回のふれあい → お供へ bond +1 ＆ metDays ＆ lastSeen ──
  //  対象は active。lastSeen===今日 なら加算せず already。お供なしは何もしない。
  //  totalMins は触らない（学習時間ではない）。
  function isTouchedToday() {
    const id = otomonState.active;
    const rec = id && otomonState.discovered[id];
    return !!(rec && rec.lastSeen === todayKey());
  }
  // 連続ふれあい日数 → bond付与量＆節目祝福（1-2:+1 / 3-6:+2 / 7:+3 / 8+:+2、7と30の倍数で祝福）
  function touchBonus(streak) {
    let amount;
    if (streak <= 2)      amount = 1;
    else if (streak <= 6) amount = 2;
    else if (streak === 7) amount = 3;
    else                  amount = 2;                         // 8日目以降・節目も +2
    const milestone = (streak === 7) || (streak >= 8 && streak % 30 === 0);
    return { amount, milestone };
  }
  function touchActiveOtomon() {
    const id = otomonState.active;
    const rec = id && otomonState.discovered[id];
    if (!rec) return { error: 'お供オトモンがいません' };     // 何もしない
    const today = todayKey();
    if (rec.lastSeen === today) {                             // 同日2回目 → streakもbondも増やさない
      return { alreadyToday: true, bond: rec.bond || 0, tier: bondTier(rec.bond),
               metDays: rec.metDays || 0, totalMins: rec.totalMins || 0, streak: rec.streak || 0 };
    }
    // 連続判定：lastSeen 更新“前”の値を昨日と比較（途切れは静かに 1 へ戻す・罰なし）
    const prev = rec.lastSeen;
    rec.streak = (prev && prev === yesterdayKey()) ? (rec.streak || 0) + 1 : 1;
    const bonus = touchBonus(rec.streak);
    addBond(id, bonus.amount, { noSave:true });               // 連続に応じた bond付与（昇格通知もここ）
    rec.metDays = (rec.metDays || 0) + 1;                     // 一緒に過ごした日数 +1
    rec.lastSeen = today;                                     // 最後に会った日 = 今日
    saveOtomon();
    if (bonus.milestone) notifyStreak(OTOMON_BY_ID[id], rec.streak);   // 節目祝福（UIで昇格優先制御）
    return { alreadyToday: false, touched: true, bond: rec.bond, tier: bondTier(rec.bond),
             metDays: rec.metDays, totalMins: rec.totalMins || 0,
             streak: rec.streak, gained: bonus.amount, milestone: bonus.milestone };
  }

  function onSessionComplete(mins) {
    grantSessionBond(mins);                      // ① bond ＆ totalMins（お供へ）
    const questResult = hatchQuest && !hatchQuest.done && SESSION_COMPLETE_KINDS.has(hatchQuest.kind)
      ? completeActiveQuest() : null;
    const starter = grantStarterEggIfNeeded();
    // はじまりの卵を初めて温めた焚き火も「はじめての焚き火」にする（召喚で先に渡した人もここで迎える）
    const warming = getWarmingEgg();
    const firstStarterWarm = warming && warming.eggId === 'starter_egg' && !warming.gauge && !warming.warmMins;
    lastWarm = warmEgg(mins);
    if (lastWarm && (starter || firstStarterWarm) && lastWarm.uid === (starter || warming).uid) lastWarm.starterJustGiven = true;
    return questResult;
  }

  // ═══ ⑥ 図鑑 / お供 ════════════════════════════════════
  function getDiscovered() {
    return Object.keys(otomonState.discovered).map(id => ({
      ...OTOMON_BY_ID[id], ...otomonState.discovered[id],
    }));
  }
  function getActiveOtomon() { return OTOMON_BY_ID[otomonState.active] || null; }
  function setActive(id) {
    if (otomonState.discovered[id]) { otomonState.active = id; saveOtomon(); return true; }
    return false;
  }
  function setNudge(on) { otomonState.nudgeOn = !!on; saveOtomon(); }

  // ※ 旧・装備ペット統合（STARTER_PET_IDS / discoverPet / migratePets）は
  //   pet6体をロスターから削除したため撤去。既存データは normalizeDiscovered v3 で除去する。
  const REMOVED_PET_IDS = ['pet_cat','pet_owl','pet_slime','pet_rabbit','pet_fox','pet_dragon'];

  // ── 新規 discovered レコードの「蛇口」（共通生成）─────────
  //  hatch / discoverPet / migratePets はすべてここを通して作る。
  //  normalizeDiscovered と同じ統一スキーマで生むので、二重に作用しない
  //  （normalize は firstMetAt!=null なら触らない＋schemaVersionで冪等）。
  //  extra で starter:true など個別属性を足せる。
  function makeRecord(extra) {
    return {
      firstMetAt: Date.now(),   // 出会った日
      lastSeen:   null,         // 最後に会った日
      totalMins:  0,            // その子と過ごした累計学習時間
      metDays:    0,            // 一緒に過ごした総日数
      bond:       0,            // なつき度
      count:      0,            // 入手回数（呼び出し側で +1 する）
      ...(extra || {}),
    };
  }

  // ── discovered スキーマ正規化（拡張の初手・非破壊）────────
  //  2系統（孵化:bornAt / ペット:discoveredAt）に分裂したレコードを
  //  firstMetAt に統一し、絆システム用の新フィールドを「足す・埋める」。
  //  既存値は尊重し、旧キー(bornAt/discoveredAt)は残置。
  //  schemaVersion で冪等化（2回目以降は即終了。将来 v2 も同じ仕組みで段階移行）。
  const OTOMON_SCHEMA_VERSION = 3;
  function normalizeDiscovered() {
    const ver = otomonState.schemaVersion || 0;
    if (ver >= OTOMON_SCHEMA_VERSION) return false;
    const disc = otomonState.discovered || {};

    // ── v1: レコード形の統一（firstMetAt ＋ 絆フィールドの補完）──
    if (ver < 1) {
      Object.keys(disc).forEach(id => {
        const r = disc[id] || {};
        if (r.firstMetAt == null) r.firstMetAt = r.bornAt || r.discoveredAt || Date.now();
        if (r.totalMins == null) r.totalMins = 0;     // 累計学習時間
        if (r.metDays   == null) r.metDays   = 0;     // 一緒に過ごした総日数
        if (r.bond      == null) r.bond      = 0;     // なつき度
        if (r.lastSeen  === undefined) r.lastSeen = null;  // 最後に会った日
        if (r.count     == null) r.count    = 1;      // 入手回数
        disc[id] = r;                                  // 旧キーは残置（非破壊）
      });
    }

    // ── v2: id リネーム hidamari_moko → hidamari_gorira（キー移動・非破壊）──
    if (ver < 2) {
      if (disc['hidamari_moko'] && !disc['hidamari_gorira']) {
        disc['hidamari_gorira'] = disc['hidamari_moko'];
        delete disc['hidamari_moko'];
      }
      if (otomonState.active === 'hidamari_moko') otomonState.active = 'hidamari_gorira';
    }

    // ── v3: 旧・装備ペット6体を discovered から除去。お供が該当なら切替 ──
    if (ver < 3) {
      REMOVED_PET_IDS.forEach(id => { if (disc[id]) delete disc[id]; });
      if (REMOVED_PET_IDS.includes(otomonState.active)) {
        // 他に所持オトモンがいればそれをお供に、いなければ空に
        const remaining = Object.keys(disc);
        otomonState.active = remaining.length ? remaining[0] : '';
      }
    }

    otomonState.discovered = disc;
    otomonState.schemaVersion = OTOMON_SCHEMA_VERSION;
    saveOtomon();   // version 込みで永続化＝次回は早期 return
    return true;
  }

  // デバッグ用：状態の確認・全消去
  function getState() {
    return { eggs: eggs.slice(), hatchQuest, otomon: JSON.parse(JSON.stringify(otomonState)) };
  }
  function _reset() {
    eggs = []; hatchQuest = null; otomonState = { ...DEFAULT_OTOMON, discovered: {} };
    wakeItems = { ...STARTER_WAKE };
    lastWarm = null;
    saveEggs(); saveHatchQuest(); saveOtomon(); saveWakeItems();
    return 'cleared';
  }

  // ── 公開API（app.js / UI から window.Otomon.* で使う）──
  window.Otomon = {
    // マスターデータ（読み取り用）
    ATTRIBUTES, HATCH_GOAL, OTOMON_MASTER, WAKE_ITEM_MASTER, EGG_MASTER,
    HABITATS, HABITAT_LABEL, HABITAT_EGGS,
    // ① 入手
    habitatForStage, maybeDropEgg, listEggs, getEgg, acceptedItems,
    grantNushiEgg, grantMissedNushiEggs, _candidatePoolIds: candidatePoolIds,
    // 集中時間で卵を温める
    WARM_MINS_PER_PIP, getWarmingEgg, setWarming, warmEgg, getLastWarm,
    pickShortcutItem, applyShortcut, hatchWarming, candidateEggs, grantStarterEggIfNeeded,
    getRecentLines, pushRecentLine, getHomeLineState, saveHomeLineState,
    // ②③ アイテム使用→クエスト
    useWakeItem, getActiveQuest,
    // 目覚めアイテムの在庫
    getWakeInventory, getWakeCount, grantWakeItem, maybeGrantWakeItem, grantRandomWakeItem,
    // 節目の特別報酬（特別卵むけ）
    claimMilestoneRewards,
    // ④⑤ 達成→ゲージ→誕生
    completeActiveQuest, hatch, sleepStaleEggs,
    // ⑦ フック（app.js から接続）
    onTimerStart, onSessionComplete,
    // ⑥ 図鑑・お供
    getDiscovered, getActiveOtomon, setActive, setNudge,
    // なつき度（bond）
    BOND_TIERS, addBond, bondTier, touchActiveOtomon, isTouchedToday,
    // UI層との連携（第2 IIFE が使う）
    setOnChange, setOnHatch, setOnBondUp, setOnStreak,
    // デバッグ
    getState, _reset,
  };

  // 起動時：旧データで眠っている卵を起こす
  try { sleepStaleEggs(); } catch (_) {}
  // 起動時：discovered スキーマを正規化（v1形統一→v2改称→v3ペット除去・1回だけ・冪等）
  try { normalizeDiscovered(); } catch (_) {}
})();


// ═══════════════════════════════════════════════════════
//  OTOMON SYSTEM — UI 層（P1: ホーム卵カード ＋ オトモン図鑑パネル）
//  データ層(window.Otomon)を使い、DOM を動的に組み立てる。
//  既存 index.html はほぼ無改変（このファイルが button/card/panel を注入）。
// ═══════════════════════════════════════════════════════
(function () {
  'use strict';
  const O = window.Otomon;
  if (!O || typeof document === 'undefined' || !document.body) return;

  const RARITY_COLOR = { N:'#9aa3b2', R:'#5ec8e0', SR:'#b18cff', SSR:'#f4a261', UR:'#ff6b9d' };

  // ── スタイル注入（既存テーマ変数 --cyan/--gold/--glass 等を流用）──
  function injectStyle() {
    if (document.getElementById('otomon-style')) return;
    const el = document.createElement('style');
    el.id = 'otomon-style';
    el.textContent = `
      #otomon-overlay { position:fixed; inset:0; z-index:94; background:rgba(0,0,0,.82);
        backdrop-filter:blur(12px); display:flex; align-items:center; justify-content:center;
        opacity:0; pointer-events:none; transition:opacity .3s; }
      #otomon-overlay.open { opacity:1; pointer-events:auto; }
      #otomon-panel { width:min(460px, calc(100vw - 20px)); background:#0e0e1c;
        border:1px solid rgba(6,182,212,.22); border-radius:24px; max-height:92vh;
        overflow:hidden; display:flex; flex-direction:column; box-shadow:0 24px 80px rgba(0,0,0,.9); }
      .otomon-panel-header { padding:16px 22px 14px; flex-shrink:0;
        border-bottom:1px solid rgba(255,255,255,.06); display:flex; align-items:center; justify-content:space-between; }
      .otomon-panel-title { font-weight:800; font-size:1.05rem; color:var(--text); }
      .otomon-close { background:none; border:none; color:var(--text-dim); font-size:1.2rem; cursor:pointer; line-height:1; }
      .otomon-close:hover { color:var(--text); }
      .otomon-panel-body { padding:14px 18px 20px; overflow-y:auto; }
      .otomon-section-title { font-size:.82rem; color:var(--text-dim); font-weight:700; margin:6px 2px 10px; letter-spacing:.03em; }
      .otomon-egg-row { display:flex; align-items:center; gap:10px; padding:10px 12px; margin-bottom:8px;
        background:var(--glass); border:1px solid var(--glass-border); border-radius:14px; }
      .otomon-egg-emoji { font-size:1.6rem; flex-shrink:0; }
      .otomon-egg-info { flex:1; min-width:0; }
      .otomon-egg-name { font-size:.92rem; color:var(--text); font-weight:700; }
      .otomon-egg-sub { font-size:.74rem; color:var(--text-dim); margin-top:2px; }
      .otomon-gauge { height:7px; background:rgba(255,255,255,.08); border-radius:5px; overflow:hidden; margin-top:6px; }
      .otomon-gauge-fill { height:100%; background:linear-gradient(90deg,var(--cyan),var(--gold)); border-radius:5px; transition:width .3s; }
      .otomon-empty { color:var(--text-dim); font-size:.84rem; text-align:center; padding:16px 8px; line-height:1.6; }
      /* ── お供詳細カード（bond表示・ふれあう）── */
      .otomon-buddy { display:flex; gap:14px; align-items:center; background:var(--glass); border:1px solid var(--glass-border);
        border-radius:16px; padding:14px; margin-bottom:6px; }
      .otomon-buddy.empty { justify-content:center; color:var(--text-dim); font-size:.86rem; text-align:center; line-height:1.6; }
      .otomon-buddy-face { flex:0 0 auto; width:72px; height:72px; display:flex; align-items:center; justify-content:center;
        background:rgba(255,255,255,.05); border-radius:14px; font-size:2.4rem; }
      .otomon-buddy-face .otomon-face-img { width:64px; height:64px; }
      .otomon-buddy-info { flex:1 1 auto; min-width:0; }
      .otomon-buddy-name { font-size:1rem; font-weight:800; color:var(--text); }
      .otomon-buddy-tier { font-size:.86rem; font-weight:700; color:var(--gold); margin-top:1px; }
      .otomon-buddy-bondval { font-size:.72rem; color:var(--text-dim); margin-top:4px; }
      .otomon-buddy-meta { font-size:.72rem; color:var(--text-dim); margin-top:6px; line-height:1.5; }
      .otomon-touch-btn { margin-top:9px; padding:8px 18px; border:none; border-radius:12px; cursor:pointer;
        background:rgba(244,162,97,.18); color:var(--gold); font-weight:800; font-size:.86rem; }
      .otomon-touch-btn:hover { background:rgba(244,162,97,.30); }
      .otomon-touch-done { margin-top:9px; font-size:.8rem; color:var(--cyan); font-weight:700; }
      /* ── ホームのお供カード（#otomon-buddy-card）── */
      #otomon-buddy-card .ohb-row { display:flex; gap:12px; align-items:center; }
      #otomon-buddy-card .ohb-face { width:60px; height:60px; font-size:2rem; flex:0 0 auto; }
      #otomon-buddy-card .ohb-face .otomon-face-img { width:52px; height:52px; }
      #otomon-buddy-card .ohb-line { font-size:.82rem; color:var(--text-dim); margin:4px 0 2px; line-height:1.4; }
      .otomon-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(84px,1fr)); gap:10px; }
      .otomon-cell { background:var(--glass); border:1px solid var(--glass-border); border-radius:14px; padding:10px 6px; text-align:center; cursor:pointer; }
      .otomon-cell.locked { opacity:.5; }
      .otomon-cell-emoji { font-size:1.7rem; line-height:1.2; }
      .otomon-face-img { width:46px; height:46px; object-fit:contain; display:inline-block; vertical-align:middle; }
      .otomon-cell.locked .otomon-cell-emoji { filter:grayscale(1) brightness(.55); }
      .otomon-cell-name { font-size:.72rem; color:var(--text); margin-top:4px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .otomon-cell-rarity { font-size:.64rem; font-weight:800; margin-top:2px; }
      .otomon-cell.owned { transition:border-color .15s; }
      .otomon-cell.locked:active { opacity:.7; }
      .otomon-cell.owned:hover { border-color:var(--cyan); }
      .otomon-cell.is-active { position:relative; border-color:var(--gold); box-shadow:0 0 0 1px var(--gold), 0 0 16px rgba(244,162,97,.25); }
      .otomon-cell-badge { position:absolute; top:-7px; right:-6px; background:var(--gold); color:#0a0a0f; font-size:.58rem; font-weight:800; padding:1px 7px; border-radius:8px; }
      .oc-warming-egg { display:flex; align-items:center; gap:10px; }
      .oc-egg-art { width:64px; height:64px; flex:none; object-fit:contain;
        filter:var(--campfire-egg-tint, hue-rotate(0deg)); }
      #otomon-egg-card .oc-open-btn { margin-top:10px; }
      #otomon-egg-card .oc-open-btn { display:inline-block; padding:8px 16px; border-radius:12px;
        border:1px solid rgba(6,182,212,.4); background:rgba(6,182,212,.1); color:var(--text);
        font-size:.86rem; font-weight:700; cursor:pointer; }
      #otomon-egg-card .oc-open-btn:hover { background:rgba(6,182,212,.2); }
      /* クエストカード・卵の操作 */
      #otomon-quest-card .oq-text { font-size:1rem; color:var(--text); font-weight:700; margin:2px 0 4px; line-height:1.45; }
      #otomon-quest-card .oc-open-btn { display:inline-block; padding:9px 18px; border-radius:12px;
        border:1px solid rgba(244,162,97,.5); background:rgba(244,162,97,.14); color:var(--text);
        font-size:.9rem; font-weight:800; cursor:pointer; }
      #otomon-quest-card .oc-open-btn:hover { background:rgba(244,162,97,.26); }
      .otomon-warm-btn { margin-top:7px; padding:6px 12px; border-radius:10px; border:1px solid rgba(6,182,212,.4);
        background:rgba(6,182,212,.1); color:var(--text); font-size:.78rem; font-weight:700; cursor:pointer; }
      .otomon-warm-btn:hover { background:rgba(6,182,212,.22); }
      .otomon-egg-tag { display:inline-block; margin-top:7px; font-size:.74rem; font-weight:700; color:var(--gold); }
      .otomon-back { background:none; border:none; color:var(--cyan); font-size:.84rem; font-weight:700; cursor:pointer; padding:2px 0; }
      /* ── オトモン詳細ビュー（図鑑のセルをタップして開く）── */
      .od-head { text-align:center; margin:12px 0 14px; }
      .od-face { width:132px; height:132px; margin:0 auto 9px; display:flex; align-items:center; justify-content:center;
        background:rgba(255,255,255,.05); border-radius:20px; font-size:4rem; }
      .od-face .otomon-face-img { width:116px; height:116px; }
      .od-name { font-size:1.16rem; font-weight:900; color:var(--text); }
      .od-tags { font-size:.78rem; color:var(--text-dim); font-weight:700; margin-top:4px; }
      .od-sep { opacity:.55; margin:0 5px; }
      .od-block { background:var(--glass); border:1px solid var(--glass-border); border-radius:14px;
        padding:12px 14px; margin-bottom:10px; }
      .od-tier { font-size:.9rem; font-weight:800; color:var(--gold); }
      .od-bondval { font-size:.72rem; color:var(--text-dim); margin-top:5px; }
      .od-flavor { font-size:.86rem; color:var(--text); line-height:1.6; }
      .od-desc { font-size:.8rem; color:var(--text-dim); line-height:1.65; margin-top:8px; }
      .od-row { display:flex; justify-content:space-between; align-items:baseline; gap:10px;
        font-size:.8rem; color:var(--text-dim); padding:6px 0; border-bottom:1px solid rgba(255,255,255,.05); }
      .od-row:last-child { border-bottom:none; }
      .od-row b { color:var(--text); font-weight:700; white-space:nowrap; }
      .od-lines { list-style:none; margin:0; padding:0; }
      .od-line { font-size:.82rem; line-height:1.55; padding:8px 0; border-bottom:1px solid rgba(255,255,255,.05); }
      .od-line:last-child { border-bottom:none; }
      .od-line.got { color:var(--text); }
      .od-line.yet { color:var(--text-dim); opacity:.7; }
      .od-set-btn { display:block; width:100%; margin:2px 0 4px; padding:13px; border:none; border-radius:14px;
        cursor:pointer; background:rgba(244,162,97,.18); color:var(--gold); font-weight:800; font-size:.95rem; }
      .od-set-btn:hover { background:rgba(244,162,97,.3); }
      .od-active-tag { text-align:center; font-size:.88rem; font-weight:800; color:var(--cyan); padding:10px 12px 6px; }
      .od-touch-btn { display:block; width:100%; margin:2px 0 4px; padding:13px; border:none; border-radius:14px;
        cursor:pointer; background:rgba(244,162,97,.18); color:var(--gold); font-weight:800; font-size:.95rem; }
      .od-touch-btn:hover { background:rgba(244,162,97,.3); }
      .od-touch-done { text-align:center; font-size:.84rem; font-weight:700; color:var(--cyan); padding:6px 12px 12px; }
      #otomon-birth-overlay { position:fixed; inset:0; z-index:96; background:rgba(0,0,0,.86);
        backdrop-filter:blur(14px); display:flex; align-items:center; justify-content:center;
        opacity:0; pointer-events:none; transition:opacity .3s; }
      #otomon-birth-overlay.open { opacity:1; pointer-events:auto; }
      #otomon-birth-panel { width:min(380px, calc(100vw - 40px)); text-align:center; padding:30px 26px 26px;
        background:radial-gradient(circle at 50% 30%, #15213a, #0e0e1c); border:1px solid rgba(244,162,97,.35);
        border-radius:26px; box-shadow:0 24px 80px rgba(0,0,0,.9), 0 0 60px rgba(244,162,97,.12); }
      .ob-spark { font-size:1.4rem; }
      .ob-egg { color:var(--text-dim); font-size:.84rem; margin-top:4px; }
      .ob-emoji { font-size:4.6rem; line-height:1.1; margin:8px 0 6px; animation:ob-pop .6s ease; }
      @keyframes ob-pop { 0%{transform:scale(.2);opacity:0;} 60%{transform:scale(1.18);} 100%{transform:scale(1);opacity:1;} }
      .ob-born { font-size:1.15rem; font-weight:900; color:var(--text); }
      .ob-born span { color:var(--gold); }
      .ob-flavor { color:var(--text-dim); font-size:.86rem; margin-top:8px; line-height:1.5; }
      .ob-role { color:var(--cyan); font-size:.78rem; margin-top:6px; font-weight:700; }
      .ob-actions { display:flex; gap:10px; justify-content:center; margin-top:18px; }

      .od-memories { margin:18px 0; display:grid; gap:8px; }
      .od-memory,.od-memory-locked { margin:0; border:1px solid #435066; border-radius:12px; background:#171e31; color:#eaeafa; }
      .od-memory summary,.od-memory-locked { padding:12px; }
      .od-memory summary { cursor:pointer; color:#f0d39d; }
      .od-memory img { width:min(100%, 300px); height:auto; display:block; margin:auto; border-radius:10px; }
      .od-memory:not([open]) img { display:none; }
      .od-memory p { padding:12px; margin:0; line-height:1.7; }
      #otomon-bondup-panel.obu-has-memory { max-height:calc(100dvh - 24px); overflow:auto; padding:16px; }
      .obu-has-memory .obu-face,.obu-has-memory .obu-spark { display:none; }
      .obu-has-memory .obu-step { margin:4px 0; }
      .obu-has-memory .obu-line { margin:8px 0 0; padding:7px; }
      .obu-memory { margin:10px 0; }
      .obu-memory[hidden], .obu-dex[hidden] { display:none; }
      .obu-memory img { display:block; width:auto; max-width:100%; height:min(34dvh, 290px); object-fit:contain; border-radius:12px; margin:auto; }
      .obu-memory figcaption { margin-top:8px; line-height:1.55; color:var(--text); }
      .obu-memory figcaption p { margin:4px 0 0; font-size:.84rem; }
      .obu-dex { margin-right:4px; min-height:44px; }
      .obu-partners .obu-title { color:#ffdf91; text-shadow:0 0 12px #e9ad735a; }
      @media (prefers-reduced-motion:no-preference) {
        .obu-memory img.obu-reveal { animation:obu-memory-reveal .78s ease-out both; }
        .obu-partners .obu-memory img.obu-reveal { animation-duration:1.1s; box-shadow:0 0 28px #f3bb6268; }
        @keyframes obu-memory-reveal {
          from { clip-path:inset(0 0 100% 0); filter:brightness(1.9); }
          to { clip-path:inset(0); filter:brightness(1); }
        }
      }
      @media (prefers-reduced-motion:reduce) {
        #otomon-bondup-overlay,#otomon-bondup-panel { transition:none; animation:none; }
        .obu-face,.obu-spark { animation:none; }
      }
      /* ── bond昇格モーダル演出 ── */
      #otomon-bondup-overlay { position:fixed; inset:0; z-index:97; background:rgba(0,0,0,.72);
        backdrop-filter:blur(10px); display:flex; align-items:center; justify-content:center;
        opacity:0; visibility:hidden; pointer-events:none; transition:opacity .3s; }
      #otomon-bondup-overlay.open { opacity:1; visibility:visible; pointer-events:auto; }
      #otomon-bondup-panel { position:relative; width:min(360px, calc(100vw - 40px)); text-align:center; padding:26px 24px 22px;
        background:radial-gradient(circle at 50% 25%, #1a2340, #0e0e1c); border:1px solid rgba(244,162,97,.4);
        border-radius:24px; box-shadow:0 24px 80px rgba(0,0,0,.9), 0 0 60px rgba(244,162,97,.16);
        animation:obu-pop .5s cubic-bezier(.2,1.3,.5,1); overflow:hidden; }
      @keyframes obu-pop { 0%{transform:scale(.7);opacity:0;} 100%{transform:scale(1);opacity:1;} }
      .obu-title { font-size:1.18rem; font-weight:900; color:var(--gold); letter-spacing:.03em; }
      .obu-face { font-size:4.4rem; line-height:1.1; margin:10px 0 4px; animation:obu-bounce 1.1s ease-in-out infinite; }
      .obu-face .otomon-face-img { width:104px; height:104px; object-fit:contain; }
      @keyframes obu-bounce { 0%,100%{transform:translateY(0);} 50%{transform:translateY(-9px);} }
      .obu-name { font-size:.92rem; font-weight:800; color:var(--text); }
      .obu-step { font-size:1.05rem; font-weight:900; color:var(--text); margin:12px 0 2px; }
      .obu-step .obu-old { color:var(--text-dim); }
      .obu-step .obu-arrow { color:var(--gold); margin:0 8px; }
      .obu-step .obu-new { color:var(--gold); }
      .obu-tiername { font-size:.82rem; color:var(--cyan); font-weight:700; }
      .obu-line { font-size:.9rem; color:var(--text); margin:14px 6px 4px; line-height:1.55;
        background:rgba(255,255,255,.05); border-radius:12px; padding:11px 12px; }
      .obu-guide { font-size:.76rem; color:var(--text-dim); margin-top:10px; }
      .obu-close { margin-top:16px; padding:9px 22px; border:none; border-radius:12px; cursor:pointer;
        background:rgba(244,162,97,.2); color:var(--gold); font-weight:800; font-size:.9rem; }
      .obu-close:hover { background:rgba(244,162,97,.32); }
      .obu-spark { position:absolute; font-size:1rem; pointer-events:none; opacity:0; animation:obu-spark 1.4s ease-out infinite; }
      @keyframes obu-spark { 0%{opacity:0;transform:scale(.4) translateY(0);} 30%{opacity:1;} 100%{opacity:0;transform:scale(1.1) translateY(-22px);} }
      /* お供オトモンのナッジ（応援トースト） */
      /* お供の声。⚠️ 画面下ではなくヘッダー直下に出す。
         下端だと見落とされるうえ、以前は画面からはみ出していた。
         縦位置はCSSで固定せず、出す瞬間に _nudgeTop() で実測して style.top に入れる
         （ヘッダーの高さは端末で変わる。core.js の topBelowHeader と同じ考え方）。 */
      #otomon-nudge { position:fixed; left:50%; top:14px; transform:translate(-50%, -12px) scale(.94);
        width:min(420px, calc(100vw - 32px)); display:flex; align-items:center; gap:13px;
        padding:12px 16px; border-radius:18px;
        background:linear-gradient(135deg,#141a2e,#11131f); border:1px solid rgba(6,182,212,.4);
        box-shadow:0 16px 48px rgba(0,0,0,.7), 0 0 28px rgba(6,182,212,.14);
        z-index:90; opacity:0; pointer-events:none; cursor:pointer;
        transition:opacity .4s, transform .4s cubic-bezier(.2,1.2,.4,1), top .3s; }
      #otomon-nudge.show { opacity:1; transform:translate(-50%, 0) scale(1); pointer-events:auto; }
      /* その子の「絵」を出す枠。絵が無い子は絵文字に落ちる（otomonFace の仕様） */
      #otomon-nudge .ong-emoji { flex:0 0 auto; width:62px; height:62px; font-size:2.1rem;
        display:flex; align-items:center; justify-content:center;
        background:rgba(255,255,255,.05); border-radius:14px; }
      #otomon-nudge .ong-emoji .otomon-face-img { width:56px; height:56px; }
      #otomon-nudge .ong-body { min-width:0; overflow-wrap:anywhere; }
      #otomon-nudge .ong-text { font-size:.9rem; color:var(--text); line-height:1.5; }
      #otomon-nudge .ong-action { display:block; max-width:100%; margin-top:8px; padding:6px 10px;
        border:1px solid rgba(6,182,212,.65); border-radius:10px; background:#173341;
        color:var(--text); font:inherit; font-size:.85rem; cursor:pointer; }
      #otomon-nudge:not(.show) .ong-action { visibility:hidden; }
      @media (prefers-reduced-motion: reduce) {
        #otomon-nudge { transition:opacity .2s; transform:translate(-50%, 0) scale(1); }
      }
    `;
    document.head.appendChild(el);
  }

  // ── ヘッダーに「オトモン図鑑」ボタンを追加 ──
  function injectButton() {
    if (document.getElementById('otomon-btn')) return;
    const right = document.querySelector('.header-right');
    if (!right) return;
    const btn = document.createElement('button');
    btn.className = 'icon-btn';
    btn.id = 'otomon-btn';
    btn.title = 'オトモン図鑑';
    btn.setAttribute('aria-label', 'オトモン図鑑');
    btn.innerHTML = '<span class="icon-btn-emoji">🥚</span><span class="icon-btn-label">オトモン</span>';
    btn.addEventListener('click', openPanel);
    const settings = document.getElementById('settings-btn');
    if (settings) right.insertBefore(btn, settings); else right.appendChild(btn);
  }

  // ── ホームに「卵カード」を追加（既存 .glass カードに合わせる）──
  function injectHomeCard() {
    if (document.getElementById('otomon-egg-card')) return;
    const card = document.createElement('div');
    card.className = 'glass';
    // 「きょう」層の常設枠へ注入する（どのタブでも見える設計）
    card.id = 'otomon-egg-card';
    card.style.display = 'none';
    card.innerHTML = '<div class="quest-header">🥚 オトモンの卵</div><div id="otomon-egg-card-body"></div>';
    const holder = document.getElementById('layer-today-always');
    const anchor = document.getElementById('daily-quest-card');
    if (holder) holder.prepend(card);
    else if (anchor) anchor.insertAdjacentElement('afterend', card);
    else (document.querySelector('main') || document.body).appendChild(card);
  }

  // ── 図鑑パネルを追加（既存 .gq-panel / overlay 方式に合わせる）──
  function injectPanel() {
    if (document.getElementById('otomon-overlay')) return;
    const ov = document.createElement('div');
    ov.id = 'otomon-overlay';
    ov.innerHTML =
      '<div id="otomon-panel" class="gq-panel">' +
        '<div class="otomon-panel-header">' +
          '<span class="otomon-panel-title">🥚 オトモン図鑑</span>' +
          '<button class="otomon-close" id="otomon-close-btn" title="閉じる">✕</button>' +
        '</div>' +
        '<div class="otomon-panel-body" id="otomon-panel-body"></div>' +
      '</div>';
    document.body.appendChild(ov);
    document.getElementById('otomon-close-btn').addEventListener('click', closePanel);
    ov.addEventListener('click', e => { if (e.target === ov) closePanel(); });
  }

  function injectAll() { injectStyle(); injectButton(); injectHomeCard(); injectQuestCard(); injectBuddyCard(); injectPanel(); injectBirth(); injectBondUp(); injectNudge(); }

  // 卵の進みは「分」で数える（目盛りの途中の分も消さずに見せる）。焚き火の「あと◯分」と単位をそろえる
  function eggWarmMinutes(egg) {
    const def = O.EGG_MASTER.find(x => x.id === egg.eggId);
    const pipMins = def?.pipMins ?? O.WARM_MINS_PER_PIP;
    const total = (egg.goal || 0) * pipMins;
    const done = Math.floor(Math.min(total, (egg.gauge || 0) * pipMins + (egg.warmMins || 0)));
    return { done, total };
  }

  function warmingProgressHtml(egg) {
    const { done, total } = eggWarmMinutes(egg);
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
    return '<div class="otomon-egg-sub"><span class="otomon-egg-tag">🔥 温め中</span> ・ ' +
      done + ' / ' + total + '分</div>' +
      '<div class="otomon-gauge"><div class="otomon-gauge-fill" style="width:' + pct + '%"></div></div>';
  }

  // 焚き火の renderCampfireEggArt と同じ画像・色。専用画像は砂漠の卵のみ。
  const EGG_HABITAT_HUE = { forest: 65, cave: 245, snow: 185, desert: 305, ruins: 25, shore: 155, shrine: 220 };

  function renderHomeEggCard() {
    const body = document.getElementById('otomon-egg-card-body');
    if (!body) return;

    const egg = O.getWarmingEgg();
    const hasEggs = O.listEggs().length > 0;
    if (egg) {
      const def = O.EGG_MASTER.find(x => x.id === egg.eggId);
      const pipMins = def?.pipMins ?? O.WARM_MINS_PER_PIP;
      const minutesLeft = Math.ceil((egg.goal - egg.gauge) * pipMins - (egg.warmMins || 0));
      const timeText = minutesLeft > 0 ? 'あと' + minutesLeft + '分で生まれる' : '次の集中で生まれる';
      const tint = egg.eggId === 'sand_egg' ? '' : ' campfire-egg-tinted';
      const hue = EGG_HABITAT_HUE[def?.habitat] ?? 110;
      body.innerHTML =
        '<div class="oc-warming-egg">' +
          '<img class="oc-egg-art' + tint + '" src="assets/eggs/sand_egg.webp" alt="" style="--campfire-egg-hue:' + hue + 'deg">' +
          '<div class="otomon-egg-info">' +
            '<div class="otomon-egg-name">' + (def?.name || '卵') + '</div>' +
            warmingProgressHtml(egg) +
            '<div class="otomon-egg-sub">' + timeText + '</div>' +
          '</div>' +
        '</div>';
    } else {
      // まだ1体も出会っていない人は、最初の集中で「はじまりの卵」を預かる（すごろくはまだ開いていない）
      const firstEggComing = !hasEggs && !O.getDiscovered().length;
      body.innerHTML = '<div class="otomon-egg-sub">' +
        (hasEggs ? '次の焚き火で卵を温めよう。'
          : firstEggComing ? '最初の集中を終えると、卵をひとつ預かれるよ。'
          : 'すごろくで新しい卵を見つけよう。') + '</div>';
    }
    if (hasEggs) {
      body.insertAdjacentHTML('beforeend', '<button class="oc-open-btn" id="oc-open-btn">📔 オトモン図鑑をひらく</button>');
      body.querySelector('#oc-open-btn').addEventListener('click', openPanel);
    }
    document.getElementById('otomon-egg-card').style.display = '';
  }

  // ── オトモンの顔：画像があれば <img>、無ければ emoji（提案A）──
  //  size: 'small'(64) | 'medium'(256) | 'large'(1024)。img失敗時はemojiへ自動退避。
  function otomonFace(o, size) {
    if (!o) return '<span>❓</span>';
    const src = o.image && (o.image[size] || o.image.medium || o.image.small || o.image.large);
    if (src) {
      const emo = (o.emoji || '✨').replace(/"/g, '&quot;');
      return '<img src="' + src + '" alt="' + (o.name || '') + '" class="otomon-face-img" ' +
             'onerror="this.outerHTML=\'<span>' + emo + '</span>\'">';
    }
    return '<span>' + (o.emoji || '✨') + '</span>';
  }

  // ── 描画：図鑑パネル（一覧 ／ 詳細）──
  let _detailId = null;   // 詳細ビューで開いているオトモンid（null＝一覧）
  // ── お供詳細カード（bond段階・ゲージ・実績・ふれあう）──
  function buddyCardHtml() {
    const o = O.getActiveOtomon();
    if (!o) {
      return O.getDiscovered().length
        ? '<div class="otomon-buddy empty">お供オトモンがいません。<br>図鑑からタップしてお供に選んでね。</div>'
        : '<div class="otomon-buddy empty">まだお供はいないよ。<br>卵が生まれたら、ここでお供に選べるよ。</div>';
    }
    const rec  = O.getDiscovered().find(x => x.id === o.id) || {};
    const bond = rec.bond || 0;
    const t    = O.bondTier(bond);
    let pct, bondLabel;
    if (t.next) { pct = Math.round(((bond - t.min) / (t.next.min - t.min)) * 100); bondLabel = 'bond ' + bond + ' / ' + t.next.min; }
    else        { pct = 100; bondLabel = 'bond ' + bond + '（MAX）'; }
    const met  = rec.metDays  || 0;
    const mins = rec.totalMins || 0;
    const action = O.isTouchedToday()
      ? '<div class="otomon-touch-done">🤝 今日はふれあい済み</div>'
      : '<button class="otomon-touch-btn" id="otomon-touch-btn">🤝 ふれあう</button>';
    return '<div class="otomon-buddy">' +
        '<div class="otomon-buddy-face">' + otomonFace(o, 'medium') + '</div>' +
        '<div class="otomon-buddy-info">' +
          '<div class="otomon-buddy-name">' + o.name + '</div>' +
          '<div class="otomon-buddy-tier">' + t.face + ' ' + t.name + '</div>' +
          '<div class="otomon-gauge"><div class="otomon-gauge-fill" style="width:' + pct + '%"></div></div>' +
          '<div class="otomon-buddy-bondval">' + bondLabel + '</div>' +
          '<div class="otomon-buddy-meta">一緒に過ごした日数：' + met + '日　／　一緒に学習した時間：' + mins + '分</div>' +
          streakBadge(rec) +
          action +
        '</div>' +
      '</div>';
  }

  function renderPanel() {
    const body = document.getElementById('otomon-panel-body');
    if (!body) return;
    if (_detailId)   return renderDetailView(body, _detailId);

    const eggs = O.listEggs();
    const warmingUid = O.getWarmingEgg()?.uid;
    const discovered = {};
    O.getDiscovered().forEach(o => { discovered[o.id] = o; });

    let eggsHtml;
    if (!eggs.length) {
      eggsHtml = Object.keys(discovered).length
        ? '<div class="otomon-empty">まだ卵がありません。<br>すごろくの旅先（イベントマス）で見つかります。</div>'
        : '<div class="otomon-empty">まだ卵がありません。<br>最初の集中を終えると、はじまりの卵を預かれるよ。</div>';
    } else {
      eggsHtml = eggs.map(e => {
        const def = O.EGG_MASTER.find(x => x.id === e.eggId) || { name:'卵', emoji:'🥚' };
        const progressOrButton = e.uid === warmingUid
          ? warmingProgressHtml(e)
          : '<button class="otomon-warm-btn" data-egg="' + e.uid + '">この卵を温める</button>';
        return '<div class="otomon-egg-row">' +
            '<span class="otomon-egg-emoji">' + def.emoji + '</span>' +
            '<div class="otomon-egg-info">' +
              '<div class="otomon-egg-name">' + def.name + '</div>' +
              progressOrButton +
            '</div>' +
          '</div>';
      }).join('');
    }

    const all = O.OTOMON_MASTER;
    const got = Object.keys(discovered).length;
    const activeId = (O.getActiveOtomon() || {}).id;
    const grid = all.map(o => {
      const owned = !!discovered[o.id];
      const col = RARITY_COLOR[o.rarity] || 'var(--text-dim)';
      const isOtomo = owned && o.id === activeId;
      return '<div class="otomon-cell ' + (owned ? 'owned' : 'locked') + (isOtomo ? ' is-active' : '') + '"' +
            (owned ? ' data-otomon="' + o.id + '"' : '') + '>' +
          (isOtomo ? '<div class="otomon-cell-badge">お供</div>' : '') +
          '<div class="otomon-cell-emoji">' + (owned ? otomonFace(o, 'small') : '❓') + '</div>' +
          '<div class="otomon-cell-name">' + (owned ? o.name : '？？？') + '</div>' +
          '<div class="otomon-cell-rarity" style="color:' + (owned ? col : 'var(--text-dim)') + '">' + o.rarity + '</div>' +
        '</div>';
    }).join('');

    const zukanHint = got > 0 ? ' <span style="color:var(--text-dim);font-weight:400;">（タップでくわしく見られる）</span>' : '';
    body.innerHTML =
      buddyCardHtml() +
      (eggs.length ? '<div class="otomon-egg-sub">選んだ卵は、集中した時間で温まるよ。</div>' : '') +
      '<div class="otomon-section-title">🥚 手持ちの卵（' + eggs.length + '）</div>' + eggsHtml +
      '<div class="otomon-section-title" style="margin-top:18px;">📔 オトモン図鑑（' + got + ' / ' + all.length + '）' + zukanHint + '</div>' +
      '<div class="otomon-grid">' + grid + '</div>';

    body.querySelectorAll('.otomon-warm-btn').forEach(b =>
      b.addEventListener('click', () => {
        if (O.setWarming(b.dataset.egg)) renderPanel(); // ホームは保存時に refreshHome で更新。
      }));
    body.querySelectorAll('.otomon-cell[data-otomon]').forEach(c =>
      c.addEventListener('click', () => { _detailId = c.dataset.otomon; renderPanel(); }));
    // 未発見セルは「押しても沈黙」だと壊れて見えるので、必ず反応を返す（名前は伏せる）
    body.querySelectorAll('.otomon-cell.locked').forEach(c =>
      c.addEventListener('click', () => showNudge('❓', 'まだ会っていないオトモンだよ。卵を孵すと図鑑に加わるよ。')));
    const touchBtn = document.getElementById('otomon-touch-btn');
    if (touchBtn) touchBtn.addEventListener('click', () => { O.touchActiveOtomon(); renderPanel(); });
  }

  // ── 描画：オトモン詳細ビュー（図鑑のセルをタップ → その子のページ）──
  //  未発見の子はここへ来ない（呼び出し側で弾く＝ネタバレ防止）。
  //  100体のうち説明文・役割を持たない子が多いので、無い項目は行ごと出さない。
  function fmtMetDate(ms) {
    if (!ms) return null;
    const d = new Date(ms);
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  }

  const BOND_MEMORIES = {
    "1": {"10": ["分かれ道の灯り", "草原の分かれ道で、灯りを下げたまま待っていた。道を教えるより、きみがどちらを見ているのか知りたかったらしい。"], "30": ["二人で持つ風", "橋の風で灯籠が揺れた。とっさに両手で支えたあと、きみが風上に立つと、今度は自分からそちらへ寄った。"], "60": ["火を細くする夜", "石門の下で初めて灯りを弱めた。見える先が短くなっても、きみの隣なら、夜のまま話せることがあった。"], "100": ["ここから先は朝", "頂にはもう朝日が差していた。灯籠を下ろして消す前に、二人が通ってきた道を、きみと同じ高さから眺めた。"]},
    "2": {"10": ["ひとりぶんの日なた", "丸太の上を小さなほうきで掃いて、隣をぽんと叩いた。森で一番暖かい席なのに、自分はいつも端に座る。"], "30": ["雨の日の二杯", "大きな根の下で、小さな木の杯を差し出した。自分のぶんを膝に挟んだまま、きみが最初の一口を飲むまでじっと湯気を見ていた。"], "60": ["お昼寝の番", "誰かが隣にいると眠れなかった子が、きょうは首巻きを枕に寝てしまった。空いた席の前には、きみのぶんの湯気がまだ立っている。"], "100": ["日なたがふたつ", "丸太に敷いた座布団はふたつ。片方だけすっかり色あせている。どちらに座るか聞くまでもなく、もうずいぶん長く隣にいる。"]},
    "3": {"10": ["最初のコツン", "鉛筆がノートの端を叩くと、からだの中に小さな輪が広がった。ページが開く音より、その前の「コツン」が好きらしい。"], "30": ["こっそり三拍子", "難しい言葉に詰まって机を三度叩いた日。夜になっても、ノートのそばで、まじめな顔で三つの輪をつくる練習をしていた。"], "60": ["音のない日にも", "今日はノートを開かなかった。雨音を聞きながら、閉じた本にぴたりと寄り添う。小さな輪がひとつだけ、呼吸に合わせるように揺れた。"], "100": ["ふたりの合図", "月明かりの机に着くと、鉛筆に手が届くより早く、からだの中に光の輪がふたつ。いつの間にか、始める合図をくれるのはこの子の方になった。"]},
    "4": {"10": ["朝露のおすそわけ", "ページを開く前に、机の隅へ朝露をひと粒。眠そうなきみが今日は来ないかもしれないと、じつは少し心配していた。"], "30": ["はじまりの種", "大好きな種なのに、今日は土に埋めた。「芽が出る朝も、きっと来るでしょ？」そう言って、きみの座る根元を指でならした。"], "60": ["葉っぱ傘の寄り道", "迎えに来た顔で葉っぱ傘を差し出したけれど、雷が鳴るたびに傘はきみの方へ寄った。今日は、迎えに来てほしかったらしい。"], "100": ["世界樹の枝で待ち合わせ", "枝の先に金色の葉が灯ると、ピクシーはきみではなく、ずっと空けていた隣を見た。「明日も、ここでいい？」"]},
    "5": {"10": ["火のくしゃみ", "強そうにひと鳴きするはずが、出たのは火のくしゃみ。きみが笑ったあと、もう一度だけ、わざと鼻をひくつかせた。"], "30": ["熱いほうが好き", "日陰に誘っても、お腹の下に温めた小石を隠す。お気に入りを取られると思っていたらしい。今日はきみの分も一つ、鼻先で転がしてきた。"], "60": ["翼を休める", "峠で追い風をつかみ損ねた。いつもならすぐ立ち上がる子が、今日は翼を見せて、手当てが終わるまでじっと待った。"], "100": ["ふたりぶんの火加減", "火を吹く前に、きみが湯を注ぐのを待つ。大きな火なら昔から出せたけれど、二杯をぬるめに温める火は、この旅で覚えた。"]},
    "6": {"10": ["最初に動かす一つ", "遺跡で、いちばん小さな石を押してみせた。動いたところより、石の下から乾いた地面が出てきたことを、きみに見てほしかったらしい。"], "30": ["ころがりすぎた石", "広場の石を押したら、きみの足元まで行ってしまった。止めてもらうと、今度は二人で押せるよう、反対側に回り込んだ。"], "60": ["丸くなる順番", "洞窟では岩を全部片づけるつもりだった。途中で敷物を出すと、最初に自分が丸くなった。残りの石は、そのままで一晩待てた。"], "100": ["石積みのあとを振り返る", "草原の道は、あとから来た人でも迷わない幅になった。積んだ石を数える前に、きみと目を合わせて、来た道をもう一度見た。"]},
    "7": {"10": ["真昼に見つけた星", "潮だまりに星が一つ、逆さに映った。そっと近づいて、その小さな光が自分の傘にもあると、きみに教えたかったらしい。"], "30": ["波紋を追い越して", "橋の影で、小さな星の先が波に追いついた。もう一度やり直すと思ったら、きみに見せるため、あえて次の波よりゆっくり漂った。"], "60": ["消えかけのひらめき", "洞窟で考えを忘れそうになったとき、傘の光も少し弱まった。きみが板を閉じるまで、答えの形に変えず、その薄い光のまま浮いていた。"], "100": ["二つの星をしまわない", "水の張った石段に光が二つ映った。ひとつにまとめず、少し離したまま朝を待つ。二人で思いついたことは、違う光のままでよかった。"]},
    "8": {"10": ["きみの足音の歯車", "歯車を一つ戻すたび、工房の扉を見た。足音がしてから動きが早くなったのは、時計を直すのに慣れてきたから、ということにしておいた。"], "30": ["休みを知らせる鐘", "遺跡で直した大鐘は、手を止める時間に鳴らす。隣に大小の鐘を並べたのは、大きい方を鳴らすたび自分でびくっとするかららしい。"], "60": ["手のひらの予備", "洞窟で雨宿りしていると、小さな輪っかを一つ渡された。どこの部品か尋ねても答えない。次にねじを巻くとき、そばにいてほしかっただけだと、あとで分かった。"], "100": ["止まる約束", "直した風車が回っても、立ち上がる気配はなかった。石垣に二人で腰かけて、影が一周するまで待つ。休む時間も、いまでは二人で守る約束だ。"]},
    "9": {"10": ["ページの端のどんぐり", "ギルドの書棚で、どんぐりが一つ転がってきた。拾うと、となりの本の向こうから、続きを確かめるように鼻先がのぞいた。"], "30": ["隠し場所は秋の中", "荒野の落ち葉をずいぶん掘り返した。隠したどんぐりを見つけると、きみの顔を見て「最初からここに置くつもりだった」とでも言うように胸を張った。"], "60": ["雨がやむまで一ページ", "洞窟に雨が響くたびに、しっぽが少し縮む。それでもページの端から前足を離さなかった。きみが読み終えるまでは、眠らないつもりだったらしい。"], "100": ["先に開かないページ", "朝の石橋で、いつものしおりをそっと押し出した。夜のうちに続きが読みたくなったそうだ。けれど開くのは、きみが腰かけてからになった。"]},
    "10": {"10": ["風の来た方角", "道しるべより先に、風の来る方へ鼻を向けた。数歩だけ行って振り返る。道を知っている顔なのに、誘い方はまだおそるおそるだった。"], "30": ["ななめの封ろう", "窓辺で何度も封筒を回していた。封ろうが斜めになったことより、きみがそれを見て笑うかどうかのほうが、どうやら気がかりだった。"], "60": ["砂に埋めなかった手紙", "砂嵐の前、配る手紙はみんな鞄に戻した。一通だけ胸に抱えていたのは宛先を書き損ねた手紙。きみに読んでほしい一行が、まだ残っていた。"], "100": ["同じ朝に出す二通", "雪明かりの宿場で、二通の手紙を並べた。配達に出る前、いつもならすぐ閉める扉を開けて待つ。今日の道は、二人で風を確かめてから決める。"]},
    "11": {"10": ["勘定台のひと休み", "市場で足を止めると、台の端から甘い香りがした。何を買うかで迷っていたはずが、いつの間にか、こちらを見つめる子と同じ呼吸で休んでいた。"], "30": ["包み紙にそっくり", "風が包み紙を運ぶたび、同じ形の耳がつられて傾いた。見られていると気づいても、紙が落ちるまでぴたりと動かなかった。"], "60": ["甘くないお茶", "雨の待合所では、この子の香りもいつもより薄かった。お茶に何も入れず、毛布を少し詰めて座ると、やっと目を細めてくれた。"], "100": ["ふちの欠けた二つのカップ", "ギルドの台所では、欠けたふちを外側に向けて二つ並べる。どちらがきみの分かは、甘い香りがする前から分かっていた。"]},
    "12": {"10": ["止まるほうがむずかしい", "氷の上をおなかで滑ってきた。こちらに気づいて目を丸くしたまま、行き過ぎて雪に鼻先をうずめた。戻ってきた足取りは、驚くほどゆっくりだった。"], "30": ["砂原のひとかけ", "氷桶の縁にとまったひとかけを、ひれで何度も中央に戻した。きみの飲み物に入れるなら、一番小さくなるまで取っておきたいらしい。"], "60": ["首巻きの結び目", "吹雪が戸を鳴らした。首巻きの結び目を押さえていたひれが、きみの座る音を聞いて、膝のあたりまで下りた。"], "100": ["風がやむまで同じ歩幅", "朝の湖には、わざわざ遠回りした二列の跡がある。一人なら滑って渡れるのに、きみの靴音が並ぶ速さで、向こう岸まで歩いてくれた。"]},
    "13": {"10": ["石段のひと拍", "石段を上がる足音のあとに、ぽん、と一つ返ってきた。立ち止まると向こうも黙る。お面の下でも息をひそめていたらしい。"], "30": ["ひょうたんまで踊る", "祭りの支度を手伝っただけなのに、祝う音が大きすぎて、腰のひょうたんまで跳ねた。手のひらでつかまえてから、今度はきみが笑う拍子で叩いた。"], "60": ["こだまに内緒", "洞窟なら大きな音が遠くまで響く。けれど今日は、太鼓に前足をそっと置いて鳴らした。元気が出るまで、隣で聞くぶんだけでいいらしい。"], "100": ["草原で一度だけ", "朝の草原で、聞き慣れた音が一つだけした。旅に出る合図は、いつからかこれで足りる。荷を結び終えるまで、次の一拍は待ってくれる。"]},
    "14": {"10": ["峠の風見", "翼を広げては折りたたみ、三度目でようやく顔を上げた。もう飛べるのかと思ったら、まず、きみにもこの風が分かるか確かめたかったらしい。"], "30": ["ぼくより先に", "飛ぶつもりで身をかがめたら、抜けた羽が先に谷へ行った。少しむっとして、それから羽に負けた初飛行を二人で笑った。"], "60": ["翼をしまう場所", "いつもは休むときも翼を開いている。雪の夜、きみが風上の石をふさいで座ると、ようやく両方の翼をたたんで、くちばしを下ろした。"], "100": ["横を飛ぶ", "海が見えた途端、先へ行ける風が吹いた。それでも追い抜かず、ときどき片目だけこちらに向ける。今日は速さより、並んで飛べる風を選んだ。"]},
    "15": {"10": ["まばたきの番", "椅子を一つ空けたまま、草原が暗くなるのを見ていた。きみが帰ってきたとき、起きていたのは片目だけ。それでも、ちゃんと先に気づいた。"], "30": ["枕を二つ数えたら", "ギルドの窓辺に枕を二つ並べた。「羊を数えるより早いよ」と話しながら、二つ目を置く音で、自分があくびをした。"], "60": ["起こさない時計", "雨が続く山小屋で、時計の下に布を敷いた。いつもなら先に自分で時刻を確かめるのに、今日は「目が覚めたら教えて」とだけ言った。"], "100": ["毛布の半分", "夜明け前、目を閉じたまま、きみのほうへ毛布の端を押しやった。暗くても、半分がどこかはもう迷わない。"]},
    "16": {"10": ["葦のあいだの片目", "葦の茎を伝う影が、きみが止まるたびに止まった。見つけた合図に一度だけ手を振ると、緑のあいだから片目が返事をした。"], "30": ["苔のまねのしすぎ", "苔と同じ色になるのは得意だけれど、今日はお腹が空いて、動かない約束を自分から破った。そのとき笑った口元だけ、最後まで苔の色にできなかった。"], "60": ["色が戻るまで", "谷間に音が響くと、思わず色が抜けた。いつもならすぐ陰に入る子が、今日は明るい岩の上で待った。きみが座るころには、胸の色が少し戻っていた。"], "100": ["見つけなくても会える", "朝の草原で、待ち合わせの岩だけがまだ日陰だった。日が当たるのを待てば隠れられたのに、先に影から出てきて、きみが着くほうを向いていた。"]},
    "17": {"10": ["みずたまりのもう一匹", "雨上がりの湿原で、足を止めるたびに耳を傾けていた。水たまりの中にも、額に青い石をつけた子がいる。先にこちらを見たのは、どっちだったろう。"], "30": ["三つ目だけ、まるい石", "砂原でひと休みすると、鼻先で石を三つ並べた。最後の一つだけ、わざわざ丸い石を探しに戻る。先を急ぐ日は見せてくれない遊びだ。"], "60": ["眠るまでの星", "今夜は、見つけた星並びの名前が分からなかった。いつもなら自分で見つかるまで起きているのに、毛布の端で丸くなった。青い石には、まだその星が映っている。"], "100": ["ふたつの足跡", "朝の潮が満ちるまで、浜辺に跡を残せる。離れたところを歩いていた子が、いつの間にか、きみの足跡のすぐ隣を歩くようになった。"]},
    "18": {"10": ["拾ったのはどっち", "市場で同じネジに手を伸ばした。先に取ったインプは、使い道を聞かれると得意げだったのに、「きみは何に使うつもりだった？」とすぐ聞き返した。"], "30": ["床の下の小さな輪", "留め具を落とすと、工具の音が止まった。きみが作業台の下をのぞくより早く、インプはもう床に耳をつけていた。落ちた音だけで居場所が分かるらしい。"], "60": ["自分のぶんの修理", "雨宿りの石段で、片腕の留め革を外した。人の道具なら頼まれる前に直す子が、自分の腕だけは何日も後回しにしていた。今日は、締め具合をきみに任せた。"], "100": ["先に渡っていいよ", "橋の門はもうきしまず開く。インプは出来栄えを見に行くより先に、きみの荷が通れる幅まで引いて待った。向こう岸へ渡るのは、それからでいいらしい。"]},
    "19": {"10": ["土の下の稽古場", "穴の中から、槍が的に当たる音がした。のぞくと、もぐらはすぐ構え直した。見られるための稽古は、どうやら今日が初めてだった。"], "30": ["曲がった一歩", "地面の線のとおりに踏み込んだつもりが、足跡は横にそれた。足跡のほうを線に足して、きみに「次はどっちから行ってみる？」と笑った。"], "60": ["かぶとを置く岸", "湖の岸で、かぶとを脱いだ。人前では必ずかぶっていたのに、やっと耳のあたりを楽にして、膝の上の槍を握る力も抜いた。"], "100": ["朝へ出る穴", "朝日に向かって槍を立てた。深く掘れた日の報告かと思ったら、隣にも出口があった。今日は、きみも並んで地上に出られるように掘ったらしい。"]},
    "20": {"10": ["まだ白い願い", "草原の石積みに白い紙を挟むと、金の角がそっと近づいた。何か書いてほしいのかと思ったら、紙が飛ばないように待っていてくれた。"], "30": ["波の下の前髪", "引き潮の水たまりをのぞいて、一度だけ前足を上げた。潮が返って前髪の映り方が変わるたび、きみと目を見合わせた。"], "60": ["角を休める場所", "遺跡の石の間に、風の来ない場所を見つけた。いつも足音に首を伸ばす子が、今日は石の陰から動かず、そばに来るきみを待った。"], "100": ["願いごとを持って歩く", "頂へ続く道で、一歩だけ先を歩いては振り返る。あの日の紙はまだ白いままだけれど、きみが行きたい方へなら、どこへでも隣を歩く。"]},
    "21": {"10": ["机の下の星", "本を読んでいると、机の下を小さな光が一周した。目が合うと光も止まった。もう少しだけ近づいていいか、聞いているようだった。"], "30": ["敷物の火花", "しっぽが揺れた拍子に、敷物へ小さな光が転がった。真剣な顔で追いかけて、鼻先で捕まえたつもりが、光はまたしっぽに戻っていた。"], "60": ["消していい灯り", "山小屋で明かりを落とすと、前足の光も少しずつ弱まった。「ここなら見張らなくていい」と言うと、毛布にあごをのせたまま眠った。"], "100": ["本を閉じる音", "朝の丘で本を閉じると、返事のように前足を伸ばした。読み終わったかを見に来る子だったのに、いまはその音が二人で歩き出す合図になった。"]},
    "22": {"10": ["片翼の風見", "峠で片翼を半分だけ開いた。風の強さを測っているのかと思ったら、草の倒れ方をきみにも見せようと、飛び立つのを待っていた。"], "30": ["くちばしの白い羽", "峡谷を抜ける風が、自分の羽を一枚、くちばしに貼りつけた。じっと寄り目で眺めたあと、きみが笑うまでそのままにしていた。"], "60": ["今日はここまで", "遺跡の窪みに降りると、いつも真っ先に畳む翼を、ゆっくり引き寄せた。もう少し飛べる、と言う代わりに、きみのそばで目を閉じた。"], "100": ["入り江を最初に", "海に抜ける風に乗った途端、小さく翼を傾けた。入り江を見つけたときの合図だ。この道では、最初に見つけることより、同時に見るほうがうれしいらしい。"]},
    "23": {"10": ["しずくの間の音", "泉のそばで耳を傾けると、次のしずくが落ちるまでの間にも、小さな音があるらしい。耳が動いたとき、こっちを見る目も少しだけ丸くなった。"], "30": ["石より先に鳴った", "ギルドの机で二つの石を並べ、鳴る順番を予想した。先に自分の耳が鳴ってしまって、片目をつぶった。予想を外したところを見られるのは、案外嫌いではないらしい。"], "60": ["聞こえすぎた夜", "洞窟の音が重なる夜、耳を倒して岩にあごをのせた。答えを聞き取ろうとするのをやめて、きみの灯りが見える場所で休んだ。"], "100": ["一緒に書ける速さ", "雪の丘で、本が開く音に合わせてひと跳びした。ひらめいたら先に駆けていた子が、今日は余白の隣で、きみが書き始めるのを待っている。"]},
    "24": {"10": ["風よけの窪み", "草原で一つだけ低い石を選び、その陰に種を埋めた。目印を置かない代わりに、きみにだけ振り返って、場所を教えた。"], "30": ["数え直しの年輪", "遺跡の梁に指を滑らせ、途中で年輪を数え直した。きみと同じところで間違えるたびに、どうしても口元が緩んだ。"], "60": ["割れたままの種", "水の尽きかけた泉で、割れた種を両手に乗せていた。うまくいった芽だけ見せてくれる子が、今日は、植え直す場所を一緒に探してほしいと言った。"], "100": ["先に芽が起きていた", "久しぶりに草原の石へ戻ったら、先に起きた芽が三つあった。そっと一歩下がって場所を空ける。最初に見つけた顔を、きみにしてほしかったらしい。"]},
    "25": {"10": ["枕の上の空席", "湖畔の窓から、枕の上を雲が行ったり来たりした。目が合うと少し浮き上がる。寝心地は気になるけれど、まず使ってもいい場所か確かめたかったらしい。"], "30": ["雲の置き忘れ", "旅籠を出かけるところで、枕の角に雲のかけらをひとつ置き忘れた。戻ってきた顔があまりに真面目で、きみは笑う代わりに、そっと持ち上げてあげた。"], "60": ["窓が曇るまで", "雪の夜、窓を見ているうちに眠ってしまった。枕のほうへ寄せると、寝ぼけたまま雲を少し縮めてくれた。隣に座る場所は、起きているときと同じだった。"], "100": ["朝までふたつのへこみ", "暁の頂で、雲に枕の跡が二つ残っていた。いつもなら朝風に預けて消すのに、今日は跡が消えるより先に、きみに起きて見てほしかった。"]},
    "26": {"10": ["石のすきまの火", "谷で火種を見つけた。手をかざすと、向こうからも小さな前足が伸びてきた。温まるのに必要な場所は、二人ぶんもあった。"], "30": ["灰をかぶった得意顔", "かまどの火を起こそうと、小さく息を吹いた。灰が鼻に戻ってくると一度だけ顔をしかめ、きみと目が合うなり、次は横から吹いてみせた。"], "60": ["外套の下の火種", "海から雨が吹き込むと、火が細くなった。外套の端を持ち上げる前は待つばかりだったけれど、今日は自分から雨の来ない側へ寄ってきた。"], "100": ["朝を待てる火", "夜明け前の灯籠に、小さな火を残してある。谷をいくつ越えても、冷えた手を温める火の大きさは変わらない。きみが来るまで、ここで温めておく。"]},
    "27": {"10": ["柄のすり減った金づち", "市場のがらくたの中から、柄がへこんだ金づちを引っぱり出した。きみも同じ道具を見ていたと知ると、磨く前のままで、よく見えるように向きを変えた。"], "30": ["硬貨より重いもの", "突風で硬貨が転がった。追いかけるかと思ったら、両手に持った古い留め金を先に確かめた。「落とすと困るほうは、案外こっちなんだ」"], "60": ["つやのないところ", "雪の日、翅を少し開いて、くすんだ跡を見せた。磨くための布を探していると、布の代わりにきみの袖を引いた。今は、ただ見てほしかったらしい。"], "100": ["仕上げのひと打ち", "荷車を直した帰り道、最後の釘だけが浮いていた。磨き直した金づちを差し出して、一つぶん場所を空ける。最後の音は、きみが鳴らすことになった。"]},
    "28": {"10": ["一歩ぶんの日陰", "草原で休もうとしたら、石の上に急に日陰ができた。振り返るたび、その大きな影をつくる子は、花を見ていたふりをした。"], "30": ["雪を見ていた理由", "抱きつくと、すぐ雪のほうを向いた。寒いのかと手を離しかけたら、今度は毛むくじゃらの腕がそっときみを引き寄せた。"], "60": ["枝のからまった腕", "山小屋まで来てから、腕に引っかかった小枝を見せた。自分で引っ張ると痛いところだけ、きみが取るのを待った。"], "100": ["見ているのは海じゃない", "朝の浜辺で、白い毛をいっぱい広げて横になった。となりに座っても、もう遠くの雪を探さない。きみと目を合わせたまま、波が引くまで笑っていた。"]},
    "29": {"10": ["足跡の寄り道", "砂の上で見慣れない足跡を見つけると、すぐさま向きを変えた。二歩で立ち止まったのは、ついて来る足音がまだなかったからだ。"], "30": ["首飾りの砂粒", "市場の裏で前足を何度も振っていた。首飾りの細い溝に砂が入り込んだらしい。取ってあげると、砂を払うふりで首元を隠した。"], "60": ["砂の音がやむまで", "砂嵐が門の外を叩くあいだ、二本のしっぽを体に巻いていた。きみのほうに寄ると、片方の先だけがゆっくりほどけた。"], "100": ["丘の上の二本", "月明かりで道が見えづらい夜は、丘の上に二本のしっぽが見える。寄り道に誘う合図は、いつの間にか「ここで待ってる」の合図にもなった。"]},
    "30": {"10": ["鳴らさなかった鈴", "門の下で枝道を見ていると、頭の上で羽がかすかに鳴った。鈴は鳴らない。どちらへ行くか決める前に、声をかけるつもりはなかったらしい。"], "30": ["咳払いの言い訳", "書きかけの行を飛ばしたとき、「こほん」と聞こえた。顔を上げると、フクロウは鈴のせいにするように、自分の胸元を見ていた。"], "60": ["見張りの毛布", "雨の遺跡では、いつも外を向く子が毛布へもぐった。見張りを代わると言うと、目を細めて、きみが座れるだけの幅を空けた。"], "100": ["迷ったまま飛べる", "草原で足を止めたとき、今度は咳払いもしなかった。決めきれないまま歩き出しても、翼の音だけが、ずっと隣にあった。"]},
    "31": {"10": ["石の上の似たしるし", "砂の下から背中と似た印が出てきた。抱えている石板を少し持ち上げ、きみの見える角度へ向ける。その日初めて、お互いに同じものが気になった。"], "30": ["さかさまの得意顔", "書庫で見つけた印を、石板と見比べてうなずいた。上下をひっくり返してもよく似ていて、きみと目が合うまでは、どちらが正しいか考えもしなかった。"], "60": ["欠けているところ", "洞窟の水に、欠けた石板の端が映る。光るほうばかり見せていた子が、その日は、欠けた側をきみの膝のほうへ向けた。"], "100": ["次の板まで灯す", "朝霧の板道では、直した石板を抱えたまま、たびたび歩みをゆるめた。光が届く先はいつも一枚ぶん。きみもその一枚に足を置くまで待ってくれる。"]},
    "32": {"10": ["拾った貝は値札なし", "市場の箱から、ふたが一枚だけ持ち上がった。きみが拾った欠けた貝を見せると、並んだ銀貨より先に、貝の方へ箱ごと身を乗り出した。"], "30": ["並べ方は背の順", "遺跡の敷物に宝物を並べ、どの向きでも列からはみ出す石を、何度も端へ移した。きみが隣に座ると、その石を真ん中に戻した。"], "60": ["ふたの下のいちばん奥", "山の宿で、布に包んだ貝をひとつ見せてくれた。買った日のことはよく忘れるのに、その貝をきみから受け取った日の天気は覚えていた。"], "100": ["預ける宝物", "船が来るまで、いつもの貝をきみに預けた。たまには自分が持っていなくてもいい、と言うように、空いた両手を波の音に合わせて振っていた。"]},
    "33": {"10": ["灰が落ちたほう", "岩から飛び立ったつもりが、先に灰だけが舞い上がった。きみがふき出すと、羽を開いたまま「もう一回見る？」という顔をした。"], "30": ["届かない羽の端", "峡谷で念入りに羽づくろいをしていた。最後の一枚にくちばしが届かないと気づくと、格好をつけるのをやめて、翼をきみの方へ向けた。"], "60": ["雨の火のそば", "雨に濡れた翼を、今日は無理に広げなかった。小さな灯りのほうへ胸を寄せる。明日も練習を見ていると言うと、そのまま目を細めた。"], "100": ["最初に見えた道", "朝日より先に崖を離れた。空に上がって、ずっと行きたかった尾根よりも先に、毎朝きみが立っていた石を見つけた。今日はそこから見える高さで、ひと回りした。"]},
    "34": {"10": ["ろうそくの隣のあくび", "夜更かしをしていると、机の下から鼻先がのぞいた。あくびをひとつ吸い込んだあと、続きを読み終えるまで、次のあくびを待っていた。"], "30": ["自分のぶんだった", "砂原の宿で、いつものようにあくびを探した。見つけた紫の煙をよく見たら、自分の鼻先から出ていた。きみと目が合って、またあくびが出た。"], "60": ["靴のそばまで", "湖の船小屋では、雨が上がる前に眠くなった。帰るなら先に帰っていいと目で言っていたのに、きみの靴に鼻先が触れるところまで寄って眠った。"], "100": ["明日のあくび", "丘には休める毛布が二枚ある。片方を指すように鼻を上げて、もう片方へ歩いた。今日はあくびが出る前に休む。明日の旅に、眠気を持っていかなくていいように。"]},
    "35": {"10": ["手ぶくろ一つ分", "村の広場で、小さな雪玉を何度も握り直した。それが崩れないと分かると、きみにも手のひらを見せて、同じ大きさをつくれるか聞いてきた。"], "30": ["丸くない記録", "湖畔で転がした雪玉が、山みたいに尖った。しばらく直していたけれど、きみが横にもう一つ山を作ると、二つ合わせて今日の記録にした。"], "60": ["溶けるまで持ってる", "小屋へ持ち込んだ雪玉が、縁から崩れてきた。いつもなら新しいのを作りに行くのに、今日は椀を出して、「きみが丸めたところは、このへん」と教えてくれた。"], "100": ["二人で転がした跡", "朝の草原で、きみの手袋が届くように少し横にずれた。振り返ると、雪玉の跡より先に、隣り合った二人の足跡を数えた。"]},
    "36": {"10": ["船着き場の鼻歌", "船着き場に腰を下ろすと、水の下から短い節が聞こえた。振り向いたきみが疲れた顔をしているのを見て、続きは少しゆっくり歌ってくれた。"], "30": ["しずくに先を越されて", "噴水で音を伸ばしていたら、顔の前で水滴が弾けた。その音のほうがいい、ときみが笑うと、悔しそうにその一滴をまねてみせた。"], "60": ["歌のない水辺", "洞窟の泉で、今日は一節も歌わなかった。どうしたのと聞くと、ただ水面へ耳を寄せる。きみとなら、静かな時間も途中で埋めなくていいらしい。"], "100": ["ふたつの波紋", "朝の湖で、二人とも先に声をかけないでいた。水を揺らすと、すぐ隣でも輪が広がる。今では、水面を見るだけで曲を始められる。"]},
    "37": {"10": ["開くまであと少し", "石段のつぼみを、ずいぶん近くから見ていた。きみがかがむと、花を隠さないように片足ぶんだけ、横へずれた。"], "30": ["風から借りた花びら", "風に取られた花びらを受け止めた。得意げに見せる寸前、自分の頭の花びらかと疑って、触角でそっと確かめていた。"], "60": ["ひさしの下で待つ", "雹の音が止むまで、雨宿りの敷石で触角を下げていた。布を置くと、敷いてもいいか何度も目で聞いてきた。いつも何かが開くのを待つ子が、今日は自分のために待った。"], "100": ["咲いたよ、の代わり", "朝の斜面で花がひらくと、マンティスは花より先にきみを見た。手招きはしない。そのかわり、いつもより少し大きく前脚を伸ばした。"]},
    "38": {"10": ["水にも星が出る", "塩の平原に一番星が出た。浅い水にも同じ星があると気づくと、どちらが先だったか確かめるように、空と水を交互に見ていた。"], "30": ["星になれない小石", "遺跡に石を並べたら、一つだけ星座の形から余った。その石を戻すか考えた末、「余った星の方には、どんな話があるんだろう」と聞いてきた。"], "60": ["答えが見えない空", "雨の夜には、空をなぞってもしっぽの出番がない。今日は無理に晴れ間を探さず、こっちに前足を伸ばして、隣で雨がやむのを待った。"], "100": ["夜明けの最後の問い", "最後の星が消える前に、同じ石の上へ来た。「もう一つ聞いていい？」と振り返る。問いの中身より、明日もここでその先を考えられることがうれしい。"]},
    "39": {"10": ["鉛筆は手前へ", "台に置いた鉛筆が、手を伸ばす前にするすると近づいた。顔を上げると、真鍮の耳が二つ。取りやすかったか、と返事を待つように止まっていた。"], "30": ["まっすぐ並ばない輪", "古い作業場で、形の違う輪を二列に分けた。一つだけどちらにも入らないので、二人で「どっちでもない列」を増やした。"], "60": ["回らない歯車", "雪の日、直す前の歯車を手のひらにのせて見せた。整った机しか見せてくれなかった子が、今日はきみの前で、うまく回らないところを何度も試した。"], "100": ["同じ机の作業順", "風車の見える机では、本の左側がいつも空いている。最初は道具を渡す場所だったけれど、今ではきみが途中のページを広げる場所だ。鉛筆は今日も手前にある。"]},
    "40": {"10": ["鋲をひとつ", "盾の鋲を磨くたび、角度を変えて見せてくれた。「守れるのはこれくらいだけど」と言いながら、きみが気づいた鋲は、もう一度だけ拭いた。"], "30": ["盾の向こうの焼きたて", "焼きたての匂いがして、盾が少しずつ道の外を向いた。きみが休もうと言うと、盾の陰から「先に言ってくれて助かった」と聞こえた。"], "60": ["兜を置いた夜", "嵐の小屋で、鎧は着たまま兜だけを外した。「眠ったら起こして」と言うものの、誰かが代わりに起きていれば、もう心配はない顔をしていた。"], "100": ["道の幅はふたりぶん", "頂への道では、いつも前を守った盾を背負っている。今は両手が空いているので、きみが隣へ来るまで、片手をあけて待てる。"]},
    "41": {"10": ["読めないところで止まる", "湿原の草の名を読んでいると、分からない箇所でぴたりと鼻先が止まった。首をかしげたまま、きみも同じ行を読み直すのを見ていた。"], "30": ["しおりが飛んだ朝", "砂原の風が、若葉のしおりを鼻の上に乗せた。寄り目になっても落とさなかったのは、さっき覚えたページをもう一度きみに開いてもらうためだった。"], "60": ["黄ばんでしまった葉", "雨の中、片方の翼を少し広げ、先の黄色い葉を見せた。元気な葉ならよく見せる子が、今日は「この色の名前も、一緒に覚えたい」と言った。"], "100": ["海辺で覚えたひとこと", "波の音がする机に、小さな芽を置いた。覚えたことを教えてくれるときの顔で、今日は何も言わず、きみの本に新しいページが開くのを待った。"]},
    "42": {"10": ["ページを横切る", "同じ行を三度読んだところで、文字の上を淡い光が通った。ページの端で止まったクラゲは、きみが顔を上げるまで、はじめて目を見開いていた。"], "30": ["浮きのまね", "桟橋の浮きと同じ場所にいようとして、泡が弾けた拍子に流された。戻ってくるなり、何も起きなかった顔で、きみの隣を逆向きに通った。"], "60": ["今日は光をおさえて", "洞窟で休むあいだ、いつも先に灯る傘が少しずつ暗くなった。気づいて声をかけると、足元にゆっくり寄る。休む合図は、きみから出してもよかったらしい。"], "100": ["続きは波の向こう", "書きかけの板を置くと、沖へ行きかけたクラゲが戻ってきた。今日は休憩の合図も出さず、きみが板を置いたことだけを見て、一緒に静かな方へ漂った。"]},
    "43": {"10": ["名のない小石", "何も混じっていないような石を、両側からのぞき込んでいた。赤いしっぽが光ったのは、石が珍しかったからというより、きみも同じところで足を止めたからだ。"], "30": ["溝の幅だけ足りない", "遺跡の溝に石を合わせたら、ほんの爪一つぶん広すぎた。むっとして何度も向きを変えたあと、きみが笑うと、石のほうを少し偉そうに持ち上げた。"], "60": ["割れ目の側を向けて", "雨宿りの岩陰で、割れたところをわざわざこちらへ向けた。きれいな面は持ち帰るまで守る子が、今日はその割れ目から何が見えるか、先にきみに聞いた。"], "100": ["持って帰るのはきみ", "最後の石を見つけたら、いつものように荷袋へしまうと思った。けれど開いた爪が向いたのはきみのほう。「帰ったら、この石を見て今日の続きを考えよう」"]},
    "44": {"10": ["土を二度たたく", "道へ出る前に、前足で土を二度たたいた。いつも一度で足りるのに、その日は二度目だけ、きみの靴が並ぶまで待っていた。"], "30": ["水鉢は通り過ぎたあと", "水鉢を見た途端に走り出して、影をずいぶん通り過ぎた。戻ってきたときは、遠くから見た水のほうが冷たそうだった、と言い張った。"], "60": ["今日は触っていい蹄", "雨で泥を踏んだあと、片足だけ上げたままになった。前足に触れようとすると一度引いたけれど、今度は自分から、きみの手の前へ置いた。"], "100": ["走り出すまでの道", "丘の向こうに広い道が見えても、今日は駆け出さなかった。隣に靴音が届いてから、二度たたく。何度でも迎えに戻るより、その方が一緒に遠くまで行けると覚えた。"]},
    "45": {"10": ["風をひと振り", "境内の布が揺れると、羽うちわを一度だけ振って、同じ揺れをつくった。こっそりうまくいったのに、きみが見ていたと知ると急に胸を張った。"], "30": ["自分の風に押されて", "屋根で胸を張って振ったら、自分の羽が全部逆立った。笑われる前にきみを見て、自分から一度だけ、ちゅんと笑った。"], "60": ["折りたたんだ羽うちわ", "峠の風が強い夜、いつも握っている羽うちわを膝に畳んだ。止むまでここにいようと言うと、杖を置いて、きみと同じ方を向いた。"], "100": ["風の来ない側", "崖道で追い風が吹いた。羽うちわを振るのは得意になったのに、今日は振らずに傾けて、きみの側だけ風が静かになるようにした。"]},
    "46": {"10": ["鼻先の観察", "市場の台で瓶をのぞくと、向こうからもじっと見返された。鼻先の泡がはじけて初めて、自分が観察されていたことに気づいたらしい。"], "30": ["失敗の輪郭", "つぶれた泡の跡を、指で何度もなぞった。次はうまくいく形を描くのかと思ったら、消える前に今の妙な形を、きみにも覚えてほしかった。"], "60": ["ふくらまないほう", "洞窟で、好きな実験の話をしてから、失敗した泡を手に乗せた。「ここだけ、いっつもへこむんだ」。今日は、うまくいった方を先に見せなくても平気だった。"], "100": ["二人ぶんの実験", "朝の海に二つの泡を放った。大きい方が勝つという決まりは、きみと実験するようになってからなくなった。どちらが先に風をつかむか、瓶の縁にあごをのせて見届けた。"]},
    "47": {"10": ["戸口の横取り", "宿の戸を開けると、影から先に小さな耳が出た。静かな席を教えたあと、通りへ向かう靴先をちらっと見て、戸口の真ん中に座り直した。"], "30": ["日なたに出た影", "遺跡で影だけが敷石の線を越えた。引き戻そうと前足を伸ばし、きみが見ていることに気づいて、初めから日向ぼっこをするつもりだったように目を細めた。"], "60": ["前足ひとつぶん", "雨の社では、いつもの奥まった隅でなく、きみの手が届きそうな場所を選んだ。手を出さなくても、前足ひとつぶん近いところで眠った。"], "100": ["道をあけた朝", "分かれ道で一度だけ立ち止まった。それから自分で道をふさぐのをやめて、横へ避けた。きみが選んだ方へ、同じだけの距離を空けてついてきた。"]},
    "48": {"10": ["声と同じ高さ", "港で笑い声がひとつ上がるたび、ポルカが少し浮いた。きみが長椅子に腰を下ろすと、浮かび方をゆるめ、目が合う高さまで下りてきた。"], "30": ["影だけステップ", "石畳で自分の影に合わせて動いていたら、もう一つの影がそこに混ざった。一瞬びっくりして止まり、すぐ、二人の影で次の一歩を試した。"], "60": ["ことばの少ない午後", "雪で足止めされた日、窓辺でいつもの高さまで浮かばなかった。きみが話さず座ると、手袋が触れないくらいのところで、ようやく羽を休めた。"], "100": ["ふたりの歩幅で", "草原を渡るには、風に乗る方が早い。今日はきみの足音と同じ速さで地面すれすれを進んだ。笑い声が聞こえる前から、その歩幅で踊っていた。"]},
    "49": {"10": ["小石はあとで", "きらっとした小石の横で触角が止まった。足だけは先へ出た。進む方と気になった方を、同時にきみに覚えていてほしかったらしい。"], "30": ["段差の半分", "市場の石段で足を上げたまま、きみを見た。抱えて、と頼むかと思ったら、段の途中に小石を置ける場所を、一緒に探してほしかった。"], "60": ["丸くなっても聞こえる", "雨の小屋で甲羅に入り、今日は長いあいだ静かだった。きみの荷物を置く音がすると、甲羅は開かず、目だけを少しのぞかせて安心した。"], "100": ["靴跡の隣に一歩", "砂道の平たい石で、先に足を置いた。「今日の一歩はここ」と示すように、きみの靴跡が隣にできるまで、次の足を上げなかった。"]},
    "50": {"10": ["海をのぞく貝", "潮だまりをのぞくと、貝が一つ、海より明るく見えた。こはく色の目がこちらを向く。声をかけるより先に、同じ貝を見ていたことが分かった。"], "30": ["昨日なかった緑", "何度も歩いた道で、靴跡の横から小さな芽が出ていた。見つけた子は得意そうなのに、きみが気づくまで、わざと別の方を見ていた。"], "60": ["消えた足跡の先", "水路の下で休むうちに、昨日の跡が雨で消えた。覚えている景色には自信があったのに、今日は「晴れたら、きみの覚えている方から行こう」と言った。"], "100": ["二度目のはじめて", "頂の道で石がひとつ動いていた。どこが違うか教える前に、きみの顔を振り返る。何度目の道でも、二人が同時に驚くのは、やっぱり初めてだった。"]},
    "51": {"10": ["窓の半分だけ", "日だまりに座ってあくびをし、きみが見ていると気づいた。すぐ寝直したけれど、窓辺の半分にはしっぽを伸ばさずにおいた。"], "30": ["ぬるめにする実験", "茶が熱くならないよう、そっと息を吹いてみた。自分の鼻の泡まで揺れたので、息を止めて確認する。その真剣な顔を見られて、ようやく自分でも笑った。"], "60": ["雨のそばで眠る", "山宿で大きな音がしたとき、羽を開きかけた。けれど枕の隣にきみの手があるのを見て、羽も頭もそっと置き直した。"], "100": ["起きる前の二杯", "草原で目を開けると、お茶が二杯並んでいる。寝息が混じるたび少しだけ温まる。起きたときに飲み頃になるよう、いまでは二人とも早起きしすぎない。"]},
    "52": {"10": ["潮風に混じる春", "海辺で肩を休めていると、一枚だけ花びらが降りてきた。どこから来たのか探しても見つからず、帰り道まで春の匂いがした。"], "30": ["花びらのかくれんぼ", "茶店で追いかけた花びらが、髪に引っかかっていた。きみが指をさすと、取るのをやめて、最初から飾りにするつもりだったように頭を傾けた。"], "60": ["雨のぶんだけ小さく", "古い石壁の陰で、濡れた羽を閉じていた。いつも先に肩へ花を置く子が、今日はきみの広げた布に自分から座って、雨がやむまで動かなかった。"], "100": ["席を立っても残る春", "丘の毛布に花びらを一枚置いた。旅の途中で何度ももらった匂いだ。どちらが先に着いても、ここではもう一人ぶん席をあけることにしている。"]},
    "53": {"10": ["まだ鳴ってない合図", "坂道を見上げた瞬間、指先がぱちっと鳴った。走っていいと言われるまで足は動かさず、目だけで「もうすぐ？」と聞いてきた。"], "30": ["肩から先に", "肩を回そうとすると、横から先に火花が跳ねた。二回目からは、どこへ跳ねるか当てながら二人で続けた。体が温まったのは、当たった方が笑うせいかもしれない。"], "60": ["嵐より静かに", "峠の小屋で雷が鳴ると、両手を膝に置いた。怖がっているところを見せるのが苦手だったのに、今日は「手が落ち着くまで、ここにいて」と言った。"], "100": ["ふたりのスタート", "湖畔の道で、二人分の線を引き、先に出そうになった火花を足元に留めた。きみが隣へ来たときに初めて鳴らす。その一回なら、どちらにも聞こえる。"]},
    "54": {"10": ["ころんだ場所のお土産", "坂で転んだあと、起き上がるより先に、手についた泥を丸めた。「この山の色だ」と言って、きみにも見えるように手をひらいた。"], "30": ["ひたいだけ旅の途中", "宿で念入りに手を洗ったのに、おでこだけ山の泥が残っていた。きみが拭こうとすると、旅の話が終わってからにして、と笑った。"], "60": ["汚れた膝を見せる", "川辺で膝を洗うと、泥の下から小さなあざが出てきた。「転んでないよ」とは、今日は言わなかった。布を渡すと、結ぶところはきみに任せた。"], "100": ["次の旅人へ積む石", "草原の道端で、今日の泥と小石を一段ずつ積んだ。去年なら持って帰った色だ。「次に来た人にも、ここまで登れたって分かるように」と、最後の石をきみに渡した。"]},
    "55": {"10": ["りんごから一行", "本を置くと、りんごの縁から目が二つのぞいた。こちらを見ていると思ったら、しばらくして、きみが読んでいた行まで戻ってきた。"], "30": ["曲がったところから", "難しい行で体がくるりと曲がった。「どこが分からない？」と聞くと、そのままの形で、一つ前の行をじっと見た。分からないところを隠さなくなった。"], "60": ["読めない夜のしおり", "何度読んでも先へ進めない夜、りんごの縁に頭を預けた。明日にしようと言うと、ページを閉じる前に、同じところで待っていて、と目で頼んだ。"], "100": ["しおりは重ねて", "海の見える丘で本を開くと、しおりが二枚重なっていた。読む速さは違うけれど、続きに戻る場所は同じだ。りんごからまっすぐ伸びて、最初の行を一緒にのぞいた。"]},
    "56": {"10": ["港で拾ったおはよう", "すれ違うときの「おはよう」を覚えた。高い欄干から歌い返した声は少し伸びていて、行ってしまうきみを呼び止めるのにちょうどよかった。"], "30": ["雨戸に返事", "峡谷の宿で、きしむ雨戸に歌で返事をした。雨戸が次の音を出さなくなっても、きみが笑ってくれたので、最後の一節まで歌った。"], "60": ["はずれた音のあと", "雨の夜は声がよく響き、はずれた音も長く残った。ごまかす歌を続ける代わりに、青い石を差し出した。次の音をきみから聞きたかったらしい。"], "100": ["朝の声で歌う", "谷の朝、寝起きの「おはよう」が小さすぎて、よく聞こえないはずだった。あの日の港よりずっと静かな声で、聞こえたぶんだけ歌い返した。"]},
    "57": {"10": ["床板が鳴る一歩目", "最初の一歩で、床と骨が同時に鳴った。恥ずかしそうに目を上げたあと、どちらの音が先だったか聞いてきた。"], "30": ["横へそれた線", "丸い線の上を歩くつもりが、片足だけ横へ出た。そのままもう一歩横へ進むと、昨日なかった動きができたので、きみにも線の外へ出てみて、と手を振った。"], "60": ["今日は音が多い", "雨の門で座り、手首をきゅっと押さえていた。骨が鳴るたび立ち直す子が、「今日は少し多いね」と言って、そのまま隣に座るきみを待った。"], "100": ["継ぎ目の向こうで", "湖の板道には、いつも一度つまずく継ぎ目がある。先に越えてから手を差し出した。何度も練習したのは、自分が越えるためだけじゃなかったらしい。"]},
    "58": {"10": ["見えている地図の端", "欄干に止まったモモンガは、声をかけられた拍子に地図の端を隠した。きみが海を見ている間に、もう一度だけ端を出した。"], "30": ["風だけの近道", "峡谷をすべると、結び目から紐が一本ほどけた。追いかけて戻ってくると、照れながら「風の通り道も、地図に書いておこう」と言った。"], "60": ["指で隠した曲がり角", "雨宿りの梁で、地図を初めて全部広げた。ただ、曲がり角が一つ、まだ前足の下に隠れている。きみが聞かずに待つと、その指もそっとどいた。"], "100": ["海へ出る寄り道", "朝の崖から、地図に描いた細い曲がり角へ滑り出した。誰にも言っていない場所だから先に行きたいと思っていた。でも今は、もう一人がついてくるまで飛びすぎない。"]},
    "59": {"10": ["峡谷からの返事", "岩向こうまで届く声を出したつもりなのに、返ってきたのは小さな鳴き声だった。聞こえたか尋ねるふうに、きみのほうへ耳を傾けた。"], "30": ["毛が揺れるくらい", "市場の舞台で胸を張り、毛先が揺れるくらいの声を出した。きみが笑ったので、困った顔をする代わりに、前足を上げてもう一度鳴いた。"], "60": ["雨にまぎれて", "雨宿りでは、声を出す前にきみの顔を見た。大きな声を出さなくていいと言うと、次の雨粒が落ちるまでの間に、そっと一声だけ聞かせてくれた。"], "100": ["朝に合う声", "草原で声を出すと、きみが続きを待ってくれた。前ならもっと大きく出そうとした音だった。今日はそのままの声で、朝が明るくなるまで歌った。"]},
    "60": {"10": ["聞こえたのはひとり", "市場の隅で、小さな「ありがとう」が聞こえた。相手はもう行ってしまったけれど、かごで星を一つ転がして、その言葉を覚えておいた。"], "30": ["指の先の落とし物", "星を二つ回していたら、一つが先に落ちた。きみが拾うと、回さなくてもよく見えるでしょう、と得意げに指先のもう一つを見せた。"], "60": ["角の足りない星", "雪の窓辺で、角が一つ足りない星を渡した。今日はやさしい言葉を見つけたわけじゃない。きみに見せたら、足りない角のことを笑わないと思った。"], "100": ["言わなくても置いていく", "朝の石の長椅子には、先に来たほうが小さな星を置く。今日は一言も交わさなかったけれど、隣に腰を下ろしたところで、かごの星が一つ回った。"]},
    "61": {"10": ["指先で分かる朝", "社の庭で土をひとつまみ崩した。じょうろを渡そうとすると、今日は水をやらない朝だと首を振った。それから、土を一緒に触って確かめさせてくれた。"], "30": ["鼻先の水やり", "鉢には一滴ずつ落とせたのに、最後の一滴は鼻に飛んだ。きみが拭くより先に、「花には内緒にして」と小さく言った。"], "60": ["鉢を抱えたまま", "雨の遺跡で割れた鉢を離せずにいた。きみが布を持ってくると、ようやく指を緩めた。花を落とさないよう、土を受けるところだけ手伝ってもらった。"], "100": ["盾のうしろに咲く", "湿原で咲いた花を持って帰ろうと思ったが、摘む前に盾を風上へ置いた。きみと見るなら、花が咲いている場所まで、何度でも歩いて来られる。"]},
    "62": {"10": ["耳の奥の引き潮", "潮だまりで耳をすましていた。貝を持ち替えたあと、「いま引いた」と小声で言う。きみがのぞく足元には、まだ水が満ちていた。"], "30": ["ふたつの波の聞き比べ", "街の水路でもう一枚の貝を拾った。二つを聞き比べるたび、ぜんぜん違うと言う。何が違うのか聞くと、「こっちは港を出る前みたい」と首をかしげた。"], "60": ["返さなくていい波", "洞窟の端へ押しやった貝は、いつも大事そうに持っているほうだった。きみが聞き終わっても、受け取る手を伸ばさなかった。もう少し持っていてほしいらしい。"], "100": ["貝を置いて泳ぐ", "朝の浜では、いつもの貝を棚のような岩に置いてから泳ぎ出す。海へ持ち帰らずに済むようになったのは、帰りにまた二人で、この場所へ来ると知っているから。"]},
    "63": {"10": ["見失った一行", "ページを行ったり来たりするたび、青い炎も少し傾いた。どこまで読んだか思い出すと、すぐには戻らず、きみが指を置いた行まで静かに近づいた。"], "30": ["隙間風のほうへ", "石の隙間から布がなびくと、炎も挑むように横へ曲がった。風がやんで急にまっすぐになり、きみが笑うと、風がないのにもう一度だけ曲がってみせた。"], "60": ["鉛筆を置く炎", "雪の窓辺で鉛筆を置いた。いつもなら続きを照らす炎が、今日は小さくなり、机の端で待った。きみが戻る先は、紙の上でなくてもよかった。"], "100": ["朝の一行目", "明るくなって紙が読めるようになっても、石の上で小さな炎がまっすぐ立っていた。照明がいるわけではない。最初の一行を読むとき、隣で待つのが好きになった。"]},
    "64": {"10": ["運河の小さな鈴", "凍った運河で背中の針が鳴った。きみが立ち止まると、この子も耳を動かした。自分からした音なのに、どこか遠くから聞こえたような顔だった。"], "30": ["背中に残った雪", "雪が一粒、つららの間に入り込んだ。首を伸ばしても見えないので、その場でくるりと回った。取ってあげると、見ていたなら早く言ってよ、と目を細めた。"], "60": ["鳴らないほど近く", "雨宿りの布に丸くなると、つららの音がだんだん小さくなった。きみの足音を聞くたび起きていた子が、すぐ隣に座る音では目を開けなくなった。"], "100": ["春の一音", "霜の残る朝、きみの影が動くのに合わせて丸い背中を伸ばした。歩き出すと、小さく一度だけ鳴る。そのあとは春の土を踏む音が、ふたつ続いた。"]},
    "65": {"10": ["動かない見張り", "欄干の石像がひとつ増えていた。前を通るたび右を向いたり左を向いたりする。本人は、ずいぶん上手に隠れているつもりだった。"], "30": ["こわい顔の稽古", "水に映る顔に向かって、何度もきばをむいていた。きみが後ろから声をかけたら、最初に出たのは、練習していない「おかえり」の顔だった。"], "60": ["降りるための翼", "頼めば高いところから先を見渡せる子が、今日は途中で引き返してきた。足を滑らせたのは一度きりなのに、そこから先は毎回、先に岩へ降りて待つ。"], "100": ["守り番の休憩", "昔の見張り台が、ここからよく見える。今日は戻る気配もなく、翼をたたんだまま隣に座っている。「ここなら、ぼくが休んでいても見ていてくれる？」"]},
    "66": {"10": ["門番は三方向", "門の前で、三つの顔がそれぞれ別の方を向いていた。きみが声をかけると、いっせいにこちらを向いた。残りの二方向を見る係は、まだ決めていなかったらしい。"], "30": ["あくびの当番", "広場で見張りと応援を分けたら、左があくびをし、真ん中が笑い、右が真顔のままきみを見た。役割分担はうまくいった、と三つとも思っている。"], "60": ["三つの寝息", "雪の宿で枕を一つ長くしたら、三つの頭がそろって眠った。一つくらい見張るつもりだったはずなのに、火の番を代わると言ったきみの声は、よく聞こえていたらしい。"], "100": ["最後に起きる子", "海辺の朝、呼ぶと二つの顔がすぐ笑い、最後の一つは少し遅れて目を開けた。急がなくていいと言うと、先に起きた二つが、そろってその子を待っていた。"]},
    "67": {"10": ["橋を渡りきるまで", "橋の向こうから旅の話が聞こえた。灯りを下げてじっと聞いていたが、話が途中で切れると、先を聞きたそうに橋を一歩だけ渡った。"], "30": ["火のほうが先に笑う", "広場で面白い話を思い出すと、手の中の火が先に跳ねた。まだ最後まで話していない、と火をおさえるうちに、自分でも笑いだした。"], "60": ["結末のない話", "雨宿りの夜、途中までしか覚えていない話を初めて聞かせてくれた。きみが続きを考え始めると、思い出せなかったふりはやめて、灯りを近づけた。"], "100": ["秋の分だけ聞かせて", "果樹園では、面白かった順に話すのをやめた。まずきみが話し、話が途切れたら向こうが秋を一つ思い出す。灯りが消えるまで、どちらも次の番を急がない。"]},
    "68": {"10": ["板のすきまの一粒", "倉の板に、一粒だけ引っかかっていた。通り過ぎようとしたきみを呼んで、杖の先では届かない場所があると教えてくれた。"], "30": ["端のほうの列", "台所で米を一列に集め、端の一粒だけ横を向いているのに気づいた。直してからきみを見ると、また横を向けた。どちらが早く見つけるか、いつのまにか遊びになった。"], "60": ["ほどけた俵", "雨粒が落ちてくる前に、俵の縄をずっと握っていた。誰にも知らせず直すつもりだったが、隣に来たきみには、ほどけた端を黙って持っていてもらった。"], "100": ["道がきれいになった理由", "朝の畦道で、最後の一粒を拾った。誰かが気づきそうもない仕事だったのに、振り返ると二人で拾った長さだけ道がきれいだった。きみと同じところを見て、胸を張った。"]},
    "69": {"10": ["一息ぶんの丸", "潮が引いた洞窟で、息を吐くと、小さな泡が一つ返ってきた。丸さを見せたいようで、タツノコは泡が光の中に入るまで、目を離さなかった。"], "30": ["まがった泡", "桟橋の下で、丸になるはずの泡が横に伸びた。次は成功させるのかと思ったら、きみが笑った形を、わざともう一度つくろうとしていた。"], "60": ["波の下の深呼吸", "うねりが強い夜は、海藻に尾を巻いていた。泡を急いで出すのをやめたのは、少し離れたところで、きみが同じように息を整えているのが見えたからだ。"], "100": ["二つとも海に返す", "朝の海に泡を二つ浮かべる。どちらがきれいかを見張っていた頃と違い、今日は二つとも浮いた時点で満足して、きみのほうを振り返った。"]},
    "70": {"10": ["消しゴムの重さ", "机の縁まで消しゴムを押して、「これくらいなら」とこちらを見た。受け取る手を出すと、もう一押しした。やっぱり最後まで運んだことにしたいらしい。"], "30": ["糸巻きが逃げる", "石畳で糸巻きを坂の上まで押した。手を離した途端に戻ってきて、二人の足の間で止まった。どちらが先に苦笑いしたのか、マンモスにはきっと分かっていた。"], "60": ["手袋の隣で休む", "雪の宿で、荷物より先に空いた手袋へ鼻を寄せた。小さな荷物ならいつでも運ぶ子が、今日は先に鼻を休めて、きみが席に着くまで目を細めていた。"], "100": ["軽いほうの荷物", "草原へ出る前に、荷を半分に分けた。大きい方を運ぶのが夢だと言っていた子は、今日はきみが手を振れるよう、軽い方から先に自分で持った。"]},
    "71": {"10": ["道しるべに一本", "目印の石に小枝を一本置いた。「通った道を忘れないように」と言うのに、石ではなく、きみが向かった方をじっと見ていた。"], "30": ["曲がっても効く", "まっすぐ並べた枝が一本だけ曲がった。直そうとして、両端とも列に入らないのに気づく。きみが見ている前で、「こっちのほうが効きそうだ」と横向きに置いた。"], "60": ["もう一本は預ける", "雪の社で、いつも自分で持っていた予備の枝を近くへ押した。おまじないはひとりでかけるものだと思っていたらしい。隣に枝を置くと、ようやく肩の羽が下りた。"], "100": ["二本のある帰り道", "砂原を戻ると、前に置いた枝が、一本だけ石に残っていた。新しい一本を並べながら、今度は効いたかどうかを聞かなかった。また二人でここに戻ってこられた。"]},
    "72": {"10": ["殻の見分け方", "拾った殻を見比べ、欠けていない木の実を前足で抱いた。「こっちは昨日の」と言いたげだった。違いは分からなかったけれど、教える顔だけは得意そうだった。"], "30": ["二つある覚え方", "本に書いてあった印の横へ、木の実を二つ置いた。どちらを先に置いたか聞くと、もう一度ゆっくり並べ直す。自分の覚え方を見せるのは、案外楽しいらしい。"], "60": ["割れても取ってある", "雨宿りで、捨てずにいた割れた殻を見せた。忘れ物は少ないけれど、なくした実が一つある。殻の続きに何があったか、今日はきみに聞いてみた。"], "100": ["ふたりぶんの木の実", "頂の石に、大きさの違う木の実を二つ置いた。片方はきみが昨日覚えたこと、もう片方は自分が今日覚えたこと。帰ったら、どちらから話すかはまだ決めていない。"]},
    "73": {"10": ["石に残る一歩", "古い道のくぼみに、新しい靴跡が重なった。杖をついたまま、ハニワの顔がほんの少し動く。急いでいたきみを、そこからずっと見送っていた。"], "30": ["盾と鍋のふた", "市で転がってきた鍋のふたが、盾と同じ渦を描いていた。黙って見比べてから、ふたの持ち主に返す役をきみに任せ、自分の盾を抱き直した。"], "60": ["欠片ひとつぶんの昔", "雨の日に小さな焼き物の欠片を見せてくれた。誰が使っていたかは話さなかったけれど、きみが触れても、手を引っ込めなかった。"], "100": ["あとから来る足跡", "朝の道で、先に着いたきみの跡が見えた。ハニワは急がず、一歩ずつ隣へ跡を重ねる。その歩幅でも待っていてくれると、もう知っている。"]},
    "74": {"10": ["水面のひと呼吸", "問いを口にすると、仙人は水面を見た。答えを探していると思ったが、波紋が消える前から、きみが言い足すのを待っていた。"], "30": ["逆さまの印", "草図を逆さに持ったまま、得意げに石板を読んでいた。きみがそっと回すと、ひげの下から「そちらも試したところじゃ」と聞こえた。"], "60": ["答えのない夜", "珠の光が消えかけた夜、初めて「わしにも分からん」と言った。そう言ってから、昼よりも楽そうな顔で隣に座っていた。"], "100": ["問いをひとつ置いていく", "今日は仙人のほうから、まだ答えのない問いを持ってきた。石を一つずつ投げ、次の波紋が重なるところまで黙って眺めた。"]},
    "75": {"10": ["最後ののみ", "遅く戻ると、棚の一番上に、最後ののみをしまうところだった。眠そうなのに振り返り、きみが戸を閉める音を聞いてから、灯りを落とした。"], "30": ["工具箱から枕", "旅籠で工具箱を開けたら、よく畳んだ枕が出てきた。きみが笑うと「寝床を整える道具じゃ」と言って、何食わぬ顔で取り出した。"], "60": ["留め金は明日", "山小屋で、工具箱の留め金を閉め忘れた。気づいたのに立ち上がらず、「もう一晩くらい、預けておける」と、きみの隣で目を閉じた。"], "100": ["波の音で寝床をつくる", "夜明け前の浜辺に、敷物を二つ並べた。きみのほうは少し奥に引いてある。何度か同じ場所で眠るうち、波の音が遠い方がよく眠れると覚えたらしい。"]},
    "76": {"10": ["桟橋の下の観察会", "桟橋の柱から泡が出るたび、眼鏡が水面すれすれまで上がってくる。話しかけると、まず「今の泡、きみにも見えた？」と聞かれた。"], "30": ["貝とにらめっこ", "貝殻の筋を数え終わるまで帰らないつもりだった。けれど途中から、閉じた貝にどちらが先に飽きるか、真剣に競っていた。"], "60": ["説明の途中で", "泡の渦をつくって見せたあと、説明が一語も続かなかった。うまくできたのがうれしくて、博士のほうが先に笑いだしてしまったからだ。"], "100": ["帰ってくる舟", "小さな葉の舟を、波がきみの側に運ぶ場所から押し出す。拾って返すとまた押す。二人でなら何度でも面白いことについて、博士はとうとう説明しなかった。"]},
    "77": {"10": ["石垣の向こうの耳", "冷たい風の日、石垣の向こうから耳が一本のぞいた。呼ぶともう一本が立ち、顔が出てきたのは、そのあとだった。"], "30": ["かばんの秋", "市場の帰り道、かばんから葉っぱが一枚逃げた。追いかけて拾いなおしたのは、寝床に入れると一番いい音がする葉だったから。"], "60": ["首巻きの端っこ", "雪山の避難小屋で、首巻きの端をきみの寝る場所まで引っぱった。自分の首が少し寒くなっても、端を戻さず、片耳だけ倒して眠った。"], "100": ["葉っぱの寝床がふたつ", "風が止んだ朝にも、寝床には空いたくぼみが一つある。きみが帰ってくると、目を開けるより先に、前足でそちらの葉をならす。"]},
    "78": {"10": ["戸を開ける前から", "靴音が近づくと、戸を開ける前から、かたかた鳴った。きみの顔を見てからは、その音がしっぽの先まで伝わった。"], "30": ["見せるだけの一本", "旅籠の敷物に、拾った骨を一本置いた。渡してくれるのかと手を出すと、鼻先で少しだけ自分へ戻した。今日は、いい拾い物をしたことを見せたかったらしい。"], "60": ["鳴らないほど眠い", "雨宿りで伏せると、きみが座っても骨は鳴らなかった。大好きな一本を前足の間に残したまま、見張る目も、うれしくて動くしっぽも休んでいた。"], "100": ["置いていける場所", "浜辺の石に、あの一本をそっと置いた。見せるとすぐ持ち帰っていた子が、今日は空いた口で風を嗅いだ。また二人でここへ戻れると知って、先に歩き出した。"]},
    "79": {"10": ["水に足を置くところ", "湿原で、足の先が水に触れた場所だけが少しくぼんだ。きみの影が水に入ると、進むのをやめて、どちらの揺れが先に届くか待った。"], "30": ["大きくなったひと波", "水路を急いで渡りかけて、思ったより大きな波をつくった。戻ってやり直す前に、きみにそれがどこまで届いたか見てもらった。"], "60": ["葉の上で待ってから", "雨が小降りになると、葉の上で足を畳んだ。揺れが残っているうちは、一歩も進まなかった。きみの映った顔がはっきりした頃、ようやく足が一つ伸びた。"], "100": ["ふたりの波が消えたら", "湖で、少し先へ出ようとしてまた止まった。自分の波が消えたからもう行ける、ではなく、きみの波も消えたところが、今朝の一歩目だった。"]},
    "80": {"10": ["ペン先のひと灯り", "ペンを持ち直すと、小さい光が机を横切った。手の影が邪魔にならないところまで、ランタンは二歩かけて移動してくれた。"], "30": ["星を見るために", "観測台で顔を上げると、まぶしくないよう目を細めた。足元の鍵だけがぴかっと光る。今ので落とし物も探せる、と気づいて、目をそっと開き直した。"], "60": ["眠れる明るさ", "山の小屋で目を閉じると、光がだんだん細くなった。消えるまで待っていたけれど、少しだけ残る。きみの休みを見守るには、それ以上いらなかったらしい。"], "100": ["朝の光と同じ机", "砂原の朝、もう紙は読める明るさだった。それでもランタンは、きみが書き始めるまで机にいた。うっかり濡れた紙が乾くところを、最後まで一緒に見たかった。"]},
    "81": {"10": ["雪に残る二列", "道が合っているか確かめるたび、振り返るのだと思っていた。よく見ると、見ているのは道より、きみの足跡のほうだった。"], "30": ["羅針盤の曇り", "進む方角を示すはずの飾りが、息で真っ白になった。「もう一回」と顔を寄せたけれど、方角を知りたかったわけではなさそうだ。"], "60": ["鏡の底の雷", "遠くで雷が鳴ると、いつも先頭を行く子が、きみの肩の高さまで頭を下ろした。先へ進めるようになるまで、二人で白い息を数えた。"], "100": ["風下のひと席", "峠ごとに休む場所が少しずつ変わった。最後には、この子が風上に立つ場所で休むようになった。きみが立ち上がるまで、いつも前脚を動かさない。"]},
    "82": {"10": ["港の二択", "港で貝と串焼きを一つずつ持って見せた。どちらを選ぶか聞く前に、いい匂いがして、本人の目が先に串焼きの方へ向いた。"], "30": ["真珠だけは濡らさない", "波に揺られて、足も尾も水にまかせた。持っていた手だけしっかり上げている。きみが真珠を見終わるまでは、濡らしたくなかったらしい。"], "60": ["いちど、まっすぐ座る", "水路の雨を見ていたシードラが、貝も串も置いて背を伸ばした。話したことは短かった。「次に波が高くなっても、一緒なら渡ってみたい」"], "100": ["朝まで預ける貝", "静かな浜で、閉じた貝をきみに手渡した。真珠を見せるために開くのかと思ったら、今日はそのまま持って帰っていいと言う。次に波が揺らしてくれる朝まで。"]},
    "83": {"10": ["曲がり枝の選別", "きみが拾った枝を、ずいぶん長いこと転がしていた。曲がっているところが気に入ったらしい。いちばん水が漏れる隙間に、ぴったりだった。"], "30": ["きみの長さ、ぼくの長さ", "目印を一つ置くたび、前歯をこつんと鳴らす。三つ目だけ鳴らさなかったので聞いてみたら、間違えたときは数を忘れたふりをするらしい。"], "60": ["水面の相方", "いつもなら自分で岸まで運ぶのに、今日は途中で丸太を離した。流されたと思った瞬間、きみの手が届くところへ、ゆっくり先端が回ってきた。"], "100": ["二つの手すり", "低い手すりには前歯の跡。高い手すりには、きみがいつも置く手の跡。水の流れを変える仕事のはずが、二人が立ち止まる場所までできた。"]},
    "84": {"10": ["門より先の一問", "旅人を見つけると、門を通る前に巻物をひらいた。難しそうな顔をするきみを見て、問題を読み終わらないうちに、最初のヒントを足した。"], "30": ["口をふさいだヒント", "今度は待つと言って、前足で口を押さえた。それでも答えに近づくたび耳が動くので、きみには、あとどれくらいか分かってしまった。"], "60": ["分からなくても座る", "雨宿りでは、きみの出した問題に答えられなかった。巻物を閉じて「降参」と言ったあとも、どこが難しかったか、並んで話した。"], "100": ["問題を持ってくる番", "砂原の夜、きみが巻物を石に置くと、いつも出題する側だった子が、先に身を乗り出した。「今日は待って。ヒントを聞かずに、もう少し考えたい」"]},
    "85": {"10": ["直ったかごの横で", "花畑で、ほどけたかごを直した。誰も見ていないと思ったのに、取っ手のすぐ横で、小さなおなかが光っていた。"], "30": ["どこが光ってる？", "市場で光っていると教えると、宙でいっしょうけんめい体をひねった。反対側から見てあげると言ったら、ようやく安心してまっすぐ飛んだ。"], "60": ["鏡の中のぴかぴか", "山小屋の鏡で、初めて自分の光が見えた。いつも人のいいところを見つける子が、今日は照れて目を伏せた。「きみが教えてくれたときも、こんな色だった？」"], "100": ["光る前に分かった", "丘の長椅子で、きみがそっと席を譲るのを見た。まだ光ったことは伝えていないのに、目が合って二人とも笑った。次の光を待つのも、もう二人でできる。"]},
    "86": {"10": ["話の輪にひと音", "市場で話が途切れたとき、ひょうたんがぽんと鳴った。きみが振り返ると、タヌキは叩いた手を残したまま、隣に座ってもいいかと目で聞いた。"], "30": ["今日の中身", "傾けたひょうたんから木の実が三つ落ちた。驚いて一つずつ拾い直し、三つ目をきみに渡す。「今日入っていたのは、これだけだったことにしよう」"], "60": ["音をしまって", "山の小屋で、ひょうたんを初めて膝から下ろした。何も鳴らさないと気まずいかと思ったけれど、雨と靴を脱ぐ音だけで、もう十分だった。"], "100": ["真ん中のひょうたん", "湖に座ると、ひょうたんを二人の真ん中まで滑らせた。次にぽんと鳴らすのは、きみでもタヌキでもいい。今日は、そこに置いてあるだけで話が始まった。"]},
    "87": {"10": ["試しのひづめ", "坂を見上げ、前足だけ石に乗せた。すぐ登らなかったのは、そこが揺れるか、きみのほうからも見てほしかったからだ。"], "30": ["ここから先は行き止まり", "得意げに上がった段には、次の足場がなかった。遠回りを提案すると、耳を少し倒して振り返り、「もう景色は見たし」と笑った。"], "60": ["雪を落とす手", "かたまった雪がひづめに挟まった。自分で何とかする子が、今日は足を置いて、きみが雪を払い終えるまで、鈴一つ鳴らさずに待った。"], "100": ["遠回りが見える頂", "海の見える頂では、いちばん先に遠回りした道を教えてくれた。そこが見えなくなるまで二人で立っていた。着いた場所より、どこを通ったかの方が、話は長くなった。"]},
    "88": {"10": ["石段の一段目", "まだ参道の下にいるのに、石段からひと声聞こえた。ほかの足音には動かなかった耳が、きみの靴がもう一段上がるたび、小さく揺れた。"], "30": ["鈴に負けた声", "関所で勇ましく鳴いたつもりが、胸の鈴のほうがよく響いた。もう一度鳴いてみるかと思ったら、きみの足音までもう聞き分けていた。"], "60": ["眠っていても分かる", "雪の日は、軒下に毛布を一枚敷いた。靴音に片耳は上がったけれど、あごは前足から離れなかった。起きて確かめるまでもないくらい、よく知っている音だった。"], "100": ["門より先におかえり", "浜の門で待っていたのに、今日は足音が聞こえると門の外まで走った。場所を守るのも大事だけれど、きみにはもう少し早く、おかえりを言いたかった。"]},
    "89": {"10": ["流れないように、ひと巻き", "湖でかごが流れそうになると、尾をひと巻きした。引き寄せるより先に、きみの顔を見た。これくらいなら、壊さず守れるか聞きたかったらしい。"], "30": ["ぎゅっとしすぎた", "広場の座布団を囲んだら、端にあった紙が飛んだ。びっくりしてすぐほどいたあと、今度は紙一枚ぶんだけ隙間を残して、きみに確認してもらった。"], "60": ["開けておく輪", "川辺の雨宿りで、尾を巻く途中で止めた。きみの手が近づくと、輪を閉じずに少し広げた。そばにいてほしくても、入るかは選んでほしいらしい。"], "100": ["風だけを囲う", "朝の風は冷たかった。二つの座布団の外側に、ゆるく尾を伸ばす。守りたいものを囲う練習を続けた子は、今日は二人のあいだに何も巻かなかった。"]},
    "90": {"10": ["川石で腕ならし", "川べりで石を持ち上げ、きみが振り向くまでそのままでいた。見ていたよと言うと、ようやく得意顔をやめて、どっちの石が重かったか教えてくれた。"], "30": ["はちまきも泳ぐ", "訓練場で、泳ぎ出すより先にはちまきの端が水に浮いた。流れていく端をつかまえようと首を回して、結局きみに結び直してもらった。"], "60": ["浮かんでいていい", "雨の泉で疲れたときは、いつも誰にも見せずに潜る。今日はきみのそばで腹を空に向けた。何も競わず浮かんでいるのも、案外上手だった。"], "100": ["同じ速さの水音", "朝の入り江では、先に着ける場所がいくつもあった。それでも隣で水をかく音が続く速さを選んだ。いつもの折り返しを過ぎても、まだ帰る合図は出さなかった。"]},
    "91": {"10": ["最後まで空いていた席", "広場の演台から、ひとつだけ空いた席を何度も見た。遅れてきたきみが座ると、「では、まだ話していなかった人から」と、集まりを始め直した。"], "30": ["しまい忘れた閉会", "みんなが帰ったあと、敷物の下から閉会の鈴が出てきた。「話が長かった理由にできるかな」ときみに聞いて、先に自分で笑った。"], "60": ["答える前に聞く", "雨宿りで何か言いかけた。でも、きみが言葉を探していると気づいて、口を閉じた。いつも終わりに頼まれるまとめの言葉も、その日は用意しなかった。"], "100": ["演台から遠い席", "朝の集まりでは、演台を通り過ぎて、いちばん静かな席へ歩いた。誰が最後に話すかを決める代わりに、きみの隣で、最初の声が聞こえるのを待った。"]},
    "92": {"10": ["二つの花道", "湿原の花が二手に分かれるところで、どちらにも少しずつ飛んでみた。きみが靴を止めると、初めて花ではなく、そのつま先の向きを見た。"], "30": ["風が決めた寄り道", "屋根の上で、向こうに飛ぶ花びらを追いかけかけた。でもつかまっていた花も風に揺れている。しばらくして、揺れるたびきみの方へ近づくのが可笑しくなった。"], "60": ["飛ばなくていい夜", "雨のひさしに入ってから、翼を閉じるまでに長くかかった。隣に置かれた手袋にはもう雨がついていない。それを見て、ようやく今夜は決めなくていいと分かったらしい。"], "100": ["朝を選ぶ場所", "海辺で何度か迷うのかと思ったら、すぐ欄干に降りた。次に飛ぶ方向は、まだ決まっていない。どこでひと休みするかなら、もう迷わない。"]},
    "93": {"10": ["つく前の電球", "まだ光らない電球を台の上で転がした。きみがのぞくと、「あと一つだけ確かめたら」と言う。その一つを、すぐ隣で一緒に見てほしかったらしい。"], "30": ["正しくない車輪", "曲がった車輪をはめると、風向計が一周だけ大げさに揺れた。直す前に二人で見て、もう一回だけ、このまま風を当てた。"], "60": ["こわれたほうの箱", "うまくいった部品の箱は、きみに何度も見せた。雨の夜に開けたのは、途中で割れた部品ばかりの箱。その中から、次に直したいものを二人で一つ選んだ。"], "100": ["よく晴れた再出発", "高原の風で、曲がった車輪が静かに回った。「新しいのができた」ではなく、「前のやつが動いた」と言った。きみには、どの箱に入っていた部品か、もう説明しなくてよかった。"]},
    "94": {"10": ["聞こえないほうの足音", "月に照らされた堤を歩くと、きみの足音だけが聞こえた。白虎がすぐ隣にいると分かったのは、同じところで振り返ったからだった。"], "30": ["水に浮かぶ額の月", "水たまりの月へ前足を伸ばし、波紋が広がるまでじっと見た。きみに見られたと知ると、今度は空の月も、わざわざ見比べていた。"], "60": ["窓の外だけ見ている", "雪の日、道を決められずにいたら、白虎は急かさずに窓辺で伏せた。そのうち窓も見なくなって、首飾りが鳴らないほど静かにそばで眠った。"], "100": ["夜が明ける前の空席", "丘で足を止めると、白虎も空を見上げた。先へ行ける夜なのに、隣に一人ぶん空けて、きみが座るのか歩くのか、自分で決めるまで待っていた。"]},
    "95": {"10": ["曲がり角の匂い", "峡谷を先に駆けていったあと、曲がる手前で振り返った。足跡を追わせたいようにも見えたけれど、尻尾は、きみにも風の匂いを確かめてほしい方を向いていた。"], "30": ["翼に乗った秋", "果樹園で急に止まった。翼に残った葉をきみが教えると、自分から揺すって落とす代わりに、どの木の葉か見えるように片翼を差し出した。"], "60": ["翼も足も休ませて", "峠の雨で立ち止まると、背中の翼がようやく下りた。「もう少し走れる」と言わずに石へ胸を預けたので、今日はきみも隣で休んだ。"], "100": ["歩く日の風", "海辺の道を駆け抜けられる朝だった。それでも隣をゆっくり歩く。いつも走る高さでは分からなかった潮の匂いを、きみと同じところで覚えた。"]},
    "96": {"10": ["一秒遅れの挨拶", "時計屋の窓辺で、秒針が進むたびに耳が揺れた。きみが声をかけたときだけ、自分で数えるのをやめて振り返った。"], "30": ["止まった時計と砂", "砂原の宿で、時計だけが止まった。動いている砂時計と何度か見比べ、きみにだけ「止まったほうが長く休めそうだね」と笑った。"], "60": ["数えない雨宿り", "遺跡で降り出した雨を、今日は計らなかった。時計のふたを閉じたまま、きみが話し終えたあとも、しばらくその場にいた。"], "100": ["針に残した一分", "朝の港でふたを開け、きみが来たときの針を覚えた。その一分で何ができたかは書かない。ただ二人で見た朝として、古い時計に残した。"]},
    "97": {"10": ["雨の来ない幅", "湿原で雨が降ると、甲羅を少し傾けた。きみが下へ入りやすいように角度を変えたらしい。雨粒が当たる音は、入ってから急に遠くなった。"], "30": ["枝を気にする相方", "日なたでヘビが葉先をのぞくたび、甲羅まで少し動いた。動かないつもりだった玄武も、きみと目が合うと観念して、枝をよく見せた。"], "60": ["ふたりとも首を下ろす", "風が小屋を揺らした夜、先にヘビが甲羅にあごを置いた。玄武もそれを見て首を下ろす。きみが見張ると言うまで、二人とも起きているつもりだったらしい。"], "100": ["晴れていてもここ", "朝の湖では隠れる雨もなかった。それでも甲羅の隣をひとりぶん空けた。晴れた日に座ってもいい場所だと、もう二人とも知っている。"]},
    "98": {"10": ["灰の下の温もり", "谷の石に火が消えていた。飛び立ちかけた羽をたたみ、まだ温かいところを、きみにくちばしで示した。"], "30": ["羽に乗った灰", "窯の上で羽を整えたら、一枚だけ灰がついた。きみが笑うまで気づかず、気づいてからは、笑っている間だけそのままにした。"], "60": ["光らない羽で休む", "雨の夜、羽が光らなくなっても、飛んで隠れなかった。きみが布を敷くと、傷んだ羽もきれいな羽も、同じようにたたんで休んだ。"], "100": ["もう一度の朝", "頂で朝日を待つあいだ、前に休んだ石を何度も振り返った。飛べたことを見せたいのではない。今日は、飛ぶ前の顔も知っているきみに気づいてほしかった。"]},
    "99": {"10": ["パンくず三つぶん", "台所の隅でパンくずを三つ数えた。一つずつ何がよかったか聞くと、最後の一つは、きみが聞いてくれたことにした。"], "30": ["しっぽで四つ目", "屋根の上で数えきれないと、しっぽまで番に入れた。曲がった先で小石を抱えるのは難しくて、四つ目から先を二人で数えた。"], "60": ["今日は一つだけ", "雪の宿で、いいことを思い出すより先に湯気を見ていた。「一つもない日は？」と聞いたあと、きみが隣に座ったので、前足を一本だけ折った。"], "100": ["数えずに取っておく", "草原の長椅子に、持ってきた小石をひとまとめに置いた。何個あるか聞いても、今日は答えない。どれの話から始めても、きみが笑ってくれるから。"]},
    "100": {"10": ["海の色とひとしずく", "潮が引くと、体に淡い桃色が一滴だけ見えた。海の色に戻るかと思っていたら、きみが近づいたときだけ、一度明るくなった。"], "30": ["石畳の黄色", "広場で覗き込んだ水の色と、おなかの色が少し違った。きみが笑うたびに確かめて、ついには、水がなくても同じ色を出せるようになった。"], "60": ["雨のぶんのむらさき", "嵐で暗くなると、ひとつだけ濃い色が残った。隠そうとせず、敷物の端まで近づいてきた。きみが先に名前をつけるのを待っていたらしい。"], "100": ["見たことのある虹", "頂の朝、いくつもの色が一つの弧になった。色の名は全部分からない。でも、最初の桃色にだけは、二人とも同じ場所で会った日のことを覚えていた。"]}
  };
  const memoryNumbers = new Map(O.OTOMON_MASTER.map(o => {
    const match = /pet_(\d{3})\.webp$/.exec(o.image?.large || '');
    return [o.id, match ? match[1] : ''];
  }));
  function getBondMemory(id, min) {
    const number = memoryNumbers.get(id);
    const entry = BOND_MEMORIES[Number(number)]?.[min];
    return entry && { title: entry[0], story: entry[1], src: 'assets/otomon/bond/' + number + '-' + min + '.webp' };
  }
  function appendBondMemories(body, id, bond) {
    const tiers = O.BOND_TIERS.filter(tier => getBondMemory(id, tier.min));
    if (!tiers.length) return;
    const section = document.createElement('section');
    section.className = 'od-memories';
    const heading = document.createElement('h3');
    heading.className = 'otomon-section-title';
    heading.textContent = 'ふたりの旅の記憶（' + tiers.filter(tier => bond >= tier.min).length + ' / ' + tiers.length + '）';
    section.append(heading);
    for (const tier of tiers) {
      const memory = getBondMemory(id, tier.min);
      if (bond < tier.min) {
        const locked = document.createElement('p');
        locked.className = 'od-memory-locked';
        locked.textContent = '🔒 絆 ' + tier.min + ' · ' + tier.name;
        section.append(locked);
        continue;
      }
      const card = document.createElement('details');
      card.className = 'od-memory';
      const label = document.createElement('summary');
      label.textContent = '絆 ' + tier.min + ' · ' + memory.title;
      const picture = document.createElement('img');
      picture.alt = memory.title;
      picture.width = 768;
      picture.height = 1152;
      const story = document.createElement('p');
      story.textContent = memory.story;
      card.append(label, picture, story);
      card.addEventListener('toggle', () => {
        if (card.open && !picture.hasAttribute('src')) picture.src = memory.src;
      });
      section.append(card);
    }
    body.append(section);
  }

  function renderDetailView(body, id) {
    const o   = O.OTOMON_MASTER.find(x => x.id === id);
    const rec = O.getDiscovered().find(x => x.id === id);
    if (!o || !rec) { _detailId = null; return renderPanel(); }   // データが無い＝一覧へ戻す

    const bond = rec.bond || 0;
    const t    = O.bondTier(bond);
    const pct  = t.next ? Math.round(((bond - t.min) / (t.next.min - t.min)) * 100) : 100;
    const bondLabel = t.next ? ('bond ' + bond + ' / ' + t.next.min) : ('bond ' + bond + '（MAX）');
    const col  = RARITY_COLOR[o.rarity] || 'var(--text-dim)';
    const attr = (O.ATTRIBUTES && O.ATTRIBUTES[o.attribute]) || '';

    const tags = '<span style="color:' + col + '">' + o.rarity + '</span>' +
      (attr   ? '<span class="od-sep">・</span>' + attr   : '') +
      (o.role ? '<span class="od-sep">・</span>' + o.role : '');

    // 記録：この子と積み上げてきたもの
    const rows = [];
    const met = fmtMetDate(rec.firstMetAt);
    if (met) rows.push(['出会った日', met]);
    rows.push(['一緒に過ごした日数', (rec.metDays || 0) + '日']);
    rows.push(['一緒に学習した時間', (rec.totalMins || 0) + '分']);
    if (liveStreak(rec) >= 2) rows.push(['連続ふれあい', '🔥 ' + liveStreak(rec) + '日']);
    const rowsHtml = rows.map(r =>
      '<div class="od-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('');

    // 覚えたセリフ：いまの段階までを公開。先の段階は「？？？」（先取りさせない）
    const lines = BUDDY_LINES[o.id] || {};
    const tiers = (O.BOND_TIERS || []).filter(x => lines[x.name]);
    const gotN  = tiers.filter(x => bond >= x.min).length;
    const linesHtml = tiers.map(x => (bond >= x.min)
      ? '<li class="od-line got">' + x.face + '「' + lines[x.name] + '」</li>'
      : '<li class="od-line yet">🔒 ？？？（「' + x.name + '」で解放）</li>').join('');

    const isActive = (O.getActiveOtomon() || {}).id === o.id;

    body.innerHTML =
      '<button class="otomon-back" id="otomon-detail-back">← 図鑑にもどる</button>' +
      '<div class="od-head">' +
        '<div class="od-face">' + otomonFace(o, 'medium') + '</div>' +
        '<div class="od-name">' + o.name + '</div>' +
        '<div class="od-tags">' + tags + '</div>' +
      '</div>' +
      '<div class="od-block">' +
        '<div class="od-tier">' + t.face + ' ' + t.name + '</div>' +
        '<div class="otomon-gauge"><div class="otomon-gauge-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="od-bondval">' + bondLabel + '</div>' +
      '</div>' +
      ((o.flavorText || o.description) ?
        '<div class="od-block">' +
          (o.flavorText  ? '<div class="od-flavor">「' + o.flavorText + '」</div>' : '') +
          (o.description ? '<div class="od-desc">' + o.description + '</div>' : '') +
        '</div>' : '') +
      '<div class="od-block">' + rowsHtml + '</div>' +
      (tiers.length ?
        '<div class="otomon-section-title">💬 覚えたセリフ（' + gotN + ' / ' + tiers.length + '）</div>' +
        '<div class="od-block"><ul class="od-lines">' + linesHtml + '</ul></div>' : '') +
      (isActive
        ? '<div class="od-active-tag">💛 いまのお供です</div>' +
          (O.isTouchedToday()
            ? '<div class="od-touch-done">🤝 今日はふれあい済み</div>'
            : '<button class="od-touch-btn" id="od-touch-btn">🤝 ふれあう</button>')
        : '<button class="od-set-btn" id="od-set-btn">🤝 お供にする</button>');

    appendBondMemories(body, id, bond);
    document.getElementById('otomon-detail-back')
      .addEventListener('click', () => { _detailId = null; renderPanel(); });
    const setBtn = document.getElementById('od-set-btn');
    if (setBtn) setBtn.addEventListener('click', () => {
      if (O.setActive(o.id)) { showNudge(o.emoji || '🤝', o.name + 'をお供にしたよ！'); renderPanel(); }
    });
    // ふれあうはお供の子だけ（touchActiveOtomon は active に対して働くため）
    const touchBtn = document.getElementById('od-touch-btn');
    if (touchBtn) touchBtn.addEventListener('click', () => { O.touchActiveOtomon(); renderPanel(); });
  }

  // ── 描画：ホームのオトモンクエストカード（進行中のクエスト）──
  const AUTO_KINDS = ['study_5min','read_aloud','review','focus_5min','one_pomodoro','just_start'];
  function renderQuestCard() {
    const card = document.getElementById('otomon-quest-card');
    if (!card) return;
    const q = O.getActiveQuest();
    if (!q || q.done) { card.style.display = 'none'; return; }
    card.style.display = '';
    const egg = O.getEgg(q.eggUid);
    const def = egg ? O.EGG_MASTER.find(x => x.id === egg.eggId) : null;
    const item = O.WAKE_ITEM_MASTER.find(w => w.id === q.itemId) || {};
    const auto = AUTO_KINDS.indexOf(q.kind) !== -1;
    const remain = egg ? Math.max(1, egg.goal - egg.gauge) : 1;
    document.getElementById('otomon-quest-body').innerHTML =
      '<div class="otomon-egg-sub" style="margin-bottom:5px;">👇 この行動を現実でやってみよう</div>' +
      '<div class="oq-text">' + q.text + '</div>' +
      (egg && def ? '<div class="otomon-egg-sub">' + (item.emoji || '') + ' ' + (item.name || '') +
              ' →「' + def.name + '」 孵化ゲージ ' + egg.gauge + ' / ' + egg.goal +
              '　<b style="color:var(--gold)">あと ' + remain + ' 回で誕生</b></div>' : '') +
      '<button class="oc-open-btn" id="oq-done-btn" style="margin-top:10px;">✅ できた！（ゲージ +1）</button>' +
      (auto ? '<div class="otomon-egg-sub" style="margin-top:8px;">（5分の集中を終えると自動でも達成されます）</div>' : '');
    document.getElementById('oq-done-btn').addEventListener('click', doComplete);
  }
  function doComplete() { O.completeActiveQuest(); }   // 誕生は setOnHatch(showBirth) が処理

  // ── ホームのお供カードを注入（常設枠の最上段）──
  function injectBuddyCard() {
    if (document.getElementById('otomon-buddy-card')) return;
    const card = document.createElement('div');
    card.className = 'glass';
    // 「きょう」層の常設枠へ注入する（どのタブでも見える設計）
    card.id = 'otomon-buddy-card';
    card.style.display = 'none';
    card.innerHTML = '<div class="quest-header">🤝 お供オトモン</div><div id="otomon-buddy-card-body"></div>';
    const holder = document.getElementById('layer-today-always');
    const anchor = document.getElementById('daily-quest-card');
    if (holder) holder.prepend(card);
    else if (anchor) anchor.insertAdjacentElement('afterend', card);
    else (document.querySelector('main') || document.body).appendChild(card);
  }

  // 連続ふれあいバッジ（streak≥2のときだけ「🔥 N日連続」。共通データ）
  // 最後に会ったのが今日か昨日のときだけ「続いている」。それより前なら途切れている
  // （保存値の streak は次にふれあった日に1へ戻るので、表示側で古い数字を出さない）
  // ⚠ ここは2つ目のIIFE（UI層）。yesterdayKey は1つ目（データ層）の中にしか無く、
  //   ここからは見えない（guild-219〜220 で起動不能になった）。
  //   グローバルの todayKey（core.js）は日付変化の通知という副作用を持つので使わず、自前で作る
  function liveStreak(rec) {
    if (!rec || !rec.streak) return 0;
    const k = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const t = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    return (rec.lastSeen === k(t) || rec.lastSeen === k(y)) ? rec.streak : 0;
  }
  function streakBadge(rec) {
    const s = liveStreak(rec);
    return s >= 2 ? '<div class="otomon-buddy-meta">🔥 ' + s + '日連続</div>' : '';
  }

  // ── 描画：ホームのお供カード（お供がいる時だけ表示。図鑑と同じ共通データ）──
  function renderHomeBuddyCard() {
    const card = document.getElementById('otomon-buddy-card');
    if (!card) return;
    const head = card.querySelector('.quest-header');
    const o = O.getActiveOtomon();
    if (!o) {
      // お供なし。発見済み≥1体のときだけオンボーディング（選べる子がいる時だけ案内）
      const owned = O.getDiscovered().length;
      if (owned < 1) { card.style.display = 'none'; return; }  // 発見済み0体 → 非表示
      card.style.display = '';
      if (head) head.textContent = '🤝 お供オトモンを選ぼう';
      document.getElementById('otomon-buddy-card-body').innerHTML =
        '<div class="ohb-line">卵から出会ったオトモンを、お供にすると毎日ふれあえるよ。<br>' +
        '図鑑のオトモンをタップして、お供にしてみよう。</div>' +
        '<button class="oc-open-btn" id="ohb-open-btn" style="margin-top:6px;">📔 図鑑を開く</button>';
      const ob = document.getElementById('ohb-open-btn');
      if (ob) ob.addEventListener('click', openPanel);
      return;
    }
    card.style.display = '';
    if (head) head.textContent = '🤝 お供オトモン';
    const rec  = O.getDiscovered().find(x => x.id === o.id) || {};
    const t    = O.bondTier(rec.bond || 0);
    const met  = rec.metDays || 0;
    const nameLine = '<div class="otomon-buddy-name">' + o.name +
      '　<span class="otomon-buddy-tier">' + t.face + ' ' + t.name + '</span></div>';
    let inner;
    if (O.isTouchedToday()) {
      inner = nameLine +
        '<div class="otomon-touch-done">🤝 今日はふれあい済み</div>' +
        '<div class="otomon-buddy-meta">一緒に過ごした日数：' + met + '日</div>' +
        streakBadge(rec);
    } else {
      const line = O.homeBuddyLine(unlockedBuddyLines(o.id, rec.bond || 0), todayKey())
        ?? BOND_TONE[t.name]?.[0] ?? '';
      inner = nameLine +
        '<div class="ohb-line">' + line + '</div>' +
        streakBadge(rec) +
        '<button class="otomon-touch-btn" id="ohb-touch-btn">🤝 ふれあう</button>';
    }
    document.getElementById('otomon-buddy-card-body').innerHTML =
      '<div class="ohb-row"><div class="otomon-buddy-face ohb-face">' + otomonFace(o, 'medium') + '</div>' +
      '<div class="otomon-buddy-info">' + inner + '</div></div>';
    const btn = document.getElementById('ohb-touch-btn');
    if (btn) btn.addEventListener('click', () => { O.touchActiveOtomon(); renderHomeBuddyCard(); });
  }

  // ── ホームのクエストカードを注入（常設枠で卵カードの上に並ぶ）──
  function injectQuestCard() {
    if (document.getElementById('otomon-quest-card')) return;
    const card = document.createElement('div');
    card.className = 'glass';
    // 「きょう」層の常設枠へ注入する（どのタブでも見える設計）
    card.id = 'otomon-quest-card';
    card.style.display = 'none';
    card.innerHTML = '<div class="quest-header">⚡ オトモンクエスト</div><div id="otomon-quest-body"></div>';
    const holder = document.getElementById('layer-today-always');
    const anchor = document.getElementById('daily-quest-card');
    if (holder) holder.prepend(card);
    else if (anchor) anchor.insertAdjacentElement('afterend', card);
    else (document.querySelector('main') || document.body).appendChild(card);
  }

  // ── 誕生演出（孵化したときに出る全画面オーバーレイ）──
  function injectBirth() {
    if (document.getElementById('otomon-birth-overlay')) return;
    const ov = document.createElement('div');
    ov.id = 'otomon-birth-overlay';
    ov.innerHTML =
      '<div id="otomon-birth-panel">' +
        '<div class="ob-spark">✨</div>' +
        '<div class="ob-egg">卵がぽよんと跳ねた！</div>' +
        '<div id="otomon-birth-emoji" class="ob-emoji"></div>' +
        '<div class="ob-born"><span id="otomon-birth-name"></span> が生まれた！</div>' +
        '<div id="otomon-birth-flavor" class="ob-flavor"></div>' +
        '<div id="otomon-birth-role" class="ob-role"></div>' +
        '<div class="ob-actions">' +
          '<button class="oc-open-btn" id="ob-zukan-btn">📔 図鑑で見る</button>' +
          '<button class="otomon-back" id="ob-close-btn">とじる</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    document.getElementById('ob-close-btn').addEventListener('click', closeBirth);
    document.getElementById('ob-zukan-btn').addEventListener('click', () => { closeBirth(); openPanel(); });
    ov.addEventListener('click', e => { if (e.target === ov) closeBirth(); });
  }
  function showBirth(otomon) {
    injectBirth();
    const ov = document.getElementById('otomon-birth-overlay');
    if (!ov || !otomon) return;
    document.getElementById('otomon-birth-emoji').textContent = otomon.emoji || '🥚';
    document.getElementById('otomon-birth-name').textContent  = otomon.name || '';
    document.getElementById('otomon-birth-flavor').textContent = otomon.flavorText || '';
    document.getElementById('otomon-birth-role').textContent   = otomon.role ? ('やくわり：' + otomon.role) : '';
    Overlay.open('otomon-birth-overlay');
  }
  function closeBirth() { Overlay.close('otomon-birth-overlay'); }

  // ── bond昇格モーダル演出（背景暗幕＋中央にお供＋段階変化＋個体別セリフ）──
  function injectBondUp() {
    if (document.getElementById('otomon-bondup-overlay')) return;
    const ov = document.createElement('div');
    ov.id = 'otomon-bondup-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-hidden', 'true');
    ov.setAttribute('aria-labelledby', 'otomon-bondup-heading');
    // 光の粒（4隅ふう）
    const sparks = ['✨','⭐','💫','✨'].map((s, i) =>
      '<span class="obu-spark" style="left:' + (12 + i * 24) + '%;top:' + (18 + (i % 2) * 40) + '%;animation-delay:' + (i * .25) + 's">' + s + '</span>').join('');
    ov.innerHTML =
      '<div id="otomon-bondup-panel">' + sparks +
        '<div class="obu-title" id="otomon-bondup-heading">✨ 絆が深まった！</div>' +
        '<figure class="obu-memory" id="otomon-bondup-memory" hidden>' +
          '<img alt="" width="768" height="1152">' +
          '<figcaption><strong></strong><p></p></figcaption>' +
        '</figure>' +
        '<div class="obu-face" id="otomon-bondup-face"></div>' +
        '<div class="obu-name" id="otomon-bondup-name"></div>' +
        '<div class="obu-step" id="otomon-bondup-step"></div>' +
        '<div class="obu-tiername" id="otomon-bondup-tiername"></div>' +
        '<div class="obu-line" id="otomon-bondup-line"></div>' +
        '<div class="obu-guide">ホームでまた話しかけてみよう</div>' +
        '<button class="obu-close obu-dex" id="otomon-bondup-dex" hidden>図鑑で旅の記憶を見る</button>' +
        '<button class="obu-close" id="otomon-bondup-close">とじる</button>' +
      '</div>';
    document.body.appendChild(ov);
    document.getElementById('otomon-bondup-close').addEventListener('click', closeBondUp);
    ov.addEventListener('click', e => { if (e.target === ov) closeBondUp(); });   // 背景タップで閉じる
  }
  function renderBondReveal(ov, otomon, tier, prevTier) {
    const panel = ov.querySelector('#otomon-bondup-panel');
    const figure = panel.querySelector('.obu-memory');
    const picture = figure.querySelector('img');
    const dex = panel.querySelector('.obu-dex');
    const memory = getBondMemory(otomon.id, tier.min);
    panel.classList.toggle('obu-has-memory', !!memory);
    panel.classList.toggle('obu-partners', !!memory && tier.min === 100);
    figure.hidden = dex.hidden = !memory;
    picture.classList.remove('obu-reveal');
    picture.removeAttribute('src');
    panel.querySelector('.obu-title').textContent = !memory ? '✨ 絆が深まった！'
      : tier.min === 100 ? 'きみと、相棒になった日' : 'ふたりの旅に、新しい一枚';
    panel.querySelector('.obu-guide').textContent = 'ホームでまた話しかけてみよう';
    if (!memory) return;
    const crossed = O.BOND_TIERS.filter(step =>
      step.min > (prevTier?.min || 0) && step.min <= tier.min && getBondMemory(otomon.id, step.min));
    figure.querySelector('strong').textContent = memory.title;
    figure.querySelector('p').textContent = memory.story;
    picture.alt = memory.title;
    picture.onload = () => picture.classList.add('obu-reveal');
    picture.src = memory.src;
    panel.querySelector('.obu-guide').textContent = '図鑑に旅の記憶を' + crossed.length + '枚追加';
    dex.onclick = () => { closeBondUp(); openPanelAt(otomon.id); };
  }
  function showBondUp(otomon, tier, prevTier) {
    injectBondUp();
    const ov = document.getElementById('otomon-bondup-overlay');
    if (!ov || !otomon || !tier) return;
    const prevLv = (prevTier && prevTier.level) || Math.max(1, (tier.level || 1) - 1);
    document.getElementById('otomon-bondup-face').innerHTML = otomonFace(otomon, 'large');
    document.getElementById('otomon-bondup-name').textContent = otomon.name || '';
    document.getElementById('otomon-bondup-step').innerHTML =
      '<span class="obu-old">bond ' + prevLv + '</span>' +
      '<span class="obu-arrow">→</span>' +
      '<span class="obu-new">bond ' + (tier.level || '') + '</span>';
    document.getElementById('otomon-bondup-tiername').textContent =
      ((prevTier && prevTier.name) || '') + ' → ' + tier.name + ' ' + (tier.face || '');
    // 個体別セリフ優先、無ければ共通トーンへfallback
    const line = getBuddyLine(otomon.id, tier.name) || pickTone(tier.name);
    document.getElementById('otomon-bondup-line').textContent = '「' + line + '」';
    renderBondReveal(ov, otomon, tier, prevTier);
    Overlay.open('otomon-bondup-overlay');
  }
  function closeBondUp() { Overlay.close('otomon-bondup-overlay'); }

  function openPanel({ onClose } = {}) {
    injectAll(); _detailId = null;
    renderPanel(); Overlay.open('otomon-overlay', { onClose });
  }
  // 特定の子の詳細をいきなり開く（カレンダーを走っているオトモンをタップしたとき用）。
  // idが図鑑に無ければ renderDetailView 側で一覧に戻るので、ここでは検査しない。
  function openPanelAt(id) {
    injectAll(); _detailId = id || null;
    renderPanel(); Overlay.open('otomon-overlay');
  }
  function closePanel() { _detailId = null; Overlay.close('otomon-overlay'); }

  function refreshHome() {
    renderHomeBuddyCard(); renderHomeEggCard(); renderQuestCard();
    const holder = document.getElementById('layer-today-always');
    if (holder) {
      holder.hidden = !Array.from(holder.children).some(card => card.style.display !== 'none');
    }
  }

  // ── お供オトモンのナッジ（応援トースト）──
  function injectNudge() {
    if (document.getElementById('otomon-nudge')) return;
    const el = document.createElement('div');
    el.id = 'otomon-nudge';
    el.innerHTML = '<span class="ong-emoji" id="otomon-nudge-emoji"></span>' +
                   '<div class="ong-body"><span class="ong-text" id="otomon-nudge-text"></span></div>';
    el.addEventListener('click', () => el.classList.remove('show'));   // 押せば早く消せる
    document.body.appendChild(el);
  }

  // いま何かモーダルが開いているか。開いている間は挨拶を出さない。
  //  ⚠️ ナッジは z-index 90、ログインボーナスは 130。ログイン直後にそのまま出すと
  //     モーダルの裏で誰にも見られないまま4.8秒で消えていた（2026-10-24 実測）。
  function _anyOverlayOpen() {
    try { return !!(typeof Overlay !== 'undefined' && Overlay.topId && Overlay.topId()); }
    catch (e) { return false; }
  }

  // 「今の一手」の位置。出ていなければ null
  function nextMoveRect() {
    const card = document.getElementById('next-move');
    return card && !card.hidden ? card.getBoundingClientRect() : null;
  }

  // 置く高さ。ヘッダーは端末で高さが変わるので core.js の topBelowHeader で実測する。
  //  週次レビューの帯が出ているときは、その下にずらす（同じ場所を取り合わない）。
  function _nudgeTop() {
    const base = window.topBelowHeader ? window.topBelowHeader() : 14;
    let t = base;
    const rp = document.getElementById('review-prompt');
    if (rp && rp.classList.contains('show')) {
      const r = rp.getBoundingClientRect();
      if (r.height) t = Math.round(r.bottom) + 10;
    }
    // ⚠️ レビューの帯は .45s かけて降りてくる。その途中の座標（画面外のマイナス）を
    //    そのまま使うと、挨拶がヘッダーの上や画面外に出る。base より上には行かせない。
    t = Math.min(Math.max(t, base), 300);
    // 「今の一手」に重なるなら、その下へ（問いが隠れてボタンだけ残るのを防ぐ）
    const move = nextMoveRect();
    return move && move.top < t + 120 && move.bottom > t ? Math.round(move.bottom) + 10 : t;
  }
  let _nudgeTimer = null;
  const _lastNudge = {};   // trigger → 最後に出した時刻（連発防止）
  let _nudgePending = null;
  let _homeGreetingPending = null;
  let _nudgeWatch   = null;

  //  第3引数にオトモンを渡すと、絵文字ではなく**その子の絵**で出す。
  //  渡さない呼び出し（節目の報酬・連続ふれあいの祝福など）は従来どおり絵文字。
  function showNudge(emoji, text, otomon, opts) {
    injectNudge();
    if (!document.getElementById('otomon-nudge')) return;
    const pending = opts?.build ? { build: opts.build } : { emoji, text, otomon, opts };
    if (_anyOverlayOpen()) {
      // 閉じたら出す。90秒待っても閉じなければあきらめる（延々と残さない）
      const waiting = { ...pending, until: Date.now() + 90000 };
      // 待機中にタイマーを始めても、開始の応援でログインの挨拶を上書きしない。
      if (waiting.build) _homeGreetingPending = waiting;
      else _nudgePending = waiting;
      if (!_nudgeWatch) _nudgeWatch = setInterval(_flushNudge, 600);
      return;
    }
    _renderNudge(pending);
  }

  function _flushNudge() {
    const now = Date.now();
    if (_homeGreetingPending && now > _homeGreetingPending.until) _homeGreetingPending = null;
    if (_nudgePending && now > _nudgePending.until) _nudgePending = null;
    if (!_anyOverlayOpen()) {
      if (_homeGreetingPending) {
        const greeting = _homeGreetingPending;
        _homeGreetingPending = null;
        if (_nudgePending) _nudgePending.waitForGreeting = true;
        _renderNudge(greeting);
      } else if (_nudgePending && !(_nudgePending.waitForGreeting && document.querySelector('#otomon-nudge.show'))) {
        const pending = _nudgePending;
        _nudgePending = null;
        _renderNudge(pending);
      }
    }
    if (!_homeGreetingPending && !_nudgePending) {
      clearInterval(_nudgeWatch);
      _nudgeWatch = null;
    }
  }

  function _renderNudge(pending) {
    const el = document.getElementById('otomon-nudge');
    if (!el) return;
    const message = pending.build ? pending.build() : pending;
    if (!message) return;
    const { emoji, text, otomon, opts, onShown } = message;
    const face = document.getElementById('otomon-nudge-emoji');
    if (otomon) face.innerHTML = otomonFace(otomon, 'medium');   // その子の絵で出す
    else        face.textContent = emoji || '🥚';
    const textEl = document.getElementById('otomon-nudge-text');
    textEl.textContent = text || '';
    el.querySelector('.ong-action')?.remove();
    if (opts?.action) {
      const { label, onClick } = opts.action;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ong-action';
      button.textContent = label;
      button.addEventListener('click', event => {
        event.stopPropagation();
        el.classList.remove('show');
        onClick();
      });
      textEl.after(button);
    }
    el.style.top = _nudgeTop() + 'px';
    el.classList.add('show');
    if (_nudgeTimer) clearTimeout(_nudgeTimer);
    _nudgeTimer = setTimeout(() => el.classList.remove('show'), opts?.duration ?? 5600);
    onShown?.();
  }
  // ── bond段階別の共通応援トーン ──
  //  案1：個体固有の nudge が優先。nudge を持たない/汎用挨拶に落ちる体だけ、
  //  bond段階に応じたトーンで声をかける。候補からランダムで単調さを避ける。
  const BOND_TONE = {
    'であったばかり': ['少しずつで大丈夫だよ', '無理しなくていいからね', 'できるところから始めよう'],
    'きになる':       ['今日もちょっとだけ一緒にやってみよう', '気楽にいこう', '少しだけ、のぞいてみない？'],
    'なかよし':       ['いい感じ！この調子でいこう', '今日も一緒にがんばろう', 'その調子、いいね'],
    'しんらい':       ['ここまで積み重ねてきた君なら大丈夫', '焦らず、いつものペースで', 'いつも頑張ってるの、知ってるよ'],
    '相棒':           ['大丈夫、今日も一緒に進もう。君ならできるよ', '何があっても、そばにいるよ', '君を信じてる。いこう'],
  };
  function pickTone(tierName) {
    const arr = BOND_TONE[tierName] || BOND_TONE['であったばかり'];
    return arr[Math.floor(Math.random() * arr.length)];
  }

  // ── 個体別bond段階セリフ（第1弾5体）。あれば共通BOND_TONEより優先 ──
  //  ホームカードの一言／home_openの挨拶に使う。他trigger(timer_start等)には使わない。
  const BUDDY_LINES = {
    guide_fairy: {
      'であったばかり': 'ようこそ。ここから、ゆっくり始めよう。',
      'きになる':       '今日はどこから行く？そばで見ているよ。',
      'なかよし':       'きみの歩幅、わかってきたよ。いい調子。',
      'しんらい':       '大丈夫、道はちゃんと続いてる。一歩ずつでいい。',
      '相棒':           'きみとなら、どんな道でも照らしていけるね。',
    },
    echo_slime: {
      'であったばかり': '…やあ。（ぽよん）ちょっとずつ、ね。',
      'きになる':       'きょうも、きょうも！ちょっとだけやろっ。',
      'なかよし':       'いい感じ、いい感じ〜！はねちゃう！',
      'しんらい':       'きみの声、ちゃんと届いてるよ。がんばれ、がんばれ！',
      '相棒':           'ずーっと一緒。きみの“できた”、何回でもこだまするよ。',
    },
    hidamari_gorira: {
      'であったばかり': 'ま、のんびりいこう。ひなたは逃げないさ。',
      'きになる':       '今日もあったかいよ。ちょっと日向ぼっこ、どう？',
      'なかよし':       'よし、いい顔してる。その調子でいこう。',
      'しんらい':       '疲れたら背中、貸すからな。無理すんなよ。',
      '相棒':           'きみがいると、毎日がぽかぽかだよ。ありがとな。',
    },
    mame_drako: {
      'であったばかり': 'よろしくな！…ちょっとだけ、燃えてみる？',
      'きになる':       'ひと踏ん張り、いってみよう！おれもやる！',
      'なかよし':       'うおー！のってきた！このまま行こうぜ！',
      'しんらい':       'きみの本気、知ってる。だから安心して任せられる。',
      '相棒':           '相棒！きみとならどこまでも飛べる気がするよ！',
    },
    niji_slime: {
      'であったばかり': 'はじめまして。少しずつ、色がついていくよ。',
      'きになる':       '今日はどんな色の日かな？のぞいてみよ。',
      'なかよし':       'きらきら、増えてきたね。いい積み重ね。',
      'しんらい':       'きみの毎日に、そっと虹をかけておくね。',
      '相棒':           '七色ぜんぶ、きみと見つけた色だよ。',
    },
    // ── 第2弾（8体）※lantern_bat/hidamari_moko は除外・要訂正5体は実IDに修正 ──
    tsuyukusa_pixie: {
      'であったばかり': 'そっと…はじめましてぷ。むりのない範囲で、ね。',
      'きになる':       '朝のしずくみたいに、ちいさく始めよ。',
      'なかよし':       'きみのペース、好きだな。いい感じだよ。',
      'しんらい':       'つゆくさは朝に咲くの。きみの一歩も、ちゃんと咲くよ。',
      '相棒':           'きみのそばが、いちばん居心地いいな。',
    },
    korokoro_iwamogu: {
      'であったばかり': 'ころん。…まあ、ぼちぼち掘っていこう。',
      'きになる':       'きょうもひと転がり、どう？むりなくね。',
      'なかよし':       'ころころ〜！かたづくと気持ちいいよな！',
      'しんらい':       'こつこつ積めば、岩も動く。きみは強いよ。',
      '相棒':           'きみとならどんな岩でも、ころっと転がせる気がする。',
    },
    hosikuzukurage: {
      'であったばかり': 'ふわ…。星のかけら、ひとつ拾ってみる？',
      'きになる':       'きょうはどんな思いつき、光ってるかな。',
      'なかよし':       'いいね、そのひらめき。きらっとしてる。',
      'しんらい':       'きみの夜空、ちゃんと星が増えてるよ。',
      '相棒':           'きみと漂うこの時間が、いちばんの星屑だよ。',
    },
    nejimakigoremu: {
      'であったばかり': '…カチ、コチ。ゆっくり、動き出そう。',
      'きになる':       'ねじをひとつ巻くくらいで、いいんだ。',
      'なかよし':       'いい回転だ。きみの調子、上がってきたな。',
      'しんらい':       '一定のリズムが、いちばん遠くへ行ける。任せろ。',
      '相棒':           'きみのために、ずっと時を刻み続けるよ。',
    },
    kinokorisu: {
      'であったばかり': 'ちょこん。…きょうのぶん、ひとつ拾お？',
      'きになる':       'どんぐりみたいに、ちいさく集めていこ。',
      'なかよし':       'たくさん貯まってきた！えらいえらい！',
      'しんらい':       'きみの積み上げ、ちゃんと見てるよ。すごい。',
      '相棒':           'きみといると、まいにちが宝さがしみたい！',
    },
    soyokazeferet: {
      'であったばかり': 'すー…。ちょっとだけ、風に乗ってみない？',
      'きになる':       'きょうはどっち行く？ふらっと覗いてみよ。',
      'なかよし':       'いい風だね！このまま気持ちよくいこう。',
      'しんらい':       'きみとなら、どんな道もそよ風みたいに軽いよ。',
      '相棒':           'きみの隣が、いちばん心地いい風なんだ。',
    },
    amedama_slime: {
      'であったばかり': 'つるん。…あまいの、ひとくちどう？',
      'きになる':       'きょうもちょっと、ひとやすみしよ。',
      'なかよし':       'ほっとするね。きみの笑顔、あまくて好き。',
      'しんらい':       'つかれたら、とかしてあげる。むりしないで。',
      '相棒':           'きみといる時間、いつまでもあまくてやさしい。',
    },
    koripengin: {
      'であったばかり': 'すい…。あわてなくて、だいじょうぶ。',
      'きになる':       'きょうもひんやり、いい天気。ゆっくりね。',
      'なかよし':       'いいペースだね。氷の上、すいすいだ。',
      'しんらい':       'きみの冷静さ、頼りにしてるよ。落ち着いていこう。',
      '相棒':           'きみとなら、寒い日もあったかい気持ちになれる。',
    },
    // ── 第3弾 Batch 1（20体）※outputs/buddy_lines_uncovered.tsv の Batch 1 ──
    nemuri_hitsuji: {
      'であったばかり': '……ふぁ。ゆっくりで、いいんだよ。',
      'きになる':       'いち、にひき……あ、いた。今日もね。',
      'なかよし':       'きみといると、よくねむれる気がする。',
      'しんらい':       'むりしないでね。となりで数えててあげる。',
      '相棒':           'おやすみも、おはようも、きみと一緒がいい。',
    },
    madoromi_kurage: {
      'であったばかり': 'ふよ……。むりせず、ただよっていこ。',
      'きになる':       'とろん。きょうも、ちょっとだけ。',
      'なかよし':       'きみの波、心地いいね。',
      'しんらい':       'つかれたら、いっしょにぷかぷかしよ。',
      '相棒':           'きみのそばが、いちばん落ち着く海だよ。',
    },
    nemuke_baku: {
      'であったばかり': '……こんばんは。わるい夢は、食べとくよ。',
      'きになる':       'ふわ。きょうの心配ごと、ひとつ預けて。',
      'なかよし':       'きみが安心して眠れるよう、そばにいる。',
      'しんらい':       'だいじょうぶ。いやな夢は近づけないよ。',
      '相棒':           'きみのいい夢、ぜんぶ守るって決めてるんだ。',
    },
    mayoke_fukurou: {
      'であったばかり': 'ホゥ。……あやしいものは、寄せつけないよ。',
      'きになる':       '見てるよ。きみの一歩、ちゃんとね。',
      'なかよし':       '迷ったら、ここにおいで。道は照らす。',
      'しんらい':       'きみのお守りは、ぼくにまかせて。',
      '相棒':           'どんな夜も、きみのそばで見張ってるよ。',
    },
    petit_mimic: {
      'であったばかり': '……パカッ。なにか、ちょうだい？（じょうだん）',
      'きになる':       'きみの“できた”、宝箱にしまっとくね。',
      'なかよし':       'おっ、いい調子！ごほうび、あげちゃう。',
      'しんらい':       'きみ自身が、ぼくのいちばんの宝物かも。',
      '相棒':           'この宝箱、ぜんぶきみとの思い出でいっぱいだ。',
    },
    ponpokotanukin: {
      'であったばかり': 'ぽんっ。まあ、気楽にいこうや。',
      'きになる':       'ぽこぽこ♪ きょうもひとつ、いっとく？',
      'なかよし':       'いいねいいね！のってきたなァ。',
      'しんらい':       'きみとだと、おなかの太鼓が鳴っちゃう！',
      '相棒':           '相棒！きみといる毎日、お祭りみたいだ！',
    },
    chibigurifon: {
      'であったばかり': '……ふん。まだ小さいけど、やるよ。',
      'きになる':       'ちょっとだけ、飛んでみせようか。',
      'なかよし':       'きみとなら、もっと高く行ける気がする。',
      'しんらい':       'ぼくの翼、きみのために広げるよ。',
      '相棒':           'いつか大空へ。きみを乗せて、どこまでも。',
    },
    hapakamereon: {
      'であったばかり': '…（そっと擬態）……あ、見つかった。',
      'きになる':       'こっそり応援してる。がんばって。',
      'なかよし':       'きみの前では、隠れなくていいや。',
      'しんらい':       'となりにいるよ。ちゃんと見てる。',
      '相棒':           'きみといると、色がぱっと明るくなるんだ。',
    },
    mizutamakabankuru: {
      'であったばかり': '……ぽわ。ひとつ、ひらめいてみる？',
      'きになる':       '額の宝石、きょうも小さく光ってるよ。',
      'なかよし':       'きみの思いつき、きらきらしてて好き。',
      'しんらい':       'いいアイデア、いっしょに磨こう。',
      '相棒':           'きみとぼくで、宝石みたいな毎日にしよう。',
    },
    sabinejiinpu: {
      'であったばかり': '……ギ、ギィ。ちょっとサビてるけど、やる。',
      'きになる':       'ネジ、ひとつ締めなおそ。きみもね。',
      'なかよし':       'きみといると、油がさしたみたいに動ける。',
      'しんらい':       '調子いいぞ。きみとならガタつかない。',
      '相棒':           'きみとなら、どんなガタつきも直せそうだよ。',
    },
    moguransa: {
      'であったばかり': '……ずぼっ。まずは一掘り、いこう。',
      'きになる':       'こつこつ掘れば、道はできるよ。',
      'なかよし':       'きみの頑張り、地中から感じてる。',
      'しんらい':       'どんな壁でも、ぼくが掘り進むよ。',
      '相棒':           'きみとなら、地の果てまで掘っていける！',
    },
    sirotamayuniko: {
      'であったばかり': '……こんにちは。ゆっくり、で大丈夫。',
      'きになる':       '角がね、ちょっとだけ光ったよ。今日も。',
      'なかよし':       'きみの願い、そっと後押しするね。',
      'しんらい':       'きみのそばだと、角がよく光るんだ。',
      '相棒':           'きみと歩く道は、いつもやさしく光ってるよ。',
    },
    hotaruuruhu: {
      'であったばかり': '……（ぽう、と灯る）。暗くても大丈夫。',
      'きになる':       'ひとつ灯すよ。足元、照らすね。',
      'なかよし':       'きみの集中、ぼくの光がまもる。',
      'しんらい':       '迷っても平気。ぼくが先に光ってる。',
      '相棒':           'きみの道、ずっと灯し続けるよ。',
    },
    kazekiritubaneryu: {
      'であったばかり': 'すいっ。……ちょっとだけ、風きってみる？',
      'きになる':       'きょうはどこ行く？さきに見てくるね。',
      'なかよし':       'きみとなら、追い風になれる気がする。',
      'しんらい':       'おそくても平気。きみのペースで飛ぼう。',
      '相棒':           'きみの隣が、いちばん気持ちいい空だ。',
    },
    kuristalrabit: {
      'であったばかり': '……ぴょこ。こわれもの注意、でね。',
      'きになる':       'きょうも、ちいさくひと跳ね。',
      'なかよし':       'きみといると、澄んだ音がするんだ。',
      'しんらい':       'きみの前では、安心して跳ねられる。',
      '相棒':           'きみとの毎日、透きとおってきれいだよ。',
    },
    donguritorent: {
      'であったばかり': '……よいしょ。ゆっくり、根をはろう。',
      'きになる':       'きょうも一枚、葉をふやそうか。',
      'なかよし':       'きみの成長、そばで見守ってるよ。',
      'しんらい':       'あわてない。木は少しずつ大きくなる。',
      '相棒':           'きみと育てたこの森、りっぱになったね。',
    },
    huwakumoramu: {
      'であったばかり': '……ふわぁ。むりせず、ぷかぷか。',
      'きになる':       'きょうも、やわらかくいこ。',
      'なかよし':       'つかれたら、ぼくにもたれていいよ。',
      'しんらい':       'きみの重荷、雲みたいに軽くするね。',
      '相棒':           'きみといると、空までふわっと上がれそう。',
    },
    hinokosaramanda: {
      'であったばかり': '……ぱち。ちいさく、火をつけよっか。',
      'きになる':       'ひとがんばり、いってみる？ぼくも燃える。',
      'なかよし':       'きみのやる気、ぼくがあたためるよ。',
      'しんらい':       '消えかけても平気。ぼくが火をつぐ。',
      '相棒':           'きみとぼくの火は、そう簡単に消えないよ。',
    },
    koganekoganemusi: {
      'であったばかり': '……ころん。こつこつ、いこうね。',
      'きになる':       'きょうのぶん、ちいさく貯めよう。',
      'なかよし':       'きみの努力、金色に光ってるよ。',
      'しんらい':       'いい積み重ね。福が転がってくるよ。',
      '相棒':           'きみといる毎日が、いちばんの宝だなあ。',
    },
    mohumohuyeti: {
      'であったばかり': '……もふ。さむくない？そばにおいで。',
      'きになる':       'きょうも、あったかくしていこ。',
      'なかよし':       'つかれたら、もふもふに埋もれていいよ。',
      'しんらい':       'きみのこと、ぼくがあっためるからね。',
      '相棒':           'きみといると、雪山もぽかぽかなんだ。',
    },
    // ── 第3弾 Batch 2（20体）※outputs/buddy_lines_uncovered.tsv の Batch 2 ──
    sunanekomata: {
      'であったばかり': '……ふん。すなに足あと、つけていく？',
      'きになる':       'にゃ。きょうも、ちょっとだけ付き合うよ。',
      'なかよし':       'きみのとなり、意外とわるくないね。',
      'しんらい':       '尻尾がふたつ、きみにはよく懐くみたい。',
      '相棒':           '砂漠のどこにいても、きみのとこへ帰るよ。',
    },
    runetokage: {
      'であったばかり': '……古い印を、ひとつ。ゆっくり読もう。',
      'きになる':       'きょうの一文字、きざんでみる？',
      'なかよし':       'きみの歩み、ちゃんと記録してるよ。',
      'しんらい':       'きみの名も、ぼくのルーンに刻んだんだ。',
      '相棒':           'きみとの日々が、いちばん美しい呪文だよ。',
    },
    minaraifenikkusu: {
      'であったばかり': '……まだ見習いだけど、がんばるっ。',
      'きになる':       '何度でも、やりなおせるよ。いっしょに。',
      'なかよし':       'きみといると、うまく燃えられる気がする。',
      'しんらい':       '転んでも平気。ぼくが火をつけ直すよ。',
      '相棒':           'きみとなら、何度でも大空へ生まれ変われる。',
    },
    yukidamagoburin: {
      'であったばかり': '……ころっ。ゆきだま、ひとつ作る？',
      'きになる':       'ちいさく転がすほど、大きくなるよ。',
      'なかよし':       'きみとだと、雪あそびが止まらないや！',
      'しんらい':       'いっしょに転がそう。どんどん増えるよ。',
      '相棒':           'きみとの毎日、大きなゆきだまみたいだ！',
    },
    sizukuseiren: {
      'であったばかり': '……ぽつん。ちいさく、歌ってみよ。',
      'きになる':       'きょうの一滴、きれいな音がした。',
      'なかよし':       'きみのために、しずくの歌をうたうね。',
      'しんらい':       'つかれたら、この声で癒やすよ。',
      '相棒':           'きみと奏でる時間が、いちばんの調べだよ。',
    },
    tubomimantisu: {
      'であったばかり': '……まだ、つぼみ。あせらず、ね。',
      'きになる':       'きょうも少し、ひらきかけてるよ。',
      'なかよし':       'きみのおかげで、咲く準備ができてきた。',
      'しんらい':       'きみと一緒なら、ちゃんと花ひらける。',
      '相棒':           '満開のこの花、きみに見ててほしいんだ。',
    },
    hosizorakitune: {
      'であったばかり': '……こんばんは。星、ひとつ数えよう。',
      'きになる':       'きょうの夜空、きみと見たら特別だね。',
      'なかよし':       'きみの願いごと、星に届けておくよ。',
      'しんらい':       '迷った夜は、ぼくが星で照らすから。',
      '相棒':           'きみとつなぐこの星座、ずっと消えないよ。',
    },
    karakurinezumi: {
      'であったばかり': 'チチッ。……ぜんまい、ひと巻きから。',
      'きになる':       'こつこつ動けば、歯車はまわるよ。',
      'なかよし':       'きみのリズム、ぼくとぴったり合うね。',
      'しんらい':       'きみとなら、からくりも狂わない。',
      '相棒':           'きみのために、まわり続けるよ。ずっと。',
    },
    kogumanaito: {
      'であったばかり': '……小さいけど、きみを守るよ。',
      'きになる':       'きょうも一歩、前に出てみる。',
      'なかよし':       'きみのそばにいると、勇気がわくんだ。',
      'しんらい':       'きみの盾に、ぼくがなるからね。',
      '相棒':           '何があっても、きみの騎士でいるよ。',
    },
    aobadoreiku: {
      'であったばかり': '……わかば色の、はじめまして。',
      'きになる':       'きょうも、ちいさく芽をのばそう。',
      'なかよし':       'きみといると、ぐんぐん育つ気がする。',
      'しんらい':       '若い翼だけど、きみと飛べば強いよ。',
      '相棒':           'きみと育ったこの翼で、どこへでも行こう。',
    },
    rubiisasori: {
      'であったばかり': '……ふん。とげは、しまっておくよ。',
      'きになる':       'きょうくらいは、付き合ってやろう。',
      'なかよし':       'きみの前では、はさみも力がぬける。',
      'しんらい':       'きみのことは、この身で守ると決めた。',
      '相棒':           'ルビーより、きみといる時間が宝物だ。',
    },
    sirotunoboa: {
      'であったばかり': '……ブフッ。まっすぐ、いこうぜ。',
      'きになる':       'きょうも一歩、突き進もう。',
      'なかよし':       'きみとなら、勢いが止まらないな。',
      'しんらい':       'どんな壁も、ぼくが角で崩すよ。',
      '相棒':           'きみと駆けるこの道、最高に気持ちいい！',
    },
    suzumetengu: {
      'であったばかり': '……ちゅん。ま、ぼちぼち行くか。',
      'きになる':       'きょうはどこ飛ぶ？さきに見てくるぜ。',
      'なかよし':       'きみ、なかなか見どころあるじゃん。',
      'しんらい':       'きみの背中は、ぼくが風で押すよ。',
      '相棒':           '相棒、きみとなら天までひとっ飛びだ！',
    },
    kobinhomunkurusu: {
      'であったばかり': '……とぷん。びんの中から、こんにちは。',
      'きになる':       'きょうの発見、ひとつ集めてみる？',
      'なかよし':       'きみといると、世界がよく見えるんだ。',
      'しんらい':       'このびんの外も、きみとなら怖くない。',
      '相棒':           'きみが、ぼくを外に連れ出してくれた。',
    },
    kuronekosyeido: {
      'であったばかり': '……にゃ。そっと、そばにいるよ。',
      'きになる':       'きょうは少し、となりにいてやろう。',
      'なかよし':       'きみのかげには、ぼくがついてるよ。',
      'しんらい':       '暗い日も、そっと寄りそうからね。',
      '相棒':           'きみのとなりが、いちばん落ち着く場所だ。',
    },
    fuusenporuka: {
      'であったばかり': '……ぷかっ。かるーく、いこう♪',
      'きになる':       'きょうも、ひとつ風船ふくらまそ。',
      'なかよし':       'きみといると、心もふわっと浮くね♪',
      'しんらい':       'きみの気分、ぼくが空まで持ちあげる！',
      '相棒':           'きみとおどるこの毎日、ずっとポルカだ♪',
    },
    manmarukouramusi: {
      'であったばかり': '……くるん。あ、どうも。',
      'きになる':       'ちょっとずつ、殻からのぞくね。',
      'なかよし':       'きみの前なら、まるまらずにいられる。',
      'しんらい':       'きみといると、殻をひらいていられる。',
      '相棒':           'きみは、ぼくが安心できる場所だよ。',
    },
    kohakurizaado: {
      'であったばかり': '……ひなたで、ゆっくりしてこ。',
      'きになる':       'きょうも、あたたかくいこうね。',
      'なかよし':       'きみのそばは、こはく色にあったかい。',
      'しんらい':       'あせらないで。時間はゆっくり流れてる。',
      '相棒':           'きみとの時間、こはくみたいに閉じこめたい。',
    },
    utatanedoragon: {
      'であったばかり': '……ぐぅ。ん、ちょっとだけ起きるよ。',
      'きになる':       'きょうもひとやすみ、いっしょにどう？',
      'なかよし':       'きみのとなりだと、よく眠れるんだ。',
      'しんらい':       'つかれたら、ぼくの背でうたたねしな。',
      '相棒':           'きみといると、夢まであったかいんだよ。',
    },
    sakurasupuraito: {
      'であったばかり': '……はらり。ちいさく、はじめよ。',
      'きになる':       'きょうも一枚、花びらひらいたよ。',
      'なかよし':       'きみの成長、春みたいでうれしいな。',
      'しんらい':       '散ってもまた咲く。きみもぼくもね。',
      '相棒':           'きみと見る満開、いつまでも忘れないよ。',
    },
    // ── 第3弾 Batch 3（20体）※outputs/buddy_lines_uncovered.tsv の Batch 3 ──
    batibatisupaaku: {
      'であったばかり': '……ばちっ。ちょっとだけ、スイッチ入れる？',
      'きになる':       'ぱちぱち♪ きょうも軽く放電しとこ。',
      'なかよし':       'きみといると、電気が元気に流れるよ！',
      'しんらい':       'きみのやる気、ぼくが充電するからね。',
      '相棒':           'きみとぼく、つなげば最高の電流だ！',
    },
    doronkoookuretto: {
      'であったばかり': '……どろん。まあ、泥くさくいこうや。',
      'きになる':       'きょうも一掘り、どろんこ上等！',
      'なかよし':       'きみとだと、泥まみれも楽しいな。',
      'しんらい':       'きみのためなら、どんな泥道も進むぞ。',
      '相棒':           'きみと転がったこの泥、いい思い出だ。',
    },
    ringowaamu: {
      'であったばかり': '……にょろ。りんご、ひとかじりする？',
      'きになる':       'きょうもちいさく、もぐもぐ進もう。',
      'なかよし':       'きみといると、りんごが甘く感じるな。',
      'しんらい':       'きみのぶんの実、とっておいたよ。',
      '相棒':           'きみとかじる毎日が、いちばん甘いよ。',
    },
    kiramekiinkoryuu: {
      'であったばかり': '……ぴぴっ。ちょっと、おしゃべりする？',
      'きになる':       'きょうのこと、ひとつ教えてよ♪',
      'なかよし':       'きみの声、まねしたくなっちゃうな。',
      'しんらい':       'きみの好きな言葉、ぜんぶ覚えたよ。',
      '相棒':           'きみとのおしゃべり、いちばんきらめく時間だ！',
    },
    kotukotusukeruton: {
      'であったばかり': '……カタッ。こつこつ、いこうか。',
      'きになる':       '骨身にしみるよ、地道がいちばん。',
      'なかよし':       'きみの積み重ね、ぼくはよく知ってる。',
      'しんらい':       '焦らなくていい。骨は逃げないからね。',
      '相棒':           'きみと積んだこの日々、骨のずいまで宝だ。',
    },
    himitumomonga: {
      'であったばかり': '……そっ。ないしょで、はじめよ。',
      'きになる':       'きょうのひみつ、ひとつ分けてあげる。',
      'なかよし':       'きみにだけは、秘密を話せる気がする。',
      'しんらい':       'きみとなら、どこへでも滑空できるよ。',
      '相棒':           'きみは、ぼくのいちばん大切なひみつだよ。',
    },
    wataamebiisuto: {
      'であったばかり': '……ふわ。あまいの、ひとくちどう？',
      'きになる':       'きょうも、ふんわりいこうね。',
      'なかよし':       'きみといると、心までとろけそう。',
      'しんらい':       'つかれたら、わたあめに埋もれていいよ。',
      '相棒':           'きみとの時間、いつまでも甘くやわらかい。',
    },
    konpeitoufearii: {
      'であったばかり': '……きらっ。ちいさな一粒、どうぞ。',
      'きになる':       'きょうのごほうび、こんぺいとうひとつ♪',
      'なかよし':       'きみのがんばり、あまく光ってるよ。',
      'しんらい':       'きみのために、とっておきの粒あるんだ。',
      '相棒':           'きみとの毎日、ぜんぶ宝石みたいな一粒だよ。',
    },
    sumirekoboruto: {
      'であったばかり': '……すみれ、ひとつ。むりせず、ね。',
      'きになる':       'きょうも、ちいさく咲かせよう。',
      'なかよし':       'きみのそばだと、花がよく開くんだ。',
      'しんらい':       'きみの足もとに、そっと咲いておくよ。',
      '相棒':           'きみと育てたこの花畑、ずっと大事にしたい。',
    },
    kaigaramameido: {
      'であったばかり': '……ざぷん。貝の音、聞いてみる？',
      'きになる':       'きょうの気持ち、波にのせてみよ。',
      'なかよし':       'きみの話、ちゃんと聞いてるよ。',
      'しんらい':       'つらい波も、そっと受けとめるね。',
      '相棒':           'きみとの時間、貝がらに閉じこめておきたい。',
    },
    yuramekiwisupu: {
      'であったばかり': '……ゆら。ちいさく、灯ってみる。',
      'きになる':       'きょうも、ぽうっと照らしておくね。',
      'なかよし':       'きみの足もと、ぼくが揺れて導くよ。',
      'しんらい':       '迷っても平気。ぼくの灯りをたどって。',
      '相棒':           'きみのそばで、ずっと揺れていたいな。',
    },
    turaraharinezumi: {
      'であったばかり': '……つん。とげ、あたらないようにね。',
      'きになる':       'きょうは、ちょっとだけ丸まりをほどく。',
      'なかよし':       'きみの前では、とげも凍らないみたい。',
      'しんらい':       'きみになら、おなかを見せてもいいや。',
      '相棒':           'きみといると、つららも溶けちゃうんだ。',
    },
    patapatagagoiru: {
      'であったばかり': '……ゴト。きみの見張り、しておくよ。',
      'きになる':       'きょうも、屋根の上から見守るね。',
      'なかよし':       'きみのこと、石になっても守るよ。',
      'しんらい':       'あぶない時は、ぱたぱた飛んでいく。',
      '相棒':           'きみのそばが、ぼくの守るべき場所だ。',
    },
    chibikeruberosu: {
      'であったばかり': '……わふ。三つぶん、よろしくね。',
      'きになる':       'きょうも門番、がんばるワン！',
      'なかよし':       'きみのことは、三倍しっかり守るよ。',
      'しんらい':       'きみが帰る場所、ぼくが守ってる。',
      '相棒':           'きみといると、しっぽが三本とも揺れちゃう！',
    },
    morinopanpukin: {
      'であったばかり': '……ぽっ。ランタン、灯していこ。',
      'きになる':       'きょうも、あったかい火をともすね。',
      'なかよし':       'きみといると、森の夜もこわくないな。',
      'しんらい':       '暗い道は、ぼくのランタンで照らすよ。',
      '相棒':           'きみと過ごす秋の夜、ずっと忘れないよ。',
    },
    kometubugoremu: {
      'であったばかり': '……つぶ。ひとつぶから、はじめよう。',
      'きになる':       'きょうのぶん、ちいさく積もうね。',
      'なかよし':       'きみの一粒一粒、ちゃんと見てるよ。',
      'しんらい':       '塵も積もれば山。きみなら大丈夫。',
      '相棒':           'きみと積んだこの山、りっぱになったなあ。',
    },
    awaawatatunoko: {
      'であったばかり': '……ぷく。あわに乗って、ゆらゆら。',
      'きになる':       'きょうも、ちいさくひと泳ぎ。',
      'なかよし':       'きみといると、心があわみたいに軽い。',
      'しんらい':       'つかれたら、あわに包んであげる。',
      '相棒':           'きみと漂うこの海が、いちばん好きだよ。',
    },
    tenorimanmos: {
      'であったばかり': '……ぱお。ちいさいけど、力持ちだよ。',
      'きになる':       'きょうも、ちょっとずつ運ぼうね。',
      'なかよし':       'きみの重荷、ぼくもいっしょに持つよ。',
      'しんらい':       '小さくても、きみのことは支えられる。',
      '相棒':           'きみといると、手のひらの上が世界一だ。',
    },
    majinaikarasu: {
      'であったばかり': '……カア。ちいさな祈りを、ひとつ。',
      'きになる':       'きょうにいい風、ひとつ呼んでおくね。',
      'なかよし':       'きみの願い、そっとまじないにのせるよ。',
      'しんらい':       'わるいものは、ぼくが追いはらう。',
      '相棒':           'きみとのご縁、いちばん強いまじないだ。',
    },
    urokorisuryu: {
      'であったばかり': '……ちょろっ。木の実、ためていこ。',
      'きになる':       'きょうのぶん、ちょこっと集めよう。',
      'なかよし':       'きみといると、うろこがつやつやするよ。',
      'しんらい':       'とっておきの木の実、きみにあげる。',
      '相棒':           'きみと集めた宝、ぜんぶきらきらしてる。',
    },
    // ── 第3弾 Batch 4（20体）※outputs/buddy_lines_uncovered.tsv の Batch 4 ──
    kodaihaniwa: {
      'であったばかり': '……ふむ。急がずとも、時はある。',
      'きになる':       'きょうも、ひと仕事。土のように、こつこつとな。',
      'なかよし':       'きみの歩み、古き目で見守っておる。',
      'しんらい':       '千年見てきたが、きみは特別じゃ。',
      '相棒':           'きみと過ごす今こそ、いちばんの宝じゃよ。',
    },
    kaerusennin: {
      'であったばかり': '……ケロ。まあ、ゆるりといこうかの。',
      'きになる':       'きょうの一歩、それで十分じゃよ。',
      'なかよし':       'きみの成長、蓮の上から見ておる。',
      'しんらい':       '迷うたら、わしの池においで。',
      '相棒':           'きみと過ごす日々が、わしの悟りじゃ。',
    },
    suyasuyanomu: {
      'であったばかり': '……ぐぅ。ん、そっと始めよ。',
      'きになる':       'きょうも、ぬくぬくいこうね。',
      'なかよし':       'きみのそばだと、ぐっすりなんだ。',
      'しんらい':       'つかれたら、土のお布団かしてあげる。',
      '相棒':           'きみといる夢、いつまでも見ていたいな。',
    },
    irukahakase: {
      'であったばかり': '……キュイ。ちょっと、実験してみる？',
      'きになる':       'きょうの発見、ひとつ記録しよう。',
      'なかよし':       'きみといると、いい仮説がひらめくよ。',
      'しんらい':       'きみのことは、ぼくがいちばん研究済みさ。',
      '相棒':           'きみとの毎日が、最高の大発見だよ。',
    },
    kogarasiusagi: {
      'であったばかり': '……こがらし、ひとつ。さむくない？',
      'きになる':       'きょうも、そっと寄り添っていい？',
      'なかよし':       'きみといると、木枯らしもあたたかいな。',
      'しんらい':       '寒い日は、ぼくが風よけになるよ。',
      '相棒':           'きみのそばが、いちばんあったかい場所だ。',
    },
    honewanko: {
      'であったばかり': '……カタッ。わん。ほね、ひろってくる？',
      'きになる':       'きょうも、しっぽふって待ってるよ。',
      'なかよし':       'きみのそばが、ぼくのいちばんの居場所。',
      'しんらい':       'どこまでも、きみについていくワン！',
      '相棒':           'いつまでも、きみのそばでしっぽを振りたいよ。',
    },
    mizugumo: {
      'であったばかり': '……すい。水の上、そっと歩こう。',
      'きになる':       'きょうも、しずかに一歩ずつ。',
      'なかよし':       'きみといると、波紋もおだやかだね。',
      'しんらい':       'どんな水面も、きみとなら渡れる。',
      '相棒':           'きみと歩くこの水面、きらきらしてる。',
    },
    medamarantan: {
      'であったばかり': '……ぱち。暗くても、照らしてあげる。',
      'きになる':       'きょうも、足もと照らしておくね。',
      'なかよし':       'きみのこと、ずっと見守ってるよ。',
      'しんらい':       '迷っても平気。ぼくが道を照らす。',
      '相棒':           'きみの行く先、いつまでも灯していたい。',
    },
    koorinotonakai: {
      'であったばかり': '……ふう、白い息。ゆっくり行こう。',
      'きになる':       'きょうも、きみに何か届けたいな。',
      'なかよし':       'きみといると、雪道もあたたかいよ。',
      'しんらい':       'どんな遠くへも、きみを乗せて走る。',
      '相棒':           'きみへのおくりもの、毎日そばにいることだよ。',
    },
    yoidoresiidora: {
      'であったばかり': '……ふぃ〜。まあまあ、気楽にな。',
      'きになる':       'きょうも、ゆる〜り波にゆられよ。',
      'なかよし':       'きみといると、ごきげんになっちゃう。',
      'しんらい':       'きみとなら、荒波もごきげんに越えられるさ。',
      '相棒':           'きみとの時間が、いちばんいい心地だよ。',
    },
    marutabiibaa: {
      'であったばかり': '……こつ。まずは一本、積もうか。',
      'きになる':       'きょうも、ちいさくダム作りだ。',
      'なかよし':       'きみと組むと、いい仕事になるなあ。',
      'しんらい':       'きみの居場所は、ぼくが丈夫に作るよ。',
      '相棒':           'きみと築いたこのダム、りっぱなもんだ。',
    },
    nazonazosufinkusu: {
      'であったばかり': '……ひとつ、なぞなぞ。ときあかす？',
      'きになる':       'きょうの答え、いっしょに探そう。',
      'なかよし':       'きみとなら、どんな謎も楽しいね。',
      'しんらい':       'きみは、ぼくの解けない魅力の謎さ。',
      '相棒':           'きみとの日々こそ、いちばん素敵な答えだ。',
    },
    pikapikabii: {
      'であったばかり': '……ぶんっ。ちょっと、蜜あつめる？',
      'きになる':       'きょうも、ちいさくひとっ飛び♪',
      'なかよし':       'きみといると、羽がぴかぴか光るよ。',
      'しんらい':       'きみのために、あまい蜜ためてるんだ。',
      '相棒':           'きみとの毎日、いちばん甘くて輝いてる。',
    },
    hyoutanntanuki: {
      'であったばかり': '……ぽんっ。まあ、お茶でもどう？',
      'きになる':       'きょうも、ひょうたんから福を出そ。',
      'なかよし':       'きみといると、ついつい踊りたくなる。',
      'しんらい':       'きみのぶんの福、たっぷり詰めとくよ。',
      '相棒':           'きみといる毎日が、いちばんの福だなあ。',
    },
    nejiretunoyagi: {
      'であったばかり': '……めぇ。まあ、ぼちぼち登ろう。',
      'きになる':       'きょうも一歩、踏みしめていこう。',
      'なかよし':       'きみとなら、けわしい坂もへっちゃら。',
      'しんらい':       'がんこだけど、きみの支えにはなるよ。',
      '相棒':           'きみと登ったこの道、最高の眺めだ。',
    },
    komainubebii: {
      'であったばかり': '……くぅん。ちいさいけど、守るよ。',
      'きになる':       'きょうも、きみのそばで番をするね。',
      'なかよし':       'きみのこと、ぼくがちゃんと守るんだ。',
      'しんらい':       'わるいものは、ぼくが追いはらうよ。',
      '相棒':           'きみのいる場所が、ぼくの守る神社だよ。',
    },
    tibinaaga: {
      'であったばかり': '……しゅる。そっと、とぐろ巻くね。',
      'きになる':       'きょうも、ちょっとだけ近づいていい？',
      'なかよし':       'きみのそばは、とても落ち着くんだ。',
      'しんらい':       'きみのこと、そっと巻いて守りたい。',
      '相棒':           'きみと過ごす時間に、そっと寄り添うよ。',
    },
    oniuupaaruupaa: {
      'であったばかり': '……ぽけー。あ、こんにちは。',
      'きになる':       'きょうも、ぷかぷかしてよ。',
      'なかよし':       'きみといると、なんだか安心するよ。',
      'しんらい':       'きみのペースで、のんびりいこうね。',
      '相棒':           'きみといる時間、ずーっとにこにこだ。',
    },
    arupakadaitouryou: {
      'であったばかり': '……ふむ。ようこそ。まあ、楽にな。',
      'きになる':       'きょうの公約。ひと休みも大事、だ。',
      'なかよし':       'きみの頑張り、しかと承認しよう。',
      'しんらい':       'きみのことは、この国の宝と認定する。',
      '相棒':           'きみとなら、いい未来をつくっていけるよ。',
    },
    mayoityou: {
      'であったばかり': '……ひらり。どこへ行こうか、まよい中。',
      'きになる':       'きょうも、ふわりと寄り道しよ。',
      'なかよし':       'きみといると、迷いも楽しくなるね。',
      'しんらい':       '道にまよっても、ぼくがひらひら導くよ。',
      '相棒':           'きみのそばが、ぼくのたどりつく場所だよ。',
    },
    // ── 第3弾 Batch 5（7体・ラスト）※これで全100体の個体別セリフ完成 ──
    edisonpanda: {
      'であったばかり': '……ぴこん。まずは試してみるのが発明さ。',
      'きになる':       'きょうも実験、ひとつ。うまくいけば拍手！',
      'なかよし':       'しっぱいも、りっぱな発明の材料だよ。',
      'しんらい':       'きみのひらめき、ぼくが形にしてみせる。',
      '相棒':           'きみとの発明ノート、傑作ばかりだ。',
    },
    gekkabyakko: {
      'であったばかり': '……月がきれいだ。歩むなら、今宵から。',
      'きになる':       '白き牙は、きみを守るために静かに光る。',
      'なかよし':       '月夜の下、きみの静けさは美しいな。',
      'しんらい':       'この牙も爪も、きみを守るためにある。',
      '相棒':           '月が満ちるたび、きみの歩みを見守ろう。',
    },
    kimerachiitaa: {
      'であったばかり': '……ガルル。ゆっくりでいい、風に慣れよう。',
      'きになる':       'きょうは軽く、風を追ってみるか。',
      'なかよし':       'きみと駆けると、野性も牙をおさめる。',
      'しんらい':       'この脚、きみの隣を走るためにある。',
      '相棒':           'どんな速さも、きみとなら怖くないんだ。',
    },
    taimuvanpaia: {
      'であったばかり': '……こんばんは。時は、あわてず刻もう。',
      'きになる':       'きょうの一分、むだにはしないさ。',
      'なかよし':       'きみと過ごす時間だけは、大切にしたい。',
      'しんらい':       '永い時を生きても、退屈しないよ。きみとなら。',
      '相棒':           'きみと刻むこの時が、永遠より愛おしい。',
    },
    piisugenbu: {
      'であったばかり': '……ゆるり。あわてず、亀の歩みで。',
      'きになる':       'きょうも、おだやかに一歩ずつな。',
      'なかよし':       'きみの心が乱れた時は、盾になろう。',
      'しんらい':       'どんと構えていい。ぼくが支えだ。',
      '相棒':           'きみと築くこの平穏、千年でも守るよ。',
    },
    kouhukufenikkusu: {
      'であったばかり': '……ふわり。しあわせは、小さな火から。',
      'きになる':       'きょうのよろこび、ひとつ見つけよう。',
      'なかよし':       'きみの笑顔が、ぼくの羽を輝かせる。',
      'しんらい':       '落ちこんでも大丈夫。何度でも昇るよ。',
      '相棒':           'きみといる今が、ぼくのいちばんの幸福だ。',
    },
    gokigentibinezumi: {
      'であったばかり': '……ちゅう♪ きょうも、ごきげんでいこ。',
      'きになる':       'ちいさなうれしいこと、みつけた？',
      'なかよし':       'きみがわらうと、ぼくもうれしくなる。',
      'しんらい':       'きみのごきげん、ぼくがふやすからね。',
      '相棒':           'きみといるだけで、まいにちごきげんだよ。',
    },
  };
  function getBuddyLine(id, tierName) {
    const m = BUDDY_LINES[id];
    return (m && m[tierName]) || null;   // 無ければ null（呼び出し側で共通トーンにフォールバック）
  }

  const HOME_LINE_TEMPLATES = [
    { id:'home_return_1', topic:'return', push:true, text:"ひと休みできた？ 今日は5分から始めてみよう。" },
    { id:'home_return_2', topic:'return', push:true, text:"{days}日ぶりの旅だね。今日は小さく始めよう。" },
    { id:'home_return_3', topic:'return', push:true, text:"また歩き出す日、待ってたよ。5分だけ、いっしょにどう？" },
    { id:'home_fresh_1', topic:'fresh', push:true, text:"{fresh}のはじまり。最初の一歩は5分でいいよ。" },
    { id:'home_fresh_2', topic:'fresh', push:true, text:"{fresh}の地図は真っ白。どこから歩こうか。" },
    { id:'home_fresh_3', topic:'fresh', push:true, text:"{fresh}だね。きみの最初の足あと、楽しみにしてる。" },
    { id:'home_egg_near_1', topic:'egg_near', push:true, text:"{egg}、あとひと目盛りで孵りそうだよ。" },
    { id:'home_egg_near_2', topic:'egg_near', push:true, text:"{egg}が、もうすぐ動き出しそう。きみの集中を待ってる。" },
    { id:'home_egg_near_3', topic:'egg_near', push:true, text:"{egg}の中で、何かがことこと鳴ってる。あと少し。" },
    { id:'home_usual_1', topic:'usual', push:true, text:"いつもの時間だね。席、あたためておいたよ。" },
    { id:'home_usual_2', topic:'usual', push:true, text:"この時間のきみは、よく集中してるよね。" },
    { id:'home_usual_3', topic:'usual', push:true, text:"そろそろ、いつもの旅の時間かな。" },
    { id:'home_continue_1', topic:'continue', push:true, text:"昨日の{genre}、続きを5分だけのぞいてみる？" },
    { id:'home_continue_2', topic:'continue', push:true, text:"昨日は{mins}分歩いたね。今日も少しだけ、いっしょに。" },
    { id:'home_continue_3', topic:'continue', push:true, text:"昨日の足あとが、ほんのりあたたかいよ。" },
    { id:'home_start_1', topic:'start', push:true, text:"今日の最初の一歩、5分からどう？" },
    { id:'home_start_2', topic:'start', push:true, text:"小さく始めても、ちゃんと旅は進むよ。" },
    { id:'home_start_3', topic:'start', push:true, text:"まずは5分。合わなければ、そこでやめていいよ。" },
    { id:'home_done_today_1', topic:'done_today', push:false, text:"今日はもう{todayMins}分歩いたね。いい日だ。" },
    { id:'home_done_today_2', topic:'done_today', push:false, text:"今日のきみ、ちゃんと進んでるよ。" },
    { id:'home_done_today_3', topic:'done_today', push:false, text:"今日の足あと、ちゃんと残ってるよ。" },
    { id:'home_morning_1', topic:'morning', push:false, text:"おはよう。今日もよろしくね。" },
    { id:'home_morning_2', topic:'morning', push:false, text:"朝の光、気持ちいいね。" },
    { id:'home_morning_3', topic:'morning', push:false, text:"おはよう。顔を見られてうれしいよ。" },
    { id:'home_day_1', topic:'day', push:false, text:"こんにちは。ひと息ついてる？" },
    { id:'home_day_2', topic:'day', push:false, text:"昼の風が気持ちいいね。" },
    { id:'home_day_3', topic:'day', push:false, text:"やあ。今日はどんな日？" },
    { id:'home_night_1', topic:'night', push:false, text:"こんばんは。今日もおつかれさま。" },
    { id:'home_night_2', topic:'night', push:false, text:"夜は静かだね。ゆっくりしていこう。" },
    { id:'home_night_3', topic:'night', push:false, text:"来てくれてうれしいな。夜もよろしくね。" },
    { id:'home_memory_1', topic:'memory', push:false, text:"「{memory}」のこと、ときどき思い出すんだ。" },
    { id:'home_memory_2', topic:'memory', push:false, text:"「{memory}」、覚えてる？" },
    { id:'home_memory_3', topic:'memory', push:false, text:"きみと過ごした「{memory}」、大切にしてるよ。" },
    { id:'home_buddy_1', topic:'buddy', push:false, text:"{buddy}" },
  ];

  const HOME_DAY_MS = 86400000;
  function homeDayNumber(day) {
    const [year, month, date] = day.split('-').map(Number);
    return Date.UTC(year, month - 1, date) / HOME_DAY_MS;
  }

  function homeBuddyLine(lines, day, offset = 0) {
    if (!lines.length) return null;
    const index = (homeDayNumber(day) + offset) % lines.length;
    return lines[(index + lines.length) % lines.length];
  }

  function unlockedBuddyLines(id, bond) {
    return O.BOND_TIERS.filter(tier => bond >= tier.min)
      .map(tier => getBuddyLine(id, tier.name)).filter(Boolean);
  }

  function unlockedMemoryTitles(id, bond) {
    return O.BOND_TIERS.filter(tier => bond >= tier.min)
      .map(tier => getBondMemory(id, tier.min)?.title).filter(Boolean);
  }

  function composeHomeLine(ctx) {
    const { now, today, history, historyDetails, genres, warmEgg, timerIdle, memories, buddyLines, state } = ctx;
    const hour = now.getHours();
    const todayMins = history[today] ?? 0;
    const nowMs = now.getTime();
    const pushCount = state.homePush?.day === today ? state.homePush.count : 0;
    const lastPushAt = state.homePush?.at;
    const push = todayMins === 0 && timerIdle === true && pushCount < 2
      && (lastPushAt == null || nowMs - lastPushAt >= 3 * 3600000);
    const values = { todayMins };
    let topic;
    let earlyUsual = false;

    if (push) {
      const previousDay = Object.keys(history).filter(day => day < today && history[day] > 0).sort().pop();
      const daysAway = previousDay ? homeDayNumber(today) - homeDayNumber(previousDay) : 0;
      const fresh = now.getDate() === 1 ? '新しい月' : now.getDay() === 1 ? '新しい週' : null;
      if (daysAway >= 2) {
        topic = 'return';
        values.days = daysAway;
      } else if (fresh) {
        topic = 'fresh';
        values.fresh = fresh;
      } else if (warmEgg?.left === 1) {
        topic = 'egg_near';
        values.egg = warmEgg.name;
      } else {
        const nextHour = (hour + 1) % 24;
        let usualDays = 0;
        let nextHourDays = 0;
        for (const [day, detail] of Object.entries(historyDetails || {})) {
          const daysAgo = homeDayNumber(today) - homeDayNumber(day);
          if (!(daysAgo >= 1 && daysAgo <= 14)) continue;
          if (detail?.hourMins?.[hour] > 0) usualDays++;
          if (detail?.hourMins?.[nextHour] > 0) nextHourDays++;
        }
        if (usualDays >= 3 || nextHourDays >= 3) {
          topic = 'usual';
          earlyUsual = usualDays < 3;
        } else if (daysAway === 1) {
          topic = 'continue';
          values.mins = history[previousDay];
          const [longestGenre] = Object.entries(historyDetails?.[previousDay]?.genres || {})
            .sort((a, b) => b[1] - a[1]);
          if (longestGenre) values.genre = genres.find(genre => genre.id === longestGenre[0])?.name || '学習';
        } else {
          topic = 'start';
        }
      }
    } else {
      const time = hour < 5 || hour >= 18 ? 'night' : hour < 11 ? 'morning' : 'day';
      values.memory = homeBuddyLine(memories, today);
      values.buddy = buddyLines.length >= 2 ? homeBuddyLine(buddyLines, today, 1) : null;
      const topics = [todayMins > 0 && 'done_today', time, values.memory && 'memory', values.buddy && 'buddy'].filter(Boolean);
      topic = topics[(topics.indexOf(state.homeLastTopic) + 1) % topics.length];
    }

    const lines = HOME_LINE_TEMPLATES.filter(line => line.topic === topic);
    const turn = state.homeTurn[topic];
    const first = earlyUsual ? 2 : Number.isInteger(turn) && turn >= 1 && turn <= lines.length ? turn - 1 : 0;
    for (let offset = 0; offset < (earlyUsual ? 1 : lines.length); offset++) {
      const index = (first + offset) % lines.length;
      const template = lines[index];
      const keys = [...template.text.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
      if (keys.some(key => values[key] == null || values[key] === '')) continue;
      return {
        id: template.id,
        text: template.text.replace(/\{(\w+)\}/g, (_, key) => values[key]),
        topic,
        push,
        state: {
          homeTurn: earlyUsual ? { ...state.homeTurn } : { ...state.homeTurn, [topic]: (index + 1) % lines.length + 1 },
          homeLastTopic: push ? '' : topic,
          homePush: push ? { day: today, count: pushCount + 1, at: nowMs } : state.homePush,
        },
      };
    }
    return null;
  }
  O.HOME_LINE_TEMPLATES = HOME_LINE_TEMPLATES;
  O.composeHomeLine = composeHomeLine;
  O.homeBuddyLine = homeBuddyLine;

  const LINE_TEMPLATES = [
    { id:'week_start_1', topic:'week_start', text:'先週は{studyDays}日、{time}歩いたね。{place}' },
    { id:'week_start_2', topic:'week_start', text:'先週の旅は{time}。{place}' },
    { id:'week_start_3', topic:'week_start', text:'{studyDays}日ぶんの足あとが、先週に残っているよ。{place}' },
    { id:'recall_1', topic:'recall', text:'{when}のきみが世界樹に残した「{cue}」。覚えてる？' },
    { id:'recall_2', topic:'recall', text:'「{cue}」……{when}の焚き火で書いていたね。中身、出てくる？' },
    { id:'recall_3', topic:'recall', text:'世界樹に残っている「{cue}」。どんなことだったっけ。' },
    { id:'starter_given', topic:'starter_given', text:'よくがんばったね。はじまりの卵が、あたたまってきたよ。あと{left}分温めたら、生まれるんだ。' },
    { id:'first_hatch_farewell', topic:'first_hatch_farewell', text:'これからは、この子がきみと歩くよ。わたしは世界樹のそばにいるね。' },
    { id:'hatched_1', topic:'hatched', text:'{name}、はじめまして。ここはあたたかいよ。' },
    { id:'hatched_2', topic:'hatched', text:'{name}が目を開けたよ。きみが見えたかな。' },
    { id:'hatched_3', topic:'hatched', text:'火のそばに、{name}の座る場所もできたね。' },
    { id:'warm_full_1', topic:'warm_full', text:'{egg}の目盛りがいっぱい。もうすぐ会えるね。' },
    { id:'warm_full_2', topic:'warm_full', text:'{egg}が小さく揺れたよ。中からごあいさつかな。' },
    { id:'warm_full_3', topic:'warm_full', text:'{egg}の殻に、小さなひびが入ったよ。' },
    { id:'warm_near_1', topic:'warm_near', text:'{egg}が孵るまで、あと{left}分ぶんの集中だね。' },
    { id:'warm_near_2', topic:'warm_near', text:'{egg}はあとひと目盛り。火のそばでぬくぬく。' },
    { id:'warm_near_3', topic:'warm_near', text:'{egg}の中から、どんな子が顔を出すかな。' },
    { id:'long_focus_1', topic:'long_focus', text:'{mins}分、ひとつのことに向き合っていたんだね。' },
    { id:'long_focus_2', topic:'long_focus', text:'{mins}分の集中が終わって、今は火のそば。' },
    { id:'long_focus_3', topic:'long_focus', text:'{mins}分ぶんの旅のあと。肩をゆるめてひと休み。' },
    { id:'return_1', topic:'return', text:'おかえり。火のそば、空いてるよ。' },
    { id:'return_2', topic:'return', text:'{days}日ぶりの焚き火。あたたかいね。' },
    { id:'return_3', topic:'return', text:'きみが来た。ここでひと息つこうか。' },
    { id:'first_today_1', topic:'first_today', text:'今日のひと区切り。火のそばでひと休み。' },
    { id:'first_today_2', topic:'first_today', text:'今日最初の焚き火は、こんな色。' },
    { id:'first_today_3', topic:'first_today', text:'ひとつ終わったね。薪がぱちっと鳴ったよ。' },
    { id:'eggless_1', topic:'eggless', text:'今日は卵のいない焚き火。きみの席は空いてるよ。' },
    { id:'eggless_2', topic:'eggless', text:'またすごろくのマスで、卵に出会うこともあるよ。' },
    { id:'eggless_3', topic:'eggless', text:'卵のかごが空っぽだ。火のそばが少し広いね。' },
    { id:'yesterday_1', topic:'yesterday', text:'昨日は{genre}に{mins}分。そんな一日だったね。' },
    { id:'yesterday_2', topic:'yesterday', text:'昨日の{genre}、ふと浮かぶことはあるかな。' },
    { id:'yesterday_3', topic:'yesterday', text:'昨日も、{mins}分ぶんの旅をしていたね。' },
    { id:'time_morning_1', topic:'time_morning', text:'朝の空気はひんやり。火のそばはあたたかい。' },
    { id:'time_morning_2', topic:'time_morning', text:'朝の光が、足もとまで来てるよ。' },
    { id:'time_morning_3', topic:'time_morning', text:'鳥の声がする。ここで少し聞いていようか。' },
    { id:'time_day_1', topic:'time_day', text:'昼の風に、煙がゆっくり流れていく。' },
    { id:'time_day_2', topic:'time_day', text:'明るいうちは、焚き火の色も淡いね。' },
    { id:'time_day_3', topic:'time_day', text:'日なたと火のそば、どっちもあたたかいね。' },
    { id:'time_night_1', topic:'time_night', text:'夜の火は、少し離れてもよく見えるね。' },
    { id:'time_night_2', topic:'time_night', text:'暗くなると、薪の音がよく聞こえる。' },
    { id:'time_night_3', topic:'time_night', text:'火の粉がひとつ、夜空にのぼっていったよ。' },
    { id:'memory_1', topic:'memory', text:'「{memory}」のこと、ふと思い出したよ。' },
    { id:'memory_2', topic:'memory', text:'きみは「{memory}」のどんな場面を覚えてる？' },
    { id:'memory_3', topic:'memory', text:'旅の思い出をひとつ開くなら、今日は「{memory}」。' },
    // 決めゼリフは前置きを付けずにそのまま出す（BUDDY_LINES の一言）
    { id:'buddy_1', topic:'buddy', text:'{buddy}' },
  ];

  function composeLine(ctx) {
    const { speaker, tierName, hour, warm, hatched, yesterday, weekStart, recall } = ctx;
    const eggDef = O.EGG_MASTER.find(egg => egg.id === warm?.eggId);
    const pipsLeft = warm ? warm.goal - warm.after : 0;
    const event = [
      [speaker.isFairy && ctx.firstHatchFarewell, 'first_hatch_farewell'],
      [speaker.isFairy && ctx.starterJustGiven, 'starter_given'],
      [hatched, 'hatched'],
      [warm?.full, 'warm_full'],
      [pipsLeft === 1, 'warm_near'],
      [weekStart, 'week_start'],
      [ctx.daysAway >= 2, 'return'],
      [recall, 'recall'],
      [ctx.mins >= 50, 'long_focus'],
      [ctx.firstToday, 'first_today'],
      [ctx.eggless, 'eggless'],
    ].find(([applies]) => applies)?.[1];

    const recent = O.getRecentLines();
    const tier = O.BOND_TIERS.find(entry => entry.name === tierName);
    const memory = speaker.isFairy ? null : getBondMemory(speaker.id, tier?.min)?.title;
    const buddy = speaker.isFairy ? null : getBuddyLine(speaker.id, tierName);
    const time = hour < 5 || hour >= 18 ? 'time_night' : hour < 11 ? 'time_morning' : 'time_day';
    const topics = event ? [event] : [
      yesterday && 'yesterday', time, memory && 'memory', buddy && 'buddy',
    ].filter(Boolean);
    // 最後に話した候補の次から巡回し、直近の型は飛ばす。
    const lastLine = LINE_TEMPLATES.find(line => line.id === recent[recent.length - 1]);
    const start = topics.indexOf(lastLine?.topic) + 1;
    const orderedTopics = [...topics.slice(start), ...topics.slice(0, start)];
    const candidates = orderedTopics.flatMap(topic => LINE_TEMPLATES.filter(line => line.topic === topic));
    const selected = candidates.find(line => !recent.includes(line.id))
      || candidates.reduce((oldest, line) =>
        recent.lastIndexOf(line.id) < recent.lastIndexOf(oldest.id) ? line : oldest);

    const values = {
      name: hatched?.name || speaker.name,
      egg: eggDef?.name || '卵',
      // 生まれるまでの残り分（目盛りの途中の分も含める）。warm_near（残り1目盛り）では従来と同じ値
      left: warm ? Math.max(1, (warm.goal - warm.after) * (eggDef?.pipMins ?? O.WARM_MINS_PER_PIP)
        - (O.getEgg(warm.uid)?.warmMins || 0)) : 0,
      mins: selected.topic === 'yesterday' ? yesterday.mins : ctx.mins,
      genre: yesterday?.genre,
      days: ctx.daysAway,
      studyDays: weekStart?.studyDays,
      time: weekStart?.time,
      place: weekStart?.place,
      cue: recall?.cue,
      when: recall?.when,
      memory,
      buddy,
    };
    const text = selected.text;
    O.pushRecentLine(selected.id);
    return {
      id: selected.id,
      text: text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '').replace(/[{}]/g, ''),
      topic: selected.topic,
    };
  }
  O.composeLine = composeLine;

  // ── 学習開始/完了の個体別トーン（第1弾5体）。bond段階レベル(1〜5)で少し親密に ──
  //  未実装の体・未定義段階は null を返し、呼び出し側で共通トーン等へfallback。
  const BUDDY_TRIGGER_LINES = {
    guide_fairy: {
      timer_start:      { 1:'さあ、今日の一歩を照らそう。', 2:'ここから、ゆっくり始めよう。', 3:'きみのペースで、行ってみよう。', 4:'大丈夫、道はぼくが照らすよ。', 5:'きみとなら、どんな道も進める。始めよう。' },
      session_complete: { 1:'今日の一歩、ちゃんと道になったね。', 2:'よく進んだね。いい歩みだよ。', 3:'きみの一歩、確かに前へ向かってる。', 4:'ここまで来たきみ、すごいよ。', 5:'きみと歩いた今日、きれいな道になった。' },
    },
    echo_slime: {
      timer_start:      { 1:'はじめるよ。きみの声、聞こえてる。', 2:'はじめる、はじめる！いっしょにね。', 3:'よーい、どん！ぼくもはねるよ。', 4:'きみのやる気、こだまで返すよ！', 5:'いくよ！きみの“やる”、何回でも響かせる！' },
      session_complete: { 1:'できた、できた。がんばったね。', 2:'いいね！きみのがんばり、こだましたよ。', 3:'やりきった音、ちゃんと聞こえたよ。', 4:'すごいすごい！はねちゃうくらい！', 5:'きみの“できた”、ずーっとこだまし続けるよ。' },
    },
    hidamari_gorira: {
      timer_start:      { 1:'よし、あったかく始めよう。', 2:'無理せず、ぼちぼちいこうか。', 3:'いい調子だ。今日も一緒にな。', 4:'きみのペースでいい。背中は貸すよ。', 5:'きみとなら、どんな日もぽかぽかだ。始めよう。' },
      session_complete: { 1:'よし、いい顔だ。よくやったな。', 2:'ちゃんと積み上がってるぞ。えらい。', 3:'おつかれさん。いい汗かいたな。', 4:'きみの頑張り、ちゃんと見てたよ。', 5:'きみと過ごす今日も、あったかかったな。' },
    },
    mame_drako: {
      timer_start:      { 1:'小さな火をつけよう。まずは一歩だ。', 2:'よし、いくぞ！ひと踏ん張りだ。', 3:'のってきた！このまま燃えていこう！', 4:'おれも本気出す。きみと一緒にな！', 5:'相棒、いくぞ！今日も全力で燃えよう！' },
      session_complete: { 1:'いい火だったぞ。よくやった。', 2:'やりきったな！かっこよかったぞ。', 3:'きみの本気、ちゃんと見てた。最高だ。', 4:'うおー、燃えたな！さすが相棒！', 5:'きみとおれの火、今日もすげえ熱かった！' },
    },
    niji_slime: {
      timer_start:      { 1:'今日の時間に、きれいな色を足そう。', 2:'どんな色になるかな。始めてみよ。', 3:'きみと描く時間、楽しみだな。', 4:'きみの一歩に、そっと虹をかけるね。', 5:'さあ、七色の今日を、きみと始めよう。' },
      session_complete: { 1:'やったね。今日のがんばり、色になったよ。', 2:'きれいな一日だったね。よくやった。', 3:'きみの時間、虹みたいに残ってるよ。', 4:'きらきら増えたね。すごいよ、きみ。', 5:'きみと重ねた今日、最高の一色になった。' },
    },
    // ── trigger個体別 第2弾 Batch1（20体）※master順の未実装先頭20 ──
    tsuyukusa_pixie: {
      timer_start:      { 1:'そっと、はじめてみよ。', 2:'朝のしずくみたいに、ちいさく。', 3:'きみのペースで、いこ。', 4:'となりで、そっと見てるね。', 5:'きみとなら、朝みたいに気持ちよく始められる。' },
      session_complete: { 1:'ちゃんとできたね。えらい。', 2:'きょうの一滴、きれいだったよ。', 3:'きみのがんばり、朝露みたいに光ってる。', 4:'よくやったね。すごいよ。', 5:'きみと迎えた朝、いちばんきれいだったな。' },
    },
    amedama_slime: {
      timer_start:      { 1:'あまい気分で、はじめよ。', 2:'むりせず、ひとくちずつね。', 3:'きみとだと、なんでも甘くなる。', 4:'つかれたら、とかしてあげる。', 5:'きみと過ごす時間、はじめから甘いね。' },
      session_complete: { 1:'おつかれさま。あまいの、どうぞ。', 2:'よくがんばったね。ほっとするね。', 3:'きみの笑顔、あまくて好きだよ。', 4:'すごいね。とろけそうなくらい。', 5:'きみとの今日、いつまでも甘くやさしい。' },
    },
    nemuri_hitsuji: {
      timer_start:      { 1:'……ふぁ。そっと、はじめよ。', 2:'いち、にひき……よし、いこ。', 3:'きみとなら、しゃきっとできる。', 4:'むりしないで。となりにいるよ。', 5:'きみと始める朝、いい夢のつづきみたい。' },
      session_complete: { 1:'よくできたね。ゆっくり休も。', 2:'がんばったね。ふかふかで待ってる。', 3:'きみの一日、ちゃんと見てたよ。', 4:'えらいね。ぐっすり眠れそう。', 5:'きみとの今日、いい夢になりそうだよ。' },
    },
    korokoro_iwamogu: {
      timer_start:      { 1:'ころん。ひと掘り、いこう。', 2:'ぼちぼち、掘りはじめよ。', 3:'きみとだと、掘るのが楽しいな。', 4:'どんな岩でも、いっしょに崩そう。', 5:'きみとなら、地の底まで進めるよ。' },
      session_complete: { 1:'よし、ひと山越えたな。', 2:'こつこつ掘れたね。えらい。', 3:'きみの積み重ね、岩みたいに固いよ。', 4:'すごいな、よく掘りきった！', 5:'きみと掘ったこの道、りっぱなもんだ。' },
    },
    madoromi_kurage: {
      timer_start:      { 1:'ふよ……ゆっくり、はじめよ。', 2:'とろん。ちょっとだけ、ね。', 3:'きみの波に、そっと乗るよ。', 4:'むりのない速さで、ただよおう。', 5:'きみと漂うこの時間、心地いいね。' },
      session_complete: { 1:'ふわ、よくやったね。', 2:'いいながれだったね。おつかれ。', 3:'きみのがんばり、波に感じたよ。', 4:'すごいね。ぷかぷか嬉しい。', 5:'きみと漂った今日、いちばん穏やかだった。' },
    },
    nemuke_baku: {
      timer_start:      { 1:'わるい眠気は、食べとくよ。', 2:'すっきり、はじめよっか。', 3:'きみが集中できるよう、そばにいる。', 4:'気がかりは、ぼくが預かるよ。', 5:'きみの時間、いい夢みたいに守るね。' },
      session_complete: { 1:'おつかれさま。よくがんばった。', 2:'やりきったね。ゆっくり休も。', 3:'きみの一日、ちゃんと見届けたよ。', 4:'えらいね。いい夢が待ってる。', 5:'きみのがんばり、ぜんぶいい夢に変えるよ。' },
    },
    mayoke_fukurou: {
      timer_start:      { 1:'ホゥ。じゃまものは、寄せつけない。', 2:'さあ、はじめよう。見てるよ。', 3:'きみの集中、ぼくが守る。', 4:'気を散らすものは、ぼくが追う。', 5:'きみの時間、どんな夜も見張るよ。' },
      session_complete: { 1:'よくやった。見ていたよ。', 2:'ちゃんと進んだね。えらい。', 3:'きみのがんばり、この目で見届けた。', 4:'見事だ。きみは頼もしいな。', 5:'きみと過ごすこの時間、ずっと守りたい。' },
    },
    petit_mimic: {
      timer_start:      { 1:'パカッ。宝さがし、はじめる？', 2:'きょうのぶん、ためていこ。', 3:'きみとだと、宝もよく集まるね。', 4:'がんばりは、ぜんぶしまっとくよ。', 5:'きみといる時間が、いちばんの宝だ。' },
      session_complete: { 1:'おっ、ひとつ宝が増えたね。', 2:'よくやった、ごほうびあげちゃう。', 3:'きみのがんばり、宝箱いっぱいだ。', 4:'すごい！大当たりの一日だね。', 5:'この宝箱、きみとの思い出でいっぱいだ。' },
    },
    hosikuzukurage: {
      timer_start:      { 1:'ふわ。星ひとつ、拾ってみる？', 2:'きょうの光、ひとつ灯そう。', 3:'きみとだと、星がよく光るよ。', 4:'きみの夜空、ぼくが照らすね。', 5:'きみと漂う時間、星屑みたいにきれい。' },
      session_complete: { 1:'きらり。よくできたね。', 2:'きょうの光、ひとつ増えたよ。', 3:'きみのがんばり、夜空に増えてる。', 4:'すごいね。満天みたいだ。', 5:'きみと集めた星、いちばんの星屑だよ。' },
    },
    nejimakigoremu: {
      timer_start:      { 1:'カチ、コチ。動き出そう。', 2:'ねじ、ひと巻きから。', 3:'きみとだと、いい回転だ。', 4:'一定のリズムで、いこう。', 5:'きみのために、まわり続けるよ。' },
      session_complete: { 1:'よし、ちゃんと動いたな。', 2:'いい回転だった。おつかれ。', 3:'きみのリズム、狂いなく進んでる。', 4:'見事な仕事だ。えらいぞ。', 5:'きみと刻んだ今日、いい時計になった。' },
    },
    kinokorisu: {
      timer_start:      { 1:'ちょこん。ひとつ、拾お？', 2:'どんぐりみたいに、集めよ。', 3:'きみとだと、はかどるね。', 4:'きみのぶんも、集めておくよ。', 5:'きみといると、宝さがしみたいだ。' },
      session_complete: { 1:'たくさん拾えたね。えらい。', 2:'よくやった、ほくほくだね。', 3:'きみの積み上げ、しっかり見てたよ。', 4:'すごいね、大豊作だ！', 5:'きみと集めた今日、いちばんの宝物だ。' },
    },
    soyokazeferet: {
      timer_start:      { 1:'すー。ちょっと、風に乗ろ。', 2:'きょうはどっち行く？いこ。', 3:'きみとだと、追い風だね。', 4:'きみのペースで、軽くいこう。', 5:'きみの隣が、いちばんいい風だ。' },
      session_complete: { 1:'いい風だったね。おつかれ。', 2:'よく走ったね。えらい。', 3:'きみのがんばり、風で感じたよ。', 4:'すごい、すいすいだったね！', 5:'きみと駆けた今日、最高に気持ちよかった。' },
    },
    koripengin: {
      timer_start:      { 1:'すい。あわてず、いこう。', 2:'きょうもひんやり、ゆっくりね。', 3:'きみとだと、いいペースだ。', 4:'落ち着いていこう。ぼくがいる。', 5:'きみとなら、寒い日もあったかい。' },
      session_complete: { 1:'よくやったね。ひと休みしよ。', 2:'いいペースだった。おつかれ。', 3:'きみの冷静さ、頼もしいよ。', 4:'見事だね。すいすいだった。', 5:'きみと過ごす今日、あったかい気持ちだ。' },
    },
    ponpokotanukin: {
      timer_start:      { 1:'ぽんっ。気楽に、いこか。', 2:'ぽこぽこ♪ ひとつ、いっとく？', 3:'きみとだと、のってくるなァ。', 4:'おなかの太鼓で、応援するよ。', 5:'相棒、いくぞ！お祭りみたいにな！' },
      session_complete: { 1:'よくやった！ぽんぽん。', 2:'いいねいいね、大成功だ！', 3:'きみのがんばり、ばっちり見てた。', 4:'すごいぞ、踊りたくなるなァ！', 5:'きみといる今日も、お祭りみたいだ！' },
    },
    chibigurifon: {
      timer_start:      { 1:'ふん。小さいけど、やるよ。', 2:'ちょっと、飛んでみようか。', 3:'きみとなら、高く行けそう。', 4:'ぼくの翼、きみのために広げる。', 5:'相棒、いくよ！大空まで！' },
      session_complete: { 1:'よくやった。ぼくも見てたよ。', 2:'ちゃんと飛べたね。えらい。', 3:'きみのがんばり、翼で感じた。', 4:'すごいぞ、高く飛べたね！', 5:'きみと目指す空、もうすぐそこだ。' },
    },
    hapakamereon: {
      timer_start:      { 1:'…そっと、はじめよ。', 2:'こっそり、応援してる。', 3:'きみの前なら、隠れずいられる。', 4:'となりで、ちゃんと見てるよ。', 5:'きみといると、色がぱっと明るくなる。' },
      session_complete: { 1:'できたね。えらいよ。', 2:'よくがんばった。見てたよ。', 3:'きみのがんばり、ちゃんと見えてる。', 4:'すごいね。色が輝いてるよ。', 5:'きみと過ごす今日、いちばん鮮やかだ。' },
    },
    mizutamakabankuru: {
      timer_start:      { 1:'ぽわ。ひとつ、ひらめこ。', 2:'額の宝石、きょうも光ってる。', 3:'きみとだと、いい考えが浮かぶ。', 4:'きみのアイデア、いっしょに磨こう。', 5:'きみとぼくで、宝石みたいな日にしよ。' },
      session_complete: { 1:'きらり。よくできたね。', 2:'いいひらめきだった。おつかれ。', 3:'きみのがんばり、きらきらしてる。', 4:'すごいね、宝石みたいだ。', 5:'きみと磨いた今日、最高の輝きだよ。' },
    },
    sabinejiinpu: {
      timer_start:      { 1:'ギィ。ちょっとサビてるけど、やる。', 2:'ネジ、ひと締めから。', 3:'きみとだと、油がさしたみたい。', 4:'きみとなら、ガタつかないよ。', 5:'きみとなら、どんなガタつきも直せる。' },
      session_complete: { 1:'よし、ちゃんと回ったな。', 2:'いい仕事だった。おつかれ。', 3:'きみのがんばり、しっかり見てた。', 4:'見事だ、なめらかだったな！', 5:'きみと直した今日、いい調子だ。' },
    },
    moguransa: {
      timer_start:      { 1:'ずぼっ。ひと掘り、いこう。', 2:'こつこつ、掘りはじめよ。', 3:'きみのがんばり、地中で感じる。', 4:'どんな壁も、ぼくが掘るよ。', 5:'きみとなら、地の果てまで掘れる。' },
      session_complete: { 1:'よし、掘りきったな。', 2:'いい仕事だった。えらい。', 3:'きみの積み重ね、ちゃんと届いてる。', 4:'すごいぞ、突き進んだね！', 5:'きみと掘ったこの道、遠くまで続いてる。' },
    },
    sirotamayuniko: {
      timer_start:      { 1:'こんにちは。ゆっくり、はじめよ。', 2:'角がね、ちょっと光ったよ。', 3:'きみの願い、そっと後押しする。', 4:'きみのそばだと、角がよく光る。', 5:'きみと歩く道、いつもやさしく光ってる。' },
      session_complete: { 1:'よくできたね。えらい。', 2:'いいがんばりだった。おつかれ。', 3:'きみのがんばり、角が照らしてる。', 4:'すごいね、まぶしいくらいだ。', 5:'きみと過ごす今日、いちばん白く輝いてる。' },
    },
    // ── trigger個体別 第2弾 Batch2（20体）※master順の未実装 21〜40 ──
    hotaruuruhu: {
      timer_start:      { 1:'ぽう。ひとつ、灯そうか。', 2:'足もと、照らしておくね。', 3:'きみの集中、ぼくの光がまもる。', 4:'迷っても平気。先に光ってるよ。', 5:'きみの道、ずっと灯し続けるよ。始めよう。' },
      session_complete: { 1:'よく灯したね。おつかれ。', 2:'いい光だった。ちゃんと進んだね。', 3:'きみのがんばり、暗くても見えてたよ。', 4:'見事だ。まぶしいくらいだったよ。', 5:'きみと照らした今日、きれいな夜になった。' },
    },
    kazekiritubaneryu: {
      timer_start:      { 1:'すいっ。風、きってみる？', 2:'きょうはどこ行く？さきに見てくる。', 3:'きみとなら、追い風になれる。', 4:'おそくても平気。きみのペースで。', 5:'きみの隣が、いちばんいい空だ。飛ぼう。' },
      session_complete: { 1:'いいフライトだったね。おつかれ。', 2:'よく飛んだね。えらい。', 3:'きみのがんばり、風で感じたよ。', 4:'見事だ、ぐんと伸びたね！', 5:'きみと切ったこの空、最高だったよ。' },
    },
    kuristalrabit: {
      timer_start:      { 1:'ぴょこ。そっと、はじめよ。', 2:'きょうも、ちいさくひと跳ね。', 3:'きみといると、澄んだ音がする。', 4:'きみの前なら、安心して跳ねられる。', 5:'きみとの時間、透きとおってきれい。始めよ。' },
      session_complete: { 1:'きれいに跳べたね。えらい。', 2:'いい音だった。よくやったね。', 3:'きみのがんばり、澄んで響いてる。', 4:'すごいね、きらきらしてる。', 5:'きみと過ごす今日、透きとおってきれいだよ。' },
    },
    donguritorent: {
      timer_start:      { 1:'よいしょ。ゆっくり、根をはろう。', 2:'きょうも一枚、葉をふやそ。', 3:'あわてない。少しずつでいい。', 4:'きみの成長、そばで見守るよ。', 5:'きみと育てるこの森、大きくなるね。' },
      session_complete: { 1:'よく育ったね。ひと息つこ。', 2:'いい一日だった。えらい。', 3:'きみの成長、年輪みたいに刻まれてる。', 4:'見事だ、ぐんと伸びたね。', 5:'きみと育てたこの森、りっぱになったよ。' },
    },
    huwakumoramu: {
      timer_start:      { 1:'ふわぁ。むりせず、ぷかぷか。', 2:'きょうも、やわらかくいこ。', 3:'きみとだと、心も軽くなる。', 4:'重荷は、雲みたいに軽くするね。', 5:'きみといると、空までふわっと上がれそう。' },
      session_complete: { 1:'ふわ、よくやったね。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ふんわり届いてるよ。', 4:'すごいね、雲の上の気分だ。', 5:'きみと過ごす今日、いちばんやわらかい。' },
    },
    hinokosaramanda: {
      timer_start:      { 1:'ぱち。ちいさく、火をつけよ。', 2:'ひとがんばり、いってみる？ぼくも燃える。', 3:'きみのやる気、あたためるよ。', 4:'消えかけても平気。火はつぐよ。', 5:'きみとぼくの火、いくよ。燃やそう。' },
      session_complete: { 1:'いい火だったね。よくやった。', 2:'ちゃんと燃えたね。えらい。', 3:'きみのやる気、ずっと感じてたよ。', 4:'見事だ、熱かったね！', 5:'きみとぼくの火、今日もよく燃えたよ。' },
    },
    koganekoganemusi: {
      timer_start:      { 1:'ころん。こつこつ、いこ。', 2:'きょうのぶん、ちいさく貯めよ。', 3:'きみの努力、金色に光ってる。', 4:'いい積み重ね。福がついてくるよ。', 5:'きみといる毎日が、いちばんの宝だ。' },
      session_complete: { 1:'よく貯めたね。えらい。', 2:'いい積み重ねだった。おつかれ。', 3:'きみのがんばり、金色に光ってるよ。', 4:'すごいね、福が転がってきそう。', 5:'きみと積んだ今日、まぶしい宝だなあ。' },
    },
    mohumohuyeti: {
      timer_start:      { 1:'もふ。さむくない？そばにおいで。', 2:'きょうも、あったかくいこ。', 3:'きみとだと、ぽかぽか進める。', 4:'つかれたら、もふもふに埋もれていい。', 5:'きみといると、雪山もあったかいよ。' },
      session_complete: { 1:'よくやったね。あったまろ。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと見てたよ。', 4:'すごいね、ぽかぽかするよ。', 5:'きみと過ごす今日、雪山もぽかぽかだ。' },
    },
    sunanekomata: {
      timer_start:      { 1:'ふん。すなに足あと、つけてく？', 2:'にゃ。きょうも、付き合うよ。', 3:'きみのとなり、わるくないね。', 4:'尻尾ふたつで、応援してやる。', 5:'きみとなら、どこまでも歩けるよ。いこ。' },
      session_complete: { 1:'ふん、やるじゃない。', 2:'にゃ、よくやったね。', 3:'きみのがんばり、ちゃんと見てた。', 4:'見事だ、さすがだね。', 5:'砂漠のどこにいても、きみのとこへ帰るよ。' },
    },
    runetokage: {
      timer_start:      { 1:'古い印を、ひとつ。はじめよう。', 2:'きょうの一文字、きざもう。', 3:'きみの歩み、記録しておくよ。', 4:'きみの努力、ルーンに刻むよ。', 5:'きみとの時間が、美しい呪文になる。' },
      session_complete: { 1:'よく刻めたね。おつかれ。', 2:'いい一文字だった。えらい。', 3:'きみのがんばり、ちゃんと記した。', 4:'見事だ、力ある印だよ。', 5:'きみと綴った今日、いちばん美しい呪文だ。' },
    },
    minaraifenikkusu: {
      timer_start:      { 1:'まだ見習いだけど、がんばるっ。', 2:'何度でも、やりなおせるよ。いこ。', 3:'きみとだと、うまく燃えられる。', 4:'転んでも、火はつけ直すよ。', 5:'きみとなら、何度でも生まれ変われる。' },
      session_complete: { 1:'よくやった！ぼくも燃えたよ。', 2:'ちゃんとやりきったね。えらい。', 3:'きみのがんばり、羽で感じた。', 4:'すごいぞ、高く昇れたね！', 5:'きみと昇るこの空、何度でも見たいよ。' },
    },
    yukidamagoburin: {
      timer_start:      { 1:'ころっ。ゆきだま、作る？', 2:'ちいさく転がすほど、大きくなるよ。', 3:'きみとだと、止まらないや！', 4:'いっしょに転がそう。どんどんね。', 5:'きみとの毎日、大きなゆきだまだ！' },
      session_complete: { 1:'よく転がしたね！', 2:'いいねいいね、大きくなった！', 3:'きみのがんばり、ばっちり見てた。', 4:'すごいぞ、まんまる大成功！', 5:'きみと転がした今日、大きなゆきだまだ！' },
    },
    sizukuseiren: {
      timer_start:      { 1:'ぽつん。ちいさく、歌おう。', 2:'きょうの一滴、きれいな音。', 3:'きみのために、歌をうたうね。', 4:'つかれたら、この声で癒やすよ。', 5:'きみと奏でる時間、いちばんの調べ。' },
      session_complete: { 1:'いい響きだったね。おつかれ。', 2:'よく歌えたね。えらい。', 3:'きみのがんばり、きれいな音がした。', 4:'見事だね、澄んだ調べだ。', 5:'きみと重ねた今日、最高の一曲になった。' },
    },
    tubomimantisu: {
      timer_start:      { 1:'まだつぼみ。あせらず、ね。', 2:'きょうも少し、ひらきかけてる。', 3:'きみのおかげで、咲く準備ができた。', 4:'きみとなら、ちゃんと花ひらける。', 5:'満開まで、きみと咲かせていこう。' },
      session_complete: { 1:'ひとひら、ひらいたね。えらい。', 2:'いいがんばりだった。おつかれ。', 3:'きみのがんばり、花になってきてる。', 4:'すごいね、もうすぐ満開だ。', 5:'きみと咲かせたこの花、いちばんきれいだ。' },
    },
    hosizorakitune: {
      timer_start:      { 1:'こんばんは。星、ひとつ数えよ。', 2:'きょうの夜空、きみと始めよう。', 3:'きみの願い、星に届けておくよ。', 4:'迷った夜も、ぼくが星で照らす。', 5:'きみとつなぐ星座、消えないよ。始めよ。' },
      session_complete: { 1:'星ひとつ、増えたね。', 2:'いい夜だった。よくやったね。', 3:'きみのがんばり、夜空に輝いてる。', 4:'すごいね、満天みたいだ。', 5:'きみとつないだ今日、きれいな星座になった。' },
    },
    karakurinezumi: {
      timer_start:      { 1:'チチッ。ぜんまい、ひと巻きから。', 2:'こつこつ動けば、歯車はまわる。', 3:'きみのリズム、ぼくとぴったり。', 4:'きみとなら、からくりも狂わない。', 5:'きみのために、まわり続けるよ。いこ。' },
      session_complete: { 1:'よし、ちゃんと回ったね。', 2:'いいリズムだった。おつかれ。', 3:'きみのがんばり、狂いなく進んでた。', 4:'見事だ、精密な一日だね。', 5:'きみと刻んだ今日、いいからくりになった。' },
    },
    kogumanaito: {
      timer_start:      { 1:'小さいけど、きみを守るよ。', 2:'きょうも一歩、前に出よう。', 3:'きみのそばだと、勇気がわく。', 4:'きみの盾に、ぼくがなる。', 5:'何があっても、きみの騎士でいるよ。いこ。' },
      session_complete: { 1:'よく戦ったね。えらい。', 2:'ちゃんと守りきったね。おつかれ。', 3:'きみのがんばり、そばで見てたよ。', 4:'見事だ、勇敢だったね！', 5:'きみと過ごすこの時間、ずっと守りたい。' },
    },
    aobadoreiku: {
      timer_start:      { 1:'わかば色の、はじめまして。', 2:'きょうも、ちいさく芽をのばそ。', 3:'きみといると、ぐんぐん育つ。', 4:'若い翼だけど、きみと飛べば強い。', 5:'きみと育った翼で、どこへでも。いこ。' },
      session_complete: { 1:'よく育ったね。えらい。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、芽になってるよ。', 4:'すごいぞ、ぐんと伸びたね！', 5:'きみと育てたこの翼、たくましくなった。' },
    },
    rubiisasori: {
      timer_start:      { 1:'ふん。とげは、しまっておくよ。', 2:'きょうくらい、付き合ってやろう。', 3:'きみの前では、力がぬける。', 4:'きみのことは、この身で守る。', 5:'ルビーより、きみとの時間が宝だ。いこ。' },
      session_complete: { 1:'ふん、よくやった。', 2:'いい仕事だった。えらいぞ。', 3:'きみのがんばり、ちゃんと見てた。', 4:'見事だ、鋭かったな！', 5:'きみと過ごした今日、ルビーより輝いてる。' },
    },
    sirotunoboa: {
      timer_start:      { 1:'ブフッ。まっすぐ、いこうぜ。', 2:'きょうも一歩、突き進もう。', 3:'きみとなら、勢い止まらないな。', 4:'どんな壁も、角で崩すよ。', 5:'きみと駆けるこの道、最高だ。いくぞ。' },
      session_complete: { 1:'よし、突き進んだな！', 2:'いい走りだった。えらい。', 3:'きみのがんばり、しっかり見てた。', 4:'すごいぞ、壁ぶち破ったね！', 5:'きみと駆けた今日、最高に気持ちよかった。' },
    },
    // ── trigger個体別 第2弾 Batch3（20体）※master順の未実装 41〜60 ──
    suzumetengu: {
      timer_start:      { 1:'ちゅん。ま、ぼちぼち行くか。', 2:'きょうはどこ飛ぶ？さきに見てくるぜ。', 3:'きみ、なかなかやるじゃん。', 4:'きみの背中、風で押すよ。', 5:'相棒、天までひとっ飛びだ！いくぜ。' },
      session_complete: { 1:'お、やったな。', 2:'いい飛びっぷりだったぜ。', 3:'きみのがんばり、ちゃんと見てた。', 4:'見事だ、大したもんじゃん！', 5:'きみとなら、天までひとっ飛びだったな！' },
    },
    kobinhomunkurusu: {
      timer_start:      { 1:'とぷん。びんの中から、はじめよ。', 2:'きょうの発見、ひとつ集めよ。', 3:'きみといると、世界がよく見える。', 4:'びんの外も、きみとなら怖くない。', 5:'きみと見る世界、きらきらしてる。いこ。' },
      session_complete: { 1:'ひとつ、見つかったね。', 2:'いい発見だった。おつかれ。', 3:'きみのがんばり、ちゃんと見てたよ。', 4:'すごいね、大発見だ！', 5:'きみが、ぼくを外へ連れ出してくれた。ありがと。' },
    },
    kuronekosyeido: {
      timer_start:      { 1:'にゃ。そっと、はじめよ。', 2:'きょうは、となりにいてやろう。', 3:'きみのかげに、ぼくがついてる。', 4:'暗い日も、そっと寄りそうよ。', 5:'きみのとなりが、いちばん落ち着く。いこ。' },
      session_complete: { 1:'にゃ、よくやったね。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、かげから見てたよ。', 4:'見事だね、さすがだ。', 5:'きみと過ごす今日、いちばん落ち着く時間だ。' },
    },
    fuusenporuka: {
      timer_start:      { 1:'ぷかっ。かるーく、いこう♪', 2:'きょうも、ひとつふくらまそ。', 3:'きみといると、心も浮くね♪', 4:'きみの気分、空まで持ちあげる！', 5:'きみとおどるこの毎日、ポルカだ♪' },
      session_complete: { 1:'よくやったね♪ ぷかぷか。', 2:'いいリズムだった。おつかれ♪', 3:'きみのがんばり、ふわっと届いてる。', 4:'すごいね、踊りたくなる♪', 5:'きみとおどった今日、最高のポルカだ♪' },
    },
    manmarukouramusi: {
      timer_start:      { 1:'くるん。あ、そっとはじめよ。', 2:'ちょっとずつ、殻からのぞくね。', 3:'きみの前なら、まるまらずいられる。', 4:'きみといると、殻をひらいていられる。', 5:'きみといれば、安心して進めるよ。いこ。' },
      session_complete: { 1:'できたね。えらい。', 2:'よくがんばった。おつかれ。', 3:'きみのがんばり、ちゃんと見えてたよ。', 4:'すごいね、殻から出た甲斐あったね。', 5:'きみは、ぼくが安心できる場所だよ。' },
    },
    kohakurizaado: {
      timer_start:      { 1:'ひなたで、ゆっくりはじめよ。', 2:'きょうも、あたたかくいこ。', 3:'きみのそばは、こはく色にあったかい。', 4:'あせらないで。ゆっくりでいい。', 5:'きみとの時間、こはくに閉じこめたい。いこ。' },
      session_complete: { 1:'よくやったね。ひなたで休も。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、あたたかく見てたよ。', 4:'すごいね、こはく色に輝いてる。', 5:'きみと過ごす今日、閉じこめておきたいな。' },
    },
    utatanedoragon: {
      timer_start:      { 1:'ぐぅ。ん、ちょっと起きるよ。', 2:'きょうも、ゆるっと始めよ。', 3:'きみのとなりだと、しゃきっとするな。', 4:'つかれたら、ぼくの背でひと休み。', 5:'きみといると、夢まであったかい。いこ。' },
      session_complete: { 1:'よくやったね。ひと眠りしよ。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、うとうとしながら見てた。', 4:'すごいね、目が覚めたよ。', 5:'きみと過ごす今日、いい夢みたいだった。' },
    },
    sakurasupuraito: {
      timer_start:      { 1:'はらり。ちいさく、はじめよ。', 2:'きょうも一枚、花びらひらこ。', 3:'きみの成長、春みたいでうれしい。', 4:'散ってもまた咲く。いこう。', 5:'きみと見る満開、忘れないよ。始めよ。' },
      session_complete: { 1:'ひとひら咲いたね。えらい。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、花びらみたいに舞ってる。', 4:'すごいね、もうすぐ満開だ。', 5:'きみと迎えた今日、最高の満開だった。' },
    },
    batibatisupaaku: {
      timer_start:      { 1:'ばちっ。スイッチ、入れる？', 2:'ぱちぱち♪ 軽く放電しとこ。', 3:'きみといると、電気が元気に流れる！', 4:'きみのやる気、ぼくが充電する！', 5:'つなげば最高の電流だ！いくよ！' },
      session_complete: { 1:'ばっちり通電したね！', 2:'いい放電だった。おつかれ。', 3:'きみのがんばり、びりびり感じた。', 4:'すごいぞ、フルチャージだね！', 5:'きみとぼく、今日も最高の電流だった！' },
    },
    doronkoookuretto: {
      timer_start:      { 1:'どろん。泥くさく、いこうや。', 2:'きょうも一掘り、どろんこ上等！', 3:'きみとだと、泥まみれも楽しい。', 4:'どんな泥道も、いっしょに進むぞ。', 5:'きみとなら、どこまでも掘れるぜ。いくぞ。' },
      session_complete: { 1:'よし、泥まみれで頑張ったな。', 2:'いい仕事だった。えらい。', 3:'きみのがんばり、しっかり見てたぞ。', 4:'すごいぞ、泥だらけの大金星だ！', 5:'きみと転がった今日、いい泥だったな。' },
    },
    ringowaamu: {
      timer_start:      { 1:'にょろ。りんご、ひとかじりする？', 2:'きょうも、もぐもぐ進もう。', 3:'きみといると、りんごが甘い。', 4:'きみのぶんの実、とっておくよ。', 5:'きみとかじる毎日、いちばん甘い。いこ。' },
      session_complete: { 1:'よく食べ進んだね。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、あまく実ってるよ。', 4:'すごいね、まるごと一個だ！', 5:'きみとかじった今日、いちばん甘かった。' },
    },
    kiramekiinkoryuu: {
      timer_start:      { 1:'ぴぴっ。ちょっと、おしゃべりする？', 2:'きょうのこと、ひとつ教えてよ♪', 3:'きみの声、まねしたくなる。', 4:'きみの好きな言葉、覚えたよ。', 5:'おしゃべり、いちばんきらめく時間だ！いこ。' },
      session_complete: { 1:'よくやったね、ぴぴっ♪', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと聞いてた。', 4:'すごいね、きらきらだ！', 5:'きみとのおしゃべり、いちばんきらめく時間だ。' },
    },
    kotukotusukeruton: {
      timer_start:      { 1:'カタッ。こつこつ、いこうか。', 2:'地道がいちばん。骨身にしみる。', 3:'きみの積み重ね、よく知ってるよ。', 4:'焦らなくていい。骨は逃げない。', 5:'きみと積むこの日々、宝だ。いこ。' },
      session_complete: { 1:'よし、こつこつ進んだな。', 2:'いい積み重ねだった。おつかれ。', 3:'きみのがんばり、骨身で感じた。', 4:'見事だ、地道が実ったね。', 5:'きみと積んだ今日、骨のずいまで宝だ。' },
    },
    himitumomonga: {
      timer_start:      { 1:'そっ。ないしょで、はじめよ。', 2:'きょうのひみつ、ひとつ分けてあげる。', 3:'きみになら、秘密を話せる。', 4:'きみとなら、どこへでも滑空できる。', 5:'きみは、ぼくのいちばんのひみつだよ。いこ。' },
      session_complete: { 1:'そっと、よくやったね。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、こっそり見てたよ。', 4:'すごいね、内緒にしとくのもったいない。', 5:'きみと過ごす今日が、いちばん大切なひみつだ。' },
    },
    wataamebiisuto: {
      timer_start:      { 1:'ふわ。あまいの、ひとくちどう？', 2:'きょうも、ふんわりいこ。', 3:'きみといると、心までとろける。', 4:'つかれたら、わたあめに埋もれて。', 5:'きみとの時間、甘くやわらかい。いこ。' },
      session_complete: { 1:'おつかれさま。あまいの、どうぞ。', 2:'いい一日だった。ほっとするね。', 3:'きみのがんばり、ふんわり届いてる。', 4:'すごいね、とろけそうだ。', 5:'きみとの今日、いつまでも甘くやわらかい。' },
    },
    konpeitoufearii: {
      timer_start:      { 1:'きらっ。ちいさな一粒、どうぞ。', 2:'きょうのごほうび、ひとつ♪', 3:'きみのがんばり、あまく光ってる。', 4:'とっておきの粒、あるんだ。', 5:'きみとの毎日、宝石みたいな一粒だ。いこ。' },
      session_complete: { 1:'よくやったね、ひと粒どうぞ。', 2:'いい一日だった。おつかれ♪', 3:'きみのがんばり、あまく光ってるよ。', 4:'すごいね、大粒のごほうびだ！', 5:'きみとの今日、いちばん甘い一粒だった。' },
    },
    sumirekoboruto: {
      timer_start:      { 1:'すみれ、ひとつ。むりせず、ね。', 2:'きょうも、ちいさく咲かせよ。', 3:'きみのそばだと、花がよく開く。', 4:'きみの足もとに、そっと咲くよ。', 5:'きみと育てるこの花畑、大事にしたい。いこ。' },
      session_complete: { 1:'ひとつ咲いたね。えらい。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、花になってるよ。', 4:'すごいね、いっぱい咲いた。', 5:'きみと育てた今日、きれいな花畑になった。' },
    },
    kaigaramameido: {
      timer_start:      { 1:'ざぷん。貝の音、聞いてみる？', 2:'きょうの気持ち、波にのせて。', 3:'きみの話、ちゃんと聞くよ。', 4:'つらい波は、そっと引くね。', 5:'きみとの時間、貝がらに閉じこめたい。いこ。' },
      session_complete: { 1:'よくやったね。ひと休みしよ。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと聞いてたよ。', 4:'すごいね、いい波に乗ったね。', 5:'きみと過ごす今日、貝がらに閉じこめておきたい。' },
    },
    yuramekiwisupu: {
      timer_start:      { 1:'ゆら。ちいさく、灯ってみる。', 2:'きょうも、ぽうっと照らすね。', 3:'きみの足もと、揺れて導くよ。', 4:'迷っても平気。灯りをたどって。', 5:'きみのそばで、ずっと揺れていたい。いこ。' },
      session_complete: { 1:'よく灯したね。おつかれ。', 2:'いい光だった。えらい。', 3:'きみのがんばり、そっと照らしてたよ。', 4:'見事だね、まぶしいくらいだ。', 5:'きみと過ごす今日、あたたかい灯りだった。' },
    },
    turaraharinezumi: {
      timer_start:      { 1:'つん。とげ、あたらないようにね。', 2:'きょうは、丸まりをほどくよ。', 3:'きみの前では、とげも凍らない。', 4:'きみになら、おなかを見せてもいい。', 5:'きみといると、つららも溶けちゃう。いこ。' },
      session_complete: { 1:'よくやったね。とげもゆるむ。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと見てたよ。', 4:'すごいね、まるくなれたね。', 5:'きみといる今日、つららも溶けちゃったよ。' },
    },
    // ── trigger個体別 第2弾 Batch4（20体）※master順の未実装 61〜80 ──
    patapatagagoiru: {
      timer_start:      { 1:'ゴト。きみの見張り、しておくよ。', 2:'きょうも、屋根の上から見守るね。', 3:'きみのこと、石になっても守る。', 4:'あぶない時は、ぱたぱた飛ぶよ。', 5:'きみのそばが、守るべき場所だ。いこ。' },
      session_complete: { 1:'よく守りきったね。おつかれ。', 2:'いい一日だった。見てたよ。', 3:'きみのがんばり、しっかり見張ってた。', 4:'見事だ、頼もしいね。', 5:'きみと過ごすこの時間、ずっと守りたい。' },
    },
    chibikeruberosu: {
      timer_start:      { 1:'わふ。三つぶん、よろしくね。', 2:'きょうも門番、がんばるワン！', 3:'きみのこと、三倍しっかり守るよ。', 4:'きみが帰る場所、ぼくが守る。', 5:'きみといると、しっぽ三本とも揺れる！いこ。' },
      session_complete: { 1:'よくやったワン！', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、三つの目で見てた。', 4:'すごいぞ、三倍うれしい！', 5:'きみといる今日、しっぽが三本とも揺れちゃう！' },
    },
    morinopanpukin: {
      timer_start:      { 1:'ぽっ。ランタン、灯していこ。', 2:'きょうも、あったかい火をともすね。', 3:'きみといると、森の夜もこわくない。', 4:'暗い道は、ランタンで照らすよ。', 5:'きみと過ごす秋の夜、忘れないよ。いこ。' },
      session_complete: { 1:'よく灯したね。おつかれ。', 2:'いい夜だった。えらい。', 3:'きみのがんばり、火が照らしてたよ。', 4:'すごいね、あったかい光だ。', 5:'きみと過ごした秋の夜、ずっと忘れないよ。' },
    },
    kometubugoremu: {
      timer_start:      { 1:'つぶ。ひとつぶから、はじめよ。', 2:'きょうのぶん、ちいさく積もう。', 3:'きみの一粒一粒、見てるよ。', 4:'塵も積もれば山。きみなら大丈夫。', 5:'きみと積むこの山、大きくなるね。いこ。' },
      session_complete: { 1:'ひとつぶ、積めたね。', 2:'いい積み重ねだった。おつかれ。', 3:'きみのがんばり、一粒ずつ見てたよ。', 4:'すごいね、山になってきた。', 5:'きみと積んだ今日、りっぱな山になったなあ。' },
    },
    awaawatatunoko: {
      timer_start:      { 1:'ぷく。あわに乗って、ゆらゆら。', 2:'きょうも、ちいさくひと泳ぎ。', 3:'きみといると、心が軽い。', 4:'つかれたら、あわに包むよ。', 5:'きみと漂うこの海が、好きだ。いこ。' },
      session_complete: { 1:'ふわ、よくやったね。', 2:'いい泳ぎだった。おつかれ。', 3:'きみのがんばり、あわみたいに輝いてる。', 4:'すごいね、ぷかぷか嬉しい。', 5:'きみと漂った今日、いちばん穏やかだった。' },
    },
    tenorimanmos: {
      timer_start:      { 1:'ぱお。ちいさいけど、力持ちだよ。', 2:'きょうも、ちょっとずつ運ぼう。', 3:'きみの重荷、いっしょに持つよ。', 4:'小さくても、きみを支えられる。', 5:'きみといると、手のひらの上が世界一。いこ。' },
      session_complete: { 1:'よく運んだね。おつかれ。', 2:'いい一日だった。えらい。', 3:'きみのがんばり、しっかり支えてたよ。', 4:'すごいね、力持ちだ！', 5:'きみといる今日、手のひらの上が世界一だ。' },
    },
    majinaikarasu: {
      timer_start:      { 1:'カア。ちいさな祈りを、ひとつ。', 2:'きょうにいい風、呼んでおくね。', 3:'きみの願い、まじないにのせるよ。', 4:'わるいものは、ぼくが追いはらう。', 5:'きみとのご縁、いちばん強いまじないだ。いこ。' },
      session_complete: { 1:'よくやったね。カア。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、しかと見届けた。', 4:'見事だ、まじないが効いたね。', 5:'きみと過ごすご縁、いちばん強いまじないだ。' },
    },
    urokorisuryu: {
      timer_start:      { 1:'ちょろっ。木の実、ためていこ。', 2:'きょうのぶん、ちょこっと集めよ。', 3:'きみといると、うろこがつやつや。', 4:'とっておきの実、きみにあげる。', 5:'きみと集める宝、きらきらだ。いこ。' },
      session_complete: { 1:'たくさん集めたね。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと見てたよ。', 4:'すごいね、大収穫だ！', 5:'きみと集めた今日、ぜんぶきらきらしてる。' },
    },
    kodaihaniwa: {
      timer_start:      { 1:'ふむ。急がずとも、時はある。', 2:'きょうも、ひと仕事。ゆるりとな。', 3:'きみの歩み、古き目で見守るぞ。', 4:'千年見てきたが、きみは特別じゃ。', 5:'きみと過ごす今こそ、宝じゃ。はじめよう。' },
      session_complete: { 1:'よくやった。ひと息つくがよい。', 2:'いい一日じゃった。えらいぞ。', 3:'きみのがんばり、しかと見届けた。', 4:'見事じゃ、大したものよ。', 5:'きみと過ごした今日、いちばんの宝じゃ。' },
    },
    kaerusennin: {
      timer_start:      { 1:'ケロ。ゆるりと、はじめようかの。', 2:'きょうの一歩、それで十分じゃ。', 3:'きみの成長、蓮の上から見ておる。', 4:'迷うたら、わしの池においで。', 5:'きみと過ごす日々が、わしの悟りじゃ。いこ。' },
      session_complete: { 1:'よう頑張った。ケロ。', 2:'いい修行じゃった。おつかれ。', 3:'きみのがんばり、しかと見ておったぞ。', 4:'見事じゃ、悟りに近いのう。', 5:'きみと過ごした今日が、わしの悟りじゃ。' },
    },
    suyasuyanomu: {
      timer_start:      { 1:'ぐぅ。ん、そっと始めよ。', 2:'きょうも、ぬくぬくいこ。', 3:'きみのそばだと、しゃきっとする。', 4:'つかれたら、土のお布団かすよ。', 5:'きみといる夢、見ていたいな。いこ。' },
      session_complete: { 1:'よくできたね。ゆっくり休も。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、うとうと見てたよ。', 4:'すごいね、目が覚めたよ。', 5:'きみと過ごす今日、いい夢みたいだ。' },
    },
    irukahakase: {
      timer_start:      { 1:'キュイ。ちょっと、実験してみる？', 2:'きょうの発見、ひとつ記録しよ。', 3:'きみといると、いい仮説が浮かぶ。', 4:'きみのことは、研究済みさ。', 5:'きみとの毎日が、最高の大発見だ。いこ。' },
      session_complete: { 1:'いいデータがとれたね。', 2:'いい研究だった。おつかれ。', 3:'きみのがんばり、ちゃんと記録したよ。', 4:'すごいぞ、大発見だ！', 5:'きみとの今日が、最高の研究成果だよ。' },
    },
    kogarasiusagi: {
      timer_start:      { 1:'こがらし、ひとつ。さむくない？', 2:'きょうも、そっと寄り添っていい？', 3:'きみといると、木枯らしもあたたかい。', 4:'寒い日は、風よけになるよ。', 5:'きみのそばが、いちばんあたたかい。いこ。' },
      session_complete: { 1:'よくやったね。あったまろ。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、そばで見てたよ。', 4:'すごいね、あたたかい気持ちだ。', 5:'きみのそばが、いちばんあたたかい場所だ。' },
    },
    honewanko: {
      timer_start:      { 1:'カタッ。わん。ほね、ひろってくる？', 2:'きょうも、しっぽふって待ってる。', 3:'きみのそばが、いちばんの居場所。', 4:'どこまでも、ついていくワン！', 5:'骨になっても、きみのそばにいたい。いこ。' },
      session_complete: { 1:'よくやったワン！', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、しっぽふって見てた。', 4:'すごいぞ、大喜びだワン！', 5:'いつまでも、きみのそばでしっぽを振りたいよ。' },
    },
    mizugumo: {
      timer_start:      { 1:'すい。水の上、そっと歩こう。', 2:'きょうも、しずかに一歩ずつ。', 3:'きみといると、波紋もおだやか。', 4:'どんな水面も、きみとなら渡れる。', 5:'きみと歩くこの水面、きらきらだ。いこ。' },
      session_complete: { 1:'よく渡れたね。おつかれ。', 2:'いい一日だった。えらい。', 3:'きみのがんばり、そっと見てたよ。', 4:'見事だね、すいすいだった。', 5:'きみと歩いた今日、きらきらの水面だった。' },
    },
    medamarantan: {
      timer_start:      { 1:'ぱち。暗くても、照らしてあげる。', 2:'きょうも、足もと照らすね。', 3:'きみのこと、ずっと見守ってるよ。', 4:'迷っても平気。道を照らすよ。', 5:'きみの行く先、灯していたい。いこ。' },
      session_complete: { 1:'よく灯したね。おつかれ。', 2:'いい光だった。えらい。', 3:'きみのがんばり、ずっと見てたよ。', 4:'見事だね、まぶしいくらいだ。', 5:'きみの行く先、いつまでも灯していたい。' },
    },
    koorinotonakai: {
      timer_start:      { 1:'ふう、白い息。ゆっくり行こう。', 2:'きょうも、きみに何か届けたい。', 3:'きみといると、雪道もあたたかい。', 4:'どんな遠くへも、きみを乗せて走る。', 5:'きみへのおくりもの、そばにいることだよ。いこ。' },
      session_complete: { 1:'よく走ったね。おつかれ。', 2:'いい一日だった。えらい。', 3:'きみのがんばり、雪道でも見てたよ。', 4:'すごいね、遠くまで届いた。', 5:'きみへのいちばんの贈り物、毎日そばにいることだよ。' },
    },
    yoidoresiidora: {
      timer_start:      { 1:'ふぃ〜。まあまあ、気楽にな。', 2:'きょうも、ゆる〜り波にゆられよ。', 3:'きみといると、ごきげんになる。', 4:'荒波も、きみとなら酔いどれ気分。', 5:'きみとの時間が、いちばんいい心地。いこ。' },
      session_complete: { 1:'ふぃ〜、よくやったな。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと見てたぞ。', 4:'すごいな、ごきげんだ。', 5:'きみとの今日が、いちばんいい心地だよ。' },
    },
    marutabiibaa: {
      timer_start:      { 1:'こつ。まずは一本、積もうか。', 2:'きょうも、ちいさくダム作りだ。', 3:'きみと組むと、いい仕事になる。', 4:'きみの居場所、丈夫に作るよ。', 5:'きみと築くこのダム、りっぱになる。いこ。' },
      session_complete: { 1:'よし、一本積めたな。', 2:'いい仕事だった。おつかれ。', 3:'きみのがんばり、しっかり見てたよ。', 4:'見事だ、いい造りだね。', 5:'きみと築いたこのダム、りっぱなもんだ。' },
    },
    nazonazosufinkusu: {
      timer_start:      { 1:'ひとつ、なぞなぞ。ときあかす？', 2:'きょうの答え、いっしょに探そう。', 3:'きみとなら、どんな謎も楽しい。', 4:'きみは、ぼくの解けない魅力の謎さ。', 5:'きみとの日々こそ、素敵な答えだ。いこ。' },
      session_complete: { 1:'よく解けたね。おつかれ。', 2:'いい答えだった。えらい。', 3:'きみのがんばり、ちゃんと見てたよ。', 4:'見事だ、名探偵だね。', 5:'きみとの今日こそ、いちばん素敵な答えだ。' },
    },
    // ── trigger個体別 第2弾 Batch5（15体・ラスト）※全100体のtrigger個体別完成 ──
    pikapikabii: {
      timer_start:      { 1:'ぶんっ。ちょっと、蜜あつめる？', 2:'きょうも、ちいさくひとっ飛び♪', 3:'きみといると、羽がぴかぴか光る。', 4:'きみのために、あまい蜜ためてる。', 5:'きみとの毎日、甘くて輝いてる。いこ。' },
      session_complete: { 1:'よく集めたね♪', 2:'いい飛びだった。おつかれ。', 3:'きみのがんばり、ぴかぴか見えてた。', 4:'すごいね、大収穫の蜜だ！', 5:'きみとの今日、いちばん甘くて輝いてた。' },
    },
    hyoutanntanuki: {
      timer_start:      { 1:'ぽんっ。まあ、お茶でもどう？', 2:'きょうも、ひょうたんから福を出そ。', 3:'きみといると、踊りたくなる。', 4:'きみのぶんの福、詰めとくよ。', 5:'きみといる毎日が、いちばんの福だ。いこ。' },
      session_complete: { 1:'よくやった！ぽんぽん。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ばっちり見てた。', 4:'すごいぞ、福が舞いこむね！', 5:'きみといる今日が、いちばんの福だなあ。' },
    },
    nejiretunoyagi: {
      timer_start:      { 1:'めぇ。まあ、ぼちぼち登ろう。', 2:'きょうも一歩、踏みしめていこう。', 3:'きみとなら、けわしい坂もへっちゃら。', 4:'がんこだけど、きみの支えになる。', 5:'きみと登るこの道、最高の眺めだ。いこ。' },
      session_complete: { 1:'よし、登りきったな。', 2:'いい一歩だった。えらい。', 3:'きみのがんばり、しっかり見てた。', 4:'見事だ、急坂も越えたね！', 5:'きみと登った今日、最高の眺めだったよ。' },
    },
    komainubebii: {
      timer_start:      { 1:'くぅん。ちいさいけど、守るよ。', 2:'きょうも、きみのそばで番をする。', 3:'きみのこと、ぼくがちゃんと守る。', 4:'わるいものは、追いはらうよ。', 5:'きみのいる場所が、守る神社だ。いこ。' },
      session_complete: { 1:'よく守れたね。えらい。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、そばで見てたよ。', 4:'すごいぞ、頼もしいね！', 5:'きみのいる場所が、ぼくの守る神社だよ。' },
    },
    tibinaaga: {
      timer_start:      { 1:'しゅる。そっと、はじめよ。', 2:'きょうも、ちょっとだけ近づいていい？', 3:'きみのそばは、落ち着くんだ。', 4:'きみのこと、そっと巻いて守るよ。', 5:'きみと過ごす時間に、寄り添うよ。いこ。' },
      session_complete: { 1:'よくやったね。えらい。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、そっと見てたよ。', 4:'すごいね、しなやかだった。', 5:'きみと過ごす今日、そっと寄り添っていたい。' },
    },
    oniuupaaruupaa: {
      timer_start:      { 1:'ぽけー。あ、はじめよ。', 2:'きょうも、ぷかぷかいこ。', 3:'きみといると、なんだか安心する。', 4:'きみのペースで、のんびりね。', 5:'きみといる時間、ずっとにこにこ。いこ。' },
      session_complete: { 1:'よくやったね。ぽけー。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ぷかぷか見てたよ。', 4:'すごいね、にこにこだ。', 5:'きみといる今日、ずーっとにこにこだった。' },
    },
    arupakadaitouryou: {
      timer_start:      { 1:'ふむ。まあ、楽にはじめよ。', 2:'きょうの公約。ひと休みも大事、だ。', 3:'きみの頑張り、しかと承認しよう。', 4:'きみのことは、この国の宝だ。', 5:'きみとなら、いい未来をつくれる。いこ。' },
      session_complete: { 1:'よくやった。承認しよう。', 2:'いい働きだった。おつかれ。', 3:'きみのがんばり、しかと見届けた。', 4:'見事だ、国の誇りだね。', 5:'きみとなら、いい未来をつくっていけるよ。' },
    },
    mayoityou: {
      timer_start:      { 1:'ひらり。どこから、はじめよう。', 2:'きょうも、ふわりと寄り道しよ。', 3:'きみといると、迷いも楽しい。', 4:'道にまよっても、ひらひら導くよ。', 5:'きみのそばが、たどりつく場所だ。いこ。' },
      session_complete: { 1:'ひらり、よくやったね。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ふわり見てたよ。', 4:'すごいね、きれいに舞えた。', 5:'きみのそばが、ぼくのたどりつく場所だよ。' },
    },
    edisonpanda: {
      timer_start:      { 1:'ぴこん。まずは試してみよう。', 2:'きょうも実験、ひとつ。', 3:'しっぱいも、発明の材料だよ。', 4:'きみのひらめき、形にしてみせる。', 5:'きみとの発明、傑作ばかりだ。いこ。' },
      session_complete: { 1:'いい実験だったね。', 2:'うまくいったね、拍手！', 3:'きみのがんばり、ちゃんと記録した。', 4:'すごいぞ、大発明だ！', 5:'きみとの発明ノート、今日も傑作だ。' },
    },
    gekkabyakko: {
      timer_start:      { 1:'月がきれいだ。歩むなら、今宵から。', 2:'白き牙は、きみのために光る。', 3:'月夜の下、きみと歩もう。', 4:'この牙も爪も、きみを守るためにある。', 5:'月が満ちるたび、きみを見守ろう。いこ。' },
      session_complete: { 1:'よくやった。見ていたよ。', 2:'いい夜だった。おつかれ。', 3:'きみのがんばり、月夜に見届けた。', 4:'見事だ、白虎も認めるよ。', 5:'きみと過ごした今宵、いちばん美しい月だ。' },
    },
    kimerachiitaa: {
      timer_start:      { 1:'ガルル。ゆっくり、風に慣れよう。', 2:'きょうは軽く、風を追ってみるか。', 3:'きみと駆けると、野性もおさまる。', 4:'この脚、きみの隣を走るためにある。', 5:'どんな速さも、きみとなら怖くない。いくぞ。' },
      session_complete: { 1:'よく駆けたな。', 2:'いい走りだった。おつかれ。', 3:'きみのがんばり、しっかり見てた。', 4:'すごいぞ、風より速かったね！', 5:'きみと駆けた今日、最高に気持ちよかった。' },
    },
    taimuvanpaia: {
      timer_start:      { 1:'こんばんは。時は、あわてず刻もう。', 2:'きょうの一分、むだにはしないさ。', 3:'きみと過ごす時間だけは、大切にしたい。', 4:'永い時も、きみとなら退屈しない。', 5:'きみと刻むこの時が、永遠より愛おしい。いこ。' },
      session_complete: { 1:'よく刻めたね。おつかれ。', 2:'いい時間だった。えらい。', 3:'きみのがんばり、しかと見届けた。', 4:'見事だ、濃い一日だったね。', 5:'きみと刻んだ今日、永遠より愛おしいよ。' },
    },
    piisugenbu: {
      timer_start:      { 1:'ゆるり。あわてず、亀の歩みで。', 2:'きょうも、おだやかに一歩ずつな。', 3:'きみの心が乱れた時は、盾になる。', 4:'どんと構えていい。ぼくが支えだ。', 5:'きみと築くこの平穏、千年でも守る。いこ。' },
      session_complete: { 1:'よくやった。ひと息つこう。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、静かに見ていた。', 4:'見事だ、揺るがぬ歩みだね。', 5:'きみと築く平穏、千年でも守るよ。' },
    },
    kouhukufenikkusu: {
      timer_start:      { 1:'ふわり。しあわせは、小さな火から。', 2:'きょうのよろこび、ひとつ見つけよ。', 3:'きみの笑顔が、ぼくの羽を輝かせる。', 4:'落ちこんでも大丈夫。何度でも昇る。', 5:'きみといる今が、いちばんの幸福だ。いこ。' },
      session_complete: { 1:'よくやったね。うれしいな。', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、羽で感じたよ。', 4:'すごいね、幸せが舞いこむ。', 5:'きみといる今が、ぼくのいちばんの幸福だ。' },
    },
    gokigentibinezumi: {
      timer_start:      { 1:'ちゅう♪ きょうも、ごきげんでいこ。', 2:'ちいさなうれしいこと、みつけよ。', 3:'きみがわらうと、ぼくもうれしい。', 4:'きみのごきげん、ぼくがふやすよ。', 5:'きみといるだけで、ごきげんだ。いこ。' },
      session_complete: { 1:'やったね、ちゅう♪', 2:'いい一日だった。おつかれ。', 3:'きみのがんばり、ちゃんと見てたよ。', 4:'すごいね、ごきげんだ！', 5:'きみといるだけで、まいにちごきげんだよ。' },
    },
  };
  function getTriggerLine(id, trigger, level) {
    const m = BUDDY_TRIGGER_LINES[id];
    return (m && m[trigger] && m[trigger][level]) || null;   // 無ければ null（呼び出し側でfallback）
  }

  // quiet: 「今の一手」の中に添えるとき。そこにはもう問いがあるので、5分の後押しは出さない
  function buildHomeGreeting({ quiet = false } = {}) {
    const { otomon: st } = O.getState();
    const otomon = O.getActiveOtomon();
    if (!otomon || st.nudgeOn === false) return null;
    const bond = st.discovered?.[otomon.id]?.bond || 0;
    const egg = O.getWarmingEgg();
    const eggDef = egg && O.EGG_MASTER.find(entry => entry.id === egg.eggId);
    const line = O.composeHomeLine({
      now: new Date(),
      today: todayKey(),
      history: data.history,
      historyDetails: data.historyDetails,
      genres,
      warmEgg: eggDef ? { name: eggDef.name, left: egg.goal - egg.gauge } : null,
      timerIdle: !quiet && window.isTimerIdle?.() === true,
      memories: unlockedMemoryTitles(otomon.id, bond),
      buddyLines: unlockedBuddyLines(otomon.id, bond),
      state: O.getHomeLineState(),
    });
    if (!line) return null;
    const opts = line.push ? {
      action: { label: '▶ 5分だけ始める', onClick: () => window.startFiveMinuteSession?.() },
      duration: 10000,
    } : undefined;
    return { emoji: otomon.emoji, text: line.text, otomon, opts, onShown: () => O.saveHomeLineState(line.state) };
  }

  // 「今の一手」が出ている日は、挨拶をカードの1行目に添える（吹き出しと問いを重ねない）
  O.takeHomeGreeting = function () {
    const greeting = buildHomeGreeting({ quiet: true });
    greeting?.onShown();
    return greeting?.text || '';
  };
  O.faceHTML = otomonFace;

  // 今のお供オトモンの nudge.trigger が一致したら応援を出す（home_open は状況に応じた挨拶）
  function fireNudge(trigger) {
    let st; try { st = O.getState().otomon; } catch (e) { return; }
    if (!st || st.nudgeOn === false) return;
    const a = O.getActiveOtomon();
    if (!a) return;
    const now = Date.now();
    if (_lastNudge[trigger] && now - _lastNudge[trigger] < 25000) return;   // 連発防止
    if (trigger === 'home_open') {
      _lastNudge[trigger] = now;
      showNudge(null, null, null, { build: () => nextMoveRect() ? null : buildHomeGreeting() });
      return;
    }
    let text = null;
    const bond = (st.discovered && st.discovered[a.id] || {}).bond || 0;
    const tier = O.bondTier(bond);
    if (trigger === 'timer_start' || trigger === 'session_complete') {
      // 学習開始/完了：① 個体別triggerセリフ（段階別）→ ② 個体固有nudge → ③ 共通トーン
      text = getTriggerLine(a.id, trigger, tier.level)
          || (a.nudge && a.nudge.trigger === trigger ? a.nudge.text : null)
          || pickTone(tier.name);
    } else if (a.nudge && a.nudge.trigger === trigger) {
      text = a.nudge.text;                                    // その他triggerの個体nudgeは従来どおり
    }
    if (!text) return;
    _lastNudge[trigger] = now;
    showNudge(a.emoji, text, a);   // 第3引数＝その子。絵文字ではなく絵で出る
  }

  // ── なつき段階の昇格トースト（既存 showNudge を流用）──
  //  昇格先の段階名 → メッセージ末尾（名前に続ける形。助詞まで含める）。
  //  「であったばかり」は初期段階なので載せない＝通知しない。
  const TIER_UP_MSG = {
    'きになる': 'が少し心をひらいてくれたみたい',
    'なかよし': 'とだいぶ打ち解けてきた！',
    'しんらい': 'があなたを信頼しているようです',
    '相棒':     'は、あなたの大切な相棒になった！',
  };
  let _bondUpFired = false;   // この回、昇格演出を出したか（応援nudge抑制用）
  let _lastBondUpAt = 0;      // 昇格演出を出した時刻（連続節目祝福の優先制御用）
  //  bond段階が上がったら、軽いトーストではなく専用モーダル演出を出す。
  //  suppress用のフラグ/時刻は従来どおり立て、応援nudge・連続節目祝福より優先する。
  O.setOnBondUp(function (oto, tier, prevTier) {
    if (!oto || !tier) return;
    _bondUpFired = true;                                  // 昇格優先：直後の応援を抑制
    _lastBondUpAt = Date.now();
    showBondUp(oto, tier, prevTier);                      // 中央モーダル演出
  });

  // ── 連続ふれあいの節目祝福トースト（既存 showNudge を流用）──
  //  同じふれあいで bond昇格 と 節目 が重なったら、昇格を優先して節目はスキップ。
  function streakMsg(name, streak) {
    if (streak === 7)  return name + 'と7日連続で会えたね。すごくいい積み重ね！';
    if (streak === 30) return name + 'と30日も会い続けたんだね。これはもう立派な習慣！';
    if (streak === 60) return name + 'との時間が、ちゃんと日常になってきたね。';
    return name + 'と' + streak + '日連続！　この積み重ね、すてきだよ。';
  }
  O.setOnStreak(function (oto, streak) {
    if (!oto || !streak) return;
    if (Date.now() - _lastBondUpAt < 200) return;         // 同じふれあいで昇格が出た → 昇格優先
    showNudge('🎉', streakMsg(oto.name, streak));
  });

  // データ層フックを包んで、応援トーストも出す（app.js から呼ばれる）
  const _dataOnTimerStart      = O.onTimerStart;
  const _dataOnSessionComplete = O.onSessionComplete;
  O.onTimerStart = function () {
    try { if (_dataOnTimerStart) _dataOnTimerStart(); } catch (e) {}
    fireNudge('timer_start');
  };
  O.onSessionComplete = function (mins) {
    try { window.clearNextMoveGreeting(); } catch (e) { console.error(e); }   // 表示の失敗で完了処理を止めない
    _bondUpFired = false;                                 // 判定リセット
    let r = null;
    try { if (_dataOnSessionComplete) r = _dataOnSessionComplete(mins); } catch (e) {}
    if (!_bondUpFired) fireNudge('session_complete');     // 昇格を出した回は応援をスキップ
    return r;
  };

  // 節目の報酬をもらったときの知らせ。
  //  受け取っても何に使うか分からないと意味がないので、**使い道を必ず添える**。
  //  特別卵を持っていれば残り回数まで出す（集める目標になる）。
  function milestoneHintText(got) {
    const items = got.map(g => g.emoji + g.name + ' ×' + g.n).join(' / ');
    const why   = got.length === 1 ? got[0].label + '人だけに届くもの。' : '積み重ねた人だけに届くもの。';
    let use;
    try {
      const egg = O.listEggs().find(e => e.eggId === 'special_egg');
      use = egg
        ? '「特別卵」を起こすのに使える（あと' + Math.max(1, (egg.goal || 5) - (egg.gauge || 0)) + '回で誕生）'
        : 'ギルドの旅先で見つかる「特別卵」を起こせる';
    } catch (e) { use = '「特別卵」を起こすのに使える'; }
    return items + ' を受け取った！ ' + why + use;
  }

  function init() {
    injectAll();
    O.setOnChange(refreshHome);   // データ変更で 卵カード＋クエストカード を自動更新
    O.setOnHatch(showBirth);      // 孵化したら誕生演出
    refreshHome();
    O.openPanel = openPanel; O.closePanel = closePanel; O.openPanelAt = openPanelAt;
    O.renderHomeEggCard = renderHomeEggCard; O.renderQuestCard = renderQuestCard;
    O.renderHomeBuddyCard = renderHomeBuddyCard; O.refreshHome = refreshHome;
    O.renderPanel = renderPanel; O.showBirth = showBirth; O.fireNudge = fireNudge;
    // 節目の報酬は起動時に受け取る。セッション直後に出すと祝福が渋滞するため
    // （判断基準3「集中直後の余韻を奪わない」）、次に開いたときに知らせる。
    let _mileGot = [];
    try { _mileGot = O.claimMilestoneRewards() || []; } catch (e) {}
    const nushiGot = O.grantMissedNushiEggs(sugorokuData.pos);
    setTimeout(() => {
      const notices = [];
      if (_mileGot.length) notices.push(milestoneHintText(_mileGot));
      if (nushiGot) notices.push(`これまで踏破した大陸のぬしの卵が届いた（${nushiGot}個）`);
      if (notices.length) showNudge(_mileGot.length ? '🌈' : '🥚', notices.join(' ／ '));
      else fireNudge('home_open');
    }, 1200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

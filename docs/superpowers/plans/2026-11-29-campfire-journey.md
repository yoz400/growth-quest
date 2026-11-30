# 焚き火と旅（段階1） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **GQでの実行**：CLAUDE.md の分担に従い、各タスクは Codex（`codex exec -s workspace-write`）が実装し、クロが差分と受け入れ基準でレビューしてから commit/push する。Task 0 と Task 9 はクロが自分でやる。

**Goal:** 集中1回を「旅の1区間」にする。集中中はお供と卵が次の焚き火まで歩き、集中の後は「焚き火」1画面でお供の一言・卵の温め・報告・サイコロを受け取る。

**Architecture:** 卵の温めとはじまりの卵は otomon.js のデータ層（第1 IIFE）に足し、`window.Otomon` に公開する。焚き火は今の告（`#koku-overlay` / `showKoku`）の中身を作り替え、孵化と次の卵選びは焚き火の中の「段階」として出す。集中中の「旅」は `ANIMS` に1種類足して `#anim-stage` に描く。

**Tech Stack:** 素の JS・HTML・CSS（依存ゼロ）、Google Fonts（Zen Maru Gothic・DotGothic16）、テストは `tests.html`（ブラウザで開くだけ）。

**Spec:** `docs/superpowers/specs/2026-11-29-campfire-journey-design.md`（試作 https://claude.ai/artifact/Fb9diT2cpVDGnYFzxeUELk の E/F/G/H/I）

## Global Constraints

- JS/CSS を変えたら `bash tools/bump_version.sh`、JS を変えたら `python3 tools/check_load_order.py`（別IIFE呼び出し検査を含む）
- **otomon.js の UI層（第2 IIFE）からデータ層の関数は見えない**。UI層は `O.xxx`（`window.Otomon`）経由だけで呼ぶ
- モーダルは OverlayManager（core.js の DEFS）＋ `Overlay.open/close` のみ
- **新しい localStorage キーは作らない**。足すのは `gq_eggs` の各卵の `warming`・`warmMins`、`gq_otomon` の `recentLines`・`starterGranted`、`gq_settings` の `animJourneyMigrated` だけ
- 卵31個・目覚めアイテム75個（ヨージの実データ）は1つも消さない
- 装備・響く言葉は復活させない
- 1目盛り＝**25分**（はじまりの卵だけ**10分**・目盛り**2**）。目覚めアイテムは**焚き火1回につき1個**で **+1目盛り**
- 報告の形は 11/2 のまま（いま振るも可・報告すると雫＋祝福のおまけ1回）。焚き火の「またあとで」は**報告を自動で開かずに閉じる**
- 文字：本文とボタン `'Zen Maru Gothic'`、地名・見出し・タイマー `'DotGothic16'`。色：夜 `#1a1024`・焚き火 `#ffb25a`
- git commit / push はクロだけが行う（Codex はしない）

## Review Focus

1. **集中を終えたあと焚き火を開く前にアプリが落ちた**：卵は満タンのまま残り、次の焚き火を開いた瞬間に孵る（二重に温めない・孵化を失わない）→ Task 1・Task 5 のテスト
2. **途中で終えた集中・フロー（時間無制限）・1分未満**：途中・フローも分数どおり温まり、1分未満は何もしない → Task 1 のテスト
3. **お供はいるが卵が0個**：焚き火は卵の場所に「すごろくで新しい卵を見つけよう」、旅はお供だけ歩き、どこも落ちない → Task 3・Task 6 のテスト
4. **古いデータ**（眠っている卵・進行中の生活クエスト・`pendingId` 済みの卵・ぬしの卵）：眠りは起き、進行中クエストは最後まででき、`pendingId` とぬしは今のまま尊重される → Task 1 のテスト
5. **焚き火が他の画面（ログインボーナス等）と重なる**：Overlay の順番待ちで、焚き火が押せないまま見える状態にならない → Task 3 のテスト

---

### Task 0: 絵の素材を正式な置き場へ（クロ）

**Files:**
- Create: `assets/camp/bg-desert.webp`（試作の背景・1152×768）、`assets/camp/flame1.png`〜`flame3.png`（根元を閉じた版）、`assets/eggs/sand_egg.webp`（切り抜き済み・214×256）
- Modify: `sw.js`（事前キャッシュに上の5つ）

- [ ] **Step 1:** scratchpad の `camp_bg.webp`・`flame1-3.png`・`egg_sand.webp` を上の名前で置く
- [ ] **Step 2:** `ls -la assets/camp assets/eggs` で5ファイルあることを確認
- [ ] **Step 3:** Commit `chore: 焚き火の背景・炎・すなの卵の絵を追加`

### Task 1: 卵の温め（データ層）

**Files:**
- Modify: `scripts/otomon.js`（第1 IIFE：EGG_MASTER・卵の読み込み・`onSessionComplete`・`sleepStaleEggs`・`window.Otomon`）
- Test: `tests.html`

**Interfaces:**
- Produces（`window.Otomon` に公開）:
  - `WARM_MINS_PER_PIP = 25`
  - `getWarmingEgg(): Egg|null`
  - `setWarming(uid: string): boolean` — 1個だけ `warming:true`。前の卵の `gauge`・`warmMins` は残す
  - `warmEgg(mins: number): WarmResult|null` — `{uid, eggId, before, after, goal, full, autoPicked}`。温め中が無ければ**いちばん古い卵**（`gotAt` 最小）を温め中にしてから温め、`autoPicked:true` を返す（焚き火はこれを見て「次の卵をえらぶ」を出す。替えても温めた分はその卵に残る）。卵が0個なら `null`。`mins < 1` なら `null`
  - `getLastWarm(): WarmResult|null` — 直近の集中で `warmEgg` が返したもの（焚き火が読む。メモリのみ）
  - `pickShortcutItem(uid): string|null` — その卵が受け付けるアイテム（`acceptedItems` ＋ `retry_quill`）のうち**手持ちが最多**のID
  - `applyShortcut(uid, itemId): WarmResult|{error}` — 1個消費して +1目盛り（1回1個の制限は UI 側）
  - `hatchWarming(): Otomon|null` — 温め中の卵が満タンなら孵す。今の `hatch(uid)` を使う（`pendingId`・`nushiOf`・未所持優先・お供が居なければお供にする、はそのまま）。孵ったら `warming` は無し
  - `candidateEggs(n = 3): Egg[]` — 温め中を除き、**卵の種類（eggId）が重ならない**ように、めずらしさが混ざる順で最大 n 個
  - `grantStarterEggIfNeeded(): Egg|null` — 発見0体・卵0個・`starterGranted` 無しの時だけ `starter_egg` を1個渡し `starterGranted=true`
- EGG_MASTER に追加：`{ id:'starter_egg', name:'はじまりの卵', habitat:null, rarity:'N', accepts:['starter_seed'], goal:2, pipMins:10 }`。卵の目盛り数は `def.goal ?? HATCH_GOAL[rarity]`、1目盛りの分は `def.pipMins ?? 25`
- `onSessionComplete(mins)`：今の処理（bond・進行中クエストの自動達成）の後に `grantStarterEggIfNeeded()` → `warmEgg(mins)` → `lastWarm` に保存
- 読み込み時（1回・冪等）：`sleeping:true` の卵を `false` に戻す。`sleepStaleEggs()` は眠らせず、期限切れの進行中クエストを残す（最後までできる）

- [ ] **Step 1: 失敗するテストを書く**（tests.html。各テストは `localStorage` に `gq_eggs`/`gq_otomon`/`gq_wake_items` を置いてから `openAppFrame()`）

```js
addTest('卵: 40分で1目盛り＋15分持ち越し', async () => {/* sand_egg gauge0 goal3 warming → w.Otomon.warmEgg(40) */
  assertEq(r.after, 1); assertEq(w.Otomon.getWarmingEgg().warmMins, 15); });
addTest('卵: 温め中が無ければ一番古い卵を温め中にする', ...);   // gotAt 小さい方の uid・autoPicked===true
addTest('卵: 満タンを超えない・full=true', ...);                 // goal3 gauge2 → warmEgg(60) → after3 full
addTest('卵: 1分未満と卵0個は null', ...);
addTest('卵: 替えても前の卵の進みは残る', ...);                   // A warm 30 → setWarming(B) → A.gauge1 warmMins5
addTest('はじまりの卵: 0体0個の初回だけ・10分×2目盛り', ...);    // grant → warmEgg(20) full、2回目のgrantは null
addTest('近道: 受け付けるアイテムのうち最多を選び+1', ...);      // power_nut7 tidy_broom2 → 'power_nut'、applyで7→6
addTest('孵化: 満タンだけ孵り、未所持優先・卵消費・お供に', ...);
addTest('候補: 温め中を除き種類が重ならない3つ', ...);
addTest('古いデータ: 眠りが起き、pendingId とぬしを尊重', ...);
addTest('集中完了: onSessionComplete(25) で1回だけ温まる', ...); // completeSession 経由で gauge+1、再読み込みで増えない
```

- [ ] **Step 2:** `http://localhost:8123/tests.html` を開き、上の11件が FAIL（`warmEgg is not a function` 等）
- [ ] **Step 3:** 上の Interfaces どおりに実装（`gq_eggs` の各卵に `warming`・`warmMins` を足すだけ。キーは増やさない）
- [ ] **Step 4:** tests.html で全件 PASS（既存テストも PASS）、`python3 tools/check_load_order.py` が ✅
- [ ] **Step 5:** `bash tools/bump_version.sh` → クロのレビュー → Commit `feat: 卵を集中した分数で温める（データ層）`

### Task 2: お供の一言（文の組み立て）

**Files:**
- Modify: `scripts/otomon.js`（第1 IIFE：`recentLines` の保存。第2 IIFE：`LINE_TEMPLATES` と `composeLine`）
- Test: `tests.html`

**Interfaces:**
- Consumes: `getLastWarm()`（Task 1）、`BUDDY_LINES`・`BOND_MEMORIES`・`bondTier`
- Produces:
  - データ層 `getRecentLines(): string[]` / `pushRecentLine(id: string): void`（最大3件・`gq_otomon.recentLines`）
  - UI層 `composeLine(ctx): {id: string, text: string}`、`O.composeLine` として公開
  - `ctx = { speaker: {id, name, isFairy}, tierName, hour, mins, firstToday: bool, daysAway: number, warm: WarmResult|null, hatched: Otomon|null, yesterday: {genre, mins}|null, eggless: bool, starterJustGiven: bool }`
- 選び方：①出来事（`starterJustGiven`→`hatched`→`warm.full`→`warm`のあと1目盛り→`mins>=50`→`daysAway>=2`→`firstToday`→`eggless`）があればその話題 ②無ければ「昨日→時間帯→思い出（`BOND_MEMORIES` の題）→決めゼリフ（`BUDDY_LINES`）」を順に回す ③`getRecentLines()` に入っている型IDは選ばない
- 型は `{ id:'warm_near_1', topic:'warm_near', text:'{egg}、あと{left}分で生まれそう…！' }` の形。穴は `{name}{egg}{left}{mins}{genre}{days}{memory}`
- **文言は仮**：この Task では話題ごとに2つずつ（設計書・試作の文）だけ入れる。本番の40個前後はクロ→チャッピー→ヨージで別に用意して差し替える

- [ ] **Step 1: 失敗するテスト**

```js
addTest('一言: 出来事が優先される（full なら孵化の話）', ...);   // composeLine({warm:{full:true},...}).id が 'warm_full_' で始まる
addTest('一言: 直前3回と同じ型を使わない', ...);                  // 10回呼んで連続4回以内に重複なし
addTest('一言: 穴が埋まり { が残らない', ...);
addTest('一言: 妖精が話し手でも決めゼリフで落ちない', ...);
```

- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装
- [ ] **Step 4:** PASS・check_load_order ✅
- [ ] **Step 5:** bump → レビュー → Commit `feat: お供の一言をその日の出来事から組み立てる`

### Task 3: 焚き火の画面（告を作り替える）

**Files:**
- Modify: `index.html`（`#koku-overlay` の中身・Google Fonts の `<link>` に 2書体を追加）、`scripts/timer.js`（`showKoku`・`handleKokuClose`・新しい `closeKokuQuietly`）、`styles/app.css`（`.campfire-*`）、`scripts/settings-genre.js`（告の見た目の設定行を外す）
- Test: `tests.html`

**Interfaces:**
- Consumes: `O.getLastWarm`・`O.getWarmingEgg`・`O.pickShortcutItem`・`O.applyShortcut`・`O.composeLine`・`O.touchActiveOtomon`・`O.getActiveOtomon`
- Produces: `renderCampfire({mins, breakMins, kind, firstTodayXp, newBadges})`（timer.js・`showKoku` から呼ぶ）、背景の対応表 `CAMP_BG = { desert:'assets/camp/bg-desert.webp' }`（無い大陸は desert を `filter:hue-rotate` で仮表示）、卵の絵 `EGG_ART = { sand_egg:'assets/eggs/sand_egg.webp' }`（無い種類は sand_egg を色替え）
- 並び（上から）：場面（背景・炎3コマ・光・火の粉・お供・温め中の卵）→ 名前札つきセリフ窓 → 「N分 歩いた」＋XP・はじめて → 卵の目盛り（新しい1つがチカチカしてから灯る）＋「あと◯分」＋[◯◯で +1]（`pickShortcutItem` がある時だけ・押したら1回で消える）→ [世界樹に報告して 祝福を受ける]（＝今の `koku-close-btn`。報告画面へ進む）→ [いま振る]（チケットがある時）[N分 休憩]（完走時）→ [またあとで] → 名言・称号・服の色・新バッジ・スキル解放（出る時だけ）
- 「またあとで」と背景タップ：`_pendingPraisePrompt=false` にしてから閉じる（報告は開かない）
- 焚き火を開いたら `O.touchActiveOtomon()`（1日1回はデータ層が判定）
- 卵が0個でお供がいる：卵の場所に「すごろくで新しい卵を見つけよう」
- 設定画面：`#set-koku-style` の行を外す（`settings.kokuStyle` の保存値は消さない）

- [ ] **Step 1: 失敗するテスト**

```js
addTest('焚き火: 完走後に一言・分・卵の目盛りが出る', ...);       // completeSession → #koku-overlay 内に .campfire-line, 「歩いた」, .campfire-pip.on が warm.after 個
addTest('焚き火: またあとでは報告を開かずに閉じる', ...);          // click → 600ms後 fairy-overlay が開いていない
addTest('焚き火: 報告ボタンは今どおり報告へ進む', ...);            // koku-close-btn → fairy-overlay が開く
addTest('焚き火: 近道は1回だけ・押すと+1', ...);
addTest('焚き火: 卵0個・お供ありで落ちず案内が出る', ...);
addTest('焚き火: ログインボーナスと重なっても押せる', ...);        // Overlay.topId()==='koku-overlay' になってから操作できる
```

- [ ] **Step 2:** FAIL
- [ ] **Step 3:** 実装（試作 E の見た目を移す。炎は3枚の `<img>` を `steps(1)` で切替）
- [ ] **Step 4:** PASS・check_load_order ✅・390×844 で横スクロールなし
- [ ] **Step 5:** bump → レビュー → Commit `feat: 集中後の告を「焚き火」に作り替える`

### Task 4: 孵化の瞬間

**Files:** Modify `scripts/timer.js`（焚き火の段階 `'hatch'`）、`styles/app.css`（`.hatch-*`）／Test `tests.html`

**Interfaces:**
- Consumes: `O.hatchWarming()`、`getLastWarm().full`、`O.getWarmingEgg()`（開いた時点で満タンの卵）
- Produces: `playHatch(otomon): Promise<void>`（約4秒。終わると名前カードと [次の卵をえらぶ ›]）
- 順番と秒（試作 F）：0.3 最後の目盛り → 0.6 寄り・下が暗く「……！」→ 1.2 揺れ → 1.75/2.35 ひび → 2.75 閃光 → 2.9 殻の上半分が回って飛ぶ（卵の絵を `clip-path` で上下に分ける）・光の筋 → 3.0 登場・火花8方向 → 3.7 名前カード（めずらしさ・図鑑No・はじめての出会い・生まれた子の一言・お供の歓迎）
- 焚き火を開いた時点で温め中の卵が満タンなら、焚き火の最初に孵化を再生する（Review Focus 1）
- `prefers-reduced-motion` では揺れ・閃光を省き、名前カードをすぐ出す

- [ ] **Step 1: 失敗するテスト**：`'孵化: 満タンで焚き火を開くと孵り、卵が減り図鑑に増える'`、`'孵化: 焚き火を開く前に再読み込みしても孵化を失わない'`
- [ ] **Step 2:** FAIL → **Step 3:** 実装 → **Step 4:** PASS・check_load_order ✅
- [ ] **Step 5:** bump → レビュー → Commit `feat: 卵が孵る瞬間の演出`

### Task 5: 次の卵をえらぶ

**Files:** Modify `scripts/timer.js`（焚き火の段階 `'pick'`）、`styles/app.css`／Test `tests.html`

**Interfaces:**
- Consumes: `O.candidateEggs(3)`・`O.setWarming(uid)`・`O.listEggs()`
- 中身（試作 G）：焚き火の右に「？」→ 候補3カード（めずらしさ・目盛り数・約◯分・手持ち数）→ 押すと卵が火のそばに置かれ、お供の一言・生まれやすい子・近道アイテムが出て、ボタンが「◯◯を温める」に → [ほかの卵も見る（全部）]（図鑑パネルを開く）[あとで]
- 「あとで」・閉じる：温め中が無ければ**いちばん古い卵**を `setWarming`
- 出す場面：孵化のあと／`getLastWarm().autoPicked` が true の焚き火（段階1を入れた後の最初の焚き火はこれ。見出しは「今は◯◯を温めています。替える？」）

- [ ] **Step 1: 失敗するテスト**：`'次の卵: 選ぶと温め中になる'`、`'次の卵: あとでなら一番古い卵'`、`'次の卵: 卵0個なら出さない'`、`'次の卵: 温め中が無かった最初の焚き火で出て、替えても温めた分は前の卵に残る'`
- [ ] **Step 2〜4:** FAIL → 実装 → PASS
- [ ] **Step 5:** bump → レビュー → Commit `feat: 孵化のあとに次の卵をえらぶ`

### Task 6: 集中中の「旅」

**Files:** Modify `scripts/timer.js`（`ANIMS`・`startAnim`・`tick` から進み具合を渡す・`syncFloatingTimer`）、`scripts/core.js`（`settings.anim` の既定を `'journey'`）、`scripts/settings-genre.js`（読み込み時の移行）、`index.html`（`#set-anim` の先頭に `<option value="journey">🧭 旅</option>`）、`styles/app.css`（`.journey-*`）／Test `tests.html`

**Interfaces:**
- Consumes: `O.getActiveOtomon()`・`O.getWarmingEgg()`・`WARM_MINS_PER_PIP`
- Produces: `createJourney(stage): {stop(), pause(), resume(), update(leftSec, totalSec)}`
- 中身（試作 H）：3層の影絵（遠い台地90秒・砂丘40秒・地面16秒で1周）が流れ、お供が卵を連れて歩く（お供がいなければ導きの妖精、卵が無ければお供だけ）。地平線に次の焚き火の灯り。上に「次の焚き火まで あと◯分」の道のり（お供の位置が進む）。卵の目盛りと「あと◯分で生まれる」。一時停止で景色・足取りが止まる。セリフは出さない
- フロー（時間無制限）：道のりは出さず「◯分 歩いた」を出す
- `ANIMS`（ランダムの候補）には `journey` を**入れない**（ランダムは今の6種のまま）
- 移行：`settings.anim === 'random'` かつ `!settings.animJourneyMigrated` → `'journey'` にして `animJourneyMigrated=true`（1回だけ）。特定のアニメを選んでいた人はそのまま

- [ ] **Step 1: 失敗するテスト**：`'旅: 既定で旅が出て、一時停止で止まる'`、`'旅: ランダムだった人は1回だけ旅に移る'`、`'旅: お供0体なら妖精・卵0個ならお供だけで落ちない'`、`'旅: 390幅で横にはみ出さない'`
- [ ] **Step 2〜4:** FAIL → 実装 → PASS・check_load_order ✅
- [ ] **Step 5:** bump → レビュー → Commit `feat: 集中中にお供と卵が次の焚き火まで歩く`

### Task 7: 焚き火の外の卵まわり

**Files:** Modify `scripts/otomon.js`（第2 IIFE：`renderHomeEggCard`・図鑑の卵リスト・`useItemOnEgg` の入口）／Test `tests.html`

**Interfaces:** Consumes `O.setWarming`・`O.getWarmingEgg`・`O.getActiveQuest`
- 図鑑とホームの卵カード：「目覚めアイテムを使う／起こす」→「**この卵を温める**」（温め中の卵には「温め中」と目盛り）。**ここではアイテムを使えない**
- 進行中の生活クエストがある人だけ、今のクエストカードを出し、最後までできる（新しくは出ない）
- ホームの卵カード：温め中の卵の絵・目盛り・「あと◯分」

- [ ] **Step 1: 失敗するテスト**：`'図鑑: アイテム使用ボタンが無く、温めるに替わる'`、`'進行中の生活クエストは完了できる'`
- [ ] **Step 2〜4:** FAIL → 実装 → PASS
- [ ] **Step 5:** bump → レビュー → Commit `feat: 図鑑とホームの卵を「温める」に切り替え`

### Task 8: オトモン0体の人（はじまりの卵と妖精）

**Files:** Modify `scripts/timer.js`（焚き火・旅で話し手が妖精）、`scripts/otomon.js`（第2 IIFE：妖精の型 `starter_given`・`first_hatch_farewell`）／Test `tests.html`

**Interfaces:** Consumes `O.grantStarterEggIfNeeded`（Task 1 で `onSessionComplete` から呼ばれる）・`composeLine({speaker:{isFairy:true}, starterJustGiven})`
- はじめての焚き火（試作 I）：妖精が話し手。卵の場所の「？」に、はじまりの卵が光の輪と一緒に降りて着地。「この卵だけ、10分の集中で1目盛り温まる」
- はじまりの卵が孵ったら（Task 4 の演出）、生まれた子が自動でお供（`hatch` の既存動作）。名前カードのあと妖精「これからは、この子がきみと歩くよ。わたしは世界樹のそばにいるね」
- 妖精の絵：`assets/guide-fairy-smile.webp`

- [ ] **Step 1: 失敗するテスト**：`'新規: 初回の焚き火で妖精がはじまりの卵を渡す'`、`'新規: 20分ではじまりの卵が孵りお供になる'`（`localStorage.clear()` から）
- [ ] **Step 2〜4:** FAIL → 実装 → PASS
- [ ] **Step 5:** bump → レビュー → Commit `feat: オトモン0体の人に妖精とはじまりの卵`

### Task 9: 記録と仕上げ（クロ）

- [x] **Step 1:** `docs/architecture_review.md` §6 の台帳に `gq_eggs.warming/warmMins`・`gq_otomon.recentLines/starterGranted`・`gq_settings.animJourneyMigrated` を追記
- [x] **Step 2:** 試作の文言（仮）を、チャッピー下書き→ヨージ確認の40個前後に差し替える（`LINE_TEMPLATES`）
- [x] **Step 3:** ヨージのデータ（`growth-quest-backup-20261122.json`）を検証用ブラウザに入れ、焚き火→孵化→次の卵→旅を通しで操作。スマホ幅でスクショ
- [x] **Step 4:** `docs/AI/CURRENT.md`（60行以内）・`DECISIONS.md`・必要なら `FAILURES.md` を更新
- [x] **Step 5:** Commit・push・本番で `version.json` を確認

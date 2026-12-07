# ログインのお供の一言 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ログイン直後のお供の一言を「状況から話題を選び、同じ型を続けない」形にし、まだ集中していない日は［▶ 5分だけ始める］ボタン付きの後押しにする。ホームのお供カードの一言も日替わりにする。

**Architecture:** 一言を選ぶのは `scripts/otomon.js` UI層の純粋関数 `composeHomeLine(ctx)`（保存しない・グローバルを読まない）。状態（`homeTurn` など）は `gq_otomon` の中にあり、データ層の `getHomeLineState / saveHomeLineState` を `O.` 経由で使う。`fireNudge('home_open')` が状況を集めて `composeHomeLine` を呼び、表示した後に状態を保存する。吹き出し（`#otomon-nudge`）にボタンを1つ足す。

**Tech Stack:** 依存ゼロの素の JavaScript（ビルドなし）、localStorage、テストは `tests.html`（ブラウザで開く）。

**Spec:** `docs/superpowers/specs/2026-12-07-home-greeting-design.md`（必ず先に全部読む。この計画に無いことは設計書が正）

## Global Constraints

- **新しい localStorage キーを作らない**。`gq_otomon` に `homeTurn` / `homeLastTopic` / `homePush` の3項目を足すだけ。読み込み時に既定値を書き込まない（無い古いデータでもそのまま動く）
- **新しいファイルを作らない・`scripts/` の読み込み順を変えない**
- 掟2: ファイルをまたぐ関数は **呼ぶ時点（実行時）** にだけ使う。`otomon.js` から `window.isTimerIdle` / `window.startFiveMinuteSession` / `todayKey` / `data` / `genres` を読むのは、挨拶を出す瞬間だけ
- 掟2: `otomon.js` の UI層からデータ層の関数は `O.` 経由でしか見えない（`O.getState()` はコピー。代入しても保存されない）
- 一言の文は **設計書 §6 の表のまま**（型IDも表のまま）。絵文字・顔文字を足さない
- 図鑑の「覚えたセリフ」・なつき昇格（`openBondUp`）・焚き火の `composeLine` / `LINE_TEMPLATES` / `recentLines` は**変えない**
- 新しい XP・報酬を付けない
- `bash tools/bump_version.sh` は **Task 2 の最後に1回だけ**。`python3 tools/check_load_order.py` は各 Task の最後に実行し「✅ 問題なし」
- **git commit / push はしない**（レビュー後にクロが行う）
- 計画と設計書が食い違う・どちらとも取れるときは、推測で進めず止まって報告する

## Review Focus

1. `homeTurn` 等が無い古い `gq_otomon` → 普通に動き、起動しただけでは `gq_otomon` に新しい項目が書かれない（Task 1 にテスト）
2. `homePush.day` が昨日で `count: 2` → 今日は0回として数え、後押しが出る（Task 1 にテスト）
3. 解放済みの段階セリフが1本だけ（bond 0〜9）→ ポップに buddy 話題が出ない（Task 1 にテスト）
4. `historyDetails` に `hourMins` / `genres` が無い日だけの記録 → 落ちない。`home_continue_1` を飛ばし、usual にならない（Task 1 にテスト）
5. ログインボーナスが開いている間にタイマーを始めてから閉じた → 表示される一言にボタンが無い（Task 2 にテスト）

---

### Task 1: 一言を選ぶ（otomon.js：型・純粋関数・状態の保存）

**Files:**
- Modify: `scripts/otomon.js`
  - データ層: `getRecentLines / pushRecentLine`（579行付近）のそばに状態の読み書き
  - UI層: `LINE_TEMPLATES`（3035行付近）のそばに `HOME_LINE_TEMPLATES` と選ぶ関数
- Modify: `docs/architecture_review.md` §6 の台帳「オトモン」行の `gq_otomon` の説明に3項目を追記（設計書 §7 の形を1行で）
- Test: `tests.html`

**Interfaces:**
- Produces（データ層。`O.` に生やす）:
  - `O.getHomeLineState(): { homeTurn: object, homeLastTopic: string, homePush: { day, count, at } | null }` — 無い項目は `{}` / `''` / `null` を返す（保存はしない）
  - `O.saveHomeLineState(next): void` — 渡された3項目だけを `otomonState` に入れて `saveOtomon()`
- Produces（UI層。`O.` に生やす）:
  - `O.HOME_LINE_TEMPLATES: Array<{ id, topic, push: boolean, text }>` — 設計書 §6 の34本。topic は `return / fresh / egg_near / usual / continue / start / done_today / morning / day / night / memory / buddy`
  - `O.composeHomeLine(ctx): { id, text, topic, push, state } | null`
  - `O.homeBuddyLine(lines: string[], dayKey: string, offset = 0): string | null` — `lines` が空なら null。`index = (dayNumber(dayKey) + offset) % lines.length`。`dayNumber` は 'YYYY-MM-DD' を `Date.UTC` で日数にしたもの
  - `unlockedBuddyLines(id, bond): string[]` / `unlockedMemoryTitles(id, bond): string[]` — BOND_TIERS を順にたどり、`bond >= min` の段階の `BUDDY_LINES[id][段階名]` / `getBondMemory(id, min).title` を集める（UI層の内部関数でよい）

`ctx` の形（全部呼び出し側が用意する。`composeHomeLine` はグローバルを読まない）:

```text
{ now: Date, today: 'YYYY-MM-DD',
  history: { 'YYYY-MM-DD': 分 },              // data.history
  historyDetails: { 'YYYY-MM-DD': { genres?: {id:分}, hourMins?: {'20':25} } },
  genres: [{ id, name }],
  warmEgg: { name, left } | null,             // left = goal - gauge
  timerIdle: boolean,
  memories: string[], buddyLines: string[],   // 解放済みのもの
  state: O.getHomeLineState() の戻り値 }
```

戻り値の `state` は「この一言を表示したら保存する次の状態」（`homeTurn` の該当話題を1つ進める、ふだんの一言なら `homeLastTopic` にその話題、後押しなら `homePush` を `{ day: today, count: 今日の回数+1, at: now.getTime() }` にし **`homeLastTopic` を `''` にする**＝次のふだんの一言は候補の先頭から）。`homePush.day !== today` なら今日の回数は0。**3時間の判定は日付に関係なく `at` で行う**（23時に後押し→翌0時はボタンなし。12-07 Codex の確認で決定）。

決まり（設計書 §5.3〜§5.7。ここに無いことは設計書が正）:
- 後押し = `history[today]` が0か無い ＆ `timerIdle === true` ＆ 今日の回数 < 2 ＆ （`homePush.at` が無い or 3時間以上前）
- 後押しの話題は §5.4 の順で最初に当てはまるもの。月曜かつ1日なら `{fresh}` は「新しい月」
- いつもの時: 今日を含めない直近14日の `hourMins` で、その時に集中した日が3日以上。今の時がいつもの時 → usual を順に回す。今の時+1（24で割った余り）がいつもの時 → `home_usual_3` 固定（`homeTurn.usual` は進めない）
- ふだんの一言: 候補 `done_today`（今日集中済みのみ）→ 時間帯（morning 5〜11時／day 11〜18時／night 18〜5時）→ `memory`（memories が1つ以上）→ `buddy`（buddyLines が2本以上）。`homeLastTopic` が候補にあればその次から、無ければ先頭から
- 型の順番: `homeTurn[topic]`（無ければ1）番の型。差し込みが用意できない型（`{genre}` が無い等）は次の番号へ。次の状態では「使った番号の次」（3の次は1）
- `memory` は `memories` から `homeBuddyLine` と同じ日付の決め方（offset 0）、`buddy` は `homeBuddyLine(buddyLines, today, 1)`
- 差し込み: `{days}` 数字だけ、`{mins}` = `history[昨日]` の合計、`{genre}` = 昨日の `genres` で最長のジャンル名（ジャンルが見つからなければ「学習」、`genres` 自体が無ければ型を飛ばす）、`{todayMins}` = `history[today]`

- [x] **Step 1: 失敗するテストを書く**（tests.html。`openEggFrame([])` で開いた frame の `Otomon` を使う。下の `homeCtx` を共通の土台にする）

```js
const homeCtx = (over = {}) => ({
  now: new Date(2026, 11, 8, 12, 0),   // 2026-12-08 火曜 12:00
  today: '2026-12-08', history: {}, historyDetails: {}, genres: [{ id: 'g1', name: '救急' }],
  warmEgg: null, timerIdle: true, memories: [], buddyLines: ['a', 'b'],
  state: { homeTurn: {}, homeLastTopic: '', homePush: null }, ...over,
});
```

  テスト名と確かめること:
  - `ログインの一言: 後押しを出す条件` — 既定 → `push === true`／`history: {'2026-12-08': 25}` → false／`timerIdle: false` → false／`homePush: {day:'2026-12-08', count:2, at:0}` → false／`{day:'2026-12-08', count:1, at: now-2時間}` → false／`{day:'2026-12-08', count:1, at: now-3時間-1分}` → true／`{day:'2026-12-07', count:2, at: now-4時間}` → true（日が変わったら0回）／`{day:'2026-12-07', count:1, at: now-1時間}` → false（日をまたいでも3時間は空ける）
  - `ログインの一言: 後押しの話題の順番` — `history: {'2026-12-05':25}` → topic `return` かつ text に `3日ぶり`（12-08の型1番目は return_1 なので `homeTurn:{return:2}` を渡す）／月曜 `now: 2026-12-07 12:00`・`today:'2026-12-07'`・昨日集中 → `fresh`（「新しい週」）／`now: 2027-03-01`（月曜・1日）→ text に「新しい月」／`warmEgg:{name:'砂の卵', left:1}`・昨日集中 → `egg_near`／直近14日のうち3日（12-01〜12-03）の `historyDetails` に `hourMins:{'12':25}`（`history` は空のまま＝return にしない）→ `usual`／同じで `hourMins:{'13':25}` → id `home_usual_3`／`now` 2026-12-08 23時・3日 `hourMins:{'0':25}` → id `home_usual_3`／昨日集中のみ → `continue`／何も無し → `start`
  - `ログインの一言: 同じ話題は型を出し切るまで重複しない` — `start` 話題で、戻り値の `state` を次の ctx に渡して4回 → id が `start_1, start_2, start_3, start_1` の順
  - `ログインの一言: ふだんの一言は前回の次の話題から` — 今日集中済み・`homeLastTopic:'done_today'` → topic `day`（12時）／`homeLastTopic:'memory'`・`memories:['針に残した一分']` → `buddy`／同じで `buddyLines:['a']`（1本）→ `done_today`（buddy は候補外）
  - `ログインの一言: 差し込みが無い型は飛ばす` — 昨日 `history` だけ（`historyDetails` 無し）で continue を3回回す → `home_continue_1` が出ず、全 text に `{` が無い
  - `ログインの一言: 型は34本で責める言葉を含まない` — `O.HOME_LINE_TEMPLATES.length === 34`、どの text も `サボ / まだ / なのに / 途切れ / しないと` を含まない、id が重複しない
  - `ログインの一言: 古いデータでは起動で書き込まない` — `gq_otomon` に新3項目が無い状態で frame を開き、開いた後も `JSON.parse(localStorage.gq_otomon)` に `homeTurn` が無い（`nudgeOn:false` なので挨拶は出ない）

- [x] **Step 2: 失敗を確かめる**（クロがブラウザで。Codex は飛ばしてよい）

- [x] **Step 3: データ層に `getHomeLineState / saveHomeLineState` を足し、`O.` に生やす**

- [x] **Step 4: UI層に `HOME_LINE_TEMPLATES`（設計書 §6 の34本。`push` は後押しの表の18本が true）・`homeBuddyLine`・`unlockedBuddyLines`・`unlockedMemoryTitles`・`composeHomeLine` を足し、`O.HOME_LINE_TEMPLATES / O.composeHomeLine / O.homeBuddyLine` を生やす**

- [x] **Step 5: 台帳（architecture_review.md §6）に3項目を追記**

- [x] **Step 6: `python3 tools/check_load_order.py` が ✅**

---

### Task 2: 吹き出しのボタン・挨拶につなぐ・ホームのお供カード

**Files:**
- Modify: `scripts/otomon.js` — `injectNudge`（2233行付近）、`showNudge / _flushNudge / _renderNudge`（2272〜2303行付近）、吹き出しのCSS（1519〜1532行付近の注入CSS）、`renderHomeBuddyCard` の `.ohb-line`（2073行付近）、`fireNudge` の `home_open` 分岐（3569行付近）
- Modify: `scripts/timer.js` — `window.startFiveMinuteSession`（1679行付近）の隣に `window.isTimerIdle`
- Test: `tests.html`

**Interfaces:**
- Consumes: Task 1 の `O.composeHomeLine / O.homeBuddyLine / O.getHomeLineState / O.saveHomeLineState`、`unlockedBuddyLines / unlockedMemoryTitles`
- Produces:
  - `window.isTimerIdle = () => timerState === 'idle'`（timer.js）
  - `showNudge(emoji, text, otomon, opts?)` — `opts = { action?: { label, onClick }, duration?: ms }`。opts が無い呼び出しは今まで通り（5.6秒・ボタンなし）
  - 待機（`_nudgePending`）は、固定の内容のほかに **`build: () => ({ emoji, text, otomon, opts, onShown }) | null`** を持てる。表示する直前に `build()` を呼び、null なら何も出さない

やること:
- `fireNudge('home_open')`: 25秒の連発防止はいまの位置のまま。その後、`showNudge` に `build` を渡す。`build` の中で「お供がいる・`nudgeOn !== false`」を確かめ直し、ctx を集めて（`now = new Date()`、`today = todayKey()`、`data.history / data.historyDetails / genres`、温め中の卵 `O.getWarmingEgg()` から `{ name, left: goal - gauge }`、`timerIdle: window.isTimerIdle?.() === true`、解放済みの思い出・段階セリフ、`O.getHomeLineState()`）、`O.composeHomeLine(ctx)` を呼ぶ。`onShown` で `O.saveHomeLineState(line.state)`
- 後押し（`line.push`）なら `opts = { action: { label: '▶ 5分だけ始める', onClick: () => window.startFiveMinuteSession?.() }, duration: 10000 }`
- ボタンは吹き出しの文の下に1つ。押したら吹き出しを閉じてから `onClick`。ボタンの押下は外枠の「押せば閉じる」と二重にならないよう `stopPropagation`。ボタンなしの表示では、前回のボタンが残らないこと
- 今まであった `home_open` の「夜間特別」と個体の `home_open` 用 `nudge.text` は使わない（設計書 §5.5）。`timer_start` / `session_complete` など他の trigger は変えない
- `renderHomeBuddyCard` の `.ohb-line`: `O.homeBuddyLine(unlockedBuddyLines(o.id, bond), todayKey())`、null なら今まで通り `BOND_TONE` の先頭
- 吹き出しのボタンの見た目は既存の吹き出しに合わせる（390px 幅で吹き出し全体が画面内）
- 最後に `bash tools/bump_version.sh` を1回

- [x] **Step 1: 失敗するテストを書く**（tests.html。お供ありで開く: `gq_summoned='1'`・`gq_guide_tutorial_seen='1'`・`gq_loginbonus_seen=今日`・`gq_otomon={discovered:{echo_slime:{bond:120}}, active:'echo_slime', nudgeOn:true}`。挨拶は起動1.2秒後なので、`#otomon-nudge.show` を最大4秒待つ。テストの最後は `finally` で frame を消す）

  テスト名と確かめること:
  - `ログインの一言: ボタンで5分集中が始まる` — 今日の記録なし → `#otomon-nudge .ong-action` があり文字が `▶ 5分だけ始める`／押す → 吹き出しの `show` が外れ、`frame.contentWindow.isTimerIdle() === false`／`gq_otomon` の `homePush.count === 1`
  - `ログインの一言: 今日集中済みならボタンなし` — `gq_data` の `history[今日]=25` → 吹き出しは出るが `.ong-action` が無い（または非表示）
  - `ログインの一言: 390幅でボタン付きの吹き出しが収まる` — 390×844 で開き、`#otomon-nudge` の rect が `left >= 0`・`right <= 390`・`bottom <= 844`
  - `ログインの一言: 待っている間にタイマーを始めたらボタンなし` — `gq_loginbonus_seen` を入れずに開く（ログインボーナスが開く）→ ボーナスが開いたまま `frame.contentWindow.startFiveMinuteSession()` → ボーナスを閉じる（「受け取る」ボタン `#lb-claim-btn` を押す）→ 出た吹き出しに `.ong-action` が無い
  - `ホームのお供カード: 日替わりで、ポップのbuddyと別の文` — `O.homeBuddyLine(['a','b','c'], '2026-12-07')` と `'2026-12-08'` が違う／同じ日なら同じ／`offset 1` は offset 0 と違う
  - `ログインの一言: お供がいなければ出ない` — `active:''` で開き、4秒待っても `#otomon-nudge.show` が無い

- [x] **Step 2: 失敗を確かめる**（クロがブラウザで。Codex は飛ばしてよい）

- [x] **Step 3: timer.js に `window.isTimerIdle` を足す**

- [x] **Step 4: `showNudge` / `_flushNudge` / `_renderNudge` / `injectNudge` / CSS をボタンと `build` に対応させる**

- [x] **Step 5: `fireNudge('home_open')` を `composeHomeLine` につなぐ**

- [x] **Step 6: `renderHomeBuddyCard` の一言を日替わりにする**

- [x] **Step 7: 既存テスト（図鑑・なつき・焚き火の一言）を壊していないことをコードで確かめる**（実行はクロ）

- [x] **Step 8: `bash tools/bump_version.sh` を1回、`python3 tools/check_load_order.py` が ✅**

---

## 受け入れ基準（クロのレビューで確かめる）

- [x] tests.html が全部 PASS（新しいテスト 13本＋既存）
- [x] ヨージの 11/22 のデータで: 開くと状況に合った一言が出る／今日まだ集中していなければボタン付き／ボタンで5分集中が始まる／390幅で収まる
- [x] ホームのお供カードの一言が、ポップと同じ文になっていない
- [x] `python3 tools/check_load_order.py` が ✅、`version.json` と `?v=guild-N` がそろって上がっている
- [x] 新しいファイル・新しい `<script>`・新しい localStorage キーが無い

## Codex への依頼文

```text
docs/superpowers/plans/2026-12-07-home-greeting.md の Task 1〜2 を順に実装してください。
先に設計書 docs/superpowers/specs/2026-12-07-home-greeting-design.md と AGENTS.md を全部読んでください。

- テストは tests.html に計画のとおり書いてください。ブラウザでの実行はできなくてよい（クロが実行します）
- 各 Task の最後の check_load_order.py は必ず実行し、結果を報告してください
- 新しいファイルを作らない・scripts の読み込み順を変えない・localStorage の新キーを作らない（gq_otomon に3項目を足すだけ）
- 一言の文は設計書 §6 のまま使ってください
- 計画や設計書と食い違う・どちらとも取れる箇所があれば止まって報告してください。ただし、受け入れ基準と矛盾しない細かな実装の選び方は、あなたの判断で進めてかまいません
- git commit / push はしないでください
- 終わったら、変更したファイルの一覧、Task ごとに何をしたか、書いたテスト名、受け入れ基準のうち自分で確かめられたものとその根拠を報告してください
```

## レビュー記録（クロ・2026-12-07）

- Codex は着手前に確認2点で停止（日をまたぐ3時間・後押し直後のふだんの話題）→ 計画に反映（d558106）して再開。どちらも計画の書き写し漏れ・テストの例の誤り
- 差分レビュー: 設計書どおり。いつもの時の1時間前は `home_usual_3` 固定で番号を進めない／表示直前に `build` で選び直す／状態は `onShown` で表示後に保存／ボタンは `stopPropagation`。Codex の判断「ログインの挨拶とタイマー開始の応援が両方待機したら挨拶を先に」も妥当
- tests.html: 78 passed, 0 failed（新13本＋既存65本）。check_load_order ✅。guild-249
- ヨージの 11/22 のデータ（390×844）: 「17日ぶりの旅だね。今日は小さく始めよう。」＋［▶ 5分だけ始める］→ 押すと5分の旅が始まった。吹き出しは画面内（16〜374px）
- 気づき: 吹き出しは10秒で消えるので、読んで迷っているうちに消えることがある。実機で短すぎたら延ばす

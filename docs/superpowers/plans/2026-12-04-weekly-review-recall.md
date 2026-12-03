# 思い出す焚き火（週次レビューの見直し）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 焚き火でお供が1週間以上前の「世界樹の学び」を1日1回まで問いかけ（めくる→覚えてた／あやしい）、週はじめに先週の旅をひとこと語る。金色の帯・赤い点・スキップは無くす。

**Architecture:** 予定の計算と保存（`gq_recall`）は `scripts/calendar-review.js` のトップレベル関数（純粋関数＋薄い保存関数）。一言の選び方は `scripts/otomon.js` の `composeLine` に新しい型 `week_start`・`recall` を足す。焚き火の画面（`scripts/timer.js` の `renderCampfire`）が両者をつなぎ、吹き出しの中に「めくる」UIを出す。

**Tech Stack:** 依存ゼロの素の JavaScript（ビルドなし）、localStorage、テストは `tests.html`（ブラウザで開く）。

**Spec:** `docs/superpowers/specs/2026-12-04-weekly-review-recall-design.md`（必ず先に全部読む）

## Global Constraints

- 新しい localStorage キーは **`gq_recall` の1つだけ**。既存キーの中身・意味は変えない（`gq_rv_status` は「書かない」だけで消さない）
- **新しいファイルを作らない・`scripts/` の読み込み順を変えない**（index.html の `<script>` 並びはそのまま）
- 掟2: ファイルをまたぐ関数は **呼ぶ時点（実行時）** にだけ使う。読み込み時に後のファイルの関数を裸で呼ばない。`timer.js` は `calendar-review.js` より先に読まれるので、`timer.js` から呼ぶのは焚き火を描くとき（実行時）だけにする
- 掟2: `otomon.js` の UI層からデータ層の関数は `O.` 経由でしか見えない
- 掟3: モーダルは増やさない（吹き出しの中に出す）
- `bash tools/bump_version.sh` は **Task 4 の最後に1回だけ**。`python3 tools/check_load_order.py` は各 Task の最後に実行し「✅ 問題なし」
- 文言は設計書 §4 とこの計画に書いたものをそのまま使う（絵文字・顔文字を足さない）
- **git commit / push はしない**（レビュー後にクロが行う）
- 迷ったら、推測で進めず止まって報告する

## Review Focus

1. 1行目が空・空白だけの学び（`"\n痙攣\n…"`、`"   "`）→ 空白でない最初の行を手がかりにする／本文が空なら対象外（Task 1 にテスト）
2. 長い学び（300字・10行超）を開いた焚き火が、390×844 で「閉じる」ボタンを画面外に押し出さない（Task 3 にテスト）
3. 孵化した焚き火で「孵化のあと描き直し」（`.hatch-next` → `renderCampfire`）が走っても、その描き直しで問いかけ・週はじめが出ない（Task 3 にテスト）
4. ジャンルが削除された学び → ジャンル名は「学習」で出る（Task 1 にテスト）
5. 日付の境目: `createdAt` は UTC の ISO 文字列。日数は **端末の日付（ローカル）** で数える（日本時間 1:00 に書いた学びは「その日」）（Task 1 にテスト）

---

### Task 1: 予定の計算と保存（calendar-review.js）

**Files:**
- Modify: `scripts/calendar-review.js`（`loadReviewStatus` 付近 852行あたりに新しい区画「思い出す焚き火（gq_recall）」を足す）
- Modify: `docs/architecture_review.md` §6 の台帳「レビュー」行に `gq_recall` を追記（設計書 §5 の形を1行で）
- Test: `tests.html`

**Interfaces:**
- Produces（すべてトップレベルの `function`。`window` から見える）:
  - `recallLoad(): RecallState` — `{ notes: {}, shownDay: '', weekSaid: '', weekPos: {} }` を既定値として `gq_recall` を読む（壊れていたら既定値）
  - `recallSave(state: RecallState): void` — `safeSetItem('gq_recall', JSON.stringify(state))`
  - `recallNoteId(skillKey: string, createdAt: string): string` — `` `${skillKey}|${createdAt}` ``
  - `recallDaysBetween(fromKey: string, toKey: string): number` — 'YYYY-MM-DD' 同士の日数差（ローカル日付）
  - `recallAddDays(key: string, n: number): string` — 'YYYY-MM-DD' に n 日足す
  - `chooseRecall(todayKey: string, notesObj: object, state: RecallState, genreList: Array<{id,name}>): RecallCard | null` — 純粋関数（保存しない・グローバルを読まない）
  - `RecallCard = { id, cue, body, source, when }`
    - `cue`: 手がかり（20字超は先頭20字＋「…」）／`body`: 隠す本文（改行を保つ）／`source`: `"{ジャンル名}・{M}/{D}"`／`when`: `'先週' | '{n}週間前' | '{M}月'`
  - `pickRecallForToday(todayKey: string): RecallCard | null` — `recallLoad().shownDay === todayKey` なら null。そうでなければ `chooseRecall(todayKey, skillNotes, recallLoad(), genres)`
  - `markRecallShown(todayKey: string): void` — `shownDay` を記録して保存
  - `answerRecall(noteId: string, ans: 'ok'|'shaky', todayKey: string): void` — 設計書 §4.3 の段階表どおりに `notes[noteId]` を更新して保存
  - `buildWeekStart(now: Date): { weekKey, studyDays, time, place } | null`
  - `recordWeekPos(weekKey: string, pos: number): void` — その週の値が無いときだけ記録。直近8週だけ残す
  - `markWeekStartSaid(weekKey: string): void`
  - `fmtHoursJa(mins: number): string` — 500→`"8時間20分"`、45→`"45分"`、120→`"2時間"`

`chooseRecall` の決まり（設計書 §4.1・§4.3 の要約。ここに無いことは設計書が正）:
- 学びの列挙: `notesObj` は `{ skillKey: [{ text, createdAt }] }`。`skillKey` の最後の `_` より前がジャンルID（`genreList` で名前を引く。無ければ「学習」）
- 対象外: 本文が空白だけ／書いてから6日以内（`recallDaysBetween(書いた日, today) < 7`）／`state.notes[id].stage === 2`／`state.notes[id].due > todayKey`
- 手がかり: 空白でない行の1つ目が `cue`、その後の行が `body`。行が1つだけなら `cue = "{ジャンル名}で{M}/{D}に書いたこと"`、`body = 本文全体`
- 順番: ①`ans === 'shaky'`（`due` が古い順）→ ②記録なし かつ 書いてから7〜13日（新しい順）→ ③その他（期限＝記録があれば `due`、無ければ 書いた日+7。古い順）。最初の1つを返す
- `when`: 書いてからの日数 7〜13→`'先週'`、14〜29→`` `${Math.floor(d/7)}週間前` ``、30以上→`` `${M}月` ``（書いた月）

`buildWeekStart(now)` の決まり:
- `weekKey = getWeekKey(now)`、先週 = `getPrevWeekKey(weekKey)`
- `state.weekSaid === weekKey` → null／`analyzeWeek(先週).totalMins === 0` → null
- `place`: `state.weekPos[先週]` と `state.weekPos[weekKey]`（無ければ `sugorokuData.pos`）から設計書 §4.4 の4パターン。大陸は `window.Areas.continentForStage(sgGetStage(pos))`、エリアは `window.Areas.areaOf(sgGetCellNum(pos), 大陸.id)` の `name`。先週の値が無い・pos が 0 以下 → `''`

- [x] **Step 1: 失敗するテストを書く（tests.html の既存 `addTest` の並びの末尾に）**

```js
addTest('思い出す: 6日目は出ない・7日目から出る・空や卒業は出ない', async () => {
  const frame = await openAppFrame(); const w = frame.contentWindow;
  try {
    const notes = { g1_0: [
      { text: '痙攣\n強直性\n間代性', createdAt: '2026-11-13T03:00:00.000Z' },
      { text: '   ', createdAt: '2026-11-10T03:00:00.000Z' },
    ] };
    const genres = [{ id: 'g1', name: '救急' }];
    const empty = w.recallLoad();
    assertEq(w.chooseRecall('2026-11-19', notes, empty, genres), null, '6日目');
    const c = w.chooseRecall('2026-11-20', notes, empty, genres);
    assertEq([c.cue, c.body, c.source, c.when], ['痙攣', '強直性\n間代性', '救急・11/13', '先週'], '7日目');
    const id = w.recallNoteId('g1_0', '2026-11-13T03:00:00.000Z');
    const done = { ...empty, notes: { [id]: { stage: 2, due: '2026-11-01', last: '2026-11-01', ans: 'ok' } } };
    assertEq(w.chooseRecall('2026-12-30', notes, done, genres), null, '卒業と空白は出ない');
  } finally { frame.remove(); }
});

addTest('思い出す: 段階表（覚えてた→30日→卒業／あやしい→7日）', async () => {
  const frame = await openAppFrame(); const w = frame.contentWindow;
  try {
    localStorage.removeItem('gq_recall');
    w.answerRecall('k|t', 'shaky', '2026-12-01');
    assertEq(w.recallLoad().notes['k|t'], { stage: 0, due: '2026-12-08', last: '2026-12-01', ans: 'shaky' }, 'あやしい');
    w.answerRecall('k|t', 'ok', '2026-12-08');
    assertEq(w.recallLoad().notes['k|t'], { stage: 1, due: '2027-01-07', last: '2026-12-08', ans: 'ok' }, '覚えてた1回目');
    w.answerRecall('k|t', 'ok', '2027-01-07');
    assertEq(w.recallLoad().notes['k|t'].stage, 2, '覚えてた2回目で卒業');
  } finally { frame.remove(); }
});

addTest('思い出す: 選ぶ順番（あやしい→先週→在庫）と when', async () => {
  const frame = await openAppFrame(); const w = frame.contentWindow;
  try {
    const n = (d) => ({ text: '題' + d + '\n中身', createdAt: d + 'T03:00:00.000Z' });
    const notes = { g1_0: [n('2026-09-01'), n('2026-11-20'), n('2026-11-22'), n('2026-11-01')] };
    const g = [{ id: 'g1', name: '救急' }];
    let st = w.recallLoad();
    assertEq(w.chooseRecall('2026-11-30', notes, st, g).cue, '題2026-11-22', '先週の新しい順');
    st = { ...st, notes: { [w.recallNoteId('g1_0', '2026-11-01T03:00:00.000Z')]: { stage: 0, due: '2026-11-29', last: '2026-11-22', ans: 'shaky' } } };
    assertEq(w.chooseRecall('2026-11-30', notes, st, g).cue, '題2026-11-01', 'あやしいが最優先');
    const only = { g1_0: [n('2026-09-01'), n('2026-11-10')] };
    const c = w.chooseRecall('2026-11-30', only, w.recallLoad(), g);
    assertEq([c.cue, c.when], ['題2026-09-01', '9月'], '在庫は古い順・30日以上は月');
    assertEq(w.chooseRecall('2026-11-30', { g1_0: [n('2026-11-10')] }, w.recallLoad(), g).when, '2週間前', '14〜29日');
  } finally { frame.remove(); }
});

addTest('思い出す: 1行だけ・先頭が空行・ジャンル削除・長い手がかり・ローカル日付', async () => {
  const frame = await openAppFrame(); const w = frame.contentWindow;
  try {
    const st = w.recallLoad();
    const one = w.chooseRecall('2026-11-30', { gx_1: [{ text: 'ステロイドはバイタル変化を鈍らせる', createdAt: '2026-11-17T07:10:57.236Z' }] }, st, []);
    assertEq([one.cue, one.body, one.source], ['学習で11/17に書いたこと', 'ステロイドはバイタル変化を鈍らせる', '学習・11/17'], '1行だけ・ジャンル無し');
    const blank = w.chooseRecall('2026-11-30', { g1_0: [{ text: '\n  \n痙攣\n強直性', createdAt: '2026-11-17T07:00:00.000Z' }] }, st, [{ id: 'g1', name: '救急' }]);
    assertEq([blank.cue, blank.body], ['痙攣', '強直性'], '先頭の空行を飛ばす');
    const long = w.chooseRecall('2026-11-30', { g1_0: [{ text: 'あいうえおかきくけこさしすせそたちつてとなにぬねの\n中身', createdAt: '2026-11-17T07:00:00.000Z' }] }, st, []);
    assertEq(long.cue, 'あいうえおかきくけこさしすせそたちつてと…', '20字で切る');
    // 端末の日付で数える：ローカル 11/23 0:30 に書いたもの → 11/30 で7日目
    const local = new Date(2026, 10, 23, 0, 30).toISOString();
    assert(w.chooseRecall('2026-11-30', { g1_0: [{ text: 'a\nb', createdAt: local }] }, st, []), 'ローカル日付で7日目');
  } finally { frame.remove(); }
});

addTest('思い出す: 1日1回・週の位置は8週まで・時間の書き方', async () => {
  const frame = await openAppFrame(); const w = frame.contentWindow;
  try {
    localStorage.removeItem('gq_recall');
    w.markRecallShown('2026-11-30');
    assertEq(w.pickRecallForToday('2026-11-30'), null, '同じ日は出さない');
    for (let i = 0; i < 10; i++) w.recordWeekPos(w.recallAddDays('2026-09-07', i * 7), 100 + i);
    w.recordWeekPos('2026-09-07', 999);
    w.recordWeekPos('2026-11-09', 1);
    assertEq(Object.keys(w.recallLoad().weekPos).length, 8, '直近8週だけ');
    assertEq(w.recallLoad().weekPos['2026-11-09'], 109, '既にある週は上書きしない');
    assertEq([w.fmtHoursJa(500), w.fmtHoursJa(45), w.fmtHoursJa(120)], ['8時間20分', '45分', '2時間'], '時間');
  } finally { frame.remove(); }
});
```

```js
addTest('週はじめ: 先週の記録があれば1回だけ・大陸をまたぐ place', async () => {
  const frame = await openAppFrame(); const w = frame.contentWindow;
  try {
    localStorage.removeItem('gq_recall');
    const now = new Date(); const wk = w.getWeekKey(now); const prev = w.getPrevWeekKey(wk);
    assertEq(w.buildWeekStart(now), null, '先週0分なら出ない');
    // data・sugorokuData はトップレベルの let なので window から見えない → eval で触る
    // （analyzeWeek が data.history 以外を見ているなら、それに合わせて先週500分の記録を作ること）
    w.eval(`data.history['${prev}'] = 500; sugorokuData.pos = 806;`);
    w.recordWeekPos(prev, 791);
    const ws = w.buildWeekStart(now);
    assertEq([ws.time, ws.place], ['8時間20分', '結びの大陸から習慣の大陸へ。'], '大陸をまたぐ');
    w.markWeekStartSaid(wk);
    assertEq(w.buildWeekStart(now), null, '同じ週は1回だけ');
  } finally { frame.remove(); }
});
```

- [x] **Step 2: テストが失敗することを確かめる** — クロがブラウザで `http://localhost:8123/tests.html` を開く（Codex は実行できないので、この Step は飛ばしてよい。代わりに「書いたテスト名」を報告に含める）

- [x] **Step 3: Interfaces の関数を calendar-review.js に実装する**

  `buildWeekStart` の `time` は `fmtHoursJa(analyzeWeek(先週).totalMins)`、`studyDays` は `analyzeWeek(先週).studyDays`。

- [x] **Step 4: 台帳を更新する** — `docs/architecture_review.md` §6「レビュー」行を `gq_reviews, gq_rv_status（2026-12-04 から書かない。値は残す）, gq_recall（思い出す焚き火: notes{noteId:{stage,due,last,ans}}・shownDay・weekSaid・weekPos。設計書 2026-12-04-weekly-review-recall-design.md §5）` にする

- [x] **Step 5: `python3 tools/check_load_order.py` が「✅ 問題なし」**

---

### Task 2: 一言の新しい型（otomon.js の composeLine）

**Files:**
- Modify: `scripts/otomon.js`（`LINE_TEMPLATES` 3037行付近の配列、`composeLine` 3078行付近）
- Test: `tests.html`

**Interfaces:**
- Consumes: なし（ctx で受け取るだけ。calendar-review.js の関数は呼ばない）
- Produces:
  - `composeLine(ctx)` の ctx に任意の2つを追加: `weekStart: { studyDays, time, place } | null`、`recall: RecallCard | null`
  - 戻り値に `topic` を追加: `{ id, text, topic }`

- [x] **Step 1: 失敗するテストを書く**（既存の `lineContext` を使う）

```js
addTest('一言: 問いかけと週はじめの優先順位', async () => {
  const frame = await openEggFrame([]);
  try {
    const O = frame.contentWindow.Otomon;
    const recall = { id: 'k|t', cue: '痙攣', body: '強直性', source: '救急・11/13', when: '先週' };
    const weekStart = { studyDays: 6, time: '8時間20分', place: '竜の渓谷から大ギルドの塔まで。' };
    assertEq(O.composeLine({ ...lineContext, recall, firstToday: true, mins: 60 }).topic, 'recall', '今日はじめて・50分以上より問いかけ');
    assertEq(O.composeLine({ ...lineContext, recall, daysAway: 3 }).topic, 'return', '久しぶりは問いかけより上');
    assertEq(O.composeLine({ ...lineContext, recall, weekStart }).topic, 'week_start', '週はじめは問いかけより上');
    assertEq(O.composeLine({ ...lineContext, recall, weekStart, warm: { full: true } }).topic, 'warm_full', '卵満タンが最上位側');
    const r = O.composeLine({ ...lineContext, recall });
    assert(r.text.includes('痙攣') && !r.text.includes('{'), '手がかりを差し込む');
    const ws = O.composeLine({ ...lineContext, weekStart: { ...weekStart, place: '' } });
    assert(!ws.text.includes('{') && !ws.text.includes('。。'), 'place が空でも文が崩れない');
  } finally { frame.remove(); }
});
```

- [x] **Step 2: 失敗を確かめる**（クロがブラウザで。Codex は飛ばしてよい）

- [x] **Step 3: LINE_TEMPLATES に6本を足す**（文言は設計書どおり。id はこの通り）

```js
{ id:'week_start_1', topic:'week_start', text:'先週は{studyDays}日、{time}歩いたね。{place}' },
{ id:'week_start_2', topic:'week_start', text:'先週の旅は{time}。{place}' },
{ id:'week_start_3', topic:'week_start', text:'{studyDays}日ぶんの足あとが、先週に残っているよ。{place}' },
{ id:'recall_1', topic:'recall', text:'{when}のきみが世界樹に残した「{cue}」。覚えてる？' },
{ id:'recall_2', topic:'recall', text:'「{cue}」……{when}の焚き火で書いていたね。中身、出てくる？' },
{ id:'recall_3', topic:'recall', text:'世界樹に残っている「{cue}」。どんなことだったっけ。' },
```

- [x] **Step 4: composeLine の出来事の並びを設計書 §4.1 の順にする**

  `first_hatch_farewell → starter_given → hatched → warm_full → warm_near → week_start（ctx.weekStart） → return → recall（ctx.recall） → long_focus → first_today → eggless`。`values` に `studyDays, time, place`（weekStart から）と `cue, when`（recall から）を足す。戻り値に `topic: selected.topic`。

- [x] **Step 5: 既存の「一言:」テスト4本が壊れていないこと**（ctx に weekStart/recall が無いときの動きは今と同じ）

---

### Task 3: 焚き火につなぐ・めくるUI（timer.js / index.html / app.css）

**Files:**
- Modify: `scripts/timer.js`（`renderCampfire` 848行付近、`resetCampfireStage` 745行付近）
- Modify: `index.html`（`.campfire-dialogue` の中、`.campfire-line` の直後。344行付近）
- Modify: `styles/app.css`（`.campfire-line` 6476行付近の後ろ）
- Test: `tests.html`

**Interfaces:**
- Consumes: Task 1 の `getWeekKey, recordWeekPos, buildWeekStart, markWeekStartSaid, pickRecallForToday, markRecallShown, answerRecall`（すべて実行時に呼ぶ）、Task 2 の `composeLine` の `weekStart`・`recall`・戻り値 `topic`
- Produces: DOM `.campfire-recall`（中に `.recall-flip`・`.recall-body`・`.recall-source`・`.recall-ok`・`.recall-shaky`）

マークアップ（`.campfire-line` の直後）:

```html
<div class="campfire-recall" hidden>
  <button type="button" class="recall-flip">めくる</button>
  <div class="recall-open" hidden>
    <p class="recall-body"></p>
    <div class="recall-source"></div>
    <div class="recall-answers">
      <button type="button" class="recall-ok">覚えてた</button>
      <button type="button" class="recall-shaky">あやしい</button>
    </div>
  </div>
</div>
```

返事の文（押したあと `.campfire-line` をこれに替える。2本からランダム）:
- 覚えてた: `ちゃんと残ってるね。`／`覚えてたね。火が少し明るくなった。`
- あやしい: `また今度、いっしょに思い出そう。`／`あやしいくらいが、思い出しどきだよ。`

- [x] **Step 1: 失敗するテストを書く**（既存の `openCompletedCampfire` を使う。学びと `gq_recall` は `localStorage.clear()` の後・フレームを開く前に入れる必要があるので、`openCompletedCampfire` に `extraStorage = {}` 引数を足し、`savePausedCampfireTimer()` の直前で `Object.entries(extraStorage).forEach(([k, v]) => localStorage.setItem(k, v))` する）

```js
const oldNote = (days, text = '痙攣\n強直性\n間代性') => {
  const d = new Date(); d.setDate(d.getDate() - days);
  return JSON.stringify({ test_0: [{ text, createdAt: d.toISOString() }] });
};

addTest('思い出す焚き火: 問いかけ→めくる→覚えてた', async () => {
  const frame = await openCompletedCampfire({ eggless: true, extraStorage: { gq_skill_notes: oldNote(8) } });
  try {
    const doc = frame.contentDocument;
    const box = doc.querySelector('#koku-content .campfire-recall');
    assert(!box.hidden, '問いかけが出る');
    assert(doc.querySelector('#koku-content .campfire-line').textContent.includes('痙攣'), '手がかり');
    doc.querySelector('.recall-flip').click();
    assertEq(doc.querySelector('.recall-body').textContent, '強直性\n間代性', '本文が開く');
    doc.querySelector('.recall-ok').click();
    const rec = JSON.parse(localStorage.getItem('gq_recall'));
    assertEq(Object.values(rec.notes)[0].stage, 1, '覚えてたを記録');
    assert(doc.querySelector('.recall-answers').hidden, '答えたらボタンが消える');
  } finally { frame.remove(); }
});

addTest('思い出す焚き火: めくらずに閉じても予定は変わらない', async () => {
  const frame = await openCompletedCampfire({ eggless: true, extraStorage: { gq_skill_notes: oldNote(8) } });
  try {
    frame.contentDocument.getElementById('koku-close-btn').click();
    const rec = JSON.parse(localStorage.getItem('gq_recall'));
    assertEq(rec.notes, {}, '記録を作らない');
    assert(rec.shownDay, '今日は出した扱い');
  } finally { frame.remove(); }
});

addTest('思い出す焚き火: 長い学びでも閉じるボタンが画面内（390×844）', async () => {
  const long = Array.from({ length: 14 }, (_, i) => `${i + 1}行目 ここに長めの学びの文がつづいていく`).join('\n');
  const frame = await openCompletedCampfire({ eggless: true, extraStorage: { gq_skill_notes: oldNote(8, '題\n' + long) } });
  try {
    const doc = frame.contentDocument;
    doc.querySelector('.recall-flip').click();
    const r = doc.getElementById('koku-close-btn').getBoundingClientRect();
    assert(r.bottom <= 844 && r.top >= 0, '閉じるボタンが見える');
  } finally { frame.remove(); }
});

addTest('思い出す焚き火: 孵化した焚き火の描き直しでは出ない', async () => {
  // 既存の孵化テスト（.hatch-next を押す流れ）と同じ準備で、満タン直前の卵＋8日前の学びを入れる
  // .hatch-next を押したあと: .campfire-recall が hidden、gq_recall.shownDay が空
});
```

最後のテストは、`tests.html` 内の既存の孵化テスト（`.hatch-next` をクリックしているもの）の準備をそのまま流用して完成させること（`extraStorage` に `gq_skill_notes: oldNote(8)` を足すだけ）。

- [x] **Step 2: 失敗を確かめる**（クロがブラウザで。Codex は飛ばしてよい）

- [x] **Step 3: renderCampfire をつなぐ**

  - `renderArgs.lineDone` が無いとき（＝その焚き火の最初の描画）だけ、下を行い、最後に `renderArgs.lineDone = true`。2回目以降（孵化のあとの描き直し）は `weekStart`・`recall` とも null を渡す
    1. `const wk = getWeekKey(new Date()); recordWeekPos(wk, sugorokuData.pos);`
    2. `weekStart = buildWeekStart(new Date())`、`recall = pickRecallForToday(todayKey())`
  - `composeLine` に `weekStart, recall` を渡す。戻り値の `topic` が `'week_start'` なら `markWeekStartSaid(wk)`、`'recall'` なら `markRecallShown(todayKey())` して下のUIを出す。それ以外は `.campfire-recall` を hidden
  - めくる: `.recall-flip` を隠し `.recall-open` を出す。`.recall-body` に `recall.body`（`textContent`）、`.recall-source` に `🌳 ${recall.source}`
  - 答え: `answerRecall(recall.id, 'ok'|'shaky', todayKey())` → `.recall-answers` を hidden → `.campfire-line` を返事の文に替える
  - `resetCampfireStage` で `.campfire-recall` を hidden、`.recall-flip` を表示、`.recall-open` を hidden に戻す

- [x] **Step 4: CSS**

  `.recall-body` は `white-space: pre-wrap; max-height: 9.5em; overflow-y: auto;`。ボタンは焚き火の既存ボタンの色に合わせる（見た目は任せる）。吹き出しの外へはみ出さないこと。

- [x] **Step 5: `python3 tools/check_load_order.py` が「✅ 問題なし」**（バージョン上げは Task 4 の最後でまとめて）

---

### Task 4: 金色の帯・赤い点・スキップを無くす（calendar-review.js）

**Files:**
- Modify: `scripts/calendar-review.js`（`checkWeeklyReviewTrigger` 2262行付近、`renderReviewFooter` 1624行付近、`skipReview` 2218行付近）
- Test: `tests.html`

**Interfaces:**
- Consumes: なし
- Produces: `checkWeeklyReviewTrigger()` は `setReviewDot(false)` だけを行う（呼び出し元 `boot.js:86` と `window.checkWeeklyReviewTrigger` はそのまま残す）

- [x] **Step 1: 失敗するテストを書く**

```js
addTest('週次レビュー: 帯も赤い点も出ない', async () => {
  localStorage.clear();
  localStorage.setItem('gq_summoned', '1');
  localStorage.setItem('gq_unlocks', JSON.stringify(['review']));
  const frame = await openAppFrame(390, 844);
  try {
    const w = frame.contentWindow, doc = frame.contentDocument;
    w.checkWeeklyReviewTrigger();
    await wait(2600);
    assert(!doc.getElementById('review-prompt').classList.contains('show'), '帯が出ない');
    assertEq(JSON.parse(localStorage.getItem('gq_rv_status') || 'null'), null, 'スキップ記録を書かない');
    w.openReviewModal(w.getWeekKey(new Date()), 'week');
    assert(!doc.getElementById('review-skip-btn'), 'スキップボタンが無い');
    assert(doc.getElementById('review-save-btn'), '保存ボタンは残る');
  } finally { frame.remove(); }
});
```

（`#review-prompt` の「出ている」状態のクラス名が `show` でなければ、`showReviewAutoPrompt` が付けるクラスに合わせて直す）

**既存テストの置き換え**: `tests.html` の既存テスト「レビュー通知は記録のある週だけ表示し、モーダル中は隠れる」（帯が自動で出ることを確かめている）は、この Task で **削除** する。
代わりに上の新テストを、そのテストと同じやり方（`gq_data` に `history: { '2026-10-18': 5 }`、`w.Date` を差し替え）で **日曜 `2026-10-18T21:00:00` と月曜 `2026-10-19T10:00:00` の2回** 回し、どちらも「帯が出ない」「ヘッダーの赤い点が出ない（`setReviewDot` が付ける表示が無い）」「`gq_rv_status` が書かれない」を確かめる形にする（`finally` で `w.Date` を戻す）。

- [x] **Step 2: 失敗を確かめる**（クロがブラウザで。Codex は飛ばしてよい）

- [x] **Step 3: 実装** — `checkWeeklyReviewTrigger` の中身を `setReviewDot(false)` だけにする。`renderReviewFooter` の週モードから「後で見る」ボタンを外す。`skipReview` を削除し、ほかに参照が残っていないことを `grep -n skipReview scripts/*.js` で確かめる。`gq_rv_status` への書き込み（`saveReviewStatus()` の呼び出し）は **すべて外す**（`saveAndCloseReview` のスキップ回数リセット、帯を閉じる処理を含む）。読み込み（`loadReviewStatus`）は残してよい。`showReviewAutoPrompt` などの帯の関数と `#review-prompt` の要素は **消さない**（`otomon.js:2256` が参照しているため。呼ばれなくなるだけ）

- [x] **Step 4: `bash tools/bump_version.sh` を1回、`python3 tools/check_load_order.py` が「✅ 問題なし」**

---

## 受け入れ基準（クロのレビューで確かめる）

- [x] tests.html が全部 PASS（新しいテスト 12本＋既存）
- [x] ヨージの 11/22 のデータで: 焚き火に問いかけが出る／めくると学びが読める／390幅で閉じるボタンが見える
- [x] 孵化・卵満タン・久しぶり・週はじめの焚き火では問いかけが出ない
- [x] 日曜20時以降・月曜にアプリを開いても、金色の帯と赤い点が出ない
- [x] `python3 tools/check_load_order.py` が ✅、`version.json` と `?v=guild-N` がそろって上がっている
- [x] 新しいファイル・新しい `<script>` が無い。localStorage の新キーは `gq_recall` だけ

## Codex への依頼文

```text
docs/superpowers/plans/2026-12-04-weekly-review-recall.md の Task 1〜4 を順に実装してください。
先に設計書 docs/superpowers/specs/2026-12-04-weekly-review-recall-design.md と AGENTS.md を全部読んでください。

- テストは tests.html に計画のとおり書いてください。ブラウザでの実行はできなくてよい（クロが実行します）
- 各 Task の最後の check_load_order.py は必ず実行し、結果を報告してください
- 新しいファイルを作らない・scripts の読み込み順を変えない・localStorage の新キーは gq_recall だけ
- 計画や設計書と食い違う・どちらとも取れる箇所があれば、推測で進めず止まって報告してください
- git commit / push はしないでください
- 終わったら、変更したファイルの一覧、Task ごとに何をしたか、書いたテスト名、受け入れ基準のうち自分で確かめられたものとその根拠を報告してください
```

## レビュー記録（クロ・2026-12-04）

- Codex が Task 1〜4 を実装（着手前に計画の食い違いを2回報告して停止 → 計画を直して再開）
- 差分レビュー: 計画どおり。Codex の判断「卵選びが先に開く焚き火では問いかけ・週はじめを出さず、出したとも数えない」を採用
- tests.html 1回目: 64/65。「長い学びでも閉じるボタンが画面内（390×844）」が失敗（閉じるが 805〜865 に押し出された）→ クロが `.recall-body` の max-height を 9.5em→6em（749〜809 に収まる）
- tests.html 2回目: **65/65**。check_load_order ✅
- ヨージの 11/22 データ: 12日ぶり→「おかえり」が優先／1回目は卵選び・2回目は「あと1目盛り」が優先（いずれも設計どおり）／卵が無い状態で問いかけ「7月のきみが…」→めくる→あやしい→12/11 に再登場予定、390幅で収まる
- 合格。guild-248 で本番（01466c1）

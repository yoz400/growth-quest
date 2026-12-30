// IIFE外に残す: 仕様§4の最難関急所。外部ファイルが読み書きする中枢状態。
let _gqObservedDay;
let data;
let settings;
let genres;
let currentGenreId;
let editingGenreId;
let itemBuffs;
let activeBuffs;
let itemDex;
let sugorokuData;
let pendingSugorokuRoll;
let _sgSpinInt;
let _sgSpinT1;
let _sgSpinT2;
let _sgAutoClose;
let _sgWalkTimers;
let sgAnimating;
let sgAnimCell;      // 歩行アニメ中に「いまコマが居るマス」。null＝実際の位置を使う
let sgPendingWalk;
let _sgPendingReward;
let _sgJustRolled;
let inventory;
let equippedItems;
let itemMemories;

(function () {
// ═══════════════════════════════════════════════════════
//  DATA
// ═══════════════════════════════════════════════════════
/* ===== OverlayManager: オーバーレイの交通整理（同時に操作できるのは1つ） ===== */
const Overlay = (() => {
  const stack = [];
  const lastFocus = new Map();
  const closeHooks = new Map();

  const DEFS = {
    'login-bonus-overlay':    { openClass: 'open', dismissible: false },
    'koku-overlay':           { openClass: 'active', dismissible: true },
    'focus-session-overlay':  { openClass: 'open', dismissible: false },
    'genre-overlay':          { openClass: 'open', dismissible: true },
    'badges-overlay':         { openClass: 'open', dismissible: true },
    'equipment-get-overlay':  { openClass: 'open', dismissible: true },
    'board-overlay':          { openClass: 'open', dismissible: true },
    'world-map-overlay':      { openClass: 'open', dismissible: true },
    'item-dex-overlay':       { openClass: 'open', dismissible: true },
    'skill-overlay':          { openClass: 'open', dismissible: true },
    'review-overlay':         { openClass: 'open', dismissible: true },
    'avatar-overlay':         { openClass: 'open', dismissible: true },
    'settings-overlay':       { openClass: 'open', dismissible: true },
    'guide-tutorial-overlay': { openClass: 'open', dismissible: false },
    'guild-overlay':          { openClass: 'open', dismissible: true },
    'vow-blessing-overlay':   { openClass: 'open', dismissible: true },
    'fairy-overlay':          { openClass: 'open', dismissible: true },
    'fairy-guide-overlay':    { openClass: 'open', dismissible: true },
    'habit-wizard-overlay':   { openClass: 'open', dismissible: false },
    'summon-overlay':         { openClass: 'open', dismissible: false },
    'urgent-overlay':         { openClass: 'open', dismissible: true },
    'otomon-overlay':         { openClass: 'open', dismissible: true },
    'otomon-birth-overlay':   { openClass: 'open', dismissible: true },
    'otomon-bondup-overlay':  { openClass: 'open', dismissible: true },
  };
  const OVERLAY_IDS = Object.keys(DEFS);
  const FOCUSABLE = [
    'a[href]', 'button:not([disabled])', 'input:not([disabled])',
    'select:not([disabled])', 'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');

  const def = id => ({ openClass: 'open', dismissible: true, ...(DEFS[id] || {}) });
  const el = id => document.getElementById(id);

  function setInert(target, value) {
    if (target && target instanceof HTMLElement) target.inert = value;
  }

  function isInTopPath(node, topEl) {
    return node === topEl || node.contains(topEl);
  }

  function syncPageInert(topEl) {
    const hasOverlay = stack.length > 0;
    const app = document.getElementById('app');
    Array.from(document.body.children).forEach(child => {
      if (child.tagName === 'SCRIPT') return;
      setInert(child, hasOverlay && (!topEl || !isInTopPath(child, topEl)));
    });
    if (!app) return;
    Array.from(app.children).forEach(child => {
      setInert(child, hasOverlay && (!topEl || !isInTopPath(child, topEl)));
    });
  }

  function syncInert() {
    const top = stack[stack.length - 1];
    const topEl = top ? el(top) : null;
    stack.forEach(id => {
      const overlay = el(id);
      if (!overlay) return;
      overlay.inert = id !== top;
      overlay.setAttribute('aria-hidden', id === top ? 'false' : 'true');
    });
    syncPageInert(topEl);
  }

  // 最前面（最後に積んだ画面）だけが押せるので、見た目も必ず一番手前にする。
  // CSS の重なり順は固定なので、焚き火(100)の上に図鑑(94)を開くと「後ろに隠れて開き、
  // 見えている焚き火は押せない」状態になっていた（2026-12-03 孵化後のボタンが無反応）。
  function raiseAboveStack(overlay) {
    overlay.style.zIndex = '';
    const below = stack.slice(0, -1).map(id => el(id)).filter(Boolean)
      .map(node => parseInt(getComputedStyle(node).zIndex, 10) || 0);
    if (!below.length) return;
    const highest = Math.max(...below);
    if ((parseInt(getComputedStyle(overlay).zIndex, 10) || 0) <= highest) {
      overlay.style.zIndex = String(highest + 1);
    }
  }

  function getFocusable(overlay) {
    return Array.from(overlay.querySelectorAll(FOCUSABLE))
      .filter(node => node.offsetParent !== null || node === document.activeElement);
  }

  function focusFirst(id) {
    const overlay = el(id);
    const first = overlay ? getFocusable(overlay)[0] : null;
    if (first) first.focus();
  }

  function open(id, { onClose } = {}) {
    const overlay = el(id);
    if (!overlay) return;
    if (stack.includes(id)) return;
    lastFocus.set(id, document.activeElement);
    if (onClose) closeHooks.set(id, onClose);
    stack.push(id);
    clearTimeout(settleTimer); settleTimer = null;   // 順番待ちは、また空くまで待つ
    raiseAboveStack(overlay);
    overlay.classList.add(def(id).openClass);
    overlay.setAttribute('aria-hidden', 'false');
    syncInert();
    // フォーカスは「1フレーム描画したあと」に当てる。
    // openClass を付けた直後はまだ visibility:hidden（overlay共通のフェード演出）で、
    // 見えない要素は focus() が黙って失敗する（エラーも出ないので気づけない）。
    // setTimeout 0 では早すぎたため rAF 2回で描画後まで待つ。
    // 待つ間に閉じられたり別のoverlayが上に乗ることがあるので、最前面のときだけ当てる。
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (topId() === id) focusFirst(id);
    }));
  }

  function close(id) {
    const targetId = id || stack[stack.length - 1];
    if (!targetId) return;
    const i = stack.indexOf(targetId);
    if (i === -1) return;
    stack.splice(i, 1);
    const overlay = el(targetId);
    if (overlay) {
      overlay.classList.remove(def(targetId).openClass);
      overlay.setAttribute('aria-hidden', 'true');
      overlay.inert = false;
      overlay.style.zIndex = '';
    }
    syncInert();
    const back = lastFocus.get(targetId);
    if (back && typeof back.focus === 'function') back.focus();
    lastFocus.delete(targetId);
    const hook = closeHooks.get(targetId);
    if (hook) {
      closeHooks.delete(targetId);
      hook();
    }
    if (!stack.length) scheduleDrain();
  }

  function closeAll() {
    while (stack.length) close();
  }

  function topId() {
    return stack[stack.length - 1] || null;
  }

  /* ===== 順番待ち（whenClear） =====
     「他の画面が開いている間は重ねずに待ち、空いたら出す」画面はここに並べる。
     以前は画面ごとに 0.2〜0.8秒おきに Overlay.topId() を見に行っていた
     （ログインボーナス 500ms×2回・導きのしるべ 800ms・焚き火 200ms）。
     ・空いてから SETTLE_MS 何も開かなかったときだけ出す。
       告→世界樹のように 420ms だけ何も開いていない瞬間があるため（2026-11-02）
     ・同時に待っていたら priority の大きい順（同じなら頼んだ順）に1つずつ
     ・同じ key は1回だけ並ぶ（二重表示を防ぐ）
     ・run() の中で開くかどうかを最終判断してよい（開かなければ次の番へ） */
  const SETTLE_MS = 600;
  const waiting = [];
  let waitSeq = 0;
  let settleTimer = null;

  function scheduleDrain() {
    clearTimeout(settleTimer);
    settleTimer = null;
    if (stack.length || !waiting.length) return;
    settleTimer = setTimeout(drain, SETTLE_MS);
  }

  function drain() {
    settleTimer = null;
    if (stack.length || !waiting.length) return;
    waiting.sort((a, b) => (b.priority - a.priority) || (a.seq - b.seq));
    const next = waiting.shift();
    try { next.run(); }
    catch (e) { console.error('[Overlay.whenClear]', next.key, e); }
    // 開かなかった（もう出す必要が無かった）なら、次に待っている画面へ
    if (!stack.length) scheduleDrain();
  }

  function whenClear(key, run, { priority = 50 } = {}) {
    if (typeof run !== 'function') return;
    if (waiting.some(w => w.key === key)) return;
    waiting.push({ key, run, priority, seq: waitSeq++ });
    scheduleDrain();
  }

  function cancelWhenClear(key) {
    const i = waiting.findIndex(w => w.key === key);
    if (i !== -1) waiting.splice(i, 1);
  }

  function waitingKeys() {
    return waiting.slice()
      .sort((a, b) => (b.priority - a.priority) || (a.seq - b.seq))
      .map(w => w.key);
  }

  OVERLAY_IDS.forEach(id => el(id)?.setAttribute('aria-hidden', 'true'));

  document.addEventListener('keydown', e => {
    const top = topId();
    if (!top) return;
    if (e.key === 'Escape') {
      if (def(top).dismissible) {
        e.preventDefault();
        close(top);
      }
      return;
    }
    if (e.key !== 'Tab') return;
    const overlay = el(top);
    const focusable = overlay ? getFocusable(overlay) : [];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    } else if (!overlay.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  });

  /* スマホの「戻る」ボタン対策:
     ダミー履歴を1つ積んでおき、「戻る」ではページを離れずに
     開いているモーダルを閉じる動作に変換する（ダミーは毎回積み直す） */
  history.pushState({ gq: true }, '');
  window.addEventListener('popstate', () => {
    history.pushState({ gq: true }, '');
    const top = topId();
    if (top && def(top).dismissible) close(top);
  });

  return { open, close, closeAll, topId, whenClear, cancelWhenClear, waitingKeys };
})();

/* ===== Toast: ひとつの表示枠を順番待ちにする交通整理 =====
   #confidence-toast という枠は1つしかないのに、12か所が直接
   innerHTML を書き換えて奪い合っていた。セッションを終えると報酬が
   一斉に発火するため、後から来たものが前を消し、何が起きたのか
   分からないまま流れていく（実機で確認済み）。
   OverlayManager と同じ考え方で、ここに一本化して順番に出す。

   priority: 大きいほど先に出る。
     100 ユーザーの操作に対する即時の返事（押した→出る、を崩さない）
      90 レベルアップ級の祝い事
      80 新機能アンロック・ギルド格上げ
      60 世界樹の実
      50 クエスト/依頼の達成
      40 記録の保存・アイテム
      20 自信ゲージなど、消えても致命的でないもの                     */
const Toast = (() => {
  const GAP       = 260;   // 次を出すまでの間
  const MAX_QUEUE = 5;     // 溜まりすぎたら低優先を捨てる（行列で待たせない）
  let queue     = [];
  let busy      = false;
  let seq       = 0;
  let scheduled = false;

  const el = () => document.getElementById('confidence-toast');

  // セッション完了時のように同じ瞬間に何件も投げ込まれるので、
  // すぐには出さず「そのターンの受付が終わってから」出し始める。
  // （即座に出すと、最初に呼ばれた1件が優先順位を無視して先頭に来る）
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; pump(); }, 0);
  }

  // 焚き火を開いている間は、知らせを画面に出さず受け取り先（焚き火の「今日あったこと」）へ回す。
  // 重ね画面の上にトーストが重なって見出しを隠すのを防ぐ（UX評価 D-2）
  let captureFn = null;
  function capture(fn) {
    captureFn = typeof fn === 'function' ? fn : null;
    if (!captureFn) return;
    const waiting = queue.slice().sort((a, b) => a.seq - b.seq);
    queue = [];
    waiting.forEach(item => { try { captureFn(item.html); } catch (e) {} });
  }
  function release() { captureFn = null; }

  function show(html, opts) {
    opts = opts || {};
    if (captureFn) {
      try { captureFn(String(html)); return; } catch (e) { /* 受け取れなければ普段どおり出す */ }
    }
    queue.push({
      html: String(html),
      kind: opts.kind || 'plain',        // plain | multiline | levelup
      ms:   opts.ms   || 2600,
      pri:  typeof opts.priority === 'number' ? opts.priority : 50,
      seq:  ++seq,
    });
    // 同じ優先度なら来た順。溢れたぶんは優先度の低いものから捨てる
    queue.sort((a, b) => (b.pri - a.pri) || (a.seq - b.seq));
    if (queue.length > MAX_QUEUE) queue = queue.slice(0, MAX_QUEUE);
    schedule();
  }

  function pump() {
    if (busy || !queue.length) return;
    const t = el();
    if (!t) { queue = []; return; }
    const item = queue.shift();
    busy = true;
    clearTimeout(t._timer);
    t.classList.remove('show', 'levelup', 'multiline');
    t.innerHTML = item.html;
    if (item.kind === 'levelup')   t.classList.add('levelup');
    if (item.kind === 'multiline') t.classList.add('multiline');
    void t.offsetWidth;            // アニメを再生させるための reflow
    t.classList.add('show');
    t._timer = setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => {
        t.classList.remove('levelup', 'multiline');
        busy = false;
        pump();
      }, GAP);
    }, item.ms);
  }

  return { show, capture, release };
})();

/* ===== 保存の共通口 =====
   保存(setItem)は例外を投げることがある。
     ・容量上限（約5MB）に達した … QuotaExceededError
     ・保存領域が使えない環境     … SecurityError
       （Safariの file://・プライベートブラウズ・Cookie全ブロック）
   裸で呼ぶと、そこで処理が止まって後続の描画まで巻き込む。
   実際 c5a0b9d では、これが原因でロゴ画面のまま起動しなくなった。
   保存は必ずここを通す（areas.js は同じ思想の lsSet を自前で持っている）。

   ⚠️ 唯一の例外: 復元処理 importAllData（settings-genre.js）は
      「失敗を検知して全件巻き戻す」ために例外が必要なので、
      あそこだけは生の localStorage.setItem を使う。ここを通さないこと。 */
let _saveFailWarned = false;

function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    const name = (e && e.name) || 'Error';
    console.warn('[GQ] 保存できませんでした:', key, name);
    // 黙って記録が消えるのがいちばん怖い。1回だけ、はっきり伝える
    if (!_saveFailWarned) {
      _saveFailWarned = true;
      const full = name === 'QuotaExceededError';
      // 起動中に呼ばれることがあるので、画面が整ってから出す
      setTimeout(() => {
        try {
          Toast.show(
            (full ? '⚠️ 保存容量がいっぱいです' : '⚠️ 記録を保存できませんでした') +
            '<br><span style="opacity:.85;font-weight:400">' +
            (full ? '設定からエクスポートして、バックアップを取ってください。'
                  : 'このブラウザでは記録が残りません。') + '</span>',
            { kind: 'multiline', ms: 6000, priority: 100 });
        } catch (_) { /* トーストすら出せない状況でも黙って続ける */ }
      }, 800);
    }
    return false;
  }
}

/* ===== 画面上部に固定表示するものの置き場所 =====
   ヘッダーの高さは端末幅とボタンの折り返しで変わる（実測で173〜189px）。
   CSSに top:14px のような固定値を書くと、必ずどこかでヘッダーを覆うし、
   ブラウザのURLバーがある端末では通知そのものが見切れる。
   上部に出すものは、出す瞬間にここで測ってから置くこと。
   ※実際 #review-prompt と #badge-toast が同じ穴に落ちた（2026-08-28 実機）。 */
function topBelowHeader(gap) {
  const hdr = document.querySelector('#app > header');
  const g = typeof gap === 'number' ? gap : 8;
  const y = hdr ? Math.round(hdr.getBoundingClientRect().bottom) + g : 14;
  // スクロールでヘッダーが画面外にあると負になるので下限を、
  // 画面の真ん中まで落ちないように上限を設ける
  return Math.min(Math.max(y, 14), 220);
}

/* ===== GQ EventBus: 機能同士を疎結合にする通知係 ===== */
const GQ = (() => {
  const handlers = new Map();

  function on(ev, fn) {
    if (!handlers.has(ev)) handlers.set(ev, new Set());
    handlers.get(ev).add(fn);
    return () => handlers.get(ev)?.delete(fn);
  }

  function emit(ev, payload) {
    (handlers.get(ev) || []).forEach(fn => {
      try { fn(payload); }
      catch (e) { console.error(`[GQ] ${ev} の購読処理でエラー:`, e); }
    });
  }

  return { on, emit };
})();

const MODES = {
  quick:    { focus: 5, break: 0 },
  pomodoro: { focus: 25, break: 5 },
  deep:     { focus: 50, break: 10 },
  flow:     { focus: null, break: 0 },
};

const DEFAULT_DATA = {
  level: 1, xp: 0, totalMinutes: 0,
  sessions: 0, todayMinutes: 0, lastDate: '',
  streak: 0, streakLastDate: '', freezeItems: 1, lastFreezeGrantYM: '',
  streakProtectUsedFor: '',  // 装備 streak_protect の発動済みトリガー日（同一日で二重発動を防ぐ）
  streakWasBroken: false,    // 連続記録が途切れた直後フラグ。次回のセッションで復帰ボーナス発火
  confidence: 0,             // 自信ゲージの値（0..99、100到達でレベルアップ）
  confidenceLevel: 1,        // 自信レベル
  history: {}, historyDetails: {},
  morningSessions: 0, nightSessions: 0, flowSessions: 0, freezeEverUsed: false,
  rescuedDays: {},           // 救済マーク（日付キー → 'phoenix'）。学習記録ではなく「守られた日」の印
};

const DEFAULT_SETTINGS = {
  defaultMode: 'quick',
  kokuStyle: 'fude',
  hideTime: false,
  anim: 'journey',
  sound: true,
  reminderSound: true,
  notif: true,
  focusSupport: false,   // 集中サポート: 集中の開始時に、端末の通知を静かにする手順を見せる
};

function loadData() {
  try {
    const d = { ...DEFAULT_DATA, ...JSON.parse(localStorage.getItem('gq_data') || '{}') };
    if (!d.history) d.history = {};
    if (!d.historyDetails) d.historyDetails = {};
    if (!d.rescuedDays) d.rescuedDays = {};
    return d;
  } catch { return { ...DEFAULT_DATA }; }
}
function saveData(d, reason = 'saveData') {
  safeSetItem('gq_data', JSON.stringify(d));
  GQ.emit('data:changed', { reason });
}

function loadSettings() {
  try {
    const loaded = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('gq_settings') || '{}') };
    if (loaded.anim === 'random' && !loaded.animJourneyMigrated) {
      loaded.anim = 'journey';
      loaded.animJourneyMigrated = true;
      saveSettings(loaded);
    }
    return loaded;
  } catch { return { ...DEFAULT_SETTINGS }; }
}
function saveSettings(s) { safeSetItem('gq_settings', JSON.stringify(s)); }

const DEFAULT_GENRES = [{ id: 'default', name: '学習', emoji: '📖', color: '#06b6d4', xp: 0, minutes: 0 }];
function loadGenres() {
  try {
    const g = JSON.parse(localStorage.getItem('gq_genres') || 'null');
    return g && g.length ? g : [...DEFAULT_GENRES];
  } catch { return [...DEFAULT_GENRES]; }
}
function saveGenres() { safeSetItem('gq_genres', JSON.stringify(genres)); }

// 選んでいるジャンルは保存する。保存しないと、リロード（下スワイプ更新・PWAの
// 再起動・端末のメモリ解放）のたびに先頭ジャンル＝「学習」へ戻ってしまい、
// 25分の集中が丸ごと別ジャンルに記録される事故になる。
const CURRENT_GENRE_KEY = 'gq_current_genre';
function loadCurrentGenreId() {
  let saved = null;
  try { saved = localStorage.getItem(CURRENT_GENRE_KEY); } catch { saved = null; }
  if (saved && genres.some(g => g.id === saved)) return saved;   // 消されたジャンルは復元しない
  return genres[0]?.id || 'default';
}
function setCurrentGenre(id) {
  currentGenreId = id;
  safeSetItem(CURRENT_GENRE_KEY, id);
}

_gqObservedDay = null;

function todayKey() {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  if (_gqObservedDay === null) {
    _gqObservedDay = today;
  } else if (_gqObservedDay !== today) {
    _gqObservedDay = today;
    GQ.emit('day:changed', { today });
  }
  return today;
}

/**
 * 指定日が属する週（月〜日）の日付配列を返す。
 * @param {Date} date
 * @returns {string[]} ["YYYY-MM-DD", ...] 月曜〜日曜の7日分
 */
function getShieldWeekDates(date = new Date()) {
  const day = date.getDay(); // 0=日, 1=月, ...
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((day === 0 ? 7 : day) - 1));
  monday.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  });
}

function getCompletedStudyDates() {
  return Object.keys(data.history || {}).filter(date => (data.history[date] || 0) > 0);
}

/**
 * 指定した週の日付リストのうち、学習セッションがなかった日を返す。
 * @param {string[]} weekDates - ["YYYY-MM-DD", ...]
 * @returns {string[]} 未達成日のリスト
 */
function getMissedDaysInWeek(weekDates) {
  const completedDates = getCompletedStudyDates();
  const today = todayKey();
  return weekDates.filter(date => date <= today && !completedDates.includes(date));
}

// 昨日からさかのぼって「学習記録の無い日」が何日つづいているかを返す。
// 学習した日に当たった時点で打ち切る＝連続を切った“空白のかたまり”だけを拾う。
// 今日は含めない（これから学習できる日を、休んだ日として塗ってしまわないため）。
function getRecentBlankDays(maxDays = 7) {
  const out = [];
  const base = new Date(); base.setHours(0, 0, 0, 0);
  for (let i = 1; i <= maxDays; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    if ((data.history[k] || 0) > 0) break;
    out.push(k);
  }
  return out;
}

data = loadData();
settings = loadSettings();
genres = loadGenres();
currentGenreId = loadCurrentGenreId();
editingGenreId = null;

// ═══════════════════════════════════════════════════════
//  SUGOROKU SYSTEM — DATA
// ═══════════════════════════════════════════════════════

const SG_TICKET_MAX = 10;
// 上限のいくつ手前から知らせるか。満杯になってから伝えるのでは遅い
//（気づいた時にはもう振る余地が無い）。2枚手前＝8枚から色を変える。
const SG_TICKET_WARN = SG_TICKET_MAX - 2;

// Cell types: [0]='start', [1-100]=type
const BOARD_CELL_TYPES = (() => {
  const t = {};
  t[100] = 'goal';
  [10,20,30,40,50,60,70,80,90].forEach(i => t[i] = 'checkpoint');
  [15,28,44,68,88].forEach(i => t[i] = 'rare');
  [7,17,23,34,41,52,59,63,75,81,85,92,95,97,99].forEach(i => t[i] = 'event');
  [3,5,8,11,16,18,22,25,29,32,36,38,45,47,51,53,56,61,64,69,71,73,76,79,83,86,89,91,93,98].forEach(i => t[i] = 'item');
  const result = ['start'];
  for (let i = 1; i <= 100; i++) result.push(t[i] || 'normal');
  return result;
})();

const SUGOROKU_ITEMS = [
  { id:'focus_gem',   name:'集中の珠',    emoji:'💎', xp:15 },
  { id:'sage_staff',  name:'賢者の杖',    emoji:'🪄', xp:10 },
  { id:'study_book',  name:'学びの本',    emoji:'📕', xp:12 },
  { id:'lucky_coin',  name:'幸運のコイン', emoji:'🪙', xp:20 },
  { id:'compass',     name:'羅針盤',      emoji:'🧭', xp:10 },
  { id:'torch',       name:'探求の炬火',  emoji:'🔦', xp:10 },
  { id:'crown',       name:'挑戦者の冠',  emoji:'👑', xp:25 },
  { id:'hourglass',   name:'砂時計',      emoji:'⏳', xp:10 },
  { id:'shield',      name:'守りの盾',    emoji:'🛡', xp:12 },
  { id:'lantern',     name:'学びの灯籠',  emoji:'🏮', xp:15 },
  // 目覚めアイテム獲得枠（type='wake' を doSugorokuRoll が検知してオトモン用の目覚めアイテムを付与）
  { id:'wake_gift', name:'目覚めのおくりもの', emoji:'🔆', xp:30, type:'wake' },
  { id:'legend_gem',  name:'伝説の珠',    emoji:'🌟', xp:50, rare:true },
  { id:'dragon_scroll',name:'龍の巻物',   emoji:'📜', xp:40, rare:true },
  { id:'phoenix',     name:'鳳凰の羽',    emoji:'🪶', xp:45, rare:true },
  { id:'cosmic_orb',  name:'宇宙の珠',    emoji:'🔮', xp:55, rare:true },
  { id:'golden_key',  name:'黄金の鍵',    emoji:'🗝', xp:35, rare:true },
];

function loadSugorokuData() {
  const fallback = { pos:0, stage:1, items:[], initialized:false, tickets:[] };
  try {
    const saved = JSON.parse(localStorage.getItem('gq_sugoroku') || 'null');
    if (!saved) return fallback;
    if (!Array.isArray(saved.tickets)) saved.tickets = [];
    return saved;
  } catch { return fallback; }
}
function saveSugorokuData() { safeSetItem('gq_sugoroku', JSON.stringify(sugorokuData)); }

// ── アイテム効果（バフ）の保管庫 ────────────────────────────
// アイテムを「使う」と、ここに一時的な効果（バフ）が積まれる。
// 効果が発動するタイミング（サイコロを振る・セッション完了 など）で
// 読み取って消費する仕組み。localStorage に保存して再読み込みでも残る。
//   diceBonus     … 次のサイコロの出目に足す数（1回使うと0に戻る）
//   advantage     … true なら次のサイコロを2回振って良い方を採用（1回で消費）
//   nextSessionXP … 次にセッションを完了したとき足すボーナスXP（1回で消費）
function loadItemBuffs() {
  const def = { diceBonus:0, advantage:false, nextSessionXP:0, fixedDice:0, bestOf3:false, sweep:false };
  try { return Object.assign({}, def, JSON.parse(localStorage.getItem('gq_item_buffs') || 'null') || {}); }
  catch { return def; }
}
function saveItemBuffs() { safeSetItem('gq_item_buffs', JSON.stringify(itemBuffs)); }
itemBuffs = loadItemBuffs();

// ── 時限バフ（24時間など、時間で切れる効果）の保管庫 ──────────
// 📜龍の覚醒(全XP2倍) や 👑覇者の宣言(クエストXP2倍) が使う。
// activeBuffs[キー] = { mul: 倍率, expiresAt: 失効する時刻(ミリ秒) }
// 期限が切れていたら自動で無効（1倍）扱いになり、掃除される。
function loadActiveBuffs() {
  try { return JSON.parse(localStorage.getItem('gq_active_buffs') || 'null') || {}; }
  catch { return {}; }
}
function saveActiveBuffs() { safeSetItem('gq_active_buffs', JSON.stringify(activeBuffs)); }
activeBuffs = loadActiveBuffs();

function getBuffMul(key) {
  const b = activeBuffs[key];
  if (!b) return 1;
  if (Date.now() > b.expiresAt) { delete activeBuffs[key]; saveActiveBuffs(); return 1; }
  return b.mul || 1;
}
function getActiveXpMultiplier()   { return getBuffMul('xpMul'); }     // 全XP倍率（龍の覚醒）
function getQuestXpMultiplier()    { return getBuffMul('questXpMul'); } // クエストXP倍率（覇者の宣言）
function grantTimedBuff(key, mul, hours) {
  activeBuffs[key] = { mul, expiresAt: Date.now() + hours * 3600000 };
  saveActiveBuffs();
  if (typeof renderActiveBuffs === 'function') renderActiveBuffs();
}

// ── 📖 アイテム図鑑：使ったアイテムの記録 ───────────────────
// itemDex[アイテムID] = { count: 使った回数, last: 最後に使った時刻 }
function loadItemDex() {
  try { return JSON.parse(localStorage.getItem('gq_item_dex') || 'null') || {}; }
  catch { return {}; }
}
function saveItemDex() { safeSetItem('gq_item_dex', JSON.stringify(itemDex)); }
itemDex = loadItemDex();
function recordItemUse(id) {
  if (!id) return;
  const e = itemDex[id] || { count: 0, last: 0 };
  e.count += 1;
  e.last = Date.now();
  itemDex[id] = e;
  saveItemDex();
}

sugorokuData = loadSugorokuData();
pendingSugorokuRoll = null;
_sgSpinInt = null;
_sgSpinT1 = null;
_sgSpinT2 = null;
_sgAutoClose = null;
_sgWalkTimers = [];   // 告の中の冒険レーン（コマ歩行）用タイマー
sgAnimating   = false;         // 歩行アニメ実行中フラグ
sgAnimCell    = null;          // 歩行アニメ中に見せるマス番号（エリアビュー用）
sgPendingWalk = null;          // { fromPos, rollTime } ─ 次の開放時にアニメ再生
_sgPendingReward = null;       // 到着マスで出すGET演出（装備/アイテム）
_sgJustRolled    = false;      // 今セッションでサイコロを振った→双六へ誘導
renderSugorokuTicketBadge();

// ═══════════════════════════════════════════════════════
//  EQUIPMENT SYSTEM — DATA
//  ・ITEM_MASTER:   コード内定数（アイテム定義の一覧）
//  ・inventory:     localStorage（gq_inventory）所持アイテムid配列
//  ・equippedItems: localStorage（gq_equipped）カテゴリ→id（or null）
// ═══════════════════════════════════════════════════════
const EQUIPMENT_CATEGORIES = ['head', 'body', 'hand', 'back', 'pet'];
// 装備UIに出すカテゴリ（B-1：ペットはオトモン図鑑へ統合したので装備欄からは除外）
const EQUIPPABLE_CATEGORIES = ['head', 'body', 'hand', 'back'];

const CATEGORY_LABEL = {
  head: '頭',
  body: '体',
  hand: '手',
  back: '背中',
  pet:  'ペット',
};

// レアリティ別の抽選 weight（合計100 の感覚で書ける）
const EQUIPMENT_RARITY_WEIGHTS = {
  common:    60,
  rare:      25,
  epic:      10,
  legendary:  5,
};

// 目覚めアイテム枠(wake_gift)などで代替が必要なとき用のボーナスXP
const EQUIPMENT_DUPLICATE_COMPENSATION_XP = 50;

// effect は { type, value, desc } 形。効果は数値バフではなく「体験の変化」：
//   mood / quote_bias / motiv_style / dice_bonus / streak_protect / comment
// imagePath は PNG 用意後に差し替える。null のうちは emoji が表示される。
const ITEM_MASTER = [
  // ── head（頭装備）─────────────────────────────
  { id:'cap_focus',     name:'集中のキャップ',  category:'head', rarity:'common',
    emoji:'🧢', imagePath:'assets/equipment/head/cap_focus.webp',
    effect:{ type:'mood', value:'ember', desc:'タイマーが焚き火の灯に包まれる' },
    flavorText:'被ると、ふと深呼吸したくなる。' },
  { id:'crown_scholar', name:'学者の冠',        category:'head', rarity:'legendary',
    emoji:'👑', imagePath:'assets/equipment/head/crown_scholar.webp',
    effect:{ type:'motiv_style', value:'sage', desc:'ヘッダーの言葉が「賢者の格言」になる' },
    flavorText:'知の頂きに立つ者だけに許された輝き。' },

  // ── body（胴装備）─────────────────────────────
  { id:'vest_adventurer', name:'冒険者のベスト', category:'body', rarity:'common',
    emoji:'🦺', imagePath:'assets/equipment/body/vest_adventurer.webp',
    effect:{ type:'quote_bias', value:'tale', desc:'「物語と英雄」の言葉に出会いやすくなる' },
    flavorText:'走り出す背中を、いつもそっと支える。' },
  { id:'robe_sage',       name:'賢者のローブ',   category:'body', rarity:'rare',
    emoji:'🥋', imagePath:'assets/equipment/body/robe_sage.webp',
    effect:{ type:'streak_protect', value:1, desc:'連続日数1回保護' },
    flavorText:'一度結べば、雨の日も心が乾く。' },

  // ── hand（手装備）─────────────────────────────
  { id:'sword_brave',  name:'勇者の剣',         category:'hand', rarity:'rare',
    emoji:'⚔', imagePath:'assets/equipment/hand/sword_brave.webp',
    effect:{ type:'dice_bonus', value:1, desc:'すごろく出目+1' },
    flavorText:'切るのは敵じゃない、迷いだけ。' },
  { id:'staff_wisdom', name:'知恵の杖',         category:'hand', rarity:'epic',
    emoji:'🪄', imagePath:'assets/equipment/hand/staff_wisdom.webp',
    effect:{ type:'dice_bonus', value:2, desc:'すごろく出目+2' },
    flavorText:'振るたびに、頭の中の霧が晴れていく。' },

  // ── back（背中装備）───────────────────────────
  { id:'bag_explorer', name:'探検家のリュック',  category:'back', rarity:'common',
    emoji:'🎒', imagePath:'assets/equipment/back/bag_explorer.webp',
    effect:{ type:'quote_bias', value:'fable', desc:'「空想の住人」の言葉に出会いやすくなる' },
    flavorText:'今日もどこかへ、何かを掴みに。' },
  { id:'cape_phoenix', name:'不死鳥のマント',    category:'back', rarity:'legendary',
    emoji:'🧥', imagePath:'assets/equipment/back/cape_phoenix.webp',
    effect:{ type:'motiv_style', value:'hero', desc:'ヘッダーの言葉が「英雄の言葉」になる' },
    flavorText:'何度倒れても、また燃え上がる羽。' },

  // ── pet（ペット）──────────────────────────────
  { id:'pet_cat', name:'勉強猫',   category:'pet', rarity:'common',
    emoji:'🐈', imagePath:'assets/equipment/pet/pet_cat.svg',
    effect:{ type:'comment', value:'にゃ〜', desc:'たまに励ましてくれる' },
    flavorText:'いつの間にか、隣でひとやすみ。' },
  { id:'pet_owl', name:'物知り梟', category:'pet', rarity:'rare',
    emoji:'🦉', imagePath:'assets/equipment/pet/pet_owl.svg',
    effect:{ type:'comment', value:'…フム。今日の学びも、悪くなかったぞ。', desc:'博識な一言で締めてくれる' },
    flavorText:'静かな夜、君の問いに首をかしげる。' },

  // ═══════════ 追加アイテム（各カテゴリ +4個）═══════════
  // ── head（追加）─────────────────────────────
  { id:'hood_moonlight',  name:'月明かりのフード',  category:'head', rarity:'common',
    emoji:'🌙', imagePath:'assets/equipment/head/hood_moonlight.webp',
    effect:{ type:'mood', value:'moonlight', desc:'タイマーが月夜の静けさに包まれる' },
    flavorText:'静かな夜でも、心の灯りは消えない。' },
  { id:'goggles_focus',   name:'集中ゴーグル',      category:'head', rarity:'rare',
    emoji:'🥽', imagePath:'assets/equipment/head/goggles_focus.webp',
    effect:{ type:'mood', value:'deepsea', desc:'タイマーが深海の青に包まれる' },
    flavorText:'余計な景色を閉じて、大事なものだけを見る。' },
  { id:'tiara_starlight', name:'星読みのティアラ',  category:'head', rarity:'epic',
    emoji:'💫', imagePath:'assets/equipment/head/tiara_starlight.webp',
    effect:{ type:'mood', value:'starlight', desc:'タイマーに星々の瞬きが宿る' },
    flavorText:'小さな努力の星座を、未来へつなげる。' },
  { id:'halo_dawn',       name:'夜明けの光輪',      category:'head', rarity:'legendary',
    emoji:'🌅', imagePath:'assets/equipment/head/halo_dawn.webp',
    effect:{ type:'mood', value:'dawn', desc:'タイマーが夜明けの光に包まれる' },
    flavorText:'今日という冒険を、まぶしく始める者の証。' },

  // ── body(追加)─────────────────────────────
  { id:'jacket_morning',      name:'朝活ジャケット',  category:'body', rarity:'common',
    emoji:'🧥', imagePath:'assets/equipment/body/jacket_morning.webp',
    effect:{ type:'motiv_style', value:'morning', desc:'ヘッダーの言葉が「朝の応援」になる' },
    flavorText:'袖を通すだけで、少しだけ早く動き出せる。' },
  { id:'apron_creator',       name:'創作のエプロン',  category:'body', rarity:'rare',
    emoji:'👕', imagePath:'assets/equipment/body/apron_creator.webp',
    effect:{ type:'quote_bias', value:'artist', desc:'「表現者」の言葉に出会いやすくなる' },
    flavorText:'手を動かす人に、ひらめきは降りてくる。' },
  { id:'coat_guardian',       name:'守り人のコート',  category:'body', rarity:'epic',
    emoji:'🛡️', imagePath:'assets/equipment/body/coat_guardian.webp',
    effect:{ type:'streak_protect', value:1, desc:'連続日数1回保護' },
    flavorText:'続けてきた日々を、静かに守る頼もしい一着。' },
  { id:'armor_constellation', name:'星座の軽鎧',      category:'body', rarity:'legendary',
    emoji:'🌌', imagePath:'assets/equipment/body/armor_constellation.webp',
    effect:{ type:'mood', value:'galaxy', desc:'タイマーが銀河の輝きに包まれる' },
    flavorText:'積み重ねた時間が、胸元で星のように輝く。' },

  // ── hand（追加）─────────────────────────────
  { id:'mug_calm',         name:'ひと息のマグ',   category:'hand', rarity:'common',
    emoji:'☕', imagePath:'assets/equipment/hand/mug_calm.webp',
    effect:{ type:'comment', value:'ひと息ついたら、また進もう。', desc:'たまに励ましてくれる' },
    flavorText:'休むことも、前に進むための準備。' },
  { id:'notebook_quest',   name:'冒険者のノート', category:'hand', rarity:'rare',
    emoji:'📓', imagePath:'assets/equipment/hand/notebook_quest.webp',
    effect:{ type:'quote_bias', value:'classic', desc:'「古典・偉人」の言葉に出会いやすくなる' },
    flavorText:'書き残した一行が、明日の道しるべになる。' },
  { id:'compass_momentum', name:'前進のコンパス', category:'hand', rarity:'epic',
    emoji:'🧭', imagePath:'assets/equipment/hand/compass_momentum.webp',
    effect:{ type:'dice_bonus', value:2, desc:'すごろく出目+2' },
    flavorText:'迷っても大丈夫。進む方角は、もう決まっている。' },
  { id:'lantern_truth',    name:'真理のランタン', category:'hand', rarity:'legendary',
    emoji:'🏮', imagePath:'assets/equipment/hand/lantern_truth.webp',
    effect:{ type:'dice_bonus', value:2, desc:'すごろく出目+2' },
    flavorText:'暗い道でも、学ぶ者の足元だけは照らされる。' },

  // ── back（追加）─────────────────────────────
  { id:'scarf_breeze',       name:'追い風のスカーフ', category:'back', rarity:'common',
    emoji:'🧣', imagePath:'assets/equipment/back/scarf_breeze.webp',
    effect:{ type:'motiv_style', value:'breeze', desc:'ヘッダーの言葉が「そよ風の応援」になる' },
    flavorText:'ほんの少しの追い風が、今日の一歩を軽くする。' },
  { id:'wings_small',        name:'小さな羽',         category:'back', rarity:'rare',
    emoji:'🪽', imagePath:'assets/equipment/back/wings_small.webp',
    effect:{ type:'dice_bonus', value:1, desc:'すごろく出目+1' },
    flavorText:'飛べなくてもいい。昨日より少し浮けばいい。' },
  { id:'cloak_silence',      name:'静寂のクローク',   category:'back', rarity:'epic',
    emoji:'🌫️', imagePath:'assets/equipment/back/cloak_silence.webp',
    effect:{ type:'mood', value:'silence', desc:'タイマーが澄んだ静寂に包まれる' },
    flavorText:'雑音を遠ざけ、集中だけをそっと包み込む。' },
  { id:'wings_phoenix_gold', name:'黄金不死鳥の翼',   category:'back', rarity:'legendary',
    emoji:'🔥', imagePath:'assets/equipment/back/wings_phoenix_gold.webp',
    effect:{ type:'streak_protect', value:1, desc:'連続日数1回保護' },
    flavorText:'途切れそうな炎を、もう一度空へ舞い上げる。' },

  // ── pet（追加）──────────────────────────────
  { id:'pet_slime',  name:'ぷるぷるスライム', category:'pet', rarity:'common',
    emoji:'🫧', imagePath:'assets/equipment/pet/pet_slime.svg',
    effect:{ type:'comment', value:'ぷるん。今日もえらい！', desc:'たまに励ましてくれる' },
    flavorText:'何も言わずに、ぷるぷる応援してくれる。' },
  { id:'pet_rabbit', name:'朝駆けうさぎ',     category:'pet', rarity:'rare',
    emoji:'🐇', imagePath:'assets/equipment/pet/pet_rabbit.svg',
    effect:{ type:'comment', value:'ぴょんっと一歩、進めたね。', desc:'たまに励ましてくれる' },
    flavorText:'小さな足音で、やる気を連れてくる。' },
  { id:'pet_fox',    name:'知恵ぎつね',       category:'pet', rarity:'epic',
    emoji:'🦊', imagePath:'assets/equipment/pet/pet_fox.svg',
    effect:{ type:'comment', value:'いい道の選び方だったね。', desc:'賢いひとことをくれる' },
    flavorText:'近道ではなく、賢い道をそっと教えてくれる。' },
  { id:'pet_dragon', name:'ちびドラゴン',     category:'pet', rarity:'legendary',
    emoji:'🐉', imagePath:'assets/equipment/pet/pet_dragon.svg',
    effect:{ type:'comment', value:'今日の炎、なかなか良かったぞ。', desc:'特別な一言で励ましてくれる' },
    flavorText:'小さいけれど、胸の奥に大きな炎を宿している。' },
];

// id からマスター定義を引くヘルパ
function getItemById(id) {
  return ITEM_MASTER.find(m => m.id === id) || null;
}

// アイコン描画ヘルパ：imagePath があれば <img>、無ければ emoji にフォールバック
function renderItemIcon(item, size = 32) {
  if (!item) return '';
  const emoji = item.emoji || '';
  // emoji フォールバック HTML（共通生成）
  const fallbackHTML = `<span style="font-size:${size}px;line-height:1;display:inline-block;vertical-align:middle">${emoji}</span>`;
  if (item.imagePath) {
    // 画像読み込み失敗時は emoji 表示に置換（PNG未配置でも壊れた画像が出ない）
    const fallbackEscaped = fallbackHTML.replace(/"/g, '&quot;');
    return `<img src="${item.imagePath}" alt="${item.name || ''}" `
         + `onerror="this.outerHTML='${fallbackEscaped}'" `
         + `style="width:${size}px;height:${size}px;object-fit:contain;display:inline-block;vertical-align:middle">`;
  }
  return fallbackHTML;
}

// ── inventory（所持アイテム）── localStorage: gq_inventory
function loadInventory() {
  try { return JSON.parse(localStorage.getItem('gq_inventory') || 'null') || []; }
  catch { return []; }
}
function saveInventory() {
  safeSetItem('gq_inventory', JSON.stringify(inventory));
}

// ── equippedItems（装備中）── localStorage: gq_equipped
function loadEquipped() {
  const empty = { head:null, body:null, hand:null, back:null, pet:null };
  try { return Object.assign({}, empty, JSON.parse(localStorage.getItem('gq_equipped') || 'null') || {}); }
  catch { return empty; }
}
function saveEquipped() {
  safeSetItem('gq_equipped', JSON.stringify(equippedItems));
}

inventory     = loadInventory();
equippedItems = loadEquipped();

// 整合性チェック：装備中の id が inventory に無い／マスターに無い場合は外す
EQUIPMENT_CATEGORIES.forEach(cat => {
  const id = equippedItems[cat];
  if (id && (!inventory.includes(id) || !getItemById(id))) {
    equippedItems[cat] = null;
  }
});

// ── 所持品の操作ヘルパ ─────────────────────────────────
// inventory に追加。マスターに存在しない／既に所持なら false
function addItemToInventory(itemId) {
  if (!getItemById(itemId)) return false;
  if (inventory.includes(itemId)) return false;
  inventory.push(itemId);
  saveInventory();
  recordItemMemory(itemId);   // 出会った瞬間を思い出として刻む
  return true;
}

// inventory から削除。装備中なら該当スロットを null に戻す
function removeItemFromInventory(itemId) {
  const idx = inventory.indexOf(itemId);
  if (idx === -1) return false;
  inventory.splice(idx, 1);
  EQUIPMENT_CATEGORIES.forEach(cat => {
    if (equippedItems[cat] === itemId) equippedItems[cat] = null;
  });
  saveInventory();
  saveEquipped();
  return true;
}

// inventory の id 配列 → マスター定義オブジェクト配列（古いidは除外）
function getOwnedItems() {
  return inventory.map(id => getItemById(id)).filter(item => item !== null);
}

// 所持判定
function hasItem(itemId) {
  return inventory.includes(itemId);
}

// ── アイテムの思い出（gq_item_memories）────────────────
// 入手した瞬間（日付・時間帯・何セッション目か）と、
// 装備して一緒に学んだ時間（分）をアイテムごとに記録する
function loadItemMemories() {
  try { return JSON.parse(localStorage.getItem('gq_item_memories') || '{}'); }
  catch { return {}; }
}
itemMemories = loadItemMemories();
function saveItemMemories() {
  safeSetItem('gq_item_memories', JSON.stringify(itemMemories));
}

function dayPartLabel() {
  const h = new Date().getHours();
  if (h < 5)  return '真夜中';
  if (h < 11) return '朝';
  if (h < 17) return '昼下がり';
  if (h < 22) return '夕暮れ';
  return '夜';
}

function recordItemMemory(itemId) {
  if (itemMemories[itemId]) return;
  itemMemories[itemId] = {
    date: todayKey(),
    part: dayPartLabel(),
    sessions: (typeof data !== 'undefined' && data.sessions) || 0,
    mins: 0,
  };
  saveItemMemories();
}

// 装備中の全アイテムに「ともに歩んだ時間」を加算（セッション完了時に呼ぶ）
function addCompanionMinutes(mins) {
  if (!mins || mins <= 0) return;
  let changed = false;
  EQUIPMENT_CATEGORIES.forEach(cat => {
    const id = equippedItems[cat];
    if (!id) return;
    if (!itemMemories[id]) recordItemMemory(id);
    itemMemories[id].mins = (itemMemories[id].mins || 0) + mins;
    changed = true;
  });
  if (changed) saveItemMemories();
}

GQ.on('session:complete', ({ mins }) => addCompanionMinutes(mins));

// 「2026年6月11日の夜、12回目の冒険のあとに現れた。」のような一文を作る
function itemMemoryText(itemId) {
  const m = itemMemories[itemId];
  if (!m) return '';
  const d = new Date(m.date + 'T00:00:00');
  const dateStr = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const sess = m.sessions > 0
    ? `${m.sessions}回目の冒険のあとに`
    : '冒険を始めたばかりの君のもとに';
  return `${dateStr}の${m.part}、${sess}現れた。`;
}

function companionTimeText(itemId) {
  const mins = (itemMemories[itemId] && itemMemories[itemId].mins) || 0;
  if (mins <= 0) return '';
  const h = Math.floor(mins / 60), mm = mins % 60;
  return `ともに歩んだ時間 ${h > 0 ? h + '時間' : ''}${(mm > 0 || h === 0) ? mm + '分' : ''}`;
}

// 5時間（300分）以上ともに歩んだ装備には「絆」の輝き✨が宿る
const BOND_MINS = 300;
function isBondedItem(itemId) {
  return ((itemMemories[itemId] && itemMemories[itemId].mins) || 0) >= BOND_MINS;
}

// ── 装備の操作ヘルパ ─────────────────────────────────
// 装備する。マスターに無い／未所持なら false
function equipItem(itemId) {
  const item = getItemById(itemId);
  if (!item) return false;
  if (!hasItem(itemId)) return false;
  equippedItems[item.category] = itemId;
  saveEquipped();
  refreshEquipExperience();
  return true;
}

// カテゴリの装備を外す。無効カテゴリなら false
function unequipItem(category) {
  if (!EQUIPMENT_CATEGORIES.includes(category)) return false;
  equippedItems[category] = null;
  saveEquipped();
  refreshEquipExperience();
  return true;
}

// 装備変更を「体験」へ即反映（mood の光・ヘッダーの口調）
function refreshEquipExperience() {
  if (typeof applyEquipMood === 'function') applyEquipMood();
  if (typeof setHeaderMotivation === 'function') setHeaderMotivation();
}

// 装備中の id を ITEM_MASTER のオブジェクトに変換して返す
// 形式: { head: itemObj|null, body: ..., hand: ..., back: ..., pet: ... }
function getEquippedItems() {
  const result = {};
  EQUIPMENT_CATEGORIES.forEach(cat => {
    const id = equippedItems[cat];
    result[cat] = id ? (getItemById(id) || null) : null;
  });
  return result;
}

// このアイテムidが現在どこかに装備されているか
function isEquipped(itemId) {
  return EQUIPMENT_CATEGORIES.some(cat => equippedItems[cat] === itemId);
}

// ── 双六報酬: 装備アイテム配布 ─────────────────────────
// ITEM_MASTER から未所持のものだけ返す
function getUnownedItems() {
  // B-1：ペットは装備ドロップではなく「卵から孵化」で入手するため抽選プールから除外
  return ITEM_MASTER.filter(m => m.category !== 'pet' && !inventory.includes(m.id));
}

// 利用可能アイテムに「実在するレアリティだけ」を対象に weight 抽選
// 例: legendary が全て所持済みなら legendary は対象外
function pickWeightedRarity(availableItems) {
  const presentRarities = new Set(availableItems.map(it => it.rarity));
  const entries = Object.entries(EQUIPMENT_RARITY_WEIGHTS)
    .filter(([rar]) => presentRarities.has(rar));
  if (entries.length === 0) return null;
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [rar, w] of entries) {
    r -= w;
    if (r < 0) return rar;
  }
  return entries[entries.length - 1][0];   // 浮動小数誤差の保険
}

// 未所持からランダムに1個。レアリティ別 weight で2段階抽選：
//   1) 残っているレアリティから weight に基づき抽選
//   2) そのレアリティの未所持アイテムから等確率で1つ選ぶ
function getRandomUnownedItem() {
  const pool = getUnownedItems();
  if (pool.length === 0) return null;
  const rarity = pickWeightedRarity(pool);
  if (!rarity) return null;
  const filtered = pool.filter(it => it.rarity === rarity);
  return filtered[Math.floor(Math.random() * filtered.length)];
}

// デバッグ用：実際の所持には触れず、現在の未所持プールで抽選結果だけを集計
// 例) testEquipmentRarityRolls(1000) → console.table で確認
function testEquipmentRarityRolls(count) {
  count = count || 1000;
  const pool = getUnownedItems();
  if (pool.length === 0) {
    console.warn('未所持アイテムがありません。inventory を空にしてから試してください。');
    return;
  }
  const tally = { common:0, rare:0, epic:0, legendary:0 };
  for (let i = 0; i < count; i++) {
    const rar = pickWeightedRarity(pool);
    if (rar) tally[rar]++;
  }
  const rows = Object.entries(tally).map(([rar, n]) => ({
    rarity:  rar,
    count:   n,
    percent: ((n / count) * 100).toFixed(1) + '%',
  }));
  console.table(rows);
  return tally;
}
// 未所持アイテムを1個 inventory に追加して返す。配布できなければ null
function grantRandomEquipmentItem() {
  const item = getRandomUnownedItem();
  if (!item) return null;
  if (addItemToInventory(item.id)) {
    // ※ペットは getUnownedItems で除外済み（卵から孵化で入手）。装備ドロップでは出ない。
    if (typeof evaluateUnlocks === 'function') evaluateUnlocks();
    return item;
  }
  return null;
}

// ── 装備効果: 体験エフェクト ─────────────────────────────
// XP倍率は廃止。「装備すると世界が少し変わる」体験効果に全振り。
// type 一覧：
//   mood        … タイマーまわりの雰囲気（光・色）が変わる
//   quote_bias  … そのカテゴリの言葉に出会いやすくなる
//   motiv_style … ヘッダーの応援メッセージの口調が変わる
//   dice_bonus / streak_protect / comment … 従来どおり
function getEquippedEffectItem(type) {
  const equipped = getEquippedItems();
  for (const cat of EQUIPMENT_CATEGORIES) {
    const item = equipped[cat];
    if (item && item.effect && item.effect.type === type) return item;
  }
  return null;
}

// 装備効果 mood：タイマーまわりの雰囲気を変える（bodyにクラス付与）
const EQUIP_MOODS = ['ember','moonlight','deepsea','starlight','dawn','galaxy','silence'];
function applyEquipMood() {
  const b = document.body;
  if (!b) return;
  EQUIP_MOODS.forEach(m => b.classList.remove('eq-mood-' + m));
  const item = getEquippedEffectItem('mood');
  if (item && EQUIP_MOODS.includes(item.effect.value)) {
    b.classList.add('eq-mood-' + item.effect.value);
  }
}

// ── 装備効果: すごろく出目ボーナス（dice_bonus）─────────────
// 装備中の dice_bonus を全て合算。装備なしなら 0
// （同じ hand カテゴリのため通常は1つだが、将来の複数装備にも備えて合計方式）
function getEquipmentDiceBonus() {
  const equipped = getEquippedItems();
  let bonus = 0;
  EQUIPMENT_CATEGORIES.forEach(cat => {
    const item = equipped[cat];
    if (item && item.effect && item.effect.type === 'dice_bonus') {
      bonus += item.effect.value;
    }
  });
  return bonus;
}

// ── 装備効果: ペットの一言（comment）─────────────────────
// 装備中で effect.type === 'comment' のアイテムを探し { item, text } を返す
// 見つからなければ null（将来複数 comment でもまず最初の1つを返す方針）
function getEquipmentComment() {
  const equipped = getEquippedItems();
  for (const cat of EQUIPMENT_CATEGORIES) {
    const item = equipped[cat];
    if (item && item.effect && item.effect.type === 'comment') {
      return { item, text: item.effect.value };
    }
  }
  return null;
}

// ── 装備効果: 連続記録の保護（streak_protect）─────────────
// 装備中で effect.type === 'streak_protect' のアイテムを探し { item, value } を返す
// 見つからなければ null（将来複数 streak_protect でもまず最初の1つ）
function getEquipmentStreakProtect() {
  const equipped = getEquippedItems();
  for (const cat of EQUIPMENT_CATEGORIES) {
    const item = equipped[cat];
    if (item && item.effect && item.effect.type === 'streak_protect') {
      return { item, value: item.effect.value };
    }
  }
  return null;
}

function sgGetCellNum(pos) {
  if (pos <= 0) return 0;
  const r = pos % 100;
  return r === 0 ? 100 : r;
}
function sgGetStage(pos) {
  if (pos <= 0) return 1;
  return Math.ceil(pos / 100);
}

// 🏮導きの灯が照らせる距離。盤面のアイテムマスは最大でも6マス間隔なので、
// 6にすると「どこにいても必ず1つは見つかる」。狭めると弱く、広げると強くなる。
const LANTERN_RANGE = 6;

// 前方を照らして、一番近いアイテムマス（🎁item / ⭐rare）を探す。
// ★出目には装備や🪙のボーナスが乗る。それを差し引いた歩数を返さないと
//   「アイテムマスまで進む」と言いながら通り過ぎてしまう。
// ★ステージの境（ゴール）を越える先は見ない。越えると到着マスの種類が
//   'goal' に上書きされ、約束したアイテムがもらえないため。
function findGuideTarget(range) {
  const bonus = getEquipmentDiceBonus() + (itemBuffs.diceBonus || 0);
  const from = sugorokuData.pos;
  const fromStage = sgGetStage(from);
  for (let d = bonus + 1; d <= range + bonus; d++) {
    const p = from + d;
    if (sgGetStage(p) > fromStage) break;          // ゴールを越える先は対象外
    const t = BOARD_CELL_TYPES[sgGetCellNum(p)] || 'normal';
    if (t === 'item' || t === 'rare') {
      return { steps: d - bonus, dist: d, type: t, cellNum: sgGetCellNum(p) };
    }
  }
  return null;
}

function rollDice(modeKey, mins, partial) {
  if (partial) {
    // 途中停止: 学習分数に応じて控えめに前進（完走時の最大出目より必ず1少なく）
    const fullMax = modeKey === 'deep' ? 5 : 3;
    const maxRoll = Math.min(1 + Math.floor(mins / 10), fullMax - 1);
    return Math.floor(Math.random() * maxRoll) + 1;
  }
  if (modeKey === 'pomodoro') return Math.floor(Math.random() * 3) + 1;
  if (modeKey === 'deep')     return Math.floor(Math.random() * 4) + 2;
  // flow: 1 to min(floor(mins/10), 10)
  const maxRoll = Math.min(Math.max(1, Math.floor(mins / 10)), 10);
  return Math.floor(Math.random() * maxRoll) + 1;
}

function sgPickItem(isRare) {
  const pool = SUGOROKU_ITEMS.filter(it => !!it.rare === isRare);
  return pool[Math.floor(Math.random() * pool.length)];
}

// 集中を終えた時点では振らず、「好きなときに振れる権利」だけを渡す。
function grantSugorokuTicket(mode, mins, partial) {
  if (!Array.isArray(sugorokuData.tickets)) sugorokuData.tickets = [];
  sugorokuData.tickets.push({ mode, mins, partial: !!partial, at: Date.now() });
  while (sugorokuData.tickets.length > SG_TICKET_MAX) sugorokuData.tickets.shift();
  saveSugorokuData();
  renderSugorokuTicketBadge();
  return sugorokuData.tickets.length;
}

function getSugorokuTicketCount() {
  return Array.isArray(sugorokuData.tickets) ? sugorokuData.tickets.length : 0;
}

function renderSugorokuTicketBadge() {
  const count = getSugorokuTicketCount();
  const badge = document.getElementById('board-ticket-badge');
  const countEl = document.getElementById('board-roll-count');
  const button = document.getElementById('board-roll-btn');
  const hint = document.getElementById('board-roll-hint');

  if (badge) {
    badge.textContent = count;
    badge.style.display = count > 0 ? '' : 'none';
    // 上限に達すると、新しく得た権利が古いものから捨てられる。
    // 貯めているうちに黙って失われるのが一番よくないので、色で気づけるようにする。
    // 満杯（10）ではなく手前（8）から変える＝まだ振る余地があるうちに気づける
    badge.classList.toggle('is-full', count >= SG_TICKET_WARN);
  }
  if (countEl) countEl.textContent = count;
  if (button) {
    button.disabled = count === 0 || !!sgAnimating;
    // 次に使われる効果を、振る前からサイコロの個数で伝える。
    // 羅針盤の固定出目がある間は、時の砂は消費されず次回に持ち越す。
    const diceIcon = button.querySelector('.brb-dice');
    if (diceIcon) diceIcon.textContent = !itemBuffs.fixedDice && itemBuffs.bestOf3
      ? '🎲🎲🎲' : '🎲';
  }
  if (hint) {
    hint.textContent = count > 0
      ? '集中を1回終えるごとに1回振れます'
      : '集中を終えると振れます';
  }
}

function rollSugorokuFromTicket() {
  if (!Array.isArray(sugorokuData.tickets) || !sugorokuData.tickets.length) return null;
  const ticket = sugorokuData.tickets.shift();
  saveSugorokuData();
  const result = doSugorokuRoll(ticket.mode, ticket.mins, ticket.partial);
  addBonusXP(result.bonusXP);
  renderSugorokuTicketBadge();
  return result;
}

function doSugorokuRoll(modeKey, mins, partial) {
  // 基本出目を決める（アイテム効果を反映）
  let baseDice;
  let usedBuff = null;  // 演出用：どのバフを使ったか（'advantage'|'bestOf3'|null）
  if (itemBuffs.fixedDice) {
    // 🧭運命の羅針盤：選んだ出目を確定で使用
    baseDice = Math.max(1, Math.min(6, itemBuffs.fixedDice));
    itemBuffs.fixedDice = 0; saveItemBuffs();
  } else {
    baseDice = rollDice(modeKey, mins, partial);
    // 両方セットされていても確実に両方消費（else ifだと片方が次ロールに残るバグを防ぐ）
    const _adv = itemBuffs.advantage;
    const _b3  = itemBuffs.bestOf3;
    if (_adv) { itemBuffs.advantage = false; }
    if (_b3)  { itemBuffs.bestOf3  = false; }
    if (_adv || _b3) saveItemBuffs();
    if (_adv && _b3) {
      // 3回振って最大（bestOf3が強い方なので合算）
      baseDice = Math.max(baseDice, rollDice(modeKey, mins, partial), rollDice(modeKey, mins, partial));
      usedBuff = 'bestOf3';
    } else if (_adv) {
      // 「2回振って良い方」。灯籠は導き型に作り替えたので、いまこれを付ける
      // アイテムは無い。更新前に灯籠を使って持ち越した人のぶんを消化するために残す。
      baseDice = Math.max(baseDice, rollDice(modeKey, mins, partial));
      usedBuff = 'advantage';
    } else if (_b3) {
      // ⏳時の砂：3回振って一番大きい出目
      baseDice = Math.max(baseDice, rollDice(modeKey, mins, partial), rollDice(modeKey, mins, partial));
      usedBuff = 'bestOf3';
    }
  }
  // 基本出目 + 装備の dice_bonus + アイテムの一時ボーナスを加算
  const diceBonus = getEquipmentDiceBonus() + (itemBuffs.diceBonus || 0);
  if (itemBuffs.diceBonus) { itemBuffs.diceBonus = 0; saveItemBuffs(); }  // 使ったら0に戻す
  const finalDice = baseDice + diceBonus;
  const roll = finalDice;            // 表示用に統一（既存の roll 参照との互換）
  const prevPos = sugorokuData.pos;
  const newPos = prevPos + finalDice;
  sugorokuData.pos = newPos;

  const newStage = sgGetStage(newPos);
  const crossed = Math.floor(newPos / 100) > Math.floor(prevPos / 100);
  const cellNum = sgGetCellNum(newPos);
  const cellType = crossed ? 'goal' : (cellNum === 100 ? 'normal' : BOARD_CELL_TYPES[cellNum] || 'normal');

  let bonusXP = 0, itemGained = null, message = '', evClass = 'ev-normal';

  if (crossed) {
    bonusXP = 100;
    evClass = 'ev-goal';
    const k = Math.floor(newPos / 100);
    const A = window.Areas;
    const done = A ? A.continentForStage(k) : null;
    const next = A ? A.continentForStage(k + 1) : null;
    // 最後のエリア（100マス目）を抜けたときの言葉を、踏破の文の前に添える。
    // 100マス目はチェックポイントではなくゴールなので、ここで出さないと一生出ない
    const lastClear = done && A.lineFor ? A.lineFor(100, 'clear', done.id) : null;
    message = done && next
      ? `🎊 ${done.name}を踏破！ 次は ${next.name} へ ＋${bonusXP} XP`
      : `🎊 ゴール！ステージ${k}クリア！ ボーナス +${bonusXP} XP`;
    if (lastClear) message = `${lastClear} ${message}`;
    const nushi = window.Otomon && window.Otomon.grantNushiEgg && window.Otomon.grantNushiEgg(k);
    if (nushi) _sgPendingReward = nushi;
    sugorokuData.stage = newStage;
  } else if (cellType === 'rare') {
    itemGained = sgPickItem(true);
    bonusXP = itemGained.xp;
    evClass = 'ev-rare';
    if (itemGained.type === 'wake') {
      const granted = window.Otomon && window.Otomon.grantRandomWakeItem && window.Otomon.grantRandomWakeItem();
      if (granted) {
        _sgPendingReward = granted;      // 到着マスで演出（即時には出さない）
        message = `🔆 目覚めアイテム「${granted.emoji} ${granted.name}」を入手！ (+${bonusXP} XP)`;
      } else {
        addBonusXP(EQUIPMENT_DUPLICATE_COMPENSATION_XP);
        message = `🔆 目覚めアイテム +${bonusXP} XP ／ 代替ボーナス +${EQUIPMENT_DUPLICATE_COMPENSATION_XP} XP`;
      }
    } else {
      message = `⭐ レア！${itemGained.emoji}「${itemGained.name}」を獲得！ (+${bonusXP} XP)`;
      sugorokuData.items.push({ ...itemGained, pos: newPos, date: Date.now() });
      _sgPendingReward = { name: itemGained.name, emoji: itemGained.emoji,
        rarity: itemGained.rare ? 'rare' : 'common',
        effect: { desc: `+${itemGained.xp} XP` },
        flavorText: 'すごろくで出会った、ひとつの縁。' };
    }
  } else if (cellType === 'item') {
    // 🥚 一定確率で「目覚めアイテム」を拾う（オトモンの孵化用）
    const wakeReward = window.Otomon && window.Otomon.maybeGrantWakeItem && window.Otomon.maybeGrantWakeItem(newStage);
    if (wakeReward) {
      bonusXP = 8; evClass = 'ev-item';
      _sgPendingReward = wakeReward;
      message = `${wakeReward.emoji} 目覚めアイテム「${wakeReward.name}」を拾った！ ＋${bonusXP} XP`;
    } else {
      itemGained = sgPickItem(false);
      bonusXP = itemGained.xp;
      evClass = 'ev-item';
      if (itemGained.type === 'wake') {
        const granted = window.Otomon && window.Otomon.grantRandomWakeItem && window.Otomon.grantRandomWakeItem();
        if (granted) {
          _sgPendingReward = granted;      // 到着マスで演出（即時には出さない）
          message = `🔆 目覚めアイテム「${granted.emoji} ${granted.name}」を入手！ (+${bonusXP} XP)`;
        } else {
          addBonusXP(EQUIPMENT_DUPLICATE_COMPENSATION_XP);
          message = `🔆 目覚めアイテム +${bonusXP} XP ／ 代替ボーナス +${EQUIPMENT_DUPLICATE_COMPENSATION_XP} XP`;
        }
      } else {
        message = `${itemGained.emoji}「${itemGained.name}」を獲得！ (+${bonusXP} XP)`;
        sugorokuData.items.push({ ...itemGained, pos: newPos, date: Date.now() });
        _sgPendingReward = { name: itemGained.name, emoji: itemGained.emoji,
          rarity: itemGained.rare ? 'rare' : 'common',
          effect: { desc: `+${itemGained.xp} XP` },
          flavorText: 'すごろくで出会った、ひとつの縁。' };
      }
    }
  } else if (cellType === 'event') {
    bonusXP = 20;
    evClass = 'ev-event';
    // ⚠ まれに緊急依頼。受注中なら発生しない（常に1件だけ）。
    //   boot.js は core.js より後に読まれるので window 経由で存在確認してから呼ぶ（掟2）。
    //   typeof は宣言前の let に無力で、起動フリーズ3回の原因になった書き方。
    const urgentStarted = window.maybeStartUrgentQuest ? window.maybeStartUrgentQuest() : null;
    if (urgentStarted) {
      // ⚠️ ここで return しないこと。この関数の戻り値は
      //    { roll, prevPos, newPos, cellNum, cellType, bonusXP, message, evClass, usedBuff, baseDice }
      //    で、途中で抜けると移動アニメ側が壊れる。message を差し替えるだけにする。
      message = `⚠ 緊急依頼が発生した！ ボーナス +${bonusXP} XP`;
    } else {
      // 🥚 オトモンの卵を拾う（otomon.js 未読込でも落ちないよう存在チェック）
      const eggReward = window.Otomon && window.Otomon.maybeDropEgg && window.Otomon.maybeDropEgg(newStage);
      if (eggReward) {
        _sgPendingReward = eggReward;   // 到着マスのGET演出に流す
        message = `🥚 オトモンの卵「${eggReward.name}」を見つけた！ ボーナス +${bonusXP} XP`;
      } else {
        message = `✨ イベントマス！特別な学びの場。 ボーナス +${bonusXP} XP`;
      }
    }
  } else if (cellType === 'checkpoint') {
    bonusXP = 15;
    evClass = 'ev-checkpoint';
    // エリアを抜けたときの言葉（areas.js の AREA_LINES.clear）。
    // まだ書かれていなければ従来のマス数表示に落ちる
    const cl = window.Areas && window.Areas.lineFor ? window.Areas.lineFor(cellNum, 'clear', window.Areas.continentForStage(sgGetStage(newPos)).id) : null;
    message = cl
      ? `${cl} ボーナス +${bonusXP} XP`
      : `🏁 チェックポイント ${cellNum}マス！ ボーナス +${bonusXP} XP`;
  } else {
    bonusXP = 5;
    evClass = 'ev-normal';
    // いま歩いているエリアの言葉（areas.js の AREA_LINES.lines）。
    // 100マス中40マスがここを通る。空なら従来どおり「順調に進んでいます！」
    const ln = window.Areas && window.Areas.lineFor ? window.Areas.lineFor(cellNum, 'normal', window.Areas.continentForStage(sgGetStage(newPos)).id) : null;
    message = ln ? `${ln} +${bonusXP} XP` : `順調に進んでいます！ +${bonusXP} XP`;
  }

  // 🔦探索の灯：通り過ぎたマス（着地マスの手前まで）のアイテムも回収
  if (itemBuffs.sweep) {
    itemBuffs.sweep = false; saveItemBuffs();
    let swept = 0, sweptXP = 0;
    for (let p = prevPos + 1; p < newPos; p++) {
      const ct = BOARD_CELL_TYPES[sgGetCellNum(p)] || 'normal';
      if (ct === 'item' || ct === 'rare') {
        let it = sgPickItem(false);
        // 目覚めアイテム枠は“到着マスの特別付与”専用。道中回収では通常アイテムに差し替える
        if (it.type === 'wake') it = SUGOROKU_ITEMS.find(x => x.id === 'study_book') || it;
        sugorokuData.items.push({ ...it, pos: p, date: Date.now() });
        swept++; sweptXP += it.xp || 0;
      }
    }
    if (swept > 0) {
      addBonusXP(sweptXP);
      message += `<br>🔦 道中で ${swept}個 のアイテムを回収！ (+${sweptXP} XP)`;
    }
  }

  // 装備の dice_bonus が乗っている場合だけ出目の内訳を表示
  if (diceBonus > 0) {
    message = `🎲 出目 ${baseDice} + 装備ボーナス ${diceBonus} = ${finalDice}<br>` + message;
  }

  saveSugorokuData();
  sgPendingWalk = { fromPos: prevPos, rollTime: Date.now() };
  _sgJustRolled = true;
  return { roll, prevPos, newPos, cellNum, cellType, bonusXP, message, evClass, usedBuff, baseDice };
}

function addBonusXP(xp) {
  if (!xp || xp <= 0) return;
  xp = Math.round(xp * getActiveXpMultiplier());   // 📜龍の覚醒中は全ボーナスXPも倍率
  const prev = data.level;
  data.xp += xp;
  while (data.xp >= xpForLevel(data.level)) {
    data.xp -= xpForLevel(data.level);
    data.level++;
  }
  if (data.level > prev) { lastLevelUp = true; checkAvatarEvolution(); }
  saveData(data); renderXP();
}

// ── すごろく歩行アニメーション ──────────────────────────
// 旧スプライトPNG方式は廃止。新ドット絵コマ（SVG）をホップさせて歩かせる

function sgMoveDir(fromN, toN) {
  const {x: x1, y: y1} = sgCellXY(fromN);
  const {x: x2, y: y2} = sgCellXY(toN);
  const dx = x2 - x1, dy = y2 - y1;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

// マスの上できらきら弾けるパーティクル（種別ごとに演出が違う）
function spawnSgBurst(cellN, color, type) {
  const wrap = document.getElementById('board-svg-wrapper');
  const p = getWalkerCellPos(cellN);
  if (!wrap || !p) return;
  const b = document.createElement('div');
  const cx = p.left + p.size / 2, cy = p.top + p.size / 2;
  b.style.left = cx + 'px'; b.style.top = cy + 'px';

  if (type === 'item') {
    // 金色コイン雨
    b.className = 'sg-burst sg-big';
    for (let i = 0; i < 12; i++) {
      const s = document.createElement('span');
      const ang = (i / 12) * Math.PI * 2;
      const dist = 18 + Math.random() * 18;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      s.style.background = i % 3 === 0 ? '#fbbf24' : i % 3 === 1 ? '#fde68a' : '#f59e0b';
      s.style.boxShadow = '0 0 10px #fbbf24';
      s.style.width = s.style.height = (7 + Math.random() * 5) + 'px';
      s.style.animationDelay = (Math.random() * 0.12).toFixed(2) + 's';
      b.appendChild(s);
    }
  } else if (type === 'rare') {
    // 星のシャワー（多め・大きめ）
    b.className = 'sg-burst sg-big sg-star';
    for (let i = 0; i < 18; i++) {
      const s = document.createElement('span');
      const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const dist = 22 + Math.random() * 22;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      const colors = ['#fbbf24','#c4b5fd','#a5f3fc','#fde68a','#f9a8d4'];
      s.style.background = colors[i % colors.length];
      s.style.boxShadow = `0 0 12px ${s.style.background}`;
      s.style.width = s.style.height = (5 + Math.random() * 7) + 'px';
      s.style.borderRadius = '2px';
      s.style.transform = 'rotate(45deg)';
      s.style.animationDelay = (Math.random() * 0.15).toFixed(2) + 's';
      b.appendChild(s);
    }
    // 追加リップルリング
    const ring = document.createElement('div');
    ring.className = 'sg-arrive-ring';
    ring.style.setProperty('--ring-color', '#c4b5fd');
    b.appendChild(ring);
  } else if (type === 'checkpoint') {
    // 紙吹雪（カラフルな四角）
    b.className = 'sg-burst sg-confetti';
    const palette = ['#ff6b6b','#ffd93d','#6bcb77','#4d96ff','#ff922b','#cc5de8'];
    for (let i = 0; i < 16; i++) {
      const s = document.createElement('span');
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 20 + Math.random() * 20;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist - 10).toFixed(1) + 'px');
      s.style.setProperty('--rot', (90 + Math.random() * 180).toFixed(0) + 'deg');
      s.style.background = palette[i % palette.length];
      s.style.width = (5 + Math.random() * 4) + 'px';
      s.style.height = (7 + Math.random() * 5) + 'px';
      s.style.borderRadius = '1px';
      s.style.animationDelay = (Math.random() * 0.1).toFixed(2) + 's';
      b.appendChild(s);
    }
  } else if (type === 'event') {
    // エネルギー放射（渦巻き光線）
    b.className = 'sg-burst sg-big';
    for (let i = 0; i < 10; i++) {
      const s = document.createElement('span');
      const ang = (i / 10) * Math.PI * 2;
      const dist = 16 + Math.random() * 14;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      const colors = ['#ff8a93','#ffa0ac','#ff6b6b','#ffd93d'];
      s.style.background = colors[i % colors.length];
      s.style.boxShadow = `0 0 10px ${s.style.background}`;
      s.style.width = (4 + Math.random() * 4) + 'px';
      s.style.height = (10 + Math.random() * 8) + 'px';
      s.style.borderRadius = '3px';
      s.style.animationDelay = (Math.random() * 0.1).toFixed(2) + 's';
      b.appendChild(s);
    }
  } else {
    // デフォルト（到着・通常）
    b.className = 'sg-burst';
    for (let i = 0; i < 10; i++) {
      const s = document.createElement('span');
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 15 + Math.random() * 14;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      s.style.background = color;
      s.style.boxShadow = '0 0 8px currentColor';
      s.style.animationDelay = (Math.random() * 0.08).toFixed(2) + 's';
      b.appendChild(s);
    }
    // 到着リップル
    const ring = document.createElement('div');
    ring.className = 'sg-arrive-ring';
    ring.style.setProperty('--ring-color', color);
    b.appendChild(ring);
  }

  wrap.appendChild(b);
  setTimeout(() => b.remove(), type === 'rare' ? 1300 : 1000);
}

function getWalkerCellPos(n) {
  const svgEl = document.querySelector('#board-svg-wrapper svg');
  const wrapEl = document.getElementById('board-svg-wrapper');
  if (!svgEl || !wrapEl) return null;
  const svgRect  = svgEl.getBoundingClientRect();
  const wrapRect = wrapEl.getBoundingClientRect();
  const scale = svgRect.width / 400;
  const { x, y } = sgCellXY(n);
  return {
    left: (svgRect.left - wrapRect.left) + x * scale,
    top:  (svgRect.top  - wrapRect.top)  + y * scale,
    size: 36 * scale,
  };
}

async function startWalkAnimation(fromPos, toPos) {
  const walkerEl = document.getElementById('sg-walker');
  if (!walkerEl) { sgAnimating = false; sgAnimCell = null; return; }
  // 選択中タイプの新ドット絵コマをそのまま歩かせる
  walkerEl.innerHTML = buildKomaSVG('100%', '100%');

  const fromCellN = fromPos > 0 ? sgGetCellNum(fromPos) : 1;
  const toCellN   = sgGetCellNum(toPos);
  const fromStage = sgGetStage(fromPos > 0 ? fromPos : 1);
  const toStage   = sgGetStage(toPos);

  // 歩くセルのパスを構築
  const path = [];
  if (fromPos === 0) {
    for (let n = 1; n <= toCellN; n++) path.push(n);
  } else if (fromStage === toStage) {
    for (let n = fromCellN + 1; n <= toCellN; n++) path.push(n);
  } else {
    // ステージクリア: 100まで歩いてから1→toCellN
    for (let n = fromCellN + 1; n <= 100; n++) path.push(n);
    for (let n = 1; n <= toCellN; n++) path.push(n);
  }

  if (path.length === 0) { sgAnimating = false; sgAnimCell = null; renderBoard(); return; }

  const startP = getWalkerCellPos(fromPos > 0 ? fromCellN : 1);
  if (!startP) { sgAnimating = false; sgAnimCell = null; renderBoard(); return; }

  const sz = startP.size;
  walkerEl.style.width  = sz + 'px';
  walkerEl.style.height = sz + 'px';
  walkerEl.classList.add('koma-hop');
  walkerEl.style.left       = startP.left + 'px';
  walkerEl.style.top        = startP.top  + 'px';
  walkerEl.style.transition = 'none';
  walkerEl.style.display    = 'block';

  let prevN = fromPos > 0 ? fromCellN : 1;
  const totalSteps = path.length;

  // エリアビュー（常に見えている横一列）も、同じ歩調で1マスずつ進める。
  // #sg-walker は「マス目を見る」の折りたたみの中にいて普段は見えないので、
  // 見えている側でも動かさないと「移動アニメが無い」ことになる。
  sgAnimCell = fromPos > 0 ? prevN : 0;   // 0から歩くときは「出発」の地点から
  buildAreaView();

  for (let si = 0; si < totalSteps; si++) {
    const nextN = path[si];
    const dir   = sgMoveDir(prevN, nextN);
    const nextP = getWalkerCellPos(nextN);
    if (!nextP) break;

    const flip = dir === 'left' ? 'scaleX(-1)' : '';

    // スピード設計：最初タメ→中盤疾走→ゴール前2マスでスローイン
    const isFirst = si === 0;
    const isLast2 = si >= totalSteps - 2;
    const stepMs  = isFirst ? 640 : isLast2 ? 500 : 240;
    const easing  = isFirst ? 'ease-out' : isLast2 ? 'ease-in-out' : 'linear';

    // 最初の一歩：大きくジャンプ予備動作
    if (isFirst) {
      walkerEl.style.transform = flip ? flip + ' scaleY(1.4) scaleX(.75)' : 'scaleY(1.4) scaleX(.75)';
      await new Promise(r => setTimeout(r, 120));
    }

    walkerEl.style.transform = flip;
    walkerEl.style.transition = `left ${stepMs}ms ${easing}, top ${stepMs}ms ${easing}`;
    walkerEl.style.left = nextP.left + 'px';
    walkerEl.style.top  = nextP.top  + 'px';

    await new Promise(r => setTimeout(r, stepMs + 20));

    // 特別マスに乗った瞬間の演出（種別ごとに異なる）
    const _ct = BOARD_CELL_TYPES[nextN];
    if (_ct === 'item')            spawnSgBurst(nextN, '#ffd984', 'item');
    else if (_ct === 'rare')       spawnSgBurst(nextN, '#d8b4fe', 'rare');
    else if (_ct === 'event')      spawnSgBurst(nextN, '#ff8a93', 'event');
    else if (_ct === 'checkpoint') spawnSgBurst(nextN, '#ffb46a', 'checkpoint');
    const oldContinent = window.Areas.continentForStage(sgGetStage(sgShownPos())).id;
    prevN = nextN;
    sgAnimCell = nextN;      // エリアビューのコマも1マス進める
    buildAreaView();
    const shownStage = sgGetStage(sgShownPos());
    const shownContinent = window.Areas.continentForStage(shownStage);
    document.getElementById('board-panel-sub').textContent =
      `${shownContinent.name}  ·  マス ${nextN} / 100${shownStage > 8 ? ` ・ ${Math.ceil(shownStage / 8)}巡目` : ''}`;
    if (oldContinent !== shownContinent.id) {
      const wrap = document.getElementById('board-svg-wrapper');
      if (wrap && wrap.querySelector(':scope > svg')) {
        wrap.querySelectorAll(':scope > svg').forEach(el => el.remove());
        wrap.appendChild(buildBoardSVG());
      }
    }
  }

  // 到着：正面向きに戻してホップ停止→着地バウンド→祝福バースト
  walkerEl.style.transition = 'none';
  walkerEl.style.transform = '';
  walkerEl.classList.remove('koma-hop');
  walkerEl.classList.add('koma-land');
  setTimeout(() => walkerEl.classList.remove('koma-land'), 600);
  spawnSgBurst(toCellN, '#7fe3f0', 'default');

  // ゾーン突入時にバナーを表示
  const fromZoneIdx = Math.floor((fromCellN - 1) / 10);
  const toZoneIdx   = Math.floor((toCellN - 1) / 10);
  if (toZoneIdx !== fromZoneIdx || fromPos === 0) {
    const newZ = sgZones()[toZoneIdx];
    const wrap = document.getElementById('board-svg-wrapper');
    if (wrap && newZ) {
      const banner = document.createElement('div');
      banner.className = 'sg-zone-banner';
      banner.textContent = `${newZ.emoji} ${newZ.name} へ突入！`;
      banner.style.color = newZ.accent;
      banner.style.background = `rgba(${newZ.rgb},.18)`;
      banner.style.border = `1px solid ${newZ.accent}55`;
      wrap.appendChild(banner);
      setTimeout(() => banner.remove(), 2600);
    }
  }

  await new Promise(r => setTimeout(r, 280));

  sgAnimating = false;
  _sgWalkFromPos = null;
  sgAnimCell = null;              // 実際の位置に戻す（以後は本物の pos を描く）
  walkerEl.style.display = 'none';
  renderBoard(); // ドット絵アバターを表示して再描画

  // 到着マスで「今手に入れたもの」のGET演出を出す
  if (_sgPendingReward) {
    const reward = _sgPendingReward;
    _sgPendingReward = null;
    setTimeout(() => showEquipmentGetModal(reward), 450);
  }
}

// ── SVG Board ─────────────────────────────────────────
function sgCellXY(n) {
  const CS = 36, STEP = 38, PAD = 11;
  const idx = n - 1;
  const row = Math.floor(idx / 10);
  const col = idx % 10;
  const isRtl = row % 2 === 1;
  const gx = isRtl ? (9 - col) : col;
  const gy = 9 - row;
  const x = PAD + gx * STEP, y = PAD + gy * STEP;
  return { x, y, cx: x + CS / 2, cy: y + CS / 2 };
}

// ── すごろくゾーン定義（10マスごとに世界が変わる）──
// 情報源は scripts/areas.js（唯一の正典）。ここは表示用の形に変換するだけ。
let _sgZonesFor = null, _sgZonesCache = [];
// sgAnimCell は周回内の番号。renderBoard の animFromPos と組み合わせて累計位置へ戻す。
// 歩行開始前は sgPendingWalk の出発点を使い、100→1 でも大陸を保つ。
let _sgWalkFromPos = null;
function sgShownPos() {
  if (_sgWalkFromPos !== null && sgAnimCell != null) {
    const fromCell = _sgWalkFromPos > 0 ? sgGetCellNum(_sgWalkFromPos) : 0;
    return _sgWalkFromPos + ((sgAnimCell - fromCell + 100) % 100);
  }
  return sugorokuData.pos;
}
function sgZones(pos = sgShownPos()) {
  const st = window.Areas ? window.Areas.continentForStage(sgGetStage(pos)) : null;
  if (!st) return [];
  if (_sgZonesFor !== st.id) {
    _sgZonesFor = st.id;
    _sgZonesCache = st.areas.map(a => ({ start:a.range[0], end:a.range[1], name:a.name,
      terrain:a.terrain, emoji:a.emoji, accent:a.accent, rgb:a.rgb }));
  }
  return _sgZonesCache;
}

// ── 地形×タイプ別スポット絵文字 ──
const SPOT_ICONS = {
  grassland: { normal:'🌸', item:'🗺', event:'👤', rare:'⛩', checkpoint:'🏕', goal:'🌳' },
  forest:    { normal:'🍄', item:'🎁', event:'🌲', rare:'🌺', checkpoint:'🔥', goal:'🌳' },
  marsh:     { normal:'🌫', item:'🏺', event:'🐸', rare:'🪷', checkpoint:'⛺', goal:'🌳' },
  ruins:     { normal:'🏛', item:'📜', event:'🪆', rare:'🗝', checkpoint:'⚔', goal:'🌳' },
  desert:    { normal:'🌵', item:'🏺', event:'🐍', rare:'💰', checkpoint:'⛺', goal:'🌳' },
  lake:      { normal:'💧', item:'🐚', event:'🦢', rare:'🪞', checkpoint:'⛵', goal:'🌳' },
  snow:      { normal:'❄', item:'🧊', event:'🐺', rare:'💫', checkpoint:'🏔', goal:'🌳' },
  storm:     { normal:'⛰', item:'🎁', event:'⚡', rare:'🌩', checkpoint:'🏕', goal:'🌳' },
  ember:     { normal:'🪨', item:'🔥', event:'🌋', rare:'💠', checkpoint:'🏯', goal:'🌳' },
  summit:    { normal:'☁', item:'🎀', event:'🦅', rare:'🌅', checkpoint:'🏔', goal:'🏆' },
};

// ── ゾーンパーティクル絵文字 ──
const ZONE_PARTICLES = {
  grassland: ['🌸','🍃','🌼','🌸','🍃'],
  forest:    ['🍂','🍃','🌿','🍂','🍃'],
  marsh:     ['🌫','💧','🌫','🍃','💧'],
  ruins:     ['✦','·','✦','·','✦'],
  desert:    ['·','·','·','·','·'],
  lake:      ['💧','✦','💧','🍃','✦'],
  snow:      ['❄','❄','✦','❄','❄'],
  storm:     ['⚡','✦','⚡','💨','✦'],
  ember:     ['🔥','✦','·','🔥','✦'],
  summit:    ['✦','☁','✦','·','☁'],
};

function buildBoardSVG() {
  const CS = 36, STEP = 38, PAD = 11, W = 400;
  const curCell = sgGetCellNum(sgShownPos());
  const curZoneIdx = sugorokuData.pos > 0 ? Math.floor((curCell - 1) / 10) : -1;

  const TYPE_BG = {
    normal:     null,
    checkpoint: 'rgba(251,146,60,.22)',
    item:       'rgba(6,182,212,.18)',
    event:      'rgba(230,57,70,.18)',
    rare:       'rgba(251,191,36,.2)',
    goal:       'rgba(251,191,36,.3)',
  };
  const TYPE_STROKE = {
    normal:     null,
    checkpoint: 'rgba(251,146,60,.55)',
    item:       'rgba(6,182,212,.5)',
    event:      'rgba(230,57,70,.5)',
    rare:       'rgba(251,191,36,.6)',
    goal:       '#fbbf24',
  };
  const TYPE_EMOJI = { checkpoint:'🏁', item:'📦', event:'✨', rare:'⭐', goal:'🏆' };

  let parts = [`<defs>
    <style>
      .sg-pulse { animation: sgPulse .9s ease-in-out infinite; }
      .sg-pulse2 { animation: sgPulse 1.4s ease-in-out infinite .45s; }
      .sg-pulse3 { animation: sgPulse 1.9s ease-in-out infinite .9s; }
      @keyframes sgPulse { 0%,100%{opacity:.3} 50%{opacity:1} }
    </style>
  </defs>`];

  // ── ゾーン背景（行ごとに世界観が変わる）──
  for (let zi = 0; zi < sgZones().length; zi++) {
    const z = sgZones()[zi];
    const rowIdx = zi;
    const gy = 9 - rowIdx;
    const ry = PAD + gy * STEP - 1;
    const isCurZone = zi === curZoneIdx;
    const isPastZone = zi < curZoneIdx;
    const alpha = isCurZone ? 0.18 : isPastZone ? 0.10 : 0.07;
    // 帯状背景
    parts.push(`<rect x="${PAD-2}" y="${ry}" width="${9*STEP+CS+4}" height="${CS+2}" rx="7" fill="rgba(${z.rgb},${alpha})"/>`);
    // ゾーン境界線（上端）
    if (rowIdx > 0) {
      const lAlpha = isCurZone ? 0.45 : 0.18;
      parts.push(`<line x1="${PAD}" y1="${ry-1}" x2="${PAD+9*STEP+CS}" y2="${ry-1}" stroke="rgba(${z.rgb},${lAlpha})" stroke-width="1"/>`);
    }
    // ゾーン名の薄い透かし文字
    const wmX = PAD + (9*STEP + CS) / 2;
    const wmY = ry + CS/2 + 4;
    const wmAlpha = isCurZone ? 0.13 : 0.05;
    parts.push(`<text x="${wmX}" y="${wmY}" text-anchor="middle" dominant-baseline="central" font-size="20" fill="rgba(${z.rgb},${wmAlpha})" font-family="serif" font-weight="bold">${z.name}</text>`);
    // ゾーンエモジ（行の端）
    const isRtl = rowIdx % 2 === 1;
    const emX = isRtl ? PAD + 9*STEP + CS - 3 : PAD + 3;
    const emAnchor = isRtl ? 'end' : 'start';
    const emAlpha = isCurZone ? 0.85 : isPastZone ? 0.4 : 0.55;
    parts.push(`<text x="${emX}" y="${wmY}" text-anchor="${emAnchor}" dominant-baseline="central" font-size="10" opacity="${emAlpha}">${z.emoji}</text>`);
  }

  // ── 接続ライン ──
  for (let n = 1; n <= 99; n++) {
    const a = sgCellXY(n), b = sgCellXY(n + 1);
    const passed = n < curCell;
    const zi = Math.floor((n - 1) / 10);
    const zRgb = sgZones()[zi].rgb;
    parts.push(`<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="${passed ? `rgba(${zRgb},.45)` : 'rgba(255,255,255,.05)'}" stroke-width="${passed ? 2.5 : 1.5}"/>`);
  }

  // ── マス ──
  for (let n = 1; n <= 100; n++) {
    const { x, y, cx, cy } = sgCellXY(n);
    const type = BOARD_CELL_TYPES[n];
    const isCur = n === curCell && sugorokuData.pos > 0;
    const isPassed = n < curCell;
    const zi = Math.floor((n - 1) / 10);
    const z = sgZones()[zi];
    const hue = (n * 3.6 + 200) % 360;

    // 背景色：通過済み=虹色, 特別マス=タイプ色, 通常=ゾーン色
    const bg = isPassed
      ? `hsla(${hue},70%,62%,.15)`
      : (TYPE_BG[type] || `rgba(${z.rgb},.06)`);
    // 枠色
    const st = isCur
      ? z.accent
      : isPassed
        ? `hsla(${hue},70%,70%,.35)`
        : (TYPE_STROKE[type] || `rgba(${z.rgb},.22)`);
    const sw = isCur ? 2 : isPassed ? 1.2 : 1;

    parts.push(`<rect x="${x}" y="${y}" width="${CS}" height="${CS}" rx="6" fill="${bg}" stroke="${st}" stroke-width="${sw}"/>`);

    // マス番号
    const numOpacity = isPassed ? 0.2 : isCur ? 0 : 0.3;
    if (numOpacity > 0) {
      parts.push(`<text x="${x+CS-2}" y="${y+CS-2}" text-anchor="end" font-size="7" fill="rgba(232,232,240,${numOpacity})" font-family="sans-serif">${n}</text>`);
    }

    // 種別エモジ
    const em = TYPE_EMOJI[type];
    if (em && !isCur && !isPassed) {
      parts.push(`<text x="${cx}" y="${cy+1}" text-anchor="middle" dominant-baseline="central" font-size="13" opacity=".75">${em}</text>`);
    }

    // 未踏特別マスのキラキラ（ゾーンカラー版）
    if (!isCur && !isPassed && (type === 'item' || type === 'event' || type === 'checkpoint' || type === 'rare')) {
      const tw = type === 'item' ? '#ffe9a8' : type === 'event' ? '#ffb3ba'
               : type === 'rare' ? '#d8b4fe' : '#ffd2a8';
      parts.push(`<circle cx="${x+CS-6}" cy="${y+6}" r="2" fill="${tw}">
        <animate attributeName="opacity" values="0;1;0" dur="1.8s" begin="${(n%8)*0.27}s" repeatCount="indefinite"/>
      </circle>`);
      if (type === 'rare') {
        parts.push(`<circle cx="${x+6}" cy="${y+CS-6}" r="1.6" fill="#a5f3fc">
          <animate attributeName="opacity" values="0;1;0" dur="1.4s" begin="${(n%5)*0.31}s" repeatCount="indefinite"/>
        </circle>`);
      }
    }

    // ゴール(100)：金のリング呼吸
    if (n === 100 && !isCur) {
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${CS/2-3}" fill="none" stroke="#fbbf24" stroke-width="1.5">
        <animate attributeName="r" values="${CS/2-5};${CS/2-2};${CS/2-5}" dur="2.6s" repeatCount="indefinite"/>
        <animate attributeName="opacity" values=".3;.85;.3" dur="2.6s" repeatCount="indefinite"/>
      </circle>`);
    }

    // 現在地マーカー（ゾーンカラーで三重リング）
    if (isCur) {
      const acc = z.accent;
      const rgb = z.rgb;
      // 外側に広がるパルスリング
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${CS/2+5}" fill="none" stroke="${acc}" stroke-width="1" class="sg-pulse3" opacity=".5"/>`);
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${CS/2+2}" fill="none" stroke="${acc}" stroke-width="1.2" class="sg-pulse2" opacity=".7"/>`);
      // 現在マス本体
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${CS/2-1}" fill="rgba(${rgb},.25)" stroke="${acc}" stroke-width="2" class="sg-pulse"/>`);
      if (!sgAnimating) {
        const _av = buildKomaSVG(CS, CS);
        const _in = _av.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
        parts.push(`<svg x="${x}" y="${y}" width="${CS}" height="${CS}" viewBox="0 0 160 200" shape-rendering="crispEdges" preserveAspectRatio="xMidYMax meet">${_in}</svg>`);
      }
    }
  }

  // ── 歩いた道のり：ゾーンカラーの足あとライン ──
  for (let i = 1; i <= curCell - 2; i++) {
    const a = sgCellXY(i), b = sgCellXY(i+1);
    const lh = (i * 3.6 + 200) % 360;
    const zi = Math.floor((i-1)/10);
    const zRgb = sgZones()[zi].rgb;
    parts.push(`<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}"
      stroke="rgba(${zRgb},.65)" stroke-width="3.5" stroke-linecap="round"/>`);
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', W);
  svg.innerHTML = parts.join('');
  return svg;
}

// ── アイテムの次セッション連携ヒント ──
const ITEM_NEXT_HINTS = {
  focus_gem:    ['💎 精神集中',     '次のセッション完了で +20 XP'],
  sage_staff:   ['🪄 知恵の加護',   '次のサイコロに +2'],
  study_book:   ['📕 知識の解放',   '自信ゲージが +15 育ちます'],
  lucky_coin:   ['🎲 幸運の目',     '次のサイコロに +1'],
  compass:      ['🧭 運命の羅針盤', '次の出目を 1〜6 から選べる'],
  torch:        ['🔦 探索の灯',     '通り道のアイテムを全部拾える'],
  crown:        ['👑 覇者の宣言',   '24時間クエスト達成XPが 2倍'],
  hourglass:    ['⏳ 時の砂',       '次のサイコロを3回振って最大'],
  shield:       ['🛡 週間保護',     '今週さぼった日をまとめて守ってくれる盾'],
  lantern:      ['🏮 導きの灯',     '一番近い🎁アイテムマスまで進む'],
  // ── レア ──
  legend_gem:   ['🌟 天運の輝き',   '+50 XP & 次のサイコロ +3'],
  dragon_scroll:['🐉 龍の覚醒',     '24時間すべてのXPが 2倍'],
  phoenix:      ['🪶 不死の加護',   '連続記録が復活＋🧊＋30 XP・空白日に🪶'],
  cosmic_orb:   ['🔮 宇宙ガチャ',   '強力バフ3つをランダムGET'],
  golden_key:   ['🗝 封印解放',     '目覚めアイテムを1つ入手'],
};

// ── アイテムを「使う」ときの効果定義 ────────────────────────
// confirm … 使う前の確認ダイアログに出す効果説明
// apply() … 実際に効果を発動する関数。戻り値はトーストに出すメッセージ
//           （null を返すと専用トーストは出さない＝別のトーストに任せる）
// ここに無いアイテムは「近日実装予定」と表示され、消費されない。
const ITEM_EFFECTS = {
  // ── 一時バフ系（次のサイコロ・次のセッションに効く）──
  lucky_coin: {
    confirm: '次のサイコロの出目に +1',
    apply() { itemBuffs.diceBonus += 1; saveItemBuffs(); return '🎲 次のサイコロに +1！'; },
  },
  sage_staff: {
    confirm: '次のサイコロの出目に +2',
    apply() { itemBuffs.diceBonus += 2; saveItemBuffs(); return '🪄 次のサイコロに +2！'; },
  },
  // lantern（🏮導きの灯）は「サイコロ・移動系」へ移した（導き型に作り替えたため）
  focus_gem: {
    confirm: '次にセッションを完了したとき +20 XP ボーナス',
    apply() { itemBuffs.nextSessionXP += 20; saveItemBuffs(); return '💎 次のセッション完了で +20XP を予約！'; },
  },
  // ── 即時系（使った瞬間に効果が出る）──
  study_book: {
    confirm: '自信ゲージを +15 育てる',
    apply() { addConfidence(15, 'item_study_book'); return null; },   // 自信トーストに任せる
  },
  shield: {
    confirm: '今週の未達成日をすべて保護する',
    apply() {
      const weekDates = getShieldWeekDates();
      const missedDays = getMissedDaysInWeek(weekDates);
      const today = todayKey();
      safeSetItem('gq_streak_shield_protected', JSON.stringify({
        usedAt: today,
        weekStart: weekDates[0],
        weekEnd: weekDates[6],
        protectedDates: missedDays,
      }));
      // カレンダーに「守られた日」の印を残す。盾のキーは最新1回分しか持たない
      // （次に使うと上書きされる）ので、印は data 側に別途ためておく。
      // 今日は入れない＝これから学習できる日を、休んだ日として塗らないため。
      if (!data.rescuedDays) data.rescuedDays = {};
      // 既に印がある日は上書きしない（先に守ってくれた側の手柄を残す）
      missedDays.forEach(k => { if (k < today && !data.rescuedDays[k]) data.rescuedDays[k] = 'shield'; });
      saveData(data);
      if (typeof renderCalendar === 'function') renderCalendar();
      return missedDays.length > 0
        ? `🛡 今週の未達成日 ${missedDays.length}日を保護しました！`
        : '🛡 今週はすでにすべて達成済みです！';
    },
  },
  // ── レア（強力な複合効果）──
  legend_gem: {
    confirm: '+50 XP ＆ 次のサイコロに +3 の二重バフ',
    apply() {
      addBonusXP(50);
      itemBuffs.diceBonus += 3; saveItemBuffs();
      return '🌟 +50XP ＆ 次のサイコロ +3！';
    },
  },
  phoenix: {
    confirm: 'ストリークを復活（0なら1へ）＋🧊フリーズ補充＋30 XP\n直前の空白日にカレンダーへ🪶の印がつきます',
    apply() {
      if ((data.streak || 0) === 0) data.streak = 1;
      data.freezeItems = Math.min(3, (data.freezeItems || 0) + 1);
      // 直前の空白日に「鳳凰に守られた日」の印を残す。
      // 学習時間は入れない（記録の捏造にしない）。カレンダー上は専用マークで区別する。
      if (!data.rescuedDays) data.rescuedDays = {};
      const blanks = getRecentBlankDays(7);
      // 既に印がある日は上書きしない（先に守ってくれた側の手柄を残す）
      blanks.forEach(k => { if (!data.rescuedDays[k]) data.rescuedDays[k] = 'phoenix'; });
      saveData(data);
      addBonusXP(30);
      if (typeof renderStreak === 'function') renderStreak();
      if (typeof renderCalendar === 'function') renderCalendar();
      return blanks.length
        ? `🪶 不死の加護！連続記録が復活＋30XP（空白の${blanks.length}日に🪶の印）`
        : '🪶 不死の加護！連続記録が復活＋30XP';
    },
  },
  golden_key: {
    confirm: '目覚めアイテムを1つ入手（オトモンの卵を起こせる）',
    apply() {
      const g = window.Otomon && window.Otomon.grantRandomWakeItem && window.Otomon.grantRandomWakeItem();
      if (g) return `🗝 目覚めアイテム「${g.emoji}${g.name}」を入手！`;
      addBonusXP(EQUIPMENT_DUPLICATE_COMPENSATION_XP);
      return `🗝 代わりに +${EQUIPMENT_DUPLICATE_COMPENSATION_XP}XP`;
    },
  },
  // ── サイコロ・移動系（次のサイコロに作用）──
  compass: {
    picker: true,                       // 専用の出目選択UIを開く（useItemで分岐）
    open() { openDicePicker(); },
  },
  // 🏮 導きの灯：前を照らして、一番近いアイテムマスまで導く。
  // 以前は「2回振って大きい方」だったが、盤面のアイテムマスは35/100と密で、
  // ただ大きく進んでも命中率は素で振るのと同じ35.8%だった（＝効果ゼロ）。
  // 「遠くまで行ける」ではなく「狙って止まれる」に作り替えた。
  lantern: {
    unusable: `前方${LANTERN_RANGE}マス以内にアイテムのマスがありません。\n（ゴールの手前だと起こります。先に1回振ってから使ってください）`,
    confirm() {
      const g = findGuideTarget(LANTERN_RANGE);
      return g
        ? `前方${g.dist}マス先の ${g.type === 'rare' ? '⭐レアマス' : '🎁アイテムマス'}（${g.cellNum}マス目）まで進みます`
        : null;   // 届く範囲にアイテムマスが無い＝使わせない（下で案内する）
    },
    apply() {
      const g = findGuideTarget(LANTERN_RANGE);
      if (!g) return null;                       // ここには来ない（confirm で止まる）
      itemBuffs.fixedDice = g.steps; saveItemBuffs();
      return `🏮 導きの灯！${g.type === 'rare' ? '⭐レアマス' : '🎁アイテムマス'}まで ${g.dist}マス進む`;
    },
  },
  hourglass: {
    confirm: '次のサイコロを3回振って、一番大きい出目を採用',
    apply() { itemBuffs.bestOf3 = true; saveItemBuffs(); return '⏳ 時の砂！次のサイコロは3回振って最大'; },
  },
  torch: {
    confirm: '次に進むとき、通り道のマスのアイテムも全部拾う',
    apply() { itemBuffs.sweep = true; saveItemBuffs(); return '🔦 探索の灯！次は道中のアイテムも回収'; },
  },
  // ── 時限バフ系（24時間つづく）──
  crown: {
    confirm: '24時間、クエスト達成XPが 2倍 になる',
    apply() { grantTimedBuff('questXpMul', 2, 24); return '👑 覇者の宣言！24時間クエストXP2倍'; },
  },
  dragon_scroll: {
    confirm: '24時間、すべてのXP獲得が 2倍 になる超強化',
    apply() { grantTimedBuff('xpMul', 2, 24); return '🐉 龍の覚醒！24時間ぜんぶのXPが2倍'; },
  },
  cosmic_orb: {
    confirm: 'ランダムな強力バフを 3つ 同時に獲得（中身はお楽しみ）',
    apply() { return applyCosmicGacha(); },
  },
};

// 🔮宇宙ガチャ：候補からランダムに3つ選んで発動
function applyCosmicGacha() {
  const pool = [
    { label: '全XP2倍(24h)',     run: () => grantTimedBuff('xpMul', 2, 24) },
    { label: 'クエストXP2倍(24h)', run: () => grantTimedBuff('questXpMul', 2, 24) },
    { label: '次サイコロ+3',      run: () => { itemBuffs.diceBonus += 3; saveItemBuffs(); } },
    { label: '即時+40XP',         run: () => addBonusXP(40) },
    { label: '🧊フリーズ+1',      run: () => { data.freezeItems = Math.min(3, (data.freezeItems || 0) + 1); saveData(data); if (typeof renderStreak === 'function') renderStreak(); } },
    { label: '自信+20',           run: () => addConfidence(20, 'item_cosmic') },
    { label: '次セッション+30XP',  run: () => { itemBuffs.nextSessionXP += 30; saveItemBuffs(); } },
  ];
  const idxs = pool.map((_, i) => i);
  const picks = [];
  for (let k = 0; k < 3 && idxs.length; k++) {
    const pi = idxs.splice(Math.floor(Math.random() * idxs.length), 1)[0];
    pool[pi].run();
    picks.push(pool[pi].label);
  }
  return '🔮 宇宙ガチャ！ ' + picks.join(' / ');
}

// 🧭運命の羅針盤：次の出目を選ぶ小モーダル
function openDicePicker() {
  closeDicePicker();
  const ov = document.createElement('div');
  ov.id = 'dice-picker-overlay';
  ov.innerHTML =
    '<div class="dpk-card">' +
      '<div class="dpk-title">🧭 運命の羅針盤</div>' +
      '<div class="dpk-sub">次のサイコロの出目を選んでください</div>' +
      '<div class="dpk-grid">' +
        [1,2,3,4,5,6].map(n => `<button class="dpk-btn" onclick="pickFixedDice(${n})">${n}</button>`).join('') +
      '</div>' +
      '<button class="dpk-cancel" onclick="closeDicePicker()">やめる</button>' +
    '</div>';
  document.body.appendChild(ov);
}
function closeDicePicker() {
  const e = document.getElementById('dice-picker-overlay');
  if (e) e.remove();
}

// 📖 アイテム図鑑モーダル（DOMは index.html に常設。中身だけ描き替えて Overlay で開閉）
function openItemDex() {
  const all = SUGOROKU_ITEMS.filter(it => it.id !== 'wake_gift');
  const usedCount = all.filter(it => (itemDex[it.id] || {}).count > 0).length;
  const cards = all.map(it => {
    const e = itemDex[it.id];
    const hint = ITEM_NEXT_HINTS[it.id];
    if (e && e.count > 0) {
      return `<div class="dex-card${it.rare ? ' is-rare' : ''}">
        <div class="dex-emoji">${it.emoji}</div>
        <div class="dex-name">${it.name}</div>
        <div class="dex-eff">${hint ? hint[1] : ''}</div>
        <div class="dex-count">×${e.count} 使用</div>
      </div>`;
    }
    return `<div class="dex-card is-locked">
      <div class="dex-emoji">❔</div>
      <div class="dex-name">？？？</div>
      <div class="dex-eff">まだ使っていない</div>
    </div>`;
  }).join('');
  const prog = document.getElementById('dex-prog');
  const grid = document.getElementById('dex-grid');
  if (prog) prog.innerHTML = `コンプ率 <b>${usedCount} / ${all.length}</b> 種`;
  if (grid) grid.innerHTML = cards;
  Overlay.open('item-dex-overlay');
}
function closeItemDex() {
  Overlay.close('item-dex-overlay');
}
function pickFixedDice(n) {
  itemBuffs.fixedDice = n; saveItemBuffs();
  const i = sugorokuData.items.findIndex(it => it.id === 'compass');
  if (i > -1) sugorokuData.items.splice(i, 1);
  recordItemUse('compass');           // 📖図鑑に記録
  playItemUseEffect({ id: 'compass', emoji: '🧭' });  // 🎆演出
  saveSugorokuData();
  renderBoard();
  closeDicePicker();
  showItemToast(`🧭 運命の羅針盤！次の出目は ${n} に確定`);
}

// ── RPG冒険マップ エリアビュー ──
function buildAreaView() {
  // 歩行アニメ中は「いま歩いている途中のマス」を描く。
  // これが無いと、振った瞬間にコマが着地点へワープして見える（移動が見えない）。
  const cur = (sgAnimCell !== null && sgAnimCell !== undefined)
    ? sgAnimCell
    : (sugorokuData.pos > 0 ? sgGetCellNum(sugorokuData.pos) : 0);
  const zi  = cur > 0 ? Math.floor((cur - 1) / 10) : 0;
  const zone = sgZones()[zi];

  // ゾーンヘッダー更新
  const header = document.getElementById('ba-zone-header');
  if (header) {
    header.className = `ba-zone-header zt-${zone.terrain}`;
    header.style.cssText = `--za:${zone.accent};--zr:${zone.rgb};`;
    const iconEl  = document.getElementById('ba-zone-icon');
    const labelEl = document.getElementById('ba-zone-label');
    if (iconEl)  iconEl.textContent = zone.emoji;
    if (labelEl) { labelEl.textContent = zone.name; labelEl.style.color = zone.accent; }
    const pts = document.getElementById('ba-particles');
    if (pts) {
      const emojis = ZONE_PARTICLES[zone.terrain] || ['·','·','·','·','·'];
      pts.innerHTML = emojis.map((e, i) =>
        `<span class="bap p${i}">${e}</span>`).join('');
    }
  }

  let row = document.getElementById('ba-path-row');
  if (!row) {
    const areaView = document.getElementById('board-area-view');
    if (!areaView) return;
    areaView.innerHTML = `
      <div id="ba-zone-header" class="ba-zone-header zt-${zone.terrain}" style="--za:${zone.accent};--zr:${zone.rgb};">
        <div class="ba-particles" id="ba-particles"></div>
        <div class="ba-zone-info">
          <span id="ba-zone-icon">${zone.emoji}</span>
          <span id="ba-zone-label" style="color:${zone.accent}">${zone.name}</span>
        </div>
      </div>
      <div id="ba-path-scroll"><div id="ba-path-row"></div></div>
      <div id="board-next-rewards"></div>`;
    const pts2 = document.getElementById('ba-particles');
    if (pts2) {
      const emojis2 = ZONE_PARTICLES[zone.terrain] || ['·','·','·','·','·'];
      pts2.innerHTML = emojis2.map((e, i) => `<span class="bap p${i}">${e}</span>`).join('');
    }
    row = document.getElementById('ba-path-row');
    if (!row) return;
  }

  // まだ一度も振っていない（cur===0）ときも、0マス目＝「出発」の地点にコマを立てる。
  // 以前はサイコロの案内だけで、最初の1投までアバターが一度も見えなかった（guild-235 の再実装）。
  const BADGE = { item:'宝　箱', event:'イベント', rare:'★ レア', checkpoint:'キャンプ', goal:'GOAL' };
  // 最初の周の0〜2マス目では「出発」も帯に残す（1歩目で出発が消えると、コマが歩かず帯だけずれて見える）
  const start  = (cur === 0 || sgShownPos() <= 2) ? 0 : Math.max(1, cur - 2);
  const end    = Math.min(100, cur + 6);
  const avatar = buildKomaSVG(50, 50);

  let html = '';
  for (let n = start; n <= end; n++) {
    const isStart = n === 0;   // 出発地点（マス目ではない。1マス目のエリアの色で描く）
    const type  = isStart ? 'normal' : (BOARD_CELL_TYPES[n] || 'normal');
    const isCur = n === cur;
    const isPast = n < cur;
    const isNxt  = n === cur + 1;
    const czi    = Math.max(0, Math.floor((n - 1) / 10));
    const czone  = sgZones()[czi];
    const sicons = SPOT_ICONS[czone.terrain] || SPOT_ICONS.grassland;
    const icon   = sicons[type] || sicons.normal;

    // コネクタ（スポット間）
    if (n > start) {
      const isZoneChange = n > 1 && (n - 1) % 10 === 0;
      if (isZoneChange) {
        // ゾーン境界ゲート
        html += `<div class="rp-gate" style="color:${czone.accent};border-color:rgba(${czone.rgb},.4)">${czone.emoji}</div>`;
      } else {
        const walked = (n - 1) < cur;
        const connBg = walked ? `background:rgba(${czone.rgb},.42)` : '';
        html += `<div class="rp-conn${walked ? ' walked' : ''}" style="${connBg}"></div>`;
      }
    }

    // スポット本体のスタイル
    const spotStyle = isCur
      ? `border-color:${czone.accent};background:rgba(${czone.rgb},.14);--gl-lo:rgba(${czone.rgb},.28);--gl-hi:rgba(${czone.rgb},.62)`
      : isPast
        ? `border-color:rgba(${czone.rgb},.13);background:rgba(${czone.rgb},.04)`
        : `border-color:rgba(${czone.rgb},.3);background:rgba(${czone.rgb},.06)`;

    const cls = `rp-spot${isCur ? ' is-cur' : isPast ? ' is-past' : isNxt ? ' is-nxt' : ''}`;

    let inner = `<span class="rp-n">${isStart ? '出発' : n}</span>`;

    // 歩行中もコマを出す。以前は `!sgAnimating` で隠していたが、
    // 実際に歩いて見えるコマ（#sg-walker）は折りたたまれた「マス目を見る」の
    // 中にあり、開かない限り誰にも見えない。結果「移動アニメが無い」状態だった。
    if (isCur) {
      inner += `<div class="rp-av${sgAnimCell !== null ? ' is-walking' : ''}">${avatar}</div>`;
    } else if (isPast) {
      inner += `<div class="rp-ic rp-ic-done">✓</div>`;
    } else {
      inner += `<div class="rp-ic">${icon}</div>`;
    }

    if (type !== 'normal' && !isCur) {
      inner += `<div class="rp-bd tp-${type}">${BADGE[type]||''}</div>`;
    }

    if (isCur) {
      inner += `<div class="rp-cl" style="color:${czone.accent}">${isStart ? '🎲 サイコロで出発！' : '▲ 現在地'}</div>`;
    }

    html += `<div class="${cls}" style="${spotStyle}">${inner}</div>`;
  }

  row.innerHTML = html;

  // 現在地を中央にスクロール
  setTimeout(() => {
    const curEl = row.querySelector('.is-cur');
    const sc = document.getElementById('ba-path-scroll');
    if (curEl && sc) {
      sc.scrollLeft = curEl.offsetLeft - sc.offsetWidth / 2 + curEl.offsetWidth / 2;
    }
  }, 60);
}

// ── 🗺 大陸図（Phase 3）──────────────────────────────
// 情報源は areas.js。ここは描画だけを担当する。

const WM_REVEAL_MS = 900;      // 雲が晴れるアニメの長さ
let _wmTimer = null;
let _wmRevealing = false;      // 雲を晴らす演出が進行中か

// 雲は現在の大陸の到達マスで晴らす。前回の累計位置は描画時に換算する。
function worldMaxCell() {
  const pos = sugorokuData.pos;
  return pos <= 0 ? 0 : sgGetCellNum(pos);
}

// ▲の位置と足元の表示に使う。すごろく画面のマス番号と必ず一致させる。
function worldCurrentCell() {
  const pos = sugorokuData.pos;
  return pos <= 0 ? 0 : sgGetCellNum(pos);
}

function cancelWorldMapReveal() {
  _wmRevealing = false;        // まだ動いていない予約も無効にする
  if (_wmTimer) { clearTimeout(_wmTimer); _wmTimer = null; }
}

function openWorldMap() {
  buildWorldMap();
  Overlay.open('world-map-overlay', { onClose: cancelWorldMapReveal });
}
function closeWorldMap() {
  // アニメ途中で閉じられたら markSeen は呼ばない（次に開いたときにもう一度晴れる）
  cancelWorldMapReveal();
  Overlay.close('world-map-overlay');
}

function buildWorldMap() {
  const A = window.Areas;
  const svg = document.getElementById('wm-svg');
  if (!A || !svg) return;

  cancelWorldMapReveal();
  const pos = sugorokuData.pos;
  const stage = sgGetStage(pos);
  const st = A.continentForStage(stage);
  const areas = st.areas;
  const to    = worldMaxCell();          // 現在の大陸の到達マス
  const at    = worldCurrentCell();      // 表示用。いまいるマス（すごろく画面と同じ数字）
  const seen = A.revealDiff(to, st.id).from;
  const from = Math.min(100, Math.max(0, (Number.isFinite(seen) ? seen : 0) - (stage - 1) * 100));
  const animate = to > from;             // 進んでいるときだけアニメを出す

  // ① 道：10エリアを map 座標の順につなぐ。通った区間だけ明るい線を重ねる
  const all    = areas.map(a => `${a.map.x},${a.map.y}`).join(' ');
  const walked = areas.filter(a => to >= a.range[0])
                      .map(a => `${a.map.x},${a.map.y}`).join(' ');

  // ② エリアごとのノード
  //    data-op = アニメ後の最終opacity。style.opacity = アニメ前の値。
  //    この2つを次フレームで入れ替えることで CSS transition が走る。
  const nodes = areas.map(a => {
    const cloudFrom = animate ? A.cloudOpacity(a, from) : A.cloudOpacity(a, to);
    const cloudTo   = A.cloudOpacity(a, to);
    const here = at > 0 && at >= a.range[0] && at <= a.range[1];   // ▲は「いまいる場所」
    const badge = a.goal ? '🏆' : a.review ? '🪞' : '';
    return `
      <g class="wm-area">
        <circle cx="${a.map.x}" cy="${a.map.y}" r="26"
                fill="${a.palette.base}" fill-opacity=".76"
                stroke="${a.accent}" stroke-width="2"/>
        <text class="wm-emoji" x="${a.map.x}" y="${a.map.y + 8}">${a.emoji}</text>
        <g class="wm-label" data-op="${1 - cloudTo}" style="opacity:${1 - cloudFrom}">
          <text class="wm-name" x="${a.map.x}" y="${a.map.y + 48}"
                style="fill:${a.accent}">${a.name}</text>
          <text class="wm-mark" x="${a.map.x}" y="${a.map.y + 64}">${badge} ${a.landmark.name}</text>
        </g>
        ${here ? `<text class="wm-here" x="${a.map.x}" y="${a.map.y - 36}">▲</text>` : ''}
        <ellipse class="wm-cloud" cx="${a.map.x}" cy="${a.map.y}" rx="52" ry="40"
                 data-op="${cloudTo}" style="opacity:${cloudFrom}"/>
      </g>`;
  }).join('');

  // ③ 大陸そのものは1枚の絵（assets/worldmap.webp）。
  //    以前はSVGで山や川を手描きしていたが、絵に置き換えた。
  //    ⚠️ 絵と areas.js の map 座標は対で管理する。絵を差し替えたら座標も置き直すこと。
  svg.innerHTML = `
    <defs>
      <!-- 雲は「隠す」ためではなく「かすませる」ためのもの。
           大陸の姿（地形・海岸線）は透けて見えてほしい。
           隠すのは名前とランドマークだけ（.wm-label 側で制御している）。 -->
      <radialGradient id="wm-cloud-grad">
        <stop offset="0%"   stop-color="#cfd9ea" stop-opacity=".40"/>
        <stop offset="65%"  stop-color="#aab8cf" stop-opacity=".27"/>
        <stop offset="100%" stop-color="#8f9bb2" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <rect class="wm-sea" x="0" y="0" width="680" height="383"/>
    <image class="wm-art" ${st.mapTint ? `style="filter:${st.mapTint}"` : ''} href="assets/worldmap.webp" x="0" y="0" width="680" height="383"/>
    <rect class="wm-veil" x="0" y="0" width="680" height="383"/>

    <polyline class="wm-road" points="${all}"/>
    ${walked.split(' ').length > 1 ? `<polyline class="wm-road-walked" points="${walked}"/>` : ''}
    ${nodes}`;

  // ③ 見出しと足元の情報。ここは全部「いまいる場所」で書く。
  //    すごろく画面のマス番号と食い違わせないこと。
  const lap = sgGetStage(sugorokuData.pos);
  const sub = document.getElementById('wm-sub');
  if (sub) {
    sub.textContent = `${st.name} ・ マス ${at} / 100`
                    + (lap > 8 ? ` ・ ${Math.ceil(lap / 8)}巡目` : '');
  }

  const foot = document.getElementById('wm-foot');
  if (foot) {
    const cur = at > 0 ? A.areaOf(at, st.id) : null;
    if (!cur) {
      foot.innerHTML = `<div class="wm-foot-next">サイコロを振ると、地図が広がっていきます。</div>`;
    } else {
      const p    = A.progressInArea(at, cur);
      const rest = cur.range[1] - at;
      foot.innerHTML = `
        <div class="wm-foot-area" style="color:${cur.accent}">
          ${cur.emoji} ${cur.name}<span class="wm-foot-prog">${p.done} / ${p.span}</span>
        </div>
        <div class="wm-foot-next">${rest > 0
          ? `次のランドマーク　${cur.landmark.name}（あと ${rest} マス）`
          : `${cur.landmark.name} に到達！`}</div>`;
    }
  }

  // ④ 差分アニメ。次フレームで最終値に入れ替えると transition が走る
  if (animate) {
    _wmRevealing = true;
    requestAnimationFrame(() => {
      if (!_wmRevealing) return;            // rAF が回る前に閉じられていた
      svg.querySelectorAll('[data-op]').forEach(el => { el.style.opacity = el.dataset.op; });
      // markSeen の予約は「雲が実際に動きはじめた後」に置く。
      // requestAnimationFrame はページが裏に回ると止まるが setTimeout は動くため、
      // 外に置くと「雲は動いていないのに見たことにされる」＝演出を永久に取り逃がす。
      _wmTimer = setTimeout(() => {
        if (_wmRevealing) A.markSeen(pos);
        _wmTimer = null; _wmRevealing = false;
      }, WM_REVEAL_MS + 120);
    });
  } else {
    A.markSeen(pos);
  }
}

// ── 次の報酬プレビューチップ ──
function buildNextRewards() {
  const el = document.getElementById('board-next-rewards');
  if (!el) return;
  const curCell = sugorokuData.pos > 0 ? sgGetCellNum(sugorokuData.pos) : 0;

  if (curCell === 0) {
    el.innerHTML = '';
    return;
  }

  const TYPE_EMOJI  = { checkpoint:'🏁', item:'📦', event:'✨', rare:'⭐', goal:'🏆' };
  const TYPE_LABEL  = { checkpoint:'チェックポイント', item:'アイテム', event:'イベント', rare:'レアイベント', goal:'ゴール！' };
  const rewards = [];
  const typeSeen = new Set();

  for (let n = curCell + 1; n <= 100 && rewards.length < 3; n++) {
    const type = BOARD_CELL_TYPES[n] || 'normal';
    if (type === 'normal' || typeSeen.has(type)) continue;
    typeSeen.add(type);
    rewards.push({ n, type, dist: n - curCell });
  }

  el.innerHTML = rewards.map(r =>
    `<div class="bnr-chip tp-${r.type}">
      <span class="bnr-dist">あと${r.dist}マス</span>
      ${TYPE_EMOJI[r.type]} ${TYPE_LABEL[r.type]}
    </div>`
  ).join('');
}

// ── 世界地図トグル ──
function toggleBoardMap() {
  const content = document.getElementById('board-map-content');
  const toggle  = document.getElementById('board-map-toggle');
  const isExp   = content.classList.contains('expanded');
  if (isExp) {
    content.classList.remove('expanded');
    toggle.classList.remove('expanded');
    toggle.textContent = '🎲 マス目を見る ▾';
  } else {
    content.classList.add('expanded');
    toggle.classList.add('expanded');
    toggle.textContent = '🎲 マス目を閉じる ▴';
    // SVGを描画（初回または再開時）
    const wrapper = document.getElementById('board-svg-wrapper');
    wrapper.querySelectorAll(':scope > svg').forEach(el => el.remove());
    wrapper.appendChild(buildBoardSVG());
  }
}

// 効果中の時限バフ（龍の覚醒・覇者の宣言など）を board 内に表示
function renderActiveBuffs() {
  const av = document.getElementById('board-area-view');
  if (!av || !av.parentNode) return;
  let strip = document.getElementById('board-active-buffs');
  if (!strip) {
    strip = document.createElement('div');
    strip.id = 'board-active-buffs';
    av.parentNode.insertBefore(strip, av.nextSibling);
  }
  const now  = Date.now();
  const defs = { xpMul: ['🐉 龍の覚醒', '全XP2倍'], questXpMul: ['👑 覇者の宣言', 'クエストXP2倍'] };
  const chips = [];
  Object.keys(activeBuffs).forEach(k => {
    const b = activeBuffs[k];
    if (!b || now > b.expiresAt) return;
    const d = defs[k] || [k, '効果中'];
    const mins = Math.max(1, Math.round((b.expiresAt - now) / 60000));
    const left = mins >= 60 ? `${Math.round(mins / 60)}時間` : `${mins}分`;
    chips.push(`<span class="bab-chip">${d[0]}・${d[1]}<span class="bab-left">残り${left}</span></span>`);
  });
  strip.innerHTML = chips.length ? `<div class="bab-label">✨ 効果中</div>${chips.join('')}` : '';
  strip.style.display = chips.length ? '' : 'none';
}

// 🎆 アイテム使用エフェクト演出（中央にアイコン＋テーマのパーティクル）
const ITEM_FX = {
  // id: [中央アイコン, パーティクル絵文字, 画面フラッシュ色]
  dragon_scroll:[ '🐉', ['🔥','🔥','✨','🔥','💥','🔥'], 'rgba(239,68,68,.28)'   ],
  cosmic_orb:   [ '🔮', ['🌟','✨','💫','🌌','⭐','✨'], 'rgba(139,92,246,.28)'   ],
  legend_gem:   [ '🌟', ['✨','💎','✨','⭐','💎','✨'], 'rgba(251,191,36,.26)'   ],
  phoenix:      [ '🪶', ['🔥','🪶','✨','🔥','🪶','💫'], 'rgba(251,146,60,.26)'  ],
  golden_key:   [ '🗝', ['✨','🔑','⭐','✨','🗝','✨'], 'rgba(251,191,36,.24)'   ],
  crown:        [ '👑', ['✨','👑','⭐','✨','💛','✨'], 'rgba(251,191,36,.22)'    ],
  compass:      [ '🧭', ['🧭','✨','➡','✨','🧭','✨'], 'rgba(125,150,255,.22)'  ],
  // ── サイコロ系（使用時に🎲が飛び出して「これは出目に効く」と伝える）──
  hourglass:    [ '⏳', ['🎲','🎲','🎲','✨','🎲','✨'], 'rgba(6,182,212,.24)'    ],
  lantern:      [ '🏮', ['🎲','🎲','✨','🎲','✨','✨'], 'rgba(251,191,36,.22)'   ],
  lucky_coin:   [ '🎲', ['🎲','✨','🎲','⭐','🎲','✨'], 'rgba(125,150,255,.22)'  ],
  sage_staff:   [ '🪄', ['🎲','🎲','✨','🎲','✨','✨'], 'rgba(125,150,255,.22)'  ],
};
function playItemUseEffect(item) {
  if (!item) return;
  const fx = ITEM_FX[item.id] || [item.emoji || '✨', ['✨','✨','💫','✨','⭐','✨'], 'rgba(125,150,255,.18)'];
  const ov = document.createElement('div');
  ov.className = 'item-fx-overlay';
  let parts = '';
  for (let i = 0; i < fx[1].length; i++) {
    const ang = (i / fx[1].length) * 360 + (Math.random() * 30 - 15);
    const dist = 90 + Math.random() * 70;
    const delay = (Math.random() * 0.12).toFixed(2);
    parts += `<span class="ifx-p" style="--a:${ang}deg;--d:${dist}px;animation-delay:${delay}s">${fx[1][i]}</span>`;
  }
  ov.innerHTML = `<div class="ifx-flash" style="background:radial-gradient(circle, ${fx[2]} 0%, transparent 65%)"></div>
    <div class="ifx-core">${fx[0]}</div>${parts}`;
  document.body.appendChild(ov);
  setTimeout(() => ov.remove(), 1400);
}

// アイテム使用トースト（Toast の順番待ちに乗せる）
// ユーザーが「使う」を押した直後の返事なので、少し優先度を上げておく
function showItemToast(msg) {
  Toast.show(msg, { ms: 2600, priority: 70 });
}

function useItem(itemId) {
  const idx = sugorokuData.items.findIndex(it => it.id === itemId);
  if (idx === -1) return;
  const item = sugorokuData.items[idx];
  const eff = ITEM_EFFECTS[item.id];

  // まだ効果を実装していないアイテムは消費せず案内のみ
  if (!eff) {
    alert(`${item.emoji}「${item.name}」の効果は近日実装予定です。\nもう少しだけお待ちください！`);
    return;
  }

  // 🧭羅針盤など、専用の選択UIを持つアイテムはそちらに任せる（消費もUI側で行う）
  if (eff.picker) { eff.open(); return; }

  // confirm は文字列のほか、盤面の状況で文言が変わるアイテム用に関数も許す。
  // null を返したら「いまは使えない」＝消費せず理由だけ伝える。
  const desc = (typeof eff.confirm === 'function') ? eff.confirm() : eff.confirm;
  if (desc === null || desc === undefined) {
    alert(`${item.emoji}「${item.name}」は、いまは使えません。\n\n${eff.unusable || '条件がそろってから使ってください。'}`);
    return;
  }
  if (!confirm(`${item.emoji}「${item.name}」を使いますか？\n\n効果：${desc}`)) return;

  const msg = eff.apply();            // 効果発動（戻り値はトースト文言／null可）
  recordItemUse(item.id);             // 📖図鑑に記録
  playItemUseEffect(item);            // 🎆使用エフェクト演出
  sugorokuData.items.splice(idx, 1);  // 使ったアイテムを消す
  saveSugorokuData();
  renderBoard();
  if (msg) showItemToast(msg);
}

function renderBoard() {
  const wrapper = document.getElementById('board-svg-wrapper');

  // アニメ開始判断（SVGを組む前に sgAnimating をセット）
  let animFromPos = null;
  if (sgPendingWalk && !sgAnimating) {
    const { fromPos, rollTime } = sgPendingWalk;
    if (Date.now() - rollTime < 60000) {
      animFromPos = fromPos;
      _sgWalkFromPos = fromPos;
      sgAnimating = true;
      // 歩き出す前に、まず出発点を描いておく。これが無いと、この直後の
      // buildAreaView() が実際の位置（＝到着点）を描いてしまい、
      // 「一瞬ゴールに着いてから、戻って歩き直す」ように見える。
      sgAnimCell = fromPos > 0 ? sgGetCellNum(fromPos) : 0;
    }
    sgPendingWalk = null;
  }

  renderSugorokuTicketBadge();

  // ① エリアビューと報酬プレビューを更新
  buildAreaView();
  buildNextRewards();

  // ② 世界地図は展開中の時だけ再描画
  const mapContent = document.getElementById('board-map-content');
  if (mapContent && mapContent.classList.contains('expanded')) {
    wrapper.querySelectorAll(':scope > svg').forEach(el => el.remove());
    wrapper.appendChild(buildBoardSVG());
  }

  // ③ ヘッダーのマス情報を更新
  const stage = sgGetStage(sgShownPos());
  const cell  = sgGetCellNum(sgShownPos());
  document.getElementById('board-panel-sub').textContent =
    `${window.Areas.continentForStage(stage).name}  ·  マス ${cell} / 100${stage > 8 ? ` ・ ${Math.ceil(stage / 8)}巡目` : ''}`;

  // ③.5 効果中の時限バフを表示
  renderActiveBuffs();

  // ④ 取得アイテム一覧（ヒント付きカード表示）
  const title = document.getElementById('board-items-title');
  const list  = document.getElementById('board-items-list');
  if (sugorokuData.items.length === 0) {
    title.style.display = 'none';
    list.innerHTML = '';
  } else {
    title.style.display = '';
    list.innerHTML = sugorokuData.items.map(it => {
      const hint = ITEM_NEXT_HINTS[it.id];
      const hintHtml = hint
        ? `<div class="bic-hint-tag">${hint[0]}</div><div class="bic-hint">${hint[1]}</div>`
        : '';
      const ready = !!ITEM_EFFECTS[it.id];   // 効果実装済みかどうか
      const btn = ready
        ? `<button class="bic-use-btn" onclick="useItem('${it.id}')">使う</button>`
        : `<button class="bic-use-btn is-soon" onclick="useItem('${it.id}')">近日</button>`;
      return `<div class="board-item-card${it.rare ? ' is-rare' : ''}">
        <div class="bic-icon">${it.emoji}</div>
        <div class="bic-body">
          <div class="bic-name">${it.name}</div>
          <div class="bic-pos">マス ${it.pos} で取得</div>
          ${hintHtml}
        </div>
        ${btn}
      </div>`;
    }).join('');
  }

  // ⑤ 歩行アニメーション起動
  if (animFromPos !== null) {
    setTimeout(() => startWalkAnimation(animFromPos, sugorokuData.pos), 180);
  }
}

function openBoardModal() {
  Overlay.open('board-overlay', { onClose: handleBoardClose });
  renderBoard();
  // 歩行アニメが無い場合（アバターA以外など）のフォールバック：到着演出を出す
  setTimeout(() => {
    if (!sgAnimating && _sgPendingReward) {
      const reward = _sgPendingReward;
      _sgPendingReward = null;
      showEquipmentGetModal(reward);
    }
  }, 900);
}

document.getElementById('board-roll-btn')?.addEventListener('click', () => {
  if (sgAnimating) return;
  const result = rollSugorokuFromTicket();
  if (!result) {
    renderSugorokuTicketBadge();
    return;
  }
  showBoardRollResult(result);
});

// すごろく画面で振ったときの見せ方。
// 以前はテキスト1行だけで、サイコロが1つも出なかった。そのため
// 当時の🏮学びの灯籠（2回振って良い方）を使っても、効いているのかどうか
// 利用者からはまったく分からなかった（2026-08-24 ヨージから報告）。
// ※灯籠はその後「一番近いアイテムマスまで進む」に作り替えた。
//   いまは fixedDice を使うので、ここは通常の出目表示になる。
// 「刻」と同じ 3Dサイコロを、押したボタンのすぐ下で転がす。
function showBoardRollResult(result) {
  const stage = document.getElementById('board-dice-stage');
  const message = document.getElementById('board-roll-result');
  const quietMessage = result.message.replace(/<br\s*\/?>/gi, ' ／ ');

  if (!stage) {                       // 演出の置き場が無ければ、従来どおり文字だけ
    if (message) message.innerHTML = `<strong>🎲 ${result.roll}</strong> ${quietMessage}`;
    renderBoard();
    return;
  }

  const { vals, label } = sgDiceValsFor(result);
  const id = 'bsd-' + Date.now();
  stage.style.display = '';
  stage.innerHTML =
    vals.map((_, i) => buildDieHTML(`${id}-d${i}`)).join('') +
    (vals.length > 1
      ? `<div class="sgd-sum" id="${id}-sum">${label || '＝ <b>' + result.roll + '</b>'}</div>`
      : '');
  if (message) message.innerHTML = '';   // 転がっている間は答えを先に見せない

  // 振っている最中に二重で振らせない（着地したら戻す）
  sgAnimating = true;
  renderSugorokuTicketBadge();

  const cubes = vals.map((_, i) => document.getElementById(`${id}-d${i}`)).filter(Boolean);
  // すごろく画面が閉じられたら演出をやめる
  const alive = () => !!document.getElementById('board-dice-stage')
                   && document.getElementById('board-overlay')?.classList.contains('open');
  // ⚠️ 必ず1回しか通さない。以前は保険のタイマーが `if (sgAnimating)` で判定して
  //    いたが、サイコロが着地したあとは renderBoard が歩行アニメを始めて
  //    sgAnimating を true に戻す。そのため保険が歩行の最中に発火し、
  //    フラグを折って盤面を描き直し、移動アニメを潰していた。
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    sgAnimating = false;
    document.getElementById(`${id}-sum`)?.classList.add('show');
    if (message) message.innerHTML = `<strong>🎲 ${result.roll}</strong> ${quietMessage}`;
    renderBoard();
  };
  sgRollDice3D(cubes, vals, alive, finish);
  // 演出が途中で止まっても結果は必ず出す（閉じて開き直したときの取りこぼし防止）
  setTimeout(finish, 2600);
}

// ── 桃鉄風 3Dサイコロ ──────────────────────────────────
// 立方体を6面ぶん組み、JSで回してから「出したい面」を正面へ向けて止める。
// 面の配置は本物のサイコロと同じ（向かい合う面の和が7：1-6 / 2-5 / 3-4）。
// 面Nを正面へ向けるための回転（面の置き方の逆回転）: [rotateX, rotateY]
const SG_FACE_ROT = { 1:[0,0], 2:[0,-90], 3:[-90,0], 4:[90,0], 5:[0,90], 6:[0,180] };

// サイコロを何個・どの目で見せるかを決める。
// ⚠️ 振れる場所は2つある（集中直後の「刻」と、すごろく画面の「振る」）。
//    ここを共通にしておかないと、片方だけ直して
//    「刻では2個出るのに、すごろく画面では何も出ない」というズレが生まれる。
//    実際それが起きた（2026-08-24 学びの灯籠を使っても2個出ない）。
// advantage →2個 ／ bestOf3（⏳時の砂）→3個 ／ 通常→出目を分割
// ※advantage は旧・学びの灯籠の効果。灯籠を導き型に作り替えたので、
//   いまこれを新しく付けるアイテムは無い（持ち越し分の消化用に残している）。
function sgDiceValsFor(result) {
  if (result.usedBuff === 'advantage') {
    // 2回振って良い方 → 勝った目 ＋ 負けた目
    const winner = Math.max(1, Math.min(6, result.baseDice));
    return { vals: [winner, Math.max(1, Math.floor(Math.random() * winner))],
             label: '🏮 良い方を採用！' };
  }
  if (result.usedBuff === 'bestOf3') {
    // 3回振って最大 → 勝った目 ＋ 負けた目2つ
    const winner = Math.max(1, Math.min(6, result.baseDice));
    return { vals: [winner,
                    Math.max(1, Math.floor(Math.random() * winner)),
                    Math.max(1, Math.floor(Math.random() * winner))],
             label: '⏳ 最大を採用！' };
  }
  return { vals: sgSplitDice(result.roll), label: null };
}

// 出目が7以上のときは2個のサイコロで表す（1個では6までしか出せないため）
function sgSplitDice(roll) {
  if (roll <= 6) return [Math.max(1, roll)];
  const lo = Math.max(1, roll - 6);
  const hi = Math.min(6, roll - 1);
  const a = lo + Math.floor(Math.random() * (hi - lo + 1));
  return [a, roll - a];
}

// 面は中身を持たない（目はCSSの背景で描く。理由は app.css の .sgd-face を参照）
function buildDieHTML(id) {
  const faces = [1,2,3,4,5,6].map(n => `<div class="sgd-face sgd-f${n}"></div>`).join('');
  return `<div class="sgd-wrap" id="${id}-w">
      <div class="sgd-cube" id="${id}">${faces}</div>
      <div class="sgd-shadow"></div>
    </div>`;
}

// 転がす → 止める。isAlive で「告が閉じられたら即やめる」を守る。
function sgRollDice3D(cubeEls, values, isAlive, onLanded) {
  const TUMBLE_MS = 1150, STEP_MS = 115;
  const started = Date.now();
  const wraps = cubeEls.map(el => el.parentElement);
  wraps.forEach(w => w.classList.add('tossing'));

  const randTurn = () => (Math.floor(Math.random() * 4) * 90) + (Math.random() * 60 - 30);

  function _step() {
    if (!isAlive()) return;
    if (Date.now() - started >= TUMBLE_MS) {
      cubeEls.forEach((el, i) => {
        const [rx, ry] = SG_FACE_ROT[values[i]] || [0, 0];
        el.style.transition = 'transform .6s cubic-bezier(.2,1.45,.4,1)';
        el.style.transform  = `rotateX(${rx + 720}deg) rotateY(${ry + 720}deg)`;
      });
      wraps.forEach(w => { w.classList.remove('tossing'); w.classList.add('landing'); });
      _sgSpinT2 = setTimeout(() => { if (isAlive()) onLanded(); }, 620);
      return;
    }
    cubeEls.forEach(el => {
      el.style.transition = `transform ${STEP_MS}ms linear`;
      el.style.transform  = `rotateX(${randTurn()}deg) rotateY(${randTurn()}deg)`;
    });
    _sgSpinT1 = setTimeout(_step, STEP_MS);
  }
  _step();
}

// ── Koku dice animation ────────────────────────────────
function showSugorokuInKoku(result) {
  const { roll, newPos, cellNum, message, evClass } = result;
  const stage = sgGetStage(newPos);
  const kokuResult = document.getElementById('koku-result');
  const sec = document.createElement('div');
  sec.id = 'koku-sg-section';

  const ts    = Date.now();
  const diceId = 'ksd-' + ts;
  const statId = 'kss-' + ts;
  const evId   = 'kse-' + ts;
  const ctId   = 'ksc-' + ts;

  const advId = 'ksa-' + ts;

  // 到着マスの「土地（ゾーン）」と、そこにあるスポット絵文字を割り出す
  const destCellNum = sgGetCellNum(newPos);
  const zoneIdx = Math.max(0, Math.min(9, Math.floor((destCellNum - 1) / 10)));
  const zone    = sgZones()[zoneIdx];
  const spot    = SPOT_ICONS[zone.terrain] || SPOT_ICONS.grassland;
  const typeKey = (evClass || 'ev-normal').replace('ev-', '');
  const destIcon = spot[typeKey] || spot.normal;
  // 進むマス数（＝出目）。レーンに並べるタイル数は見やすさ優先で最大8に丸める
  const steps = Math.max(1, Math.min(roll, 8));

  // アイテム効果によってサイコロの個数を変える（見せ方は sgDiceValsFor に一本化）
  const _dv = sgDiceValsFor(result);
  const diceVals = _dv.vals, diceMultiLabel = _dv.label;

  sec.innerHTML = `
    <div class="koku-sg-label">🎲 すごろく</div>
    <div class="sg-dice-stage" id="${diceId}">
      ${diceVals.map((_, i) => buildDieHTML(`${diceId}-d${i}`)).join('')}
      ${diceVals.length > 1
        ? `<div class="sgd-sum" id="${diceId}-sum">${diceMultiLabel ? diceMultiLabel : '＝ <b>' + roll + '</b>'}</div>` : ''}
    </div>
    <div class="koku-sg-status" id="${statId}">サイコロを振っています…</div>
    <div class="koku-adv" id="${advId}" style="--zaccent:${zone.accent};--zrgb:${zone.rgb}">
      <div class="koku-adv-zone">${zone.emoji} ${zone.name} を冒険！</div>
      <div class="koku-adv-track" id="${advId}-track"></div>
    </div>
    <div class="koku-sg-event ${evClass}" id="${evId}" style="display:none">${message}</div>
    <div class="koku-sg-reward" id="${evId}-reward" style="display:none"></div>
    <div class="koku-sg-pos" id="${evId}-pos" style="display:none">${window.Areas.continentForStage(stage).name} · マス ${destCellNum} / 100</div>
    <div class="koku-sg-countdown" id="${ctId}" style="display:none">タップして閉じる</div>
  `;
  kokuResult.appendChild(sec);

  const diceEl = document.getElementById(diceId);
  const statEl = document.getElementById(statId);
  const evEl   = document.getElementById(evId);
  const posEl  = document.getElementById(evId + '-pos');
  const ctEl   = document.getElementById(ctId);
  const advEl  = document.getElementById(advId);
  const trackEl = document.getElementById(advId + '-track');

  const kokuAlive = () => document.getElementById('koku-overlay')?.classList.contains('active');

  // 転がして止める → 着地したら冒険レーンへ
  const cubeEls = diceVals.map((_, i) => document.getElementById(`${diceId}-d${i}`)).filter(Boolean);
  sgRollDice3D(cubeEls, diceVals, kokuAlive, () => {
    const kokuEl = document.getElementById('koku-overlay');
    if (kokuEl) { kokuEl.classList.add('sg-shake'); setTimeout(() => kokuEl.classList.remove('sg-shake'), 400); }

    const sumEl = document.getElementById(diceId + '-sum');
    if (sumEl) sumEl.classList.add('show');

    if (roll >= 5 && diceEl) {
      const lucky = document.createElement('div');
      lucky.className = 'sg-lucky-pop';
      lucky.textContent = roll >= 9 ? '🎉 MAX!!' : '✨ LUCKY!';
      diceEl.appendChild(lucky);
      setTimeout(() => lucky.remove(), 1200);
    }
    statEl.textContent = `${roll} が出た！ ${zone.emoji} ${zone.name}を ${roll}マス進む`;
    _sgSpinT2 = setTimeout(_startAdventure, 450);   // 冒険レーンへ
  });

  // ── 冒険レーン：コマが1マスずつ跳ねて進み、到着マスで宝が弾ける ──
  function _startAdventure() {
    if (!kokuAlive() || !trackEl) return;

    // タイルを並べる（スタート ＋ steps 個。最後が到着マス）
    let html = '<div class="koku-adv-cell start">·</div>';
    for (let i = 1; i <= steps; i++) {
      if (i === steps) html += `<div class="koku-adv-cell dest">${destIcon}</div>`;
      else             html += `<div class="koku-adv-cell mid">${spot.normal}</div>`;
    }
    trackEl.innerHTML = html + `<div class="koku-adv-walker" id="${advId}-w">${buildKomaSVG('100%','100%')}</div>`;
    advEl.classList.add('show');

    const tiles  = trackEl.querySelectorAll('.koku-adv-cell');
    const walker = document.getElementById(advId + '-w');
    if (!walker || !tiles.length) { _revealResult(); return; }

    const centerOf = t => t.offsetLeft + t.offsetWidth / 2 - walker.offsetWidth / 2;
    walker.style.transition = 'none';
    walker.style.left = centerOf(tiles[0]) + 'px';
    walker.classList.add('hop');

    // 1タイルずつ左→右へホップ（最初はタメ、以降テンポよく）
    let idx = 0;
    function _hop() {
      if (!kokuAlive()) return;
      idx++;
      const tile = tiles[idx];
      const stepMs = idx === 1 ? 360 : 240;
      walker.style.transition = `left ${stepMs}ms cubic-bezier(.4,1.3,.6,1)`;
      walker.style.left = centerOf(tile) + 'px';
      if (idx >= steps) {
        // 到着：ホップを止めて着地バウンド＋宝バースト
        const arriveMs = stepMs + 40;
        _sgWalkTimers.push(setTimeout(() => {
          if (!kokuAlive()) return;
          walker.classList.remove('hop');
          walker.classList.add('land');
          _advBurst(tile, zone.accent, typeKey);
          _sgWalkTimers.push(setTimeout(_revealResult, 520));
        }, arriveMs));
        return;
      }
      _sgWalkTimers.push(setTimeout(_hop, stepMs + 30));
    }
    _sgWalkTimers.push(setTimeout(_hop, 260));
  }

  // 到着マスで弾ける小さなバースト（レーン内で自己完結）
  function _advBurst(tile, color, type) {
    if (!trackEl) return;
    const b = document.createElement('div');
    b.className = 'koku-adv-burst';
    b.style.left = (tile.offsetLeft + tile.offsetWidth / 2) + 'px';
    b.style.top  = (tile.offsetTop  + tile.offsetHeight / 2) + 'px';
    const rich = (type === 'rare' || type === 'goal' || type === 'checkpoint');
    const n = rich ? 16 : 10;
    const palette = rich
      ? ['#fbbf24','#c4b5fd','#a5f3fc','#fde68a','#f9a8d4']
      : [color, '#ffffff'];
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      const ang  = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 16 + Math.random() * 18;
      s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
      s.style.background = palette[i % palette.length];
      s.style.boxShadow = `0 0 8px ${s.style.background}`;
      s.style.animationDelay = (Math.random() * 0.12).toFixed(2) + 's';
      b.appendChild(s);
    }
    trackEl.appendChild(b);
    setTimeout(() => b.remove(), 1000);
  }

  // 結果（イベント文・報酬・現在地・閉じるカウントダウン）を出す
  function _revealResult() {
    if (!kokuAlive()) return;
    evEl.style.display = '';
    if (_sgPendingReward) {
      const rw = _sgPendingReward; _sgPendingReward = null;
      const rewardEl = document.getElementById(evId + '-reward');
      if (rewardEl) {
        rewardEl.innerHTML = `🎁 GET! ${renderItemIcon(rw, 24)} <b>${rw.name}</b>`
          + (rw.effect && rw.effect.desc ? ` <span style="opacity:.8">（${rw.effect.desc}）</span>` : '');
        rewardEl.style.display = '';
      }
    }
    posEl.style.display = '';
    ctEl.style.display = '';
    ctEl.addEventListener('click', closeKoku);
    let sec2 = 5;
    ctEl.textContent = `タップして閉じる (${sec2}秒)`;
    _sgAutoClose = setInterval(() => {
      sec2--;
      if (!kokuAlive()) { clearInterval(_sgAutoClose); _sgAutoClose = null; return; }
      if (sec2 <= 0) { clearInterval(_sgAutoClose); _sgAutoClose = null; closeKoku(); }
      else ctEl.textContent = `タップして閉じる (${sec2}秒)`;
    }, 1000);
  }
}

/* ===== 端末の通知の共通口（タイマーの終了・手帳の予定） =====
   Android の Chrome は new Notification が必ず例外になるので、そのときだけ Service Worker から出す。
   押したときの動きは sw.js の notificationclick。 */
async function showNotif(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { new Notification(title, { body }); return; } catch (e) {}
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.showNotification(title, { body, icon: 'assets/icons/icon-192.png' });
  } catch (e) {}
}
async function requestNotifPermission() {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  await Notification.requestPermission();
}

window.showNotif = showNotif;
window.requestNotifPermission = requestNotifPermission;
window.Overlay = Overlay;
window.Toast = Toast;
window.safeSetItem = safeSetItem;
window.topBelowHeader = topBelowHeader;
window.SG_TICKET_MAX = SG_TICKET_MAX;
window.SG_TICKET_WARN = SG_TICKET_WARN;
window.GQ = GQ;
window.MODES = MODES;
window.DEFAULT_DATA = DEFAULT_DATA;
window.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
window.loadData = loadData;
window.saveData = saveData;
window.loadSettings = loadSettings;
window.saveSettings = saveSettings;
window.DEFAULT_GENRES = DEFAULT_GENRES;
window.loadGenres = loadGenres;
window.saveGenres = saveGenres;
window.setCurrentGenre = setCurrentGenre;
window.todayKey = todayKey;
window.BOARD_CELL_TYPES = BOARD_CELL_TYPES;
window.SUGOROKU_ITEMS = SUGOROKU_ITEMS;
window.loadSugorokuData = loadSugorokuData;
window.saveSugorokuData = saveSugorokuData;
window.loadItemBuffs = loadItemBuffs;
window.saveItemBuffs = saveItemBuffs;
window.loadActiveBuffs = loadActiveBuffs;
window.saveActiveBuffs = saveActiveBuffs;
window.getBuffMul = getBuffMul;
window.getActiveXpMultiplier = getActiveXpMultiplier;
window.getQuestXpMultiplier = getQuestXpMultiplier;
window.grantTimedBuff = grantTimedBuff;
window.loadItemDex = loadItemDex;
window.saveItemDex = saveItemDex;
window.recordItemUse = recordItemUse;
window.EQUIPMENT_CATEGORIES = EQUIPMENT_CATEGORIES;
window.EQUIPPABLE_CATEGORIES = EQUIPPABLE_CATEGORIES;
window.CATEGORY_LABEL = CATEGORY_LABEL;
window.EQUIPMENT_RARITY_WEIGHTS = EQUIPMENT_RARITY_WEIGHTS;
window.EQUIPMENT_DUPLICATE_COMPENSATION_XP = EQUIPMENT_DUPLICATE_COMPENSATION_XP;
window.ITEM_MASTER = ITEM_MASTER;
window.getItemById = getItemById;
window.renderItemIcon = renderItemIcon;
window.loadInventory = loadInventory;
window.saveInventory = saveInventory;
window.loadEquipped = loadEquipped;
window.saveEquipped = saveEquipped;
window.addItemToInventory = addItemToInventory;
window.removeItemFromInventory = removeItemFromInventory;
window.getOwnedItems = getOwnedItems;
window.hasItem = hasItem;
window.loadItemMemories = loadItemMemories;
window.saveItemMemories = saveItemMemories;
window.dayPartLabel = dayPartLabel;
window.recordItemMemory = recordItemMemory;
window.addCompanionMinutes = addCompanionMinutes;
window.itemMemoryText = itemMemoryText;
window.companionTimeText = companionTimeText;
window.BOND_MINS = BOND_MINS;
window.isBondedItem = isBondedItem;
window.equipItem = equipItem;
window.unequipItem = unequipItem;
window.refreshEquipExperience = refreshEquipExperience;
window.getEquippedItems = getEquippedItems;
window.isEquipped = isEquipped;
window.getUnownedItems = getUnownedItems;
window.pickWeightedRarity = pickWeightedRarity;
window.getRandomUnownedItem = getRandomUnownedItem;
window.testEquipmentRarityRolls = testEquipmentRarityRolls;
window.grantRandomEquipmentItem = grantRandomEquipmentItem;
window.getEquippedEffectItem = getEquippedEffectItem;
window.EQUIP_MOODS = EQUIP_MOODS;
window.applyEquipMood = applyEquipMood;
window.getEquipmentDiceBonus = getEquipmentDiceBonus;
window.getEquipmentComment = getEquipmentComment;
window.getEquipmentStreakProtect = getEquipmentStreakProtect;
window.sgGetCellNum = sgGetCellNum;
window.sgGetStage = sgGetStage;
window.rollDice = rollDice;
window.sgPickItem = sgPickItem;
window.grantSugorokuTicket = grantSugorokuTicket;
window.getSugorokuTicketCount = getSugorokuTicketCount;
window.renderSugorokuTicketBadge = renderSugorokuTicketBadge;
window.rollSugorokuFromTicket = rollSugorokuFromTicket;
window.doSugorokuRoll = doSugorokuRoll;
window.addBonusXP = addBonusXP;
window.sgMoveDir = sgMoveDir;
window.spawnSgBurst = spawnSgBurst;
window.getWalkerCellPos = getWalkerCellPos;
window.startWalkAnimation = startWalkAnimation;
window.sgCellXY = sgCellXY;
Object.defineProperty(window, 'SG_ZONES', { get: () => sgZones() });
window.SPOT_ICONS = SPOT_ICONS;
window.ZONE_PARTICLES = ZONE_PARTICLES;
window.buildBoardSVG = buildBoardSVG;
window.ITEM_NEXT_HINTS = ITEM_NEXT_HINTS;
window.ITEM_EFFECTS = ITEM_EFFECTS;
window.applyCosmicGacha = applyCosmicGacha;
window.openDicePicker = openDicePicker;
window.closeDicePicker = closeDicePicker;
window.openItemDex = openItemDex;
window.closeItemDex = closeItemDex;
window.pickFixedDice = pickFixedDice;
window.buildAreaView = buildAreaView;
window.openWorldMap = openWorldMap;
window.closeWorldMap = closeWorldMap;
window.buildWorldMap = buildWorldMap;
window.buildNextRewards = buildNextRewards;
window.toggleBoardMap = toggleBoardMap;
window.renderActiveBuffs = renderActiveBuffs;
window.ITEM_FX = ITEM_FX;
window.playItemUseEffect = playItemUseEffect;
window.showItemToast = showItemToast;
window.useItem = useItem;
window.renderBoard = renderBoard;
window.openBoardModal = openBoardModal;
window.showSugorokuInKoku = showSugorokuInKoku;
})();

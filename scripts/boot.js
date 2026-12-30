// ═══════════════════════════════════════════════════════
//  SUGOROKU — EVENT LISTENERS
// ═══════════════════════════════════════════════════════
// IIFE外に残す: 仕様§4の急所5。外部ファイルが読み、再代入や共有参照がある状態。
let featUnlocks;
let tlAnchor;
let dayLog;
let playerName;
let guild;

(function () {
document.getElementById('board-btn').addEventListener('click', openBoardModal);
function handleBoardClose() {
  // 双六を閉じたら、保留していた妖精（褒めログ）を出す
  if (_pendingPraisePrompt) {
    _pendingPraisePrompt = false;
    setTimeout(() => openFairyModal(_praiseSessionGenre, _praiseSessionDate), 420);
  }
}
function closeBoardModal() {
  Overlay.close('board-overlay');
}
document.getElementById('board-close-btn').addEventListener('click', closeBoardModal);
document.getElementById('board-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('board-overlay')) closeBoardModal();
});
document.getElementById('board-map-toggle').addEventListener('click', toggleBoardMap);
document.getElementById('wm-open-btn')?.addEventListener('click', () => openWorldMap());
document.getElementById('wm-close-btn')?.addEventListener('click', () => closeWorldMap());
document.getElementById('world-map-overlay')?.addEventListener('click', e => {
  if (e.target === document.getElementById('world-map-overlay')) closeWorldMap();
});
// 📖 アイテム図鑑：背景タップで閉じる（すごろくの上に重なって開く）
document.getElementById('item-dex-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('item-dex-overlay')) closeItemDex();
});

// ═══════════════════════════════════════════════════════
//  SKILL TREE — EVENT LISTENERS
// ═══════════════════════════════════════════════════════
document.getElementById('skill-btn').addEventListener('click', openSkillModal);
document.getElementById('skill-close-btn').addEventListener('click', () => {
  Overlay.close('skill-overlay');
});
document.getElementById('skill-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('skill-overlay'))
    Overlay.close('skill-overlay');
});

// ═══════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════
applySettings();
// 誤操作リロード（下スワイプ更新・戻るボタン等）で消えた実行中/一時停止中のタイマーを復元
// applySettings() の後に呼ぶ（そうしないとモードタブの初期化で上書きされる）。
// ⚠ さらに「全ファイルの読み込み後」まで遅らせる。
//    復元した時点で目標時間を過ぎていると、その場で completeSession() が走る。
//    ここで即実行すると boot.js の後半（GQ.on('session:complete') のタイムログ自動記録）や
//    otomon.js（window.Otomon）がまだ登録されておらず、日レビューに何も残らない事故になる。
// ⚠ setTimeout(0) では足りない（2026-12-01 実測）。otomon.js のダウンロードを待つ間に
//    タイマーが先に走り、卵の温め・なつき度・孵化クエストが黙って飛んでいた（版を出した直後の初回起動で起きる）。
afterAllScripts(() => restoreTimerSession());

// 全スクリプトの実行が終わってから fn を呼ぶ（DOMContentLoaded＝最後の otomon.js まで実行済みの合図）。
// 登録した順に呼ばれるので、上の復元 → ログインボーナスの待機開始、の順は崩れない。
function afterAllScripts(fn) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => fn(), { once: true });
  else setTimeout(() => fn(), 0);
}
// すごろく遡及初期化: 初回ロード時、既存セッション数分だけマスを進める
if (!sugorokuData.initialized) {
  sugorokuData.pos = Math.min(data.sessions, 99);
  sugorokuData.initialized = true;
  saveSugorokuData();
}
renderXP();
setHeaderMotivation();
renderStats();
renderGenreSelector();
renderCalendar();
renderDailyQuote();
checkBadges();
checkAvatarEvolution();
lastAvatarEvolution = false; // 起動時の称号履歴の補完は、今回の記録の獲得通知に含めない。
checkSkillUnlocks();
checkWeeklyReviewTrigger();

// ═══════════════════════════════════════════════════════
//  段階解放（プログレッシブ・ディスクロージャ）
//  使う理由ができたら、その機能ボタンが現れる
// ═══════════════════════════════════════════════════════
function loadUnlocks() { try { return new Set(JSON.parse(localStorage.getItem('gq_unlocks') || '[]')); } catch { return new Set(); } }
function saveUnlocks() { safeSetItem('gq_unlocks', JSON.stringify([...featUnlocks])); }
featUnlocks = loadUnlocks();

const UNLOCK_DEFS = [
  { key:'guild',     emoji:'🏰', label:'冒険者ギルド',    hint:'はじめての集中を1回終えると解放', cond:() => (data.sessions||0) >= 1 },
  { key:'board',     emoji:'🎲', label:'すごろく',        hint:'はじめての集中を1回終えると解放', cond:() => (data.sessions||0) >= 1 },
  { key:'badges',    emoji:'🏅', label:'バッジ',          hint:'はじめてのバッジを獲得すると解放', cond:() => Object.keys(earnedBadges||{}).length >= 1 },
  { key:'equipment', emoji:'🎒', label:'装備',            hint:'アイテムを1つ手に入れると解放', cond:() => (typeof inventory!=='undefined' && inventory.length >= 1) },
  { key:'skill',     emoji:'🌳', label:'スキルツリー',    hint:'成長の実を1つ実らせると解放', cond:() => (typeof skillData!=='undefined' && Object.keys(skillData).length >= 1) },
  { key:'timelog',   emoji:'⏱',  label:'1日のタイムログ', hint:'2日分の学習記録がつくと解放', cond:() => Object.keys(data.history||{}).filter(k=>data.history[k]>0).length >= 2 },
  { key:'review',    emoji:'📊', label:'週次レビュー',    hint:'集中セッションを4回終えると解放', cond:() => (data.sessions||0) >= 4 },
];

function applyFeatureVisibility() {
  // ロック中は「次に開くもの」1つだけを ？？？ で見せ、残りは解放まで隠す（初見で ？？？ が4つ並ばないように）
  let nextShown = false;
  UNLOCK_DEFS.forEach(def => {
    const btn = document.querySelector(`[data-unlock="${def.key}"]`);
    if (!btn) return;
    const unlocked = featUnlocks.has(def.key);
    btn.classList.toggle('feat-locked', !unlocked);
    btn.classList.toggle('feat-hidden', !unlocked && nextShown);
    if (!unlocked) nextShown = true;
    const label = btn.querySelector('.icon-btn-label');
    if (label) label.textContent = unlocked ? (btn.dataset.navLabel || def.label) : '？？？';
    btn.setAttribute('aria-label', unlocked ? def.label : 'ロック中の機能（タップで解放条件を表示）');
  });
}

function evaluateUnlocks(silent) {
  const newly = [];
  UNLOCK_DEFS.forEach(def => {
    if (!featUnlocks.has(def.key) && def.cond()) {
      featUnlocks.add(def.key);
      newly.push(def);
    }
  });
  if (newly.length) saveUnlocks();
  applyFeatureVisibility();
  // タイムログ解放と同時にホームの打刻カードも出す
  //（起動直後は打刻システムの初期化前なので try で守る。起動時の描画は別途実行される）
  try { if (typeof renderPunchBar === 'function') renderPunchBar(); } catch (e) {}
  if (!silent && newly.length) {
    // 解放ボタンを光らせ、アンロック通知を順番に出す
    newly.forEach((def, i) => setTimeout(() => {
      const btn = document.querySelector(`[data-unlock="${def.key}"]`);
      if (btn) { btn.classList.add('feat-unlocked-glow'); setTimeout(() => btn.classList.remove('feat-unlocked-glow'), 2600); }
      showUnlockToast(def);
    }, i * 1600));
  }
}

function showUnlockToast(def) {
  Toast.show(`🔓 新機能アンロック！<br><span style="opacity:.9;font-weight:700">${def.emoji} ${def.label}</span>`,
    { kind: 'multiline', ms: 2800, priority: 80 });
}

function showLockedHintToast(def) {
  // ロック中ボタンを押した本人への返事。待たされると壊れて見えるので最優先
  Toast.show(`🔒 まだ見ぬ機能<br><span style="opacity:.9;font-weight:700">${def.hint}</span>`,
    { kind: 'multiline', ms: 2800, priority: 100 });
}

document.addEventListener('click', e => {
  const btn = e.target.closest('.feat-locked[data-unlock]');
  if (!btn) return;
  e.stopPropagation();
  e.preventDefault();
  const def = UNLOCK_DEFS.find(d => d.key === btn.dataset.unlock);
  if (def) showLockedHintToast(def);
}, true);

// 初回適用（既存ユーザーは現データで即解放、新規は最小構成から）
evaluateUnlocks(true);

// ═══════════════════════════════════════════════════════
//  はじめの一歩（オンボーディング・ガイド）
// ═══════════════════════════════════════════════════════
function renderOnboarding() {
  const card = document.getElementById('onboard-card');
  if (!card) return;
  // 完了済み、または既にベテラン（3セッション以上）なら出さない
  if (localStorage.getItem('gq_onboard_done') === '1' || (data.sessions||0) >= 3) {
    card.style.display = 'none';
    document.getElementById('start-btn')?.classList.remove('first-glow');
    return;
  }
  const steps = [
    { label:'「集中を始める」を押して、5分だけ集中してみる', done: (data.sessions||0) >= 1 },
    { label:'世界樹の妖精のひとことに答える',            done: (typeof skillData!=='undefined' && Object.keys(skillData).length >= 1) },
    { label:'もう一度やってみる（2回目の集中）',          done: (data.sessions||0) >= 2 },
  ];
  const allDone = steps.every(s => s.done);
  card.style.display = '';
  // 未完了は“手順番号”（1→2→3）、完了は緑✓。クエストの空○と見た目を分けて
  // 「押すものではなく、やると自動で進むガイド」だと形で伝える
  document.getElementById('onboard-steps').innerHTML = steps.map((s, i) =>
    `<div class="onboard-step ${s.done?'done':''}"><span class="onboard-check">${s.done?'✓':(i+1)}</span>${s.label}</div>`
  ).join('');

  // 初回はSTARTボタンを“ぽわん”と光らせる（最初のセッション前だけ）
  const startBtn = document.getElementById('start-btn');
  if (startBtn) startBtn.classList.toggle('first-glow', (data.sessions||0) < 1);

  const hintEl = document.getElementById('onboard-hint');
  if (hintEl) hintEl.style.display = allDone ? 'none' : '';
  if (allDone) {
    document.getElementById('onboard-sub').textContent = '準備完了！ あとは、あなたのペースで🌱';
    safeSetItem('gq_onboard_done', '1');
    startBtn?.classList.remove('first-glow');
    setTimeout(() => { card.style.display = 'none'; }, 4000); // 祝ってから静かに消える
  }
}
renderOnboarding();
maybeStartGuideTutorial();

// 起動時：装備中の mood（タイマーまわりの雰囲気）を反映
applyEquipMood();

// 日次レビューのタイムマップにホバー/タップのツールチップ（委譲）
(function(){
  const body = document.getElementById('review-body');
  if (!body) return;
  let _dlTimer = null;
  const showTip = e => {
    const info = e.target && e.target.getAttribute && e.target.getAttribute('data-info');
    const wrap = e.target.closest && e.target.closest('.rv-daylog-wrap');
    const tip = wrap && wrap.querySelector('.rv-dl-tip');
    if (!tip) return;
    if (info) {
      tip.textContent = info; tip.hidden = false;
      const rect = wrap.getBoundingClientRect();
      tip.style.left = Math.min(Math.max(e.clientX - rect.left, 50), rect.width - 50) + 'px';
      clearTimeout(_dlTimer);
      if (e.type === 'pointerdown') _dlTimer = setTimeout(() => { tip.hidden = true; }, 2500);
    } else { tip.hidden = true; }
  };
  body.addEventListener('pointermove', showTip);
  body.addEventListener('pointerdown', showTip);
  body.addEventListener('pointerleave', () => body.querySelectorAll('.rv-dl-tip').forEach(t => t.hidden = true));
})();

// ═══════════════════════════════════════════════════════
//  1日のタイムログ（可処分時間の可視化）
// ═══════════════════════════════════════════════════════
const TIMELOG_CATS = [
  { id:'sleep',    name:'睡眠',      emoji:'😴', color:'#6366f1', type:'fixed' },
  { id:'work',     name:'仕事/学校', emoji:'💼', color:'#94a3b8', type:'fixed' },
  { id:'meal',     name:'食事',      emoji:'🍴', color:'#f59e0b', type:'fixed' },
  { id:'commute',  name:'移動',      emoji:'🚃', color:'#a78bfa', type:'fixed' },
  { id:'chore',    name:'生活/雑事', emoji:'🧺', color:'#64748b', type:'fixed' },
  { id:'study',    name:'学習',      emoji:'📖', color:'#06b6d4', type:'free' },
  { id:'exercise', name:'運動',      emoji:'🏃', color:'#4ade80', type:'free' },
  { id:'hobby',    name:'趣味/娯楽', emoji:'🎮', color:'#f472b6', type:'free' },
  { id:'rest',     name:'休憩',      emoji:'☕', color:'#fbbf24', type:'free' },
  { id:'other',    name:'その他',    emoji:'⭐', color:'#9ca3af', type:'free' },
];
const _tlCat = id => TIMELOG_CATS.find(c => c.id === id) || TIMELOG_CATS[TIMELOG_CATS.length-1];
tlAnchor = new Date();
let _tlEditIdx = null;   // 編集中のブロック（ソート済みindex）／null=新規追加

function loadDayLog() { try { return JSON.parse(localStorage.getItem('gq_day_log') || '{}'); } catch { return {}; } }
function saveDayLog() { safeSetItem('gq_day_log', JSON.stringify(dayLog)); }
dayLog = loadDayLog();

// ポモドーロ等のセッション完了時に、学習ブロックをタイムログへ自動追加する
function autoLogStudyBlock(mins) {
  if (!mins || mins <= 0) return;
  const now = new Date();
  const endMin = now.getHours()*60 + now.getMinutes();
  const startMin = Math.max(0, endMin - Math.round(mins));
  const f = m => `${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  const dk = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  if (!dayLog[dk]) dayLog[dk] = [];

  // 打刻中のブロックがあれば、学習開始の時点で自動的に締める
  try { if (typeof closePunchAt === 'function') closePunchAt(startMin); } catch (e) {}

  // 直前の記録の終了時刻を探し、そこから今回の開始までを「休憩」で自動補完
  // （長すぎる空きは休憩扱いしない＝60分以内のみ）
  let prevEnd = null;
  dayLog[dk].forEach(b => {
    const e = _tlToMin(b.end);
    if (e <= startMin && (prevEnd == null || e > prevEnd)) prevEnd = e;
  });
  if (prevEnd != null) {
    const gap = startMin - prevEnd;
    if (gap > 0 && gap <= 60) {
      dayLog[dk].push({ cat:'rest', start: f(prevEnd), end: f(startMin), auto:true });
    }
  }

  dayLog[dk].push({ cat:'study', start: f(startMin), end: f(endMin), auto:true });
  saveDayLog();
  // タイムログを開いていれば即反映
  if ((document.getElementById('review-overlay')?.classList.contains('open') && rvPeriod === 'day')) renderTimelog();
}

GQ.on('session:complete', ({ mins }) => {
  try { autoLogStudyBlock(mins); } catch (e) {}
});

const _tlToMin = hhmm => { const [h,m] = (hhmm||'0:0').split(':').map(Number); return h*60 + m; };
const _tlDur   = (s,e) => { const a=_tlToMin(s), b=_tlToMin(e); return b>a ? b-a : (1440-a)+b; }; // 日跨ぎ対応
const _tlFmtH  = min => `${(min/60).toFixed(1)}h`;

function _tlBlocks() {
  const key = _ltDateKey(tlAnchor);
  return (dayLog[key] || []).slice().sort((a,b) => _tlToMin(a.start) - _tlToMin(b.start));
}

// ── ドラム（時・分セレクト）ヘルパ ──────────────────────
function _tlPopulateDrums() {
  const hOpts = Array.from({length:24}, (_,h) => `<option value="${h}">${String(h).padStart(2,'0')}</option>`).join('');
  const mOpts = Array.from({length:12}, (_,k) => { const m=k*5; return `<option value="${m}">${String(m).padStart(2,'0')}</option>`; }).join('');
  ['tl-sh','tl-eh'].forEach(id => { const e=document.getElementById(id); if (e) e.innerHTML = hOpts; });
  ['tl-sm','tl-em'].forEach(id => { const e=document.getElementById(id); if (e) e.innerHTML = mOpts; });
}
function _tlGetTime(hId, mId) {
  const h = +document.getElementById(hId).value || 0;
  const m = +document.getElementById(mId).value || 0;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}
function _tlSetTime(hId, mId, hhmm) {
  const [h, m] = (hhmm||'0:0').split(':').map(Number);
  let mm = Math.round(m/5)*5; if (mm >= 60) mm = 55;
  document.getElementById(hId).value = h;
  document.getElementById(mId).value = mm;
}

function renderTimelogPalette() {
  const pal = document.getElementById('tl-palette');
  if (!pal) return;
  pal.innerHTML = TIMELOG_CATS.map(c =>
    `<button class="tl-pal-chip" draggable="true" data-cat="${c.id}" style="border-color:${c.color}88">
      ${c.emoji}${c.name}</button>`).join('');
  pal.querySelectorAll('.tl-pal-chip').forEach(chip => {
    chip.addEventListener('dragstart', e => { e.dataTransfer.setData('text/cat', chip.dataset.cat); e.dataTransfer.effectAllowed='copy'; });
    // タップでもフォームのカテゴリにセット。
    // ⚠️ スマホではドラッグが動かない（タッチから dragstart が出ない）ので、
    //    実際にはこちらが本命の操作。以前は見た目が何も変わらず
    //    「タップしても反応しない」と映っていた（2026-09-08 ヨージ報告）。
    chip.addEventListener('click', () => {
      const sel = document.getElementById('tl-cat');
      if (sel) sel.value = chip.dataset.cat;
      pal.querySelectorAll('.tl-pal-chip').forEach(x => x.classList.remove('picked'));
      chip.classList.add('picked');
      const hint = document.querySelector('.tl-palette-hint');
      if (hint) hint.textContent = `✓ ${chip.textContent.trim()} を選択中 — 下の「時刻」を決めて追加`;
    });
  });
}

function openTimelogModal(forDate) {
  rvPeriod = 'day';
  rvAnchor = forDate ? new Date(forDate + 'T00:00:00') : new Date();
  _tlEditIdx = null;
  // レビューモーダルを日タブで開く（未開なら初期化してから）
  if (!document.getElementById('review-overlay').classList.contains('open')) {
    rvWeekKey = getWeekKey(new Date());
    document.getElementById('review-week-label').textContent = '';
  }
  renderReviewFooter(false);
  renderReviewBody();
  Overlay.open('review-overlay');
}

function renderTimelog() {
  const W = 320, H = 44;
  const blocks = _tlBlocks();
  // 期間バーのラベルに日付を反映
  const rvLbl = document.querySelector('.rv-period-label');
  if (rvLbl) rvLbl.textContent = `${tlAnchor.getMonth()+1}月${tlAnchor.getDate()}日（${DOW_LABELS[dowIndex(tlAnchor)]}）`;

  // タイムライン（24時間バー）
  let rects = `<rect x="0" y="0" width="${W}" height="${H-16}" rx="5" fill="rgba(255,255,255,.05)"/>`;
  blocks.forEach(b => {
    const c = _tlCat(b.cat);
    const s = _tlToMin(b.start), e = _tlToMin(b.end);
    const segs = e > s ? [[s,e]] : [[s,1440],[0,e]];
    const info = `${c.emoji} ${c.name}  ${b.start}〜${b.end}（${_tlFmtH(_tlDur(b.start,b.end))}）`;
    segs.forEach(([a,z]) => {
      rects += `<rect class="tl-seg" data-info="${info}" x="${(a/1440*W).toFixed(1)}" y="0" width="${Math.max((z-a)/1440*W,1).toFixed(1)}" height="${H-16}" fill="${c.color}"/>`;
    });
  });
  const ticks = [0,6,12,18,24].map(h =>
    `<text x="${Math.min(h/24*W, W-2).toFixed(1)}" y="${H-3}" fill="rgba(255,255,255,.45)" font-size="8" text-anchor="${h===0?'start':h===24?'end':'middle'}">${h}時</text>`).join('');
  document.getElementById('tl-timeline').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" class="rv-chart-svg" style="margin:6px 0 2px">${rects}${ticks}</svg>`
    + `<div class="tl-tip" id="tl-tip" hidden></div>`;

  // 集計
  let fixed = 0, freeUsed = 0;
  const byCat = {};
  blocks.forEach(b => {
    const c = _tlCat(b.cat); const d = _tlDur(b.start, b.end);
    byCat[c.id] = (byCat[c.id]||0) + d;
    if (c.type === 'fixed') fixed += d; else freeUsed += d;
  });
  const disposable = Math.max(0, 1440 - fixed);
  const unlogged   = Math.max(0, disposable - freeUsed);

  const freeBreak = TIMELOG_CATS.filter(c => c.type==='free' && byCat[c.id])
    .map(c => `<span class="tl-chip" style="border-color:${c.color}66">${c.emoji}${c.name} ${_tlFmtH(byCat[c.id])}</span>`).join('')
    + (unlogged>0 ? `<span class="tl-chip tl-chip-empty">⬜未記録 ${_tlFmtH(unlogged)}</span>` : '');

  // 未記録（どの時間帯が空いているか）を算出
  const covered = new Array(1440).fill(false);
  blocks.forEach(b => {
    const s = _tlToMin(b.start), e = _tlToMin(b.end);
    const segs = e > s ? [[s,e]] : [[s,1440],[0,e]];
    segs.forEach(([a,z]) => { for (let i=a; i<z; i++) covered[i] = true; });
  });
  const gaps = []; let gi = 0;
  while (gi < 1440) {
    if (!covered[gi]) { let j = gi; while (j < 1440 && !covered[j]) j++; gaps.push([gi, j]); gi = j; }
    else gi++;
  }
  const _f = m => `${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  const gapsHtml = blocks.length === 0
    ? `<span class="tl-chip tl-chip-empty">まだ何も記録がありません。1日を記録してみよう</span>`
    : (gaps.length
        ? gaps.map(([a,z]) => `<button class="tl-gap" data-s="${_f(a)}" data-e="${z>=1440?'23:59':_f(z)}">⬜ ${_f(a)}〜${z>=1440?'24:00':_f(z)}（${_tlFmtH(z-a)}）</button>`).join('')
        : `<span class="tl-chip" style="border-color:#4ade8066">✨ すべての時間を記録しました！</span>`);

  document.getElementById('tl-summary').innerHTML = `
    <div class="tl-sum-row">
      <div class="tl-sum-box tl-fixed"><div class="tl-sum-val">${_tlFmtH(fixed)}</div><div class="tl-sum-lbl">拘束時間</div></div>
      <div class="tl-sum-box tl-free"><div class="tl-sum-val">${_tlFmtH(disposable)}</div><div class="tl-sum-lbl">可処分時間</div></div>
    </div>
    <div class="tl-break-label">可処分時間の使い方</div>
    <div class="tl-break">${freeBreak || '<span class="tl-chip tl-chip-empty">まだ記録がありません</span>'}</div>
    <div class="tl-break-label">⬜ 未記録の時間帯（タップすると妖精が推測してくれる）</div>
    <div class="tl-break" id="tl-gaps">${gapsHtml}</div>
    ${blocks.length && gaps.length ? `<button class="tl-wiz-btn" id="tl-wiz-btn">🌙 1分まとめ ── 空白をサクッと埋める</button>` : ''}`;

  // ギャップをタップ → 妖精の推測サジェスト（フォームにも時刻をプリセット）
  document.getElementById('tl-gaps').querySelectorAll('.tl-gap').forEach(btn => {
    btn.addEventListener('click', () => {
      _tlSetTime('tl-sh','tl-sm', btn.dataset.s);
      _tlSetTime('tl-eh','tl-em', btn.dataset.e);
      showGapSuggest(_tlToMin(btn.dataset.s), btn.dataset.e === '23:59' ? 1440 : _tlToMin(btn.dataset.e));
    });
  });
  document.getElementById('tl-wiz-btn')?.addEventListener('click', startGapWizard);
  if (typeof renderPunchBar === 'function') renderPunchBar();

  // その日の学習インサイト＋実り（旧レビュー「日」モードから統合）
  const insEl = document.getElementById('tl-day-insights');
  if (insEl) {
    let ins = '';
    try {
      const an1 = (typeof analyzeDays === 'function') ? analyzeDays([new Date(tlAnchor)]) : null;
      const hm = an1 && an1.days[0] && an1.days[0].det ? an1.days[0].det.hourMins : null;
      if (hm && Object.keys(hm).length) {
        const ent = Object.entries(hm).map(([h, m]) => [parseInt(h), m]).filter(([, m]) => m > 0).sort((a, b) => a[0] - b[0]);
        if (ent.length) {
          const peak = ent.reduce((b, e) => e[1] > b[1] ? e : b, ent[0]);
          const slotName = h => (h >= 5 && h < 11) ? '朝' : (h >= 11 && h < 17) ? '昼' : (h >= 17 && h < 22) ? '夕方' : '夜';
          ins += `<div class="tl-break-label">🎯 この日の学習</div>
            <div class="tl-ins-row">最も集中した時間帯 <b>${peak[0]}時台（${slotName(peak[0])}）・${peak[1]}分</b>
              ／ 学習の幅 <b>${ent[0][0]}時〜${ent[ent.length - 1][0] + 1}時</b></div>`;
        }
      }
    } catch (e) {}
    try {
      if (typeof buildFruitsSectionHTML === 'function') {
        const fr = buildFruitsSectionHTML([new Date(tlAnchor)]);
        if (fr) ins += fr.replace('🍎 この期間の実り（学びのことば）', '🍎 この日の実り（学びのことば）');
      }
    } catch (e) {}
    insEl.innerHTML = ins;
  }

  // 一覧
  const list = document.getElementById('tl-list');
  list.innerHTML = blocks.length
    ? blocks.map((b,i) => { const c=_tlCat(b.cat);
        return `<div class="tl-row${_tlEditIdx===i?' editing':''}">
          <span class="tl-row-dot" style="background:${c.color}"></span>
          <span class="tl-row-cat">${c.emoji} ${c.name}${b.auto?'<span class="tl-auto">自動</span>':''}</span>
          <span class="tl-row-time">${b.start}〜${b.end}（${_tlFmtH(_tlDur(b.start,b.end))}）</span>
          <button class="tl-row-edit" data-idx="${i}">✎</button>
          <button class="tl-row-del" data-idx="${i}">×</button>
        </div>`; }).join('')
    : '';
  list.querySelectorAll('.tl-row-edit').forEach(btn =>
    btn.addEventListener('click', () => startEditBlock(parseInt(btn.dataset.idx))));
  list.querySelectorAll('.tl-row-del').forEach(btn =>
    btn.addEventListener('click', () => deleteTimelogBlock(parseInt(btn.dataset.idx))));

  renderTemplates();
}

// 既存ブロックを編集フォームに読み込む
function startEditBlock(i) {
  const b = _tlBlocks()[i];
  if (!b) return;
  _tlEditIdx = i;
  document.getElementById('tl-cat').value = b.cat;
  _tlSetTime('tl-sh','tl-sm', b.start);
  _tlSetTime('tl-eh','tl-em', b.end);
  document.getElementById('tl-add-btn').textContent = '更新';
  renderTimelog();
}

// ── テンプレート ──────────────────────────────────────
function loadDayTemplates() { try { return JSON.parse(localStorage.getItem('gq_day_templates') || '[]'); } catch { return []; } }
function saveDayTemplates() { safeSetItem('gq_day_templates', JSON.stringify(dayTemplates)); }
let dayTemplates = loadDayTemplates();

function renderTemplates() {
  const wrap = document.getElementById('tl-tpl-chips');
  if (!wrap) return;
  wrap.innerHTML = dayTemplates.length
    ? dayTemplates.map((t,i) => `<span class="tl-tpl-chip">
        <button class="tl-tpl-apply" data-i="${i}">${escHtml(t.name)}</button>
        <button class="tl-tpl-del" data-i="${i}" title="削除">×</button></span>`).join('')
    : `<span class="tl-chip tl-chip-empty">保存済みなし</span>`;
  wrap.querySelectorAll('.tl-tpl-apply').forEach(b => b.addEventListener('click', () => applyTemplate(parseInt(b.dataset.i))));
  wrap.querySelectorAll('.tl-tpl-del').forEach(b => b.addEventListener('click', () => {
    if (confirm(`テンプレ「${dayTemplates[b.dataset.i]?.name}」を削除しますか？`)) {
      dayTemplates.splice(parseInt(b.dataset.i), 1); saveDayTemplates(); renderTemplates();
    }
  }));
}

function saveCurrentAsTemplate() {
  const blocks = _tlBlocks();
  if (!blocks.length) { alert('この日にはまだ記録がありません'); return; }
  const name = prompt('テンプレ名を入力（例：平日／休日）', '平日');
  if (!name || !name.trim()) return;
  dayTemplates.push({ name: name.trim(), blocks: blocks.map(b => ({ cat:b.cat, start:b.start, end:b.end })) });
  saveDayTemplates();
  renderTemplates();
}

function applyTemplate(i) {
  const t = dayTemplates[i]; if (!t) return;
  const key = _ltDateKey(tlAnchor);
  if ((dayLog[key]||[]).length && !confirm(`「${t.name}」を適用します。\nこの日の今の記録は置き換わります。`)) return;
  dayLog[key] = t.blocks.map(b => ({ ...b }));
  saveDayLog();
  _tlEditIdx = null;
  document.getElementById('tl-add-btn').textContent = '追加';
  renderTimelog();
}

function addTimelogBlock() {
  const cat = document.getElementById('tl-cat').value;
  const start = _tlGetTime('tl-sh','tl-sm');
  const end   = _tlGetTime('tl-eh','tl-em');
  if (start === end) { alert('開始と終了が同じ時刻です'); return; }
  const key = _ltDateKey(tlAnchor);
  if (!dayLog[key]) dayLog[key] = [];
  if (_tlEditIdx != null) {
    // 編集モード：該当ブロックを更新
    const sorted = _tlBlocks();
    const target = sorted[_tlEditIdx];
    const ri = target ? dayLog[key].findIndex(x => x === target ||
      (x.cat===target.cat && x.start===target.start && x.end===target.end)) : -1;
    if (ri >= 0) dayLog[key][ri] = { cat, start, end };
    else dayLog[key].push({ cat, start, end });
    _tlEditIdx = null;
    document.getElementById('tl-add-btn').textContent = '追加';
  } else {
    dayLog[key].push({ cat, start, end });
  }
  saveDayLog();
  renderTimelog();
}

function deleteTimelogBlock(idx) {
  const key = _ltDateKey(tlAnchor);
  const blocks = _tlBlocks();       // ソート済み
  const target = blocks[idx];
  if (!target || !dayLog[key]) return;
  const realIdx = dayLog[key].findIndex(b => b === target ||
    (b.cat===target.cat && b.start===target.start && b.end===target.end));
  if (realIdx >= 0) { dayLog[key].splice(realIdx, 1); saveDayLog(); renderTimelog(); }
}


// レビューの日別バーをタップ → その日のタイムログへ（委譲）
document.getElementById('review-body')?.addEventListener('click', e => {
  const bar = e.target.closest && e.target.closest('.rv-day-bar');
  if (!bar || !bar.dataset.dk) return;
  Overlay.close('review-overlay');
  openTimelogModal(bar.dataset.dk);
});
document.getElementById('tl-add-btn')?.addEventListener('click', addTimelogBlock);
document.getElementById('tl-tpl-save')?.addEventListener('click', saveCurrentAsTemplate);
// タイムバー：ホバー/タップ ツールチップ ＋ ドラッグで時間調整 ＋ D&D追加
(function(){
  const tl = document.getElementById('tl-timeline');
  if (!tl) return;
  const f = m => `${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  const xToMin = clientX => {
    const r = tl.getBoundingClientRect();
    if (!r.width) return null;
    let m = Math.round((clientX - r.left) / r.width * 1440 / 5) * 5; // 5分スナップ
    return Math.max(0, Math.min(1440, m));
  };
  const showTip = (text, clientX) => {
    const tip = document.getElementById('tl-tip'); if (!tip) return;
    tip.textContent = text; tip.hidden = false;
    const r = tl.getBoundingClientRect();
    tip.style.left = Math.min(Math.max(clientX - r.left, 40), r.width - 40) + 'px';
  };
  const hideTip = () => { const tip = document.getElementById('tl-tip'); if (tip) tip.hidden = true; };

  let drag = null;   // { block, mode:'start'|'end'|'move', grab, origS, origE }
  let _tipTimer = null;
  const EDGE = 18;   // 端つかみ判定（分）

  tl.addEventListener('pointerdown', e => {
    const onBlock = e.target && e.target.getAttribute && e.target.getAttribute('data-info') != null;
    const min = xToMin(e.clientX);
    if (!onBlock || min == null) { hideTip(); return; }

    // 掴んだ位置を含む“日跨ぎでない”ブロックを探す
    const key = _ltDateKey(tlAnchor);
    const target = (dayLog[key] || []).find(b => {
      const s = _tlToMin(b.start), en = _tlToMin(b.end);
      return en > s && min >= s && min <= en;
    });
    if (!target) {  // 日跨ぎ等はドラッグ不可 → ツールチップだけ
      showTip(e.target.getAttribute('data-info'), e.clientX);
      clearTimeout(_tipTimer); _tipTimer = setTimeout(hideTip, 2500);
      return;
    }
    const s = _tlToMin(target.start), en = _tlToMin(target.end);
    const mode = (min - s <= EDGE) ? 'start' : (en - min <= EDGE) ? 'end' : 'move';
    drag = { block: target, mode, grab: min, origS: s, origE: en };
    tl.classList.add('tl-dragging');
    tl.setPointerCapture?.(e.pointerId);
    showTip(`${target.start}〜${target.end}`, e.clientX);
    e.preventDefault();
  });

  tl.addEventListener('pointermove', e => {
    if (drag) {
      const min = xToMin(e.clientX); if (min == null) return;
      const { block, mode, grab, origS, origE } = drag;
      if (mode === 'start') {
        block.start = f(Math.max(0, Math.min(min, origE - 5)));
      } else if (mode === 'end') {
        block.end = f(Math.min(1439, Math.max(min, origS + 5)));
      } else {
        const dur = origE - origS;
        let ns = Math.max(0, Math.min(1440 - dur, origS + (min - grab)));
        block.start = f(ns); block.end = f(ns + dur);
      }
      renderTimelog();
      showTip(`${block.start}〜${block.end}`, e.clientX);
      return;
    }
    // 通常ホバー：ジャンル＋時間
    const info = e.target && e.target.getAttribute && e.target.getAttribute('data-info');
    if (info) showTip(info, e.clientX); else hideTip();
  });

  const endDrag = () => { if (!drag) return; drag = null; tl.classList.remove('tl-dragging'); saveDayLog(); renderTimelog(); };
  tl.addEventListener('pointerup', endDrag);
  tl.addEventListener('pointercancel', endDrag);
  tl.addEventListener('pointerleave', () => { if (!drag) hideTip(); });

  // パレットからのドラッグ＆ドロップで追加
  tl.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect='copy'; });
  tl.addEventListener('drop', e => {
    e.preventDefault();
    const cat = e.dataTransfer.getData('text/cat'); if (!cat) return;
    const min = xToMin(e.clientX); if (min == null) return;
    const m = Math.max(0, Math.min(1410, Math.round(min/30)*30));
    const key = _ltDateKey(tlAnchor);
    if (!dayLog[key]) dayLog[key] = [];
    dayLog[key].push({ cat, start: f(m), end: f(m+60) });
    saveDayLog();
    renderTimelog();
  });
})();

// ═══════════════════════════════════════════════════════
//  TIMELOG 入力革命
//  A. 打刻（いまからボタン） B. 妖精の推測（すき間タップ）
//  C. ルーチン自動入力      D. 1分まとめウィザード
// ═══════════════════════════════════════════════════════
const _tlF = m => `${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;

function _tlPushBlock(key, b) {
  if (!dayLog[key]) dayLog[key] = [];
  dayLog[key].push(b);
  saveDayLog();
}

// 1日のどの分が埋まっているかのマップと、空き時間帯のリスト
function _tlCoveredMap(blocks) {
  const covered = new Array(1440).fill(false);
  (blocks || []).forEach(b => {
    const s = _tlToMin(b.start), e = _tlToMin(b.end);
    const segs = e > s ? [[s, e]] : [[s, 1440], [0, e]];
    segs.forEach(([a, z]) => { for (let i = a; i < z; i++) covered[i] = true; });
  });
  return covered;
}
function _tlFindGaps(blocks, minLen) {
  const covered = _tlCoveredMap(blocks);
  const gaps = []; let i = 0;
  while (i < 1440) {
    if (!covered[i]) {
      let j = i; while (j < 1440 && !covered[j]) j++;
      if (j - i >= (minLen || 1)) gaps.push([i, j]);
      i = j;
    } else i++;
  }
  return gaps;
}

// ── A. 打刻：タップした瞬間から記録。次のタップで自動的に閉じる ──
let tlPunch = (() => { try { return JSON.parse(localStorage.getItem('gq_tl_punch') || 'null'); } catch { return null; } })();
function _savePunch() {
  if (tlPunch) safeSetItem('gq_tl_punch', JSON.stringify(tlPunch));
  else localStorage.removeItem('gq_tl_punch');
}

// 日をまたいで放置された打刻は、その日の終わり（24時）で自動的に締める
function resolveStalePunch() {
  if (!tlPunch) return;
  if (tlPunch.dateKey !== todayKey()) {
    if (tlPunch.start !== '00:00') {
      _tlPushBlock(tlPunch.dateKey, { cat: tlPunch.cat, start: tlPunch.start, end: '00:00', punch: true });
    }
    tlPunch = null; _savePunch();
  }
}

// 学習セッションが始まったら、開いている打刻をその時点で締める
function closePunchAt(min) {
  resolveStalePunch();
  if (!tlPunch) return;
  const s = _tlToMin(tlPunch.start);
  if (min > s) _tlPushBlock(tlPunch.dateKey, { cat: tlPunch.cat, start: tlPunch.start, end: _tlF(min), punch: true });
  tlPunch = null; _savePunch();
  if ((document.getElementById('review-overlay')?.classList.contains('open') && rvPeriod === 'day')) renderPunchBar();
}

function punchTap(catId) {
  resolveStalePunch();
  const now = new Date();
  const nowF = _tlF(now.getHours() * 60 + now.getMinutes());
  if (tlPunch) {
    const same = tlPunch.cat === catId;
    if (tlPunch.start !== nowF) {   // 0分ブロックは捨てる
      _tlPushBlock(tlPunch.dateKey, { cat: tlPunch.cat, start: tlPunch.start, end: nowF, punch: true });
    }
    tlPunch = same ? null : { cat: catId, dateKey: todayKey(), start: nowF };
  } else {
    tlPunch = { cat: catId, dateKey: todayKey(), start: nowF };
  }
  _savePunch();
  renderPunchBar();
  if ((document.getElementById('review-overlay')?.classList.contains('open') && rvPeriod === 'day')) renderTimelog();
}

// ── 今日の未記録バッジ（ホームに常時表示）──────────────────
//
// 未記録を埋める仕組み（妖精の推測・ワンタップ確定・1分まとめ）は既にある。
// だが入口が「週次レビュー → 日タブ → 未記録の時間帯」と4階層深く、
// 実データでも週次レビューは13回スキップ・保存0回で、到達されていなかった。
// 機能を足すのではなく、既にあるものへの入口をホームに1つ出す。
//
// 置き場所は「STARTのすぐ下（タイマーカードの中）」。
//   ・#layer-today-always に置くと画面から1539px下＝2画面ぶん下で、
//     常時表示なのに一度も目に入らなかった（実測して置き場所を変えた）
//   ・ジャンルやタイマーの「上」に置くと START が下へ沈む。
//     小さい画面で START が画面外に出た過去がある（guild-181）のでそこは避ける
//   → STARTの位置を1pxも動かさず、同じ画面に入る場所がここだけだった
function renderUnloggedBadge() {
  const anchor = document.querySelector('#timer-card .timer-btns');
  const holder = anchor && anchor.parentElement;
  if (!holder) return;
  let el = document.getElementById('tl-unlogged-badge');

  // 解放前・記録が1件も無い日は出さない（何もしていない人を急かさない）
  const unlocked = (typeof featUnlocks !== 'undefined') && featUnlocks.has('timelog');
  const now = new Date();
  const key = dkey(now);
  const blocks = (dayLog[key] || []).slice();
  // 睡眠ルーティン（毎日自動で入る）だけの日は「まだ何も記録していない日」として扱う。
  // タイマーの記録も auto:true なので、auto ではなく routine で見分ける
  const hasOwn = blocks.some(b => !b.routine);
  if (!unlocked || !hasOwn) { if (el) el.remove(); return; }

  // 今日ぶんの空白を「今の時刻まで」合計する（まだ来ていない時間は未記録ではない）。
  // 15分未満の細切れは無視。追いかけても意味がない
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const gaps = _tlFindGaps(blocks.sort((a,b) => _tlToMin(a.start) - _tlToMin(b.start)), 15)
    .map(([a, z]) => [a, Math.min(z, nowMin)])
    .filter(([a, z]) => z - a >= 15);
  const total = gaps.reduce((s, [a, z]) => s + (z - a), 0);
  if (!total) { if (el) el.remove(); return; }

  if (!el) {
    el = document.createElement('button');
    el.id = 'tl-unlogged-badge';
    el.className = 'tl-unlogged-badge';
    anchor.insertAdjacentElement('afterend', el);   // START のすぐ下
  }
  el.innerHTML = `<span class="tub-mark">⬜</span>` +
    `<span class="tub-text">今日の未記録 <b>${_tlFmtH(total)}</b></span>` +
    `<span class="tub-go">記録する ›</span>`;
  el.onclick = () => {
    openTimelogModal(key);
    // 開いたら、いちばん長い空白の推測を先に出しておく（探させない）
    const biggest = gaps.slice().sort((a, b) => (b[1]-b[0]) - (a[1]-a[0]))[0];
    if (biggest) setTimeout(() => {
      try {
        _tlSetTime('tl-sh','tl-sm', _tlF(biggest[0]));
        _tlSetTime('tl-eh','tl-em', biggest[1] >= 1440 ? '23:59' : _tlF(biggest[1]));
        showGapSuggest(biggest[0], biggest[1]);
      } catch (e) {}
    }, 500);
  };
}

function renderPunchBar() {
  renderUnloggedBadge();
  const card   = document.getElementById('punch-card');
  const chips  = document.getElementById('tl-punch-chips');
  const status = document.getElementById('tl-punch-status');
  if (!card || !chips || !status) return;
  // タイムログ機能が解放されるまではカードごと隠す（段階的開放と歩調を合わせる）
  if (typeof featUnlocks !== 'undefined' && !featUnlocks.has('timelog')) {
    card.style.display = 'none';
    window.HomeTabs?.refresh();
    return;
  }
  card.style.display = '';
  resolveStalePunch();
  // 学習は打刻に出さない（ポモドーロ完了で自動記録されるため）
  chips.innerHTML = TIMELOG_CATS.filter(c => c.id !== 'study').map(c => {
    const on = tlPunch && tlPunch.cat === c.id;
    return `<button class="tl-punch-chip${on ? ' on' : ''}" data-cat="${c.id}"
      style="border-color:${c.color}88${on ? `;background:${c.color}26` : ''}">${on ? '⏺ ' : ''}${c.emoji}${c.name}</button>`;
  }).join('');
  chips.querySelectorAll('.tl-punch-chip').forEach(b =>
    b.addEventListener('click', () => punchTap(b.dataset.cat)));
  if (tlPunch) {
    const c = _tlCat(tlPunch.cat);
    status.innerHTML = `<span class="tl-punch-live"></span>${c.emoji} ${c.name} <b>${tlPunch.start}〜</b> 記録中（同じボタンで終了・別のボタンで切替）`;
  } else {
    status.textContent = '⏱ いまから何する？ タップした瞬間から記録が始まるよ';
  }
  window.HomeTabs?.refresh();
}

// ── C. ルーチン：毎日くり返す予定は一度だけ設定 ──────────
let tlRoutine     = (() => { try { return JSON.parse(localStorage.getItem('gq_tl_routine') || '[]'); } catch { return []; } })();
let tlRoutineDays = (() => { try { return JSON.parse(localStorage.getItem('gq_tl_routine_days') || '{}'); } catch { return {}; } })();
function _saveRoutine() { safeSetItem('gq_tl_routine', JSON.stringify(tlRoutine)); }
function _saveRoutineDays() {
  const keys = Object.keys(tlRoutineDays).sort();
  while (keys.length > 60) delete tlRoutineDays[keys.shift()];
  safeSetItem('gq_tl_routine_days', JSON.stringify(tlRoutineDays));
}

// 今日の分のルーチンを「まだ何も無い時間帯」にだけ流し込む（1日1回）
function applyRoutineToday() {
  if (!tlRoutine.length) return;
  const key = todayKey();
  if (tlRoutineDays[key]) return;
  tlRoutineDays[key] = true; _saveRoutineDays();
  const dow = new Date().getDay();
  const rules = tlRoutine.filter(r => (r.days || []).includes(dow));
  if (!rules.length) return;
  const covered = _tlCoveredMap(dayLog[key]);
  let added = false;
  rules.forEach(r => {
    const s = _tlToMin(r.start), e = _tlToMin(r.end);
    const ranges = e > s ? [[s, e]] : [[s, 1440], [0, e]];
    ranges.forEach(([a, z]) => {
      let i = a;
      while (i < z) {
        if (!covered[i]) {
          let j = i; while (j < z && !covered[j]) j++;
          if (j - i >= 10) {   // 10分未満の切れ端は入れない
            _tlPushBlock(key, { cat: r.cat, start: _tlF(i), end: j >= 1440 ? '00:00' : _tlF(j), auto: true, routine: true });
            added = true;
          }
          for (let k2 = i; k2 < j; k2++) covered[k2] = true;
          i = j;
        } else i++;
      }
    });
  });
  if (added && (document.getElementById('review-overlay')?.classList.contains('open') && rvPeriod === 'day')) renderTimelog();
}

const _RT_DOW = ['日', '月', '火', '水', '木', '金', '土'];
let _rtDays = [0, 1, 2, 3, 4, 5, 6];   // 追加フォームの曜日選択（初期値：毎日）

function renderRoutine() {
  const list = document.getElementById('tl-rt-list');
  if (!list) return;
  list.innerHTML = tlRoutine.length
    ? tlRoutine.map((r, i) => {
        const c = _tlCat(r.cat);
        const dl = (r.days || []).length === 7 ? '毎日' : (r.days || []).slice().sort().map(d => _RT_DOW[d]).join('');
        return `<div class="tl-rt-row">
          <span class="tl-row-dot" style="background:${c.color}"></span>
          <span class="tl-rt-name">${c.emoji} ${c.name}</span>
          <span class="tl-rt-time">${r.start}〜${r.end}</span>
          <span class="tl-rt-dows">${dl}</span>
          <button class="tl-row-del" data-i="${i}">×</button>
        </div>`;
      }).join('')
    : `<span class="tl-chip tl-chip-empty">まだルーチンがありません（例：😴 睡眠 23:00〜07:00 毎日）</span>`;
  list.querySelectorAll('.tl-row-del').forEach(b => b.addEventListener('click', () => {
    tlRoutine.splice(parseInt(b.dataset.i), 1); _saveRoutine(); renderRoutine();
  }));
  const sum = document.getElementById('tl-rt-summary');
  if (sum) sum.textContent = tlRoutine.length ? `${tlRoutine.length}件 登録中` : '';
}

function addRoutineRule() {
  const cat   = document.getElementById('tl-rt-cat').value;
  const start = _tlGetTime('tl-rt-sh', 'tl-rt-sm');
  const end   = _tlGetTime('tl-rt-eh', 'tl-rt-em');
  if (start === end) { alert('開始と終了が同じ時刻です'); return; }
  if (!_rtDays.length) { alert('曜日を1つ以上選んでください'); return; }
  tlRoutine.push({ cat, start, end, days: [..._rtDays].sort() });
  _saveRoutine();
  delete tlRoutineDays[todayKey()];   // 今日にも即反映
  applyRoutineToday();
  renderRoutine();
  renderTimelog();
}

// ルーチンUIの初期化（タイムログを初めて開いたときに一度だけ）
let _tlExtraInited = false;
function initTimelogExtras() {
  if (_tlExtraInited) return;
  _tlExtraInited = true;
  const sel = document.getElementById('tl-rt-cat');
  if (sel) {
    sel.innerHTML = TIMELOG_CATS.map(c => `<option value="${c.id}">${c.emoji} ${c.name}</option>`).join('');
    sel.value = 'sleep';
  }
  const hOpts = Array.from({length: 24}, (_, h) => `<option value="${h}">${String(h).padStart(2,'0')}</option>`).join('');
  const mOpts = Array.from({length: 12}, (_, k) => { const m = k*5; return `<option value="${m}">${String(m).padStart(2,'0')}</option>`; }).join('');
  ['tl-rt-sh', 'tl-rt-eh'].forEach(id => { const e = document.getElementById(id); if (e) e.innerHTML = hOpts; });
  ['tl-rt-sm', 'tl-rt-em'].forEach(id => { const e = document.getElementById(id); if (e) e.innerHTML = mOpts; });
  _tlSetTime('tl-rt-sh', 'tl-rt-sm', '23:00');
  _tlSetTime('tl-rt-eh', 'tl-rt-em', '07:00');
  const dwrap = document.getElementById('tl-rt-days');
  if (dwrap) {
    dwrap.innerHTML = [1, 2, 3, 4, 5, 6, 0].map(d =>
      `<button class="tl-rt-day${_rtDays.includes(d) ? ' on' : ''}" data-d="${d}">${_RT_DOW[d]}</button>`).join('');
    dwrap.querySelectorAll('.tl-rt-day').forEach(b => b.addEventListener('click', () => {
      const d = parseInt(b.dataset.d);
      if (_rtDays.includes(d)) _rtDays = _rtDays.filter(x => x !== d); else _rtDays.push(d);
      b.classList.toggle('on', _rtDays.includes(d));
    }));
  }
  document.getElementById('tl-rt-add')?.addEventListener('click', addRoutineRule);
  document.getElementById('tl-rt-toggle')?.addEventListener('click', () => {
    const box = document.getElementById('tl-rt-box');
    if (box) box.style.display = box.style.display === 'none' ? '' : 'none';
  });
}

// ── B. 妖精の推測：過去の癖から「この時間いつも何してる？」を当てる ──
// 空白の時間帯に「いつも何をしているか」を過去28日から推測する。
//
// ⚠️ ヨージの実データ221件で測った結果（2026-09-08）:
//   1位が当たる確率は 44%。とくに15〜60分の短い空白は 24% しか当たらない。
//   しかも短い空白が全体の6割を占める。
//   重み付けを工夫しても 43%→44% でほぼ変わらなかった＝**情報が足りない**。
//   一方、候補の数を増やすと素直に効く:
//        3個 → 70%（短い空白62%） / 5個 → 85%（短い空白80%）
//   なので「賢く当てる」より「候補を1つ増やして外れを減らす」ほうが正しい。
//
// 重み付け: ①中央1点ではなく範囲の重なり分数 ②同じ曜日を重く ③最近の日を重く
function guessCatsForRange(s, e) {
  const mid = Math.floor((s + e) / 2);
  const today = new Date();
  const tally = {};
  for (let back = 1; back <= 28; back++) {
    const d = new Date(); d.setDate(d.getDate() - back);
    const blocks = dayLog[dkey(d)];
    if (!blocks || !blocks.length) continue;
    const recency = back <= 7 ? 1 : (back <= 14 ? 0.6 : 0.35);
    const sameDow = d.getDay() === today.getDay();
    const sameKind = (d.getDay() === 0 || d.getDay() === 6) === (today.getDay() === 0 || today.getDay() === 6);
    const dowW = sameDow ? 1.6 : (sameKind ? 1.2 : 1);
    for (const b of blocks) {
      const bs = _tlToMin(b.start), be = _tlToMin(b.end);
      const segs = be > bs ? [[bs, be]] : [[bs, 1440], [0, be]];
      // 空白と重なっている分数で数える（1点で見ると長い空白がほぼ当たらない）
      let ov = 0;
      segs.forEach(([a, z]) => { ov += Math.max(0, Math.min(e, z) - Math.max(s, a)); });
      if (ov > 0) tally[b.cat] = (tally[b.cat] || 0) + ov * recency * dowW;
    }
  }
  const sum = Object.values(tally).reduce((a, b) => a + b, 0);
  const hist = Object.entries(tally)
    .filter(([, v]) => sum > 0 && v >= sum * 0.12)     // ノイズを落とす
    .sort((a, b) => b[1] - a[1]).map(([c]) => c);
  // 履歴が足りないときは時間帯の常識で推測
  const h = mid / 60;
  const dow = new Date().getDay();
  const heur = [];
  if (h >= 22 || h < 7) heur.push('sleep');
  if ((h >= 11.5 && h < 13.5) || (h >= 18 && h < 20.5)) heur.push('meal');
  if (h >= 9 && h < 18 && dow >= 1 && dow <= 5) heur.push('work');
  if ((h >= 7 && h < 9) || (h >= 17.5 && h < 19)) heur.push('commute');
  heur.push('rest', 'hobby', 'chore');
  const seen = new Set(); const out = [];
  [...hist, ...heur].forEach(c => { if (!seen.has(c) && TIMELOG_CATS.some(x => x.id === c)) { seen.add(c); out.push(c); } });
  // 3個→5個。実データで 70%→85%（短い空白は 62%→80%）に上がる。
  // 外れても「…ほかから選ぶ」があるので、増やす副作用は画面が少し混むだけ
  return out.slice(0, 5);
}

// ── 取り消し（Undo）────────────────────────────────────
// ワンタップで即確定にしたぶん、押し間違えたときの逃げ道が要る。
// 追加したブロックの「参照そのもの」を覚えておき、それを配列から取り除く。
// 時刻や種類が同じ別ブロックを巻き添えにしないため、値の一致では消さない。
let _tlUndo = null;        // { key, block, timer }

function _tlShowUndo(cat, s, e) {
  const box = document.getElementById('tl-suggest');
  if (!box) return;
  const c = _tlCat(cat);
  const range = `${_tlF(s)}〜${e >= 1440 ? '24:00' : _tlF(e)}`;
  box.innerHTML = `<div class="tl-sug tl-sug-undo">
    <div class="tl-sug-msg">✓ ${c.emoji}${c.name} <b>${range}</b> を記録したよ</div>
    <button class="tl-sug-alt" id="tl-undo-btn">↩ 取り消す</button>
  </div>`;
  document.getElementById('tl-undo-btn').addEventListener('click', undoLastGapBlock);
  clearTimeout(_tlUndo && _tlUndo.timer);
  const t = setTimeout(() => {
    _tlUndo = null;
    if (box.querySelector('.tl-sug-undo')) box.innerHTML = '';
  }, 7000);
  if (_tlUndo) _tlUndo.timer = t;
}

function undoLastGapBlock() {
  if (!_tlUndo) return;
  const { key, block } = _tlUndo;
  const arr = dayLog[key];
  if (arr) {
    const i = arr.indexOf(block);         // 参照で探す（同じ内容の別ブロックを消さない）
    if (i >= 0) { arr.splice(i, 1); saveDayLog(); }
  }
  clearTimeout(_tlUndo.timer);
  _tlUndo = null;
  const box = document.getElementById('tl-suggest');
  if (box) box.innerHTML = `<div class="tl-sug tl-sug-undo">
    <div class="tl-sug-msg">↩ 取り消しました。もう一度えらべるよ</div></div>`;
  setTimeout(() => { const b = document.getElementById('tl-suggest');
    if (b && b.querySelector('.tl-sug-undo')) b.innerHTML = ''; }, 2600);
  renderTimelog();
}

function addGapBlock(cat, s, e) {
  const key = _ltDateKey(tlAnchor);
  const block = { cat, start: _tlF(s), end: e >= 1440 ? '00:00' : _tlF(e) };
  _tlPushBlock(key, block);
  _tlUndo = { key, block, timer: null };
  renderTimelog();          // 先に描き直す（この中で tl-suggest が空になる）
  _tlShowUndo(cat, s, e);   // そのあとに取り消し行を出す
}

function showGapSuggest(s, e) {
  const box = document.getElementById('tl-suggest');
  if (!box) return;
  const tops = guessCatsForRange(s, e);
  const main = _tlCat(tops[0]);
  const range = `${_tlF(s)}〜${e >= 1440 ? '24:00' : _tlF(e)}`;
  // 上位3つに無いカテゴリを選びたいとき、以前はパレットからのドラッグしか
  // 道が無かった。ドラッグはスマホでは動かない（タッチから dragstart が出ない）ので
  // 「反応しない」と映る（2026-09-08 ヨージ報告）。ここに全カテゴリの逃げ道を置く。
  const others = TIMELOG_CATS.filter(c => !tops.includes(c.id));
  box.innerHTML = `<div class="tl-sug">
    <div class="tl-sug-msg">🧚 ${range}…… いつもは <b>${main.emoji}${main.name}</b> の時間かな？</div>
    <div class="tl-sug-actions">
      <button class="tl-sug-main" data-cat="${main.id}" style="border-color:${main.color}">${main.emoji} ${main.name}で記録</button>
      ${tops.slice(1).map(id => { const c = _tlCat(id); return `<button class="tl-sug-alt" data-cat="${c.id}" style="border-color:${c.color}66">${c.emoji}${c.name}</button>`; }).join('')}
      ${others.length ? `<button class="tl-sug-alt tl-sug-more" id="tl-sug-more">…ほかから選ぶ</button>` : ''}
      <button class="tl-sug-close">✕</button>
    </div>
    <div class="tl-sug-others" id="tl-sug-others" style="display:none">
      ${others.map(c => `<button class="tl-sug-alt" data-cat="${c.id}" style="border-color:${c.color}66">${c.emoji}${c.name}</button>`).join('')}
    </div>
  </div>`;
  const bind = () => box.querySelectorAll('[data-cat]').forEach(b => {
    b.onclick = () => addGapBlock(b.dataset.cat, s, e);
  });
  bind();
  document.getElementById('tl-sug-more')?.addEventListener('click', () => {
    const o = document.getElementById('tl-sug-others');
    if (o) { o.style.display = ''; document.getElementById('tl-sug-more').style.display = 'none'; }
  });
  box.querySelector('.tl-sug-close').addEventListener('click', () => { box.innerHTML = ''; });
}

// ── D. 1分まとめウィザード：空白を順番にサクサク埋める ──
let _tlWiz = null;
function startGapWizard() {
  const gaps = _tlFindGaps(_tlBlocks(), 15).slice(0, 8);
  if (!gaps.length) return;
  _tlWiz = { gaps, i: 0, added: 0 };
  renderWizStep();
}
function renderWizStep() {
  const box = document.getElementById('tl-suggest');
  if (!box || !_tlWiz) return;
  if (_tlWiz.i >= _tlWiz.gaps.length) {
    box.innerHTML = `<div class="tl-sug tl-sug-done">✨ おつかれさま！ ${_tlWiz.added}個の空白が色づいたよ</div>`;
    _tlWiz = null;
    setTimeout(() => { if (box.querySelector('.tl-sug-done')) box.innerHTML = ''; }, 3500);
    return;
  }
  const [s, e] = _tlWiz.gaps[_tlWiz.i];
  const tops = guessCatsForRange(s, e);
  const range = `${_tlF(s)}〜${e >= 1440 ? '24:00' : _tlF(e)}（${_tlFmtH(e - s)}）`;
  box.innerHTML = `<div class="tl-sug">
    <div class="tl-sug-msg">🌙 1分まとめ <b>${_tlWiz.i + 1} / ${_tlWiz.gaps.length}</b> ── ${range} は何してた？</div>
    <div class="tl-sug-actions">
      ${tops.map((id, k) => { const c = _tlCat(id); return `<button class="${k === 0 ? 'tl-sug-main' : 'tl-sug-alt'}" data-cat="${c.id}" style="border-color:${c.color}${k === 0 ? '' : '66'}">${c.emoji}${c.name}</button>`; }).join('')}
    </div>
    <div class="tl-sug-actions">
      ${TIMELOG_CATS.filter(c => !tops.includes(c.id)).map(c => `<button class="tl-sug-mini" data-cat="${c.id}" title="${c.name}">${c.emoji}</button>`).join('')}
      <button class="tl-sug-skip">スキップ</button>
      <button class="tl-sug-close">やめる</button>
    </div>
  </div>`;
  box.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => {
    _tlPushBlock(_ltDateKey(tlAnchor), { cat: b.dataset.cat, start: _tlF(s), end: e >= 1440 ? '00:00' : _tlF(e) });
    _tlWiz.i++; _tlWiz.added++;
    renderTimelog();
    renderWizStep();
  }));
  box.querySelector('.tl-sug-skip').addEventListener('click', () => { _tlWiz.i++; renderWizStep(); });
  box.querySelector('.tl-sug-close').addEventListener('click', () => { _tlWiz = null; box.innerHTML = ''; });
}

// 起動時：昨日の打刻を締め、今日のルーチンを流し込み、ホームの打刻カードを描画
resolveStalePunch();
applyRoutineToday();
renderPunchBar();

// ─── LAUNCH SCREEN ────────────────────────────────
(function() {
  const container = document.getElementById('launch-particles');
  const colors = ['#06b6d4','#818cf8','#e63946','#f4a261','#4ade80'];
  for (let i = 0; i < 18; i++) {
    const d = document.createElement('div');
    d.className = 'lp-dot';
    const size = 3 + Math.random() * 5;
    d.style.cssText = [
      `width:${size}px`, `height:${size}px`,
      `left:${5 + Math.random() * 90}%`,
      `top:${20 + Math.random() * 65}%`,
      `background:${colors[i % colors.length]}`,
      `--dur:${3 + Math.random() * 4}s`,
      `--delay:${Math.random() * 2}s`,
    ].join(';');
    container.appendChild(d);
  }
  const ls = document.getElementById('launch-screen');
  let hidden = false;
  const hideLaunch = (fadeMs) => {
    if (hidden) return;
    hidden = true;
    ls.style.transitionDuration = fadeMs + 'ms';
    ls.classList.add('fade-out');
    setTimeout(() => { ls.style.display = 'none'; }, fadeMs + 50);
  };
  // 2回目以降（召喚を終えた人・記録がある人）は、読み込みが終わったらすぐ消す（毎回約3秒待たせない）。
  // 「今の一手」の挨拶は load で決まるので、load の後に消せばボタンの位置は動かない。
  // 初回は召喚（3.2秒後）につなぐため、今までどおりロゴを見せる。
  const returning = localStorage.getItem('gq_summoned') === '1' || (data.sessions || 0) > 0;
  if (returning) {
    if (document.readyState === 'complete') setTimeout(() => hideLaunch(300), 0);
    else window.addEventListener('load', () => setTimeout(() => hideLaunch(300), 0), { once: true });
  }
  setTimeout(() => hideLaunch(600), 2400);   // 画像の読み込みが遅い端末でも、最長はこれまでと同じ
})();

// ═══════════════════════════════════════════════════════
//  EQUIPMENT — MODAL UI（装備モーダル）
//  既存ヘルパ getOwnedItems / getEquippedItems / equipItem /
//  unequipItem / isEquipped / renderItemIcon を活用。
// ═══════════════════════════════════════════════════════
function renderEquipmentModal() {
  // ── 現在の装備（5スロット）─
  const slotList = document.getElementById('equipment-slot-list');
  const equipped = getEquippedItems();
  slotList.innerHTML = EQUIPPABLE_CATEGORIES.map(cat => {
    const item = equipped[cat];
    if (!item) {
      return `<div class="eq-slot">
        <div class="eq-slot-cat">${CATEGORY_LABEL[cat]}</div>
        <div class="eq-slot-info"><span class="eq-slot-empty">未装備</span></div>
      </div>`;
    }
    return `<div class="eq-slot">
      <div class="eq-slot-cat">${CATEGORY_LABEL[cat]}</div>
      <div class="eq-slot-icon">${renderItemIcon(item, 28)}</div>
      <div class="eq-slot-info">
        <div class="eq-slot-name">${item.name}
          <span class="eq-rarity-tag eq-rarity-${item.rarity}">${RARITY_LABELS[item.rarity]}</span>
        </div>
        <div class="eq-slot-meta">${item.effect.desc}</div>
      </div>
      <button class="eq-act-btn" data-unequip="${cat}">外す</button>
    </div>`;
  }).join('');

  // ── コレクション・ギャラリー（全装備をカードで表示）─
  renderEquipmentCollection();

  // ── 所持アイテム一覧 ─
  const ownedList = document.getElementById('equipment-owned-list');
  const owned = getOwnedItems();
  if (owned.length === 0) {
    ownedList.innerHTML = `<div class="eq-empty-state">
      まだ装備アイテムを持っていません。<br>
      まずはテストで <code>addItemToInventory('cap_focus')</code> を実行してください。
    </div>`;
    return;
  }
  ownedList.innerHTML = EQUIPPABLE_CATEGORIES.map(cat => {
    const items = owned.filter(it => it.category === cat);
    if (items.length === 0) return '';
    return `<div class="eq-category-group">
      <div class="eq-category-label">${CATEGORY_LABEL[cat]}</div>
      ${items.map(item => {
        const eq = isEquipped(item.id);
        return `<div class="eq-slot">
          <div class="eq-slot-icon">${renderItemIcon(item, 28)}</div>
          <div class="eq-slot-info">
            <div class="eq-slot-name">${item.name}
              <span class="eq-rarity-tag eq-rarity-${item.rarity}">${RARITY_LABELS[item.rarity]}</span>
            </div>
            <div class="eq-slot-meta">${item.effect.desc}</div>
          </div>
          ${eq
            ? '<button class="eq-act-btn equipped" disabled>装備中</button>'
            : `<button class="eq-act-btn" data-equip="${item.id}">装備する</button>`}
        </div>`;
      }).join('')}
    </div>`;
  }).join('');
}

// ── コレクション・ギャラリー描画 ──────────────────────
// 全装備（ITEM_MASTER）を「美しい統一カード」で表示。
// 未所持はシルエット＋🔒、所持は色付き、装備中はリボン表示。
function renderEquipmentCollection() {
  const grid = document.getElementById('equipment-collection-grid');
  if (!grid) return;

  // B-1：ペットはオトモン図鑑へ統合したので装備コレクションには出さない
  const equipItems = ITEM_MASTER.filter(it => it.category !== 'pet');
  const ownedCount = equipItems.filter(it => hasItem(it.id)).length;
  const total      = equipItems.length;
  const prog = document.getElementById('eq-collection-progress');
  if (prog) prog.innerHTML = `<strong>${ownedCount}</strong> / ${total} 収集`;

  // カテゴリ順 → レア度順（伝説が上）で並べると見栄えが良い
  const rarityRank = { legendary:0, epic:1, rare:2, common:3 };
  const sorted = [...equipItems].sort((a, b) => {
    const ca = EQUIPMENT_CATEGORIES.indexOf(a.category);
    const cb = EQUIPMENT_CATEGORIES.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    return rarityRank[a.rarity] - rarityRank[b.rarity];
  });

  grid.innerHTML = sorted.map(item => {
    const owned    = hasItem(item.id);
    const equipped = isEquipped(item.id);
    const cls = [
      'eq-card',
      `eq-rarity-${item.rarity}`,
      owned ? 'owned' : 'locked',
      equipped ? 'equipped' : '',
    ].join(' ');

    const ribbon = equipped ? '<span class="eq-card-ribbon">装備中</span>' : '';
    const lock   = owned ? '' : '<span class="eq-card-lock">🔒</span>';
    const art    = owned
      ? `<div class="eq-card-art">${renderItemIcon(item, 54)}</div>`
      : `<div class="eq-card-art eq-card-art-locked">${renderItemIcon(item, 54)}</div>`;
    const bond   = owned && isBondedItem(item.id) ? ' <span class="eq-bond" title="5時間以上ともに歩んだ絆">✨</span>' : '';
    const name   = owned ? item.name + bond : '？？？';
    const mem    = owned ? itemMemoryText(item.id) : '';
    const comp   = owned ? companionTimeText(item.id) : '';
    const body   = owned
      ? `<div class="eq-card-effect">◇ ${item.effect.desc}</div>
         <div class="eq-card-flavor">${item.flavorText || ''}</div>
         ${mem ? `<div class="eq-card-memory">${mem}</div>` : ''}
         ${comp ? `<div class="eq-card-companion">⏳ ${comp}</div>` : ''}`
      : `<div class="eq-card-effect eq-card-effect-locked">未発見</div>`;

    return `<div class="${cls}">
      ${ribbon}${lock}
      <div class="eq-card-cat">${CATEGORY_LABEL[item.category]}</div>
      ${art}
      <div class="eq-card-name">${name}</div>
      <span class="eq-card-rarity eq-rarity-${item.rarity}">${RARITY_LABELS[item.rarity]}</span>
      ${body}
    </div>`;
  }).join('');
}

function openEquipmentModal() {
  Overlay.open('equipment-overlay');
  renderEquipmentModal();
}
function closeEquipmentModal() {
  Overlay.close('equipment-overlay');
}

// ▼ テスト用：ランダムに未所持装備を1つ入手し、発見演出を再生
//   （確認が済んだら、このブロックと index.html のボタン1行を削除でOK）
document.getElementById('eq-test-grant-btn')?.addEventListener('click', () => {
  const item = grantRandomEquipmentItem();
  if (item) showEquipmentGetModal(item);
  else alert('🎉 全30種コンプリート！もう入手できる装備はありません。');
});

document.getElementById('equipment-close-btn').addEventListener('click', closeEquipmentModal);
document.getElementById('equipment-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('equipment-overlay')) closeEquipmentModal();
});
// 装備/外す（イベント委譲）
document.getElementById('equipment-modal-panel').addEventListener('click', e => {
  const equipBtn   = e.target.closest('[data-equip]');
  const unequipBtn = e.target.closest('[data-unequip]');
  if (equipBtn)   {
    equipItem(equipBtn.dataset.equip);
    renderEquipmentModal();
    refreshAvatarEquipmentIfOpen();
    return;
  }
  if (unequipBtn) {
    unequipItem(unequipBtn.dataset.unequip);
    renderEquipmentModal();
    refreshAvatarEquipmentIfOpen();
    return;
  }
});

// ── 装備獲得演出モーダル ─────────────────────────────
function showEquipmentGetModal(item) {
  if (!item) return;
  const panel   = document.getElementById('equipment-get-panel');

  // レア度クラスをパネルに付与（背景発光が切り替わる）
  panel.className = 'gq-panel rarity-' + item.rarity;

  // アイコンは毎回再生成（バウンスアニメを再生するため）
  document.getElementById('eq-get-icon-wrap').innerHTML =
    `<div class="eq-get-icon">${renderItemIcon(item, 56)}</div>`;

  document.getElementById('eq-get-name').textContent = item.name;

  const rarityEl = document.getElementById('eq-get-rarity-tag');
  rarityEl.className = 'eq-get-rarity-tag rarity-' + item.rarity;
  rarityEl.textContent = RARITY_LABELS[item.rarity];

  document.getElementById('eq-get-effect').textContent = '◇ ' + item.effect.desc;
  document.getElementById('eq-get-flavor').textContent =
    item.flavorText || '冒険の助けとなる、ひとつの出会い。';

  // ✦ キラキラ演出（レア度が高いほど多く・金色に）
  spawnEquipmentGetSparkles(item.rarity);

  Overlay.open('equipment-get-overlay');
}

// 装備発見時のキラキラ粒子を生成する
function spawnEquipmentGetSparkles(rarity) {
  const box = document.getElementById('eq-get-sparkles');
  if (!box) return;
  box.innerHTML = '';
  // レア度で粒の数と色を変える
  const counts = { common: 6, rare: 9, epic: 12, legendary: 16 };
  const n = counts[rarity] || 6;
  const gold = (rarity === 'legendary' || rarity === 'epic');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'eq-get-sparkle';
    // 中央付近から外側へ放射状に飛ばす
    const ang = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * 90;
    s.style.left = '50%';
    s.style.top  = '38%';
    s.style.setProperty('--sx', `${Math.cos(ang) * dist}px`);
    s.style.setProperty('--sy', `${Math.sin(ang) * dist}px`);
    s.style.animationDelay = `${0.3 + Math.random() * 0.5}s`;
    if (gold) s.style.background =
      'radial-gradient(circle, #fde68a, rgba(251,191,36,0))';
    box.appendChild(s);
  }
}
function closeEquipmentGetModal() {
  Overlay.close('equipment-get-overlay');
}
document.getElementById('eq-get-close-btn').addEventListener('click', closeEquipmentGetModal);
document.getElementById('equipment-get-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('equipment-get-overlay')) closeEquipmentGetModal();
});
// ═══════════════════════════════════════════════════════
//  ウィジェットのドラッグ並べ替えは廃止した（2026-08-05 / 三層化 L-1）
//  ホームを「いま / きょう / ふりかえり」の3層に分けたことで、
//  層の順番そのものが優先度を表すようになり、自由な並べ替えと矛盾したため。
//  仕様: docs/spec_home_three_layers.md §3
//  保存キー gq_widget_order は不要になったので一度だけ掃除する。
// ═══════════════════════════════════════════════════════
localStorage.removeItem('gq_widget_order');

// ═══════════════════════════════════════════════════════
//  ONBOARDING TUTORIAL — 初回チュートリアル
//  - 初回起動時のみ自動表示
//  - localStorage: gq_tutorial_seen = '1' で抑制
//  - 設定モーダルから再表示可能
// ═══════════════════════════════════════════════════════
const TUTORIAL_STEPS = [
  { icon:'⚔', title:'Growth Quest へようこそ',
    body:'このアプリは、学習や自己成長を冒険に変えるアプリです。' },
  { icon:'📚', title:'まずはジャンルを選ぼう',
    body:'英語、投資、救急、読書、アプリ開発など、今日取り組むテーマを選びます。' },
  { icon:'⏱', title:'集中を始めて冒険開始',
    body:'5分でもOK。始めた時点で、もう一歩前進です。' },
  { icon:'✨', title:'完了すると成長',
    body:'経験値、すごろく、オトモン、バッジなどで努力が見える形になります。' },
  { icon:'🌱', title:'自信は証拠から育つ',
    body:'小さな行動の積み重ねが、未来の自分を作ります。' },
];

let tutorialStep = 0;

function renderTutorial() {
  const step = TUTORIAL_STEPS[tutorialStep];
  if (!step) return;
  document.getElementById('tutorial-icon').textContent = step.icon;
  document.getElementById('tutorial-title').textContent = step.title;
  document.getElementById('tutorial-body').textContent = step.body;

  // ステップドット更新
  document.querySelectorAll('.tut-dot').forEach((d, i) => {
    d.classList.toggle('active', i === tutorialStep);
    d.classList.toggle('passed', i < tutorialStep);
  });

  // 戻るボタン: 最初なら非表示
  document.getElementById('tutorial-prev-btn').disabled = (tutorialStep === 0);

  // 次へボタン: 最終ステップなら「冒険を始める」へ変身
  const nextBtn = document.getElementById('tutorial-next-btn');
  const isLast  = (tutorialStep === TUTORIAL_STEPS.length - 1);
  if (isLast) {
    nextBtn.textContent = '⚔ 冒険を始める';
    nextBtn.classList.add('start');
  } else {
    nextBtn.textContent = '次へ →';
    nextBtn.classList.remove('start');
  }
}

function openTutorial() {
  tutorialStep = 0;
  renderTutorial();
  Overlay.open('tutorial-overlay');
}
function closeTutorial() {
  Overlay.close('tutorial-overlay');
  // 一度でも閉じたら「見た」扱い → 次回以降は自動表示しない
  safeSetItem('gq_tutorial_seen', '1');
}
function tutorialNext() {
  if (tutorialStep < TUTORIAL_STEPS.length - 1) {
    tutorialStep++;
    renderTutorial();
  } else {
    closeTutorial();   // 最終ステップで「冒険を始める」→ 閉じる
  }
}
function tutorialPrev() {
  if (tutorialStep > 0) {
    tutorialStep--;
    renderTutorial();
  }
}

// イベントリスナー
document.getElementById('tutorial-next-btn').addEventListener('click', tutorialNext);
document.getElementById('tutorial-prev-btn').addEventListener('click', tutorialPrev);
document.getElementById('tutorial-skip-btn').addEventListener('click', closeTutorial);
// 背景クリックでも閉じる
document.getElementById('tutorial-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('tutorial-overlay')) closeTutorial();
});
// キーボード操作（←→ / Enter / Space / Esc）
document.addEventListener('keydown', e => {
  const ov = document.getElementById('tutorial-overlay');
  if (!ov || !ov.classList.contains('open')) return;
  if (e.key === 'ArrowLeft')  { e.preventDefault(); tutorialPrev(); }
  else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
    e.preventDefault(); tutorialNext();
  }
});

// 設定モーダルからの再表示
const _showTutBtn = document.getElementById('show-tutorial-btn');
if (_showTutBtn) {
  _showTutBtn.addEventListener('click', () => {
    // 設定モーダルを閉じてから召喚オンボーディング（見直しモード）を開く
    Overlay.close('settings-overlay');
    setTimeout(() => openSummon(true), 320);   // 設定のフェードアウト後
  });
}

// 旧チュートリアルの自動表示は「召喚オンボーディング」へ統合済み。
// （openTutorial 関数は当面残置するが、初回の自動表示は openSummon が担う）

// ═══════════════════════════════════════════════════════
//  ✦ 召喚オンボーディング（初回体験）
//  - 初回起動（gq_summoned 未設定）でローンチ後に自動表示
//  - キャラ選択 / 冒険者名 / 使命（ジャンル・習慣化・断つ）を決める
//  - localStorage: gq_summoned='1' で完了。設定から再表示（見直しモード）
// ═══════════════════════════════════════════════════════

// ── 冒険者名 ──
function loadPlayerName() { return localStorage.getItem('gq_player_name') || ''; }
function savePlayerName(n) { safeSetItem('gq_player_name', n || ''); }
playerName = loadPlayerName();

// 設定の「名前」。召喚の「あとで設定から変えられます」の行き先（空にすると冒険者の名前に戻る）
const setPlayerNameInput = document.getElementById('set-player-name');
if (setPlayerNameInput) {
  document.getElementById('settings-btn').addEventListener('click', () => { setPlayerNameInput.value = playerName || ''; });
  setPlayerNameInput.addEventListener('change', () => {
    playerName = setPlayerNameInput.value.trim();
    savePlayerName(playerName);
    try { renderAvatarBtn(); renderMissionCard(); } catch (e) { /* 表示の更新に失敗しても名前は保存済み */ }
  });
}

// ── 使命データ（育てる build / 断つ quit）──
function loadMission() {
  try {
    const m = JSON.parse(localStorage.getItem('gq_mission') || 'null');
    if (m && typeof m === 'object') return { build: Array.isArray(m.build) ? m.build : [], quit: Array.isArray(m.quit) ? m.quit : [] };
  } catch {}
  return { build: [], quit: [] };
}
function saveMission() { safeSetItem('gq_mission', JSON.stringify(mission)); }
let mission = loadMission();

function recordMissionDay(item, day, amount) {
  if (!item.log || typeof item.log !== 'object') item.log = {};
  if (item.log[day] !== 'full') item.log[day] = amount;
  const days = Object.keys(item.log).sort();
  const excess = days.length - 400;
  if (excess <= 0) return;
  days.slice(0, excess).forEach(oldDay => delete item.log[oldDay]);
  item.pastDays = (Number(item.pastDays) || 0) + excess;
}

function backfillTodayMissionChecks() {
  const today = todayKey();
  if (localStorage.getItem('gq_mission_reset') !== today) return;
  const checked = [...mission.build, ...mission.quit]
    .filter(item => item.done === true && !(item.log && Object.prototype.hasOwnProperty.call(item.log, today)));
  if (!checked.length) return;
  checked.forEach(item => recordMissionDay(item, today, 'full'));
  saveMission();
}

// 習慣のチェックは毎日リセット（「できた日に押す」＝1日1回の積み重ね）。
// 日付が変わって初めて開いた時に、その日のチェックを白紙に戻す。
function resetDailyMissionChecks() {
  const today = todayKey();
  if (localStorage.getItem('gq_mission_reset') === today) return false;
  let changed = false;
  ['build', 'quit'].forEach(kind => {
    (mission[kind] || []).forEach(it => { if (it.done) { it.done = false; changed = true; } });
  });
  if (changed) saveMission();
  safeSetItem('gq_mission_reset', today);
  return changed;
}

// 召喚中の一時データ（確定は finishSummon でまとめて保存）
let summonDraft = null;
let summonStep = 0;
let summonReviewMode = false;   // 設定からの再表示（データを消さず追記）

// ジャンル候補（emoji/color は既存 EMOJI_OPTIONS / COLOR_OPTIONS と同系統）
const SUMMON_GENRE_PRESETS = [
  { name:'英語',          emoji:'🗣️', color:'#06b6d4' },
  { name:'読書',          emoji:'📚', color:'#818cf8' },
  { name:'プログラミング', emoji:'💻', color:'#4ade80' },
  { name:'資格・勉強',     emoji:'✏️', color:'#fbbf24' },
  { name:'運動・筋トレ',   emoji:'💪', color:'#f97316' },
  { name:'投資・お金',     emoji:'💰', color:'#a78bfa' },
  { name:'創作・アート',   emoji:'🎨', color:'#f472b6' },
  { name:'音楽',          emoji:'🎵', color:'#e63946' },
];

// キャラ選択カードの顔フレーム（各PNGで顔位置が違うので個別に中央寄せ）
// 3枚の元絵は顔の大きさ・位置が微妙に違う（Aだけ大きめ等）ため、キャラごとに補正して顔をそろえる
const SUMMON_CHAR_FRAME = {
  A: { size: '96%',  pos: 'center 32%' },
  B: { size: '112%', pos: '46% 12%' },
  C: { size: '110%', pos: '47% 14%' },
};

const SUMMON_STEPS = [
  { key:'welcome', icon:'⚔',  img:'assets/guide-fairy-smile.webp', title:'Growth Quest へようこそ',
    body:'ここは、学習や自己成長が <b>冒険</b> になる世界。<br>あなたの努力が経験値になり、レベルが上がり、世界が広がっていきます。<br>まずは、あなたのキャラクターを選びましょう。' },
  { key:'char',    icon:'🧝', img:'assets/guide-fairy-smile.webp', title:'冒険者を選ぶ',
    body:'あなたといっしょに歩む冒険者を選んでください。<br><span style="opacity:.7;font-size:.82em">（あとから設定で変えられます）</span>' },
  { key:'name',    icon:'✍️', img:'assets/guide-fairy-calm.webp', title:'冒険者の名前',
    body:'なんと呼べばいい？<br>あなたの冒険者名を教えてください。' },
  { key:'ritual',  icon:'✨', img:'assets/guide-fairy-joy.webp', title:'召喚の儀', body:'' },   // body は名前から動的生成
  { key:'genre',   icon:'📚', img:'assets/guide-fairy-smile.webp', title:'使命 ①　育てる力を選ぶ',
    body:'これから冒険で育てたいテーマを選びましょう。<br><span style="opacity:.7;font-size:.82em">（複数OK・あとから追加変更できます）</span>' },
  { key:'build',   icon:'🌱', img:'assets/guide-fairy-joy.webp', title:'使命 ②　身につけたい習慣',
    body:'冒険を通して <b>習慣にしたいこと</b> はありますか？<br><span style="opacity:.7;font-size:.82em">小さなことでOK。無ければ空のままでも進めます。</span>' },
  { key:'quit',    icon:'🔥', img:'assets/guide-fairy-think.webp', title:'使命 ③　断ちたい習慣',
    body:'逆に、<b>やめたい・減らしたい習慣</b> はありますか？<br><span style="opacity:.7;font-size:.82em">例：「寝る前のだらだらスマホ」。無ければ空でOK。</span>' },
  { key:'creed',   icon:'🌟', img:'assets/guide-fairy-calm.webp', title:'冒険者の心得',
    body:'・5分でもOK。<b>始めた時点で前進</b> です。<br>・完了すると経験値・すごろく・バッジで成長が見えます。<br>・<b>自信は、小さな行動の積み重ね</b> から育ちます。' },
  { key:'start',   icon:'⚔',  img:'assets/guide-fairy-joy.webp', title:'', body:'準備は整いました。<br>あなたの冒険を、始めましょう！' },  // title は名前から動的生成
];

// 召喚背景の星を生成（初回のみ）
function summonSteps() {
  return summonReviewMode ? SUMMON_STEPS : SUMMON_STEPS.filter(s => ['char', 'name', 'genre'].includes(s.key));
}

function buildSummonStars() {
  const wrap = document.getElementById('summon-stars');
  if (!wrap || wrap.childElementCount) return;
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('div');
    s.className = 'summon-star';
    const sz = 1 + Math.random() * 2.4;
    s.style.width = s.style.height = sz + 'px';
    s.style.left = Math.random() * 100 + '%';
    s.style.top  = Math.random() * 100 + '%';
    s.style.animationDelay = (Math.random() * 3) + 's';
    wrap.appendChild(s);
  }
}

// 使命（build/quit）の入力リスト HTML
function summonMissionListHTML(kind) {
  const arr = summonDraft[kind] || [];
  const ph  = kind === 'build' ? '例：毎日10分だけ英語にふれる' : '例：寝る前のだらだらスマホをやめる';
  const list = arr.length
    ? `<div class="summon-mlist">${arr.map((t, i) =>
        `<div class="summon-mitem"><span>${escHtml(t)}</span><button class="summon-mdel" data-summon-mdel="${kind}:${i}" title="削除">✕</button></div>`).join('')}</div>`
    : '';
  return `${list}
    <div class="summon-madd">
      <input type="text" class="summon-input" id="summon-m-${kind}" maxlength="40" placeholder="${ph}">
      <button class="summon-madd-btn" data-summon-madd="${kind}">＋ 追加</button>
    </div>
    <div class="summon-input-hint">いくつでも追加できます（空のままでもOK）</div>`;
}

// ステップ固有の中身を #summon-slot に描画
function renderSummonSlot(step) {
  const slot = document.getElementById('summon-slot');
  if (!slot) return;
  if (step.key === 'char') {
    const types = ['A', 'B', 'C'];
    slot.innerHTML = `<div class="summon-char-grid">${types.map(t => {
      const meta = adventurerMeta(t);
      const selected = summonDraft.avType === t;
      return `<button class="summon-char-btn${selected ? ' selected' : ''}" data-summon-char="${t}" aria-pressed="${selected ? 'true' : 'false'}">
        <span class="summon-char-check" aria-hidden="true">✓</span>
        <div class="summon-char-pic" style="background-image:url('${(AV_FACE_FRAME[t] || AV_FACE_FRAME.A).src}');background-size:${(SUMMON_CHAR_FRAME[t]||{}).size||'cover'};background-position:${(SUMMON_CHAR_FRAME[t]||{}).pos||'center top'}"></div>
        <div class="summon-char-name">${escHtml(meta.title)}</div>
        <div class="summon-char-desc">${escHtml(meta.desc)}</div>
      </button>`;
    }).join('')}</div>`;
  } else if (step.key === 'name') {
    slot.innerHTML = `<input type="text" class="summon-input" id="summon-name-input" maxlength="12" placeholder="例：ヨージ" value="${escHtml(summonDraft.name)}">
      <div class="summon-input-hint">空のままでもOK（あとで設定から変えられます）</div>`;
  } else if (step.key === 'genre') {
    slot.innerHTML = `<div class="summon-genre-grid">${SUMMON_GENRE_PRESETS.map((g, i) =>
      `<button class="summon-genre-chip${summonDraft.genres.some(x => x.name === g.name) ? ' active' : ''}" data-summon-genre="${i}" style="--gc:${g.color}">
        <span class="sg-emoji">${g.emoji}</span>${g.name}</button>`).join('')}</div>
      <div class="summon-genre-custom">
        <input type="text" class="summon-input" id="summon-genre-custom" maxlength="20" placeholder="自由に追加（例：救急医学）">
        <button class="summon-madd-btn" data-summon-genre-add>＋</button>
      </div>
      <div class="summon-input-hint">タップで選択／自由入力も追加できます</div>`;
  } else if (step.key === 'build') {
    slot.innerHTML = summonMissionListHTML('build');
  } else if (step.key === 'quit') {
    slot.innerHTML = summonMissionListHTML('quit');
  } else {
    slot.innerHTML = '';
  }
}

// 名前入力など、画面遷移時に入力値を draft へ取り込む
function captureSummonInputs() {
  const step = summonSteps()[summonStep];
  if (!step) return;
  if (step.key === 'name') {
    const el = document.getElementById('summon-name-input');
    if (el) summonDraft.name = el.value.trim();
  }
}

// メイン描画（ドット・アイコン・タイトル・本文・ボタン状態）
function renderSummon() {
  const step = summonSteps()[summonStep];
  if (!step || !summonDraft) return;
  const nm = (summonDraft.name || '').trim();
  const summonName = nm || adventurerName(summonDraft.avType);
  const summonMeta = adventurerMeta(summonDraft.avType);

  const iconEl = document.getElementById('summon-icon');
  if (step.img) {
    iconEl.textContent = '';
    iconEl.style.backgroundImage = `url('${step.img}')`;
    iconEl.classList.add('summon-icon-img');
  } else {
    iconEl.style.backgroundImage = '';
    iconEl.classList.remove('summon-icon-img');
    iconEl.textContent = step.icon;
  }

  let title = step.title, body = step.body;
  if (!summonReviewMode && step.key === 'char') {
    title = 'ようこそ。冒険者を選ぼう';
    body = 'あなたの小さな一歩が、冒険になります。<br>あとから設定で変えられるので、気軽に選んでね。';
  } else if (!summonReviewMode && step.key === 'genre') {
    title = 'まず、何に取り組む？';
    body = 'テーマを選んだら、最初の5分へ。<br>🥚 はじまりの卵を預けるよ。温めながら一緒に歩こう。<br>選ばず進んでもOK。習慣や目標はホームで後から追加できます。';
  }
  if (step.key === 'ritual') {
    body = `<b>${escHtml(summonName)}</b> よ。<br>`
      + 'Growth Quest の世界へ、ようこそ。<br>いま、あなたに3つの <b>使命</b> を授けます。';
  } else if (step.key === 'start') {
    title = `いざ、${escHtml(summonName)}の冒険へ`;
    body = `ようこそ、${summonMeta.role}${escHtml(summonName)}。<br>準備は整いました。<br>あなたの冒険を、始めましょう！`;
  }
  document.getElementById('summon-title').innerHTML = title;
  document.getElementById('summon-body').innerHTML = body;
  renderSummonSlot(step);
  document.getElementById('summon-panel').classList.toggle('ritual', step.key === 'ritual');

  document.getElementById('summon-dots').innerHTML = summonSteps().map((_, i) =>
    `<span class="summon-dot${i === summonStep ? ' active' : i < summonStep ? ' passed' : ''}"></span>`).join('');

  document.getElementById('summon-prev-btn').disabled = (summonStep === 0);

  const nextBtn = document.getElementById('summon-next-btn');
  const isLast  = summonStep === summonSteps().length - 1;
  nextBtn.classList.toggle('start', isLast);
  nextBtn.textContent = isLast ? (summonReviewMode ? '⚔ 冒険を始める' : '🌱 最初の5分へ') : (step.key === 'ritual' ? '使命を授かる →' : '次へ →');
  nextBtn.disabled = (summonReviewMode && step.key === 'genre' && summonDraft.genres.length === 0);

  document.getElementById('summon-panel').scrollTop = 0;
}

function openSummon(review = false) {
  summonReviewMode = review;
  summonStep = 0;
  summonDraft = { avType: avatarType || 'A', name: playerName || '', genres: [], build: [], quit: [] };
  buildSummonStars();
  renderSummon();
  Overlay.open('summon-overlay');
  setTimeout(() => document.getElementById('summon-name-input')?.focus(), 60);
}
function closeSummon() { Overlay.close('summon-overlay'); }

function finishSummon(startFirstFive = false) {
  captureSummonInputs();
  // 冒険者名
  playerName = (summonDraft.name || '').trim();
  savePlayerName(playerName);
  // 分身（アバタータイプ）
  avatarType = summonDraft.avType || 'A';
  saveAvatarType();
  renderAvatarBtn();
  // 初回にテーマを選んだら、まだ一度も使っていない既定の「学習」と置き換える（2つ並べない）。
  // 記録が1分でもあるジャンルは消さない
  const untouchedDefault = genres.length === 1 && genres[0].id === 'default'
    && !(genres[0].minutes > 0) && !(genres[0].xp > 0) && !(data.totalMinutes > 0);
  if (!summonReviewMode && summonDraft.genres.length && untouchedDefault) genres.splice(0, 1);
  // ジャンル（新規のみ追加。同名は重複させない）
  summonDraft.genres.forEach(g => {
    if (!genres.some(x => x.name === g.name)) {
      genres.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        name: g.name, emoji: g.emoji, color: g.color, xp: 0, minutes: 0 });
    }
  });
  saveGenres();
  if (!summonReviewMode && summonDraft.genres.length) {
    const selected = genres.find(g => g.name === summonDraft.genres[0].name);
    if (selected) setCurrentGenre(selected.id);
  }
  if (typeof renderGenreSelector === 'function') renderGenreSelector();
  // 使命（既存に追記）
  summonDraft.build.forEach(t => mission.build.push({ id: 'mb' + Date.now() + Math.random().toString(36).slice(2, 5), text: t, done: false }));
  summonDraft.quit.forEach(t  => mission.quit.push({  id: 'mq' + Date.now() + Math.random().toString(36).slice(2, 5), text: t, done: false }));
  saveMission();
  if (typeof renderMissionCard === 'function') renderMissionCard();
  // 完了フラグ（旧チュートリアルも見た扱いにして二重表示を防ぐ）
  safeSetItem('gq_summoned', '1');
  safeSetItem('gq_tutorial_seen', '1');
  // はじまりの卵は召喚の最後に渡す。1回目の旅から卵を温めながら歩ける（UX評価 G-2）
  if (!summonReviewMode) {
    try { window.Otomon.grantStarterEggIfNeeded(); } catch (e) { /* 渡せなくても集中の完了時にもう一度渡す */ }
  }
  closeSummon();
  // 「🌱 最初の5分へ」は名前どおり、そのまま5分の集中を始める（スキップでは始めない）
  if (startFirstFive) setTimeout(() => window.startFiveMinuteSession(), 360);
  setTimeout(() => { if (typeof maybeStartGuideTutorial === 'function') maybeStartGuideTutorial(); }, 500);
}

function skipSummon() {
  finishSummon();
}

function summonNext() {
  captureSummonInputs();
  const step = summonSteps()[summonStep];
  if (summonReviewMode && step.key === 'genre' && summonDraft.genres.length === 0) return;
  if (summonStep < summonSteps().length - 1) { summonStep++; renderSummon(); }
  else finishSummon(!summonReviewMode);
}
function summonPrev() {
  captureSummonInputs();
  if (summonStep > 0) { summonStep--; renderSummon(); }
}

// ── イベント ──
document.getElementById('summon-next-btn').addEventListener('click', summonNext);
document.getElementById('summon-prev-btn').addEventListener('click', summonPrev);
document.getElementById('summon-skip-btn').addEventListener('click', skipSummon);

// slot 内の操作（イベント委譲）
document.getElementById('summon-slot').addEventListener('click', e => {
  const charBtn = e.target.closest('[data-summon-char]');
  if (charBtn) { summonDraft.avType = charBtn.dataset.summonChar; renderSummonSlot(summonSteps()[summonStep]); return; }

  const gChip = e.target.closest('[data-summon-genre]');
  if (gChip) {
    const g = SUMMON_GENRE_PRESETS[+gChip.dataset.summonGenre];
    const idx = summonDraft.genres.findIndex(x => x.name === g.name);
    if (idx >= 0) summonDraft.genres.splice(idx, 1); else summonDraft.genres.push({ ...g });
    renderSummon();
    return;
  }
  if (e.target.closest('[data-summon-genre-add]')) {
    const inp = document.getElementById('summon-genre-custom');
    const v = (inp?.value || '').trim();
    if (v && !summonDraft.genres.some(x => x.name === v)) {
      const color = COLOR_OPTIONS[(genres.length + summonDraft.genres.length) % COLOR_OPTIONS.length];
      summonDraft.genres.push({ name: v, emoji: '📖', color });
      renderSummon();
    }
    return;
  }
  const mAdd = e.target.closest('[data-summon-madd]');
  if (mAdd) {
    const kind = mAdd.dataset.summonMadd;
    const inp = document.getElementById('summon-m-' + kind);
    const v = (inp?.value || '').trim();
    if (v) { summonDraft[kind].push(v); renderSummonSlot(summonSteps()[summonStep]);
      setTimeout(() => document.getElementById('summon-m-' + kind)?.focus(), 30); }
    return;
  }
  const mDel = e.target.closest('[data-summon-mdel]');
  if (mDel) {
    const [kind, i] = mDel.dataset.summonMdel.split(':');
    summonDraft[kind].splice(+i, 1);
    renderSummonSlot(summonSteps()[summonStep]);
    return;
  }
});

// Enter キーで「追加」または「次へ」
document.getElementById('summon-slot').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const id = e.target.id;
  if (id === 'summon-genre-custom') document.querySelector('[data-summon-genre-add]')?.click();
  else if (id === 'summon-m-build') document.querySelector('[data-summon-madd="build"]')?.click();
  else if (id === 'summon-m-quit')  document.querySelector('[data-summon-madd="quit"]')?.click();
  else summonNext();
});

// 初回起動時の自動表示（ローンチ画面が消えた後）
// 既存ユーザー（この機能より前から使っている人）には召喚を出さず、静かに完了扱いにする
if (!localStorage.getItem('gq_summoned')) {
  const isExistingUser = localStorage.getItem('gq_tutorial_seen') === '1'
    || (data.sessions || 0) > 0 || (data.totalMinutes || 0) > 0;
  if (isExistingUser) {
    safeSetItem('gq_summoned', '1');
  } else {
    setTimeout(() => openSummon(false), 3200);   // 新規ユーザーのみ：ローンチ後に召喚
  }
}

// ── ⚔ 使命カード（ホーム表示：育てる/断つ）──
let missionShelfOpen = false;   // 「しまった習慣」を開いているか
let missionAddKind = null;   // インライン追加中の種別（'build' | 'quit' | null）
let missionKpiEditIndex = null;
let missionKpiDraft = null;

function validMissionKpi(kpi) {
  if (!kpi || typeof kpi.genreId !== 'string' || !kpi.genreId) return null;
  const daysPerWeek = Number(kpi.daysPerWeek);
  const minsPerDay = Number(kpi.minsPerDay);
  if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) return null;
  if (!Number.isInteger(minsPerDay) || minsPerDay < 1 || minsPerDay > 1440) return null;
  return { genreId: kpi.genreId, daysPerWeek, minsPerDay };
}

// 週次レビューと同じ関数を通して、月曜〜日曜の7日を数える。
function missionWeekProgress(kpi, weekKey = getWeekKey(new Date())) {
  const weekDates = getWeekDates(weekKey);
  const days = weekDates.reduce((count, date) => {
    const mins = Number(data.historyDetails?.[dkey(date)]?.genres?.[kpi.genreId]) || 0;
    return count + (mins >= kpi.minsPerDay ? 1 : 0);
  }, 0);
  return { days, target: kpi.daysPerWeek, done: days >= kpi.daysPerWeek };
}

// quests.js は boot.js より先に読むため、表示時にだけ window 経由で参照される。
function missionQuestLabel(questId) {
  if (questId !== 'complete_session') return '';
  for (const item of mission.build || []) {
    const kpi = validMissionKpi(item.kpi);
    if (item.shelvedAt || !kpi || missionWeekProgress(kpi).done) continue;
    const genre = genres.find(g => g.id === kpi.genreId);
    return `${escHtml(genre?.name || '設定したジャンル')}で1セッションを終える`;
  }
  return '';
}
window.missionQuestLabel = missionQuestLabel;

function missionFairyHTML(kpi, index, progress) {
  const remaining = Math.max(0, progress.target - progress.days);
  if (progress.done) {
    return `<div class="mc-fairy"><span class="mc-fairy-icon">🧚</span><span>今週の使命は達成。今日は好きなことをする日でもいいよ</span></div>`;
  }

  const todayGenres = data.historyDetails?.[dkey(new Date())]?.genres || {};
  const missionMins = Number(todayGenres[kpi.genreId]) || 0;
  const otherEntries = Object.entries(todayGenres).filter(([genreId]) => genreId !== kpi.genreId);
  const otherMins = otherEntries.reduce((sum, [, mins]) => sum + (Number(mins) || 0), 0);
  if (missionMins < kpi.minsPerDay && otherMins > 0) {
    const otherGenreId = otherEntries.find(([, mins]) => (Number(mins) || 0) > 0)?.[0];
    const otherGenre = genres.find(g => g.id === otherGenreId);
    const missionGenre = genres.find(g => g.id === kpi.genreId);
    return `<div class="mc-fairy"><span class="mc-fairy-icon">🧚</span><span>今日は${escHtml(otherGenre?.name || '別の学び')}だったね。それも立派な一歩。${escHtml(missionGenre?.name || 'この使命')}は今週あと${remaining}日。続きはまた明日でも大丈夫だよ</span></div>`;
  }

  const lastWeekKey = getWeekKey(new Date(Date.now() - 7 * 864e5));
  const lastWeekProgress = missionWeekProgress(kpi, lastWeekKey);
  const currentWeekDates = getWeekDates(getWeekKey(new Date()));
  const availableDays = currentWeekDates.slice(dowIndex(new Date())).filter(date => {
    const mins = Number(data.historyDetails?.[dkey(date)]?.genres?.[kpi.genreId]) || 0;
    return mins < kpi.minsPerDay;
  }).length;
  const cannotReachThisWeek = progress.days + availableDays < progress.target;
  if (!lastWeekProgress.done && cannotReachThisWeek) {
    const suggestion = kpi.daysPerWeek > 1
      ? `週${kpi.daysPerWeek - 1}日に減らしてみる？`
      : `1日${kpi.minsPerDay}分を少し短くしてみる？`;
    return `<div class="mc-fairy"><span class="mc-fairy-icon">🧚</span><span>難しい週もあるよ。<button type="button" class="mc-fairy-edit" data-mc-kpi-open="${index}">${suggestion}</button></span></div>`;
  }

  const message = remaining === 1
    ? `あと1日で達成。${kpi.minsPerDay}分がしんどければ、今日は10分だけでもいいよ`
    : `今週あと${remaining}日。今日やっておくと、後がラクだよ。しんどければ10分だけでも、今日は休んでも大丈夫`;
  return `<div class="mc-fairy"><span class="mc-fairy-icon">🧚</span><span>${message}</span></div>`;
}

function missionKpiEditorHTML() {
  const draft = missionKpiDraft;
  if (!draft) return '';
  const genreUI = genres.length > 1
    ? `<div class="mc-kpi-field">
        <div class="mc-kpi-label">📚 どのジャンル？</div>
        <div class="mc-kpi-options">${genres.map(g => `<button type="button" class="mc-kpi-option${draft.genreId === g.id ? ' selected' : ''}" data-mc-kpi-genre="${escHtml(g.id)}" aria-pressed="${draft.genreId === g.id}">${g.emoji || '📖'} ${escHtml(g.name)}</button>`).join('')}</div>
      </div>`
    : `<div class="mc-kpi-only-genre">📚 ${genres[0]?.emoji || '📖'} ${escHtml(genres[0]?.name || '学習')}</div>`;
  const daysCustom = draft.daysChoice === 'custom'
    ? `<input class="mc-kpi-number" data-mc-kpi-custom="days" type="number" inputmode="numeric" min="1" max="7" value="${draft.daysCustom}" aria-label="週に何日">日`
    : '';
  const minsCustom = draft.minsChoice === 'custom'
    ? `<input class="mc-kpi-number" data-mc-kpi-custom="mins" type="number" inputmode="numeric" min="1" max="1440" value="${draft.minsCustom}" aria-label="1日何分">分`
    : '';
  return `<div class="mc-kpi-editor">
    ${genreUI}
    <div class="mc-kpi-field">
      <div class="mc-kpi-label">🗓 週に何日？</div>
      <div class="mc-kpi-options">
        ${[1,2,3,5,7].map(n => `<button type="button" class="mc-kpi-option${draft.daysChoice === String(n) ? ' selected' : ''}" data-mc-kpi-days="${n}" aria-pressed="${draft.daysChoice === String(n)}">${n === 7 ? '毎日' : n + '日'}</button>`).join('')}
        <button type="button" class="mc-kpi-option${draft.daysChoice === 'custom' ? ' selected' : ''}" data-mc-kpi-days="custom" aria-pressed="${draft.daysChoice === 'custom'}">自分で決める</button>
      </div>
      ${daysCustom ? `<div class="mc-kpi-custom">${daysCustom}</div>` : ''}
    </div>
    <div class="mc-kpi-field">
      <div class="mc-kpi-label">⏱ 1日どれくらい？</div>
      <div class="mc-kpi-options">
        ${[10,25,50].map(n => `<button type="button" class="mc-kpi-option${draft.minsChoice === String(n) ? ' selected' : ''}" data-mc-kpi-mins="${n}" aria-pressed="${draft.minsChoice === String(n)}">${n}分</button>`).join('')}
        <button type="button" class="mc-kpi-option${draft.minsChoice === 'custom' ? ' selected' : ''}" data-mc-kpi-mins="custom" aria-pressed="${draft.minsChoice === 'custom'}">自分で決める</button>
      </div>
      ${minsCustom ? `<div class="mc-kpi-custom">${minsCustom}</div>` : ''}
    </div>
    <div class="mc-kpi-actions">
      <button type="button" class="mc-kpi-cancel" data-mc-kpi-cancel>やめる</button>
      <button type="button" class="mc-kpi-save" data-mc-kpi-save${draft.genreId ? '' : ' disabled'}>この目標にする</button>
    </div>
  </div>`;
}

function missionKpiHTML(item, index) {
  if (missionKpiEditIndex === index) return missionKpiEditorHTML();
  const kpi = validMissionKpi(item.kpi);
  if (!kpi) return `<button type="button" class="mc-kpi-set" data-mc-kpi-open="${index}">どうなれば達成か決める</button>`;
  const progress = missionWeekProgress(kpi);
  const genre = genres.find(g => g.id === kpi.genreId);
  return `<div class="mc-kpi-summary">
    <div><span class="mc-kpi-progress">今週 ${progress.days} / ${progress.target}日</span><span class="mc-kpi-rule">${genre?.emoji || '📖'} ${escHtml(genre?.name || '学習')}・1日${kpi.minsPerDay}分</span></div>
    <button type="button" class="mc-kpi-change" data-mc-kpi-open="${index}">変更</button>
  </div>${missionFairyHTML(kpi, index, progress)}`;
}

const HABIT_WIZARD_ID = 'habit-wizard-overlay';
const HABIT_TIMES = { morning: '朝', noon: '昼', evening: '夕方', night: '夜', any: 'いつでも' };
const HABIT_QUESTIONS = [
  { key: 'identity', face: 'smile', line: '少しだけ、きみの話を聞かせて', question: 'それができたら、どんな自分になれる？', example: '例：体が軽い自分' },
  { key: 'trigger', face: 'think', line: '“いつ”が決まると、思い出しやすくなるよ', question: 'いつ、何をしたあとにやる？', example: '例：朝ごはんのあと' },
  { key: 'minimumVersion', face: 'calm', line: 'がんばれない日のための、小さな入口を作っておこう', question: '一番疲れた日でもできる、一番小さいやり方は？', example: '例：スクワット1回' },
  { key: 'why', face: 'think', line: '理由は、迷った日のお守りになるよ', question: 'なんでそれをやりたいの？', example: '' },
];
let habitWizard = null;

function habitTimeLabel(value) {
  return Object.prototype.hasOwnProperty.call(HABIT_TIMES, value) ? HABIT_TIMES[value] : '';
}

function missionLogDays(item) {
  return Object.keys(item.log || {}).length + (Number(item.pastDays) || 0);
}

function habitMissionHTML(item) {
  const days = missionLogDays(item);
  const habit = item.habit;
  const timing = [habit?.trigger, habitTimeLabel(habit?.timeWindow)].filter(Boolean).join('・');
  const summary = [
    habit?.identity && `🪞 ${escHtml(habit.identity)}`,
    timing && `⏰ ${escHtml(timing)}`,
    habit?.minimumVersion && `🌱 最小：${escHtml(habit.minimumVersion)}`,
  ].filter(Boolean);
  return `${days ? `<div class="hw-days">🔥 これまで ${days}日</div>` : ''}
    ${summary.length ? `<div class="hw-summary">${summary.join(' ／ ')}</div>` : ''}
    <button type="button" class="hw-edit" data-hw-open="${escHtml(item.id)}">${habit ? '✏️ 見直す' : '🧚 妖精の問いに答える'}</button>`;
}

function renderHabitWizard(focus = false) {
  const { step, text, answers } = habitWizard;
  const question = HABIT_QUESTIONS[step];
  const panel = document.getElementById('hw-panel');
  const timing = [answers.trigger, habitTimeLabel(answers.timeWindow)].filter(Boolean).join('・');
  panel.innerHTML = `
    <div class="hw-mission">🌱 ${escHtml(text)}</div>
    <div class="hw-dots" aria-label="${step + 1} / 5">
      ${Array.from({ length: 5 }, (_, i) => `<span class="hw-dot${i === step ? ' current' : ''}" aria-hidden="true"></span>`).join('')}
    </div>
    <img class="hw-fairy" src="assets/guide-fairy-${question?.face ?? 'joy'}.webp" alt="導きの妖精">
    <p class="hw-line">${question?.line ?? 'きみの答え、ちゃんと預かったよ'}</p>
    <h2 id="hw-title">${question ? `<label for="hw-answer">${question.question}</label>` : '答えを確認する'}</h2>
    ${question ? `<input type="text" id="hw-answer" maxlength="40" value="${escHtml(answers[question.key])}" placeholder="${question.example}">`
      : `<dl class="hw-review">${HABIT_QUESTIONS.map(({ key, question }) =>
        `<dt>${question}</dt><dd>${escHtml((key === 'trigger' ? timing : answers[key]) || '—')}</dd>`).join('')}</dl>`}
    ${question?.key === 'trigger' ? `<div class="hw-times" role="group" aria-label="時間帯">
      ${Object.entries(HABIT_TIMES).map(([key, label]) =>
        `<button type="button" data-hw-time="${key}" aria-pressed="${answers.timeWindow === key}">${label}</button>`).join('')}
    </div>` : ''}
    <div class="hw-actions">
      <button type="button" data-hw-back ${step === 0 ? 'disabled' : ''}>← 戻る</button>
      <button type="submit">${question ? '次へ →' : 'この答えで決める'}</button>
    </div>
    <button type="button" class="hw-later" data-hw-later>あとで</button>`;
  panel.scrollTop = 0;
  if (focus) panel.querySelector(question ? '#hw-answer' : 'button[type=submit]').focus();
}

function openHabitWizard(id) {
  const item = mission.build.find(entry => entry.id === id);
  if (!item) return;
  const answers = Object.fromEntries(HABIT_QUESTIONS.map(({ key }) => [key, item.habit?.[key] ?? '']));
  answers.timeWindow = item.habit?.timeWindow ?? '';
  habitWizard = { id, text: item.text, step: 0, answers };
  renderHabitWizard();
  Overlay.open(HABIT_WIZARD_ID, { onClose: () => { habitWizard = null; } });
}

document.getElementById('hw-panel').addEventListener('input', e => {
  if (e.target.id !== 'hw-answer' || !habitWizard) return;
  habitWizard.answers[HABIT_QUESTIONS[habitWizard.step].key] = e.target.value;
});

document.getElementById('hw-panel').addEventListener('click', e => {
  if (!habitWizard) return;
  const time = e.target.closest('[data-hw-time]');
  if (time) {
    const value = time.dataset.hwTime;
    habitWizard.answers.timeWindow = habitWizard.answers.timeWindow === value ? '' : value;
    time.parentElement.querySelectorAll('[data-hw-time]').forEach(button => {
      button.setAttribute('aria-pressed', button.dataset.hwTime === habitWizard.answers.timeWindow);
    });
  } else if (e.target.closest('[data-hw-back]') && habitWizard.step > 0) {
    habitWizard.step--;
    renderHabitWizard(true);
  } else if (e.target.closest('[data-hw-later]')) {
    Overlay.close(HABIT_WIZARD_ID);
  }
});

document.getElementById('hw-panel').addEventListener('submit', e => {
  e.preventDefault();
  if (!habitWizard) return;
  if (habitWizard.step < HABIT_QUESTIONS.length) {
    const { key } = HABIT_QUESTIONS[habitWizard.step];
    habitWizard.answers[key] = habitWizard.answers[key].trim();
    habitWizard.step++;
    renderHabitWizard(true);
    return;
  }

  const item = mission.build.find(entry => entry.id === habitWizard.id);
  if (item) {
    if (Object.values(habitWizard.answers).some(Boolean)) {
      item.habit = habitWizard.answers;
      saveMission();
    } else if (Object.prototype.hasOwnProperty.call(item, 'habit')) {
      delete item.habit;
      saveMission();
    }
  }
  Overlay.close(HABIT_WIZARD_ID);
  renderMissionCard();
});

function missionSectionHTML(kind, label, emoji) {
  // 番号は mission[kind] の並びのまま使うので、しまった習慣は絞り込まずに飛ばす
  const arr = mission[kind] || [];
  const items = arr.some(it => !it.shelvedAt)
    ? arr.map((it, index) => it.shelvedAt ? '' : `<div class="mc-item${it.done ? ' done' : ''}">
        <button class="mc-check" data-mc-toggle="${kind}:${index}" title="できた日に押す">${it.done ? '✓' : '○'}</button>
        <div class="mc-content"><span class="mc-text">${escHtml(it.text)}</span>${kind === 'build' ? missionKpiHTML(it, index) + habitMissionHTML(it) : ''}</div>
        <button class="mc-del" data-mc-shelve="${kind}:${index}" title="記録を残したまま、一覧から外します">しまう</button>
      </div>`).join('')
    : `<div class="mc-empty">まだありません</div>`;
  const addUI = missionAddKind === kind
    ? `<div class="mc-add">
         <input type="text" class="mc-input" id="mc-input-${kind}" maxlength="40" placeholder="${kind === 'build' ? '例：毎日10分だけ英語' : '例：寝る前のだらだらスマホ'}">
         <button class="mc-add-ok" data-mc-addok="${kind}">追加</button>
       </div>`
    : `<button class="mc-add-btn" data-mc-addbtn="${kind}">＋ 追加</button>`;
  return `<div class="mc-section mc-${kind}">
    <div class="mc-sec-title">${emoji} ${label} <span class="mc-reset-hint">毎朝リセット</span></div>
    ${items}
    ${addUI}
  </div>`;
}

// しまった習慣：記録は残したまま一覧から外したもの（item.shelvedAt ＝ しまった日）
function missionShelfHTML() {
  const rows = [['build', '🌱'], ['quit', '🔥']].flatMap(([kind, emoji]) =>
    (mission[kind] || []).map((it, index) => {
      if (!it.shelvedAt) return '';
      const days = missionLogDays(it);
      return `<div class="mc-item">
        <div class="mc-content"><span class="mc-text">${emoji} ${escHtml(it.text)}</span>
          <div class="mc-shelf-days">${days ? `これまで ${days}日の記録` : 'まだ記録はありません'}</div></div>
        <button type="button" class="mc-unshelve" data-mc-unshelve="${kind}:${index}">再開する</button>
        <button type="button" class="mc-del" data-mc-del="${kind}:${index}">消す</button>
      </div>`;
    })).filter(Boolean);
  if (!rows.length) return '';
  return `<div class="mc-section mc-shelf">
    <button type="button" class="mc-shelf-toggle" data-mc-shelf-toggle aria-expanded="${missionShelfOpen}">${missionShelfOpen ? '▾' : '▸'} 📦 しまった習慣（${rows.length}）</button>
    ${missionShelfOpen ? rows.join('') : ''}
  </div>`;
}

// ── 今の一手 ──
const NEXT_MOVE_LINES = [
  '{trigger}、だね。{text}は「{min}」にする？いつもの量にする？',
  '“{identity}”に近づく一歩。今日は「{min}」でいく？いつもの量でいく？',
  '「{why}」——そう言ってたよね。{text}、今日はどっちの量にする？',
  '小さくても、ちゃんと1歩。{text}は「{min}」？それともいつもの量？',
  '{text}、今日はどれくらいにする？“{identity}”のきみなら、どっちでも大丈夫',
  '{trigger}のタイミングだね。{text}、軽めにする？いつもの量にする？',
  '{text}、今日はどっちの量にする？ ちょっとだけでも、ちゃんと記録に残るよ',
  '{text}の時間かな。軽めでいく？いつもの量でいく？',
];
const nextMoveCard = document.getElementById('next-move');
let nextMoveItem = null;
let nextMoveLine = '';
let nextMoveLoaded = false;
let nextMoveGreeting = '';   // お供の挨拶。開いた直後だけ、問いの前に添える

function selectNextMove() {
  const today = todayKey();
  const hour = new Date().getHours();
  const timeWindow = hour < 5 || hour >= 19 ? 'night'
    : hour < 11 ? 'morning' : hour < 16 ? 'noon' : 'evening';
  let selected = null;
  let bestRank = 2;
  let oldest = '';
  mission.build.forEach(item => {
    if (item.shelvedAt) return;
    const log = item.log || {};
    if (Object.prototype.hasOwnProperty.call(log, today)) return;
    const habitWindow = (item.habit || {}).timeWindow;
    const rank = habitWindow === timeWindow ? 0 : !habitWindow || habitWindow === 'any' ? 1 : 2;
    if (rank === 2 || rank > bestRank) return;
    const last = Object.keys(log).reduce((latest, day) => day > latest ? day : latest, '');
    if (rank === bestRank && last >= oldest) return;
    selected = item;
    bestRank = rank;
    oldest = last;
  });
  return selected;
}

function nextMoveSpeaker() {
  if (nextMoveLoaded) {
    try {
      const active = window.Otomon && window.Otomon.getActiveOtomon();
      if (active) return `<span class="next-move-face" aria-hidden="true">${window.Otomon.faceHTML(active, 'small')}</span> <span class="next-move-name">${escHtml(active.name)}</span>`;
    } catch (e) {
      // お供を取得できなくても妖精で表示する。
    }
  }
  return '<img src="assets/guide-fairy-smile.webp" alt=""> 導きの妖精';
}

function renderNextMove() {
  const item = selectNextMove();
  nextMoveCard.hidden = !item;
  if (!item) {
    nextMoveItem = null;
    nextMoveCard.textContent = '';
    return;
  }
  const habit = item.habit || {};
  const min = (habit.minimumVersion || '').trim();
  if (item !== nextMoveItem) {
    nextMoveItem = item;
    const fields = {
      text: (item.text || '').trim(),
      min,
      trigger: (habit.trigger || '').trim(),
      identity: (habit.identity || '').trim(),
      why: (habit.why || '').trim(),
    };
    const tokens = /\{(\w+)\}/g;
    const lines = NEXT_MOVE_LINES.filter(line =>
      (line.match(tokens) || []).every(token => fields[token.slice(1, -1)]));
    const line = lines[Math.floor(Math.random() * lines.length)]
      || '今日はどっちの量にする？ ちょっとだけでも、ちゃんと記録に残るよ';
    nextMoveLine = line.replace(tokens, (_, key) => fields[key]);
  }
  nextMoveCard.innerHTML = `
    <div class="next-move-speaker">${nextMoveSpeaker()}${nextMoveGreeting ? `<span class="next-move-greeting">${escHtml(nextMoveGreeting)}</span>` : ''}</div>
    <p class="next-move-line">${escHtml(nextMoveLine)}</p>
    <div class="next-move-actions">
      <button type="button" data-next-move="min">${min ? `🌱 最小版：${escHtml(min)}` : '🌱 ちょっとだけやる'}</button>
      <button type="button" data-next-move="full">⚔ いつもの量</button>
    </div>`;
}

function setMissionCheck(item, kind, amount) {
  const today = todayKey();
  item.done = Boolean(amount);
  if (amount) recordMissionDay(item, today, amount);
  else if (item.log) delete item.log[today];

  const earnsXP = amount && kind === 'build' && item.xpDay !== today;
  if (earnsXP) item.xpDay = today;
  saveMission();
  if (earnsXP) addBonusXP(10);
  renderMissionCard();
}

// 集中が終わったら挨拶は下げる（「今日は◯分」が古いまま残らないように）
function clearNextMoveGreeting() {
  if (!nextMoveGreeting) return;
  nextMoveGreeting = '';
  renderNextMove();
}
window.clearNextMoveGreeting = clearNextMoveGreeting;   // boot.js は IIFE。otomon.js から呼ぶ

nextMoveCard.addEventListener('click', e => {
  const button = e.target.closest('[data-next-move]');
  if (!button || !nextMoveItem) return;
  nextMoveGreeting = '';
  resetDailyMissionChecks();
  setMissionCheck(nextMoveItem, 'build', button.dataset.nextMove);
});

window.addEventListener('load', () => {
  nextMoveLoaded = true;
  // 起動画面の裏で決めておく（あとから足すと、下の開始ボタンが動いて押し間違える）
  if (selectNextMove()) {
    try { nextMoveGreeting = window.Otomon.takeHomeGreeting(); } catch (e) { /* 挨拶なしで続ける */ }
  }
  renderNextMove();
});

function renderMissionCard() {
  const card = document.getElementById('mission-card');
  if (!card) return;
  const body = document.getElementById('mission-body');
  const nm = adventurerName();
  const hd = card.querySelector('.mc-header');
  if (hd) hd.textContent = `⚔ ${nm}の使命`;
  const total = [...(mission.build || []), ...(mission.quit || [])].filter(it => !it.shelvedAt).length;
  if (total === 0 && missionAddKind === null) {
    body.innerHTML = `<div class="mc-intro">育てたい習慣・断ちたい習慣を決めると、ここに並びます。</div>
      <div class="mc-intro-btns">
        <button class="mc-add-btn" data-mc-addbtn="build">🌱 育てたい習慣を追加</button>
        <button class="mc-add-btn" data-mc-addbtn="quit">🔥 断ちたい習慣を追加</button>
      </div>` + missionShelfHTML();
  } else {
    body.innerHTML =
      missionSectionHTML('build', '育てたい習慣', '🌱') +
      missionSectionHTML('quit',  '断ちたい習慣', '🔥') +
      missionShelfHTML();
  }
  card.style.display = '';
  renderNextMove();
}

// 使命カードの操作（イベント委譲）
document.getElementById('mission-card')?.addEventListener('click', e => {
  const habitOpen = e.target.closest('[data-hw-open]');
  if (habitOpen) {
    openHabitWizard(habitOpen.dataset.hwOpen);
    return;
  }
  const tog = e.target.closest('[data-mc-toggle]');
  if (tog) {
    const [kind, index] = tog.dataset.mcToggle.split(':');
    const it = (mission[kind] || [])[Number(index)];
    if (it) {
      resetDailyMissionChecks();
      setMissionCheck(it, kind, it.done ? null : 'full');
    }
    return;
  }
  if (e.target.closest('[data-mc-shelf-toggle]')) {
    missionShelfOpen = !missionShelfOpen;
    renderMissionCard();
    document.querySelector('[data-mc-shelf-toggle]')?.focus();
    return;
  }
  const move = e.target.closest('[data-mc-shelve], [data-mc-unshelve], [data-mc-del]');
  if (move) {
    const { mcShelve, mcUnshelve, mcDel } = move.dataset;
    const [kind, index] = (mcShelve || mcUnshelve || mcDel).split(':');
    const it = mission[kind]?.[Number(index)];
    if (!it) return;
    if (mcShelve) {
      it.shelvedAt = todayKey();
      showItemToast('📦 しまいました。記録は残っています');
    } else if (mcUnshelve) {
      delete it.shelvedAt;
    } else {
      const days = missionLogDays(it);
      if (!confirm(`「${it.text}」を完全に消しますか？\n${days ? `これまで${days}日の記録も` : '決めた内容も'}消えて、元に戻せません。\n（しまったままなら、記録は残ります）`)) return;
      mission[kind].splice(Number(index), 1);
    }
    missionKpiEditIndex = null;
    missionKpiDraft = null;
    saveMission(); renderMissionCard();
    if (typeof window.renderDailyQuests === 'function') window.renderDailyQuests();
    return;
  }
  const kpiOpen = e.target.closest('[data-mc-kpi-open]');
  if (kpiOpen) {
    const index = Number(kpiOpen.dataset.mcKpiOpen);
    const existing = validMissionKpi(mission.build?.[index]?.kpi);
    const daysIsPreset = existing && [1,2,3,5,7].includes(existing.daysPerWeek);
    const minsIsPreset = existing && [10,25,50].includes(existing.minsPerDay);
    missionKpiEditIndex = index;
    missionKpiDraft = {
      genreId: existing?.genreId || (genres.length === 1 ? genres[0].id : ''),
      daysChoice: existing ? (daysIsPreset ? String(existing.daysPerWeek) : 'custom') : '3',
      daysCustom: existing?.daysPerWeek || 3,
      minsChoice: existing ? (minsIsPreset ? String(existing.minsPerDay) : 'custom') : '25',
      minsCustom: existing?.minsPerDay || 25,
    };
    renderMissionCard();
    return;
  }
  const kpiGenre = e.target.closest('[data-mc-kpi-genre]');
  if (kpiGenre && missionKpiDraft) {
    missionKpiDraft.genreId = kpiGenre.dataset.mcKpiGenre;
    renderMissionCard();
    return;
  }
  const kpiDays = e.target.closest('[data-mc-kpi-days]');
  if (kpiDays && missionKpiDraft) {
    missionKpiDraft.daysChoice = kpiDays.dataset.mcKpiDays;
    renderMissionCard();
    if (missionKpiDraft.daysChoice === 'custom') setTimeout(() => document.querySelector('[data-mc-kpi-custom="days"]')?.focus(), 30);
    return;
  }
  const kpiMins = e.target.closest('[data-mc-kpi-mins]');
  if (kpiMins && missionKpiDraft) {
    missionKpiDraft.minsChoice = kpiMins.dataset.mcKpiMins;
    renderMissionCard();
    if (missionKpiDraft.minsChoice === 'custom') setTimeout(() => document.querySelector('[data-mc-kpi-custom="mins"]')?.focus(), 30);
    return;
  }
  if (e.target.closest('[data-mc-kpi-cancel]')) {
    missionKpiEditIndex = null;
    missionKpiDraft = null;
    renderMissionCard();
    return;
  }
  if (e.target.closest('[data-mc-kpi-save]') && missionKpiDraft && missionKpiEditIndex !== null) {
    const daysInput = document.querySelector('[data-mc-kpi-custom="days"]');
    const minsInput = document.querySelector('[data-mc-kpi-custom="mins"]');
    const daysPerWeek = Number(missionKpiDraft.daysChoice === 'custom' ? daysInput?.value : missionKpiDraft.daysChoice);
    const minsPerDay = Number(missionKpiDraft.minsChoice === 'custom' ? minsInput?.value : missionKpiDraft.minsChoice);
    if (!missionKpiDraft.genreId) return;
    if (!Number.isInteger(daysPerWeek) || daysPerWeek < 1 || daysPerWeek > 7) { daysInput?.reportValidity(); return; }
    if (!Number.isInteger(minsPerDay) || minsPerDay < 1 || minsPerDay > 1440) { minsInput?.reportValidity(); return; }
    const item = mission.build?.[missionKpiEditIndex];
    if (item) {
      item.kpi = { genreId: missionKpiDraft.genreId, daysPerWeek, minsPerDay };
      saveMission();
      if (typeof window.renderDailyQuests === 'function') window.renderDailyQuests();
    }
    missionKpiEditIndex = null;
    missionKpiDraft = null;
    renderMissionCard();
    return;
  }
  const addBtn = e.target.closest('[data-mc-addbtn]');
  if (addBtn) {
    missionAddKind = addBtn.dataset.mcAddbtn;
    renderMissionCard();
    setTimeout(() => document.getElementById('mc-input-' + missionAddKind)?.focus(), 30);
    return;
  }
  const addOk = e.target.closest('[data-mc-addok]');
  if (addOk) {
    const kind = addOk.dataset.mcAddok;
    const inp = document.getElementById('mc-input-' + kind);
    const v = (inp?.value || '').trim();
    const id = (kind === 'build' ? 'mb' : 'mq') + Date.now() + Math.random().toString(36).slice(2, 5);
    if (v) {
      mission[kind].push({ id, text: v, done: false });
      saveMission();
    }
    missionAddKind = null;
    renderMissionCard();
    if (v && kind === 'build') openHabitWizard(id);
    return;
  }
});

// 自由入力の片方を編集してから、もう片方を開いて再描画しても値を保つ。
document.getElementById('mission-card')?.addEventListener('input', e => {
  if (!missionKpiDraft) return;
  if (e.target.dataset.mcKpiCustom === 'days') missionKpiDraft.daysCustom = e.target.value;
  if (e.target.dataset.mcKpiCustom === 'mins') missionKpiDraft.minsCustom = e.target.value;
});

// 追加入力で Enter → 確定
document.getElementById('mission-card')?.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const id = e.target.id || '';
  if (id.startsWith('mc-input-')) {
    e.preventDefault();
    document.querySelector(`[data-mc-addok="${id.replace('mc-input-', '')}"]`)?.click();
  }
});

// 起動時：今日のチェックを補完し、日付が変わっていればリセット → カードを表示
backfillTodayMissionChecks();
resetDailyMissionChecks();
if (localStorage.getItem('gq_summoned') === '1' || (mission.build && mission.build.length) || (mission.quit && mission.quit.length)) {
  renderMissionCard();
}
if (typeof window.renderDailyQuests === 'function') window.renderDailyQuests();

// アプリを開きっぱなしで日付をまたいだ場合に備え、再表示時にもリセット判定
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (resetDailyMissionChecks()) renderMissionCard();
  else renderNextMove();
  // 未記録は「今の時刻まで」で数えるので、戻ってきたら数え直す
  try { renderUnloggedBadge(); } catch (e) {}
});

// ═══════════════════════════════════════════════════════
//  🏰 冒険者ギルド（クエスト掲示板）
//  「迷ったらギルドへ。今日のあなたを1ミリ進める依頼がある」
//  - localStorage: gq_guild
//  - 既存の addBonusXP / addConfidence / data を再利用して報酬を付与
// ═══════════════════════════════════════════════════════

// バッジ（称号）の獲得数。gq_badges を直読み（ファイル間の変数参照を避ける）
function earnedBadgeCount() {
  try {
    return Object.values(JSON.parse(localStorage.getItem('gq_badges') || '{}'))
      .filter(Boolean).length;
  } catch { return 0; }
}

// ── NPC依頼主（世界観の語り手）──
const GUILD_NPCS = {
  mimi:  { name:'受付 ミミ',          icon:'🧝‍♀️' },
  garud: { name:'鍛錬教官 ガルド',    icon:'🛡️' },
  hotta: { name:'茶屋の主人 ホッタ',  icon:'🍵' },
  noton: { name:'記録係 ノートン',    icon:'📖' },
  rista: { name:'再開の案内人 リスタ', icon:'🕊️' },
};

// 依頼達成時にNPCが返すひとこと（ランダム）
const GUILD_NPC_LINES = {
  mimi:  ['はい、確かに受領しました！', 'その調子です。ギルドの評判も上がりますよ。', 'お見事です。次の依頼もお待ちしていますね。'],
  garud: ['ふん、悪くない動きだ。', 'その一歩が鍛錬だ。よくやった。', '筋がいいな。明日も来い。'],
  hotta: ['お疲れさん。茶でも飲んでいきな。', 'ええ仕事や。ゆっくりしていき。', '無理はしなさんな。今日はもう十分。'],
  noton: ['記録しました。歴史に残る一件です。', '素晴らしい。ページがまた一枚埋まりました。', 'ふむ、興味深い記録だ…。'],
  rista: ['おかえりなさい。待っていましたよ。', '戻ってこられた。それがいちばん尊いこと。', 'あなたの帰る場所は、ここにありますから。'],
};

const GUILD_RANK_ORDER = ['F','E','D','C','B','A','S'];

// ── ギルド名声（ギルド自体の格。達成したクエストのXP合計で上がる）──
const GUILD_FAME_RANKS = [
  { min:0,    name:'無名の依頼所' },
  { min:80,   name:'駆け出しのギルド' },
  { min:250,  name:'名の知れたギルド' },
  { min:600,  name:'信頼されしギルド' },
  { min:1200, name:'英雄たちのギルド' },
  { min:2500, name:'伝説のギルド' },
];

// ── ギルドのデータ ──
function loadGuild() {
  try {
    const g = JSON.parse(localStorage.getItem('gq_guild') || '{}');
    return {
      fame:        g.fame        || 0,
      completions: g.completions || {},  // { questId: 累積達成回数 }
      daily:       g.daily       || {},  // { 'YYYY-MM-DD': { questId:true } }
      weekly:      g.weekly      || {},  // { weekKey: { questId:true } }
      once:        g.once        || {},  // { questId:true }
      contrib:     g.contrib     || {},  // { カテゴリ: 累積 }
    };
  } catch { return { fame:0, completions:{}, daily:{}, weekly:{}, once:{}, contrib:{} }; }
}
function saveGuild() { safeSetItem('gq_guild', JSON.stringify(guild)); }
guild = loadGuild();
let guildFilter = 'all';

// ── ⛩️ 誓いの祠（目標コミット）──
function loadVows() { try { return JSON.parse(localStorage.getItem('gq_vows') || '[]'); } catch { return []; } }
function saveVows() { safeSetItem('gq_vows', JSON.stringify(vows)); }
let vows = loadVows();
let vowFormOpen = false;

const VOW_PRAISES = [
  'よくぞ、その誓いを果たした。あなたは確かに、前へ進んだ。',
  '刻んだ約束を、あなたは守りぬいた。それは何より尊いこと。',
  '見ていたよ。あなたが諦めずに歩いた、その一歩ずつを。',
  'この誓いは、もうあなたの一部だ。胸を張っていい。',
  'ちいさな約束を守れる人が、おおきな夢にたどり着くんだよ。',
];

function vowDeadlineLabel(d) {
  if (!d) return '';
  const today = new Date(); today.setHours(0,0,0,0);
  const dl = new Date(d + 'T00:00:00');
  const diff = Math.round((dl - today) / 86400000);
  const md = `${dl.getMonth()+1}/${dl.getDate()}`;
  if (diff >  1) return `🎯 ${md}まで（あと${diff}日）`;
  if (diff === 1) return `🎯 ${md}まで（あと1日）`;
  if (diff === 0) return `🎯 今日まで`;
  return `🎯 ${md}（焦らず、じっくりで）`;
}

function commitVow(text, deadline) {
  const t = (text || '').trim();
  if (!t) return;
  vows.push({ id:'v'+Date.now(), text:t, deadline:deadline||'', createdAt:todayKey(), done:false, doneAt:null });
  saveVows(); vowFormOpen = false; renderGuild();
}
function deleteVow(id) { vows = vows.filter(v => v.id !== id); saveVows(); renderGuild(); }

function fulfillVow(id) {
  const v = vows.find(x => x.id === id);
  if (!v || v.done) return;
  v.done = true; v.doneAt = todayKey();
  saveVows();
  // 報酬（誓いは重いので大きめ）
  addBonusXP(50);
  addConfidence(5, 'guild_quest');
  guild.fame += 50; saveGuild();
  showVowBlessing(v);
  renderGuild();
  evaluateUnlocks(false);
}

function renderVowsSection() {
  const active = vows.filter(v => !v.done);
  const done   = vows.filter(v =>  v.done).sort((a,b) => (b.doneAt||'').localeCompare(a.doneAt||''));
  let h = `<div class="vow-shrine">
    <div class="vow-shrine-head"><span class="vow-shrine-title">⛩️ 誓いの祠</span></div>
    <div class="vow-shrine-lead">心に決めた目標を、石碑に刻もう。果たしたとき、妖精が祝福してくれる。</div>`;
  if (vowFormOpen) {
    h += `<div class="vow-form">
      <textarea id="vow-input" rows="2" maxlength="80" placeholder="例：英語を毎日30分、3週間続ける"></textarea>
      <div class="vow-form-row">
        <label>いつまでに（任意）</label>
        <input type="date" id="vow-deadline" min="${todayKey()}">
      </div>
      <div class="vow-form-actions">
        <button class="vow-form-cancel" data-vow-cancel>やめる</button>
        <button class="vow-form-commit" data-vow-commit>⛏️ 石碑に刻む</button>
      </div>
    </div>`;
  } else {
    h += `<button class="vow-carve-btn" data-vow-open>⛏️ 新しい誓いを刻む</button>`;
  }
  active.forEach(v => {
    const over = v.deadline && (new Date(v.deadline+'T00:00:00') < new Date(new Date().setHours(0,0,0,0)));
    h += `<div class="vow-stone">
      <div class="vow-stone-text">🪨 ${escHtml(v.text)}</div>
      <div class="vow-stone-foot">
        <span class="vow-stone-deadline${over?' over':''}">${vowDeadlineLabel(v.deadline)}</span>
        <span>
          <button class="vow-stone-del" data-vow-del="${v.id}" title="取り下げる">✕</button>
          <button class="vow-fulfill-btn" data-vow-fulfill="${v.id}">✓ 果たした</button>
        </span>
      </div>
    </div>`;
  });
  if (done.length) {
    h += `<div class="vow-fulfilled-title">🏆 成就した誓い（${done.length}）</div>`;
    done.slice(0, 5).forEach(v => {
      const d = v.doneAt ? v.doneAt.slice(5).replace('-','/') : '';
      h += `<div class="vow-monument">🏆 <span>${escHtml(v.text)}</span><span class="vm-date">${d} 成就</span></div>`;
    });
  }
  h += `</div>`;
  return h;
}

function showVowBlessing(v) {
  const ov = document.getElementById('vow-blessing-overlay');
  if (!ov) return;
  document.getElementById('vb-vow').textContent = `「${v.text}」`;
  document.getElementById('vb-praise').textContent = VOW_PRAISES[Math.floor(Math.random()*VOW_PRAISES.length)];
  document.getElementById('vb-reward').innerHTML = `<span>+50 XP</span><span>自信 +5</span><span>名声 +50</span>`;
  Overlay.open('vow-blessing-overlay');
  spawnVowSparkles();
}
function spawnVowSparkles() {
  const box = document.getElementById('vb-sparkles');
  if (!box) return;
  box.innerHTML = '';
  const marks = ['✨','⭐','💫','🌟'];
  for (let i = 0; i < 14; i++) {
    const s = document.createElement('span');
    s.className = 'vb-sparkle'; s.textContent = marks[i % marks.length];
    const ang = Math.random()*Math.PI*2, dist = 60 + Math.random()*120;
    s.style.left = (50 + (Math.random()*30-15)) + '%';
    s.style.top  = (38 + (Math.random()*20-10)) + '%';
    s.style.setProperty('--sx', (Math.cos(ang)*dist).toFixed(0) + 'px');
    s.style.setProperty('--sy', (Math.sin(ang)*dist).toFixed(0) + 'px');
    s.style.animationDelay = (Math.random()*0.3).toFixed(2) + 's';
    box.appendChild(s);
  }
}

// 依頼を一定数こなすごとに、オトモンの目覚めアイテムを1つ渡す。
//  ⚠️ 確率ではなく「○件ごとに必ず」にする。運で配ると努力の対価でなくなり、
//     「あと1件で届く」も見えないので目標にならない（判断基準1）。
//  ⚠️ 保存するものは増やさない。達成した瞬間にだけ判定するので、
//     既存の guild.completions の合計が倍数になった回に渡せば足りる
//     （起動のたびに数え直すと、過去の分を何度も配ってしまう）。
const GUILD_WAKE_EVERY = 3;

function showWakeGiftToast(got) {
  Toast.show(`🔆 ${got.emoji} ${got.name} を受け取った<br>` +
    `<span style="opacity:.75;font-weight:400">依頼${GUILD_WAKE_EVERY}件ごとに届く。オトモンの卵を起こせる</span>`,
    { kind: 'multiline', ms: 3400, priority: 60 });
}

// 累積達成回数の合計（pred でクエストを絞れる）
function guildCompletedTotal(pred) {
  return GUILD_QUESTS.reduce(
    (sum, q) => (!pred || pred(q)) ? sum + (guild.completions[q.id] || 0) : sum, 0);
}

// ── クエスト定義 ──
// rank:難易度 / cat:成長領域 / npc:依頼主 / title:依頼名 / desc:内容
// xp,conf:報酬 / repeat: daily|weekly|once / unlock:解放条件 / unlockText:条件の表示
// special:'comeback' は、連続記録が途切れた直後だけ「おかえり依頼」として推す
const GUILD_QUESTS = [
  // ───── Fランク（誰でも初日から）─────
  { id:'g_izumi', rank:'F', cat:'暮らし', npc:'hotta', title:'生命の泉を補給せよ',
    desc:'水かお茶を一口飲んで、集中力の源を取り戻そう。', xp:5, conf:1, repeat:'daily',
    unlock:() => true, unlockText:'' },
  { id:'g_kokyu', rank:'F', cat:'精神', npc:'hotta', title:'三呼吸の儀',
    desc:'目を閉じて、ゆっくり3回深呼吸する。', xp:5, conf:1, repeat:'daily',
    unlock:() => true, unlockText:'' },
  { id:'g_houi', rank:'F', cat:'集中', npc:'mimi', title:'冒険の方角を定めよ',
    desc:'今日やることを、たった1つだけ決める。', xp:5, conf:0, repeat:'daily',
    writable:true, hint:'例：英語の長文を1つ読む',
    unlock:() => true, unlockText:'' },
  { id:'g_jouka', rank:'F', cat:'暮らし', npc:'mimi', title:'机上の浄化',
    desc:'机の上のものを1つだけ片付ける。', xp:5, conf:0, repeat:'daily',
    unlock:() => true, unlockText:'' },
  { id:'g_tanren', rank:'F', cat:'肉体', npc:'garud', title:'小さな鍛錬',
    desc:'5分だけ身体を動かす。集中力は筋肉から戻る。', xp:10, conf:0, repeat:'daily',
    unlock:() => true, unlockText:'' },
  { id:'g_jisan', rank:'F', cat:'情緒', npc:'noton', title:'自賛の一筆',
    desc:'今日できたことを1つ書き残す。', xp:5, conf:2, repeat:'daily',
    writable:true, hint:'例：苦手な単語を10個おぼえた',
    unlock:() => true, unlockText:'' },

  // ───── Eランク（Fを5回 または Lv2）─────
  { id:'g_shuchu', rank:'E', cat:'集中', npc:'garud', title:'はじまりの集中',
    desc:'25分間、ひとつのことに集中する（ポモドーロ1回）。', xp:25, conf:0, repeat:'daily',
    unlock:() => (data.level||1) >= 2 || guildCompletedTotal(q => q.rank==='F') >= 5,
    unlockText:'Fランク依頼を5回、または Lv2 で解放' },
  { id:'g_manabi', rank:'E', cat:'学習', npc:'noton', title:'一行の学び',
    desc:'今日の学びを、たった1行でいいから記録する。', xp:15, conf:1, repeat:'daily',
    writable:true, hint:'例：関係代名詞 which の使い方',
    unlock:() => (data.level||1) >= 2, unlockText:'Lv2 で解放' },

  // ───── Dランク（Lv5）─────
  { id:'g_nigate', rank:'D', cat:'学習', npc:'garud', title:'苦手への一撃',
    desc:'苦手な分野を、5分だけ復習する。', xp:20, conf:0, repeat:'daily',
    unlock:() => (data.level||1) >= 5, unlockText:'Lv5 で解放' },
  { id:'g_sahou', rank:'D', cat:'暮らし', npc:'hotta', title:'整えの作法',
    desc:'寝る前に、今日の「丁寧だった行動」を1つ記録する。', xp:20, conf:1, repeat:'daily',
    writable:true, hint:'例：使った食器をすぐ洗った',
    unlock:() => (data.level||1) >= 5, unlockText:'Lv5 で解放' },

  // ───── Cランク（Lv10）─────
  { id:'g_hasshin', rank:'C', cat:'創造', npc:'noton', title:'知の発信',
    desc:'学んだことを、誰かに説明できる形に1つまとめる。', xp:40, conf:0, repeat:'daily',
    writable:true, hint:'学んだことを一言で説明すると？',
    unlock:() => (data.level||1) >= 10, unlockText:'Lv10 で解放' },
  { id:'g_kaizen', rank:'C', cat:'創造', npc:'mimi', title:'改善の一案',
    desc:'暮らしや学びの「ここを良くしたい」を1つ書く。', xp:40, conf:0, repeat:'daily',
    writable:true, hint:'例：朝の準備を5分早くする',
    unlock:() => (data.level||1) >= 10, unlockText:'Lv10 で解放' },

  // ───── Bランク（Lv20・週課題）─────
  { id:'g_renzoku', rank:'B', cat:'肉体', npc:'garud', title:'三日連続の証',
    desc:'3日連続で身体を動かし、継続の証を立てる。', xp:100, conf:0, repeat:'weekly',
    unlock:() => (data.level||1) >= 20, unlockText:'Lv20 で解放' },
  { id:'g_asakatsu', rank:'B', cat:'精神', npc:'hotta', title:'朝活の継承',
    desc:'朝のうちに、クエストを3回こなす。', xp:100, conf:0, repeat:'weekly',
    unlock:() => (data.level||1) >= 20, unlockText:'Lv20 で解放' },

  // ───── Aランク（Lv35・週課題）─────
  { id:'g_jussen', rank:'A', cat:'集中', npc:'garud', title:'週間十戦',
    desc:'今週、ポモドーロを合計10回達成する。', xp:250, conf:0, repeat:'weekly',
    unlock:() => (data.level||1) >= 35, unlockText:'Lv35 で解放' },

  // ───── Sランク（Lv50・一生もの）─────
  { id:'g_densetsu', rank:'S', cat:'挑戦', npc:'mimi', title:'伝説への序章',
    desc:'90日かけて成し遂げたい大きな目標を掲げ、最初の一歩を踏み出す。', xp:500, conf:0, repeat:'once',
    unlock:() => (data.level||1) >= 50, unlockText:'Lv50 で解放' },

  // ───── 再開クエスト（途切れた直後に光る）─────
  { id:'g_kikan', rank:'F', cat:'回復', npc:'rista', title:'帰還の報告',
    desc:'ギルドに「戻ってきた」と報告する。それだけで、もう十分えらい。', xp:15, conf:3, repeat:'daily',
    unlock:() => true, unlockText:'', special:'comeback' },

  // ───── 🎖 特別依頼（称号の数で解放される勲章依頼）─────
  { id:'g_hirou', rank:'E', cat:'情緒', npc:'mimi', title:'武勲の披露',
    desc:'バッジ画面を開き、いちばん誇らしい称号を1つ選んで眺める。', xp:20, conf:2, repeat:'weekly',
    unlock:() => earnedBadgeCount() >= 3, unlockText:'称号3個で解放', special:'honor' },
  { id:'g_shinjin', rank:'D', cat:'挑戦', npc:'garud', title:'新人指南の心得',
    desc:'昔の自分に教えるつもりで、学びのコツを1つ書き残す。', xp:30, conf:1, repeat:'weekly',
    writable:true, hint:'例：単語は寝る前に見直すと覚えやすい',
    unlock:() => earnedBadgeCount() >= 10, unlockText:'称号10個で解放', special:'honor' },
  { id:'g_kyuusoku', rank:'D', cat:'回復', npc:'hotta', title:'英気を養う茶会',
    desc:'10分だけ画面から離れて、好きな飲み物をゆっくり味わう。', xp:25, conf:1, repeat:'weekly',
    unlock:() => earnedBadgeCount() >= 15, unlockText:'称号15個で解放', special:'honor' },
  { id:'g_meiyo', rank:'C', cat:'創造', npc:'noton', title:'栄誉の記録',
    desc:'始めた頃と比べて「変わったこと」を1つ書き残す。', xp:40, conf:2, repeat:'weekly',
    writable:true, hint:'例：机に向かうのが嫌じゃなくなった',
    unlock:() => earnedBadgeCount() >= 20, unlockText:'称号20個で解放', special:'honor' },
  { id:'g_eiyu', rank:'A', cat:'挑戦', npc:'rista', title:'英雄の帰還録',
    desc:'これまでで「一度くじけて、また戻れた」経験を1つ書き残す。', xp:120, conf:3, repeat:'once',
    writable:true, hint:'例：三日坊主のあと、1週間空けて再開できた',
    unlock:() => earnedBadgeCount() >= 30, unlockText:'称号30個で解放', special:'honor' },
];

// ── 状態判定 ──
function guildIsUnlocked(q) { try { return !!q.unlock(); } catch { return false; } }
function guildCanDoToday(q) {
  if (q.repeat === 'daily')  return !(guild.daily[todayKey()] && guild.daily[todayKey()][q.id]);
  if (q.repeat === 'weekly') { const wk = getWeekKey(new Date()); return !(guild.weekly[wk] && guild.weekly[wk][q.id]); }
  if (q.repeat === 'once')   return !guild.once[q.id];
  return true;
}

// ── 名声ランクの算出 ──
function guildFameInfo() {
  let cur = GUILD_FAME_RANKS[0];
  for (const r of GUILD_FAME_RANKS) if (guild.fame >= r.min) cur = r;
  const idx  = GUILD_FAME_RANKS.indexOf(cur);
  const next = GUILD_FAME_RANKS[idx + 1] || null;
  const pct  = next ? Math.min(100, Math.round((guild.fame - cur.min) / (next.min - cur.min) * 100)) : 100;
  return { name: cur.name, pct, next, fame: guild.fame };
}

// 戻り値: 自信レベルが上がったなら新レベル、上がらなければ 0
function addGuildConfidenceReward(amount) {
  if (!amount || amount <= 0) return 0;
  addConfidence(amount, 'guild_quest');
  // ギルド達成時はNPC/昇格トーストを優先し、自信トーストの予約は消す。
  // ただしレベルアップの節目だけは呼び出し側に返して🎉を優先表示させる。
  let leveledUpTo = 0;
  try {
    leveledUpTo = _confPending.levelUp || 0;
    clearTimeout(_confFlushTimer);
    _confFlushTimer = null;
    _confPending = { amount: 0, lastMsg: '', levelUp: 0 };
  } catch (e) {}
  return leveledUpTo;
}

// ── クエスト達成 ──
function completeGuildQuest(id, note) {
  const q = GUILD_QUESTS.find(x => x.id === id);
  if (!q || !guildIsUnlocked(q) || !guildCanDoToday(q)) return;
  const prevRank = guildFameInfo().name;

  // 記録（XP付与の前に書き込んで二重達成を防ぐ）
  guild.completions[id] = (guild.completions[id] || 0) + 1;
  guild.contrib[q.cat]  = (guild.contrib[q.cat] || 0) + 1;
  guild.fame += q.xp;
  if (q.repeat === 'daily')  { const k = todayKey();          (guild.daily[k]  = guild.daily[k]  || {})[id] = true; }
  if (q.repeat === 'weekly') { const k = getWeekKey(new Date()); (guild.weekly[k] = guild.weekly[k] || {})[id] = true; }
  if (q.repeat === 'once')   { guild.once[id] = true; }
  // 書く系クエストの記録を残す（後で振り返れる）
  if (note && note.trim()) {
    guild.noteLog = guild.noteLog || [];
    guild.noteLog.push({ date: todayKey(), id, title: q.title, text: note.trim() });
  }
  guildWriteOpen = null;
  saveGuild();

  // 報酬（既存システムを再利用）
  addBonusXP(q.xp);
  const leveledUpTo = addGuildConfidenceReward(q.conf);

  // 依頼を重ねたしるしとして目覚めアイテム。
  //  otomon.js は boot.js より後に読まれるので、存在を確かめてから呼ぶ（掟2）。
  let wakeGot = null;
  if (guildCompletedTotal() % GUILD_WAKE_EVERY === 0 &&
      window.Otomon && window.Otomon.grantRandomWakeItem) {
    try { wakeGot = window.Otomon.grantRandomWakeItem(); } catch (e) { wakeGot = null; }
  }

  const newRank = guildFameInfo().name;
  if (leveledUpTo) {
    // 自信レベルアップした回は、その節目のお祝いを最優先で出す（NPC/昇格トーストは譲る）
    showConfidenceLevelUp(leveledUpTo);
  } else {
    showGuildToast(q, newRank !== prevRank ? newRank : null);
  }
  if (wakeGot) showWakeGiftToast(wakeGot);   // 他の祝福と重なってもToastの順番待ちに乗る
  renderGuild();
  evaluateUnlocks(false);   // XP増でレベルが上がっていれば新機能解放をチェック
}

function showGuildToast(q, promotedRank) {
  const npc = GUILD_NPCS[q.npc];
  let html;
  if (promotedRank) {
    html = `🏰 ギルドが格上げ！<br><b>${promotedRank}</b><br>` +
      `<span style="opacity:.75;font-weight:400">${GUILD_NPCS.mimi.icon}「みんなの頑張りのおかげです！」</span>`;
  } else {
    const lines = GUILD_NPC_LINES[q.npc] || [];
    const line = lines.length ? lines[Math.floor(Math.random() * lines.length)] : '';
    html = `📜 依頼を達成！<br>` +
      `<span style="opacity:.85;font-weight:400">${q.title}</span>` +
      (line ? `<br><span style="opacity:.75;font-weight:400">${npc.icon}「${line}」</span>` : '');
  }
  Toast.show(html, { kind: 'multiline', ms: 3000, priority: promotedRank ? 80 : 50 });
}

// ── 今日のおすすめ依頼を1つ選ぶ ──
function guildPickRecommended() {
  // ① 連続記録が途切れた直後 → リスタの「おかえり依頼」
  const kikan = GUILD_QUESTS.find(q => q.id === 'g_kikan');
  if (data.streakWasBroken && guildCanDoToday(kikan)) {
    return { q: kikan, tag:'おかえり依頼', line:'戻ってきたんだね。それだけで、もう十分えらい。' };
  }
  // 候補 = 解放済み・今日まだ・通常クエスト
  const cands = GUILD_QUESTS.filter(q =>
    q.special !== 'comeback' && guildIsUnlocked(q) && guildCanDoToday(q));
  if (!cands.length) return null;
  const byRank = (a, b) => GUILD_RANK_ORDER.indexOf(a.rank) - GUILD_RANK_ORDER.indexOf(b.rank);
  // ② 20時以降で今日まだ0分 → 回復系のやさしい依頼
  const todayMins = (data.history && data.history[todayKey()]) || 0;
  if (new Date().getHours() >= 20 && todayMins === 0) {
    const easy = cands.filter(q => ['回復','精神','暮らし'].includes(q.cat)).sort(byRank)[0];
    if (easy) return { q: easy, tag:'今日はゆるめ',
      line:'今日は、ゆっくりでいい。ひと息つくのも冒険のうちさ。' };
  }
  // ③ 継続中（3日以上）→ ちょっと背伸びした高ランク
  if ((data.streak || 0) >= 3) {
    const q = cands.sort(byRank).reverse()[0];
    return { q, tag:'挑戦の時', line:'いい流れだ。今日は少し、背伸びしてみるか？' };
  }
  // ④ ふだん → 一番やさしいランクから
  const q = cands.sort(byRank)[0];
  return { q, tag:'今日のおすすめ', line:'今のあなたにちょうどいい依頼、ありますよ。' };
}

// ── 1枚のクエストカードHTML ──
// 書く系クエストの入力欄／記録表示を組み立てる共通パーツ
function guildWriteUI(q, context, stateCls) {
  const wid = `${context}:${q.id}`;
  if (q.writable && guildWriteOpen === wid) {
    return `<div class="quest-write">
      <textarea class="quest-write-input" id="qw_${context}_${q.id}" rows="2" maxlength="120" placeholder="${q.hint||''}"></textarea>
      <div class="quest-write-actions">
        <button class="quest-write-cancel" data-write-cancel>やめる</button>
        <button class="quest-write-commit" data-write-commit="${wid}">記録して達成</button>
      </div>
    </div>`;
  }
  if (stateCls === 'done' && q.writable) {
    const note = getGuildNote(q.id, todayKey());
    if (note) return `<div class="quest-done-note">📝 ${escHtml(note)}</div>`;
  }
  return '';
}

function guildQuestCardHTML(q) {
  const npc = GUILD_NPCS[q.npc];
  const reward = `+${q.xp}XP` +
    (q.conf ? `<span class="qr-conf">自信+${q.conf}</span>` : '') +
    (q.special === 'honor' ? `<span class="qr-honor">🎖特別</span>` : '') +
    `<span class="qr-cat">${q.cat}</span>`;
  let stateCls, footRight;
  if (!guildIsUnlocked(q)) {
    stateCls = 'locked';
    footRight = `<div class="quest-lock-cond">🔒 ${q.unlockText || '？？？'}</div>`;
  } else if (!guildCanDoToday(q)) {
    stateCls = 'done';
    footRight = `<div class="quest-done-stamp">達成済</div>`;
  } else {
    stateCls = 'clickable';
    footRight = `<button class="quest-do-btn" data-do="${q.id}">✓ できた</button>`;
  }
  return `<div class="quest-card ${stateCls}">
    <div class="quest-card-rank qr-${q.rank}">
      <span class="qr-letter">${q.rank}</span><span class="qr-label">RANK</span>
    </div>
    <div class="quest-card-main">
      <div class="quest-card-npc">${npc.icon} ${npc.name}</div>
      <div class="quest-card-title">${q.title}</div>
      <div class="quest-card-desc">${q.desc}</div>
      <div class="quest-card-foot">
        <div class="quest-card-reward">${reward}</div>
        ${footRight}
      </div>
    </div>
  </div>`;
}

// ── ギルド画面の描画 ──
function renderGuild() {
  const body = document.getElementById('guild-body');
  if (!body) return;
  const fi  = guildFameInfo();
  const sub = document.getElementById('guild-sub');
  if (sub) sub.textContent = `${fi.name}　•　名声 ${guild.fame}`;

  let html = '';

  // 名声バー
  html += `<div class="guild-fame">
    <div class="guild-fame-top">
      <span class="guild-fame-rank">🏰 ${fi.name}</span>
      <span class="guild-fame-num">${fi.next ? `次の格まで ${fi.next.min - guild.fame}` : '最高ランク！'}</span>
    </div>
    <div class="guild-fame-track"><div class="guild-fame-fill" style="width:0%" data-w="${fi.pct}"></div></div>
  </div>`;

  // ⛩️ 誓いの祠（自分で立てる大目標）
  html += renderVowsSection();

  // 今日のおすすめ依頼
  const rec = guildPickRecommended();
  html += `<div class="guild-sec-title">📌 今日のおすすめ依頼</div>`;
  if (rec) {
    const npc = GUILD_NPCS[rec.q.npc];
    html += `<div class="guild-pick">
      <span class="guild-pick-tag">${rec.tag}</span>
      <div class="quest-card-npc">${npc.icon} ${npc.name}「${rec.line}」</div>
      <div class="quest-card-title">【${rec.q.rank}】${rec.q.title}</div>
      <div class="quest-card-desc">${rec.q.desc}</div>
      <div class="quest-card-foot">
        <div class="quest-card-reward">+${rec.q.xp}XP${rec.q.conf?`<span class="qr-conf">自信+${rec.q.conf}</span>`:''}</div>
        <button class="quest-do-btn" data-do="${rec.q.id}">✓ できた</button>
      </div>
    </div>`;
  } else {
    html += `<div class="guild-empty">今日の依頼は、ぜんぶ達成済み！また明日、ギルドで会おう。</div>`;
  }

  // クエスト掲示板（ランクフィルター）
  html += `<div class="guild-sec-title">📋 クエスト掲示板</div>`;
  const ranksAvail = ['all', ...GUILD_RANK_ORDER];
  html += `<div class="guild-filter">` + ranksAvail.map(r =>
    `<button class="guild-filter-chip${guildFilter===r?' active':''}" data-filter="${r}">${r==='all'?'すべて':r}</button>`
  ).join('') + `</div>`;

  // 並び：解放済み×未達成（ランク昇順）→ 達成済み → ロック
  const list = GUILD_QUESTS.filter(q => guildFilter === 'all' || q.rank === guildFilter);
  const weight = q => {
    if (!guildIsUnlocked(q)) return 2;
    if (!guildCanDoToday(q)) return 1;
    return 0;
  };
  list.sort((a, b) => weight(a) - weight(b)
    || GUILD_RANK_ORDER.indexOf(a.rank) - GUILD_RANK_ORDER.indexOf(b.rank));
  html += list.length
    ? list.map(guildQuestCardHTML).join('')
    : `<div class="guild-empty">このランクの依頼は、まだありません。</div>`;

  body.innerHTML = html;

  // 名声バーをアニメで伸ばす
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const fill = body.querySelector('.guild-fame-fill[data-w]');
    if (fill) fill.style.width = fill.dataset.w + '%';
  }));
}

// ── 開閉・イベント ──
function openGuild() {
  vowFormOpen = false;
  Overlay.open('guild-overlay');
  renderGuild();
}
document.getElementById('guild-btn')?.addEventListener('click', openGuild);
document.getElementById('guild-close-btn')?.addEventListener('click', () =>
  Overlay.close('guild-overlay'));
document.getElementById('guild-overlay')?.addEventListener('click', e => {
  if (e.target === document.getElementById('guild-overlay'))
    Overlay.close('guild-overlay');
});
// クエスト達成・フィルター・誓いの祠（イベント委譲）
document.getElementById('guild-body')?.addEventListener('click', e => {
  // ── 誓いの祠 ──
  if (e.target.closest('[data-vow-open]'))   { vowFormOpen = true;  renderGuild();
    setTimeout(() => document.getElementById('vow-input')?.focus(), 50); return; }
  if (e.target.closest('[data-vow-cancel]')) { vowFormOpen = false; renderGuild(); return; }
  if (e.target.closest('[data-vow-commit]')) {
    commitVow(document.getElementById('vow-input')?.value, document.getElementById('vow-deadline')?.value);
    return;
  }
  const ful = e.target.closest('[data-vow-fulfill]');
  if (ful) { fulfillVow(ful.dataset.vowFulfill); return; }
  const del = e.target.closest('[data-vow-del]');
  if (del) { if (confirm('この誓いを取り下げますか？')) deleteVow(del.dataset.vowDel); return; }

  // ── ギルドのクエスト ──
  const doBtn = e.target.closest('[data-do]');
  if (doBtn) { completeGuildQuest(doBtn.dataset.do); return; }
  const fBtn = e.target.closest('[data-filter]');
  if (fBtn) { guildFilter = fBtn.dataset.filter; renderGuild(); }
});

// 妖精の祝福モーダルを閉じる
document.getElementById('vb-close-btn')?.addEventListener('click', () =>
  Overlay.close('vow-blessing-overlay'));
document.getElementById('vow-blessing-overlay')?.addEventListener('click', e => {
  if (e.target === document.getElementById('vow-blessing-overlay'))
    Overlay.close('vow-blessing-overlay');
});

// ═══════════════════════════════════════════════════════
//  導きの妖精スプライト（絵文字 🧚 → 専用グラフィックへ差し替え）
//  世界樹の緑×ミントの羽を持つ、アプリ世界観に合わせた妖精。
//  複数箇所へ描くため、defのidは呼び出しごとにユニーク化する。
// ═══════════════════════════════════════════════════════
const _FAIRY_INNER = `
  <defs>
    <radialGradient id="glow__U__" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#bbf7d0" stop-opacity=".55"/>
      <stop offset="100%" stop-color="#bbf7d0" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="wing__U__" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a7f3d0" stop-opacity=".9"/>
      <stop offset="100%" stop-color="#67e8f9" stop-opacity=".45"/>
    </linearGradient>
    <linearGradient id="dress__U__" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#86efac"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
    <radialGradient id="hair__U__" cx="40%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="33" r="30" fill="url(#glow__U__)"/>
  <g opacity="0.9" stroke="#5eead4" stroke-width="0.8">
    <path d="M30 30 C 8 14, 4 30, 16 36 C 22 39, 28 36, 30 32 Z" fill="url(#wing__U__)"/>
    <path d="M30 34 C 10 44, 10 56, 22 52 C 28 50, 30 42, 30 36 Z" fill="url(#wing__U__)"/>
    <path d="M34 30 C 56 14, 60 30, 48 36 C 42 39, 36 36, 34 32 Z" fill="url(#wing__U__)"/>
    <path d="M34 34 C 54 44, 54 56, 42 52 C 36 50, 34 42, 34 36 Z" fill="url(#wing__U__)"/>
  </g>
  <path d="M32 36 C 27 36, 25 50, 24 54 C 28 57, 36 57, 40 54 C 39 50, 37 36, 32 36 Z" fill="url(#dress__U__)" stroke="#1e7a52" stroke-width="1"/>
  <circle cx="25" cy="44" r="2.4" fill="#ffe3bc" stroke="#1e7a52" stroke-width="0.7"/>
  <circle cx="39" cy="44" r="2.4" fill="#ffe3bc" stroke="#1e7a52" stroke-width="0.7"/>
  <circle cx="32" cy="22" r="13" fill="url(#hair__U__)" stroke="#d4870f" stroke-width="0.6"/>
  <circle cx="32" cy="24" r="10.5" fill="#ffe7c4" stroke="#caa46a" stroke-width="0.6"/>
  <path d="M22 21 C 23 14, 31 13, 32 18 C 30 16, 26 17, 23.5 21 Z" fill="url(#hair__U__)" stroke="#b45309" stroke-width="0.7"/>
  <path d="M42 21 C 41 14, 33 13, 32 18 C 34 16, 38 17, 40.5 21 Z" fill="url(#hair__U__)" stroke="#b45309" stroke-width="0.7"/>
  <path d="M32 14 C 33 16, 33 18, 32 19 C 31 18, 31 16, 32 14 Z" fill="url(#hair__U__)"/>
  <circle cx="22" cy="27" r="2.4" fill="url(#hair__U__)"/>
  <circle cx="42" cy="27" r="2.4" fill="url(#hair__U__)"/>
  <ellipse cx="27.5" cy="25" rx="2.6" ry="3.3" fill="#3a2b24"/>
  <ellipse cx="36.5" cy="25" rx="2.6" ry="3.3" fill="#3a2b24"/>
  <circle cx="26.6" cy="23.8" r="1" fill="#fff"/>
  <circle cx="35.6" cy="23.8" r="1" fill="#fff"/>
  <circle cx="28.2" cy="26.2" r="0.6" fill="#fff" opacity=".8"/>
  <circle cx="37.2" cy="26.2" r="0.6" fill="#fff" opacity=".8"/>
  <ellipse cx="24.5" cy="28" rx="2" ry="1.3" fill="#fca5a5" opacity=".7"/>
  <ellipse cx="39.5" cy="28" rx="2" ry="1.3" fill="#fca5a5" opacity=".7"/>
  <path d="M30.5 29.5 Q32 31.2 33.5 29.5" fill="none" stroke="#c2683f" stroke-width="0.9" stroke-linecap="round"/>
  <line x1="41" y1="43" x2="46" y2="37" stroke="#fcd34d" stroke-width="1.2" stroke-linecap="round"/>
  <g transform="translate(46 36)">
    <circle r="2.4" fill="#fffbeb"/>
    <circle r="3.8" fill="#fde68a" opacity=".4"/>
    <path d="M0 -5 L1 -1 L5 0 L1 1 L0 5 L-1 1 L-5 0 L-1 -1 Z" fill="#fef9c3"/>
  </g>
  <circle cx="14" cy="20" r="1" fill="#fef08a"/>
  <circle cx="50" cy="50" r="1.2" fill="#a7f3d0"/>
  <circle cx="18" cy="48" r="0.9" fill="#bae6fd"/>`;

let _fairyUid = 0;
function fairySVG(px) {
  const u = 'fy' + (++_fairyUid);
  return `<svg viewBox="0 0 64 64" width="${px}" height="${px}" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">${_FAIRY_INNER.replace(/__U__/g, u)}</svg>`;
}

// 🧚 が大きく出る箇所を専用グラフィックへ差し替え（小さなヘッダー絵文字等は据え置き）
function paintFairySprites() {
  const spots = [
    ['.fairy-sprite', 92],   // 世界樹の妖精モーダル
    ['.vb-fairy', 88],       // 誓いの祝福
    ['.onboard-fairy', 46],  // はじめの一歩カード
    ['.fg-sprite', 26],      // 導きの妖精ガイドの見出し
  ];
  spots.forEach(([sel, px]) => {
    document.querySelectorAll(sel).forEach(el => {
      if (el.dataset.fairyPainted) return;
      el.innerHTML = fairySVG(px);
      el.dataset.fairyPainted = '1';
    });
  });
}
paintFairySprites();

// ═══════════════════════════════════════════════════════
//  🎁 ログインボーナス（1日1回）
//  画面を開いた日の最初に「連続ログインN日目」を強調して登場。
//  「受け取る」→ ボーナスがヘッダーの🧚へ吸い込まれ、ヘッダーが豪華に変化。
// ═══════════════════════════════════════════════════════
function _heroGreeting() {
  const h = new Date().getHours();
  if (h >= 5  && h < 11) return ['☀️', 'おはようございます'];
  if (h >= 11 && h < 17) return ['🌤', 'おかえりなさい'];
  if (h >= 17 && h < 22) return ['🌆', 'おかえりなさい'];
  return ['🌙', '今夜もおつかれさま'];
}

// 連続ログイン日数（学習ストリークとは別。アプリを開いた日でカウント）
// ※ 旧 _computeLoginStreak()（開いた日で数える「連続ログイン日数」）は廃止した。
//    学習の連続(data.streak)と2本走っていたため、久しぶりに開いた日に
//    ホームは「連続日数 0」・モーダルは「連続ログイン 1日目」と、
//    同じ画面で違う数字が出ていた。連続の表示は data.streak に一本化する。
//    gq_login_streak / gq_login_last はもう書き込まない（バッジ条件にも未使用）。

// ログインボーナスのXP（一律・少額）。
//
// 以前は 20 + 連続日数×10（最大120）＋節目ボーナス（+80/+300）で最大420XPあり、
// 25分の集中(25XP)の16.8倍だった。しかも連続日数は「開いた日」で数えるので、
// 学習を1秒もしなくても毎日120XPが入り続ける状態だった。
// この枠は timer.js の FIRST_SESSION_XP（今日はじめての集中）へ移してある。
// ここは「毎日開いてくれてありがとう」の会釈程度に留める。
const LOGIN_BONUS_XP = 20;

function _loginBonusXP() {
  return { xp: LOGIN_BONUS_XP, milestone: '' };
}

// ヘッダー（赤枠）を豪華な見た目に変える。当日中は維持
function applyHeaderLuxe(burst) {
  const hdr = document.querySelector('#app > header');
  if (!hdr) return;
  hdr.classList.add('header-luxe');
  safeSetItem('gq_header_luxe', todayKey());
  if (burst) {
    const layer = document.createElement('div');
    layer.className = 'hdr-spark-layer';
    const cols = ['#fde68a', '#fcd34d', '#a7f3d0', '#fff'];
    for (let i = 0; i < 14; i++) {
      const s = document.createElement('span');
      s.className = 'hdr-spark';
      s.style.left = (8 + Math.random() * 84) + '%';
      s.style.top  = (15 + Math.random() * 70) + '%';
      s.style.background = cols[i % cols.length];
      s.style.animationDelay = (Math.random() * 0.4).toFixed(2) + 's';
      layer.appendChild(s);
    }
    hdr.appendChild(layer);
    setTimeout(() => layer.remove(), 2200);
  }
}

let _pendingLoginXP = 0;
function renderLoginBonus(streak, reward) {
  const card = document.getElementById('login-bonus-card');
  if (!card) return;
  const [gicon, gtext] = _heroGreeting();
  const nm = adventurerName();
  const si = getAvatarStageIndex(data.level);
  const stage = AVATAR_STAGES[si];
  const face = (AV_FACE_FRAME[avatarType] || AV_FACE_FRAME.A).src;

  // 週の進み（7日マイルストーンに向けたドット。7日目は宝箱）
  const inWeek = streak > 0 ? ((streak - 1) % 7) + 1 : 0;   // 0..7
  let dots = '';
  for (let i = 1; i <= 7; i++) {
    const on = i <= inWeek;
    dots += i === 7
      ? `<span class="lb-dot lb-dot-gift ${on ? 'on' : ''}">🎁</span>`
      : `<span class="lb-dot ${on ? 'on' : ''}"></span>`;
  }

  // まだ連続が始まっていない日に「0日目」と突きつけない。前を向いた言葉にする。
  const streakBlock = streak > 0
    ? `<div class="lb-streak-label">🔥 連続学習</div>
       <div class="lb-streak-num"><b>${streak}</b><span>日目</span></div>
       <div class="lb-dots">${dots}</div>`
    : `<div class="lb-streak-label lb-streak-start">🌱 今日から、はじめよう</div>
       <div class="lb-dots">${dots}</div>`;

  card.innerHTML = `
    <div class="lb-sparkles" id="lb-sparkles"></div>
    <div class="lb-badge">${gicon} ${gtext}、${escHtml(nm)}</div>
    <div class="lb-avatar" style="--ring:${stage.c1}">
      <img src="${face}" alt="" onerror="this.style.display='none'">
      <span class="lb-stage" style="background:linear-gradient(135deg,${stage.c1},${stage.c2})">${stage.title}・Lv${data.level}</span>
    </div>
    ${streakBlock}
    <div class="lb-divider"><span>ログインボーナス</span></div>
    ${reward.milestone ? `<div class="lb-milestone">${reward.milestone}</div>` : ''}
    <div class="lb-reward">
      <div class="lb-orb">✨</div>
      <div class="lb-reward-xp">+${reward.xp} <small>XP</small></div>
    </div>
    <button class="lb-claim" id="lb-claim-btn">受け取る</button>`;

  _lbSparkles();
  document.getElementById('lb-claim-btn').addEventListener('click', claimLoginBonus);
}

// きらめきの粒を撒く（通常のログインボーナスと「おかえり」画面の共用）
function _lbSparkles() {
  const spk = document.getElementById('lb-sparkles');
  if (!spk) return;
  const cols = ['#fde68a', '#a7f3d0', '#bae6fd', '#fff'];
  let html = '';
  for (let i = 0; i < 14; i++) {
    html += `<span class="hw-spk" style="left:${5 + Math.random()*90}%;top:${6 + Math.random()*86}%;
      --dl:${(Math.random()*2.5).toFixed(2)}s;--sz:${(3 + Math.random()*4).toFixed(1)}px;
      background:${cols[i % cols.length]}"></span>`;
  }
  spk.innerHTML = html;
}

// ── 「おかえり」画面 ────────────────────────────────────
// 連続が切れた状態で戻ってきた日は、通常のログインボーナス
//（🔥連続ログイン 1日目）の代わりにこちらを出す。
// 理由: 久しぶりに開いた人がアプリから最初に受け取る情報が
//       「連続1日目」「連続日数0」＝どちらも“失ったもの”の通知だと、
//       せっかく開いたその日に再離脱する。失ったものではなく
//       「残っているもの」を最初に見せる。

// 前回“学習した”日から何日空いたか（0=今日すでに学習, 1=昨日学習）
function _daysSinceLastStudy() {
  const last = data.streakLastDate;
  if (!last) return 0;
  const ms = new Date(todayKey() + 'T00:00:00') - new Date(last + 'T00:00:00');
  return Math.max(0, Math.round(ms / 86400000));
}

// 「連続が切れた状態で戻ってきた日」か。
// 守りの盾で守られた場合は streak が残るので、ここには入らない（祝う画面のままでよい）
function _isComebackToday() {
  return _daysSinceLastStudy() >= 2 && (data.streak || 0) === 0 && (data.sessions || 0) > 0;
}

function renderComebackWelcome(away, reward) {
  const card = document.getElementById('login-bonus-card');
  if (!card) return;
  const nm    = adventurerName();
  const stage = AVATAR_STAGES[getAvatarStageIndex(data.level)];
  const face  = (AV_FACE_FRAME[avatarType] || AV_FACE_FRAME.A).src;
  const buddy = (window.Otomon && window.Otomon.getActiveOtomon)
    ? window.Otomon.getActiveOtomon() : null;

  const mins = data.totalMinutes || 0;
  const totalText = mins >= 60 ? `${Math.floor(mins / 60)}時間${mins % 60}分` : `${mins}分`;
  const awayText  = away >= 30 ? `${Math.floor(away / 30)}か月ぶり` : `${away}日ぶり`;

  card.innerHTML = `
    <div class="lb-sparkles" id="lb-sparkles"></div>
    <div class="lb-badge">🌿 おかえりなさい、${escHtml(nm)}</div>
    <div class="lb-avatar" style="--ring:${stage.c1}">
      <img src="${face}" alt="" onerror="this.style.display='none'">
      <span class="lb-stage" style="background:linear-gradient(135deg,${stage.c1},${stage.c2})">${stage.title}・Lv${data.level}</span>
    </div>
    <div class="cb-away">${awayText}</div>
    <div class="cb-line">戻ってきたこと自体が、もう一歩です。</div>
    <div class="lb-divider"><span>ぜんぶ残っています</span></div>
    <div class="cb-kept">
      <div class="cb-kept-item"><b>Lv ${data.level}</b><span>レベル</span></div>
      <div class="cb-kept-item"><b>${totalText}</b><span>これまでの歩み</span></div>
      ${buddy ? `<div class="cb-kept-item"><b>${buddy.emoji || '🐾'}</b><span>${escHtml(buddy.name)}</span></div>` : ''}
    </div>
    <div class="lb-divider"><span>おかえりボーナス</span></div>
    <div class="lb-reward">
      <div class="lb-orb">✨</div>
      <div class="lb-reward-xp">+${reward.xp} <small>XP</small></div>
    </div>
    <button class="lb-claim" id="lb-claim-btn">また、はじめる</button>`;

  _lbSparkles();
  document.getElementById('lb-claim-btn').addEventListener('click', claimLoginBonus);
}

function claimLoginBonus() {
  const overlay = document.getElementById('login-bonus-overlay');
  const orb     = document.querySelector('#login-bonus-card .lb-orb');
  const target  = document.getElementById('fairy-guide-btn');   // ヘッダーの🧚
  // 報酬付与＋本日受け取り済みに
  if (_pendingLoginXP > 0 && typeof addBonusXP === 'function') addBonusXP(_pendingLoginXP);
  safeSetItem('gq_loginbonus_seen', todayKey());

  const finish = () => {
    if (target) { target.classList.add('fairy-absorb'); setTimeout(() => target.classList.remove('fairy-absorb'), 1000); }
    applyHeaderLuxe(true);
    Overlay.close('login-bonus-overlay');
    overlay.classList.remove('lb-claiming');
  };

  // 🧚へ吸い込まれる飛翔エフェクト
  if (orb && target && document.visibilityState === 'visible') {
    const s = orb.getBoundingClientRect(), t = target.getBoundingClientRect();
    const fly = document.createElement('div');
    fly.className = 'lb-fly'; fly.textContent = '✨';
    fly.style.left = (s.left + s.width / 2) + 'px';
    fly.style.top  = (s.top + s.height / 2) + 'px';
    document.body.appendChild(fly);
    overlay.classList.add('lb-claiming');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fly.style.left = (t.left + t.width / 2) + 'px';
      fly.style.top  = (t.top + t.height / 2) + 'px';
      fly.style.transform = 'translate(-50%,-50%) scale(.25)';
      fly.style.opacity = '.15';
    }));
    setTimeout(() => { fly.remove(); finish(); }, 800);
  } else {
    finish();
  }
}

function maybeShowLoginBonus() {
  const today = todayKey();
  // 既に今日受け取り済み → ヘッダーは豪華なまま維持して終了
  if (localStorage.getItem('gq_loginbonus_seen') === today) {
    if (localStorage.getItem('gq_header_luxe') === today) applyHeaderLuxe(false);
    return;
  }
  // 召喚前・完全な新規（記録ゼロ）では出さない（はじめの一歩カードに任せる）
  const summoned = localStorage.getItem('gq_summoned') === '1';
  if (!summoned && !(data.sessions > 0)) return;

  const streak = data.streak || 0;   // 学習の連続日数（開いた日ではなく、学習した日）
  const reward = _loginBonusXP();
  _pendingLoginXP = reward.xp;
  // 久しぶりに戻ってきた日は「おかえり」画面に差し替える（喪失の通知を最初に出さない）
  if (_isComebackToday()) renderComebackWelcome(_daysSinceLastStudy(), reward);
  else                    renderLoginBonus(streak, reward);
  // 中身（連続日数・おかえり判定）は起動時点で決め、開くのだけ待つ。
  // 待ち始めるのは時間切れの集中の復元より後（afterAllScripts は登録順。復元が先に焚き火を開く）
  afterAllScripts(() => _openLoginBonusWhenClear(today, 0));
}

// ⚠️ 他の画面が開いている間は重ねずに待つ（2026-11-02 ヨージ報告「ボーナスが2回表示される」）。
//    起動時に、閉じている間に時間が来たセッションを復元すると（restoreTimerSession, afterAllScripts）
//    その場で告が開く。先にボーナスを開いていると、告が「上」に積まれてボーナスは inert
//    （見えるのに押せない）になって消え、告と世界樹を閉じたあとに受け取られないまま再登場していた。
//    告→世界樹の間は 420ms だけ何も開いていない瞬間があるので、500ms 間隔で
//    「2回続けて空いていた」ときにだけ開く。
const LOGIN_BONUS_WAIT_MS = 500;
function _openLoginBonusWhenClear(today, clearCount) {
  if (localStorage.getItem('gq_loginbonus_seen') === today) return;
  if (Overlay.topId()) {
    setTimeout(() => _openLoginBonusWhenClear(today, 0), LOGIN_BONUS_WAIT_MS);
    return;
  }
  if (clearCount < 1) {
    setTimeout(() => _openLoginBonusWhenClear(today, clearCount + 1), LOGIN_BONUS_WAIT_MS);
    return;
  }
  const overlay = document.getElementById('login-bonus-overlay');
  Overlay.open('login-bonus-overlay');
  // 背景タップで閉じる（受け取らずに閉じても、その日は再表示しない）
  overlay.onclick = (e) => {
    if (e.target === overlay) { safeSetItem('gq_loginbonus_seen', today); Overlay.close('login-bonus-overlay'); }
  };
}
maybeShowLoginBonus();

// ═══════════════════════════════════════════════════════
//  ⚠ 緊急依頼（すごろくのイベントマス）  docs/spec_urgent_quest.md
// ═══════════════════════════════════════════════════════
//  特別感は「演出」で出し、「プレッシャー」では出さない。
//  ・いつでも断れる。断っても何も減らない（判断基準4）
//  ・期限は切れても何も失わない。責める文言を出さない
//  ・完了は全画面を奪わずToastで出す。セッション直後の祝福渋滞を避ける（判断基準3）
const URGENT_RATE  = 1 / 3;      // イベントマスで発生する割合。残りは従来どおり卵
const URGENT_DAYS  = 3;          // 受注から何日で取り下げるか
const URGENT_REWARD = { 1:{ xp:30, wake:0 }, 2:{ xp:50, wake:1 }, 3:{ xp:80, wake:2 } };

const URGENT_QUESTS = [
  { id:'uq_deep45',  star:3, kind:'session_mins',  need:45,
    title:'長考の試練',     desc:'45分の集中を1本やりきる',          flavor:'腰を据えるほど、見える景色が変わる。' },
  { id:'uq_deep30',  star:2, kind:'session_mins',  need:30,
    title:'静寂の狩り',     desc:'30分の集中を1本やりきる',          flavor:'音のない時間が、いちばん濃い。' },
  { id:'uq_twice',   star:2, kind:'session_count', need:2,
    title:'二度の挑戦',     desc:'今日のうちに2回学習する',          flavor:'一度で終わらせない日が、力になる。' },
  { id:'uq_morning', star:2, kind:null,
    title:'暁の出立',       desc:'朝10時までに学習を始める',          flavor:'朝の一歩は、一日ぶんの重さがある。' },
  { id:'uq_weak',    star:3, kind:null,
    title:'苦手との対峙',   desc:'いちばん手がのびないジャンルを15分', flavor:'逃げ続けたものほど、倒したとき大きい。' },
  { id:'uq_teach',   star:3, kind:null,
    title:'継承の儀',       desc:'学んだことを誰かに一言説明する',     flavor:'人に渡せた知識だけが、自分のものになる。' },
  { id:'uq_tidy',    star:1, kind:null,
    title:'拠点の整備',     desc:'机の上を60秒で片づける',            flavor:'狩りの前に、拠点を整える。' },
  { id:'uq_plan',    star:1, kind:null,
    title:'進路の見定め',   desc:'明日やることを1つだけ決める',        flavor:'決めておくと、明日の自分が速い。' },
  { id:'uq_review',  star:2, kind:null,
    title:'記録の読み返し', desc:'先週の自分の記録を見返す',          flavor:'積み上げは、振り返って初めて見える。' },
  { id:'uq_restart', star:1, kind:null,
    title:'再起の狼煙',     desc:'まず1分だけ机に向かう',             flavor:'小さく始めた者が、遠くまで行く。' },
];
const URGENT_BY_ID = Object.fromEntries(URGENT_QUESTS.map(q => [q.id, q]));

function loadUrgentQuest() {
  try { return JSON.parse(localStorage.getItem('gq_urgent_quest') || 'null'); }
  catch (e) { return null; }
}
function saveUrgentQuest(u) { safeSetItem('gq_urgent_quest', JSON.stringify(u)); }
function clearUrgentQuest()  { try { localStorage.removeItem('gq_urgent_quest'); } catch (e) {} }

function urgentDueDate(days) {
  const d = new Date(); d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function urgentDaysLeft(u) {
  if (!u || !u.dueDate) return 0;
  const due = new Date(u.dueDate + 'T23:59:59');
  return Math.max(0, Math.ceil((due - Date.now()) / 86400000));
}
function urgentStars(n) {
  return '<span class="uq-s on">★</span>'.repeat(n) + '<span class="uq-s">★</span>'.repeat(3 - n);
}
function urgentRewardText(star) {
  const r = URGENT_REWARD[star] || URGENT_REWARD[1];
  return `報酬 +${r.xp} XP` + (r.wake ? ` ／ 🔆 目覚めアイテム ×${r.wake}` : '');
}

// すごろくのイベントマスから呼ばれる。発生させたら true を返す（core.js が文言を変える）
function maybeStartUrgentQuest() {
  if (loadUrgentQuest()) return null;              // 受注中は出さない＝常に1件
  if (Math.random() > URGENT_RATE) return null;
  const q = URGENT_QUESTS[Math.floor(Math.random() * URGENT_QUESTS.length)];
  showUrgentOverlay(q);
  return q;
}

function showUrgentOverlay(q) {
  const panel = document.getElementById('urgent-panel');
  if (!panel) return;
  document.getElementById('uq-star').innerHTML   = urgentStars(q.star);
  document.getElementById('uq-title').textContent  = q.title;
  document.getElementById('uq-desc').textContent   = q.desc;
  document.getElementById('uq-flavor').textContent = `「${q.flavor}」`;
  document.getElementById('uq-reward').textContent = urgentRewardText(q.star);
  document.getElementById('uq-accept-btn').onclick = () => {
    saveUrgentQuest({ id:q.id, acceptedAt:Date.now(), dueDate:urgentDueDate(URGENT_DAYS), done:false });
    Overlay.close('urgent-overlay');
    renderUrgentCard();
    Toast.show('⚔ 依頼を受けた。ホームに書き付けを貼っておく。', { ms:2600, priority:55 });
  };
  // 断っても何も減らさない。記録も残さない（基準4）
  document.getElementById('uq-decline-btn').onclick = () => Overlay.close('urgent-overlay');
  Overlay.open('urgent-overlay');
}

// ── ホームのカード（オトモンクエストカードと同じ作り方）──
function injectUrgentCard() {
  if (document.getElementById('urgent-quest-card')) return;
  const card = document.createElement('div');
  card.className = 'glass';
  card.id = 'urgent-quest-card';
  card.style.display = 'none';
  card.innerHTML = '<div class="quest-header">⚠ 緊急依頼</div><div id="urgent-quest-body"></div>';
  // 「きょう」層の常設枠へ。⚠️ #layer-now には入れない（STARTまでの秒数を伸ばさない・基準2）
  const holder = document.getElementById('layer-today-always');
  if (holder) holder.prepend(card);
  else (document.querySelector('main') || document.body).appendChild(card);
}

function renderUrgentCard() {
  injectUrgentCard();
  const card = document.getElementById('urgent-quest-card');
  if (!card) return;
  const u = loadUrgentQuest();
  const q = u && URGENT_BY_ID[u.id];
  if (!u || !q) { card.style.display = 'none'; return; }
  card.style.display = '';
  const left = urgentDaysLeft(u);
  document.getElementById('urgent-quest-body').innerHTML =
    `<div class="uq-card-star">${urgentStars(q.star)}</div>` +
    `<div class="uq-card-title">${q.title}</div>` +
    `<div class="uq-card-desc">${q.desc}</div>` +
    `<div class="uq-card-meta">${urgentRewardText(q.star)}　／　あと${left}日</div>` +
    `<button class="uq-card-btn" id="uq-done-btn">✓ 達成した</button>`;
  const btn = document.getElementById('uq-done-btn');
  if (btn) btn.onclick = () => completeUrgentQuest();
}

function completeUrgentQuest() {
  const u = loadUrgentQuest();
  const q = u && URGENT_BY_ID[u.id];
  if (!u || !q || u.done) return;
  const r = URGENT_REWARD[q.star] || URGENT_REWARD[1];
  clearUrgentQuest();
  renderUrgentCard();
  addBonusXP(r.xp);
  // 目覚めアイテム（otomon.js は後から読まれるので存在確認してから・掟2）
  const got = [];
  for (let i = 0; i < r.wake; i++) {
    if (!(window.Otomon && window.Otomon.grantRandomWakeItem)) break;
    try { const g = window.Otomon.grantRandomWakeItem(); if (g) got.push(`${g.emoji}${g.name}`); } catch (e) {}
  }
  Toast.show(`⚔ 緊急依頼 達成！<br><span style="opacity:.85;font-weight:400">${q.title}</span>` +
    `<br><span style="opacity:.75;font-weight:400">+${r.xp} XP` +
    (got.length ? ` ／ 🔆 ${got.join(' ')}` : '') + '</span>',
    { kind:'multiline', ms:3600, priority:70 });
}

// 期限切れ：静かに取り下げる。❌「失敗」「達成できませんでした」は使わない（基準4）
function checkUrgentExpiry() {
  const u = loadUrgentQuest();
  if (!u) return;
  if (urgentDaysLeft(u) > 0) return;
  clearUrgentQuest();
  renderUrgentCard();
  Toast.show('依頼は取り下げられました。また声がかかります。', { ms:3000, priority:40 });
}

// 自動達成（時間・回数の条件だけ。それ以外は手動の「✓ 達成した」のみ）
GQ.on('session:complete', ({ mins }) => {
  const u = loadUrgentQuest();
  const q = u && URGENT_BY_ID[u.id];
  if (!u || !q || !q.kind) return;
  if (q.kind === 'session_mins' && (mins || 0) >= q.need) { completeUrgentQuest(); return; }
  if (q.kind === 'session_count') {
    const today = (data.historyDetails && data.historyDetails[todayKey()]) || null;
    const n = today && today.sessions ? today.sessions : 0;
    if (n >= q.need) completeUrgentQuest();
  }
});
GQ.on('day:changed', () => setTimeout(checkUrgentExpiry, 0));

renderUrgentCard();
checkUrgentExpiry();

window.handleBoardClose = handleBoardClose;
window.UNLOCK_DEFS = UNLOCK_DEFS;
window.evaluateUnlocks = evaluateUnlocks;
window.renderOnboarding = renderOnboarding;
window.TIMELOG_CATS = TIMELOG_CATS;
window._tlCat = _tlCat;
window._tlToMin = _tlToMin;
window._tlDur = _tlDur;
window._tlFmtH = _tlFmtH;
window._tlPopulateDrums = _tlPopulateDrums;
window._tlSetTime = _tlSetTime;
window.renderTimelogPalette = renderTimelogPalette;
window.openTimelogModal = openTimelogModal;
window.renderTimelog = renderTimelog;
window.applyRoutineToday = applyRoutineToday;
window.renderRoutine = renderRoutine;
window.initTimelogExtras = initTimelogExtras;
window.renderEquipmentModal = renderEquipmentModal;
window.showEquipmentGetModal = showEquipmentGetModal;
window.guildPickRecommended = guildPickRecommended;
window.maybeStartUrgentQuest = maybeStartUrgentQuest;
window.renderUrgentCard = renderUrgentCard;
window.completeUrgentQuest = completeUrgentQuest;

// ═══════════════════════════════════════════════════════
//  新しい版が出ていないか確認する
// ═══════════════════════════════════════════════════════
//  ?v=guild-N のキャッシュ対策は「index.html が読み直されたとき」しか効かない。
//  ホーム画面に置いたアプリはアイコンを押しても前の画面を再開するだけで、
//  ページを読み直さないことがある。そうなると古い版に固定されたままになる
//  （2026-08-23 ヨージのiPhoneで発生。PCとcurlは新しいのにスマホだけ古かった）。
//  そこでアプリに戻ってきたタイミングで version.json を見に行き、番号が違えば
//  画面下に帯を出す。
//  ★勝手に読み直さない。タイマー計測中に画面が飛ぶほうが事故が大きいので、
//    読み直すかどうかは必ず本人に押してもらう。

// いま動いている版。index.html の ?v=guild-N が唯一の出どころ
const GQ_BUILD = (() => {
  const el = document.querySelector('link[href*="app.css?v="]');
  const m  = el && (el.getAttribute('href') || '').match(/v=(guild-\d+)/);
  return m ? m[1] : '';
})();

let _buildCheckAt   = 0;
let _buildCheckBusy = false;

function checkForNewBuild() {
  if (!GQ_BUILD || _buildCheckBusy) return;
  const now = Date.now();
  if (now - _buildCheckAt < 60000) return;   // 確認は1分に1回まで（通信の無駄打ちを防ぐ）
  _buildCheckAt = now;                       // 失敗しても連打しないよう、先に立てる
  _buildCheckBusy = true;
  // vcheck 付きのURLはサービスワーカーが横取りしない約束（sw.js 参照）。
  // no-store と合わせて、必ずサーバーの最新を見に行く。
  fetch('version.json?vcheck=' + now, { cache: 'no-store' })
    .then(res => (res && res.ok) ? res.json() : null)
    .then(json => {
      const latest = json && json.version;
      if (latest && latest !== GQ_BUILD && latest !== _dismissedBuild) showUpdateBar(latest);
    })
    .catch(() => {})                         // オフライン等。次に戻ってきたとき確認する
    .finally(() => { _buildCheckBusy = false; });
}

let _pendingBuild   = null;  // 見つかった新しい版（帯を出しておくべき状態）
let _dismissedBuild = null;  // 「あとで」と言われた版。この起動中は蒸し返さない
let _barKeeper      = null;  // モーダルの開閉を見張るタイマー

function showUpdateBar(latest) {
  const msg = document.getElementById('update-bar-msg');
  if (!msg) return;
  _pendingBuild = latest;
  msg.textContent = latest;
  if (!_barKeeper) _barKeeper = setInterval(syncUpdateBar, 800);
  syncUpdateBar();
}

// ⚠️ この帯は OverlayManager の外にいる浮きカード（body直下・position:fixed）。
//    モーダルが開くと OverlayManager が body 直下の要素をすべて inert にするため、
//    巻き添えで「見えているのに押せない」状態のまま画面下に居座る。
//    出す瞬間に閉じているかを一度見るだけでは足りない。あとからモーダルが
//    開くほうが多いため（実際、召喚オンボーディングで再現した）、
//    開いている間はずっと引っ込め、閉じたらまた出す＝見張り続ける必要がある。
function syncUpdateBar() {
  const bar = document.getElementById('update-bar');
  if (!bar) return;
  if (!_pendingBuild) { bar.classList.remove('show'); return; }
  const overlayOpen = (typeof Overlay !== 'undefined' && Overlay.topId) ? !!Overlay.topId() : false;
  bar.classList.toggle('show', !overlayOpen);
}

// 「あとで」＝この版についてはこの起動中もう出さない（読み直せば自然に消える）
function dismissUpdateBar() {
  _dismissedBuild = _pendingBuild;
  _pendingBuild = null;
  clearInterval(_barKeeper); _barKeeper = null;
  document.getElementById('update-bar')?.classList.remove('show');
}

document.getElementById('update-bar-x')?.addEventListener('click', dismissUpdateBar);
document.getElementById('update-bar-now')?.addEventListener('click', () => {
  dismissUpdateBar();
  // サービスワーカーも新しいものに入れ替えてから読み直す。
  // 入れ替えが終わらなくても必ず読み直せるよう、時間で打ち切る。
  try { navigator.serviceWorker?.getRegistration().then(r => r && r.update()).catch(() => {}); } catch (e) {}
  setTimeout(() => location.reload(), 1200);
});

// アプリに戻ってきたとき／ブラウザが前の画面を復元したとき／起動から少し経ったとき
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForNewBuild(); });
window.addEventListener('pageshow', e => { if (e.persisted) checkForNewBuild(); });
setTimeout(checkForNewBuild, 3000);

// 設定の「Growth Quest について」に、いま動いている版を出す
(() => {
  const el = document.getElementById('about-build');
  if (el) el.textContent = GQ_BUILD || '不明';
})();

window.GQ_BUILD = GQ_BUILD;
window.checkForNewBuild = checkForNewBuild;
})();

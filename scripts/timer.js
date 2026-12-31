// ═══════════════════════════════════════════════════════
//  TIMER STATE
// ═══════════════════════════════════════════════════════
// IIFE外に残す: 仕様§4の急所3。再代入される共有状態なので古い値を公開しない。
let currentMode = settings.defaultMode;
let remaining = 0;
let elapsed = 0;

(function () {
// 🌅 今日はじめての集中に付くボーナスXP。
// ログインボーナス（開くだけで最大420XP）から重心を移すために新設した枠。
// ここを増減させると「学習した日」の手応えが直接変わる調整つまみ。
const FIRST_SESSION_XP = 80;


let timerState = 'idle'; // idle | running | paused
let intervalId = null;
let sessionMinutes = 0;
let sessionStartLevel = 0;
// wall-clock精度タイマー（バックグラウンド対応）
let timerStartWall  = null;  // 最後にstart/resumeした時刻
let timerPausedSec  = 0;     // 一時停止前の累計秒
let breakStartWall  = null;  // 休憩の開始時刻
let breakStartRemain = 0;    // 休憩の残り秒（開始時点）
let pipWin = null;           // Picture-in-Pictureウィンドウ

const timerDisplay = document.getElementById('timer-display');
const phaseLabel = document.getElementById('phase-label');
const startBtn = document.getElementById('start-btn');
const timeWrapper = document.getElementById('time-wrapper');
const breakBanner = document.getElementById('break-banner');
const breakTimerDisplay = document.getElementById('break-timer-display');

function fmtTime(sec) {
  if (sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

// ── wall-clock ヘルパー ──────────────────────────────────
function getTimerElapsedSec() {
  if (!timerStartWall) return timerPausedSec;
  return timerPausedSec + Math.floor((Date.now() - timerStartWall) / 1000);
}
function getBreakRemainSec() {
  if (!breakStartWall) return breakStartRemain;
  return Math.max(0, breakStartRemain - Math.floor((Date.now() - breakStartWall) / 1000));
}

// ── 集中サポート（任意・初期OFF） ─────────────────────────
// Webページからは端末のおやすみモードを切りかえられない。手順を見せるだけで、
// 時間の計算・記録・終了音・通知には一切触らない。
const focusSupportSwitch = document.getElementById('focus-support-switch');
const focusSupportNote = document.getElementById('focus-support-note');
focusSupportSwitch.checked = settings.focusSupport;
focusSupportSwitch.addEventListener('change', () => {
  settings.focusSupport = focusSupportSwitch.checked;
  saveSettings(settings);
});
document.getElementById('focus-support-close').addEventListener('click', () => {
  focusSupportNote.hidden = true;
  startBtn.focus({ preventScroll: true });
});

// 実物のアニメーション・時間・ボタンを移す。複製しないので計測や操作は1つのまま。
const focusHomeSlots = [];
function syncFloatingTimer() {
  const overlay = document.getElementById('focus-session-overlay');
  const content = document.getElementById('focus-active-content');
  if (!overlay || !content) return;
  const active = timerState !== 'idle';
  if (!active) {
    focusSupportNote.hidden = true;
    focusHomeSlots.forEach(({ node, home }) => {
      if (node.parentNode === content) home.parentNode.insertBefore(node, home);
    });
    Overlay.close('focus-session-overlay');
    overlay.classList.remove('journey-session');
    document.body.classList.remove('focus-session-open');
    return;
  }

  // 起動時に別の案内が開いている場合は、閉じるまで待つ。
  if (!overlay.classList.contains('open') && !Overlay.topId()) {
    if (!focusHomeSlots.length) {
      [document.getElementById('anim-stage'), timeWrapper,
        document.querySelector('#timer-card > .timer-btns')].forEach(node => {
        const home = document.createComment('集中終了後に戻す位置');
        node.before(home);
        focusHomeSlots.push({ node, home });
      });
    }
    focusHomeSlots.forEach(({ node }) => content.appendChild(node));
    Overlay.open('focus-session-overlay');
  }
  overlay.classList.toggle('journey-session', currentAnim === 'journey');
  const shown = overlay.classList.contains('open');
  document.body.classList.toggle('focus-session-open', shown);
  overlay.classList.toggle('paused', timerState === 'paused');
  document.getElementById('focus-floating-status').textContent =
    timerState === 'paused' ? '一時停止中' : '集中中';
  document.getElementById('focus-floating-label').textContent =
    currentMode === 'flow' ? '経過時間' : '残り時間';
}

// ── タブタイトル ──────────────────────────────────────────
function updateTabTitle(t) { document.title = `(${t}) Growth Quest`; }
function resetTabTitle()    { document.title = 'Growth Quest'; }

// ── チャイム（Web Audio API） ───────────────────────────
function playChime() {
  if (!settings.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [[523.25,0],[659.25,.32],[783.99,.62]].forEach(([f,delay]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'sine'; o.frequency.value = f;
      const t0 = ctx.currentTime + delay;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.28, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.72);
      o.start(t0); o.stop(t0 + 0.75);
    });
  } catch(e) {}
}

// ── デスクトップ通知 ─────────────────────────────────────
function showTimerNotif(title, body) {
  if (settings.notif) showNotif(title, body);
}

// ── Picture-in-Picture ────────────────────────────────────
function updatePiP(t) {
  if (!pipWin || pipWin.closed) return;
  const el = pipWin.document.getElementById('pip-timer');
  if (el) el.textContent = t;
}
async function openPiP() {
  if (!window.documentPictureInPicture) return;
  try {
    pipWin = await window.documentPictureInPicture.requestWindow({ width:220, height:110 });
    const bd = pipWin.document.body;
    bd.style.cssText = 'margin:0;background:#0a0a0f;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;';
    const lbl = pipWin.document.createElement('div');
    lbl.style.cssText = 'font-family:sans-serif;font-size:.6rem;color:rgba(255,255,255,.4);letter-spacing:.08em;';
    lbl.textContent = 'GROWTH QUEST';
    const disp = pipWin.document.createElement('div');
    disp.id = 'pip-timer';
    disp.style.cssText = 'font-family:monospace;font-size:2.8rem;font-weight:900;color:#06b6d4;font-variant-numeric:tabular-nums;';
    disp.textContent = timerDisplay.textContent;
    bd.appendChild(lbl); bd.appendChild(disp);
    pipWin.addEventListener('pagehide', () => { pipWin = null; });
  } catch(e) {}
}

function renderTimerSelection(mode = currentMode) {
  const genre = genres.find(item => item.id === currentGenreId);
  const label = document.querySelector(`.mode-tab[data-mode="${mode}"] .mode-name`)?.textContent.trim();
  const selection = document.getElementById('timer-selection');
  selection.textContent = [genre?.name || '学習', label].filter(Boolean).join(' · ');
}

function setTimerForMode(mode) {
  renderTimerSelection(mode);
  const cfg = MODES[mode];
  if (mode === 'flow') {
    remaining = 0; elapsed = 0;
    timerDisplay.textContent = '00:00';
    phaseLabel.textContent = 'フローモード';
  } else {
    remaining = cfg.focus * 60;
    timerDisplay.textContent = fmtTime(remaining);
    phaseLabel.textContent = mode === 'quick' ? 'まず5分・終わったら自動で記録' : '集中タイム';
  }
  updateModeFill(0);   // モードを切り替えたらゲージをリセット
}

// 3つのモードボタンを「連続したエネルギーゲージ」として描画。
// 経過分で 左(〜25分)→中(〜50分)→右(〜90分) と順に満タン。
// 120分で“破裂寸前”、180分で“虹色”オーバーチャージ。
const MODE_GAUGE_SEGS = [['quick',0,5],['pomodoro',0,25],['deep',25,50],['flow',50,90]];
function updateModeFill(elapsedSec) {
  const m = (elapsedSec || 0) / 60;
  MODE_GAUGE_SEGS.forEach(([mode, lo, hi]) => {
    const t = document.querySelector(`.mode-tab[data-mode="${mode}"]`);
    if (!t) return;
    const fill = t.querySelector('.mode-fill');
    if (!fill) return;
    const p = Math.max(0, Math.min(1, (m - lo) / (hi - lo))) * 100;
    fill.style.width = p + '%';
    t.classList.toggle('charging', p > 0 && p < 100);
    t.classList.toggle('charged', p >= 100);
  });
  const tabs = document.querySelector('.mode-tabs');
  if (tabs) {
    tabs.classList.toggle('overcharge', m >= 120);  // 破裂寸前
    tabs.classList.toggle('rainbow', m >= 180);     // 虹色
  }
}

const stopBtn = document.getElementById('stop-btn');

// ── 誤操作リロード対策：実行中/一時停止中の状態をこまめに保存し、
//    次回起動時に自動復元する（下スワイプ更新・戻るボタン誤操作・アプリのkill等）
const TIMER_SESSION_KEY = 'gq_timer_session';
function saveTimerSession() {
  if (timerState === 'idle') { localStorage.removeItem(TIMER_SESSION_KEY); return; }
  safeSetItem(TIMER_SESSION_KEY, JSON.stringify({
    state: timerState, mode: currentMode,
    startWall: timerStartWall, pausedSec: timerPausedSec,
    sessionStartHour: sessionStartHour,
    sessionStartLevel,
    genreId: currentGenreId,   // 走っている集中が「どのジャンルの集中か」も一緒に保存する
  }));
}
function clearTimerSession() { localStorage.removeItem(TIMER_SESSION_KEY); }

function restoreTimerSession() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(TIMER_SESSION_KEY) || 'null'); } catch (e) { saved = null; }
  if (!saved || (saved.state !== 'running' && saved.state !== 'paused')) return;

  currentMode = MODES[saved.mode] ? saved.mode : currentMode;
  // 中断前に選んでいたジャンルへ戻す（記録先が「学習」に化けるのを防ぐ）
  if (saved.genreId && genres.some(g => g.id === saved.genreId)) {
    setCurrentGenre(saved.genreId);
    if (typeof renderGenreSelector === 'function') renderGenreSelector();
  }
  sessionStartHour = typeof saved.sessionStartHour === 'number' ? saved.sessionStartHour : new Date().getHours();
  sessionStartLevel = Number.isInteger(saved.sessionStartLevel) ? saved.sessionStartLevel : data.level;
  timerPausedSec = saved.pausedSec || 0;
  timerStartWall = saved.state === 'running' ? saved.startWall : null;
  timerState = saved.state;

  document.querySelectorAll('.mode-tab').forEach(t => t.classList.toggle('active', t.dataset.mode === currentMode));
  startBtn.textContent = saved.state === 'running' ? '一時停止' : '▶ 再開';
  startBtn.classList.toggle('running', saved.state === 'running');
  stopBtn.style.display = 'inline-flex';

  startAnim();
  if (saved.state === 'paused') pauseAnim();
  tick();   // 表示・ゲージを即座に正しい値へ（超過分はここで自動的にセッション完了へ）

  if (saved.state === 'running' && timerState === 'running') {
    intervalId = setInterval(tick, 1000);
    requestNotifPermission();
  }
}

function startTimer() {
  if (timerState === 'idle') {
    // ── START ──
    const guideWasOpen = document.getElementById('guide-tutorial-overlay')?.classList.contains('open');
    if (guideWasOpen) closeGuideTutorial(true);
    if (breakInterval) {
      clearInterval(breakInterval);
      breakInterval = null;
      syncBreakBanner();
    }
    sessionStartHour = new Date().getHours();
    sessionStartLevel = data.level;
    timerStartWall = Date.now();
    timerPausedSec = 0;
    timerState = 'running';
    startBtn.textContent = '一時停止';
    startBtn.classList.add('running');
    stopBtn.style.display = 'inline-flex';
    sessionMinutes = 0;
    startAnim();
    if (currentAnim !== 'journey') window.Otomon?.onTimerStart(); // お供の応援
    intervalId = setInterval(tick, 1000);
    requestNotifPermission();
    // デイリークエスト: STARTを押した時点で1日1回達成
    completeQuest('start_5min');
    if (guideWasOpen) setTimeout(showGuideStartToast, 180);
    focusSupportNote.hidden = !settings.focusSupport;   // 出すのは開始のここだけ（再開・復元・休憩では出さない）
    saveTimerSession();

  } else if (timerState === 'running') {
    // ── PAUSE ──
    timerPausedSec = getTimerElapsedSec();
    timerStartWall = null;
    clearInterval(intervalId);
    intervalId = null;
    timerState = 'paused';
    startBtn.textContent = '▶ 再開';
    startBtn.classList.remove('running');
    focusSupportNote.hidden = true;
    pauseAnim();
    saveTimerSession();

  } else if (timerState === 'paused') {
    // ── RESUME ──
    timerStartWall = Date.now();
    timerState = 'running';
    startBtn.textContent = '一時停止';
    startBtn.classList.add('running');
    resumeAnim();
    intervalId = setInterval(tick, 1000);
    saveTimerSession();
  }
  syncFloatingTimer();
}

// ── 🛡 止め忘れ防止：長すぎるセッションは確認する ───────────
// フローモードは「自分で止めるまで」計測し続けるため、止め忘れると
// (Date.now() - timerStartWall) がどこまでも伸び、「27時間」のような
// 異常値が1回のセッションとして記録されてしまう。一定時間を超えたら
// 停止時に一度だけ確認し、実際の集中時間に直せるようにする。
const OVERLONG_SESSION_MIN = 8 * 60;   // 8時間超 = 止め忘れの疑い
function resolveOverlongSession(rawMins) {
  if (rawMins <= OVERLONG_SESSION_MIN) return rawMins;
  const h = Math.floor(rawMins / 60), m = rawMins % 60;
  const wantsFix = confirm(
    `⏱ 今回 ${h}時間${m}分 計測されています。\n` +
    `タイマーの止め忘れかもしれません。\n\n` +
    `「OK」→ 実際に集中した時間に直す\n` +
    `「キャンセル」→ この時間のまま記録する`
  );
  if (!wantsFix) return rawMins;                 // そのまま記録
  const ans = prompt(
    '実際に集中していた時間を「分」で入力してください。\n' +
    '（このセッションを記録しないなら 0）',
    '60'
  );
  if (ans === null) return rawMins;              // 入力キャンセル → そのまま
  const v = Math.floor(Number(ans));
  if (!Number.isFinite(v) || v < 0) return rawMins;
  return v;
}

function stopTimer() {
  if (timerState === 'idle') return;
  // 手動終了。1分以上なら実際に集中した時間を記録する。
  clearTimerSession();
  sessionMinutes = getTimerElapsedSec(); // 実経過秒を確定
  timerStartWall = null;
  timerPausedSec = 0;
  clearInterval(intervalId);
  intervalId = null;
  timerState = 'idle';
  syncFloatingTimer();
  startBtn.textContent = '集中を始める';
  startBtn.classList.remove('running');
  stopBtn.style.display = 'none';
  updateModeFill(0);
  document.getElementById('anim-stage').classList.remove('paused');
  stopAnim();
  resetTabTitle();
  updatePiP('--:--');

  // 1分以上経過していればXP付与（1分未満は何も起きなかった扱い＝告も出さない）
  // 🛡 止め忘れ対策：長すぎる場合は確認して実時間に直す
  const mins = resolveOverlongSession(Math.floor(sessionMinutes / 60));
  if (mins > 0) {
    // 自信ゲージ用フラグ：recordSessionCompletion 前に取得
    const _today = todayKey();
    const _isFirstToday      = !data.history[_today];
    const _isResumeFromBreak = !!data.streakWasBroken;
    if (currentMode === 'flow') data.sessions++;
    recordSessionCompletion(mins);
    addXP(mins);
    saveData(data);
    const newBadges = checkBadges({ showToast: false });
    // 自信ゲージ加算（XPとは別軸）
    addConfidence(3, 'session_complete');
    if (mins >= 5)          addConfidence(1, 'session_5min');
    if (_isFirstToday)      addConfidence(2, 'first_today');
    if (_isResumeFromBreak) { addConfidence(5, 'resume_after_break'); data.streakWasBroken = false; saveData(data); }

    // 🌅 今日はじめての集中ボーナス（ログインボーナスから移した分）
    const _firstXp = _isFirstToday ? FIRST_SESSION_XP : 0;
    if (_firstXp) addBonusXP(_firstXp);

    const cfg = MODES[currentMode];
    if (currentMode === 'flow') {
      // フローモードは自分で終えるのが「完了」→ 達成の告
      grantSugorokuTicket(currentMode, mins, false);
      playChime();
      showTimerNotif('セッション完了！', `${mins}分間、集中できました！`);
      showKoku(mins, cfg.break, 'complete', 0, _firstXp, newBadges);
    } else {
      // ポモドーロ/ディープを目標時間の前に手動停止 → 労いの告
      grantSugorokuTicket(currentMode, mins, true);
      showKoku(mins, cfg.break, 'partial', 0, _firstXp, newBadges);
    }
    // ひとことは焚き火の中で書く（閉じたあとに世界樹の妖精は開かない）
    _praiseRewardReady   = true;   // 報告すると💧雫（「いま振る」を押したら false）
    _praiseSessionDate   = _today;
    _praiseSessionGenre  = currentGenreId;
    GQ.emit('session:complete', { mins, mode: currentMode, genreId: currentGenreId });
  }
  sessionMinutes = 0;
  setTimerForMode(currentMode);
}

stopBtn.addEventListener('click', stopTimer);

function tick() {
  const sec = getTimerElapsedSec();
  sessionMinutes = sec;
  syncFloatingTimer();

  if (currentMode === 'flow') {
    elapsed = sec;
    currentAnimController?.update?.(elapsed, null);
    timerDisplay.textContent = fmtTime(elapsed);
    updateTabTitle(fmtTime(elapsed));
    updatePiP(fmtTime(elapsed));
    if (currentAnim === 'plant' && currentAnimController) {
      currentAnimController.updateProgress(Math.min(elapsed / 3600, 1.0));
    }
    updateModeFill(elapsed);  // 経過秒でゲージ（フローは90分で全充填→以降オーバーチャージ）
    return;
  }

  const total = MODES[currentMode].focus * 60;
  remaining = Math.max(0, total - sec);
  currentAnimController?.update?.(remaining, total);
  timerDisplay.textContent = fmtTime(remaining);
  updateTabTitle(fmtTime(remaining));
  updatePiP(fmtTime(remaining));
  updateModeFill(sec);   // 経過秒でゲージ（25分=左満タン / 50分=中満タン）

  if (currentAnim === 'water') {
    updateWaterFill((total - remaining) / total);
  }
  if (currentAnim === 'plant' && currentAnimController) {
    currentAnimController.updateProgress((total - remaining) / total);
  }

  if (remaining <= 0) {
    clearTimerSession();
    timerStartWall = null;
    timerPausedSec = 0;
    clearInterval(intervalId);
    intervalId = null;
    timerState = 'idle';
    syncFloatingTimer();
    startBtn.textContent = '集中を始める';
    startBtn.classList.remove('running');
    stopBtn.style.display = 'none';
    stopAnim();
    resetTabTitle();
    updatePiP('00:00');
    completeSession();
  }
}

function recordSessionCompletion(mins) {
  if (mins <= 0) return;
  const today = todayKey();

  // 時間帯・モード別カウント
  if (sessionStartHour >= 6 && sessionStartHour < 9)  data.morningSessions = (data.morningSessions||0) + 1;
  if (sessionStartHour >= 22)                          data.nightSessions   = (data.nightSessions||0)   + 1;
  if (currentMode === 'flow')                          data.flowSessions    = (data.flowSessions||0)    + 1;

  // 学習履歴に記録
  data.history[today] = (data.history[today] || 0) + mins;

  // 詳細記録（セッション数・ジャンル別分数）
  if (!data.historyDetails) data.historyDetails = {};
  if (!data.historyDetails[today]) data.historyDetails[today] = { sessions: 0, genres: {} };
  data.historyDetails[today].sessions++;
  data.historyDetails[today].genres[currentGenreId] =
    (data.historyDetails[today].genres[currentGenreId] || 0) + mins;

  // ジャンルに加算
  const g = genres.find(x => x.id === currentGenreId);
  if (g) { g.xp = (g.xp || 0) + mins; g.minutes = (g.minutes || 0) + mins; saveGenres(); }

  // 時間帯記録（週次レビュー用）
  if (!data.historyDetails[today].hourMins) data.historyDetails[today].hourMins = {};
  data.historyDetails[today].hourMins[sessionStartHour] =
    (data.historyDetails[today].hourMins[sessionStartHour] || 0) + mins;

  // ストリーク更新（初回 or 今日が新しい日付）
  if (!data.streakLastDate) {
    data.streak = 1;
    data.streakLastDate = today;
  } else if (data.streakLastDate !== today) {
    updateStreak(today);
    data.streakLastDate = today;
  }
  lastStreakMilestone = [3,7,14,21,30,50,100].includes(data.streak);

  saveData(data);
  renderStreak();
  renderCalendar();
  // 🥚 学習系オトモンクエストの自動達成判定（otomon.js 未読込でも落ちない）
  if (window.Otomon) window.Otomon.onSessionComplete(mins);
}

function completeSession() {
  const cfg = MODES[currentMode];
  const mins = cfg.focus || Math.floor(sessionMinutes / 60);
  data.sessions++;
  // 自信ゲージ用フラグ：recordSessionCompletion で値が変わる前に取得
  const _today = todayKey();
  const _isFirstToday      = !data.history[_today];
  const _isResumeFromBreak = !!data.streakWasBroken;
  recordSessionCompletion(mins);
  grantSugorokuTicket(currentMode, mins, false);
  addXP(mins); // also saves & renders
  // 💎集中の珠などで予約された「次のセッション完了ボーナスXP」を発動
  if (itemBuffs.nextSessionXP) {
    addBonusXP(itemBuffs.nextSessionXP);
    showItemToast(`💎 集中の珠ボーナス +${itemBuffs.nextSessionXP} XP！`);
    itemBuffs.nextSessionXP = 0;
    saveItemBuffs();
  }
  // 自信ゲージ加算（XPとは別軸、デバウンスで1回のトーストに集約）
  addConfidence(3, 'session_complete');
  if (mins >= 5)             addConfidence(1, 'session_5min');
  if (_isFirstToday)         addConfidence(2, 'first_today');
  if (_isResumeFromBreak)    { addConfidence(5, 'resume_after_break'); data.streakWasBroken = false; saveData(data); }
  // 🌅 今日はじめての集中ボーナス（ログインボーナスから移した分）
  const _firstXp = _isFirstToday ? FIRST_SESSION_XP : 0;
  if (_firstXp) addBonusXP(_firstXp);
  const newBadges = checkBadges({ showToast: false });
  if (typeof evaluateUnlocks === 'function') evaluateUnlocks();
  if (typeof renderOnboarding === 'function') renderOnboarding();
  playChime();
  showTimerNotif('セッション完了！', `${mins}分間、集中できました！`);
  resetTabTitle();
  showKoku(mins, cfg.break, 'complete', 0, _firstXp, newBadges);
  // ひとことは焚き火の中で書く（閉じたあとに世界樹の妖精は開かない）
  _praiseRewardReady   = true;   // 報告すると💧雫（「いま振る」を押したら false）
  _praiseSessionDate   = _today;
  _praiseSessionGenre  = currentGenreId;

  // 休憩は勝手に始めない。告の「☕ N分の休憩をはじめる」を押した人だけ始まる
  //   （以前は自動で始まっていたが、告の裏に隠れて誰にも見えていなかった）
  setTimerForMode(currentMode);
  GQ.emit('session:complete', { mins, mode: currentMode, genreId: currentGenreId });
}

// ═══════════════════════════════════════════════════════
//  BREAK
// ═══════════════════════════════════════════════════════
let breakRemaining = 0;
let breakInterval = null;

function syncBreakBanner() {
  const active = breakInterval !== null;
  breakBanner.classList.toggle('visible', active && !Overlay.topId());
  document.body.classList.toggle('has-break-banner', active);
}

function startBreak(minutes) {
  if (breakInterval !== null) clearInterval(breakInterval);
  breakStartRemain = minutes * 60;
  breakStartWall = Date.now();
  breakTimerDisplay.textContent = fmtTime(breakStartRemain);
  breakInterval = setInterval(() => {
    const rem = getBreakRemainSec();
    breakTimerDisplay.textContent = fmtTime(rem);
    if (rem <= 0) endBreak();
    else syncBreakBanner();  // 途中で開閉されたモーダルにも追従する
  }, 1000);
  syncBreakBanner();
}

function endBreak() {
  clearInterval(breakInterval);
  breakInterval = null;
  breakStartWall = null;
  syncBreakBanner();
  showTimerNotif('休憩終了', '次のセッションを始めましょう！');
  setTimerForMode(currentMode);
}

document.getElementById('break-skip-btn').addEventListener('click', () => {
  clearInterval(breakInterval);
  breakInterval = null;
  breakStartWall = null;
  syncBreakBanner();
  setTimerForMode(currentMode);
});

// バックグラウンドから戻ったとき即座に表示を同期
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (timerState === 'running') tick();
  else syncFloatingTimer();
  if (breakInterval) {
    const rem = getBreakRemainSec();
    breakTimerDisplay.textContent = fmtTime(rem);
    if (rem <= 0) endBreak();
    else syncBreakBanner();
  }
});

// ═══════════════════════════════════════════════════════
//  告 SYSTEM
// ═══════════════════════════════════════════════════════
const CAMP_BG = { desert: 'assets/camp/bg-desert.webp' };
const EGG_ART = { sand_egg: 'assets/eggs/sand_egg.webp' };

const EGG_HABITATS = {
  forest: '森', cave: '洞窟', snow: '雪国', desert: '砂漠',
  ruins: '遺跡', shore: '水辺', shrine: '社（やしろ）',
};

function renderCampfireEggArt(image, egg, eggDef) {
  const art = EGG_ART[egg?.eggId];
  if (egg) image.src = art || EGG_ART.sand_egg;
  image.hidden = !egg;
  image.classList.toggle('campfire-egg-tinted', Boolean(egg && !art));
  const hue = { forest: 65, cave: 245, snow: 185, desert: 305, ruins: 25, shore: 155, shrine: 220 };
  image.style.setProperty('--campfire-egg-hue', `${hue[eggDef?.habitat] ?? 110}deg`);
}

function keepOldestCampfireEgg() {
  const O = window.Otomon;
  if (O.getWarmingEgg()) return;
  const oldest = O.listEggs().reduce((oldest, egg) => (
    !oldest || egg.gotAt < oldest.gotAt ? egg : oldest
  ), null);
  if (oldest) O.setWarming(oldest.uid);
}

function showCampfireEggPicker(renderArgs, current = null) {
  const O = window.Otomon;
  const eggs = O.listEggs();
  if (!eggs.length) return;

  const panel = document.getElementById('koku-content');
  const picker = panel.querySelector('.campfire-pick');
  const cards = picker.querySelector('.campfire-pick-cards');
  const body = panel.querySelector('.campfire-body');
  const heading = panel.querySelector('#koku-heading');
  const slot = panel.querySelector('.campfire-pick-slot');
  const image = panel.querySelector('.campfire-egg-art');
  const line = picker.querySelector('.campfire-line');
  const hint = picker.querySelector('.campfire-pick-hint');
  const items = picker.querySelector('.campfire-pick-items');
  const confirm = picker.querySelector('.campfire-pick-confirm');
  const definition = egg => O.EGG_MASTER.find(entry => entry.id === egg.eggId);
  const candidates = O.candidateEggs(3);
  if (current) candidates.unshift(current);
  let selected = null;

  heading.textContent = current
    ? `今は${definition(current)?.name || '卵'}を温めています。替える？`
    : '次は、どの卵を温める？';
  picker.querySelector('.campfire-speaker').textContent = body.querySelector('.campfire-speaker').textContent;
  line.textContent = '次は、どんな子に会いに行こう？';
  hint.textContent = '卵をえらぶと、どんな子が生まれやすいかが見えます。';
  items.textContent = '';
  confirm.textContent = '卵をえらんでね';
  confirm.disabled = true;
  renderCampfireEggArt(image, null);
  slot.hidden = false;

  cards.replaceChildren(...candidates.map(egg => {
    const def = definition(egg);
    const name = def?.name || '卵';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'campfire-pick-card';
    button.dataset.eggUid = egg.uid;
    button.setAttribute('aria-pressed', 'false');
    const art = document.createElement('img');
    art.alt = '';
    renderCampfireEggArt(art, egg, def);
    const rarity = document.createElement('span');
    rarity.className = 'campfire-pick-rarity';
    rarity.textContent = def?.rarity || '—';
    const title = document.createElement('strong');
    title.textContent = name;
    const time = document.createElement('span');
    time.textContent = `${egg.goal}目盛り ・ 約${egg.goal * (def?.pipMins ?? O.WARM_MINS_PER_PIP)}分`;
    const count = document.createElement('span');
    count.textContent = `この種類 ${eggs.filter(entry => entry.eggId === egg.eggId).length}個`;
    button.append(rarity, art, title, time, count);
    if (egg.uid === current?.uid) {
      const warming = document.createElement('strong');
      warming.className = 'campfire-pick-warming';
      warming.textContent = '温め中';
      button.appendChild(warming);
    }
    button.onclick = () => {
      selected = egg;
      cards.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      renderCampfireEggArt(image, egg, def);
      slot.hidden = true;
      line.textContent = `${name}だね。どんな子に会えるかな？`;
      const habitat = EGG_HABITATS[def?.habitat];
      hint.textContent = habitat ? `${habitat}の子が生まれやすい卵。`
        : egg.eggId === 'nushi_egg' ? '旅した大陸の「ぬし」が生まれる卵。'
        : egg.eggId === 'starter_egg' ? '最初のお供に出会える卵。'
        : 'いろいろな子に出会える卵。';
      const shortcutItems = O.acceptedItems(egg.uid);
      const retry = O.WAKE_ITEM_MASTER.find(item => item.id === 'retry_quill');
      if (retry) shortcutItems.push(retry);
      const owned = shortcutItems.filter(item => O.getWakeCount(item.id) > 0);
      items.textContent = owned.length
        ? `焚き火で使える近道：${owned.map(item => `${item.name}×${O.getWakeCount(item.id)}`).join(' ・ ')}`
        : '近道に使える手持ちのアイテムはありません。';
      confirm.textContent = `${name}を温める`;
      confirm.disabled = false;
    };
    return button;
  }));

  const backToCampfire = () => {
    resetCampfireStage(panel);
    renderCampfire(renderArgs);
    document.getElementById('koku-overlay').scrollTop = 0;
    document.getElementById('koku-close-btn').focus({ preventScroll: true });
  };
  confirm.onclick = () => {
    if (!selected) return;
    if (O.getWarmingEgg()?.uid !== selected.uid && !O.setWarming(selected.uid)) return;
    backToCampfire();
  };
  const all = picker.querySelector('.campfire-pick-all');
  all.textContent = `ほかの卵も見る（全部で${eggs.length}個）`;
  // 一覧で温める卵を決めて閉じたら、ここで選んだのと同じ扱いで焚き火に映す
  all.onclick = () => {
    const before = O.getWarmingEgg()?.uid;
    O.openPanel({ onClose: () => {
      if (O.getWarmingEgg()?.uid !== before) backToCampfire();
    } });
  };
  // 「あとで」は卵選びをやめて焚き火に戻る（焚き火ごと閉じると、一言・卵の進み・報告を見ないまま終わる）
  picker.querySelector('.campfire-pick-later').onclick = () => {
    keepOldestCampfireEgg();
    backToCampfire();
  };
  picker.querySelector('.campfire-pick-close').onclick = () => closeKoku();
  body.hidden = body.inert = true;
  picker.hidden = false;
  panel.dataset.stage = 'pick';
  document.getElementById('koku-overlay').scrollTop = 0;
  heading.focus({ preventScroll: true });
}

function journeySpeaker(buddy) {
  return buddy
    ? { id: buddy.id, name: buddy.name, isFairy: false }
    : { id: 'fairy', name: '導きの妖精', isFairy: true };
}

function renderCampfireBuddy(panel, buddy) {
  const image = panel.querySelector('.campfire-buddy img');
  const emoji = panel.querySelector('.campfire-buddy span');
  const art = buddy ? buddy.image?.medium : 'assets/guide-fairy-smile.webp';
  if (art) image.src = art;
  image.hidden = !art;
  emoji.textContent = art ? '' : buddy.emoji;
}

let hatchSequence = 0;

function resetCampfireStage(panel) {
  hatchSequence++;
  panel.removeAttribute('data-stage');
  panel.classList.remove('hatch-motion', 'starter-arrival');
  const body = panel.querySelector('.campfire-body');
  body.hidden = body.inert = false;
  panel.querySelector('.hatch-card').hidden = true;
  panel.querySelector('.campfire-pick').hidden = true;
  panel.querySelector('.campfire-pick-slot').hidden = true;
  const recallBox = panel.querySelector('.campfire-recall');
  recallBox.hidden = true;
  recallBox.querySelector('.recall-flip').hidden = false;
  recallBox.querySelector('.recall-open').hidden = true;
  recallBox.querySelector('.recall-answers').hidden = false;
  for (const button of recallBox.querySelectorAll('button')) button.onclick = null;
  panel.querySelector('#koku-heading').textContent = '今日の焚き火';
}

async function playHatch(otomon, buddy) {
  const panel = document.getElementById('koku-content');
  const sequence = ++hatchSequence;
  const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const body = panel.querySelector('.campfire-body');
  const card = panel.querySelector('.hatch-card');
  const heading = card.querySelector('#hatch-name');

  if (panel.classList.contains('starter-arrival')) {
    body.inert = true;
    await new Promise(resolve => setTimeout(resolve, 1800));
    if (sequence !== hatchSequence) return;
    panel.classList.remove('starter-arrival');
    panel.querySelector('.campfire-pick-slot').hidden = true;
  }
  renderCampfireBuddy(panel, buddy);

  const egg = panel.querySelector('.campfire-egg-art');
  for (const part of panel.querySelectorAll('.hatch-egg img, .hatch-shell')) {
    part.src = egg.src;
    part.style.setProperty('--campfire-egg-hue', egg.style.getPropertyValue('--campfire-egg-hue'));
    part.classList.toggle('campfire-egg-tinted', egg.classList.contains('campfire-egg-tinted'));
  }
  const bornArt = otomon.image?.medium;
  const bornImage = panel.querySelector('.hatch-born img');
  if (bornArt) bornImage.src = bornArt;
  bornImage.alt = otomon.name;
  bornImage.hidden = !bornArt;
  panel.querySelector('.hatch-born span').textContent = bornArt ? '' : otomon.emoji;

  const sparks = panel.querySelector('.hatch-sparks');
  sparks.replaceChildren(...Array.from({ length: 8 }, (_, i) => {
    const spark = document.createElement('i');
    spark.style.setProperty('--hatch-angle', `${i * 45}deg`);
    return spark;
  }));

  heading.textContent = `${otomon.name}がうまれた！`;
  card.querySelector('.hatch-speaker').textContent = otomon.name;
  card.querySelector('.hatch-rarity').textContent = otomon.rarity;
  const number = /pet_(\d{3})\.webp$/.exec(otomon.image?.large || '');
  const encounter = window.Otomon.getDiscovered().find(child => child.id === otomon.id);
  card.querySelector('.hatch-encounter').textContent = [
    number && `オトモン図鑑 No.${Number(number[1])}`,
    encounter?.count === 1 && 'はじめての出会い',
  ].filter(Boolean).join(' ・ ');

  body.inert = true;
  panel.dataset.stage = 'hatch';
  panel.classList.toggle('hatch-motion', animate);
  document.getElementById('koku-overlay').scrollTop = 0;
  if (animate) await new Promise(resolve => setTimeout(resolve, 3700));
  if (sequence !== hatchSequence) return;
  body.hidden = true;
  card.hidden = false;
  if (Overlay.topId() === 'koku-overlay') heading.focus({ preventScroll: true });
}

function hatchFullCampfire(renderArgs) {
  const O = window.Otomon;
  const egg = O?.getWarmingEgg?.();
  if (!egg || egg.gauge < egg.goal) return false;
  const panel = document.getElementById('koku-content');
  const previousBuddy = O.getActiveOtomon();
  const otomon = O.hatchWarming();
  if (!otomon) return false;

  const buddy = O.getActiveOtomon();
  const welcome = panel.querySelector('.hatch-welcome');
  const image = welcome.querySelector('img');
  const welcomeArt = previousBuddy ? previousBuddy.image?.medium : 'assets/guide-fairy-smile.webp';
  if (welcomeArt) image.src = welcomeArt;
  image.hidden = !welcomeArt;
  const speaker = journeySpeaker(previousBuddy);
  const line = O.composeLine?.({
    speaker, hatched: otomon, hour: new Date().getHours(),
    firstHatchFarewell: egg.eggId === 'starter_egg' && buddy?.id === otomon.id,
  });
  welcome.querySelector('p').textContent = `${speaker.name}「${line?.text || 'ようこそ！ いっしょに旅しよう'}」`;

  panel.querySelector('.hatch-next').onclick = () => {
    resetCampfireStage(panel);
    renderCampfire(renderArgs);
    // 図鑑の一覧で先に温める卵を決めていたら、聞き直さない
    if (O.listEggs().length && !O.getWarmingEgg()) showCampfireEggPicker(renderArgs);
    else document.getElementById('koku-close-btn').focus({ preventScroll: true });
  };
  panel.querySelector('.hatch-dex').onclick = () => O.openPanelAt(otomon.id);
  playHatch(otomon, previousBuddy); // 左は孵化前のお供（0体の人は妖精が見送る）
  return true;
}

function renderCampfireRecall(box, card, line) {
  const flip = box.querySelector('.recall-flip');
  const opened = box.querySelector('.recall-open');
  const answers = box.querySelector('.recall-answers');
  const ok = box.querySelector('.recall-ok');
  box.hidden = false;
  flip.onclick = () => {
    box.querySelector('.recall-body').textContent = card.body;
    box.querySelector('.recall-source').textContent = `🌳 ${card.source}`;
    flip.hidden = true;
    opened.hidden = false;
    ok.focus({ preventScroll: true });
  };
  const answer = (ans, replies) => {
    if (opened.hidden || answers.hidden) return;
    answerRecall(card.id, ans, todayKey());
    answers.hidden = true;
    line.textContent = replies[Math.floor(Math.random() * replies.length)];
    document.getElementById('koku-close-btn').focus({ preventScroll: true });
  };
  ok.onclick = () => answer('ok', ['ちゃんと残ってるね。', '覚えてたね。火が少し明るくなった。']);
  box.querySelector('.recall-shaky').onclick = () =>
    answer('shaky', ['また今度、いっしょに思い出そう。', 'あやしいくらいが、思い出しどきだよ。']);
}

function renderCampfire(renderArgs) {
  const { mins, breakMins, kind, firstTodayXp, newBadges } = renderArgs;
  const panel = document.getElementById('koku-content');
  const O = window.Otomon;
  const buddy = O?.getActiveOtomon?.();
  const speaker = journeySpeaker(buddy);
  const touch = O?.touchActiveOtomon?.();
  const egg = O?.getWarmingEgg?.();
  const warm = O?.getLastWarm?.();
  const starterJustGiven = Boolean(speaker.isFairy && warm?.starterJustGiven && egg?.uid === warm.uid);
  const eggless = Boolean(buddy && O?.listEggs?.().length === 0);

  const continent = window.Areas?.continentForStage(sgGetStage(sugorokuData.pos));
  const background = panel.querySelector('.campfire-bg');
  const continentArt = CAMP_BG[continent?.habitat];
  background.src = continentArt || CAMP_BG.desert;
  background.style.filter = continentArt ? '' : `hue-rotate(${(continent?.no || 1) * 40}deg)`;
  panel.querySelector('.campfire-place').textContent = `${continent?.name || '野営地'} ・ 夜`;

  renderCampfireBuddy(panel, buddy);

  const eggDef = O?.EGG_MASTER?.find(entry => entry.id === egg?.eggId);
  renderCampfireEggArt(panel.querySelector('.campfire-egg-art'), egg, eggDef);
  if (starterJustGiven) {
    panel.querySelector('#koku-heading').textContent = 'はじめての焚き火';
    panel.querySelector('.campfire-pick-slot').hidden = false;
    panel.classList.add('starter-arrival');
  }

  const today = todayKey();
  const now = new Date();
  const warmForEgg = egg && warm?.uid === egg.uid ? warm : null;
  const full = Boolean(egg && egg.gauge >= egg.goal);
  const opensEggPicker = warmForEgg?.autoPicked && !starterJustGiven;
  let weekStart = null;
  let recall = null;
  if (!renderArgs.lineDone) {
    recordWeekPos(getWeekKey(now), sugorokuData.pos);
    if (!opensEggPicker || full) {
      weekStart = buildWeekStart(now);
      recall = pickRecallForToday(today);
    }
    renderArgs.lineDone = true;
  }
  const previousDay = Object.keys(data.history).filter(day => day < today && data.history[day] > 0).sort().pop();
  const daysAway = previousDay ? (Date.parse(today) - Date.parse(previousDay)) / 86400000 : 0;
  const yesterdayGenres = daysAway === 1 ? data.historyDetails?.[previousDay]?.genres : null;
  const [yesterdayGenre, yesterdayMins] = Object.entries(yesterdayGenres || {}).sort((a, b) => b[1] - a[1])[0] || [];
  const yesterday = daysAway === 1 ? {
    genre: genres.find(genre => genre.id === yesterdayGenre)?.name || '学習',
    mins: yesterdayMins ?? data.history[previousDay],
  } : null;
  const line = O?.composeLine?.({
    speaker, tierName: touch?.tier?.name, hour: now.getHours(), mins,
    firstToday: firstTodayXp > 0, daysAway,
    warm: full ? { ...warmForEgg, full, uid: egg.uid, eggId: egg.eggId } : warmForEgg,
    hatched: null, yesterday, eggless, starterJustGiven, weekStart, recall,
  });
  panel.querySelector('.campfire-speaker').textContent = speaker.name;
  const lineText = panel.querySelector('.campfire-line');
  lineText.textContent = line?.text || `${mins}分、よく歩いたね。`;
  const recallBox = panel.querySelector('.campfire-recall');
  recallBox.hidden = true;
  if (line?.topic === 'week_start') markWeekStartSaid(weekStart.weekKey);
  if (line?.topic === 'recall') {
    markRecallShown(today);
    renderCampfireRecall(recallBox, recall, lineText);
  }

  document.getElementById('koku-minutes').textContent = mins;
  document.getElementById('koku-xp').textContent = `+${mins} XP`;
  const firstBonus = panel.querySelector('.campfire-first-xp');
  firstBonus.hidden = !(firstTodayXp > 0);
  firstBonus.textContent = `今日はじめて +${firstTodayXp} XP`;

  const eggSection = panel.querySelector('.campfire-egg');
  const eggName = panel.querySelector('.campfire-egg-name');
  const eggLeft = panel.querySelector('.campfire-egg-left');
  const pips = panel.querySelector('.campfire-pips');
  const shortcut = panel.querySelector('.campfire-shortcut');
  eggSection.hidden = !egg && !eggless;
  eggName.textContent = egg ? eggDef?.name || '卵' : 'すごろくで新しい卵を見つけよう';
  eggLeft.textContent = '';
  pips.replaceChildren();
  shortcut.hidden = true;
  shortcut.onclick = null;

  if (egg) {
    const updatePips = ({ before, after, goal, full }) => {
      const pipMins = eggDef?.pipMins ?? O.WARM_MINS_PER_PIP;
      const left = (goal - after) * pipMins - (egg.warmMins || 0);
      eggLeft.textContent = full ? 'もうすぐ生まれる' : `あと${left}分`;
      // 目盛りに届かない分も、次の目盛りの途中まで灯して見せる（5分でも卵に効いたとわかるように）
      const partPct = full ? 0 : Math.round(Math.min(1, (egg.warmMins || 0) / pipMins) * 100);
      const dots = Array.from({ length: goal }, (_, i) => {
        const pip = document.createElement('span');
        pip.className = 'campfire-pip';
        pip.classList.toggle('on', i < after);
        pip.classList.toggle('campfire-pip-new', i >= before && i < after);
        if (i === after && partPct > 0) {
          pip.classList.add('part');
          pip.style.setProperty('--pip-part', `${partPct}%`);
        }
        return pip;
      });
      pips.replaceChildren(...dots);
    };
    const progress = warm?.uid === egg.uid ? warm : {
      before: egg.gauge, after: egg.gauge, goal: egg.goal, full: egg.gauge >= egg.goal,
    };
    updatePips(progress);
    const itemId = !progress.full && O.pickShortcutItem?.(egg.uid);
    if (itemId) {
      const item = O.WAKE_ITEM_MASTER.find(entry => entry.id === itemId);
      shortcut.textContent = `${item?.name || itemId}で +1（のこり${O.getWakeCount(itemId)}）`;
      shortcut.hidden = false;
      shortcut.onclick = () => {
        shortcut.onclick = null;
        shortcut.hidden = true;
        const result = O.applyShortcut?.(egg.uid, itemId);
        if (result?.error) eggLeft.textContent = result.error;
        else if (result) updatePips(result);
        if (result?.full && hatchFullCampfire(renderArgs)) return;
        document.getElementById('koku-close-btn').focus({ preventScroll: true });
      };
    }
  }

  const breakBtn = document.getElementById('koku-break-btn');
  breakBtn.hidden = kind === 'partial' || breakMins <= 0;
  breakBtn.textContent = `☕ ${breakMins}分 休憩`;
  breakBtn.onclick = () => {
    if (breakInterval) clearInterval(breakInterval);
    startBreak(breakMins);
    closeKoku();
  };

  const result = document.getElementById('koku-result');
  result.replaceChildren();
  if (newBadges.length) {
    const badges = document.createElement('p');
    badges.className = 'koku-badge-note';
    badges.textContent = newBadges.length === 1
      ? `🏅 バッジ獲得 · ${newBadges[0].name}`
      : `🏅 バッジを${newBadges.length}個獲得`;
    result.appendChild(badges);
  }
}

function showKoku(mins, breakMins, kind, equipBonusXp, firstTodayXp, newBadges) {
  // ログインボーナスが表示中は、その操作が終わってから焚き火を開く（Overlay.whenClear の順番待ち）。
  if (document.getElementById('login-bonus-overlay').classList.contains('open')) {
    Overlay.whenClear('koku', () => showKoku(mins, breakMins, kind, equipBonusXp, firstTodayXp, newBadges), { priority: 90 });
    return;
  }

  const renderArgs = { mins, breakMins, kind, firstTodayXp, newBadges };
  renderCampfire(renderArgs);
  const totals = document.querySelector('.campfire-totals');
  const genre = genres.find(x => x.id === currentGenreId);
  const genreLabel = genre ? `${genre.emoji} ${genre.name}` : '学習';
  const streak = data.streak >= 2 ? ` ・ 🔥 ${data.streak}日連続達成！` : '';
  const equipLine = equipBonusXp > 0 ? `⚡ 装備ボーナス +${equipBonusXp} XP\n` : '';
  totals.textContent = `${equipLine}${genreLabel} ・ 積み重ねた時間 ${window.fmtTotalTime(data.totalMinutes)}${streak}`;
  // レベルアップは焚き火の中で1行だけ祝う（ヘッダーのバーが空に戻っても「減った」と感じないように）
  const levelUp = document.querySelector('.campfire-levelup');
  levelUp.hidden = !(data.level > sessionStartLevel);
  levelUp.textContent = levelUp.hidden ? '' : `⬆ レベル${data.level}になった！ 積み上げはそのまま残っているよ`;

  // すごろくは焚き火では振らない（ヘッダーの🎲から）。券が上限に近いときだけ知らせる
  const ticketN = getSugorokuTicketCount();
  const choice = document.querySelector('.campfire-ticket-notes');
  const max = window.SG_TICKET_MAX || 10;
  const warn = ticketN >= max
    ? `🎲 すごろく券が上限（${max}回）です。振らないと古いものから消えていきます`
    : ticketN >= (window.SG_TICKET_WARN ?? max - 2)
      ? `🎲 すごろく券はあと${max - ticketN}回で上限（${max}回）です`
      : '';
  choice.textContent = warn;
  choice.hidden = !warn;
  setupCampfireNote();
  startCampfireToday();

  // 名言を選んで表示
  let qScene = 'session_complete';
  if (lastLevelUp) qScene = 'level_up';
  else if (lastStreakMilestone) qScene = 'streak_milestone';
  const q = pickQuote(qScene);
  currentKokuQuote = q;
  const qBox = document.getElementById('koku-quote-box');
  if (q) {
    document.getElementById('koku-quote-text').textContent = `「${q.text}」`;
    const meta = [q.author, q.source].filter(Boolean).join(' ・ ');
    document.getElementById('koku-quote-author').textContent = meta ? `— ${meta}` : '';
    updateKokuFavBtn();
    qBox.hidden = false;
  } else {
    qBox.hidden = true;
  }
  const unlocks = document.querySelector('.campfire-unlocks');
  unlocks.replaceChildren();
  // 学習レベルに応じて獲得した称号を、記録結果にも表示する。
  if (lastAvatarEvolution) {
    const stage = AVATAR_STAGES[getAvatarStageIndex(data.level)];
    const titleNote = document.createElement('p');
    titleNote.className = 'koku-badge-note';
    titleNote.textContent = `✦ 新しい称号「${stage.title}」を獲得`;
    unlocks.appendChild(titleNote);
    lastAvatarEvolution = false;
  }

  const colorUnlockLevel = window.AVATAR_COLOR_UNLOCK_LEVEL;
  if (sessionStartLevel < colorUnlockLevel && data.level >= colorUnlockLevel) {
    const colorNote = document.createElement('p');
    colorNote.className = 'koku-badge-note';
    colorNote.textContent = '服の色を選べるようになりました';
    unlocks.appendChild(colorNote);
  }

  // スキル解放演出
  if (pendingNewSkills.length) {
    renderNewSkillsInKoku(pendingNewSkills);
    pendingNewSkills = [];
  }

  lastLevelUp = false;
  lastStreakMilestone = false;
  Overlay.open('koku-overlay', { onClose: handleKokuClose });
  document.getElementById('koku-overlay').scrollTop = 0;
  if (hatchFullCampfire(renderArgs)) return;
  const O = window.Otomon;
  const warm = O?.getLastWarm?.();
  const current = O?.getWarmingEgg?.();
  if (warm?.autoPicked && !warm.starterJustGiven && current?.uid === warm.uid) {
    showCampfireEggPicker(renderArgs, current);
  }
}

// ── 焚き火のひとこと欄（世界樹への報告を、焚き火の1画面の中で） ──
let _campfireStage = null;
function setupCampfireNote() {
  const panel = document.getElementById('koku-content');
  const noteBtn = document.getElementById('koku-note-btn');
  const box = panel.querySelector('.campfire-note');
  const text = box.querySelector('.campfire-note-text');
  const save = box.querySelector('.campfire-note-save');
  const done = panel.querySelector('.campfire-note-done');
  const genreId = _praiseSessionGenre || currentGenreId;
  const g = genres.find(x => x.id === genreId);
  _campfireStage = null;
  box.hidden = true;
  done.hidden = true;
  done.textContent = '';
  noteBtn.hidden = false;
  noteBtn.setAttribute('aria-expanded', 'false');
  text.value = '';
  save.disabled = true;
  // 実らせると何がもらえるかは、書く前に1行だけ見せる
  const tickets = getSugorokuTicketCount();
  const drops = window.getTreeDrops ? window.getTreeDrops() : 0;
  const dropGoal = window.TREE_DROP_GOAL || 5;
  box.querySelector('.campfire-note-reward').textContent = _praiseRewardReady
    ? `実らせると 💧世界樹の雫（${drops} / ${dropGoal}）${tickets > 0 ? ' ＋ 🎲すごろく券おまけ1回' : ''}`
    : '';
  const stages = box.querySelector('.campfire-note-stages');
  stages.innerHTML = '';
  window.SKILL_THRESHOLDS.forEach((t, i) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'campfire-note-stage';
    chip.dataset.stage = String(i);
    chip.setAttribute('aria-pressed', 'false');
    const fruited = g && skillData[`${g.id}_${i}`];
    chip.innerHTML = `<span aria-hidden="true">${t.emoji}</span><span>${t.name}${fruited ? ' ✓' : ''}</span>`;
    chip.onclick = () => {
      _campfireStage = i;
      stages.querySelectorAll('.campfire-note-stage').forEach(b =>
        b.setAttribute('aria-pressed', String(b === chip)));
      save.disabled = !(text.value.trim() && _campfireStage != null);
    };
    stages.appendChild(chip);
  });
  text.oninput = () => { save.disabled = !(text.value.trim() && _campfireStage != null); };
  noteBtn.onclick = () => {
    const opening = box.hidden;
    box.hidden = !opening;
    noteBtn.setAttribute('aria-expanded', String(opening));
    if (opening) text.focus({ preventScroll: true });
  };
  save.onclick = () => {
    const body = text.value.trim();
    if (!body || _campfireStage == null || save.disabled) return;
    save.disabled = true;
    const { t } = window.reportGrowth(genreId, _campfireStage, body, _praiseSessionDate);
    // 雫とおまけは、このセッションの焚き火から書いたときだけ（何度も書いて集められないように）
    const lines = [`🌳 ${g ? g.emoji + ' ' + g.name + ' の樹に' : ''}${t.emoji} ${t.name}が実った`];
    if (_praiseRewardReady) {
      _praiseRewardReady = false;
      lines.push(window.treeDropLine(window.addTreeDrop()));
      if (window.grantBlessingTicket()) lines.push('🎲 祝福のおまけで、すごろく券 +1（ヘッダーの🎲から振れます）');
    }
    box.hidden = true;
    noteBtn.hidden = true;
    done.textContent = lines.join('\n');
    done.hidden = false;
    document.getElementById('koku-close-btn').focus({ preventScroll: true });
  };
}

// ── 今日あったこと：焚き火を開いている間の知らせを、焚き火の中に並べる ──
const CAMPFIRE_TODAY_MAX = 6;
function startCampfireToday() {
  const box = document.querySelector('#koku-content .campfire-today');
  const list = box.querySelector('.campfire-today-list');
  list.replaceChildren();
  box.hidden = true;
  let shown = 0;
  let extra = 0;
  let more = null;
  window.Toast.capture(html => {
    const tmp = document.createElement('div');
    tmp.innerHTML = String(html).replace(/<br\s*\/?>/gi, ' ・ ');
    const line = tmp.textContent.replace(/\s+/g, ' ').trim();
    if (!line) return;
    box.hidden = false;
    if (shown < CAMPFIRE_TODAY_MAX - 1) {
      const li = document.createElement('li');
      li.textContent = line;
      list.appendChild(li);
      shown++;
      return;
    }
    // 入りきらない分は数だけ（「今日あったこと」が焚き火より長くならないように）
    extra++;
    if (!more) { more = document.createElement('li'); more.className = 'campfire-today-more'; list.appendChild(more); }
    more.textContent = `ほか ${extra} 件`;
  });
}

function handleKokuClose() {
  window.Toast.release();
  _praiseRewardReady = false;   // 焚き火で書かずに閉じたら、このセッションの雫とおまけは終わり
  const panel = document.getElementById('koku-content');
  if (panel.dataset.stage === 'pick') keepOldestCampfireEgg();
  resetCampfireStage(panel);
  clearInterval(_sgSpinInt); clearInterval(_sgAutoClose);
  clearTimeout(_sgSpinT1); clearTimeout(_sgSpinT2);
  _sgWalkTimers.forEach(clearTimeout); _sgWalkTimers = [];
  _sgSpinInt = _sgSpinT1 = _sgSpinT2 = _sgAutoClose = null;
  // 演出を短く：双六は自動で開かない（🎲からいつでも見られる／コマ移動はその時に再生）。
  // GET報酬は告の中にインライン表示済み。残っていれば破棄。
  _sgJustRolled = false;
  _sgPendingReward = null;
  // 焚き火の1画面で終える。閉じたあとに世界樹の妖精やすごろくは開かない（spec_campfire_one_screen.md）
}

function closeKoku() {
  const ov = document.getElementById('koku-overlay');
  if (!ov.classList.contains('active')) return; // already closed
  Overlay.close('koku-overlay');
}

function closeKokuQuietly() {
  _pendingPraisePrompt = false;
  closeKoku();
}

document.getElementById('koku-close-btn').addEventListener('click', closeKokuQuietly);
document.getElementById('koku-overlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeKokuQuietly();
});
// ═══════════════════════════════════════════════════════
//  ANIMATIONS
// ═══════════════════════════════════════════════════════
const ANIMS = ['fire','plant','nebula','water','particle','gradient'];
let currentAnim = null;
let currentAnimController = null;

function pickAnim() {
  if (settings.anim !== 'random') return settings.anim;
  return ANIMS[Math.floor(Math.random() * ANIMS.length)];
}

function startAnim() {
  const type = pickAnim();
  currentAnim = type;
  const stage = document.getElementById('anim-stage');
  stage.innerHTML = '';
  stage.classList.remove('paused');
  if (type === 'journey') {
    currentAnimController = createJourney(stage);
  } else if (type === 'particle') {
    currentAnimController = createParticleCanvas(stage);
  } else if (type === 'plant') {
    currentAnimController = createPlantCanvas(stage);
  } else {
    stage.innerHTML = buildAnimHTML(type);
    currentAnimController = null;
  }
}

function stopAnim() {
  if (currentAnimController) { currentAnimController.stop(); currentAnimController = null; }
  const stage = document.getElementById('anim-stage');
  stage.innerHTML = '';
  stage.classList.remove('paused');
  currentAnim = null;
}

function pauseAnim() {
  if (currentAnimController && currentAnimController.pause) {
    currentAnimController.pause();
  } else {
    document.getElementById('anim-stage').classList.add('paused');
  }
}

function resumeAnim() {
  if (currentAnimController && currentAnimController.resume) {
    currentAnimController.resume();
  } else {
    document.getElementById('anim-stage').classList.remove('paused');
  }
}

function createJourney(stage) {
  const O = window.Otomon;
  const buddy = O?.getActiveOtomon();
  const egg = O?.getWarmingEgg();
  const eggDef = O?.EGG_MASTER.find(entry => entry.id === egg?.eggId);
  const buddyImage = buddy?.image?.medium || 'assets/guide-fairy-smile.webp';
  const continent = window.Areas?.continentForStage(sgGetStage(sugorokuData.pos));

  stage.innerHTML = `
    <div class="journey-route">
      <div class="journey-route-label"><span class="journey-place"></span><span class="journey-distance"></span></div>
      <div class="journey-track" aria-hidden="true"><span></span><img alt=""></div>
    </div>
    <div class="journey-scene">
      <div class="journey-stars" aria-hidden="true"></div>
      <div class="journey-moon" aria-hidden="true"></div>
      <svg class="journey-layer journey-far" viewBox="0 0 260 60" preserveAspectRatio="none" aria-hidden="true">
        <defs><path id="journey-mesas" d="M0 60V36H10V34H22V30H30V28H44V34H52V40H64V38H70V26H76V24H90V30H96V38H110V34H118V36H130V60Z"/></defs>
        <use href="#journey-mesas"/><use href="#journey-mesas" x="130"/>
      </svg>
      <svg class="journey-layer journey-near" viewBox="0 0 260 40" preserveAspectRatio="none" aria-hidden="true">
        <defs><path id="journey-dunes" d="M0 40V22H8V20H20V18H34V20H46V23H58V26H72V24H84V21H98V19H112V21H124V22H130V40Z"/></defs>
        <use href="#journey-dunes"/><use href="#journey-dunes" x="130"/>
      </svg>
      <div class="journey-light" aria-hidden="true"></div>
      <svg class="journey-layer journey-ground" viewBox="0 0 260 10" preserveAspectRatio="none" aria-hidden="true">
        <defs><path id="journey-grains" d="M0 0H130V1H0Z M12 3h3v1h-3z M40 6h2v1h-2z M66 2h4v2h-4z M98 7h2v1h-2z M118 4h3v1h-3z"/></defs>
        <use href="#journey-grains"/><use href="#journey-grains" x="130"/>
      </svg>
      <div class="journey-walkers"><img class="journey-buddy" alt=""></div>
    </div>`;
  stage.classList.add('journey-stage');
  stage.removeAttribute('aria-hidden');
  stage.querySelector('.journey-place').textContent = continent?.name || '旅の途中';
  const distance = stage.querySelector('.journey-distance');
  const track = stage.querySelector('.journey-track');
  track.querySelector('img').src = buddyImage;
  const walker = stage.querySelector('.journey-buddy');
  walker.src = buddyImage;
  const speaker = journeySpeaker(buddy);
  walker.alt = speaker.name;
  if (speaker.isFairy) {
    walker.classList.add('journey-fairy');
    const lantern = document.createElement('img');
    lantern.className = 'journey-lantern';
    lantern.src = 'assets/equipment/hand/lantern_truth.webp';
    lantern.alt = '';
    walker.after(lantern);
  }

  const context = document.createElement('div');
  context.className = 'journey-context';
  const genre = genres.find(item => item.id === currentGenreId);
  const mode = document.querySelector(`.mode-tab[data-mode="${currentMode}"] .mode-name`);
  for (const label of [genre?.name || '学習', mode?.textContent.trim()].filter(Boolean)) {
    const badge = document.createElement('span');
    badge.textContent = label;
    context.appendChild(badge);
  }
  timerDisplay.before(context);

  const eggStatus = document.createElement('div');
  let eggNote;
  let eggPips;
  const pipMins = eggDef?.pipMins ?? O?.WARM_MINS_PER_PIP;
  if (egg) {
    const eggImage = document.createElement('img');
    eggImage.className = 'journey-egg';
    eggImage.alt = '';
    renderCampfireEggArt(eggImage, egg, eggDef);
    walker.before(eggImage);

    eggStatus.className = 'journey-egg-status';
    eggStatus.innerHTML = '<span class="journey-egg-name"></span><span class="journey-egg-pips" role="img"></span><span class="journey-egg-note"></span>';
    eggStatus.querySelector('.journey-egg-name').textContent = eggDef?.name || '卵';
    eggNote = eggStatus.querySelector('.journey-egg-note');
    eggPips = eggStatus.querySelector('.journey-egg-pips');
    for (let i = 0; i < egg.goal; i++) eggPips.appendChild(document.createElement('span'));
    timeWrapper.appendChild(eggStatus);
  }

  function update(leftSec, totalSec) {
    const walkingSec = totalSec === null ? leftSec : totalSec - leftSec;
    track.hidden = totalSec === null;
    distance.textContent = totalSec === null
      ? `${Math.floor(walkingSec / 60)}分 歩いた`
      : `次の焚き火まで あと${Math.ceil(leftSec / 60)}分`;
    if (totalSec !== null) track.style.setProperty('--journey-progress', `${walkingSec / totalSec * 100}%`);

    if (eggNote) {
      const warmedMins = (egg.warmMins || 0) + walkingSec / 60;
      const minutesLeft = (egg.goal - egg.gauge) * pipMins - warmedMins;
      eggNote.textContent = minutesLeft > 0 ? `あと${Math.ceil(minutesLeft)}分で生まれる` : 'この集中で生まれる';
      const filled = Math.min(egg.goal, egg.gauge + Math.floor(warmedMins / pipMins));
      eggPips.setAttribute('aria-label', `${egg.goal}目盛り中${filled}目盛り`);
      Array.from(eggPips.children).forEach((pip, i) => pip.classList.toggle('on', i < filled));
    }
  }

  const initialTotal = MODES[currentMode].focus === null ? null : MODES[currentMode].focus * 60;
  const initialElapsed = getTimerElapsedSec();
  startBtn.textContent = 'ひと休み（一時停止）';
  stopBtn.textContent = 'ここで終えて記録する';
  update(initialTotal === null ? initialElapsed : Math.max(0, initialTotal - initialElapsed), initialTotal);
  return {
    stop() {
      context.remove();
      eggStatus.remove();
      stage.classList.remove('journey-stage', 'paused');
      stage.setAttribute('aria-hidden', 'true');
      stopBtn.textContent = '終了して記録';
    },
    pause() {
      stage.classList.add('paused');
      startBtn.textContent = '旅を再開する';
    },
    resume() {
      stage.classList.remove('paused');
      startBtn.textContent = 'ひと休み（一時停止）';
    },
    update,
  };
}

// ── CSS ベースのアニメーション HTML ─────────────────────
function buildAnimHTML(type) {
  switch (type) {
    case 'fire':     return buildFire();
    case 'nebula':   return buildNebula();
    case 'water':    return buildWater();
    case 'gradient': return `<div class="anim-gradient"></div>`;
  }
  return '';
}

function buildFire() {
  const embers = Array.from({length:8}, () => {
    const dx = (Math.random()*40-20).toFixed(0);
    const delay = (Math.random()*2).toFixed(1);
    const left = (30+Math.random()*40).toFixed(0);
    return `<div class="ember" style="left:${left}%;bottom:30px;--dx:${dx}px;animation-delay:${delay}s;animation-duration:${(1.5+Math.random()).toFixed(1)}s"></div>`;
  }).join('');
  return `<div class="anim-fire"><div class="flame flame-1"></div><div class="flame flame-2"></div><div class="flame flame-3"></div>${embers}</div>`;
}

function buildPlant() {
  const petals = Array.from({length:6}, (_,i) => {
    const rot = i * 60;
    return `<div class="petal" style="transform:rotate(${rot}deg) translateY(-100%) rotate(-${rot}deg);transform-origin:50% 100%;"></div>`;
  }).join('');
  return `<div class="anim-plant">
    <div class="plant-stem"></div>
    <div class="plant-leaf leaf-l" style="position:absolute;bottom:80px;left:calc(50% - 38px);animation-delay:.8s"></div>
    <div class="plant-leaf leaf-r" style="position:absolute;bottom:100px;left:calc(50% + 2px);animation-delay:1.2s"></div>
    <div class="plant-flower" style="top:20px">${petals}<div class="flower-center"></div></div>
  </div>`;
}

function buildNebula() {
  const stars = Array.from({length:30}, () => {
    const sz = (1+Math.random()*3).toFixed(1);
    const top = (Math.random()*100).toFixed(0);
    const left = (Math.random()*100).toFixed(0);
    const dur = (1.5+Math.random()*3).toFixed(1);
    const delay = (Math.random()*3).toFixed(1);
    return `<div class="nebula-star" style="width:${sz}px;height:${sz}px;top:${top}%;left:${left}%;--dur:${dur}s;animation-delay:${delay}s"></div>`;
  }).join('');
  return `<div class="anim-nebula"><div class="nebula-core"></div>${stars}</div>`;
}

function buildWater() {
  return `<div class="anim-water"><div class="vessel"><div class="water-fill" id="water-fill" style="height:5%"></div></div></div>`;
}

function updateWaterFill(pct) {
  const el = document.getElementById('water-fill');
  if (el) el.style.height = Math.min(95, 5 + pct * 90) + '%';
}

// ── E. パーティクル: Canvas + requestAnimationFrame ────────
function createParticleCanvas(stage) {
  const W = 220, H = 220, CX = 110, CY = 110;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = `width:${W}px;height:${H}px;display:block;`;
  stage.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const COLORS = ['#06b6d4','#e63946','#818cf8','#f4a261','#4ade80'];

  // 粒子の初期設定
  const particles = Array.from({length: 22}, (_, i) => ({
    angle:  (i / 22) * Math.PI * 2,
    radius: 18 + Math.random() * 76,
    speed:  (0.007 + Math.random() * 0.013) * (i % 3 === 0 ? -1 : 1),
    size:   2 + Math.random() * 4.5,
    color:  COLORS[i % COLORS.length],
    phase:  Math.random() * Math.PI * 2,
  }));

  let rafId = null;
  let running = true;

  function draw(ts) {
    ctx.clearRect(0, 0, W, H);

    // 中心のグロー
    const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, 26);
    g.addColorStop(0,   'rgba(6,182,212,0.95)');
    g.addColorStop(0.5, 'rgba(6,182,212,0.25)');
    g.addColorStop(1,   'rgba(6,182,212,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(CX, CY, 26, 0, Math.PI * 2);
    ctx.fill();

    // 粒子を描画
    particles.forEach(p => {
      p.angle += p.speed;
      const x = CX + Math.cos(p.angle) * p.radius;
      const y = CY + Math.sin(p.angle) * p.radius;
      const pulse = 0.5 + 0.5 * Math.sin(ts * 0.0018 + p.phase);
      const r = p.size * (0.75 + pulse * 0.5);

      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur  = r * 5;
      ctx.globalAlpha = 0.35 + pulse * 0.65;
      ctx.fillStyle   = p.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    if (running) rafId = requestAnimationFrame(draw);
  }

  rafId = requestAnimationFrame(draw);

  return {
    pause()  { running = false; cancelAnimationFrame(rafId); rafId = null; },
    resume() { running = true;  rafId = requestAnimationFrame(draw); },
    stop()   { running = false; cancelAnimationFrame(rafId); rafId = null; },
  };
}

// ── B. 植物の成長: Canvas + requestAnimationFrame ─────────
function createPlantCanvas(stage) {
  const W = 220, H = 220;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = `width:${W}px;height:${H}px;display:block;`;
  stage.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const MAX = 80;
  const COLORS = ['#fbbf24','#f472b6','#e2e8f0','#a78bfa','#fb923c','#f87171','#34d399','#67e8f9'];

  // y昇順（奥から手前）にソートした固定座標リスト
  const SLOTS = Array.from({length: MAX}, () => ({
    x: 12 + Math.random() * 196,
    y: 172 + Math.random() * 36,
    layer: Math.random(),
  })).sort((a, b) => a.y - b.y);

  let flowers = [];
  let progress = 0;
  let running = true;
  let rafId = null;

  // 進行度 → 目標花の数（仕様に合わせたブレークポイント補間）
  function targetCount(p) {
    const bps = [[0,0],[0.03,0],[0.05,1],[0.20,3],[0.40,6],[0.60,14],[0.80,36],[1.0,MAX]];
    for (let i = 1; i < bps.length; i++) {
      if (p <= bps[i][0]) {
        const t = (p - bps[i-1][0]) / (bps[i][0] - bps[i-1][0]);
        return Math.round(bps[i-1][1] + t * (bps[i][1] - bps[i-1][1]));
      }
    }
    return MAX;
  }

  function spawnFlower() {
    const idx = flowers.length;
    if (idx >= SLOTS.length) return;
    const s = SLOTS[idx];
    flowers.push({
      x: s.x, baseY: s.y,
      type: Math.floor(Math.random() * 3),            // 0=5枚花 1=デイジー 2=チューリップ
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      size:  5 + s.layer * 9 + Math.random() * 4,    // 奥=小, 手前=大
      stemH: 14 + s.layer * 42 + Math.random() * 28,
      birthTs: null,
      bloomMs: 1200 + Math.random() * 2000,           // 開花にかかる時間
      sp: Math.random() * Math.PI * 2,                // 風揺れ位相
      ss: 0.5 + Math.random() * 0.9,                  // 風揺れ速度
      sa: 0.5 + Math.random() * 1.8,                  // 風揺れ幅
    });
  }

  function draw(ts) {
    ctx.clearRect(0, 0, W, H);

    // 地面
    ctx.fillStyle = 'rgba(12,18,4,0.4)';
    ctx.fillRect(0, H - 20, W, 20);
    const grd = ctx.createLinearGradient(0, H-40, 0, H-20);
    grd.addColorStop(0, 'transparent');
    grd.addColorStop(1, 'rgba(74,222,128,0.13)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, H-40, W, 20);

    // 必要な数だけスポーン
    const tgt = Math.min(targetCount(progress), MAX);
    while (flowers.length < tgt) spawnFlower();

    // 奥から手前の順で描画
    const globalWind = Math.sin(ts * 0.00085);
    flowers.forEach(f => {
      if (f.birthTs === null) f.birthTs = ts;
      const bloom = Math.min((ts - f.birthTs) / f.bloomMs, 1.0);
      const sway = globalWind * f.sa * Math.sin(ts * 0.001 * f.ss + f.sp);
      drawFlower(f, bloom, sway);
    });

    if (running) rafId = requestAnimationFrame(draw);
  }

  function drawFlower(f, bloom, sway) {
    const stemProg  = Math.min(bloom * 1.7, 1.0);
    const petalProg = Math.max(0, (bloom - 0.42) / 0.58);
    // 開花時に少しふわっと膨らむ
    const bounce    = Math.max(0, Math.sin(Math.max(0, bloom - 0.85) / 0.15 * Math.PI)) * 0.12;
    const headScale = 0.25 + petalProg * 0.75 + bounce;

    ctx.save();
    ctx.translate(f.x, f.baseY);
    ctx.rotate(sway * Math.PI / 180);

    // 茎（二次ベジェで自然な曲がり）
    const topY = -f.stemH * stemProg;
    ctx.strokeStyle = `rgba(74,222,128,${0.55 + 0.45 * stemProg})`;
    ctx.lineWidth = Math.max(1.2, f.size * 0.10);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(sway * 0.35, topY * 0.52, 0, topY);
    ctx.stroke();

    // 葉（茎が50%伸びたら出現）
    if (stemProg > 0.5) {
      const lp = Math.min((stemProg - 0.5) / 0.38, 1.0);
      ctx.save();
      ctx.translate(0, topY * 0.52);
      ctx.scale(lp, lp);
      ctx.fillStyle = 'rgba(74,222,128,0.62)';
      ctx.beginPath();
      ctx.ellipse(f.size * 0.55, 0, f.size * 0.62, f.size * 0.22, -0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 花（茎が42%伸びたら咲き始める）
    if (petalProg > 0) {
      ctx.translate(0, topY);
      ctx.save();
      ctx.scale(headScale, headScale);
      if      (f.type === 0) drawSimpleFlower(ctx, f.size, f.color);
      else if (f.type === 1) drawDaisy(ctx, f.size, f.color);
      else                   drawTulip(ctx, f.size, f.color);
      ctx.restore();
    }

    ctx.restore();
  }

  // 型0: 5枚花
  function drawSimpleFlower(ctx, r, color) {
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2 - Math.PI / 2);
      ctx.fillStyle = color; ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.72, r * 0.36, r * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#fbbf24'; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.30, 0, Math.PI * 2); ctx.fill();
  }

  // 型1: デイジー（10枚花びら）
  function drawDaisy(ctx, r, color) {
    for (let i = 0; i < 10; i++) {
      ctx.save();
      ctx.rotate((i / 10) * Math.PI * 2);
      ctx.fillStyle = color; ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.62, r * 0.20, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#f97316'; ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2); ctx.fill();
  }

  // 型2: チューリップ（3枚花びら）
  function drawTulip(ctx, r, color) {
    const lighter = lightenHex(color, 0.3);
    [[color, -r*0.27, -0.32], [lighter, 0, 0], [color, r*0.27, 0.32]].forEach(([c, dx, a]) => {
      ctx.save();
      ctx.translate(dx, 0); ctx.rotate(a);
      ctx.fillStyle = c; ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.60, r * 0.34, r * 0.70, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.globalAlpha = 1;
  }

  function lightenHex(hex, t) {
    const r = parseInt(hex.slice(1,3),16),
          g = parseInt(hex.slice(3,5),16),
          b = parseInt(hex.slice(5,7),16);
    return `rgb(${(r+(255-r)*t)|0},${(g+(255-g)*t)|0},${(b+(255-b)*t)|0})`;
  }

  rafId = requestAnimationFrame(draw);

  return {
    updateProgress(p) { progress = Math.max(progress, p); }, // 進行は戻らない
    pause()  { running = false; cancelAnimationFrame(rafId); rafId = null; },
    resume() { running = true;  rafId = requestAnimationFrame(draw); },
    stop()   { running = false; cancelAnimationFrame(rafId); rafId = null; },
  };
}

// ═══════════════════════════════════════════════════════
//  MODE TABS
// ═══════════════════════════════════════════════════════
document.querySelectorAll('.mode-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    if (timerState === 'running' || timerState === 'paused') return;
    document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentMode = tab.dataset.mode;
    setTimerForMode(currentMode);
  });
});

startBtn.addEventListener('click', startTimer);

// ── キー操作（UX評価9番・E-3）──────────────────────────
// Space = 開始・一時停止・再開（開始ボタンを押したのと同じ）。1〜4 = モード切り替え（止まっているときだけ）。
// ・文字を打つ欄・ボタン・リンクにフォーカスがあるときは何もしない
//   （ボタン上の Space はブラウザが押下として扱うので、ここでも押すと二重になる）
// ・重ね画面が開いている間は効かせない。集中中の画面（focus-session-overlay）だけは例外
//   （開始ボタンがそのパネルへ移っているため）
function _isTypingTarget(t) {
  if (!t || t === document.body) return false;
  if (t.isContentEditable) return true;
  return !!t.closest?.('input, textarea, select, button, a[href], [role="button"], [role="switch"], [role="tab"], [contenteditable="true"]');
}
function _timerKeysAllowed() {
  const top = (typeof Overlay !== 'undefined' && Overlay.topId) ? Overlay.topId() : null;
  if (top && top !== 'focus-session-overlay') return false;
  // カレンダーの日付ポップアップは OverlayManager の外にいるので個別に見る
  const dayPopup = document.getElementById('cal-day-popup');
  if (dayPopup && !dayPopup.classList.contains('hidden')) return false;
  return true;
}
const KEY_MODES = { '1': 'quick', '2': 'pomodoro', '3': 'deep', '4': 'flow' };
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (_isTypingTarget(e.target) || !_timerKeysAllowed()) return;
  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();               // ページのスクロールを止める
    if (e.repeat) return;             // 押しっぱなしで開始と一時停止を繰り返さない
    if (startBtn.disabled || startBtn.style.display === 'none') return;
    startBtn.click();
    return;
  }
  const mode = KEY_MODES[e.key];
  if (mode && !e.repeat && !e.shiftKey && timerState === 'idle') {
    document.querySelector(`.mode-tab[data-mode="${mode}"]`)?.click();
  }
});

// 妖精の「5分」案内も、表示だけでなく実際の5分タイマーにつなぐ。
window.isTimerIdle = () => timerState === 'idle';
window.startFiveMinuteSession = () => {
  if (timerState === 'idle') {
    currentMode = 'quick';
    document.querySelectorAll('.mode-tab').forEach(t => t.classList.toggle('active', t.dataset.mode === currentMode));
    setTimerForMode(currentMode);
    startTimer();
  }
  document.getElementById('timer-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// PiP ボタン（ブラウザ対応時のみ表示）
(function() {
  const pipBtn = document.getElementById('pip-btn');
  if (window.documentPictureInPicture) {
    pipBtn.style.display = 'block';
    pipBtn.addEventListener('click', openPiP);
  }
})();

// 一時停止中や起動時の案内を閉じたあとも集中パネルを同期する。
setInterval(() => syncFloatingTimer(), 800);

window.playChime = playChime;
window.setTimerForMode = setTimerForMode;
window.renderTimerSelection = renderTimerSelection;
window.restoreTimerSession = restoreTimerSession;
window.closeKoku = closeKoku;
window.timeWrapper = timeWrapper;   // settings-genre.js がロード時に参照するDOM要素の共有
})();

// ===== 番茄钟核心逻辑 =====

const DEFAULT = { work: 25, shortBreak: 5, longBreak: 15, rounds: 4, autoStart: true };
const SETTINGS_KEY = 'pomodoro.settings';
const STATS_KEY = 'pomodoro.stats';

const PHASES = {
  work: { label: '工作', key: 'work' },
  shortBreak: { label: '短休息', key: 'shortBreak' },
  longBreak: { label: '长休息', key: 'longBreak' },
};

let settings = loadSettings();
let phase = 'work';
let completedInCycle = 0;      // 本周期内已完成的工作段数
let remaining = durationForPhase('work');
let total = remaining;
let running = false;
let timerId = null;

// DOM
const $ = (id) => document.getElementById(id);
const timeText = $('timeText');
const phaseLabel = $('phaseLabel');
const roundText = $('roundText');
const ringFg = $('ringFg');
const dotsEl = $('dots');
const startBtn = $('startBtn');
const resetBtn = $('resetBtn');
const skipBtn = $('skipBtn');
const settingsBtn = $('settingsBtn');
const settingsPanel = $('settingsPanel');
const miniBtn = $('miniBtn');
const statCount = $('statCount');
const statFocus = $('statFocus');

const RING_R = 120;
const CIRC = 2 * Math.PI * RING_R;
ringFg.style.strokeDasharray = CIRC;

// ===== 设置读写 =====
function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT, ...JSON.parse(raw) };
  } catch (_) {}
  return { ...DEFAULT };
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// ===== 统计读写 =====
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadStats() {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s.date === todayKey()) return s;
    }
  } catch (_) {}
  return { date: todayKey(), count: 0, focusSeconds: 0 };
}

function saveStats(s) {
  localStorage.setItem(STATS_KEY, JSON.stringify(s));
}

// ===== 工具 =====
function durationForPhase(p) {
  if (p === 'work') return settings.work * 60;
  if (p === 'shortBreak') return settings.shortBreak * 60;
  return settings.longBreak * 60;
}

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ===== 渲染 =====
function render() {
  timeText.textContent = fmt(remaining);
  phaseLabel.textContent = PHASES[phase].label;
  document.title = `${fmt(remaining)} · ${PHASES[phase].label} 番茄钟`;

  // 进度环（随时间流逝而减少）
  const progress = total > 0 ? remaining / total : 0;
  ringFg.style.strokeDashoffset = CIRC * (1 - progress);

  // 轮次圆点
  const dots = [];
  for (let i = 0; i < settings.rounds; i++) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    if (phase === 'work' && i === completedInCycle) dot.classList.add('current');
    if (i < completedInCycle || (phase !== 'work' && i < completedInCycle)) dot.classList.add('done');
    dots.push(dot);
  }
  dotsEl.replaceChildren(...dots);

  // 轮次文字
  if (phase === 'work') {
    roundText.textContent = `第 ${completedInCycle + 1} / ${settings.rounds} 轮`;
  } else {
    roundText.textContent = completedInCycle === settings.rounds ? '长休息' : '休息中';
  }

  // 按钮文案
  startBtn.textContent = running ? '暂停' : (remaining < total ? '继续' : '开始');
}

function renderStats() {
  const s = loadStats();
  statCount.textContent = s.count;
  statFocus.textContent = Math.round(s.focusSeconds / 60);
}

function renderSettingsForm() {
  $('inWork').value = settings.work;
  $('inShort').value = settings.shortBreak;
  $('inLong').value = settings.longBreak;
  $('inRounds').value = settings.rounds;
  $('inAuto').checked = settings.autoStart;
}

// ===== 计时 =====
function tick() {
  if (!running) return;
  if (remaining > 0) {
    remaining--;
    render();
    if (remaining === 0) completePhase();
  }
}

function start() {
  if (running) return;
  running = true;
  timerId = setInterval(tick, 1000);
  render();
}

function pause() {
  running = false;
  clearInterval(timerId);
  timerId = null;
  render();
}

function reset() {
  pause();
  remaining = total;
  render();
}

function skip() {
  // 跳过当前阶段：工作段不计入统计
  pause();
  const next = phase === 'work' ? (completedInCycle + 1 >= settings.rounds ? 'longBreak' : 'shortBreak')
                               : 'work';
  switchPhase(next);
  if (settings.autoStart) start();
}

function switchPhase(next) {
  phase = next;
  if (next === 'work') completedInCycle = completedInCycle % settings.rounds;
  total = durationForPhase(next);
  remaining = total;
  document.body.className = `phase-${next}`;
  render();
}

function completePhase() {
  pause();
  playChime();

  let next;
  if (phase === 'work') {
    completedInCycle++;
    recordPomodoro();
    if (completedInCycle >= settings.rounds) {
      next = 'longBreak';
      completedInCycle = 0; // 新周期
    } else {
      next = 'shortBreak';
    }
    notify('🍅 工作结束', '完成一个番茄，休息一下吧！');
  } else {
    next = 'work';
    notify('💤 休息结束', '开始下一个番茄，专注吧！');
  }

  switchPhase(next);
  if (settings.autoStart) start();
}

function recordPomodoro() {
  const s = loadStats();
  s.count++;
  s.focusSeconds += settings.work * 60;
  saveStats(s);
  renderStats();
}

// ===== 声音（Web Audio 合成提示音，无需音频文件）=====
let audioCtx = null;
function playChime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = [523.25, 659.25, 783.99]; // C5 E5 G5
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      const t = audioCtx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  } catch (_) {}
}

function notify(title, body) {
  if (window.api && window.api.notify) window.api.notify(title, body);
}

// ===== 事件绑定 =====
startBtn.addEventListener('click', () => (running ? pause() : start()));
resetBtn.addEventListener('click', reset);
skipBtn.addEventListener('click', skip);

settingsBtn.addEventListener('click', () => {
  const hidden = settingsPanel.hidden;
  settingsPanel.hidden = !hidden;
  if (!hidden) renderSettingsForm();
});

miniBtn.addEventListener('click', () => {
  const mini = document.body.classList.toggle('mini');
  if (window.api && window.api.setMini) window.api.setMini(mini);
});

// 设置表单：输入即保存并应用
const bindSetting = (id, key, isBool) => {
  const input = $(id);
  input.addEventListener('change', () => {
    settings[key] = isBool ? input.checked : clampInt(input.value, key);
    saveSettings();
    // 重置当前阶段到新时长
    pause();
    total = durationForPhase(phase);
    remaining = total;
    render();
    renderSettingsForm();
  });
};

function clampInt(v, key) {
  let n = parseInt(v, 10);
  if (isNaN(n)) n = DEFAULT[key];
  const limits = { work: [1, 180], shortBreak: [1, 60], longBreak: [1, 120], rounds: [1, 12] };
  const [lo, hi] = limits[key];
  return Math.min(hi, Math.max(lo, n));
}

bindSetting('inWork', 'work', false);
bindSetting('inShort', 'shortBreak', false);
bindSetting('inLong', 'longBreak', false);
bindSetting('inRounds', 'rounds', false);
bindSetting('inAuto', 'autoStart', true);

// ===== 启动 =====
renderSettingsForm();
renderStats();
render();

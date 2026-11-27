import {
  createInstallController,
  registerServiceWorker,
  showToast,
  buzz,
  storage,
} from '../../shared/pwa.js';

/* ------------------------------ настройки ------------------------------ */

const DEFAULTS = { focus: 25, short: 5, long: 15, rounds: 4, autoStart: false, sound: true };
const MODES = {
  focus: { label: 'Фокус', color: '#7c5cff' },
  short: { label: 'Перерыв', color: '#22d3ee' },
  long: { label: 'Отдых', color: '#34d399' },
};
const KEYS = { settings: 'focus-timer:settings', session: 'focus-timer:session' };
const RING = 2 * Math.PI * 118;

const settings = { ...DEFAULTS, ...(storage.read(KEYS.settings, {}) || {}) };

const todayKey = () => new Date().toISOString().slice(0, 10);

const state = {
  mode: 'focus',
  running: false,
  endsAt: null,
  remaining: settings.focus * 60_000,
  round: 1,
  day: todayKey(),
  doneToday: 0,
  minutesToday: 0,
  ...(storage.read(KEYS.session, {}) || {}),
};

if (state.day !== todayKey()) {
  state.day = todayKey();
  state.doneToday = 0;
  state.minutesToday = 0;
}

/* --------------------------------- DOM --------------------------------- */

const dom = {
  root: document.querySelector('.timer'),
  dial: document.querySelector('.dial'),
  time: document.getElementById('time'),
  modeLabel: document.getElementById('mode-label'),
  progress: document.getElementById('progress'),
  toggle: document.getElementById('toggle'),
  toggleText: document.getElementById('toggle-text'),
  toggleIcon: document.getElementById('toggle-icon'),
  reset: document.getElementById('reset'),
  skip: document.getElementById('skip'),
  modes: [...document.querySelectorAll('.mode')],
  statSessions: document.getElementById('stat-sessions'),
  statTotal: document.getElementById('stat-total'),
  statStreak: document.getElementById('stat-streak'),
  settingsBtn: document.getElementById('settings-btn'),
  dialog: document.getElementById('settings-dialog'),
  form: document.getElementById('settings-form'),
  notifyBtn: document.getElementById('notify-btn'),
  installBtn: document.getElementById('install-btn'),
};

const ICON_PLAY = '<path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" />';
const ICON_PAUSE = '<path d="M9 5v14M15 5v14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />';

/* ------------------------------- таймер -------------------------------- */

const duration = (mode) => Math.max(1, Number(settings[mode]) || 1) * 60_000;

function saveSession() {
  storage.write(KEYS.session, {
    mode: state.mode,
    running: state.running,
    endsAt: state.endsAt,
    remaining: state.remaining,
    round: state.round,
    day: state.day,
    doneToday: state.doneToday,
    minutesToday: state.minutesToday,
  });
}

function remainingMs() {
  if (!state.running || !state.endsAt) return Math.max(0, state.remaining);
  return Math.max(0, state.endsAt - Date.now());
}

function format(ms) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function render() {
  const left = remainingMs();
  const total = duration(state.mode);
  const ratio = Math.min(1, Math.max(0, left / total));

  dom.time.textContent = format(left);
  dom.progress.style.strokeDashoffset = String(RING * (1 - ratio));
  dom.modeLabel.textContent = `${MODES[state.mode].label} · сессия ${state.round}`;

  dom.root.dataset.running = String(state.running);
  dom.dial.dataset.mode = state.mode;
  dom.toggleText.textContent = state.running ? 'Пауза' : left < total ? 'Продолжить' : 'Старт';
  dom.toggleIcon.innerHTML = state.running ? ICON_PAUSE : ICON_PLAY;
  dom.toggle.setAttribute('aria-label', state.running ? 'Пауза' : 'Старт');

  dom.modes.forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.mode === state.mode));
  });

  dom.statSessions.textContent = String(state.doneToday);
  dom.statTotal.textContent = String(state.minutesToday);
  dom.statStreak.textContent = String(state.round);

  document.title = state.running
    ? `${format(left)} · ${MODES[state.mode].label}`
    : 'Focus Timer — помодоро-таймер';

  saveSession();
}

function setMode(mode, { reset = true } = {}) {
  state.mode = mode;
  stopWakeLock();
  if (reset) {
    state.running = false;
    state.endsAt = null;
    state.remaining = duration(mode);
  }
  render();
}

function start() {
  if (state.running) return;
  if (remainingMs() <= 0) state.remaining = duration(state.mode);
  state.endsAt = Date.now() + remainingMs();
  state.running = true;
  requestWakeLock();
  render();
}

function pause() {
  if (!state.running) return;
  state.remaining = remainingMs();
  state.endsAt = null;
  state.running = false;
  stopWakeLock();
  render();
}

function toggle() {
  state.running ? pause() : start();
}

function reset() {
  state.remaining = duration(state.mode);
  state.endsAt = state.running ? Date.now() + state.remaining : null;
  render();
  showToast('Таймер сброшен');
}

function skip() {
  finish({ silent: true });
}

function finish({ silent = false } = {}) {
  const finishedMode = state.mode;
  const rounds = Math.max(2, Number(settings.rounds) || DEFAULTS.rounds);
  let next = 'focus';

  if (finishedMode === 'focus') {
    state.doneToday += 1;
    state.minutesToday += Number(settings.focus) || 0;
    const cycleDone = state.round % rounds === 0;
    state.round = (state.round % rounds) + 1;
    next = cycleDone ? 'long' : 'short';
  }

  if (!silent) {
    chime();
    buzz([40, 60, 40]);
    notify(finishedMode);
    showToast(
      finishedMode === 'focus' ? 'Сессия завершена — время отдохнуть' : 'Отдых закончен — за работу'
    );
  }

  nextMode(next, finishedMode);

  if (settings.autoStart) start();
}

function nextMode(mode) {
  state.mode = mode;
  state.remaining = duration(mode);
  state.endsAt = null;
  state.running = false;
  stopWakeLock();
  render();
}

/* ------------------------------ обратная связь -------------------------- */

let audioContext = null;

function chime() {
  if (!settings.sound) return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
    const now = audioContext.currentTime;
    [0, 0.18, 0.36].forEach((offset, index) => {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.type = 'sine';
      osc.frequency.value = [660, 880, 1046][index];
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
      osc.connect(gain).connect(audioContext.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.25);
    });
  } catch {}
}

async function notify(finishedMode) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = finishedMode === 'focus' ? 'Фокус-сессия завершена' : 'Перерыв окончен';
  const body =
    finishedMode === 'focus' ? 'Пора сделать паузу — 5 минут отдыха.' : 'Возвращаемся к работе.';
  try {
    const registration = await navigator.serviceWorker?.ready;
    if (registration?.showNotification) {
      await registration.showNotification(title, {
        body,
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        tag: 'focus-timer',
      });
    } else {
      new Notification(title, { body, icon: 'icons/icon-192.png' });
    }
  } catch {}
}

/* ------------------------------- wake lock ----------------------------- */

let wakeLock = null;

async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
    wakeLock?.addEventListener?.('release', () => {
      wakeLock = null;
    });
  } catch {}
}

function stopWakeLock() {
  wakeLock?.release?.().catch(() => {});
  wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.running && !wakeLock) requestWakeLock();
  if (state.running && remainingMs() <= 0) finish();
  render();
});

/* ------------------------------ интерфейс ------------------------------ */

function bindEvents() {
  dom.toggle.addEventListener('click', toggle);
  dom.reset.addEventListener('click', reset);
  dom.skip.addEventListener('click', skip);

  dom.modes.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.mode === state.mode) return;
      setMode(button.dataset.mode);
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.target.matches('input, textarea, select') || dom.dialog.open) return;
    if (event.code === 'Space') {
      event.preventDefault();
      toggle();
    } else if (event.key.toLowerCase() === 'r') {
      reset();
    } else if (event.key.toLowerCase() === 's') {
      skip();
    }
  });

  dom.settingsBtn.addEventListener('click', () => {
    fillSettingsForm();
    dom.dialog.showModal();
  });

  dom.form.addEventListener('submit', (event) => {
    if (event.submitter?.value !== 'save') return;
    applySettings();
  });

  dom.notifyBtn.addEventListener('click', async () => {
    if (!('Notification' in window)) {
      showToast('Уведомления не поддерживаются');
      return;
    }
    const permission = await Notification.requestPermission();
    showToast(permission === 'granted' ? 'Уведомления включены' : 'Уведомления отклонены');
    syncNotifyButton();
  });

  document.addEventListener('visibilitychange', render);
}

function fillSettingsForm() {
  const form = dom.form.elements;
  form.focus.value = settings.focus;
  form.short.value = settings.short;
  form.long.value = settings.long;
  form.rounds.value = settings.rounds;
  form.autoStart.checked = Boolean(settings.autoStart);
  form.sound.checked = Boolean(settings.sound);
  syncNotifyButton();
}

function clamp(value, min, max, fallback) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function applySettings() {
  const form = dom.form.elements;
  settings.focus = clamp(form.focus.value, 1, 120, DEFAULTS.focus);
  settings.short = clamp(form.short.value, 1, 60, DEFAULTS.short);
  settings.long = clamp(form.long.value, 1, 90, DEFAULTS.long);
  settings.rounds = clamp(form.rounds.value, 2, 12, DEFAULTS.rounds);
  settings.autoStart = form.autoStart.checked;
  settings.sound = form.sound.checked;

  storage.write(KEYS.settings, settings);

  if (!state.running) state.remaining = duration(state.mode);
  if (state.round > settings.rounds) state.round = 1;
  render();
  showToast('Настройки сохранены');
}

function syncNotifyButton() {
  if (!('Notification' in window)) {
    dom.notifyBtn.disabled = true;
    dom.notifyBtn.textContent = 'Уведомления не поддерживаются';
    return;
  }
  if (Notification.permission === 'granted') {
    dom.notifyBtn.textContent = 'Уведомления включены ✓';
    dom.notifyBtn.disabled = true;
  } else if (Notification.permission === 'denied') {
    dom.notifyBtn.textContent = 'Уведомления заблокированы в браузере';
    dom.notifyBtn.disabled = true;
  } else {
    dom.notifyBtn.textContent = 'Включить уведомления';
    dom.notifyBtn.disabled = false;
  }
}

/* -------------------------------- тик ---------------------------------- */

let lastRender = 0;

setInterval(() => {
  if (!state.running) return;
  if (remainingMs() <= 0) {
    finish();
    return;
  }
  if (Date.now() - lastRender > 900) {
    lastRender = Date.now();
    render();
  }
}, 250);

/* -------------------------------- старт -------------------------------- */

bindEvents();

if (state.running && state.endsAt) {
  if (state.endsAt <= Date.now()) {
    state.running = false;
    state.remaining = 0;
    finish();
  }
}

render();
registerServiceWorker({ onUpdate: () => showToast('Обновление готово — перезагрузите') });
createInstallController(dom.installBtn);
syncNotifyButton();

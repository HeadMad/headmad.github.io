'use strict';

/* ============================================================
   1. CONFIG & STATE
   ============================================================ */

const DB_KEY = 'baby_tracker_db_v1';

// Мини-утилиты DOM
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

// Русские подписи
const DIAPER_LABEL = { pee: 'Мокрый', poop: 'Грязный', mixed: 'Смешанный' };
const CONS_LABEL = { norma: 'Норма', green: 'Зеленый', liquid: 'Жидкий' };
const MEAL_LABEL = { breakfast: 'Завтрак', lunch: 'Обед', dinner: 'Ужин', snack: 'Перекус' };
const REACT_LABEL = { ok: 'Все хорошо', colic: 'Колики/Газы', rash: 'Сыпь' };
const CONTENT_LABEL = { milk: 'Грудное молоко', formula: 'Смесь' };
const SYMPTOM_LABEL = { colic: 'Колики / Газы', crying: 'Плач / Капризы', rash: 'Сыпь / Кожа', spitting: 'Срыгивание' };
const COLL = { sleep: 'sleep', feed: 'feedings', diaper: 'diapers', meal: 'meals', symptom: 'symptoms', medchild: 'medsChild', medmom: 'medsMom', bath: 'baths' };

// Встроенные SVG-иконки (stroke-набор в стиле Feather)
const SV = (inner) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
const ICONS = {
  moon: SV('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'),
  sun: SV('<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'),
  heart: SV('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
  bottle: SV('<path d="M9.5 2h5"/><path d="M10 2v3.2L8.4 7.8a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V9a2 2 0 0 0-.4-1.2L14 5.2V2"/><path d="M8 12.5h8"/>'),
  droplet: SV('<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>'),
  poop: SV('<circle cx="12" cy="16.5" r="4.5"/><circle cx="12" cy="10.7" r="3.3"/><circle cx="12" cy="6.3" r="2.2"/>'),
  mixed: SV('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'),
  meal: SV('<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>'),
  edit: SV('<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'),
  trash: SV('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>'),
  glass: SV('<path d="M6.8 3h10.4l-1.7 16.3a2 2 0 0 1-2 1.7h-3a2 2 0 0 1-2-1.7z"/><line x1="7.6" y1="9.5" x2="16.4" y2="9.5"/>'),
  file: SV('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'),
  clock: SV('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
  baby: SV('<circle cx="12" cy="12" r="9"/><path d="M9 10.2h.01M15 10.2h.01"/><path d="M9.3 14.3c1.4 1.3 4 1.3 5.4 0"/>'),
  bell: SV('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
  calendar: SV('<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
  alert: SV('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'),
  rain: SV('<line x1="16" y1="13" x2="16" y2="21"/><line x1="8" y1="13" x2="8" y2="21"/><line x1="12" y1="15" x2="12" y2="23"/><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/>'),
  spots: SV('<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="15" r="1.1" fill="currentColor" stroke="none"/>'),
  check: SV('<polyline points="20 6 9 17 4 12"/>'),
  volume: SV('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>'),
  plus: SV('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
  wind: SV('<path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/>'),
  play: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="8 5 19 12 8 19 8 5"/></svg>',
  stop: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  pill: SV('<path d="M10.5 20.5L3.5 13.5a4.95 4.95 0 1 1 7-7l7 7-7 7z"/><path d="M8.5 8.5l7 7"/>'),
  dots: SV('<circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/>'),
  undo: SV('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'),
  monitor: SV('<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>'),
  bath: SV('<path d="M4 12h16v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M4 12V5a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v2"/><path d="M6 16h.01M10 16h.01M14 16h.01M18 16h.01"/><path d="M12 4v4M7 8c1.5-1.5 3-1.5 4.5 0S15 9.5 16.5 8"/>')
};
const I = (name) => ICONS[name] || '';

// Глобальное состояние (данные пользователя лежат в state.db)
const state = {
  db: null,                 // база из localStorage
  tab: 'home',               // активная вкладка
  diaryDate: null,           // выбранный день в дневнике (YYYY-MM-DD)
  feedMode: 'breast',        // режим трекера кормления: грудь/бутылочка
  bottleVol: 0,              // набираемый объем бутылочки, мл
  bottleContent: 'milk',     // содержимое бутылочки
  pendingDiaperType: null,   // для какого типа открыт выбор консистенции
  noiseKind: 'white',        // выбранный шум
  todayStr: null,            // контроль смены суток
  modalMeal: { type: 'breakfast' },                 // значения формы приема пищи
  modalReminder: { repeat: 'once' },                // значения формы напоминания
  modalMed: { owner: 'child', time: '09:00' },      // значения формы лекарства
  popBellTab: 'up',                                  // активная вкладка поповера напоминаний
  diarySub: 'feed',                                   // подвкладка дневника: feed | stats
  notesUI: { mode: 'list', id: null }                 // заметки: list | add | edit | view
};
let modalOnOk = null;        // обработчик кнопки подтверждения модального окна

/* ============================================================
   2. STORAGE & BACKUP
   Все данные — в localStorage под одним ключом DB_KEY.
   Каждая запись имеет id и updatedAt (ISO) — задел под синхронизацию.
   ============================================================ */

function defaultDB() {
  return {
    version: 1,
    settings: {
      babyName: 'Малыш',
      birthDate: dateToStr(addDays(new Date(), -14)), // «возраст 2 недели» при первом запуске
      theme: 'dark',
      waterGoal: 8,       // дневная цель воды, стаканов (6 / 8 / 10)
      waterRemind: false, // напоминать пить воду каждые 2 часа
      waterRemindAt: null, // метка последнего напоминания о воде (ISO)
      waterLastAt: null,  // время последнего выпитого стакана (ISO)
      modules: { noise: true, water: true, bell: true, bath: true, medschild: true, medsmom: true, notes: true } // модули-блоки приложения
    },
    water: {},      // { 'YYYY-MM-DD': количество стаканов }
    sleep: [],      // { id, start, end|null, updatedAt }
    feedings: [],   // { id, mode, side, start, end|null, volume, content, updatedAt }
    diapers: [],    // { id, type, consistency, time, updatedAt }
    meals: [],     // { id, mealType, products, isNew, reaction, time, updatedAt }
    symptoms: [],   // { id, type, time, updatedAt }
    medsChild: [],  // { id, name, dose, schedule, updatedAt } — назначенные препараты ребенка
    medsMom: [],    // { id, name, dose, schedule, updatedAt } — препараты мамы
    medLogs: [],    // { id, medId, owner, time, updatedAt } — факты приема лекарств
    baths: [],      // { id, start, end|null, updatedAt }
    notes: [],      // заметки мамы [{ id, text, createdAt, updatedAt }]
    reminders: []   // { id, title, time, repeat, done, doneAt, lastNotifiedAt, createdAt, updatedAt }
  };
}

const isDateStr = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const validDate = (v) => v !== null && v !== undefined && !isNaN(new Date(v).getTime());

// Очистка/дополнение одной записи (используется при загрузке и импорте)
function cleanEvent(x, kind, now) {
  if (!x || typeof x !== 'object') return null;
  const e = {
    id: (typeof x.id === 'string' && x.id) ? x.id : uid(),
    updatedAt: validDate(x.updatedAt) ? new Date(x.updatedAt).toISOString() : now
  };
  if (kind === 'sleep') {
    if (!validDate(x.start)) return null;
    e.start = new Date(x.start).toISOString();
    e.end = validDate(x.end) ? new Date(x.end).toISOString() : null;
    return e;
  }
  if (kind === 'feedings') {
    if (!validDate(x.start)) return null;
    e.mode = x.mode === 'bottle' ? 'bottle' : 'breast';
    e.start = new Date(x.start).toISOString();
    e.end = validDate(x.end) ? new Date(x.end).toISOString() : null;
    e.side = (x.side === 'left' || x.side === 'right') ? x.side : null;
    const v = Number(x.volume);
    e.volume = (e.mode === 'bottle' && Number.isFinite(v) && v > 0) ? Math.min(Math.round(v), 2000) : null;
    e.content = x.content === 'formula' ? 'formula' : 'milk';
    return e;
  }
  if (kind === 'diapers') {
    if (!validDate(x.time)) return null;
    e.type = DIAPER_LABEL[x.type] ? x.type : 'pee';
    e.consistency = CONS_LABEL[x.consistency] ? x.consistency : null;
    e.time = new Date(x.time).toISOString();
    return e;
  }
  if (kind === 'meals') {
    if (!validDate(x.time)) return null;
    e.mealType = MEAL_LABEL[x.mealType] ? x.mealType : 'snack';
    e.products = (typeof x.products === 'string') ? x.products.slice(0, 500) : '';
    e.isNew = !!x.isNew;
    e.reaction = REACT_LABEL[x.reaction] ? x.reaction : null; // реакция отмечается в дневнике, по умолчанию не задана
    e.time = new Date(x.time).toISOString();
    return e;
  }
  if (kind === 'symptoms') {
    if (!validDate(x.time)) return null;
    e.type = SYMPTOM_LABEL[x.type] ? x.type : 'colic';
    e.time = new Date(x.time).toISOString();
    return e;
  }
  if (kind === 'baths') {
    if (!validDate(x.start)) return null;
    e.start = new Date(x.start).toISOString();
    e.end = validDate(x.end) ? new Date(x.end).toISOString() : null;
    return e;
  }
  if (kind === 'medsChild' || kind === 'medsMom') {
    e.name = (typeof x.name === 'string' && x.name.trim()) ? x.name.trim().slice(0, 80) : '';
    if (!e.name) return null;
    e.dose = (typeof x.dose === 'string') ? x.dose.trim().slice(0, 80) : '';
    e.schedule = (typeof x.schedule === 'string') ? x.schedule.trim().slice(0, 80) : '';
    e.reminderId = (typeof x.reminderId === 'string' && x.reminderId) ? x.reminderId : null;
    return e;
  }
  if (kind === 'medLogs') {
    if (!validDate(x.time)) return null;
    e.medId = (typeof x.medId === 'string' && x.medId) ? x.medId : null;
    if (!e.medId) return null;
    e.owner = x.owner === 'mom' ? 'mom' : 'child';
    e.time = new Date(x.time).toISOString();
    return e;
  }
  if (kind === 'reminders') {
    if (!validDate(x.time)) return null;
    e.title = (typeof x.title === 'string' && x.title.trim()) ? x.title.trim().slice(0, 100) : 'Напоминание';
    e.time = new Date(x.time).toISOString();
    e.repeat = x.repeat === 'daily' ? 'daily' : 'once';
    e.done = !!x.done;
    e.doneAt = validDate(x.doneAt) ? new Date(x.doneAt).toISOString() : null;
    e.lastNotifiedAt = validDate(x.lastNotifiedAt) ? new Date(x.lastNotifiedAt).toISOString() : null;
    e.createdAt = validDate(x.createdAt) ? new Date(x.createdAt).toISOString() : now;
    return e;
  }
  return null;
}

// Приводит любую входную структуру к валидной базе
function migrate(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const db = { version: 1, settings: {}, water: {}, sleep: [], feedings: [], diapers: [], meals: [], symptoms: [], medsChild: [], medsMom: [], medLogs: [], baths: [], notes: [], reminders: [] };
  const s = (src.settings && typeof src.settings === 'object') ? src.settings : {};
  db.settings.babyName = (typeof s.babyName === 'string' && s.babyName.trim()) ? s.babyName.trim().slice(0, 30) : 'Малыш';
  db.settings.birthDate = isDateStr(s.birthDate) ? s.birthDate : defaultDB().settings.birthDate;
  db.settings.theme = ['light', 'dark', 'system'].includes(s.theme) ? s.theme : 'dark';
  db.settings.waterGoal = [6, 8, 10].includes(Number(s.waterGoal)) ? Number(s.waterGoal) : 8;
  db.settings.waterRemind = s.waterRemind === true;
  db.settings.waterRemindAt = validDate(s.waterRemindAt) ? new Date(s.waterRemindAt).toISOString() : null;
  db.settings.waterLastAt = validDate(s.waterLastAt) ? new Date(s.waterLastAt).toISOString() : null;
  const mods = (s.modules && typeof s.modules === 'object') ? s.modules : {};
  db.settings.modules = {
    noise: mods.noise !== false,
    water: mods.water !== false,
    bell: mods.bell !== false,
    bath: mods.bath !== false,
    medschild: mods.medschild !== false,
    medsmom: mods.medsmom !== false,
    notes: mods.notes !== false
  };
  if (src.water && typeof src.water === 'object') {
    for (const k of Object.keys(src.water)) {
      if (isDateStr(k)) {
        const n = Number(src.water[k]);
        if (Number.isFinite(n) && n >= 0) db.water[k] = Math.min(1000, Math.round(n));
      }
    }
  }
  const now = new Date().toISOString();
  for (const key of ['sleep', 'feedings', 'diapers', 'meals', 'symptoms', 'medsChild', 'medsMom', 'medLogs', 'baths', 'reminders']) {
    db[key] = (Array.isArray(src[key]) ? src[key] : []).map((x) => cleanEvent(x, key, now)).filter(Boolean);
  }
  // заметки: массив {id, text, createdAt, updatedAt}; старый формат-строка конвертируется в одну заметку
  if (Array.isArray(src.notes)) {
    db.notes = src.notes
      .filter((n) => n && typeof n === 'object' && typeof n.text === 'string' && n.text.trim())
      .slice(0, 200)
      .map((n) => ({
        id: typeof n.id === 'string' && n.id ? n.id : uid(),
        text: n.text.slice(0, 5000),
        createdAt: validDate(n.createdAt) ? new Date(n.createdAt).toISOString() : now,
        updatedAt: validDate(n.updatedAt) ? new Date(n.updatedAt).toISOString() : now
      }));
  } else if (typeof src.notes === 'string' && src.notes.trim()) {
    db.notes = [{ id: uid(), text: src.notes.slice(0, 5000), createdAt: now, updatedAt: now }];
  }
  return db;
}

function loadDB() {
  let db = defaultDB();
  let migrated = false;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const next = migrate(parsed);
        // если что-то дополнилось (новые коллекции/модули) — фиксируем сразу
        migrated = JSON.stringify(next) !== JSON.stringify(parsed);
        db = next;
      }
    }
  } catch (err) { /* поврежденные данные — начинаем с чистой базы */ }
  state.db = db;
  if (migrated) saveDB();
  return db;
}

function saveDB() {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(state.db));
  } catch (err) {
    toast('Не удалось сохранить: хранилище заполнено');
  }
}

// Уникальный id записи (crypto.randomUUID, иначе timestamp + random)
function uid() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    try { return window.crypto.randomUUID(); } catch (err) { /* идем в fallback */ }
  }
  return 'ev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// Экспорт базы в .json
function exportBackup() {
  try {
    const blob = new Blob([JSON.stringify(state.db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'baby-tracker-backup-' + todayStr() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Бэкап скачан');
  } catch (err) {
    toast('Не удалось создать файл бэкапа');
  }
}

// Импорт из .json (с подтверждением через модальное окно)
function importBackupFile(file) {
  const reader = new FileReader();
  reader.onerror = () => toast('Не удалось прочитать файл');
  reader.onload = () => {
    let parsed = null;
    try { parsed = JSON.parse(String(reader.result)); } catch (err) { parsed = null; }
    const looksOk = !!(parsed && typeof parsed === 'object' && (
      Array.isArray(parsed.sleep) || Array.isArray(parsed.feedings) ||
      Array.isArray(parsed.diapers) || Array.isArray(parsed.meals) || parsed.settings
    ));
    if (!looksOk) { toast('Файл не похож на бэкап приложения'); return; }
    const db = migrate(parsed);
    openModal('Загрузить бэкап?', '<p>Записи из файла «' + esc(file.name) + '» заменят текущие данные.</p>', [
      { label: 'Загрузить', action: 'modal-ok', kind: 'btn-primary' },
      { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
    ]);
    modalOnOk = () => {
      state.db = db;
      state.diaryDate = todayStr();
      saveDB();
      applyTheme();
      renderAll();
      closeModal();
      toast('Бэкап загружен');
    };
  };
  reader.readAsText(file);
}

/* ============================================================
   3. WEB AUDIO ENGINE — программный генератор шума
   Белый шум — равномерный; розовый — фильтр Пола Келлета
   (спектр −3 дБ/октаву, звучит как мягкий дождь). Без аудиофайлов.
   ============================================================ */

const Noise = (() => {
  let ctx = null, gain = null, filter = null, src = null;
  let playing = false, kind = 'white', volume = 0.6;

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = kind === 'pink' ? 2600 : 18000;
      gain = ctx.createGain();
      gain.gain.value = volume * volume * 0.75;
      filter.connect(gain);
      gain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  // Трехсекундный зацикленный буфер шума
  function buildBuffer() {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    if (kind === 'brown') {
      // Коричневый шум: интегрированный белый (глубокий гул)
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last;
      }
    } else if (kind === 'pink') {
      // Розовый шум: фильтр Пола Келета
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
      }
    } else {
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    }
    // выравниваем громкость треков по пику
    let peak = 0;
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(data[i]));
    if (peak > 0) for (let i = 0; i < length; i++) data[i] = data[i] / peak * 0.5;
    // у коричневого сглаживаем стык цикла (низкочастотный щелчок заметнее)
    if (kind === 'brown') {
      const fadeLen = Math.min(2000, length >> 1);
      for (let i = 0; i < fadeLen; i++) {
        const g = i / fadeLen;
        data[i] *= g;
        data[length - 1 - i] *= g;
      }
    }
    return buffer;
  }

  function startSource() {
    stopSource();
    src = ctx.createBufferSource();
    src.buffer = buildBuffer();
    src.loop = true;
    src.connect(filter);
    src.start(0);
    playing = true;
  }

  function stopSource() {
    if (src) {
      try { src.stop(); } catch (err) { /* уже остановлен */ }
      try { src.disconnect(); } catch (err) { /* уже отключен */ }
      src = null;
    }
  }

  return {
    get playing() { return playing; },
    get kind() { return kind; },
    play() {
      if (!ensureCtx()) { toast('Браузер не поддерживает Web Audio'); return false; }
      startSource();
      return true;
    },
    stop() { stopSource(); playing = false; },
    setKind(k) {
      kind = (k === 'pink' || k === 'brown') ? k : 'white';
      if (ctx && filter) filter.frequency.setTargetAtTime(kind === 'pink' ? 2600 : 18000, ctx.currentTime, 0.05);
      if (playing && ctx) startSource(); // пересобираем буфер новым типом шума
    },
    setVolume(v) {
      volume = Math.min(1, Math.max(0, v));
      if (ctx && gain) gain.gain.setTargetAtTime(volume * volume * 0.75, ctx.currentTime, 0.03);
    }
  };
})();

// Мягкий двухнотный сигнал для напоминаний (Web Audio, без файлов)
function chime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!chime.ctx) chime.ctx = new AC();
    const c = chime.ctx;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const t0 = c.currentTime;
    [[880, 0], [1174.66, 0.18]].forEach((pair) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = pair[0];
      g.gain.setValueAtTime(0.0001, t0 + pair[1]);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + pair[1] + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + pair[1] + 0.55);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0 + pair[1]);
      osc.stop(t0 + pair[1] + 0.6);
    });
  } catch (err) { /* звук — необязательное улучшение, тишина не ошибка */ }
}

/* ============================================================
   4. BUSINESS LOGIC & HELPERS
   ============================================================ */

// ---- Дата/время (локальные, формат 24 ч) ----
function pad2(n) { return String(n).padStart(2, '0'); }
function dateToStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parseDate(s) { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
// Сдвиг на n дней с сохранением времени суток (важно для сна/кормления через полночь)
function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()); }
function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function todayStr() { return dateToStr(new Date()); }
function eventDay(iso) { return dateToStr(new Date(iso)); }
function clockStr(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fmtT(iso) { return clockStr(new Date(iso)); }
function dateRu(s) { try { return parseDate(s).toLocaleDateString('ru-RU'); } catch (err) { return String(s); } }
function dayLab(s) { return parseDate(s).toLocaleDateString('ru-RU', { weekday: 'short' }); }
function fmtDateHuman(s) { return parseDate(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' }); }

// ---- Форматирование ----
function plural(n, one, few, many) {
  const abs = Math.abs(n) % 100, last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}
// ЧЧ:ММ:СС — таймеры считаются от Date.now() - start, поэтому не сбиваются
// при сворачивании браузера, блокировке экрана или перезагрузке страницы
function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor((s % 3600) / 60)) + ':' + pad2(s % 60);
}
function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'меньше минуты';
  const h = Math.floor(m / 60), mm = m % 60;
  if (h === 0) return mm + ' мин';
  if (mm === 0) return h + ' ' + plural(h, 'час', 'часа', 'часов');
  return h + ' ч ' + mm + ' мин';
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---- Возраст и окно бодрствования ----
function ageDays() {
  const b = startOfDay(parseDate(state.db.settings.birthDate));
  return Math.max(0, Math.round((startOfDay(new Date) - b) / 86400000));
}
function ageText() {
  const days = ageDays();
  if (days < 7) return days + ' ' + plural(days, 'день', 'дня', 'дней');
  const w = Math.floor(days / 7), d = days % 7;
  let s = w + ' ' + plural(w, 'неделя', 'недели', 'недель');
  if (d > 0) s += ' ' + d + ' ' + plural(d, 'день', 'дня', 'дней');
  return s;
}
// Рекомендуемое окно: 0–4 нед. 45–60 мин; 1–2 мес. 60–75; 2–3 мес. 75–90
function wakeRange() {
  const d = ageDays();
  if (d < 28) return [45, 60];
  if (d < 61) return [60, 75];
  if (d < 92) return [75, 90];
  return [90, 105];
}

// ---- Активные события ----
const activeSleep = () => state.db.sleep.find((s) => !s.end) || null;
const activeBreast = (side) => state.db.feedings.find((f) => f.mode === 'breast' && f.side === side && !f.end) || null;

function lastWake() {
  let last = null;
  for (const s of state.db.sleep) {
    if (s.end) {
      const t = new Date(s.end);
      if (!last || t > last) last = t;
    }
  }
  return last;
}
function lastBreastSide() {
  let side = null, best = 0;
  for (const f of state.db.feedings) {
    if (f.mode === 'breast') {
      const t = new Date(f.start).getTime();
      if (t >= best) { best = t; side = f.side; }
    }
  }
  return side;
}

// ---- Статистика за день ----
// Сон учитывается по пересечению интервалов с сутками (сон через полночь
// делится между днями корректно)
function sleepMsOnDay(day) {
  const from = startOfDay(parseDate(day)).getTime();
  const to = from + 86400000;
  let total = 0;
  for (const s of state.db.sleep) {
    const st = new Date(s.start).getTime();
    const en = s.end ? new Date(s.end).getTime() : Date.now();
    const a = Math.max(st, from), b = Math.min(en, to);
    if (b > a) total += b - a;
  }
  return total;
}
function feedingsOnDay(day) { return state.db.feedings.filter((f) => eventDay(f.start) === day); }
function diapersOnDay(day) { return state.db.diapers.filter((d) => eventDay(d.time) === day); }
function mealsOnDay(day) { return state.db.meals.filter((m) => eventDay(m.time) === day); }
function findEvent(kind, id) {
  const coll = COLL[kind];
  return coll ? (state.db[coll] || []).find((x) => x.id === id) : null;
}

// ---- Действия трекеров ----
function toggleSleep() {
  const s = activeSleep();
  const now = new Date().toISOString();
  if (s) {
    s.end = now;
    s.updatedAt = now;
    saveDB();
    renderAll();
    toast('Сон сохранен: ' + fmtDur(new Date(s.end) - new Date(s.start)));
  } else {
    state.db.sleep.push({ id: uid(), start: now, end: null, updatedAt: now });
    saveDB();
    renderAll();
  }
}

function toggleBreast(side) {
  const f = activeBreast(side);
  const now = new Date().toISOString();
  if (f) {
    f.end = now;
    f.updatedAt = now;
    saveDB();
    renderAll();
    toast('Кормление сохранено: ' + fmtDur(new Date(f.end) - new Date(f.start)));
  } else {
    state.db.feedings.push({
      id: uid(), mode: 'breast', side: side,
      start: now, end: null, volume: null, content: null, updatedAt: now
    });
    saveDB();
    renderAll();
  }
}

function changeVolume(ml) {
  state.bottleVol = Math.min(2000, Math.max(0, state.bottleVol + ml));
  renderHome();
}

function setVolumeFromInput() {
  const raw = $('#bottle-input').value.trim();
  if (!raw) { toast('Введите объем в мл'); return; }
  const v = Math.round(Number(raw));
  if (!Number.isFinite(v) || v < 0) { toast('Введите объем в мл'); return; }
  state.bottleVol = Math.min(v, 2000);
  $('#bottle-input').value = '';
  renderHome();
}

function saveBottle() {
  const v = state.bottleVol;
  if (!v || v <= 0) { toast('Сначала добавьте объем'); return; }
  const now = new Date().toISOString();
  state.db.feedings.push({
    id: uid(), mode: 'bottle', side: null,
    start: now, end: null, volume: v, content: state.bottleContent, updatedAt: now
  });
  state.bottleVol = 0;
  $('#bottle-input').value = '';
  saveDB();
  renderAll();
  toast('Сохранено: ' + v + ' мл · ' + (state.bottleContent === 'formula' ? 'смесь' : 'грудное молоко'));
}

function diaperQuick(type) {
  if (type !== 'pee' && type !== 'poop' && type !== 'mixed') return;
  if (type === 'pee') {
    addDiaper('pee', null); // попис пишется в один тап
  } else {
    state.pendingDiaperType = type; // сначала выбираем консистенцию
    renderHome();
  }
}

function diaperCons(cons) {
  if (!state.pendingDiaperType) return;
  addDiaper(state.pendingDiaperType, CONS_LABEL[cons] ? cons : 'norma');
}

function addDiaper(type, cons) {
  const now = new Date().toISOString();
  state.db.diapers.push({ id: uid(), type: type, consistency: cons, time: now, updatedAt: now });
  state.pendingDiaperType = null;
  saveDB();
  renderAll();
  toast('Записано: ' + DIAPER_LABEL[type].toLowerCase() + (cons ? ' (' + CONS_LABEL[cons].toLowerCase() + ')' : ''));
}

function setMealReaction(id, reaction) {
  const m = state.db.meals.find((x) => x.id === id);
  if (!m) return;
  m.reaction = REACT_LABEL[reaction] ? reaction : 'ok';
  m.updatedAt = new Date().toISOString();
  saveDB();
  renderDiary();
  toast('Реакция: ' + REACT_LABEL[m.reaction].toLowerCase());
}

function waterAdd(n) {
  const t = todayStr();
  const cur = state.db.water[t] || 0;
  const next = Math.min(1000, Math.max(0, cur + n));
  state.db.water[t] = next;
  if (n > 0) {
    // выпитый стакан: снимает «пропущенный стакан» и перезапускает 2-часовой интервал
    state.db.settings.waterLastAt = new Date().toISOString();
    if (state.db.settings.waterRemind) state.db.settings.waterRemindAt = state.db.settings.waterLastAt;
  }
  saveDB();
  renderMom();
  renderDiary();
  renderStats(state.diaryDate);
  if (n > 0) toast('Вода: ' + next + ' из ' + waterGoal() + ' ' + plural(waterGoal(), 'стакана', 'стаканов', 'стаканов'));
}

// Пропущен ли стакан: напоминания включены и с последнего стакана прошло более 2 ч
function waterMissed() {
  if (!state.db.settings.waterRemind) return false;
  const last = state.db.settings.waterLastAt || state.db.settings.waterRemindAt;
  if (!last) return false;
  return Date.now() - new Date(last).getTime() >= 2 * 3600000;
}

// ---- Вода: цель и напоминание ----
function waterGoal() {
  const g = Number(state.db.settings.waterGoal);
  return [6, 8, 10].includes(g) ? g : 8;
}

function setWaterGoal(v) {
  if (!state.db.settings.modules.water) { toast('Сначала включите трекер воды в модулях'); return; }
  const g = Number(v);
  state.db.settings.waterGoal = [6, 8, 10].includes(g) ? g : 8;
  saveDB();
  renderMom();
  renderSettings();
  toast('Цель: ' + state.db.settings.waterGoal + ' ' + plural(state.db.settings.waterGoal, 'стакан', 'стакана', 'стаканов'));
}

function toggleWaterRemind() {
  const on = !state.db.settings.waterRemind;
  state.db.settings.waterRemind = on;
  if (on) {
    // отсчет двухчасового интервала начинаем с момента включения
    state.db.settings.waterRemindAt = new Date().toISOString();
    askNotificationPermission();
  } else {
    state.db.settings.waterRemindAt = null;
  }
  saveDB();
  renderSettings();
  renderMom();
  toast(on ? 'Напоминания о воде включены (каждые 2 часа)' : 'Напоминания о воде выключены');
}

// ---- Модули (блоки и иконки) ----
const MODULE_TITLES = { noise: 'Белый шум', water: 'Трекер воды для мамы', bell: 'Напоминания', bath: 'Купание ребенка', medschild: 'Лекарства ребенка', medsmom: 'Лекарства мамы', notes: 'Заметки мамы' };

function toggleModule(name) {
  if (!Object.prototype.hasOwnProperty.call(MODULE_TITLES, name)) return;
  const m = state.db.settings.modules;
  m[name] = !m[name];
  if (!m[name]) {
    closePopovers(); // поповер скрываемого модуля больше не показываем
    if (name === 'noise') Noise.stop(); // выключили модуль шума — глушим звук
  }
  saveDB();
  renderAll();
  toast(MODULE_TITLES[name] + (m[name] ? ': модуль включен' : ': блок скрыт'));
}

// ---- Лекарства (Ребенок и Мама) ----
function medOwnerKey(owner) { return owner === 'mom' ? 'medsMom' : 'medsChild'; }

function medsOnDay(owner, day) {
  const ids = new Set(state.db[medOwnerKey(owner)].map((d) => d.id));
  return state.db.medLogs.filter((L) => L.owner === owner && ids.has(L.medId) && eventDay(L.time) === day);
}

// Название препарата по medId (для ленты/отчета)
function medName(owner, medId) {
  const d = state.db[medOwnerKey(owner)].find((x) => x.id === medId);
  return d ? d.name : '';
}

function lastMedTake(medId) {
  let last = null;
  for (const L of state.db.medLogs) {
    if (L.medId !== medId) continue;
    const t = new Date(L.time).getTime();
    if (!last || t > last) last = t;
  }
  return last;
}

function medTake(owner, medId) {
  const med = state.db[medOwnerKey(owner)].find((x) => x.id === medId);
  if (!med) return;
  const now = new Date().toISOString();
  state.db.medLogs.push({ id: uid(), medId: medId, owner: owner === 'mom' ? 'mom' : 'child', time: now, updatedAt: now });
  // прием закрывает напоминание на сегодня (ежедневное само сдвинется на завтра)
  const rem = med.reminderId ? state.db.reminders.find((r) => r.id === med.reminderId) : null;
  if (rem && !rem.done) {
    rem.done = true;
    rem.doneAt = now;
    rem.updatedAt = now;
  }
  saveDB();
  renderAll();
  toast((owner === 'mom' ? 'Выпита: ' : 'Принято: ') + med.name + (med.dose ? ' (' + med.dose + ')' : '') + ' · ' + fmtT(now));
}

// ---- Отмена последнего приема за сегодня (кнопка снова «Принять») ----
function medUndo(owner, medId) {
  const med = state.db[medOwnerKey(owner)].find((x) => x.id === medId);
  if (!med) return;
  const day = todayStr();
  const todays = state.db.medLogs
    .filter((L) => L.medId === medId && eventDay(L.time) === day)
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  if (!todays.length) return;
  state.db.medLogs = state.db.medLogs.filter((L) => L.id !== todays[0].id);
  // напоминание снова в силе: если время приема уже прошло — вернется в «Пропущенные» и уведомит
  const rem = med.reminderId ? state.db.reminders.find((r) => r.id === med.reminderId) : null;
  if (rem) {
    rem.done = false;
    rem.doneAt = null;
    rem.lastNotifiedAt = null;
    rem.updatedAt = new Date().toISOString();
  }
  saveDB();
  renderAll();
  toast('Прием отменен: ' + med.name);
}

// ---- Модалка: добавление/редактирование лекарства ----
function openMedModal(owner, editId) {
  owner = owner === 'mom' ? 'mom' : 'child';
  const editing = editId ? state.db[medOwnerKey(owner)].find((x) => x.id === editId) : null;
  if (editId && !editing) return;
  state.modalMed.owner = owner;
  state.modalMed.editId = editing ? editing.id : null;
  const sched = editing && editing.schedule ? 'daily' : 'none';
  state.modalMed.sched = sched;
  const time = editing && editing.schedule ? editing.schedule.replace('ежедневно ', '') : '09:00';
  const body =
    '<div class="field"><label for="med-name">Название</label>' +
    '<input type="text" id="med-name" maxlength="80" value="' + esc(editing ? editing.name : '') + '" placeholder="' + (owner === 'mom' ? 'Например: Витамин D3, Магний B6' : 'Например: Витамин D3, Эспумизан') + '"></div>' +
    '<div class="field"><label for="med-dose">Дозировка (необязательно)</label>' +
    '<input type="text" id="med-dose" maxlength="80" value="' + esc(editing ? editing.dose : '') + '" placeholder="Например: 1 капля"></div>' +
    '<div class="field"><label>Расписание / напоминание (необязательно)</label><div class="seg modal-seg" id="med-sched-seg">' +
    '<button type="button" data-action="med-sched" data-sched="none"' + (sched === 'none' ? ' class="active"' : '') + '>Без расписания</button>' +
    '<button type="button" data-action="med-sched" data-sched="daily"' + (sched === 'daily' ? ' class="active"' : '') + '>Ежедневно</button>' +
    '</div></div>' +
    '<div class="field" id="med-time-field"' + (sched === 'daily' ? '' : ' hidden') + '><label for="med-time">Время ежедневного приема</label>' +
    '<input type="time" id="med-time" value="' + time + '"></div>';
  openModal(editing ? 'Редактировать препарат' : (owner === 'mom' ? 'Новый препарат мамы' : 'Новое лекарство ребенка'), body, [
    { label: 'Сохранить', action: 'modal-ok', kind: 'btn-primary' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => (state.modalMed.editId ? saveMedEdit(owner) : saveMed(owner));
}

function saveMed(owner) {
  const name = $('#med-name').value.trim();
  if (!name) { toast('Укажите название'); return; }
  const dose = $('#med-dose').value.trim();
  const daily = state.modalMed.sched === 'daily';
  const tv = $('#med-time') ? $('#med-time').value : '';
  if (daily && !tv) { toast('Укажите время приема'); return; }
  const now = new Date();
  const med = {
    id: uid(),
    name: name,
    dose: dose,
    schedule: daily ? ('ежедневно ' + tv) : '',
    reminderId: null,
    updatedAt: now.toISOString()
  };
  state.db[medOwnerKey(owner)].push(med);
  // расписание автоматически создает напоминание: оно уведомит, если прием
  // пропущен, и появится в колокольчике независимо от состояния его модуля
  if (daily) {
    const when = combineDayTime(parseDate(todayStr()), tv);
    const dailyPassed = when.getTime() <= now.getTime();
    const rid = uid();
    state.db.reminders.push({
      id: rid,
      title: (owner === 'mom' ? 'Препарат мамы: ' : 'Лекарство: ') + name + (dose ? ' (' + dose + ')' : ''),
      time: when.toISOString(),
      repeat: 'daily',
      done: false,
      doneAt: null,
      lastNotifiedAt: dailyPassed ? now.toISOString() : null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    });
    med.reminderId = rid;
    askNotificationPermission();
  }
  saveDB();
  closeModal();
  renderAll();
  toast(daily
    ? 'Добавлено: ' + name + ' (напоминание в колокольчике)'
    : 'Добавлено: ' + name);
}

function saveMedEdit(owner) {
  const med = state.db[medOwnerKey(owner)].find((x) => x.id === state.modalMed.editId);
  if (!med) return;
  const name = $('#med-name').value.trim();
  if (!name) { toast('Укажите название'); return; }
  const dose = $('#med-dose').value.trim();
  const daily = state.modalMed.sched === 'daily';
  const tv = $('#med-time') ? $('#med-time').value : '';
  if (daily && !tv) { toast('Укажите время приема'); return; }
  med.name = name;
  med.dose = dose;
  med.schedule = daily ? ('ежедневно ' + tv) : '';
  med.updatedAt = new Date().toISOString();
  // синхронизируем автоматическое напоминание, созданное вместе с препаратом
  const rem = med.reminderId ? state.db.reminders.find((r) => r.id === med.reminderId) : null;
  const title = (owner === 'mom' ? 'Препарат мамы: ' : 'Лекарство: ') + name + (dose ? ' (' + dose + ')' : '');
  if (daily) {
    const when = combineDayTime(parseDate(todayStr()), tv).toISOString();
    if (rem) {
      rem.title = title;
      rem.time = when;
      rem.updatedAt = new Date().toISOString();
      if (new Date(when).getTime() > Date.now()) rem.lastNotifiedAt = null; // время сместилось на будущее — напомним снова
    } else {
      const rid = uid();
      state.db.reminders.push({
        id: rid,
        title: title,
        time: when,
        repeat: 'daily',
        done: false,
        doneAt: null,
        lastNotifiedAt: new Date(when).getTime() <= Date.now() ? new Date().toISOString() : null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      med.reminderId = rid;
      askNotificationPermission();
    }
  } else if (rem) {
    // расписание сняли — автонапоминание больше не нужно
    state.db.reminders = state.db.reminders.filter((r) => r.id !== rem.id);
    med.reminderId = null;
  }
  saveDB();
  closeModal();
  renderAll();
  toast('Сохранено: ' + name);
}

// ---- Модалка: удаление лекарства ----
function openMedDelete(owner, id) {
  const med = state.db[medOwnerKey(owner)].find((x) => x.id === id);
  if (!med) return;
  openModal('Удалить препарат?', '<p>«' + esc(med.name) + '» и история его приемов будут удалены безвозвратно.</p>', [
    { label: 'Удалить', action: 'modal-ok', kind: 'btn-danger' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => {
    state.db[medOwnerKey(owner)] = state.db[medOwnerKey(owner)].filter((x) => x.id !== id);
    state.db.medLogs = state.db.medLogs.filter((L) => L.medId !== id);
    if (med.reminderId) state.db.reminders = state.db.reminders.filter((r) => r.id !== med.reminderId);
    saveDB();
    closeModal();
    renderAll();
    toast('Препарат удален');
  };
}

// ---- Купание: одна кнопка «Начать → Завершить» с таймером ----
const activeBath = () => state.db.baths.find((b) => !b.end) || null;

function bathsOnDay(day) { return state.db.baths.filter((b) => eventDay(b.start) === day); }

function toggleBath() {
  const b = activeBath();
  const now = new Date().toISOString();
  if (b) {
    b.end = now;
    b.updatedAt = now;
    saveDB();
    renderAll();
    toast('Купание сохранено: ' + fmtDur(new Date(b.end) - new Date(b.start)));
  } else {
    state.db.baths.push({ id: uid(), start: now, end: null, updatedAt: now });
    saveDB();
    renderAll();
  }
}

function renderBath() {
  const b = activeBath();
  const btn = $('#btn-bath');
  const title = $('#bath-btn-title');
  btn.classList.toggle('on', !!b);
  if (b) {
    title.textContent = 'Закончить купание · ' + fmtClock(Date.now() - new Date(b.start).getTime());
  } else {
    title.textContent = 'Начать купание';
  }
  $('#bath-hint').hidden = !b;
}

// ---- Тема: темная / светлая / системная ----
function systemPrefersLight() {
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
}

function applyTheme() {
  const mode = ['light', 'dark', 'system'].includes(state.db.settings.theme) ? state.db.settings.theme : 'dark';
  const theme = mode === 'system' ? (systemPrefersLight() ? 'light' : 'dark') : mode;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#121212' : '#F6F1EA');
  // переключатель в заголовке настроек: одна иконка без подписи
  // темная — луна, светлая — солнце, системная — монитор
  const ico = mode === 'dark'
    ? ICONS.moon.replace(/^<svg[^>]*>|<\/svg>$/g, '')
    : (mode === 'light'
      ? ICONS.sun.replace(/^<svg[^>]*>|<\/svg>$/g, '')
      : ICONS.monitor.replace(/^<svg[^>]*>|<\/svg>$/g, ''));
  const btn = $('#theme-cycle-btn');
  $('#theme-cycle-ico').innerHTML = ico;
  btn.setAttribute('aria-label', 'Тема: ' + { dark: 'Темная', light: 'Светлая', system: 'Системная' }[mode] + ' (переключить)');
}

function setTheme(theme) {
  state.db.settings.theme = ['light', 'dark', 'system'].includes(theme) ? theme : 'dark';
  saveDB();
  applyTheme();
}

// Циклическое переключение: темная → светлая → системная → темная
function cycleTheme() {
  const order = ['dark', 'light', 'system'];
  const cur = ['light', 'dark', 'system'].includes(state.db.settings.theme) ? state.db.settings.theme : 'dark';
  const next = order[(order.indexOf(cur) + 1) % order.length];
  setTheme(next);
  toast('Тема: ' + { dark: 'темная', light: 'светлая', system: 'системная' }[next]);
}

// Смена системной темы подстраивает приложение, если выбран режим «Системная»
if (window.matchMedia) {
  try {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (state.db && state.db.settings.theme === 'system') applyTheme();
    });
  } catch (err) { /* старые браузеры без addEventListener на MediaQueryList */ }
}

// ---- Симптомы и связь с питанием мамы ----
function symptomsOnDay(day) { return state.db.symptoms.filter((y) => eventDay(y.time) === day); }

function addSymptom(type) {
  if (!SYMPTOM_LABEL[type]) return;
  const now = new Date().toISOString();
  state.db.symptoms.push({ id: uid(), type: type, time: now, updatedAt: now });
  saveDB();
  renderAll();
  toast('Записано: ' + SYMPTOM_LABEL[type].toLowerCase());
}

// Приемы пищи мамы за fromH..toH часов ДО указанного момента
function mealsInWindow(endIso, fromH, toH) {
  const end = new Date(endIso).getTime();
  return state.db.meals.filter((m) => {
    const t = new Date(m.time).getTime();
    return t <= end - fromH * 3600000 && t >= end - toH * 3600000;
  });
}

// Приемы лекарств (мамы и ребенка) за fromH..toH часов ДО указанного момента
function medsInWindow(endIso, fromH, toH) {
  const end = new Date(endIso).getTime();
  return state.db.medLogs.filter((L) => {
    const t = new Date(L.time).getTime();
    return t <= end - fromH * 3600000 && t >= end - toH * 3600000;
  });
}

// Разбивает строку продуктов на отдельные названия
function productTokens(meal) {
  return String(meal.products || '').split(',').map((s) => s.trim()).filter(Boolean);
}

// Факторы за 2–12 ч до колик или сыпи (продукты мамы + лекарства мамы и ребенка, 7 дней)
function buildTriggers() {
  const from = startOfDay(addDays(new Date(), -6)).getTime();
  const counts = {};
  let hasSymptoms = false;
  for (const s of state.db.symptoms) {
    if (s.type !== 'colic' && s.type !== 'rash') continue;
    if (new Date(s.time).getTime() < from) continue;
    hasSymptoms = true;
    const seen = {}; // один фактор учитывается один раз за эпизод
    for (const m of mealsInWindow(s.time, 2, 12)) {
      for (const p of productTokens(m)) {
        if (!seen[p]) {
          seen[p] = true;
          if (!counts[p]) counts[p] = { name: p, n: 0, isNew: false, group: 'food' };
          counts[p].n++;
        }
        if (m.isNew && counts[p]) counts[p].isNew = true;
      }
    }
    for (const L of medsInWindow(s.time, 2, 12)) {
      const label = medName(L.owner, L.medId);
      if (!label || seen['med:' + L.medId]) continue;
      seen['med:' + L.medId] = true;
      if (!counts['med:' + L.medId]) counts['med:' + L.medId] = { name: label, n: 0, isNew: false, group: 'med' };
      counts['med:' + L.medId].n++;
    }
  }
  const foodItems = Object.values(counts).filter((c) => c.group === 'food').sort((a, b) => b.n - a.n).slice(0, 6);
  const medItems = Object.values(counts).filter((c) => c.group === 'med').sort((a, b) => b.n - a.n).slice(0, 6);
  return { hasSymptoms, foodItems, medItems };
}

// ---- Напоминания ----
// Ближайшее срабатывание: для «каждый день» — сегодня в то же время (или завтра,
// если сегодня уже выполнено — даже если выполнили раньше срока)
function reminderOcc(r) {
  const base = new Date(r.time);
  if (r.repeat !== 'daily') return base;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), base.getHours(), base.getMinutes());
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (r.done && r.doneAt && new Date(r.doneAt).getTime() >= startToday) return addDays(today, 1);
  return today; // и «сегодня еще будет», и «сегодня просрочено»
}

function reminderDone(id) {
  const r = state.db.reminders.find((x) => x.id === id);
  if (!r) return;
  const now = new Date().toISOString();
  r.done = true;
  r.doneAt = now;
  r.updatedAt = now;
  saveDB();
  renderBellPopover();
  renderHeaderIcons();
  renderMom(); // список напоминаний на вкладке «Мама»
  toast('Выполнено: ' + r.title);
}

// Просроченные/наступившие напоминания (до «Выполнено» или следующих суток)
function reminderDueList() {
  const now = Date.now();
  return state.db.reminders
    .filter((r) => !(r.done && r.repeat === 'once'))
    .map((r) => ({ r, occ: reminderOcc(r).getTime() }))
    .filter((x) => x.occ <= now)
    .sort((a, b) => a.occ - b.occ);
}

// Будущие напоминания
function reminderUpcomingList() {
  const now = Date.now();
  return state.db.reminders
    .filter((r) => !(r.done && r.repeat === 'once'))
    .map((r) => ({ r, occ: reminderOcc(r).getTime() }))
    .filter((x) => x.occ > now)
    .sort((a, b) => a.occ - b.occ);
}

// «Очистить все» в пропущенных: помечаем выполненными (ежедневные — со следующего дня)
function clearDueReminders() {
  const due = reminderDueList();
  if (!due.length) return;
  const now = new Date().toISOString();
  for (const it of due) {
    it.r.done = true;
    it.r.doneAt = now;
    it.r.updatedAt = now;
  }
  state.popBellTab = 'up';
  saveDB();
  renderBellPopover();
  renderHeaderIcons();
  renderMom();
  toast('Пропущенные напоминания очищены');
}

// ---- Уведомления (Notification + мягкий звук) ----
function askNotificationPermission() {
  try {
    if (!('Notification' in window)) { toast('Уведомления не поддерживаются браузером'); return; }
    if (Notification.permission === 'granted') return;
    const p = Notification.requestPermission();
    if (p && typeof p.then === 'function') {
      p.then((res) => {
        renderBellPopover();
        renderHeaderIcons();
        toast(res === 'granted' ? 'Уведомления включены' : 'Уведомления остались выключенными');
      }).catch(() => {});
    }
  } catch (err) { /* запрос не удался — приложение работает и без уведомлений */ }
}

function notifyUser(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      new Notification(title, { body: body, tag: 'baby-tracker' });
      return;
    } catch (err) { /* Android Chrome требует показ через SW — пробуем ниже */ }
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, { body: body, tag: 'baby-tracker' }))
        .catch(() => {});
    }
  } catch (err) { /* без уведомления — не критично */ }
}

// Проверка раз в 30 секунд: наступившие напоминания + вода каждые 2 часа
function checkNotifications() {
  const now = Date.now();
  let changed = false;
  for (const r of state.db.reminders) {
    if (r.done && r.repeat === 'once') continue;
    const occ = reminderOcc(r).getTime();
    if (occ > now) continue; // еще не время
    if (r.lastNotifiedAt && new Date(r.lastNotifiedAt).getTime() >= occ) continue; // уже звонили
    r.lastNotifiedAt = new Date(occ).toISOString();
    r.updatedAt = new Date().toISOString();
    changed = true;
    notifyUser('Малыш · ' + r.title, 'Сейчас: ' + r.title);
    chime();
  }
  if (state.db.settings.waterRemind) {
    const last = state.db.settings.waterRemindAt ? new Date(state.db.settings.waterRemindAt).getTime() : 0;
    if (now - last >= 2 * 3600000) {
      state.db.settings.waterRemindAt = new Date().toISOString();
      changed = true;
      notifyUser('Вода для мамы', 'Пора выпить стакан воды');
      chime();
    }
  }
  if (changed) saveDB();
  renderBellPopover();
  renderHeaderIcons();
  renderMom(); // блоки воды и напоминаний на вкладке «Мама» (пластина «пора выпить»)
}

// ---- Экспорт напоминания в календарь (.ics) ----
function icsStamp(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // YYYYMMDDTHHMMSSZ
}

function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function downloadIcs(r) {
  try {
    const start = new Date(r.time);
    const end = new Date(start.getTime() + 3600000); // событие длится час
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Malish Baby Tracker//RU//', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + r.id + '@baby-tracker',
      'DTSTAMP:' + icsStamp(new Date()),
      'DTSTART:' + icsStamp(start),
      'DTEND:' + icsStamp(end),
      'SUMMARY:' + icsEscape(r.title),
      'DESCRIPTION:' + icsEscape('Напоминание из приложения «Малыш»')
    ];
    if (r.repeat === 'daily') lines.push('RRULE:FREQ=DAILY');
    lines.push(
      'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(r.title),
      'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'
    );
    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'reminder-' + r.title.replace(/[^\wа-яА-ЯёЁ0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 40) + '.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Файл .ics скачан — откройте его, чтобы добавить в календарь');
  } catch (err) {
    toast('Не удалось создать файл .ics');
  }
}

// ---- Отчет для педиатра (за последние 3 дня, включая сегодня) ----
function buildReport() {
  const s = state.db.settings;
  const days = [-2, -1, 0].map((n) => dateToStr(addDays(new Date(), n)));
  const N = days.length;
  const feedEv = days.reduce((acc, d) => acc.concat(feedingsOnDay(d)), []);
  const dipEv = days.reduce((acc, d) => acc.concat(diapersOnDay(d)), []);
  const mealEv = days.reduce((acc, d) => acc.concat(mealsOnDay(d)), []);
  const bathEv = days.reduce((acc, d) => acc.concat(bathsOnDay(d)), []);
  const sleepMs = days.reduce((sum, d) => sum + sleepMsOnDay(d), 0);
  const doneSleeps = days.reduce((acc, d) => acc + state.db.sleep.filter((x) => x.end && eventDay(x.start) === d).length, 0);
  const breastCount = feedEv.filter((f) => f.mode === 'breast').length;
  const bottleEv = feedEv.filter((f) => f.mode === 'bottle');
  const bottleMl = bottleEv.reduce((sum, f) => sum + (f.volume || 0), 0);
  const wet = dipEv.filter((d) => d.type === 'pee' || d.type === 'mixed').length;
  const dirty = dipEv.filter((d) => d.type === 'poop' || d.type === 'mixed').length;
  const medChildEv = days.reduce((acc, d) => acc.concat(medsOnDay('child', d)), []);
  const medMomEv = days.reduce((acc, d) => acc.concat(medsOnDay('mom', d)), []);
  const medNameOf = (L) => medName(L.owner, L.medId);
  const medCounts = (ev) => {
    const by = {};
    for (const L of ev) {
      const nm = medNameOf(L);
      if (!nm) continue;
      by[nm] = (by[nm] || 0) + 1;
    }
    return Object.keys(by).map((k) => k + ' ×' + by[k]).join(', ');
  };

  // Отклонения стула (все «покакал»/«смешанный» с нестандартной консистенцией)
  const consCounts = {};
  for (const d of dipEv) {
    if ((d.type === 'poop' || d.type === 'mixed') && d.consistency && d.consistency !== 'norma') {
      consCounts[d.consistency] = (consCounts[d.consistency] || 0) + 1;
    }
  }
  const reactions = mealEv.filter((m) => m.reaction && m.reaction !== 'ok');
  const newProducts = mealEv.filter((m) => m.isNew);
  const avg = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

  const lines = [];
  lines.push('ОТЧЕТ ДЛЯ ПЕДИАТРА');
  lines.push('Ребенок: ' + s.babyName);
  lines.push('Дата рождения: ' + dateRu(s.birthDate) + ' (возраст: ' + ageText() + ')');
  lines.push('Период: ' + dateRu(days[0]) + ' – ' + dateRu(days[N - 1]) + ' (' + N + ' ' + plural(N, 'день', 'дня', 'дней') + ')');
  lines.push('');
  lines.push('СОН: ' + (sleepMs > 0
    ? 'в среднем ' + fmtDur(sleepMs / N) + ' за сутки; завершенных снов за период: ' + doneSleeps + ' (в среднем ' + avg(doneSleeps / N) + ' за сутки)'
    : 'нет данных'));
  lines.push('КОРМЛЕНИЯ: в среднем ' + avg(feedEv.length / N) + ' за сутки (грудь: ' + breastCount + ', бутылочка: ' + bottleEv.length + ', из бутылочки ~' + Math.round(bottleMl / N) + ' мл за сутки)');
  lines.push('ПОДГУЗНИКИ: мокрые в среднем ' + avg(wet / N) + ' за сутки, грязные ' + avg(dirty / N) + ' за сутки');
  const consText = Object.keys(consCounts).map((k) => CONS_LABEL[k].toLowerCase() + ' ×' + consCounts[k]).join(', ');
  lines.push('СТУЛ: ' + (consText ? 'отклонения за период: ' + consText : 'обычный, без отклонений'));
  lines.push('КУПАНИЕ: ' + (bathEv.length
    ? bathEv.map((b) => fmtT(b.start) + ' (' + fmtDur(new Date(b.end || b.start).getTime() - new Date(b.start).getTime()) + ', ' + dateRu(eventDay(b.start)) + ')').join(', ')
    : 'не отмечено'));
  lines.push('ЛЕКАРСТВА РЕБЕНКА: ' + (medCounts(medChildEv) || 'не отмечено'));
  lines.push('ЛЕКАРСТВА МАМЫ: ' + (medCounts(medMomEv) || 'не отмечено'));
  const reactText = reactions.map((m) =>
    REACT_LABEL[m.reaction].toLowerCase() + ' — после «' + m.products + '» (' + MEAL_LABEL[m.mealType].toLowerCase() + ', ' + dateRu(eventDay(m.time)) + ')'
  ).join('; ');
  lines.push('РЕАКЦИИ РЕБЕНКА: ' + (reactText || 'не отмечено'));
  const newText = newProducts.map((m) => m.products + ' (' + dateRu(eventDay(m.time)) + ')').join('; ');
  lines.push('НОВЫЕ ПРОДУКТЫ МАМЫ: ' + (newText || 'не было'));
  const sympEv = days.reduce((acc, d) => acc.concat(symptomsOnDay(d)), []);
  const sympCounts = {};
  for (const y of sympEv) sympCounts[y.type] = (sympCounts[y.type] || 0) + 1;
  lines.push('БЕСПОКОЙСТВО: ' + (sympEv.length
    ? Object.keys(sympCounts).map((k) => SYMPTOM_LABEL[k].toLowerCase() + ' ×' + sympCounts[k]).join(', ')
    : 'не отмечено'));
  const trig = buildTriggers();
  lines.push('ВОЗМОЖНЫЕ ТРИГГЕРЫ ПИТАНИЯ (за 2–12 ч до колик/сыпи, 7 дней): ' + (trig.foodItems.length
    ? trig.foodItems.map((it) => it.name + ' ×' + it.n + (it.isNew ? ' (новый продукт)' : '')).join(', ')
    : 'не отмечено'));
  lines.push('ВОЗМОЖНЫЕ ТРИГГЕРЫ — ЛЕКАРСТВА/ВИТАМИНЫ (за 2–12 ч до колик/сыпи, 7 дней): ' + (trig.medItems.length
    ? trig.medItems.map((it) => it.name + ' ×' + it.n).join(', ')
    : 'не отмечено'));
  lines.push('');
  const now = new Date();
  lines.push('Сформировано: ' + now.toLocaleDateString('ru-RU') + ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()));
  return lines.join('\n');
}

async function copyReport() {
  const text = buildReport();
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (err) {
    // Fallback для контекстов без navigator.clipboard (например, file://)
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (err2) { ok = false; }
  }
  toast(ok ? 'Отчет скопирован — можно вставить в заметки или сообщение врачу' : 'Не удалось скопировать, попробуйте еще раз');
}

/* ============================================================
   5. UI RENDERER
   ============================================================ */

// ---- Toast ----
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---- Модальное окно (одиночный контейнер, содержимое подменяется) ----
function openModal(title, bodyHTML, buttons) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHTML;
  $('#modal-actions').innerHTML = buttons.map((b) =>
    '<button type="button" class="btn ' + b.kind + '" data-action="' + b.action + '">' + b.label + '</button>'
  ).join('');
  const ov = $('#modal-overlay');
  ov.hidden = false;
  requestAnimationFrame(() => ov.classList.add('show'));
}

function closeModal() {
  const ov = $('#modal-overlay');
  ov.classList.remove('show');
  ov.hidden = true;
  modalOnOk = null;
}

// Переключение активной кнопки внутри сегмента
function segActivate(el) {
  $$('button', el.parentElement).forEach((b) => b.classList.toggle('active', b === el));
}

// Иконка меняется только при смене имени (чтобы не дергать DOM каждую секунду)
function setIcon(el, name) {
  if (el.dataset.icon !== name) {
    el.innerHTML = I(name);
    el.dataset.icon = name;
  }
}

// ---- Главная: компактный блок «Сон / Бодрствование» в одну строку ----
function renderStatus() {
  const [a, b] = wakeRange();
  const line = $('#status-block');
  const s = activeSleep();
  const now = new Date();
  if (s) {
    line.classList.remove('awake', 'alert');
    line.classList.add('asleep');
    setIcon($('#status-ico'), 'moon');
    $('#status-label').textContent = 'Спит';
    $('#status-timer').textContent = fmtClock(Date.now() - new Date(s.start).getTime());
    $('#status-sub').textContent = 'после сна окно ' + a + '–' + b + ' мин';
    setIcon($('#status-btn-ico'), 'sun');
    $('#status-btn-title').textContent = 'Разбудить';
    return;
  }
  line.classList.remove('asleep');
  line.classList.add('awake');
  setIcon($('#status-ico'), 'sun');
  $('#status-label').textContent = 'Бодрствует';
  const w = lastWake();
  if (!w) {
    line.classList.remove('alert');
    $('#status-timer').textContent = '—';
    $('#status-sub').textContent = 'укажите первый сон';
  } else {
    $('#status-timer').textContent = fmtClock(Date.now() - w.getTime());
    const t1 = new Date(w.getTime() + a * 60000);
    const t2 = new Date(w.getTime() + b * 60000);
    if (now < t1) {
      line.classList.remove('alert');
      $('#status-sub').textContent = 'до ' + clockStr(t2);
    } else if (now < t2) {
      line.classList.add('alert');
      $('#status-sub').textContent = 'до ' + clockStr(t2);
    } else {
      line.classList.add('alert');
      $('#status-sub').textContent = 'окно пропущено';
    }
  }
  setIcon($('#status-btn-ico'), 'moon');
  $('#status-btn-title').textContent = 'Уложить';
}

// ---- Шапка: поповеры (открываются под шапкой, закрываются кликом мимо) ----
function reminderDayLabel(d) {
  const day = dateToStr(d);
  if (day === todayStr()) return 'Сегодня';
  if (day === dateToStr(addDays(new Date(), 1))) return 'Завтра';
  return parseDate(day).toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function togglePopover(name, btnEl) {
  // «noise» и «bell» есть в двух шапках — открываем поповер в той,
  // где нажата кнопка (шапка малыша / шапка мамы)
  const inMom = !!(btnEl && btnEl.closest('#mom-header'));
  const isDual = name === 'noise' || name === 'bell';
  const btn = btnEl || (isDual ? $('#hbtn-' + name) : $('#hbtn-' + name));
  const pop = isDual
    ? $('#pop-' + name + (inMom ? '-mom' : ''))
    : $('#pop-' + name);
  if (!btn || !pop || btn.hidden) return;
  const wasOpen = !pop.hidden;
  closePopovers();
  if (wasOpen) return;
  pop.hidden = false;
  $('#pop-scrim').hidden = false;
  btn.classList.add('open');
  btn.setAttribute('aria-expanded', 'true');
  if (name === 'bell') {
    state.popBellTab = reminderDueList().length ? 'due' : 'up';
    renderBellPopover();
    renderMomBellPopover();
  }
}

function closePopovers() {
  closeCtxMenu();
  const scrim = $('#pop-scrim');
  if (scrim) scrim.hidden = true;
  for (const n of ['noise', 'water', 'bell', 'noise-mom', 'bell-mom']) {
    const pop = $('#pop-' + n);
    if (pop) pop.hidden = true;
    const base = n.replace('-mom', '');
    for (const btn of [$('#hbtn-' + base), $('#mmbtn-' + base)]) {
      if (btn) {
        btn.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    }
  }
}

// ---- Контекстное меню «⋯» (маленький поповер без размытия фона) ----
let ctxAnchor = null; // кнопка, к которой приянкорено меню (для toggle)

function toggleCtxMenu(anchorEl, itemsHtml) {
  if (ctxAnchor === anchorEl && !$('#ctx-menu').hidden) { closeCtxMenu(); return; }
  openCtxMenu(anchorEl, itemsHtml);
}

function openCtxMenu(anchorEl, itemsHtml) {
  const menu = $('#ctx-menu');
  const scrim = $('#ctx-scrim');
  closePopovers();
  menu.innerHTML = itemsHtml;
  menu.hidden = false;
  scrim.hidden = false;
  ctxAnchor = anchorEl;
  // позиционируем под кнопкой, выравнивая по правому краю; при нехватке места снизу — над кнопкой
  menu.style.left = '0px';
  menu.style.top = '0px';
  const r = anchorEl.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = r.right - mw;
  if (left < 8) left = 8;
  if (left + mw > window.innerWidth - 8) left = window.innerWidth - 8 - mw;
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  menu.style.left = Math.round(left) + 'px';
  menu.style.top = Math.round(top) + 'px';
}

function closeCtxMenu() {
  const menu = $('#ctx-menu');
  if (menu && !menu.hidden) menu.hidden = true;
  const scrim = $('#ctx-scrim');
  if (scrim && !scrim.hidden) scrim.hidden = true;
  ctxAnchor = null;
}

// ---- Шапки (малыш и мама): видимость модулей и значки-индикаторы ----
function renderHeaderIcons() {
  const mod = state.db.settings.modules;
  const dueN = reminderDueList().length;
  const playing = !!Noise.playing;
  // шапка малыша
  $('#hbtn-noise').hidden = !mod.noise;
  $('#hbtn-bell').hidden = !mod.bell;
  $('#hbtn-noise').classList.toggle('playing', playing);
  const ind = $('#ind-bell');
  ind.hidden = !dueN;
  ind.textContent = dueN > 1 ? String(dueN) : '';
  // шапка мамы
  const mmNoise = $('#mmbtn-noise'), mmBell = $('#mmbtn-bell'), mind = $('#mind-bell');
  mmNoise.hidden = !mod.noise;
  mmBell.hidden = !mod.bell;
  mmNoise.classList.toggle('playing', playing);
  mind.hidden = !dueN;
  mind.textContent = dueN > 1 ? String(dueN) : '';
}

// ---- Поповер: белый шум (две шапки — малыша и мамы) ----
function renderNoiseUI() {
  const kind = state.noiseKind;
  const playing = !!Noise.playing;
  for (const popId of ['#pop-noise', '#pop-noise-mom']) {
    $$(popId + ' .pop-track').forEach((b) => b.classList.toggle('active', b.dataset.kind === kind));
  }
  const inner = (playing ? I('stop') : I('play')) + (playing ? 'Остановить' : 'Включить');
  for (const btnId of ['#btn-noise-play', '#btn-noise-play-mom']) {
    const btn = $(btnId);
    if (!btn) continue;
    btn.className = 'btn btn-block ' + (playing ? 'btn-danger' : 'btn-primary');
    btn.innerHTML = inner;
  }
  $('#hbtn-noise').classList.toggle('playing', playing);
  const mmNoise = $('#mmbtn-noise');
  if (mmNoise) mmNoise.classList.toggle('playing', playing);
}

function toggleNoise() {
  if (Noise.playing) {
    Noise.stop();
    renderNoiseUI();
  } else if (Noise.play()) {
    renderNoiseUI();
  }
}

function setNoiseKind(kind) {
  state.noiseKind = (kind === 'pink' || kind === 'brown') ? kind : 'white';
  Noise.setKind(state.noiseKind);
  renderNoiseUI();
}

// ---- Вкладка «Мама»: шапка, вода, лекарства, заметки ----
function renderMom() {
  const mod = state.db.settings.modules;

  // шапка мамы: видимость иконок как у малыша
  $('#mmbtn-noise').hidden = !mod.noise;
  $('#mmbtn-bell').hidden = !mod.bell;
  $('#mmbtn-noise').classList.toggle('playing', !!Noise.playing);
  const dueN = reminderDueList().length;
  $('#mind-bell').hidden = !dueN;
  $('#mind-bell').textContent = dueN > 1 ? String(dueN) : '';

  $('#mom-meals-card').hidden = false; // питание мамы всегда доступно
  $('#mom-water-card').hidden = !mod.water;
  if (mod.water) {
    const w = state.db.water[todayStr()] || 0;
    const goal = waterGoal();
    $('#mom-water-count').textContent = w;
    $('#mom-water-goal').textContent = goal;
    $('#mom-water-dots').innerHTML = Array.from({ length: goal }, (_, i) =>
      '<span class="dot' + (i < Math.min(w, goal) ? ' full' : '') + '"></span>'
    ).join('');
    $('#mom-water-plate').hidden = !waterMissed();
  }

  $('#meds-mom-card').hidden = !mod.medsmom;
  if (mod.medsmom) renderMedsList('mom');

  $('#mom-notes-card').hidden = !mod.notes;
  if (mod.notes) renderNotes();
  renderMomBellPopover();
}

// ---- Заметки: список, добавление, просмотр, правка, удаление ----
function noteById(id) { return state.db.notes.find((n) => n.id === id) || null; }

function noteFirstLine(n) {
  return n.text.split('\n').map((s) => s.trim()).find(Boolean) || 'Пустая заметка';
}

function noteMeta(n) {
  return dateRu(eventDay(n.updatedAt)) + ', ' + clockStr(new Date(n.updatedAt)) +
    (n.updatedAt !== n.createdAt ? ' · изменена' : '');
}

function renderNotes() {
  const body = $('#notes-body');
  if (!body) return;
  const ui = state.notesUI;
  // не перестраиваем открытую форму, пока поле ввода в фокусе — иначе собьется набор текста
  const taFocused = $('#note-text');
  if (taFocused && document.activeElement === taFocused && (ui.mode === 'add' || ui.mode === 'edit')) return;
  const count = state.db.notes.length;
  $('#notes-count').textContent = count
    ? count + ' ' + plural(count, 'заметка', 'заметки', 'заметок')
    : '';

  // форма добавления/правки
  if (ui.mode === 'add' || ui.mode === 'edit') {
    const note = ui.mode === 'edit' ? noteById(ui.id) : null;
    if (note || ui.mode === 'add') {
      body.innerHTML =
        '<textarea class="notes-area" id="note-text" maxlength="5000" placeholder="Текст заметки…">' + esc(note ? note.text : '') + '</textarea>' +
        '<div class="notes-btns">' +
        '<button type="button" class="btn btn-primary" data-action="note-save">Сохранить</button>' +
        '<button type="button" class="btn btn-ghost" data-action="note-cancel">Отмена</button>' +
        '</div>';
      return;
    }
    ui.mode = 'list'; // заметка не найдена — возвращаемся к списку
  }

  // просмотр заметки целиком
  if (ui.mode === 'view') {
    const note = noteById(ui.id);
    if (note) {
      body.innerHTML =
        '<div class="note-full">' + esc(note.text) + '</div>' +
        '<div class="note-meta">Создана: ' + noteMeta(note) + '</div>' +
        '<div class="notes-btns">' +
        '<button type="button" class="btn btn-primary" data-action="note-edit" data-id="' + note.id + '">' + I('edit') + 'Редактировать</button>' +
        '<button type="button" class="btn btn-danger" data-action="note-del" data-id="' + note.id + '">' + I('trash') + 'Удалить</button>' +
        '</div>' +
        '<button type="button" class="btn btn-ghost btn-block" data-action="note-back" style="margin-top:10px">К списку</button>';
      return;
    }
    ui.mode = 'list';
  }

  // список заметок + кнопка добавления (новые сверху)
  body.innerHTML = (count
    ? state.db.notes.map((n) => {
        const first = noteFirstLine(n);
        return '<div class="note-item" data-id="' + n.id + '">' +
        '<div class="note-item-body" data-action="note-open" data-id="' + n.id + '">' +
        '<div class="note-item-title">' + esc(first.length > 64 ? first.slice(0, 64) + '…' : first) + '</div>' +
        '<div class="note-meta">' + noteMeta(n) + '</div>' +
        '</div>' +
        '<button type="button" class="icon-btn" data-action="note-menu" data-id="' + n.id + '" aria-label="Меню заметки">' + I('dots') + '</button>' +
        '</div>';
      }).join('')
    : '<p class="hint" style="margin:2px 0 4px">Заметок пока нет — заведите первую: вопросы врачу, список покупок, наблюдения.</p>') +
    '<button type="button" class="btn btn-primary btn-block" data-action="note-add" style="margin-top:10px">' + I('plus') + 'Добавить заметку</button>';
}

function saveNote() {
  const ta = $('#note-text');
  const text = ta ? ta.value.trim() : '';
  if (!text) { toast('Введите текст заметки'); return; }
  const now = new Date().toISOString();
  if (state.notesUI.mode === 'edit') {
    const n = noteById(state.notesUI.id);
    if (!n) { state.notesUI = { mode: 'list', id: null }; renderMom(); return; }
    n.text = text.slice(0, 5000);
    n.updatedAt = now;
    toast('Заметка сохранена');
  } else {
    state.db.notes.unshift({ id: uid(), text: text.slice(0, 5000), createdAt: now, updatedAt: now });
    toast('Заметка добавлена');
  }
  saveDB();
  state.notesUI = { mode: 'list', id: null };
  renderMom();
}

function openNoteDelete(id) {
  const n = noteById(id);
  if (!n) return;
  const first = noteFirstLine(n).slice(0, 60);
  openModal('Удалить заметку?', '<p>«' + esc(first) + (first.length >= 60 ? '…' : '') + '» будет удалена безвозвратно.</p>', [
    { label: 'Удалить', action: 'modal-ok', kind: 'btn-danger' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => {
    state.db.notes = state.db.notes.filter((x) => x.id !== id);
    saveDB();
    state.notesUI = { mode: 'list', id: null };
    closeModal();
    renderMom();
    toast('Заметка удалена');
  };
}

// Поповер колокольчика в шапке мамы: те же вкладки, что и у малыша
function renderMomBellPopover() {
  const due = reminderDueList();
  const up = reminderUpcomingList();
  const meta = (it) =>
    reminderDayLabel(new Date(it.occ)) + ', ' + clockStr(new Date(it.occ)) + (it.r.repeat === 'daily' ? ' · каждый день' : '');
  let html = '';
  if (due.length) {
    html += '<div class="pop-list">' + due.map((it) =>
      '<div class="rem-item sm due" data-id="' + it.r.id + '">' +
      '<div class="rem-body"><div class="rem-title">' + esc(it.r.title) + '</div>' +
      '<div class="rem-meta">' + meta(it) + '</div></div>' +
      '<button type="button" class="icon-btn ok" data-action="reminder-done" aria-label="Выполнено">' + I('check') + '</button>' +
      '</div>'
    ).join('') + '</div>';
    html += '<button type="button" class="btn btn-ghost btn-block" data-action="bell-clear-due" style="margin-top:6px">Очистить все</button>';
  }
  html += '<div class="pop-list">' + (up.length ? up.map((it) =>
    '<div class="rem-item sm" data-id="' + it.r.id + '">' +
    '<div class="rem-body"><div class="rem-title">' + esc(it.r.title) + '</div>' +
    '<div class="rem-meta">' + meta(it) + '</div></div>' +
    '<button type="button" class="icon-btn" data-action="reminder-ics" aria-label="Добавить в календарь (.ics)">' + I('calendar') + '</button>' +
    '<button type="button" class="icon-btn danger" data-action="reminder-del" aria-label="Удалить напоминание">' + I('trash') + '</button>' +
    '</div>'
  ).join('') : '<p class="hint" style="margin:2px 0 4px">Запланированных напоминаний нет.</p>') + '</div>';
  html += '<button type="button" class="btn btn-primary btn-block" data-action="reminder-add" style="margin-top:6px">' + I('plus') + 'Добавить напоминание</button>';
  $('#pop-bell-mom').innerHTML = html;
}

// ---- Лекарства: список препаратов с кнопкой «Принял»/«Выпила» ----
function renderMedsList(owner) {
  const key = medOwnerKey(owner);
  const list = $('#meds-' + (owner === 'mom' ? 'mom' : 'child') + '-list');
  const today = medsOnDay(owner, todayStr());
  $('#meds-' + (owner === 'mom' ? 'mom' : 'child') + '-today').textContent = today.length
    ? 'Сегодня: ' + today.length + ' ' + plural(today.length, 'прием', 'приема', 'приемов')
    : 'Сегодня: —';
  if (!list) return;
  if (!state.db[key].length) {
    list.innerHTML = '<p class="hint" style="margin:2px 0 6px">' + (owner === 'mom'
      ? 'Препараты не добавлены — добавьте витамины или обезболивающие, чтобы фиксировать приемы одним тапом.'
      : 'Лекарства не добавлены — например, Витамин D3 или Эспумизан.') + '</p>';
    return;
  }
  list.innerHTML = state.db[key].map((med) => {
    const last = lastMedTake(med.id);
    const takenCount = today.filter((L) => L.medId === med.id).length;
    const takenToday = takenCount > 0;
    return '<div class="med-item" data-id="' + med.id + '">' +
      '<div class="med-body">' +
      '<div class="med-title">' + esc(med.name) + '</div>' +
      '<div class="med-meta">' +
      (med.dose ? esc(med.dose) + ' · ' : '') +
      (med.schedule ? esc(med.schedule) + ' · ' : '') +
      (takenToday
        ? (owner === 'mom' ? 'сегодня выпила' : 'сегодня принят') + (takenCount > 1 ? ' · ' + takenCount + ' ' + plural(takenCount, 'раз', 'раза', 'раз') : '')
        : (last ? 'последний прием ' + fmtT(last) : 'приемов пока не было')) +
      '</div></div>' +
      '<button type="button" class="med-take' + (takenToday ? ' taken' : '') + '" data-action="med-take" data-owner="' + owner + '" data-id="' + med.id + '">' +
      I('check') + (takenToday ? 'Принято' : 'Принять') + '</button>' +
      '<button type="button" class="icon-btn" data-action="med-menu" data-owner="' + owner + '" data-id="' + med.id + '" aria-label="Меню: ' + esc(med.name) + '">' + I('dots') + '</button>' +
      '</div>';
  }).join('');
}

// ---- Поповер: напоминания (вкладки «Пропущенные» / «Запланированные») ----
function renderBellPopover() {
  const due = reminderDueList();
  const up = reminderUpcomingList();
  if (!due.length) state.popBellTab = 'up'; // без пропущенных — только запланированные
  const meta = (it) =>
    reminderDayLabel(new Date(it.occ)) + ', ' + clockStr(new Date(it.occ)) + (it.r.repeat === 'daily' ? ' · каждый день' : '');
  let html = '';
  if (due.length) {
    html += '<div class="pop-tabs">' +
      '<button type="button" class="pop-tab' + (state.popBellTab === 'due' ? ' active' : '') + '" data-action="bell-tab" data-tab="due">Пропущенные · ' + due.length + '</button>' +
      '<button type="button" class="pop-tab' + (state.popBellTab === 'up' ? ' active' : '') + '" data-action="bell-tab" data-tab="up">Запланированные</button>' +
      '</div>';
  }
  if (state.popBellTab === 'due' && due.length) {
    html += '<div class="pop-list">' + due.map((it) =>
      '<div class="rem-item sm due" data-id="' + it.r.id + '">' +
      '<div class="rem-body"><div class="rem-title">' + esc(it.r.title) + '</div>' +
      '<div class="rem-meta">' + meta(it) + '</div></div>' +
      '<button type="button" class="icon-btn ok" data-action="reminder-done" aria-label="Выполнено">' + I('check') + '</button>' +
      '</div>'
    ).join('') + '</div>';
    html += '<button type="button" class="btn btn-ghost btn-block" data-action="bell-clear-due" style="margin-top:6px">Очистить все</button>';
  } else {
    html += '<div class="pop-list">' + (up.length ? up.map((it) =>
      '<div class="rem-item sm" data-id="' + it.r.id + '">' +
      '<div class="rem-body"><div class="rem-title">' + esc(it.r.title) + '</div>' +
      '<div class="rem-meta">' + meta(it) + '</div></div>' +
      '<button type="button" class="icon-btn" data-action="reminder-ics" aria-label="Добавить в календарь (.ics)">' + I('calendar') + '</button>' +
      '<button type="button" class="icon-btn danger" data-action="reminder-del" aria-label="Удалить напоминание">' + I('trash') + '</button>' +
      '</div>'
    ).join('') : '<p class="hint" style="margin:2px 0 4px">Запланированных напоминаний нет.</p>') + '</div>';
    html += '<button type="button" class="btn btn-primary btn-block" data-action="reminder-add" style="margin-top:6px">' + I('plus') + 'Добавить напоминание</button>';
    if ('Notification' in window && Notification.permission === 'default') {
      html += '<div style="text-align:center"><button type="button" class="btn-link" data-action="notif-ask">Разрешить уведомления</button></div>';
    }
  }
  $('#pop-bell').innerHTML = html;
}

// ---- Главная: сводка симптомов за сегодня ----
function renderSymptomsSummary() {
  const n = symptomsOnDay(todayStr()).length;
  $('#symptom-today').textContent = n
    ? 'Сегодня: ' + n + ' ' + plural(n, 'симптом', 'симптома', 'симптомов')
    : 'Сегодня: —';
}

// ---- Главная: грудь (независимые таймеры + бейдж «Последняя») ----
function renderBreast() {
  const last = lastBreastSide();
  for (const side of ['left', 'right']) {
    const f = activeBreast(side);
    const btn = $('#btn-breast-' + side);
    const tEl = $('#t-' + side);
    btn.classList.toggle('on', !!f);
    $('#badge-' + side).hidden = last !== side;
    if (f) {
      tEl.textContent = fmtClock(Date.now() - new Date(f.start).getTime());
      tEl.classList.add('on');
    } else {
      tEl.textContent = 'Нажмите, чтобы начать';
      tEl.classList.remove('on');
    }
  }
}

// ---- Главная: бутылочка ----
function renderBottle() {
  $('#bottle-vol').textContent = state.bottleVol;
  $('#vol-reset').hidden = state.bottleVol <= 0;
  $('#btn-save-bottle').disabled = state.bottleVol <= 0;
  $$('#bottle-content-seg button').forEach((b) => b.classList.toggle('active', b.dataset.content === state.bottleContent));
}

// ---- Главная (вся вкладка) ----
function renderHome() {
  $('#baby-name').textContent = state.db.settings.babyName || 'Малыш';
  $('#baby-age').textContent = 'Возраст: ' + ageText();
  renderHeaderIcons();
  renderStatus();

  // Кормление: режим грудь/бутылочка
  $$('#feed-mode-seg button').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.feedMode));
  $('#feed-breast').hidden = state.feedMode !== 'breast';
  $('#feed-bottle').hidden = state.feedMode !== 'bottle';
  renderBreast();
  renderBottle();

  // Подгузники: сводка за сегодня + панель консистенции
  const t = todayStr();
  const dips = diapersOnDay(t);
  const wet = dips.filter((d) => d.type !== 'poop').length;
  const dirty = dips.filter((d) => d.type !== 'pee').length;
  $('#diaper-today').textContent = dips.length
    ? 'Сегодня: ' + wet + ' мокрых · ' + dirty + ' грязных'
    : 'Сегодня: —';
  $('#cons-panel').hidden = !state.pendingDiaperType;
  if (state.pendingDiaperType) {
    $('#cons-title').textContent = 'Выберите консистенцию и цвет (' + DIAPER_LABEL[state.pendingDiaperType].toLowerCase() + '):';
  }

  renderSymptomsSummary();

  // Видимость блоков по модулям
  const mod = state.db.settings.modules;
  $('#meds-child-card').hidden = !mod.medschild;
  if (mod.medschild) renderMedsList('child');
  $('#bath-card').hidden = !mod.bath;
  if (mod.bath) {
    const n = bathsOnDay(todayStr()).length;
    $('#bath-today').textContent = n ? 'Сегодня: ' + n + ' ' + plural(n, 'купание', 'купания', 'купаний') : 'Сегодня: —';
    renderBath();
  }
}

// ---- Дневник: лента событий ----
function feedItemsForDay(day) {
  const items = [];
  for (const s of state.db.sleep) if (eventDay(s.start) === day) items.push({ kind: 'sleep', t: new Date(s.start).getTime(), ev: s });
  for (const f of state.db.feedings) if (eventDay(f.start) === day) items.push({ kind: 'feed', t: new Date(f.start).getTime(), ev: f });
  for (const d of state.db.diapers) if (eventDay(d.time) === day) items.push({ kind: 'diaper', t: new Date(d.time).getTime(), ev: d });
  for (const m of state.db.meals) if (eventDay(m.time) === day) items.push({ kind: 'meal', t: new Date(m.time).getTime(), ev: m });
  for (const y of state.db.symptoms) if (eventDay(y.time) === day) items.push({ kind: 'symptom', t: new Date(y.time).getTime(), ev: y });
  // события ребенка: купание
  if (state.db.settings.modules.bath) {
    for (const b of state.db.baths) if (eventDay(b.start) === day) items.push({ kind: 'bath', t: new Date(b.start).getTime(), ev: b });
  }
  // приемы лекарств ребенка и мамы
  if (state.db.settings.modules.medschild) {
    for (const L of state.db.medLogs) if (L.owner === 'child' && eventDay(L.time) === day) items.push({ kind: 'medchild', t: new Date(L.time).getTime(), ev: L });
  }
  if (state.db.settings.modules.medsmom) {
    for (const L of state.db.medLogs) if (L.owner === 'mom' && eventDay(L.time) === day) items.push({ kind: 'medmom', t: new Date(L.time).getTime(), ev: L });
  }
  // вода мамы — одна строка за день (модуль воды)
  if (state.db.settings.modules.water) {
    const w = state.db.water[day] || 0;
    if (w > 0) items.push({ kind: 'water', t: startOfDay(parseDate(day)).getTime() + 12 * 3600000, ev: { id: 'water-' + day, count: w, day: day } });
  }
  items.sort((x, y) => y.t - x.t); // свежие сверху
  return items;
}

function renderFeedItem(it) {
  const e = it.ev;
  let icon = '', cls = '', title = '', meta = '', badge = '', extra = '';
  if (it.kind === 'sleep') {
    icon = I('moon'); cls = 'lav'; title = 'Сон';
    const dur = (e.end ? new Date(e.end).getTime() : Date.now()) - new Date(e.start).getTime();
    meta = fmtT(e.start) + ' — ' + (e.end ? fmtT(e.end) : 'еще идет') + ' · ' + fmtDur(dur);
    if (!e.end) badge = '<span class="fi-badge live">идет</span>';
  } else if (it.kind === 'feed') {
    cls = 'accent';
    if (e.mode === 'breast') {
      icon = I('heart');
      title = 'Грудь · ' + (e.side === 'left' ? 'левая' : 'правая');
      const dur = (e.end ? new Date(e.end).getTime() : Date.now()) - new Date(e.start).getTime();
      meta = fmtT(e.start) + ' — ' + (e.end ? fmtT(e.end) : 'еще идет') + ' · ' + fmtDur(dur);
      if (!e.end) badge = '<span class="fi-badge live">идет</span>';
    } else {
      icon = I('bottle');
      title = 'Бутылочка · ' + e.volume + ' мл';
      meta = CONTENT_LABEL[e.content] + ' · ' + fmtT(e.start);
    }
  } else if (it.kind === 'diaper') {
    cls = 'mint';
    icon = e.type === 'pee' ? I('droplet') : (e.type === 'poop' ? I('poop') : I('mixed'));
    title = DIAPER_LABEL[e.type];
    meta = (e.consistency ? CONS_LABEL[e.consistency] + ' · ' : '') + fmtT(e.time);
  } else if (it.kind === 'symptom') {
    cls = 'danger';
    icon = e.type === 'colic' ? I('wind') : (e.type === 'crying' ? I('rain') : (e.type === 'rash' ? I('spots') : I('droplet')));
    title = SYMPTOM_LABEL[e.type];
    meta = fmtT(e.time);
    // умная связка: еда мамы + лекарства мамы и ребенка за 2–12 ч до симптома
    const prods = [];
    for (const m of mealsInWindow(e.time, 2, 12)) {
      for (const p of productTokens(m)) if (!prods.includes(p)) prods.push(p);
    }
    const medsTaken = [];
    for (const L of medsInWindow(e.time, 2, 12)) {
      const nm = medName(L.owner, L.medId);
      if (nm && !medsTaken.includes(nm)) medsTaken.push(nm + (L.owner === 'mom' ? ' (мама)' : ' (ребенок)'));
    }
    let ctx = '';
    if (prods.length) ctx += 'Еда мамы за 2–12 ч до: ' + esc(prods.join(', ')) + '. ';
    if (medsTaken.length) ctx += 'Лекарства за 2–12 ч до: ' + esc(medsTaken.join(', ')) + '.';
    extra = '<div class="trig-line">' + (ctx
      ? ctx.trim()
      : 'За 2–12 ч до симптома еда и лекарства не отмечены') + '</div>';
  } else if (it.kind === 'bath') {
    cls = 'info';
    icon = I('bath');
    title = 'Купание';
    const dur = (e.end ? new Date(e.end).getTime() : Date.now()) - new Date(e.start).getTime();
    meta = fmtT(e.start) + ' — ' + (e.end ? fmtT(e.end) : 'еще идет') + ' · ' + fmtDur(dur);
    if (!e.end) badge = '<span class="fi-badge live">идет</span>';
  } else if (it.kind === 'medchild' || it.kind === 'medmom') {
    cls = 'mint';
    icon = I('pill');
    const nm = medName(e.owner, e.medId);
    const med = state.db[medOwnerKey(e.owner)].find((x) => x.id === e.medId);
    title = (it.kind === 'medmom' ? 'Препарат мамы' : 'Лекарство ребенка') + ' · ' + (nm || '?');
    meta = (med && med.dose ? med.dose + ' · ' : '') + fmtT(e.time);
  } else if (it.kind === 'water') {
    cls = 'info';
    icon = I('glass');
    title = 'Вода мамы';
    meta = e.count + ' ' + plural(e.count, 'стакан', 'стакана', 'стаканов') + ' за день';
  } else {
    cls = 'info'; icon = I('meal');
    title = MEAL_LABEL[e.mealType] + ' мамы';
    meta = esc(e.products) + ' · ' + fmtT(e.time);
    if (e.isNew) badge = '<span class="fi-badge new">новый продукт</span>';
    extra = '<div class="react-row">' + ['ok', 'colic', 'rash'].map((r) =>
      '<button type="button" class="chip' + (e.reaction === r ? ' active' : '') + '" data-reaction="' + r + '" data-action="meal-react">' + REACT_LABEL[r] + '</button>'
    ).join('') + '</div>';
  }
  return '<div class="feed-item" data-kind="' + it.kind + '" data-id="' + e.id + '">' +
    '<div class="fi-icon ' + cls + '">' + icon + '</div>' +
    '<div class="fi-body"><div class="fi-title">' + title + ' ' + badge + '</div>' +
    '<div class="fi-meta">' + meta + '</div>' + extra + '</div>' +
    '<div class="fi-actions">' +
    '<button type="button" class="icon-btn" data-action="ev-edit" aria-label="Редактировать время">' + I('edit') + '</button>' +
    '<button type="button" class="icon-btn danger" data-action="ev-del" aria-label="Удалить запись">' + I('trash') + '</button>' +
    '</div></div>';
}

function renderDiary() {
  // листалка даты — над подвкладками, общий для ленты и статистики
  const day = state.diaryDate;
  const t = todayStr();
  let label = fmtDateHuman(day);
  if (day === t) label = 'Сегодня';
  else if (day === dateToStr(addDays(new Date(), -1))) label = 'Вчера';
  $('#day-label').textContent = label;
  $('#day-sub').textContent = dateRu(day);
  $('#btn-day-next').disabled = day >= t;

  // подвкладки: Лента | Статистика и Отчет
  state.diarySub = state.diarySub === 'stats' ? 'stats' : 'feed';
  $$('#diary-subtabs button').forEach((b) => b.classList.toggle('active', b.dataset.subtab === state.diarySub));
  $('#diary-feed-view').hidden = state.diarySub !== 'feed';
  $('#diary-stats-view').hidden = state.diarySub !== 'stats';
  if (state.diarySub === 'stats') { renderStats(day); return; }
  const items = feedItemsForDay(day);
  $('#feed-list').innerHTML = items.length
    ? '<div class="card feed-card">' + items.map(renderFeedItem).join('') + '</div>'
    : '<div class="card empty">' + I('clock') + '<p><b>Записей за этот день нет</b></p><p class="hint">События ребенка отмечаются на вкладке «Ребенок», приемы пищи, вода и лекарства мамы — на вкладке «Мама».</p></div>';
}

// ---- Статистика ----
function statCard(icon, cls, cap, val, sub) {
  return '<div class="stat-card"><div class="s-cap">' + icon + cap + '</div>' +
    '<div class="s-val ' + cls + '">' + val + '</div><div class="s-sub">' + sub + '</div></div>';
}

function renderStats(day) {
  const t = day || todayStr();
  const isToday = t === todayStr();
  const dayTitle = isToday ? 'Сегодня' : dateRu(t);
  const sleepsToday = state.db.sleep.filter((s) => eventDay(s.start) === t);
  const feeds = feedingsOnDay(t);
  const bottleMl = feeds.filter((f) => f.mode === 'bottle').reduce((sum, f) => sum + (f.volume || 0), 0);
  const dips = diapersOnDay(t);
  const wet = dips.filter((d) => d.type !== 'poop').length;
  const dirty = dips.filter((d) => d.type !== 'pee').length;
  const water = state.db.water[t] || 0;
  $('#stats-today').innerHTML =
    '<h2 class="page-title">' + dayTitle + '</h2>' +
    '<div class="stat-grid">' +
    statCard(I('moon'), 'lav', 'Сон', fmtDur(sleepMsOnDay(t)), sleepsToday.length + ' ' + plural(sleepsToday.length, 'сон', 'сна', 'снов')) +
    statCard(I('heart'), 'accent', 'Кормления', String(feeds.length), 'бутылочка: ' + bottleMl + ' мл') +
    statCard(I('droplet'), 'mint', 'Подгузники', String(wet + dirty), wet + ' мокрых · ' + dirty + ' грязных') +
    (state.db.settings.modules.water
      ? statCard(I('glass'), 'info', 'Вода мамы', String(water), 'из ' + waterGoal() + ' ' + plural(waterGoal(), 'стакана', 'стаканов', 'стаканов'))
      : statCard(I('bath'), 'info', 'Купание', String(state.db.settings.modules.bath ? bathsOnDay(t).length : 0), 'за ' + (isToday ? 'сегодня' : 'день'))) +
    '</div>';
  renderCharts();
  renderTriggers();
}

function renderCharts() {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(dateToStr(addDays(new Date(), -i)));
  const t = todayStr();
  const sleepH = days.map((d) => sleepMsOnDay(d) / 3600000);
  const sleepN = days.map((d) => state.db.sleep.filter((s) => eventDay(s.start) === d && s.end).length);
  const feedN = days.map((d) => feedingsOnDay(d).length);
  const bottleMl = days.map((d) => feedingsOnDay(d).filter((f) => f.mode === 'bottle').reduce((sum, f) => sum + (f.volume || 0), 0));
  const wetN = days.map((d) => diapersOnDay(d).filter((x) => x.type !== 'poop').length);
  const dirtyN = days.map((d) => diapersOnDay(d).filter((x) => x.type !== 'pee').length);
  const maxSleep = Math.max(1, ...sleepH);
  const maxFeed = Math.max(1, ...feedN);
  const maxDip = Math.max(1, ...wetN.map((w, i) => w + dirtyN[i]));
  const fmt1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const col = (i, inner) => '<div class="bcol' + (days[i] === t ? ' today' : '') + '">' + inner + '<div class="blab">' + dayLab(days[i]) + '</div></div>';
  const sleepCols = days.map((_, i) => col(i,
    '<div class="bval">' + fmt1(sleepH[i]) + '</div>' +
    '<div class="bval2">' + sleepN[i] + ' сн.</div>' +
    '<div class="barwrap"><div class="bar" style="height:' + Math.max(2, sleepH[i] / maxSleep * 100) + '%"></div></div>'
  )).join('');
  const feedCols = days.map((_, i) => col(i,
    '<div class="bval">' + feedN[i] + '</div>' +
    '<div class="bval2">' + (bottleMl[i] ? bottleMl[i] + ' мл' : '—') + '</div>' +
    '<div class="barwrap"><div class="bar" style="height:' + Math.max(2, feedN[i] / maxFeed * 100) + '%"></div></div>'
  )).join('');
  const dipCols = days.map((_, i) => col(i,
    '<div class="bval">' + (wetN[i] + dirtyN[i]) + '</div>' +
    '<div class="bval2">' + wetN[i] + '+' + dirtyN[i] + '</div>' +
    '<div class="barwrap">' +
    '<div class="bar bar-dirty" style="height:' + (dirtyN[i] / maxDip * 100) + '%"></div>' +
    '<div class="bar bar-wet" style="height:' + (wetN[i] / maxDip * 100) + '%"></div>' +
    '</div>'
  )).join('');
  $('#stats-charts').innerHTML =
    '<h2 class="page-title">Последние 7 дней</h2>' +
    '<div class="card"><div class="card-head"><h2>' + I('moon') + 'Сон, ч в сутки</h2></div><div class="barchart b-sleep">' + sleepCols + '</div></div>' +
    '<div class="card"><div class="card-head"><h2>' + I('heart') + 'Кормления в сутки</h2><span class="muted">мл — из бутылочки</span></div><div class="barchart b-feed">' + feedCols + '</div></div>' +
    '<div class="card"><div class="card-head"><h2>' + I('droplet') + 'Подгузники в сутки</h2></div><div class="barchart">' + dipCols + '</div>' +
    '<div class="legend"><span><i class="sw wet"></i>мокрые</span><span><i class="sw dirty"></i>грязные</span></div></div>';
}

// ---- Статистика: возможные триггеры питания и лекарств ----
function renderTriggers() {
  const res = buildTriggers();
  let foodInner;
  if (!res.foodItems.length) {
    foodInner = '<p class="hint" style="margin:0">' + (res.hasSymptoms
      ? 'Перед приступами не найдено приемов пищи мамы за 2–12 часов.'
      : 'Колик и сыпи за последние 7 дней не зафиксировано.') + '</p>';
  } else {
    foodInner = '<div class="trig-list">' + res.foodItems.map((it) =>
      '<span class="trig-chip' + (it.isNew ? ' new' : '') + '">' + esc(it.name) +
      ' <b>×' + it.n + '</b>' + (it.isNew ? '<i>новый</i>' : '') + '</span>'
    ).join('') + '</div>';
  }
  let medInner;
  if (!res.medItems.length) {
    medInner = '<p class="hint" style="margin:0">' + (res.hasSymptoms
      ? 'Перед приступами не найдено приемов лекарств или витаминов за 2–12 часов.'
      : 'Лекарств и витаминов в окне анализа нет — не отмечено и колик/сыпи.') + '</p>';
  } else {
    medInner = '<div class="trig-list">' + res.medItems.map((it) =>
      '<span class="trig-chip">' + esc(it.name) + ' <b>×' + it.n + '</b></span>'
    ).join('') + '</div>';
  }
  $('#stats-triggers').innerHTML =
    '<div class="card"><div class="card-head"><h2>' + I('alert') + 'Возможные триггеры питания</h2></div>' +
    '<p class="hint" style="margin:0 0 10px">Продукты из рациона мамы, которые чаще всего встречались за 2–12 часов до приступов колик или сыпи (последние 7 дней).</p>' +
    foodInner + '</div>' +
    '<div class="card"><div class="card-head"><h2>' + I('pill') + 'Возможные триггеры — лекарства и витамины</h2></div>' +
    '<p class="hint" style="margin:0 0 10px">Препараты мамы и ребенка, принятые за 2–12 часов до приступов колик или сыпи (последние 7 дней).</p>' +
    medInner + '</div>';
}

// ---- Настройки ----
function renderSettings() {
  $('#set-name').value = state.db.settings.babyName;
  $('#set-birth').value = state.db.settings.birthDate;
  $('#age-hint').textContent = 'Сейчас: ' + ageText() + ' · дата рождения ' + dateRu(state.db.settings.birthDate);

  // модули: тумблеры (аккордеон с настройками — у воды)
  for (const name of ['noise', 'water', 'bell', 'bath', 'medschild', 'medsmom', 'notes']) {
    const row = $('#mod-item-' + name + ' .mod-row');
    if (!row) continue;
    const on = !!state.db.settings.modules[name];
    row.classList.toggle('on', on);
    row.setAttribute('aria-checked', on ? 'true' : 'false');
  }

  // настройки воды внутри аккордеона: активны только при включенном модуле
  const waterOn = !!state.db.settings.modules.water;
  $$('#water-goal-seg button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.goal) === waterGoal());
    b.disabled = !waterOn;
  });
  const sw = $('#water-remind-switch');
  sw.classList.toggle('on', !!state.db.settings.waterRemind);
  sw.setAttribute('aria-checked', state.db.settings.waterRemind ? 'true' : 'false');
  sw.style.opacity = waterOn ? '' : '.45';
  sw.style.pointerEvents = waterOn ? '' : 'none';
  const caret = $('#mod-item-water .mod-caret');
  const waterItem = $('#mod-item-water');
  caret.setAttribute('aria-expanded', waterItem.classList.contains('open') ? 'true' : 'false');
  caret.style.opacity = waterOn ? '' : '.45';
  caret.style.pointerEvents = waterOn ? '' : 'none';
  // аккордеон воды автоматически закрывается при выключении модуля
  if (!waterOn) waterItem.classList.remove('open');
}

function renderAll() {
  renderHome();
  renderMom();
  renderDiary();
  renderStats(state.diaryDate);
  renderSettings();
  renderNoiseUI();
  renderBellPopover();
  renderHeaderIcons();
}

// ---- Модалки: редактирование времени ----
function eventTitle(kind, e) {
  if (kind === 'sleep') return 'Сон';
  if (kind === 'bath') return 'Купание';
  if (kind === 'feed') {
    return e.mode === 'breast'
      ? 'Грудь · ' + (e.side === 'left' ? 'левая' : 'правая')
      : 'Бутылочка · ' + e.volume + ' мл';
  }
  if (kind === 'diaper') return DIAPER_LABEL[e.type];
  if (kind === 'symptom') return SYMPTOM_LABEL[e.type];
  return MEAL_LABEL[e.mealType] + ' мамы';
}

function combineDayTime(base, hhmm) {
  const p = hhmm.split(':').map(Number);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), p[0], p[1], 0, 0);
}

function openEditModal(kind, id) {
  const ev = findEvent(kind, id);
  if (!ev) return;
  const isInterval = kind === 'sleep' || kind === 'bath' || (kind === 'feed' && ev.mode === 'breast');
  let body = '';
  if (isInterval) {
    body = '<div class="time-row">' +
      '<div class="field"><label for="edit-start">Начало</label><input type="time" id="edit-start" value="' + fmtT(ev.start) + '"></div>' +
      '<div class="field"><label for="edit-end">Конец</label><input type="time" id="edit-end" value="' + (ev.end ? fmtT(ev.end) : '') + '"' + (ev.end ? '' : ' disabled') + '></div>' +
      '</div>' + (ev.end ? '' : '<p class="hint" style="margin-top:0">Запись еще идет — можно изменить только время начала.</p>');
  } else {
    const iso = (kind === 'feed' || kind === 'sleep') ? ev.start : ev.time;
    body = '<div class="field"><label for="edit-time">Время</label><input type="time" id="edit-time" value="' + fmtT(iso) + '"></div>';
  }
  openModal('Редактировать запись', body, [
    { label: 'Сохранить', action: 'modal-ok', kind: 'btn-primary' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => saveEdit(kind, id);
}

function saveEdit(kind, id) {
  const ev = findEvent(kind, id);
  if (!ev) { closeModal(); return; }
  if (kind === 'sleep' || kind === 'bath' || (kind === 'feed' && ev.mode === 'breast')) {
    const sv = $('#edit-start').value;
    if (!sv) { toast('Укажите время начала'); return; }
    const base = new Date(ev.start);
    const ns = combineDayTime(base, sv);
    if (isNaN(ns.getTime())) { toast('Неверное время'); return; }
    if (ev.end) {
      const evv = $('#edit-end').value;
      if (!evv) { toast('Укажите время конца'); return; }
      let ne = combineDayTime(base, evv);
      if (ne.getTime() <= ns.getTime()) ne = addDays(ne, 1); // конец на следующие сутки
      const maxMs = kind === 'sleep' ? 24 * 3600000 : 6 * 3600000;
      if (ne.getTime() - ns.getTime() > maxMs) {
        toast(kind === 'sleep' ? 'Сон не может длиться больше 24 часов' : 'Запись не может длиться больше 6 часов');
        return;
      }
      if (ne.getTime() - ns.getTime() < 60000) { toast('Длительность меньше минуты'); return; }
      ev.start = ns.toISOString();
      ev.end = ne.toISOString();
    } else {
      ev.start = ns.toISOString();
    }
  } else {
    const tv = $('#edit-time').value;
    if (!tv) { toast('Укажите время'); return; }
    const base = new Date((kind === 'feed' || kind === 'sleep') ? ev.start : ev.time);
    const nd = combineDayTime(base, tv);
    if (isNaN(nd.getTime())) { toast('Неверное время'); return; }
    if (kind === 'feed' || kind === 'sleep') ev.start = nd.toISOString();
    else if (kind === 'diaper') ev.time = nd.toISOString();
    else ev.time = nd.toISOString();
  }
  ev.updatedAt = new Date().toISOString();
  saveDB();
  closeModal();
  renderAll();
  toast('Запись обновлена');
}

// ---- Модалка: удаление с подтверждением ----
function openDeleteModal(kind, id) {
  const ev = findEvent(kind, id);
  if (!ev) return;
  openModal('Удалить запись?', '<p>«' + esc(eventTitle(kind, ev)) + '» будет удалена безвозвратно.</p>', [
    { label: 'Удалить', action: 'modal-ok', kind: 'btn-danger' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => {
    const coll = COLL[kind];
    state.db[coll] = state.db[coll].filter((x) => x.id !== id);
    saveDB();
    closeModal();
    renderAll();
    toast('Запись удалена');
  };
}

// ---- Модалка: прием пищи мамы ----
// Реакция ребенка выбирается позже — в ленте дневника (чипы «Норма/Колики/Сыпь»)
function openMealModal() {
  const h = new Date().getHours();
  const defType = (h >= 5 && h < 11) ? 'breakfast' : (h >= 11 && h < 16) ? 'lunch' : (h >= 16 && h < 19) ? 'snack' : 'dinner';
  state.modalMeal.type = defType;
  const body =
    '<div class="field"><label>Тип приема пищи</label><div class="seg modal-seg" id="meal-type-seg">' +
    Object.keys(MEAL_LABEL).map((t) =>
      '<button type="button" data-action="meal-type" data-type="' + t + '"' + (t === defType ? ' class="active"' : '') + '>' + MEAL_LABEL[t] + '</button>'
    ).join('') + '</div></div>' +
    '<div class="field"><label for="meal-products">Продукты (через запятую)</label>' +
    '<textarea id="meal-products" maxlength="500" placeholder="Например: овсянка на молоке, банан, грецкие орехи"></textarea></div>' +
    '<div class="check-row"><input type="checkbox" id="meal-new"><label for="meal-new">Новый продукт в рационе мамы</label></div>';
  openModal('Прием пищи мамы', body, [
    { label: 'Сохранить', action: 'modal-ok', kind: 'btn-primary' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = saveMeal;
}

function saveMeal() {
  const products = $('#meal-products').value.trim();
  if (!products) { toast('Укажите список продуктов'); return; }
  const now = new Date();
  // прием пищи добавляется на вкладке «Мама» — пишем в текущий день
  const when = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), 0, 0);
  state.db.meals.push({
    id: uid(),
    mealType: state.modalMeal.type,
    products: products,
    isNew: $('#meal-new').checked,
    reaction: null, // реакция ребенка отмечается в ленте дневника
    time: when.toISOString(),
    updatedAt: now.toISOString()
  });
  saveDB();
  closeModal();
  renderAll();
  toast('Прием пищи добавлен');
}

// ---- Модалка: новое напоминание ----
function openReminderModal() {
  state.modalReminder.repeat = 'once';
  // по умолчанию — ближайшие полчаса/час от текущего момента
  const d = new Date(Date.now() + 3600000);
  if (d.getMinutes() >= 30) { d.setMinutes(0); d.setHours(d.getHours() + 1); }
  else d.setMinutes(30);
  const body =
    '<div class="field"><label for="rem-title">Название</label>' +
    '<input type="text" id="rem-title" maxlength="100" placeholder="Например: Витамин D, Педиатр, День рождения соседа"></div>' +
    '<div class="time-row">' +
    '<div class="field"><label for="rem-date">Дата</label><input type="date" id="rem-date" value="' + todayStr() + '"></div>' +
    '<div class="field"><label for="rem-time">Время</label><input type="time" id="rem-time" value="' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + '"></div>' +
    '</div>' +
    '<div class="field"><label>Повтор</label><div class="seg modal-seg" id="rem-repeat-seg">' +
    '<button type="button" data-action="rem-repeat" data-repeat="once" class="active">Один раз</button>' +
    '<button type="button" data-action="rem-repeat" data-repeat="daily">Каждый день</button>' +
    '</div></div>';
  openModal('Новое напоминание', body, [
    { label: 'Сохранить', action: 'modal-ok', kind: 'btn-primary' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = saveReminder;
}

function saveReminder() {
  const title = $('#rem-title').value.trim();
  if (!title) { toast('Укажите название'); return; }
  const dv = $('#rem-date').value;
  const tv = $('#rem-time').value;
  if (!isDateStr(dv) || !tv) { toast('Укажите дату и время'); return; }
  const when = combineDayTime(parseDate(dv), tv);
  if (isNaN(when.getTime())) { toast('Неверные дата или время'); return; }
  const repeat = state.modalReminder.repeat === 'daily' ? 'daily' : 'once';
  const now = new Date();
  if (repeat === 'once' && when.getTime() <= now.getTime()) { toast('Укажите время в будущем'); return; }
  // ежедневное с прошедшим сегодня временем не должно звенеть сразу — начнем с завтра
  const dailyPassed = repeat === 'daily' && when.getTime() <= now.getTime();
  state.db.reminders.push({
    id: uid(),
    title: title,
    time: when.toISOString(),
    repeat: repeat,
    done: false,
    doneAt: null,
    lastNotifiedAt: dailyPassed ? now.toISOString() : null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  });
  saveDB();
  closeModal();
  renderAll();
  askNotificationPermission();
  toast('Напоминание добавлено');
}

// ---- Модалка: удаление напоминания с подтверждением ----
function openReminderDelete(id) {
  const r = state.db.reminders.find((x) => x.id === id);
  if (!r) return;
  openModal('Удалить напоминание?', '<p>«' + esc(r.title) + '» будет удалено безвозвратно.</p>', [
    { label: 'Удалить', action: 'modal-ok', kind: 'btn-danger' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => {
    state.db.reminders = state.db.reminders.filter((x) => x.id !== id);
    saveDB();
    closeModal();
    renderAll();
    toast('Напоминание удалено');
  };
}

// ---- Модалка: сброс всех данных ----
function openResetModal() {
  openModal('Сбросить все данные?', '<p>Будут удалены все записи: сон, кормления, подгузники, симптомы, напоминания, дневник питания мамы и настройки. Действие необратимо — сначала можно скачать бэкап.</p>', [
    { label: 'Удалить всё', action: 'modal-ok', kind: 'btn-danger' },
    { label: 'Отмена', action: 'modal-cancel', kind: 'btn-ghost' }
  ]);
  modalOnOk = () => {
    try { localStorage.removeItem(DB_KEY); } catch (err) { /* уже пусто */ }
    state.db = defaultDB();
    state.diaryDate = todayStr();
    state.pendingDiaperType = null;
    state.bottleVol = 0;
    state.feedMode = 'breast';
    state.bottleContent = 'milk';
    state.diarySub = 'feed';
    saveDB();
    applyTheme();
    renderAll();
    closeModal();
    toast('Все данные сброшены');
  };
}

/* ============================================================
   6. EVENT HANDLERS & INIT
   ============================================================ */

// Единый делегированный обработчик кликов — работает и для таб-бара,
// и для всех динамических списков (лента дневника, чипы реакций и т.д.)
document.addEventListener('click', (e) => {
  if (e.target === $('#modal-overlay')) { closeModal(); return; }
  // клик мимо шапок и модалки закрывает поповеры (кроме клика по кнопке, к которой приянкорено контекстное меню — там toggle)
  if (!e.target.closest('#app-header') && !e.target.closest('#mom-header') && !e.target.closest('.modal') &&
      !(ctxAnchor && !$('#ctx-menu').hidden && ctxAnchor.contains(e.target))) closePopovers();
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const item = el.closest('.feed-item');
  const rem = el.closest('.rem-item');
  switch (el.dataset.action) {
    case 'tab': switchTab(el.dataset.tab); break;
    case 'sleep-toggle': toggleSleep(); break;
    case 'hpop': togglePopover(el.dataset.pop, el); break;
    case 'bell-tab':
      state.popBellTab = el.dataset.tab === 'due' ? 'due' : 'up';
      renderBellPopover();
      break;
    case 'bell-clear-due': clearDueReminders(); break;
    case 'module-toggle': toggleModule(el.dataset.module); break;
    case 'module-caret': {
      const mi = $('#mod-item-' + el.dataset.module);
      if (mi) mi.classList.toggle('open');
      renderSettings();
      break;
    }
    case 'feed-mode':
      state.feedMode = el.dataset.mode === 'bottle' ? 'bottle' : 'breast';
      renderHome();
      break;
    case 'breast-toggle': toggleBreast(el.dataset.side); break;
    case 'vol-add': changeVolume(parseInt(el.dataset.ml, 10)); break;
    case 'vol-set': setVolumeFromInput(); break;
    case 'vol-reset': state.bottleVol = 0; renderHome(); break;
    case 'bottle-content':
      state.bottleContent = el.dataset.content === 'formula' ? 'formula' : 'milk';
      renderHome();
      break;
    case 'bottle-save': saveBottle(); break;
    case 'diaper-quick': diaperQuick(el.dataset.type); break;
    case 'diaper-cons': diaperCons(el.dataset.cons); break;
    case 'diaper-cancel': state.pendingDiaperType = null; renderHome(); break;
    case 'bath-toggle': toggleBath(); break;
    case 'med-add': openMedModal(el.dataset.owner); break;
    case 'med-sched':
      state.modalMed.sched = el.dataset.sched === 'daily' ? 'daily' : 'none';
      segActivate(el);
      $('#med-time-field').hidden = state.modalMed.sched !== 'daily';
      break;
    case 'med-take': {
      const mid = el.dataset.id, mown = el.dataset.owner;
      const taken = medsOnDay(mown, todayStr()).some((L) => L.medId === mid);
      if (!taken) { medTake(mown, mid); break; }
      // повторное нажатие по принятому — меню отмены/повтора
      toggleCtxMenu(el,
        '<button type="button" class="ctx-item" data-action="ctx-pick" data-act="med-undo" data-owner="' + mown + '" data-id="' + mid + '">' + I('undo') + 'Отменить прием</button>' +
        '<button type="button" class="ctx-item" data-action="ctx-pick" data-act="med-repeat" data-owner="' + mown + '" data-id="' + mid + '">' + I('plus') + 'Повторный прием</button>');
      break;
    }
    case 'med-del': openMedDelete(el.dataset.owner, el.dataset.id); break;
    case 'med-menu': {
      const mid = el.dataset.id, mown = el.dataset.owner;
      toggleCtxMenu(el,
        '<button type="button" class="ctx-item" data-action="ctx-pick" data-act="med-edit" data-owner="' + mown + '" data-id="' + mid + '">' + I('edit') + 'Редактировать</button>' +
        '<button type="button" class="ctx-item danger" data-action="ctx-pick" data-act="med-del" data-owner="' + mown + '" data-id="' + mid + '">' + I('trash') + 'Удалить</button>');
      break;
    }
    case 'note-menu': {
      const nid = el.dataset.id;
      toggleCtxMenu(el,
        '<button type="button" class="ctx-item" data-action="ctx-pick" data-act="note-edit" data-id="' + nid + '">' + I('edit') + 'Редактировать</button>' +
        '<button type="button" class="ctx-item danger" data-action="ctx-pick" data-act="note-del" data-id="' + nid + '">' + I('trash') + 'Удалить</button>');
      break;
    }
    case 'ctx-pick': {
      const act = el.dataset.act;
      closeCtxMenu();
      if (act === 'med-edit') openMedModal(el.dataset.owner, el.dataset.id);
      else if (act === 'med-del') openMedDelete(el.dataset.owner, el.dataset.id);
      else if (act === 'med-undo') medUndo(el.dataset.owner, el.dataset.id);
      else if (act === 'med-repeat') medTake(el.dataset.owner, el.dataset.id);
      else if (act === 'note-edit') {
        state.notesUI = { mode: 'edit', id: el.dataset.id };
        renderMom();
        const noteTa = $('#note-text');
        if (noteTa) noteTa.focus();
      } else if (act === 'note-del') openNoteDelete(el.dataset.id);
      break;
    }
    case 'note-add':
    case 'note-edit': {
      const editing = el.dataset.action === 'note-edit';
      state.notesUI = { mode: editing ? 'edit' : 'add', id: editing ? el.dataset.id : null };
      renderMom();
      const noteTa = $('#note-text');
      if (noteTa) noteTa.focus();
      break;
    }
    case 'note-open': state.notesUI = { mode: 'view', id: el.dataset.id }; renderMom(); break;
    case 'note-save': saveNote(); break;
    case 'note-cancel':
    case 'note-back': state.notesUI = { mode: 'list', id: null }; renderMom(); break;
    case 'note-del': openNoteDelete(el.dataset.id); break;
    case 'diary-subtab':
      state.diarySub = el.dataset.subtab === 'stats' ? 'stats' : 'feed';
      renderDiary();
      break;
    case 'symptom-add': addSymptom(el.dataset.type); break;
    case 'reminder-add': openReminderModal(); break;
    case 'rem-repeat':
      state.modalReminder.repeat = el.dataset.repeat === 'daily' ? 'daily' : 'once';
      segActivate(el);
      break;
    case 'reminder-done': if (rem) reminderDone(rem.dataset.id); break;
    case 'reminder-ics': if (rem) downloadIcs(state.db.reminders.find((r) => r.id === rem.dataset.id)); break;
    case 'reminder-del': if (rem) openReminderDelete(rem.dataset.id); break;
    case 'notif-ask': askNotificationPermission(); break;
    case 'noise-toggle': toggleNoise(); break;
    case 'noise-kind': setNoiseKind(el.dataset.kind); break;
    case 'day-prev': shiftDay(-1); break;
    case 'day-next': shiftDay(1); break;
    case 'day-today': state.diaryDate = todayStr(); renderDiary(); renderStats(todayStr()); break;
    case 'meal-add': openMealModal(); break;
    case 'meal-type': state.modalMeal.type = el.dataset.type; segActivate(el); break;
    case 'meal-react': if (item) setMealReaction(item.dataset.id, el.dataset.reaction); break;
    case 'ev-edit': if (item) openEditModal(item.dataset.kind, item.dataset.id); break;
    case 'ev-del': if (item) openDeleteModal(item.dataset.kind, item.dataset.id); break;
    case 'copy-report': copyReport(); break;
    case 'water-add': waterAdd(1); break;
    case 'water-remove': waterAdd(-1); break;
    case 'water-goal': setWaterGoal(el.dataset.goal); break;
    case 'water-remind': toggleWaterRemind(); break;
    case 'theme-cycle': cycleTheme(); break;
    case 'export': exportBackup(); break;
    case 'import': $('#import-input').click(); break;
    case 'reset': openResetModal(); break;
    case 'modal-ok': if (modalOnOk) modalOnOk(); break;
    case 'modal-cancel': closeModal(); break;
  }
});

// Слушатели полей ввода
$('#set-name').addEventListener('change', () => {
  const v = $('#set-name').value.trim();
  state.db.settings.babyName = v || 'Малыш';
  saveDB();
  renderAll();
});

$('#set-birth').addEventListener('change', () => {
  const v = $('#set-birth').value;
  if (!isDateStr(v)) { toast('Укажите дату рождения'); renderSettings(); return; }
  if (startOfDay(parseDate(v)) > startOfDay(new Date())) {
    toast('Дата рождения не может быть в будущем');
    renderSettings();
    return;
  }
  state.db.settings.birthDate = v;
  saveDB();
  renderAll();
});

$('#bottle-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); setVolumeFromInput(); }
});

$('#noise-vol').addEventListener('input', (e) => {
  Noise.setVolume(Number(e.target.value) / 100);
});

$('#noise-vol-mom').addEventListener('input', (e) => {
  Noise.setVolume(Number(e.target.value) / 100);
});

$('#import-input').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = ''; // чтобы тот же файл можно было выбрать повторно
  if (f) importBackupFile(f);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closePopovers(); closeModal(); }
});

// ---- Переключение вкладок ----
function switchTab(tab) {
  state.tab = ['home', 'mom', 'diary', 'settings'].includes(tab) ? tab : 'home';
  $$('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + state.tab));
  $$('#tabbar .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
  window.scrollTo(0, 0);
  renderTab(state.tab);
}

function renderTab(tab) {
  if (tab === 'home') renderHome();
  else if (tab === 'mom') renderMom();
  else if (tab === 'diary') renderDiary();
  else renderSettings();
}

function shiftDay(n) {
  const s = dateToStr(addDays(parseDate(state.diaryDate), n));
  if (s > todayStr()) return; // в будущее не уходим
  state.diaryDate = s;
  renderDiary();
  renderStats(s); // листалка сверху действует и на статистику
}

// ---- Тикер: живые таймеры, значки в шапке и смена суток ----
function tick() {
  const now = Date.now();
  for (const side of ['left', 'right']) {
    const f = activeBreast(side);
    if (f) $('#t-' + side).textContent = fmtClock(now - new Date(f.start).getTime());
  }
  renderStatus();     // таймер бодрствования/сна + подсказка укладывания
  renderHeaderIcons(); // точки-индикаторы колокольчика
  if (state.db.settings.modules.bath) renderBath(); // таймер купания
  const t = todayStr();
  if (t !== state.todayStr) { // наступили новые сутки
    state.todayStr = t;
    state.diaryDate = t;
    renderTab(state.tab);
  }
}

// ---- PWA: манифест + Service Worker + кэш (тихие фоллбеки) ----
function initPWA() {
  // 1) Пересобираем манифест с абсолютными URL — тогда установка с
  //    GitHub Pages работает корректно (в <head> уже есть статический вариант)
  try {
    const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#1E1E1E"/><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="#3fb950"/></svg>');
    const startUrl = location.href.split('#')[0];
    const manifest = {
      name: 'Малыш — трекер новорожденного',
      short_name: 'Малыш',
      description: 'Трекер сна, кормлений, подгузников, симптомов и напоминаний для малыша 0–3 месяцев',
      lang: 'ru',
      dir: 'ltr',
      start_url: startUrl,
      scope: new URL('./', startUrl).href,
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#121212',
      theme_color: '#121212',
      icons: [
        { src: icon, sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        { src: icon, sizes: '512x512', type: 'image/svg+xml', purpose: 'maskable' }
      ]
    };
    $('#app-manifest').setAttribute('href', 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(manifest)));
  } catch (err) { /* без манифеста приложение все равно работает */ }

  // 2) Service Worker из Blob: многие браузеры блокируют blob: SW — тогда
  //    тихо откатываемся на прогрев Cache API. Ошибок в консоли не будет.
  try {
    const httpLike = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if ('serviceWorker' in navigator && httpLike) {
      const swCode = "const C='baby-tracker-v1';" +
        "self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.add('./')).catch(()=>{}))});" +
        "self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim())});" +
        "self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;" +
        "e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{" +
        "const cp=res.clone();caches.open(C).then(c=>c.put(e.request,cp)).catch(()=>{});return res" +
        "}).catch(()=>caches.match('./'))))});";
      navigator.serviceWorker.register(URL.createObjectURL(new Blob([swCode], { type: 'text/javascript' }))).catch(() => {});
    }
    if ('caches' in window && httpLike) {
      caches.open('baby-tracker-v1').then((c) => c.add('./')).catch(() => {});
    }
  } catch (err) { /* офлайн-кэш недоступен — не критично */ }
}

// ---- Запуск ----
function init() {
  state.db = loadDB();
  state.todayStr = todayStr();
  state.diaryDate = todayStr();
  applyTheme();
  initPWA();
  renderAll();
  setInterval(tick, 1000);
  // уведомления: первая проверка через 5 секунд после запуска, далее — каждые 30 с
  setTimeout(checkNotifications, 5000);
  setInterval(checkNotifications, 30000);
}
init();

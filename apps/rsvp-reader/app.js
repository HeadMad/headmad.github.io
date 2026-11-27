(() => {
'use strict';

/* ==================== Константы и утилиты ==================== */

const PDF_WORKER_URL = './vendor/pdf.worker.min.js';
const SETTINGS_KEY = 'rsvp-settings';
const DB_NAME = 'rsvp-reader';
const BOOK_KEY = 'current';
const SAVE_INTERVAL_MS = 5000;
const WPM_STEP = 25;
const DEFAULT_SETTINGS = { wpm: 300, theme: 'light', fontSize: 48, chunk: 1, font: 'sans' };

const DEMO_TITLE = 'Демо-текст';
const DEMO_PARAGRAPHS = [
  'Добро пожаловать в RSVP Reader! Это приложение помогает читать быстрее, показывая слова по одному и в одной и той же точке экрана.',
  'Как начать. Нажмите пробел или кнопку «Старт», чтобы запустить чтение. Нажмите пробел ещё раз, чтобы поставить на паузу. На паузе под словом появится текст текущего абзаца: кликните по любому слову, чтобы перейти к нему.',
  'Загрузка книг. Откройте файл кнопкой «Открыть файл» или перетащите его в окно браузера. Поддерживаются форматы TXT, MD, FB2, FB2.ZIP, EPUB и PDF. Файлы никуда не отправляются: вся обработка происходит в вашем браузере.',
  'Скорость и ритм. Стрелки вверх и вниз меняют скорость на 25 слов в минуту. Стрелки влево и вправо перематывают текст на 10 слов, а вместе с Shift — на абзац. Знаки препинания и длинные слова читаются чуть медленнее, а в конце абзаца делается заметная пауза, чтобы легче уловить смысл.',
  'Точка распознавания. Выделенная красным буква — оптимальная точка распознавания слова. Глазам не нужно двигаться: взгляд остаётся в центре экрана, а слово как будто приходит к нему. Со временем этот режим становится привычным.',
  'Удачного чтения! Настройки темы, шрифта и размера окна открываются клавишей Escape.',
];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const span = (cls, text) => {
  const el = document.createElement('span');
  el.className = cls;
  el.textContent = text;
  return el;
};
const normalizeSpaces = (s) => s.replace(/\s+/g, ' ').trim();

const settings = loadSettings();
const state = {
  book: null,
  isDemo: true,
  index: 0,
  playing: false,
  timer: 0,
  deadline: 0,
  chunkDur: 0,
  lastSave: 0,
};

const el = {
  open: $('#btn-open'),
  fileInput: $('#file-input'),
  title: $('#book-title'),
  settingsBtn: $('#btn-settings'),
  stage: $('#stage'),
  word: $('#word'),
  context: $('#context'),
  progress: $('#progress'),
  progressFill: $('#progress-fill'),
  topFill: $('#topline-fill'),
  stats: $('#stats'),
  corner: $('#corner'),
  wpm: $('#wpm'),
  wpmLabel: $('#wpm-label'),
  slower: $('#btn-slower'),
  faster: $('#btn-faster'),
  back: $('#btn-back'),
  play: $('#btn-play'),
  fwd: $('#btn-fwd'),
  settings: $('#settings'),
  closeSettings: $('#btn-close-settings'),
  fs: $('#fs'),
  fsLabel: $('#fs-label'),
  resume: $('#resume'),
  resumeText: $('#resume-text'),
  resumeBtn: $('#btn-resume'),
  resumeNo: $('#btn-resume-no'),
  toast: $('#toast'),
  drop: $('#drop'),
};

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    showToast('Не удалось сохранить настройки: хранилище браузера недоступно', true);
  }
}

function showToast(message, isError = false) {
  el.toast.textContent = message;
  el.toast.classList.toggle('error', isError);
  el.toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => el.toast.classList.remove('show'), isError ? 7000 : 3500);
}

/* ==================== Чтение файлов (FileReader) и декодирование ==================== */

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsArrayBuffer(file);
  });
}

function decodeText(buf) {
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (!utf8.includes('\uFFFD')) return utf8;
  return new TextDecoder('windows-1251').decode(buf);
}

function decodeXml(buf) {
  const head = new TextDecoder('ascii').decode(new Uint8Array(buf, 0, Math.min(200, buf.byteLength)));
  const match = head.match(/encoding=["']([\w.-]+)["']/i);
  try {
    return new TextDecoder(match ? match[1] : 'utf-8').decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

const isZipBuffer = (buf) => {
  const b = new Uint8Array(buf, 0, 2);
  return b[0] === 0x50 && b[1] === 0x4B;
};

/* ==================== Парсеры форматов ==================== */

function splitParagraphs(text) {
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return /\n\s*\n/.test(clean) ? clean.split(/\n\s*\n+/) : clean.split('\n');
}

function cleanMarkdown(text) {
  return text
    .replace(/^\s*```.*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*([-*_]\s*){3,}$/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

function byLocal(root, name) {
  return Array.from(root.getElementsByTagNameNS('*', name));
}

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Файл повреждён: некорректная XML-структура');
  return doc;
}

async function openZip(buf) {
  if (!window.JSZip) throw new Error('Не загрузилась библиотека JSZip. Проверьте подключение к интернету.');
  try {
    return await JSZip.loadAsync(buf);
  } catch {
    throw new Error('Архив повреждён или не является ZIP');
  }
}

async function zipText(zip, path) {
  const entry = zip.file(path);
  if (!entry) throw new Error(`В архиве не найден файл ${path}`);
  return entry.async('string');
}

// Текст внутри FB2 собирается без сносок (<a type="note">) и без служебных элементов
function fb2Text(node) {
  let out = '';
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.nodeValue;
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      if (child.localName === 'a' && child.getAttribute('type') === 'note') continue;
      out += fb2Text(child);
    }
  }
  return out;
}

function parseFb2(buf) {
  const doc = parseXml(decodeXml(buf));
  const titleEl = byLocal(doc, 'book-title')[0];
  const bodies = byLocal(doc, 'body');
  // Тела с атрибутом name (примечания, комментарии) пропускаем
  const main = bodies.filter((b) => !b.hasAttribute('name'));
  const roots = main.length ? main : bodies.slice(0, 1);
  const paragraphs = [];
  for (const body of roots) {
    for (const node of body.getElementsByTagNameNS('*', '*')) {
      if (node.localName === 'p' || node.localName === 'v') paragraphs.push(fb2Text(node));
    }
  }
  return { title: titleEl ? normalizeSpaces(titleEl.textContent) : '', paragraphs };
}

async function parseFb2Zip(buf) {
  const zip = await openZip(buf);
  const entry = zip.file(/\.fb2$/i)[0];
  if (!entry) throw new Error('В архиве не найден файл .fb2');
  return parseFb2(await entry.async('arraybuffer'));
}

function resolvePath(baseDir, href) {
  const parts = (baseDir + href.split('#')[0]).split('/');
  const out = [];
  for (const part of parts) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

const safeDecode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const EPUB_BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,dt,dd,td,th,figcaption,div,section';

async function parseEpub(buf) {
  const zip = await openZip(buf);
  const container = parseXml(await zipText(zip, 'META-INF/container.xml'));
  const opfPath = byLocal(container, 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new Error('EPUB повреждён: не найден файл содержания (OPF)');
  const opf = parseXml(await zipText(zip, opfPath));
  const titleEl = byLocal(opf, 'title')[0];
  const manifest = new Map(byLocal(opf, 'item').map((item) => [item.getAttribute('id'), item]));
  const baseDir = opfPath.slice(0, opfPath.lastIndexOf('/') + 1);

  // Порядок глав задаётся spine; служебные linear="no" (сноски) пропускаем
  const chapters = byLocal(opf, 'itemref')
    .filter((ref) => ref.getAttribute('linear') !== 'no')
    .map((ref) => manifest.get(ref.getAttribute('idref')))
    .filter((item) => item && /html|xml/.test(item.getAttribute('media-type') || ''));

  const paragraphs = [];
  for (const item of chapters) {
    const entry = zip.file(resolvePath(baseDir, safeDecode(item.getAttribute('href') || '')));
    if (!entry) continue;
    const doc = new DOMParser().parseFromString(await entry.async('string'), 'text/html');
    doc.querySelectorAll('script, style').forEach((n) => n.remove());
    doc.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
    // Берём только «листовые» блоки, чтобы текст не дублировался при вложенной разметке
    for (const block of doc.body.querySelectorAll(EPUB_BLOCKS)) {
      if (!block.querySelector(EPUB_BLOCKS)) paragraphs.push(block.textContent);
    }
  }
  if (!chapters.length) throw new Error('В EPUB не найдено глав с текстом');
  return { title: titleEl ? normalizeSpaces(titleEl.textContent) : '', paragraphs };
}

let pdfWorkerPrepared = false;
// Worker грузится из blob-URL: прямой cross-origin Worker браузеры не запускают
async function preparePdfWorker() {
  if (pdfWorkerPrepared) return;
  pdfWorkerPrepared = true;
  try {
    const code = await (await fetch(PDF_WORKER_URL)).text();
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  } catch {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
  }
}

function splitPdfLines(items) {
  const lines = [];
  let cur = '';
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    cur += item.str;
    if (item.hasEOL) {
      lines.push(cur);
      cur = '';
    } else if (!/\s$/.test(item.str)) {
      cur += ' ';
    }
  }
  if (cur) lines.push(cur);
  return lines.map(normalizeSpaces).filter(Boolean);
}

async function parsePdf(buf) {
  if (!window.pdfjsLib) throw new Error('Не загрузилась библиотека PDF.js. Проверьте подключение к интернету.');
  await preparePdfWorker();

  let pdf;
  try {
    pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  } catch (err) {
    throw new Error(err.name === 'PasswordException' ? 'PDF защищён паролем' : 'PDF повреждён или не читается');
  }

  const paragraphs = [];
  let para = '';
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const lines = splitPdfLines((await page.getTextContent()).items);
    const maxLen = Math.max(0, ...lines.map((l) => l.length));
    for (const line of lines) {
      if (/^\d{1,4}$/.test(line)) continue; // номера страниц
      if (!para) para = line;
      else if (/\p{L}-$/u.test(para) && /^\p{Ll}/u.test(line)) para = para.slice(0, -1) + line;
      else para += ' ' + line;
      // Короткая строка считается концом абзаца
      if (line.length < maxLen * 0.6) {
        paragraphs.push(para);
        para = '';
      }
    }
  }
  if (para) paragraphs.push(para);

  if (!paragraphs.join('').trim()) {
    throw new Error('В PDF нет текстового слоя (вероятно, это скан). Нужен PDF с текстом или распознавание OCR.');
  }
  return { title: '', paragraphs };
}

async function parseFile(file) {
  const name = file.name.toLowerCase();
  const baseTitle = file.name.replace(/\.(fb2\.zip|fb2|epub|pdf|txt|md|zip)$/i, '');
  const buf = await readFile(file);
  let result;

  if (name.endsWith('.pdf')) {
    result = await parsePdf(buf);
  } else if (name.endsWith('.epub')) {
    result = await parseEpub(buf);
  } else if (name.endsWith('.fb2') || name.endsWith('.zip')) {
    result = isZipBuffer(buf) ? await parseFb2Zip(buf) : parseFb2(buf);
  } else if (name.endsWith('.txt') || name.endsWith('.md')) {
    const text = decodeText(buf);
    result = { title: '', paragraphs: splitParagraphs(name.endsWith('.md') ? cleanMarkdown(text) : text) };
  } else {
    throw new Error('Неподдерживаемый формат файла');
  }

  const paragraphs = result.paragraphs.map(normalizeSpaces).filter(Boolean);
  if (!paragraphs.length) throw new Error('В файле не найдено текста');
  return { title: result.title || baseTitle, paragraphs };
}

/* ==================== Подготовка книги и ORP ==================== */

// Множители пауз: знаки в конце слова, длинные слова и числа, конец абзаца
function wordWeight(word, paraEnd) {
  let w = 1;
  const core = word.replace(/[»"'“”’)\]}]+$/u, '');
  if (/[.!?…]$/.test(core)) w *= 2.0;
  else if (/[,;:—]$/.test(core)) w *= 1.5;
  const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (Array.from(bare).length > 8 || /\d/.test(bare)) w *= 1.3;
  if (paraEnd) w *= 2.2;
  return w;
}

function buildBook(title, paragraphs) {
  const words = [];
  const paraStart = [];
  const wordPara = [];
  const cumW = [0];
  paragraphs.forEach((text, pi) => {
    const ws = text.split(' ');
    paraStart.push(words.length);
    ws.forEach((w, wi) => {
      words.push(w);
      wordPara.push(pi);
      cumW.push(cumW[cumW.length - 1] + wordWeight(w, wi === ws.length - 1));
    });
  });
  return {
    title,
    paragraphs,
    words,
    paraStart,
    wordPara: Int32Array.from(wordPara),
    cumW: Float64Array.from(cumW),
    total: words.length,
  };
}

// Точка распознавания: позиция ~30–35% от начала слова (считаются только буквы и цифры)
function orpSplit(word) {
  const chars = Array.from(word);
  const isAlnum = (c) => /[\p{L}\p{N}]/u.test(c);
  const first = chars.findIndex(isAlnum);
  if (first < 0) return null;
  let last = chars.length - 1;
  while (last > first && !isAlnum(chars[last])) last--;
  const len = last - first + 1;
  const focusIdx = first + Math.min(Math.floor((len + 2) / 4), len - 1);
  return {
    left: chars.slice(0, focusIdx).join(''),
    focus: chars[focusIdx],
    right: chars.slice(focusIdx + 1).join(''),
  };
}

/* ==================== IndexedDB ==================== */

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('books', { keyPath: 'id' });
        req.result.createObjectStore('positions', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function dbPut(store, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGet(store, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveBook() {
  const b = state.book;
  try {
    await dbPut('books', { id: BOOK_KEY, title: b.title, paragraphs: b.paragraphs });
    saveProgress();
  } catch {
    showToast('Не удалось сохранить книгу в IndexedDB. Прогресс не будет сохранён.', true);
  }
}

function saveProgress() {
  state.lastSave = performance.now();
  if (!state.book || state.isDemo) return;
  dbPut('positions', { id: BOOK_KEY, index: state.index, title: state.book.title }).catch(() => {});
}

async function checkSavedBook() {
  try {
    const saved = await dbGet('books', BOOK_KEY);
    if (!saved || !saved.paragraphs?.length) return;
    const pos = await dbGet('positions', BOOK_KEY);
    showResume(saved, pos?.index ?? 0);
  } catch {
    // IndexedDB недоступен (например, приватный режим): работаем без сохранения
  }
}

function showResume(saved, index) {
  const book = buildBook(saved.title, saved.paragraphs);
  const pct = Math.floor((index / Math.max(1, book.total)) * 100);
  el.resumeText.textContent = `Найдена незавершённая книга «${saved.title}» (прочитано ${pct}%). Продолжить чтение с этого места?`;
  el.resumeBtn.onclick = () => {
    el.resume.hidden = true;
    openBook(saved.title, saved.paragraphs, index, false);
  };
  el.resumeNo.onclick = () => {
    el.resume.hidden = true;
  };
  el.resume.hidden = false;
}

/* ==================== Движок RSVP ==================== */

const msPerUnit = () => 60000 / settings.wpm;
const chunkEnd = (i) => Math.min(i + settings.chunk, state.book.total);

function chunkDuration(i) {
  const cw = state.book.cumW;
  return (cw[chunkEnd(i)] - cw[i]) * msPerUnit();
}

function remainingMs() {
  const cw = state.book.cumW;
  return (cw[state.book.total] - cw[state.index]) * msPerUnit();
}

function fmtRemaining(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return '<1 мин';
  if (min < 60) return `~${min} мин`;
  return `~${Math.floor(min / 60)} ч ${min % 60} мин`;
}

// Таймер: рекурсивный setTimeout; дрейф компенсируется через абсолютный дедлайн по performance.now()
function scheduleTick() {
  clearTimeout(state.timer);
  state.timer = setTimeout(onTick, Math.max(0, state.deadline - performance.now()));
}

function onTick() {
  if (!state.playing) return;
  const now = performance.now();
  const next = state.index + settings.chunk;
  if (next >= state.book.total) {
    state.index = 0;
    pause();
    renderWord();
    updateStats();
    showToast('Текст завершён. Начните сначала или перемотайте.');
    return;
  }
  state.index = next;
  renderWord();
  updateStats();
  state.chunkDur = chunkDuration(state.index);
  // Если вкладка была заморожена, не пытаемся догонять пропущенное время
  state.deadline = (now - state.deadline > 200 ? now : state.deadline) + state.chunkDur;
  if (now - state.lastSave > SAVE_INTERVAL_MS) saveProgress();
  scheduleTick();
}

function play() {
  if (!state.book || state.playing) return;
  state.playing = true;
  state.chunkDur = chunkDuration(state.index);
  state.deadline = performance.now() + state.chunkDur;
  el.context.classList.remove('show');
  renderWord();
  updateStats();
  updatePlayButton();
  updateFocus();
  scheduleTick();
}

function halt() {
  state.playing = false;
  clearTimeout(state.timer);
  updatePlayButton();
  updateFocus();
}

function pause() {
  if (!state.playing) return;
  halt();
  if (!state.book) return;
  renderContext();
  el.context.classList.add('show');
  updateStats();
  saveProgress();
}

function togglePlay() {
  if (state.playing) pause();
  else play();
}

function seek(i) {
  if (!state.book) return;
  state.index = clamp(Math.floor(i), 0, state.book.total - 1);
  if (state.playing) {
    state.chunkDur = chunkDuration(state.index);
    state.deadline = performance.now() + state.chunkDur;
    scheduleTick();
  }
  renderWord();
  updateStats();
  if (!state.playing) renderContext();
  saveProgress();
}

function jumpParagraph(dir) {
  const b = state.book;
  if (!b) return;
  const target = clamp(b.wordPara[state.index] + dir, 0, b.paraStart.length - 1);
  seek(b.paraStart[target]);
}

// Изменение скорости на лету: оставшаяся часть текущего фрагмента масштабируется без рывков
function setWpm(value) {
  const wpm = clamp(Math.round(value / WPM_STEP) * WPM_STEP, 100, 1500);
  if (wpm === settings.wpm) return;
  const now = performance.now();
  const oldDur = state.chunkDur;
  settings.wpm = wpm;
  saveSettings();
  if (state.playing && oldDur > 0) {
    const newDur = chunkDuration(state.index);
    state.deadline = now + (state.deadline - now) * (newDur / oldDur);
    state.chunkDur = newDur;
    scheduleTick();
  }
  updateWpmControls();
  updateStats();
}

function setChunk(n) {
  settings.chunk = n;
  saveSettings();
  if (state.book && state.playing) {
    state.chunkDur = chunkDuration(state.index);
    state.deadline = performance.now() + state.chunkDur;
    scheduleTick();
  }
  renderWord();
  updateStats();
  if (!state.playing) renderContext();
}

/* ==================== Отрисовка ==================== */

function renderWord() {
  const b = state.book;
  if (!b) return;
  const i = state.index;
  const parts = settings.chunk === 1 ? orpSplit(b.words[i]) : null;
  if (parts) {
    el.word.className = 'word-box';
    el.word.replaceChildren(span('l', parts.left), span('f', parts.focus), span('r', parts.right));
  } else {
    el.word.className = 'word-box plain';
    el.word.replaceChildren(span('p', b.words.slice(i, chunkEnd(i)).join(' ')));
  }
}

function renderContext() {
  const b = state.book;
  const p = b.wordPara[state.index];
  const from = b.paraStart[p];
  const to = p + 1 < b.paraStart.length ? b.paraStart[p + 1] : b.total;
  const frag = document.createDocumentFragment();
  for (let k = from; k < to; k++) {
    const s = span(k >= state.index && k < state.index + settings.chunk ? 'cw cur' : 'cw', b.words[k]);
    s.dataset.i = k;
    frag.append(s, ' ');
  }
  el.context.replaceChildren(frag);
  el.context.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}

function updateStats() {
  const b = state.book;
  if (!b) return;
  const pct = (state.index / b.total) * 100;
  const remaining = fmtRemaining(remainingMs());
  el.progressFill.style.width = pct + '%';
  el.topFill.style.width = pct + '%';
  el.stats.textContent = `${pct.toFixed(1)}% · слово ${state.index + 1} из ${b.total} · Осталось: ${remaining}`;
  el.corner.textContent = `${settings.wpm} WPM · ${remaining}`;
}

function updateWpmControls() {
  el.wpm.value = settings.wpm;
  el.wpmLabel.textContent = `${settings.wpm} WPM`;
}

function updatePlayButton() {
  el.play.textContent = state.playing ? 'Пауза' : 'Старт';
}

function refresh() {
  renderWord();
  updateStats();
  if (!state.playing) renderContext();
}

function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.font = settings.font;
  root.style.setProperty('--fs', settings.fontSize + 'px');
  el.fs.value = settings.fontSize;
  el.fsLabel.textContent = settings.fontSize;
  updateWpmControls();
  $$('input[name=chunk]').forEach((r) => { r.checked = Number(r.value) === settings.chunk; });
  $$('input[name=font]').forEach((r) => { r.checked = r.value === settings.font; });
  $$('[data-theme-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeBtn === settings.theme)));
}

/* ==================== Режим фокусировки и настройки ==================== */

let settingsOpen = false;
let uiAwake = false;
let wakeTimer = 0;

function updateFocus() {
  document.body.classList.toggle('focus', state.playing && !settingsOpen && !uiAwake);
}

// Движение мыши или касание возвращают элементы управления на 2.5 с
function wakeUi() {
  uiAwake = true;
  updateFocus();
  clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => {
    uiAwake = false;
    updateFocus();
  }, 2500);
}

function toggleSettings(force) {
  settingsOpen = force ?? !settingsOpen;
  el.settings.classList.toggle('open', settingsOpen);
  el.settings.setAttribute('aria-hidden', String(!settingsOpen));
  if (settingsOpen) pause();
  updateFocus();
}

/* ==================== Загрузка книг ==================== */

function openBook(title, paragraphs, index = 0, isDemo = false) {
  halt();
  state.book = buildBook(title, paragraphs);
  state.isDemo = isDemo;
  state.index = clamp(index, 0, state.book.total - 1);
  el.title.textContent = title;
  document.title = `${title} — RSVP Reader`;
  el.context.classList.add('show');
  refresh();
  if (!isDemo) saveBook();
}

async function loadFile(file) {
  showToast(`Читаю «${file.name}»…`);
  try {
    const { title, paragraphs } = await parseFile(file);
    openBook(title, paragraphs, 0, false);
    showToast(`Открыто: ${title} (${state.book.total} слов)`);
  } catch (err) {
    showToast(err.message || 'Не удалось открыть файл', true);
  }
}

/* ==================== Привязка событий ==================== */

function bindEvents() {
  el.open.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', () => {
    const file = el.fileInput.files[0];
    el.fileInput.value = '';
    if (file) loadFile(file);
  });

  el.settingsBtn.addEventListener('click', () => toggleSettings());
  el.closeSettings.addEventListener('click', () => toggleSettings(false));

  el.play.addEventListener('click', togglePlay);
  el.back.addEventListener('click', () => seek(state.index - 10));
  el.fwd.addEventListener('click', () => seek(state.index + 10));
  el.slower.addEventListener('click', () => setWpm(settings.wpm - WPM_STEP));
  el.faster.addEventListener('click', () => setWpm(settings.wpm + WPM_STEP));
  el.wpm.addEventListener('input', () => setWpm(Number(el.wpm.value)));

  el.progress.addEventListener('click', (e) => {
    if (!state.book) return;
    const rect = el.progress.getBoundingClientRect();
    seek(((e.clientX - rect.left) / rect.width) * state.book.total);
  });

  // Тап или клик по области чтения переключает паузу; клики по контексту обрабатываются отдельно
  el.stage.addEventListener('click', () => {
    if (state.book) togglePlay();
  });
  el.context.addEventListener('click', (e) => {
    e.stopPropagation();
    const word = e.target.closest('.cw');
    if (word) seek(Number(word.dataset.i));
  });

  el.fs.addEventListener('input', () => {
    settings.fontSize = Number(el.fs.value);
    document.documentElement.style.setProperty('--fs', settings.fontSize + 'px');
    el.fsLabel.textContent = settings.fontSize;
    saveSettings();
  });
  $$('[data-theme-btn]').forEach((b) => b.addEventListener('click', () => {
    settings.theme = b.dataset.themeBtn;
    document.documentElement.dataset.theme = settings.theme;
    $$('[data-theme-btn]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    saveSettings();
  }));
  $$('input[name=font]').forEach((r) => r.addEventListener('change', () => {
    settings.font = r.value;
    document.documentElement.dataset.font = settings.font;
    saveSettings();
  }));
  $$('input[name=chunk]').forEach((r) => r.addEventListener('change', () => setChunk(Number(r.value))));

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !el.resume.hidden) return;
    const t = e.target;
    if (t instanceof HTMLElement && t.matches('input:not([type=range]):not([type=radio]), select, textarea')) return;
    switch (e.key) {
      case ' ':
        e.preventDefault();
        if (state.book) togglePlay();
        break;
      case 'ArrowUp':
        e.preventDefault();
        setWpm(settings.wpm + WPM_STEP);
        break;
      case 'ArrowDown':
        e.preventDefault();
        setWpm(settings.wpm - WPM_STEP);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (e.shiftKey) jumpParagraph(-1);
        else seek(state.index - 10);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (e.shiftKey) jumpParagraph(1);
        else seek(state.index + 10);
        break;
      case 'Escape':
        toggleSettings();
        break;
    }
  });

  window.addEventListener('pointermove', wakeUi, { passive: true });
  window.addEventListener('pointerdown', wakeUi);

  // Перетаскивание файлов в окно
  let dragDepth = 0;
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    dragDepth++;
    el.drop.hidden = false;
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    if (--dragDepth <= 0) {
      dragDepth = 0;
      el.drop.hidden = true;
    }
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    el.drop.hidden = true;
    const file = e.dataTransfer?.files[0];
    if (file) loadFile(file);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
}

/* ==================== Инициализация ==================== */

applySettings();
bindEvents();
openBook(DEMO_TITLE, DEMO_PARAGRAPHS, 0, true);
checkSavedBook();

})();

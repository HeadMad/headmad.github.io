/* Каталог: загрузка apps.json, поиск, фильтры, установка PWA */
const CATALOG_URL = 'apps.json';
const CATALOG_CACHE_KEY = 'catalog:last-apps';

const el = {
  grid: document.getElementById('grid'),
  filters: document.getElementById('filters'),
  search: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  catalog: document.getElementById('catalog'),
  statCount: document.getElementById('stat-count'),
  statCategories: document.getElementById('stat-categories'),
  installBtn: document.getElementById('install-btn'),
  installBar: document.getElementById('install-bar'),
  installAccept: document.getElementById('install-accept'),
  installDismiss: document.getElementById('install-dismiss'),
  netStatus: document.getElementById('net-status'),
  netStatusText: document.getElementById('net-status-text'),
  toast: document.getElementById('toast'),
  template: document.getElementById('card-template'),
};

const state = {
  apps: [],
  query: '',
  category: '*',
  installEvent: null,
};

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const collator = new Intl.Collator('ru-RU', { sensitivity: 'base', numeric: true });

/* ------------------------------- утилиты ------------------------------- */

const norm = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return dateFmt.format(date);
}

let toastTimer = 0;
function toast(message) {
  el.toast.textContent = message;
  el.toast.dataset.visible = 'true';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.dataset.visible = 'false';
  }, 2600);
}

/* ------------------------------ загрузка ------------------------------- */

async function loadCatalog() {
  try {
    // no-store: список приложений должен быть свежим даже при закэшированном
    // service worker; офлайн отдаёт SW из runtime-кэша (см. sw.js).
    const response = await fetch(CATALOG_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const apps = Array.isArray(data) ? data : data.apps;
    if (!Array.isArray(apps)) throw new Error('apps.json: нет массива apps');
    try {
      localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(apps));
    } catch {}
    state.apps = apps
      .filter((app) => app && app.slug && app.name)
      .map((app) => ({
        tags: [],
        category: 'Другое',
        ...app,
        _search: norm([app.name, app.short_name, app.description, app.category, (app.tags || []).join(' ')].join(' ')),
      }))
      .sort((a, b) => collator.compare(a.name, b.name));
  } catch (error) {
    console.error('[catalog] не удалось загрузить список приложений', error);
    state.apps = [];
    try {
      const cached = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY) || 'null');
      if (Array.isArray(cached) && cached.length) {
        state.apps = cached.map((app) => ({
          tags: [],
          category: 'Другое',
          ...app,
          _search: norm([app.name, app.short_name, app.description, app.category, (app.tags || []).join(' ')].join(' ')),
        }));
        el.catalog.setAttribute('aria-busy', 'false');
        return;
      }
    } catch {}
    renderEmpty(
      'Каталог недоступен',
      navigator.onLine
        ? 'Не удалось прочитать apps.json. Проверьте файл и обновите страницу.'
        : 'Нет соединения и список ещё не сохранён в кэше. Подключитесь к сети и обновите страницу.'
    );
  }
  el.catalog.setAttribute('aria-busy', 'false');
}

/* ------------------------------- рендер -------------------------------- */

function renderFilters() {
  const categories = [...new Set(state.apps.map((app) => app.category))].sort(collator.compare);
  el.filters.querySelectorAll('[data-category]:not([data-category="*"])').forEach((node) => node.remove());

  for (const category of categories) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter';
    button.dataset.category = category;
    button.textContent = category;
    button.setAttribute('aria-pressed', String(state.category === category));
    el.filters.append(button);
  }

  el.statCount.textContent = String(state.apps.length);
  el.statCategories.textContent = String(categories.length);
}

function matches(app) {
  if (state.category !== '*' && app.category !== state.category) return false;
  if (!state.query) return true;
  const words = norm(state.query).split(' ').filter(Boolean);
  return words.every((word) => app._search.includes(word));
}

function renderApps() {
  const visible = state.apps.filter(matches);
  el.grid.replaceChildren();

  if (!visible.length) {
    renderEmpty(
      state.apps.length ? 'Ничего не нашлось' : 'Пока пусто',
      state.apps.length
        ? 'Попробуйте другой запрос или сбросьте фильтр категории.'
        : 'Добавьте первое приложение в папку apps/ — оно появится здесь автоматически.'
    );
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const app of visible) {
    const node = el.template.content.firstElementChild.cloneNode(true);
    const icon = node.querySelector('.card__icon');
    icon.src = app.icon ? new URL(app.icon, document.baseURI).href : 'icons/icon-192.png';
    icon.alt = '';

    node.querySelector('.card__name').textContent = app.name;
    node.querySelector('.card__cat').textContent = app.category;
    node.querySelector('.card__desc').textContent = app.description || '';

    const tags = node.querySelector('.card__tags');
    for (const tag of (app.tags || []).slice(0, 4)) {
      const span = document.createElement('span');
      span.className = 'tag';
      span.textContent = tag;
      tags.append(span);
    }

    node.querySelector('.js-version').textContent = app.version ? `v${app.version}` : '';
    node.querySelector('.js-updated').textContent = formatDate(app.updated || app.added);

    // Приложения открываются в новом окне/вкладке — каталог остаётся на месте.
    const href = `apps/${app.slug}/`;
    const link = node.querySelector('.card__link');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'Откроется в новом окне';
    link.querySelector('.sr-only').textContent = `Открыть приложение ${app.name} в новом окне`;

    fragment.append(node);
  }
  el.grid.append(fragment);
}

function renderEmpty(title, text) {
  const item = document.createElement('li');
  item.className = 'empty';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  item.append(heading, paragraph);
  el.grid.append(item);
}

/* ------------------------------ события -------------------------------- */

function bindEvents() {
  let debounce = 0;
  el.search.addEventListener('input', (event) => {
    state.query = event.target.value;
    el.searchClear.hidden = !state.query;
    clearTimeout(debounce);
    debounce = setTimeout(renderApps, 120);
  });

  el.searchClear.addEventListener('click', () => {
    el.search.value = '';
    state.query = '';
    el.searchClear.hidden = true;
    renderApps();
    el.search.focus();
  });

  el.filters.addEventListener('click', (event) => {
    const button = event.target.closest('.filter');
    if (!button) return;
    state.category = button.dataset.category;
    el.filters.querySelectorAll('.filter').forEach((node) => {
      node.setAttribute('aria-pressed', String(node === button));
    });
    renderApps();
  });

  document.addEventListener('keydown', (event) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (event.key === '/' && !typing) {
      event.preventDefault();
      el.search.focus();
    }
    if (event.key === 'Escape' && document.activeElement === el.search && state.query) {
      el.searchClear.click();
    }
  });

  const syncNet = () => {
    const online = navigator.onLine;
    el.netStatus.dataset.state = online ? 'online' : 'offline';
    el.netStatusText.textContent = online ? 'онлайн' : 'офлайн';
  };
  window.addEventListener('online', syncNet);
  window.addEventListener('offline', syncNet);
  syncNet();
}

/* ------------------------------ установка ------------------------------ */

const INSTALL_DISMISSED = 'catalog:install-dismissed';

function initInstall() {
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  if (window.__deferredInstall) applyInstallEvent(window.__deferredInstall);

  window.addEventListener('pwa:installable', () => {
    if (window.__deferredInstall) applyInstallEvent(window.__deferredInstall);
  });

  window.addEventListener('pwa:installed', () => {
    hideInstallUI();
    toast('Каталог установлен');
  });

  el.installAccept?.addEventListener('click', promptInstall);
  el.installBtn?.addEventListener('click', promptInstall);
  el.installDismiss?.addEventListener('click', () => {
    hideInstallUI();
    try {
      localStorage.setItem(INSTALL_DISMISSED, '1');
    } catch {}
  });

  function applyInstallEvent(event) {
    state.installEvent = event;
    if (standalone) return;
    el.installBtn.hidden = false;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(INSTALL_DISMISSED) === '1';
    } catch {}
    if (!dismissed) el.installBar.dataset.visible = 'true';
  }

  async function promptInstall() {
    const event = state.installEvent;
    if (!event) return;
    hideInstallUI();
    event.prompt();
    const choice = await event.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') toast('Устанавливаем…');
    state.installEvent = null;
  }

  function hideInstallUI() {
    el.installBar.dataset.visible = 'false';
    el.installBtn.hidden = true;
  }
}

/* --------------------------- service worker ---------------------------- */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('sw.js', { scope: './' });
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            toast('Доступно обновление — перезагрузите страницу');
          }
        });
      });
    } catch (error) {
      console.warn('[catalog] service worker не зарегистрирован', error);
    }
  });
}

/* -------------------------------- старт -------------------------------- */

async function main() {
  bindEvents();
  initInstall();
  if (new URLSearchParams(location.search).get('focus') === 'search') {
    requestAnimationFrame(() => el.search.focus({ preventScroll: true }));
  }
  registerServiceWorker();
  await loadCatalog();
  renderFilters();
  renderApps();
}

main();

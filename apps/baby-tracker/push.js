/**
 * Пуш-напоминания для «Малыша».
 *
 * Приложение хранит всё в localStorage, поэтому воркер не знает, когда вы
 * последний раз пили воду. Этот модуль отправляет ему минимум: подписку и
 * метку последнего стакана. Обратно приходит только уведомление.
 *
 * Модуль полностью инертен, пока в push-config.js не задан apiBase.
 */
(function () {
  'use strict';

  var CFG = self.PUSH_CONFIG || {};
  var API = String(CFG.apiBase || '').replace(/\/+$/, '');
  if (!API) return;                                   // не настроено — выходим молча
  if (!('serviceWorker' in navigator)) return;
  if (!('PushManager' in window) || !('Notification' in window)) return;

  var LS_KEY = 'baby_tracker_push_v1';
  var DB_KEY = 'baby_tracker_db_v1';
  var SYNC_EVERY = 60000;                             // раз в минуту сверяем состояние
  var enabled = false;
  var lastSig = '';
  var els = null;

  /* ---------- мелкие утилиты ---------- */

  function pad(n) { return String(n).padStart(2, '0'); }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function b64uToBytes(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function loadEnabled() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}').enabled === true; }
    catch (e) { return false; }
  }

  function saveEnabled(v) {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ enabled: !!v })); } catch (e) {}
  }

  /** Снимок того, что нужно воркеру. Остальные данные остаются на устройстве. */
  function appState() {
    try {
      var db = JSON.parse(localStorage.getItem(DB_KEY) || '{}');
      var s = db.settings || {};
      return {
        waterRemind: !!s.waterRemind,
        waterLastAt: s.waterLastAt || null,
        waterRemindAt: s.waterRemindAt || null,
        goal: Number(s.waterGoal) || 8,
        count: Number((db.water || {})[todayStr()]) || 0,
        tz: new Date().getTimezoneOffset(),
      };
    } catch (e) { return null; }
  }

  function post(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, status: r.status, json: j }; })
        .catch(function () { return { ok: r.ok, status: r.status, json: null }; });
    });
  }

  /* ---------- интерфейс ---------- */

  var BELL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>' +
    '<path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';

  function note(text) {
    if (els) els.status.textContent = text;
  }

  function buildCard() {
    var card = document.createElement('div');
    card.className = 'card';
    card.id = 'push-card';
    card.innerHTML =
      '<div class="card-head"><h2>' + BELL + 'Пуш-напоминания</h2></div>' +
      '<p class="hint" style="margin:0 0 12px">В отличие от уведомлений выше, эти приходят, ' +
      'даже когда приложение закрыто. Телефон узнаёт о них от сервера, поэтому на него ' +
      'уходит только метка последнего стакана — сами записи остаются на устройстве.</p>' +
      '<div class="switch-row" id="push-switch" role="switch" aria-checked="false" tabindex="0">' +
        '<span class="sw-label">Напоминать о воде в фоне</span>' +
        '<span class="switch" aria-hidden="true"><span class="knob"></span></span>' +
      '</div>' +
      '<p class="hint" id="push-status" style="margin:12px 0 0"></p>' +
      '<button type="button" class="btn btn-ghost btn-block" id="push-test" hidden ' +
      'style="margin-top:12px">Отправить тестовое уведомление</button>';

    return card;
  }

  function mount() {
    var page = document.getElementById('page-settings');
    if (!page || document.getElementById('push-card')) return;

    var card = buildCard();
    // ставим сразу после блока про воду — по смыслу ближе всего
    var waterSwitch = document.getElementById('water-remind-switch');
    var anchor = waterSwitch && waterSwitch.closest ? waterSwitch.closest('.card') : null;
    if (anchor && anchor.parentNode === page) page.insertBefore(card, anchor.nextSibling);
    else page.appendChild(card);

    els = {
      card: card,
      sw: card.querySelector('#push-switch'),
      status: card.querySelector('#push-status'),
      test: card.querySelector('#push-test'),
    };

    els.sw.addEventListener('click', onToggle);
    els.sw.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); }
    });
    els.test.addEventListener('click', onTest);

    refresh();
  }

  function refresh() {
    if (!els) return;
    els.sw.classList.toggle('on', enabled);
    els.sw.setAttribute('aria-checked', enabled ? 'true' : 'false');
    els.test.hidden = !enabled;

    if (!enabled) {
      note(Notification.permission === 'denied'
        ? 'Уведомления запрещены в настройках браузера — разрешите их для сайта.'
        : 'Выключено.');
      return;
    }
    note(Notification.permission === 'granted'
      ? 'Включено. Напомним, если не было воды больше 2 часов.'
      : 'Нужно разрешение на уведомления.');
  }

  function setBusy(on) {
    if (!els) return;
    els.sw.style.opacity = on ? '.5' : '';
    els.sw.style.pointerEvents = on ? 'none' : '';
  }

  /* ---------- действия ---------- */

  function onToggle() {
    if (!els || els.sw.style.pointerEvents === 'none') return;
    setBusy(true);
    (enabled ? disable() : enable())
      .catch(function (err) { note('Не получилось: ' + (err && err.message ? err.message : err)); })
      .then(function () { setBusy(false); refresh(); });
  }

  async function getKey() {
    if (CFG.vapidPublicKey) return CFG.vapidPublicKey;
    var res = await fetch(API + '/api/key');
    var data = await res.json();
    return data.vapidPublicKey;
  }

  async function enable() {
    if (Notification.permission === 'denied') {
      note('Уведомления запрещены в настройках браузера.');
      return;
    }
    // запрос разрешения — строго по тапу, иначе iOS его игнорирует
    var perm = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
    if (perm !== 'granted') { note('Разрешение не выдано.'); return; }

    var reg = await navigator.serviceWorker.ready;
    var key = await getKey();

    var sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64uToBytes(key),
      });
    }

    await post('/api/subscribe', { subscription: sub.toJSON(), state: appState() });
    enabled = true;
    saveEnabled(true);
    lastSig = JSON.stringify(appState());
  }

  async function disable() {
    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (sub) {
      try { await post('/api/unsubscribe', { endpoint: sub.endpoint }); } catch (e) {}
      try { await sub.unsubscribe(); } catch (e) {}
    }
    enabled = false;
    saveEnabled(false);
    lastSig = '';
  }

  async function onTest() {
    if (!els) return;
    try {
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription();
      if (!sub) { note('Подписка потеряна — выключите и включите снова.'); return; }
      var r = await post('/api/test', { endpoint: sub.endpoint });
      note(r.ok ? 'Отправлено — уведомление должно появиться в течение минуты.'
                : 'Сервер ответил ' + r.status + '.');
    } catch (err) {
      note('Не получилось: ' + (err && err.message ? err.message : err));
    }
  }

  /* ---------- синхронизация ---------- */

  async function sync(force) {
    if (!enabled) return;
    var s = appState();
    if (!s) return;
    var sig = JSON.stringify(s);
    if (!force && sig === lastSig) return;

    var reg = await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) { enabled = false; saveEnabled(false); refresh(); return; }

    var r = await post('/api/sync', { endpoint: sub.endpoint, state: s });
    if (r.status === 404) {
      // сервер подписку не знает — переоформляем
      var key = await getKey();
      var fresh = await reg.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: b64uToBytes(key),
      });
      await post('/api/subscribe', { subscription: fresh.toJSON(), state: s });
      lastSig = sig;
      return;
    }
    if (r.ok) lastSig = sig;
  }

  /* ---------- запуск ---------- */

  function start() {
    mount();
    enabled = loadEnabled();

    navigator.serviceWorker.ready
      .then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (sub) {
        // подписка могла исчезнуть (очистка данных браузером)
        if (enabled && !sub) { enabled = false; saveEnabled(false); }
        refresh();
        if (enabled) sync(true).catch(function () {});
      })
      .catch(function () {});

    setInterval(function () { sync(false).catch(function () {}); }, SYNC_EVERY);

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) sync(false).catch(function () {});
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

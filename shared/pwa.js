/* ==========================================================================
   Общий помощник для приложений каталога:
   регистрация service worker'а, установка PWA, тосты, виброотклик.
   ========================================================================== */

/** Регистрирует service worker приложения (файл sw.js в его папке). */
export async function registerServiceWorker(options = {}) {
  if (!('serviceWorker' in navigator)) return null;

  const { script = 'sw.js', scope = './', onUpdate } = options;

  try {
    const registration = await navigator.serviceWorker.register(script, { scope });

    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          onUpdate?.(worker);
        }
      });
    });

    return registration;
  } catch (error) {
    console.warn('[pwa] не удалось зарегистрировать service worker', error);
    return null;
  }
}

/**
 * Навешивает установку PWA на кнопку.
 * Событие beforeinstallprompt нужно ловить рано — приложение само решает,
 * когда показать кнопку, поэтому передаём готовый промпт через `setPrompt`.
 */
export function createInstallController(button) {
  let promptEvent = window.__deferredInstall || null;
  let installed = false;

  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  const sync = () => {
    if (!button) return;
    const canInstall = Boolean(promptEvent) && !installed && !isStandalone();
    button.hidden = !canInstall;
  };

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    promptEvent = event;
    sync();
  });

  window.addEventListener('pwa:installable', () => {
    if (window.__deferredInstall) {
      promptEvent = window.__deferredInstall;
      sync();
    }
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = null;
    sync();
  });

  button?.addEventListener('click', async () => {
    if (!promptEvent) return;
    promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    promptEvent = null;
    if (choice?.outcome === 'accepted') installed = true;
    sync();
  });

  // На iOS отдельного API нет — подсказываем вручную.
  window.matchMedia('(display-mode: standalone)').addEventListener?.('change', sync);
  sync();

  return { isInstalled: () => installed || isStandalone(), sync };
}

/** Короткое всплывающее сообщение. */
export function showToast(message, timeout = 2400) {
  let node = document.querySelector('.toast');
  if (!node) {
    node = document.createElement('div');
    node.className = 'toast';
    node.setAttribute('role', 'status');
    node.setAttribute('aria-live', 'polite');
    document.body.append(node);
  }
  node.textContent = message;
  node.dataset.visible = 'true';
  clearTimeout(node._timer);
  node._timer = setTimeout(() => {
    node.dataset.visible = 'false';
  }, timeout);
}

/** Мягкий виброотклик (если поддерживается). */
export function buzz(pattern = 18) {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}

/** Безопасное чтение/запись localStorage. */
export const storage = {
  read(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

/* ==========================================================================
   Запрет масштабирования страницы.
   Android Chrome и десктоп уважают maximum-scale=1/user-scalable=no из <meta>,
   но iOS Safari их игнорирует — там гасим системные жесты масштабирования.
   Жесты внутри приложения (двухпальцевый пан, pinch на канве) не трогаем.
   ========================================================================== */
if (typeof document !== 'undefined') {
  const block = (event) => event.preventDefault();
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => {
    document.addEventListener(type, block, { passive: false });
  });

  // Двойной тап не приближает страницу; прокрутка и pinch внутри приложений работают.
  if (document.documentElement) {
    document.documentElement.style.touchAction = 'manipulation';
  }
}

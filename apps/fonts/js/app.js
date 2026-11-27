(() => {
  "use strict";

  const STORAGE_THEME_KEY = "fonts_theme";
  const STORAGE_PREVIEW_KEY = "fonts_preview_settings";

  const els = {
    html: document.documentElement,
    sidebar: document.getElementById("sidebar"),
    overlay: document.getElementById("overlay"),
    fontList: document.getElementById("font-list"),
    fontCount: document.getElementById("font-count"),
    searchInput: document.getElementById("search-input"),
    welcome: document.getElementById("welcome-screen"),
    detail: document.getElementById("font-detail")
  };

  const state = {
    families: [],
    selectedFamily: null,
    selectedFont: null,
    previewText: "Быстрая коричневая лиса прыгает через ленивую собаку. The quick brown fox jumps over the lazy dog.",
    fontSize: 48,
    lineHeight: 1.4,
    query: "",
    baseUrl: "",
    codeTab: "css",
    loadedFonts: new Set(),
    theme: "dark"
  };

  const CATEGORY_COLORS = {
    "sans-serif": { bg: "rgba(88,176,232,.1)", fg: "#58b0e8" },
    serif: { bg: "rgba(192,128,224,.1)", fg: "#c080e0" },
    monospace: { bg: "rgba(108,216,108,.1)", fg: "#6cd86c" },
    handwriting: { bg: "rgba(224,160,80,.1)", fg: "#e0a050" }
  };

  const FALLBACKS = {
    "sans-serif": "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    monospace: "'Courier New', Courier, monospace",
    handwriting: "cursive"
  };

  const WEIGHT_MAP = [
    { re: /thin|hairline/i, weight: 100, name: "Thin" },
    { re: /extralight|ultralight/i, weight: 200, name: "ExtraLight" },
    { re: /light/i, weight: 300, name: "Light" },
    { re: /regular|normal|book/i, weight: 400, name: "Regular" },
    { re: /medium/i, weight: 500, name: "Medium" },
    { re: /semibold|demibold|demi/i, weight: 600, name: "SemiBold" },
    { re: /extrabold|ultrabold/i, weight: 800, name: "ExtraBold" },
    { re: /bold/i, weight: 700, name: "Bold" },
    { re: /black|heavy/i, weight: 900, name: "Black" }
  ];

  const FONT_FORMATS = {
    ttf: "truetype",
    otf: "opentype",
    woff: "woff",
    woff2: "woff2"
  };

  const SPECIMEN_GROUPS = [
    {
      title: "Кириллица",
      chars: "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзиклмнопрстуфхцчшщъыьэюя"
    },
    {
      title: "Латиница",
      chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    },
    {
      title: "Цифры",
      chars: "0123456789"
    },
    {
      title: "Знаки и символы",
      chars: ".,:;!?¿¡…·•+-−×÷=≠≈<>≤≥()[]{}«»“”‘’\"'`@#$%&*№/\\|_^~"
    }
  ];

  const COPY_ICON = `
    <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <rect x="5" y="5" width="9" height="9" rx="1.5"></rect>
      <path d="M2 10V3a1.5 1.5 0 011.5-1.5H10"></path>
    </svg>
  `;

  const CHECK_ICON = `
    <svg width="15" height="15" fill="none" stroke="var(--ok)" stroke-width="2" aria-hidden="true">
      <path d="M3 7l3 3 6-7"></path>
    </svg>
  `;

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function escapeAttr(value) {
    return escapeHtml(value).replaceAll("`", "&#096;");
  }

  function detectBaseUrl() {
    return new URL("./", window.location.href).href;
  }

  function pluralRus(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;

    if (mod10 === 1 && mod100 !== 11) return "е";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "я";

    return "й";
  }

  function getCategoryColor(category) {
    return CATEGORY_COLORS[category] || CATEGORY_COLORS["sans-serif"];
  }

  function getFallback(category) {
    return FALLBACKS[category] || FALLBACKS["sans-serif"];
  }

  function getVisibleFamilies() {
    const query = state.query.trim().toLowerCase();

    if (!query) return state.families;

    return state.families.filter((family) => {
      return (
        family.family.toLowerCase().includes(query) ||
        family.category.toLowerCase().includes(query)
      );
    });
  }

  function parseFontFile(fileName) {
    const clearName = fileName.replace(/\.(ttf|otf|woff|woff2)$/i, "");

    let weight = 400;
    let displayName = "Regular";
    let style = "normal";

    const found = WEIGHT_MAP.find((item) => item.re.test(clearName));

    if (found) {
      weight = found.weight;
      displayName = found.name;
    }

    if (/italic|oblique/i.test(clearName)) {
      style = "italic";
      displayName += " Italic";
    }

    const ext = fileName.split(".").pop().toLowerCase();

    return {
      file: fileName,
      weight,
      style,
      displayName,
      format: FONT_FORMATS[ext] || "truetype"
    };
  }

  function normalizeFont(font) {
    if (typeof font === "string") {
      return parseFontFile(font);
    }

    const file = font.file || font.name || "";
    const parsed = file ? parseFontFile(file) : null;

    return {
      file: file || null,
      weight: Number(font.weight || parsed?.weight || 400),
      style: font.style || parsed?.style || "normal",
      displayName: font.displayName || font.name || parsed?.displayName || "Regular",
      format: font.format || parsed?.format || "truetype",
      css: font.css || null
    };
  }

  function normalizeFamilies(data) {
    const families = Array.isArray(data) ? data : data.families || data.fonts || [];

    return families
      .map((item) => {
        const family = item.family || item.name;

        return {
          family,
          category: item.category || "sans-serif",
          folder: item.folder || family,
          css: item.css || null,
          fonts: (item.fonts || []).map(normalizeFont)
        };
      })
      .filter((item) => item.family && item.fonts.length > 0);
  }


  async function loadFonts() {
    state.baseUrl = detectBaseUrl();

    try {
      const response = await fetch(new URL("fonts.json", state.baseUrl).href, {
        cache: "no-cache"
      });

      if (!response.ok) {
        throw new Error("fonts.json not found");
      }

      const data = await response.json();

      state.families = normalizeFamilies(data);
    } catch (error) {
      console.warn("Не удалось загрузить fonts.json", error);
      state.families = [];
    }
  }

  async function loadFontFace(family, font) {
    if (!font.file) return;

    const key = `${family.family}-${font.weight}-${font.style}-${font.file}`;

    if (state.loadedFonts.has(key)) return;

    const fontUrl = new URL(`fonts/${family.folder}/${font.file}`, state.baseUrl).href;

    try {
      const fontFace = new FontFace(family.family, `url("${fontUrl}")`, {
        weight: String(font.weight),
        style: font.style
      });

      const loaded = await fontFace.load();

      document.fonts.add(loaded);
      state.loadedFonts.add(key);
    } catch (error) {
      console.warn(`Не удалось загрузить шрифт: ${fontUrl}`, error);
    }
  }

  function initTheme() {
    const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);

    if (savedTheme === "light" || savedTheme === "dark") {
      state.theme = savedTheme;
    }

    applyTheme();
  }

  function applyTheme() {
    els.html.classList.toggle("light", state.theme === "light");
  }

  function loadPreviewSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_PREVIEW_KEY);

      if (!raw) return;

      const settings = JSON.parse(raw);

      if (typeof settings.previewText === "string") {
        state.previewText = settings.previewText;
      }

      if (Number.isFinite(Number(settings.fontSize))) {
        state.fontSize = Number(settings.fontSize);
      }

      if (Number.isFinite(Number(settings.lineHeight))) {
        state.lineHeight = Number(settings.lineHeight);
      }
    } catch {
      localStorage.removeItem(STORAGE_PREVIEW_KEY);
    }
  }

  function savePreviewSettings() {
    localStorage.setItem(
      STORAGE_PREVIEW_KEY,
      JSON.stringify({
        previewText: state.previewText,
        fontSize: state.fontSize,
        lineHeight: state.lineHeight
      })
    );
  }

  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem(STORAGE_THEME_KEY, state.theme);
    applyTheme();
  }

  function toggleSidebar(isOpen) {
    els.sidebar.classList.toggle("is-open", isOpen);
    els.overlay.classList.toggle("hidden", !isOpen);
  }

  function renderSidebar() {
    const families = getVisibleFamilies();

    els.fontCount.textContent = `${state.families.length} шрифтов`;

    if (!families.length) {
      els.fontList.innerHTML = `
        <div class="empty-message">
          Ничего не найдено
        </div>
      `;
      return;
    }

    els.fontList.innerHTML = families
      .map((family) => {
        const active = state.selectedFamily?.family === family.family;
        const color = getCategoryColor(family.category);

        return `
          <button
            class="font-item ${active ? "is-active" : ""}"
            type="button"
            data-action="select-family"
            data-family="${escapeAttr(family.family)}"
          >
            <span class="font-item-top">
              <span class="font-name">${escapeHtml(family.family)}</span>
              <span class="badge" style="background:${color.bg};color:${color.fg}">
                ${escapeHtml(family.category)}
              </span>
            </span>

            <span class="font-meta">
              ${family.fonts.length} начертани${pluralRus(family.fonts.length)}
            </span>
          </button>
        `;
      })
      .join("");
  }

  function buildBadge(category) {
    const color = getCategoryColor(category);

    return `
      <span class="badge" style="background:${color.bg};color:${color.fg}">
        ${escapeHtml(category)}
      </span>
    `;
  }

  function getFontCss(family, font) {
    return `'${family.family}', ${family.category}`;
  }

  function renderSpecimenGroups() {
    return SPECIMEN_GROUPS.map((group) => {
      return `
      <div class="specimen-group">
        <h3 class="specimen-title">${escapeHtml(group.title)}</h3>

        <div class="specimen-grid">
          ${group.chars
          .split("")
          .map((char) => `<div class="specimen-char">${escapeHtml(char)}</div>`)
          .join("")}
        </div>
      </div>
    `;
    }).join("");
  }

  function renderDetail() {
    const family = state.selectedFamily;

    if (!family) return;

    const font = state.selectedFont || family.fonts[0];
    const fontCss = getFontCss(family, font);

    const availableTabs = getAvailableConnectionTabs();

    if (!availableTabs.includes(state.codeTab)) {
      state.codeTab = "css";
    }

    family.fonts.forEach((item) => {
      loadFontFace(family, item);
    });

    els.welcome.classList.add("hidden");
    els.detail.classList.remove("hidden");

    els.detail.innerHTML = `
      <div class="fade-up">
      
        <div class="detail-head">
          <div>
            <h1 class="detail-title">${escapeHtml(family.family)}</h1>

            <div class="detail-subline">
              ${buildBadge(family.category)}
              <span class="muted-small">
                ${family.fonts.length} начертани${pluralRus(family.fonts.length)}
              </span>
            </div>
          </div>
            <button class="primary-button" type="button" data-action="download-all">
              <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M7 1v9M4 7l3 3 3-3M1 12h12"></path>
              </svg>
              Скачать все
            </button>
        </div>

        <div class="controls-panel">

          <div class="controls-row" style="margin-top:12px">
            <div class="control-field control-field-weight">
              <label class="control-label" for="weight-select">Начертание</label>

              <select id="weight-select" class="input">
                ${family.fonts
        .map((item, index) => {
          const selected = item.weight === font.weight && item.style === font.style;
          const label = `${item.displayName} (${item.weight}${item.style !== "normal" ? ` ${item.style}` : ""})`;

          return `
                      <option value="${index}" ${selected ? "selected" : ""}>
                        ${escapeHtml(label)}
                      </option>
                    `;
        })
        .join("")}
              </select>
            </div>

            <div class="control-field is-small">
              <label class="control-label" for="size-input">Размер</label>
              <input id="size-input" class="input" type="number" value="${state.fontSize}" min="8" max="200">
            </div>

            <div class="control-field is-small">
              <label class="control-label" for="line-height-input">Высота строки</label>
              <input id="line-height-input" class="input" type="number" value="${state.lineHeight}" min="0.5" max="4" step="0.1">
            </div>
          </div>
        </div>

        <div class="preview-box">
          <div
            id="preview-text"
            class="preview-text"
            contenteditable="true"
            spellcheck="false"
            data-placeholder="Введите текст для проверки шрифта..."
            style="font-family:${fontCss};font-weight:${font.weight};font-style:${font.style};font-size:${state.fontSize}px;line-height:${state.lineHeight}"
          >${escapeHtml(state.previewText)}</div>
        </div>

        <section class="section">
          <h2 class="section-title">Набор символов</h2>

          <div
            id="specimen-groups"
            class="specimen-groups"
            style="font-family:${fontCss};font-weight:${font.weight};font-style:${font.style}"
          >
            ${renderSpecimenGroups()}
          </div>
        </section>

        <section class="section">
          <h2 class="section-title">Подключение</h2>

          <div id="code-tabs" class="tabs">
            ${getAvailableConnectionTabs()
        .map((tab) => {
          const labels = {
            css: "@font-face",
            link: "&lt;link&gt;",
            import: "@import"
          };

          return renderTabButton(tab, labels[tab]);
        })
        .join("")}
          </div>

          <div id="code-output"></div>
        </section>

        <section class="section">
          <h2 class="section-title">Использование</h2>
          <div id="usage-output"></div>
        </section>

        <section class="section">
          <h2 class="section-title">Рекомендации по подключению</h2>
          <div id="tips-output" class="tips-grid"></div>
        </section>
      </div>
    `;

    renderCode();
    renderUsage();
    renderTips();
  }



  function renderTabButton(tab, label) {
    return `
      <button
        class="tab-button ${state.codeTab === tab ? "is-active" : ""}"
        type="button"
        data-action="switch-tab"
        data-tab="${tab}"
      >
        ${label}
      </button>
    `;
  }

  function updatePreview() {
    const preview = document.getElementById("preview-text");

    if (!preview) return;

    if (preview.textContent !== state.previewText) {
      preview.textContent = state.previewText;
    }

    preview.style.fontSize = `${state.fontSize}px`;
    preview.style.lineHeight = String(state.lineHeight);
  }

  function selectFont(index) {
    const family = state.selectedFamily;

    if (!family) return;

    const font = family.fonts[index];

    if (!font) return;

    state.selectedFont = font;

    const availableTabs = getAvailableConnectionTabs();

    if (!availableTabs.includes(state.codeTab)) {
      state.codeTab = "css";
    }

    const fontCss = getFontCss(family, font);
    const preview = document.getElementById("preview-text");
    const specimen = document.getElementById("specimen-groups");

    [preview, specimen].forEach((element) => {
      if (!element) return;

      element.style.fontFamily = fontCss;
      element.style.fontWeight = font.weight;
      element.style.fontStyle = font.style;
    });

    renderConnectionTabs();
    renderCode();
    renderUsage();
    renderTips();
  }

  function selectFamily(familyName) {
    const family = state.families.find((item) => item.family === familyName);

    if (!family) return;

    state.selectedFamily = family;
    state.selectedFont = family.fonts[0];

    renderSidebar();
    renderDetail();

    if (window.innerWidth <= 768) {
      toggleSidebar(false);
    }
  }

  function genFontFaceCSS(family, font) {
    if (state.isDemo || !font.file) return "";

    const url = new URL(`fonts/${family.folder}/${font.file}`, state.baseUrl).href;

    return `@font-face {
  font-family: '${family.family}';
  src: url('${url}') format('${font.format}');
  font-weight: ${font.weight};
  font-style: ${font.style};
  font-display: swap;
}`;
  }

  function genAllCSS() {
    const family = state.selectedFamily;

    if (!family || state.isDemo) return "";

    return family.fonts
      .map((font) => genFontFaceCSS(family, font))
      .filter(Boolean)
      .join("\n\n");
  }

  function getConnectionCode() {
    const family = state.selectedFamily;

    if (!family) return "";

    if (state.codeTab === "css") {
      return genAllCSS() || "/* Нет данных о файлах шрифтов */";
    }

    const cssUrl = getPreferredCssUrl();

    if (state.codeTab === "link") {
      if (!cssUrl) return "";

      return `<link rel="stylesheet" href="${cssUrl}">`;
    }

    if (state.codeTab === "import") {
      if (!cssUrl) return "";

      return `@import url("${cssUrl}");`;
    }

    return "";
  }

  function getFamilyCssUrl(family) {
    if (!family?.css) return "";

    return new URL(`fonts/${family.folder}/${family.css}`, state.baseUrl).href;
  }

  function getFontCssUrl(family, font) {
    if (!family || !font?.css) return "";

    return new URL(`fonts/${family.folder}/${font.css}`, state.baseUrl).href;
  }

  function getAvailableConnectionTabs() {
    const family = state.selectedFamily;
    const font = state.selectedFont;

    if (!family) return ["css"];

    const hasAnyCssFile = Boolean(getFamilyCssUrl(family) || getFontCssUrl(family, font));

    if (!hasAnyCssFile) {
      return ["css"];
    }

    return ["css", "link", "import"];
  }

  function getPreferredCssUrl() {
    const family = state.selectedFamily;
    const font = state.selectedFont;

    return getFontCssUrl(family, font) || getFamilyCssUrl(family);
  }

  function renderCode() {
    const output = document.getElementById("code-output");

    if (!output) return;

    output.innerHTML = renderCodeBlock(getConnectionCode());
  }

  function getUsageCode() {
    const family = state.selectedFamily;

    if (!family) return "";

    const fallback = getFallback(family.category);
    const weight = state.selectedFont?.weight || 400;

    return `body {
  font-family: '${family.family}', ${fallback};
}

h1 {
  font-family: '${family.family}', ${fallback};
  font-weight: ${weight};
}`;
  }

  function renderUsage() {
    const output = document.getElementById("usage-output");

    if (!output) return;

    output.innerHTML = renderCodeBlock(getUsageCode());
  }

  function renderCodeBlock(code) {
    return `
      <div class="code-wrap">
        <pre>${escapeHtml(code)}</pre>
        <button class="copy-button" type="button" data-action="copy-code" title="Копировать" aria-label="Копировать">
          ${COPY_ICON}
        </button>
      </div>
    `;
  }

  function renderTips() {
    const output = document.getElementById("tips-output");
    const family = state.selectedFamily;

    if (!output || !family) return;

    const fallback = getFallback(family.category);
    const folder = family.folder || family.family;
    const firstFont = family.fonts[0] || {};
    const firstFile = firstFont.file || "font.woff2";
    const firstFormat = firstFont.format || "woff2";

    const tips = [
      {
        title: "font-display: swap",
        text: "Текст сразу отображается системным шрифтом, а после загрузки заменяется. Это предотвращает FOIT.",
        code: `@font-face {
  font-family: '${family.family}';
  font-display: swap;
}`
      },
      {
        title: "Предзагрузка шрифтов",
        text: "Для критически важных шрифтов используйте preload, чтобы начать загрузку раньше парсинга CSS.",
        code: `<link rel="preload"
      href="fonts/${folder}/${firstFile}"
      as="font"
      type="font/${firstFormat}"
      crossorigin>`
      },
      {
        title: "Fallback-стек",
        text: "Указывайте похожие системные шрифты для корректного отображения до загрузки веб-шрифта.",
        code: `font-family: '${family.family}',
  ${fallback};`
      },
      {
        title: "Формат WOFF2",
        text: "WOFF2 обычно даёт лучшее сжатие. По возможности храните веб-шрифты именно в этом формате.",
        code: `@font-face {
  font-family: '${family.family}';
  src: url('fonts/${folder}/${firstFile}')
       format('${firstFormat}');
}`
      },
      {
        title: "unicode-range",
        text: "Можно ограничить диапазоны символов. Браузер скачает файл только при наличии нужных символов.",
        code: `@font-face {
  font-family: '${family.family}';
  src: url('fonts/${folder}/${firstFile}')
       format('${firstFormat}');
  unicode-range: U+0400-045F;
  /* Кириллица */
}`
      },
      {
        title: "Минимум начертаний",
        text: "Каждое начертание — отдельный файл. Оставляйте только реально используемые веса и стили.",
        code: `/* Для '${family.family}' часто достаточно: */
font-weight: 400; /* Regular */
font-weight: 700; /* Bold */`
      }
    ];

    output.innerHTML = tips
      .map((tip) => {
        return `
          <article class="tip-card">
            <h3 class="tip-title">${escapeHtml(tip.title)}</h3>
            <p class="tip-text">${escapeHtml(tip.text)}</p>
            ${renderCodeBlock(tip.code)}
          </article>
        `;
      })
      .join("");
  }

  function renderConnectionTabs() {
    const tabs = document.getElementById("code-tabs");

    if (!tabs) return;

    tabs.innerHTML = getAvailableConnectionTabs()
      .map((tab) => {
        const labels = {
          css: "@font-face",
          link: "&lt;link&gt;",
          import: "@import"
        };

        return renderTabButton(tab, labels[tab]);
      })
      .join("");
  }

  async function copyCode(button) {
    const wrap = button.closest(".code-wrap");
    const pre = wrap?.querySelector("pre");

    if (!pre) return;

    try {
      await navigator.clipboard.writeText(pre.textContent);
      button.innerHTML = CHECK_ICON;
      toast("Скопировано", "ok");

      window.setTimeout(() => {
        button.innerHTML = COPY_ICON;
      }, 1400);
    } catch {
      toast("Не удалось скопировать", "error");
    }
  }

  async function downloadFont(font) {
    const family = state.selectedFamily;

    if (!family || !font?.file) {
      toast("Файл шрифта недоступен", "error");
      return;
    }

    const url = new URL(`fonts/${family.folder}/${font.file}`, state.baseUrl).href;

    try {
      const response = await fetch(url);

      if (!response.ok) throw new Error("Download failed");

      const blob = await response.blob();
      const link = document.createElement("a");

      link.href = URL.createObjectURL(blob);
      link.download = font.file;

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(link.href);

      toast(`${font.file} скачан`, "ok");
    } catch {
      toast("Не удалось скачать файл", "error");
    }
  }

  async function downloadAll() {
    const family = state.selectedFamily;

    if (!family) return;

    for (const font of family.fonts) {
      if (!font.file) continue;

      await downloadFont(font);
      await new Promise((resolve) => window.setTimeout(resolve, 350));
    }
  }

  function toast(message, type = "ok") {
    document.querySelectorAll(".toast").forEach((item) => item.remove());

    const icon =
      type === "ok"
        ? `<svg width="16" height="16" fill="none" stroke="var(--ok)" stroke-width="2" aria-hidden="true"><circle cx="8" cy="8" r="6"></circle><path d="M5.5 8l2 2 3-4"></path></svg>`
        : `<svg width="16" height="16" fill="none" stroke="var(--err)" stroke-width="2" aria-hidden="true"><circle cx="8" cy="8" r="6"></circle><path d="M5.5 5.5l5 5M10.5 5.5l-5 5"></path></svg>`;

    const element = document.createElement("div");

    element.className = `toast ${type === "ok" ? "is-ok" : "is-error"}`;
    element.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;

    document.body.appendChild(element);

    window.setTimeout(() => {
      element.remove();
    }, 3000);
  }

  function bindEvents() {
    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");

      if (!button) return;

      event.preventDefault();

      const action = button.dataset.action;

      if (action === "open-sidebar") {
        toggleSidebar(true);
      }

      if (action === "close-sidebar") {
        toggleSidebar(false);
      }

      if (action === "toggle-theme") {
        toggleTheme();
      }

      if (action === "select-family") {
        selectFamily(button.dataset.family);
      }

      if (action === "switch-tab") {
        const nextTab = button.dataset.tab;
        const availableTabs = getAvailableConnectionTabs();

        if (!availableTabs.includes(nextTab)) {
          state.codeTab = "css";
        } else {
          state.codeTab = nextTab;
        }

        document.querySelectorAll("#code-tabs .tab-button").forEach((tabButton) => {
          tabButton.classList.toggle("is-active", tabButton.dataset.tab === state.codeTab);
        });

        renderCode();
      }

      if (action === "copy-code") {
        copyCode(button);
      }

      if (action === "download-all") {
        downloadAll();
      }
    });

    els.searchInput.addEventListener("input", () => {
      state.query = els.searchInput.value;
      renderSidebar();
    });

    els.detail.addEventListener("input", (event) => {
      if (event.target.id === "preview-text") {
        state.previewText = event.target.textContent;
        savePreviewSettings();
      }

      if (event.target.id === "size-input") {
        state.fontSize = Number(event.target.value) || 48;
        updatePreview();
        savePreviewSettings();
      }

      if (event.target.id === "line-height-input") {
        state.lineHeight = Number(event.target.value) || 1.4;
        updatePreview();
        savePreviewSettings();
      }
    });

    els.detail.addEventListener("change", (event) => {
      if (event.target.id === "weight-select") {
        selectFont(Number(event.target.value));
      }
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 768) {
        toggleSidebar(false);
      }
    });
  }

  async function init() {
    initTheme();
    loadPreviewSettings();
    bindEvents();

    els.fontList.innerHTML = `
      <div class="loader-box">
        <div class="loader" aria-label="Загрузка"></div>
      </div>
    `;

    await loadFonts();

    renderSidebar();

    if (state.families.length > 0) {
      selectFamily(state.families[0].family);
    } else {
      els.welcome.classList.remove("hidden");
      els.detail.classList.add("hidden");

      els.fontList.innerHTML = `
        <div class="empty-message">
          Шрифты не найдены.<br>
          Добавьте fonts.json в корень проекта.
        </div>
      `;
    }
  }

  init();
})();
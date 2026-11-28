"use strict";
/* Pattern Studio 9 — single-file build (pattern-studio-21), extracted for caching */
/* =====================================================================
   Pattern Studio 9 — performance refactor
   Modules: AssetManager · ProjectStorage (JSZip) · SeamlessCanvasRenderer
            · TransformGizmo · Scheduler (reactive rAF)
   Zero Base64: images live as Blob + ImageBitmap + blob URL in the cache.
   Layers are light objects referencing assets by assetId.
   ===================================================================== */

/* ============================== UTILS ============================== */
const uid = (p = "id") => p + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const degToRad = (d) => (d * Math.PI) / 180;
const radToDeg = (r) => (r * 180) / Math.PI;
function normalizeAngle(a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }
function $(id) { return document.getElementById(id); }

const dom = {
  app: $("app"), menuPopover: $("menu-popover"), viewPopover: $("view-popover"),
  helpPopover: $("help-popover"), shortcutsModal: $("shortcuts-modal"),
  btnUndo: $("btn-undo"), btnRedo: $("btn-redo"),
  previewIcon: $("preview-icon"), previewLabel: $("preview-label"),
  layersList: $("layers-list"), layerCount: $("layer-count"),
  btnAddLayer: $("btn-add-layer"), btnTrash: $("btn-trash"),
  artboardArea: $("artboard-area"), world: $("world"), canvas: $("canvas"),
  displayCanvas: $("display-canvas"), previewCanvas: $("preview-canvas"),
  gizmo: $("gizmo"), marquee: $("marquee"),
  gridOverlay: $("grid-overlay"), guidesEl: $("guides"), themeSeg: $("theme-seg"),
  rulerTop: $("ruler-top"), rulerLeft: $("ruler-left"), rulerCorner: $("ruler-corner"),
  snapGuideH: $("snap-guide-h"), snapGuideV: $("snap-guide-v"),
  zoomLevel: $("zoom-level"),
  statusCanvas: $("status-canvas"), statusLayers: $("status-layers"),
  statusAssets: $("status-assets"), statusZoom: $("status-zoom"),
  statusSelection: $("status-selection"), statusGrid: $("status-grid"),
  statusGridVal: $("status-grid-val"), statusSnap: $("status-snap"),
  fileInput: $("file-input"), projectInput: $("project-input"),
  inputWidth: $("input-width"), inputHeight: $("input-height"),
  inputRotation: $("input-rotation"), inputOpacity: $("input-opacity"),
  guideProps: $("guide-props"), guidePosField: $("guide-pos-field"), inputGuidePos: $("input-guide-pos"),
  alignProps: $("align-props"),
  contextMenu: $("context-menu"),
  saveModal: $("save-modal"), saveNameInput: $("save-name-input"),
  btnLock: $("btn-lock"), inputCanvasW: $("input-canvas-w"), inputCanvasH: $("input-canvas-h"),
  btnCanvasLock: $("btn-canvas-lock"), bgPick: $("canvas-bg-pick"), inputBgAlpha: $("input-canvas-bg-alpha"),
  tabsBar: $("tabs-bar"), layerControls: $("layer-controls"),
  layerControlsDivider: $("layer-controls-divider"), layerProps: $("layer-props"),
  btnView: $("btn-view"), gpSizeW: $("gp-size-w"), gpSizeH: $("gp-size-h"), gpStyle: $("gp-style"),
  gpGridColor: $("gp-grid-color"), gpGuideColor: $("gp-guide-color"),
  previewEditBtn: $("btn-preview-edit"),
};

function extFor(type) {
  const t = (type || "").toLowerCase();
  if (t.includes("svg")) return ".svg";
  if (t.includes("jpeg") || t.includes("jpg")) return ".jpg";
  if (t.includes("webp")) return ".webp";
  if (t.includes("gif")) return ".gif";
  return ".png";
}
function mimeForName(name) {
  const i = name.lastIndexOf(".");
  const e = i >= 0 ? name.slice(i).toLowerCase() : "";
  return { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" }[e] || "image/png";
}
function hexToRgba(hex, alpha = 1) {
  const m = /^#?([0-9a-f]{6})$/i.test(hex || "") ? hex.replace("#", "") : null;
  const c = m || "ffffff";
  const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return "rgba(" + r + "," + g + "," + b + "," + clamp(alpha, 0, 1) + ")";
}

/* ============================== STATE ============================== */
const state = {
  artboards: [], activeArtboardId: null,
  selectedLayerIds: [], lastClickedLayerId: null, selectedGuideId: null,
  interaction: null, spaceDown: false, proportionalLock: false, canvasRatioLock: false,
  groupBox: null,   // multi-selection transform frame { key, cx, cy, w, h, rot } — survives rotation
  previewEditable: true, autosaveEnabled: true,
  projectFileName: null,   // base name of the saved .ptrn file; null = never saved (new project)
  theme: "system", sidebarCollapsed: false,
  grid: { visible: false, snapEnabled: false, sizeW: 50, sizeH: 50, style: "lines", emphasizeAxes: true, color: "#9e9e9e" },
  guides: { color: "#18a0ff", snapEnabled: true },     // guide line color + snapping layers to guides
  view: { rulers: true, artboardDots: true },          // rulers + dotted artboard background
  _kbCheckpoint: false,
};

function getActiveArtboard() { return state.artboards.find(a => a.id === state.activeArtboardId) || null; }
function getLayer(id) { const ab = getActiveArtboard(); return ab ? ab.layers.find(l => l.id === id) : null; }
function getSelectedLayers() { return state.selectedLayerIds.map(getLayer).filter(Boolean); }
function screenToWorld(sx, sy) {
  const rect = dom.artboardArea.getBoundingClientRect();
  const ab = getActiveArtboard();
  const z = ab ? ab.zoom : 1, p = ab ? ab.pan : { x: 0, y: 0 };
  return { x: (sx - rect.left - p.x) / z, y: (sy - rect.top - p.y) / z };
}
function getMouseWorld(e) { return screenToWorld(e.clientX, e.clientY); }

/* Rotated AABB of a layer (world units). */
function getGroupAABB(layers) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  layers.forEach(l => {
    const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
    const r = degToRad(l.rotation), cos = Math.cos(r), sin = Math.sin(r);
    const hw = l.width / 2, hh = l.height / 2;
    [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(([dx, dy]) => {
      const wx = cx + dx * cos - dy * sin, wy = cy + dx * sin + dy * cos;
      if (wx < minX) minX = wx; if (wy < minY) minY = wy;
      if (wx > maxX) maxX = wx; if (wy > maxY) maxY = wy;
    });
  });
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/* =====================================================================
   MODULE: AssetManager — the single store for image binaries.
   assetId -> { id, name, type, blob, bitmap, img, blobUrl, width, height, isSVG }
   - blob:    original binary (used for saving the project / autosave)
   - bitmap:  decoded ImageBitmap (GPU-friendly drawImage source)
   - img:     HTMLImageElement fallback (SVG or browsers w/o createImageBitmap)
   - blobUrl: short URL used EXCLUSIVELY for <img>/CSS thumbnails in the UI
   Strict cleanup: revokeObjectURL + bitmap.close() on dispose/gc.
   ===================================================================== */
const AssetManager = (() => {
  const assets = new Map();

  async function fromBlob(blob, name, forcedId) {
    if (forcedId && assets.has(forcedId)) dispose(assets.get(forcedId));
    const id = forcedId || uid("asset");
    const rec = {
      id, name: name || "image", type: blob.type || mimeForName(name || ""),
      blob, bitmap: null, img: null, blobUrl: URL.createObjectURL(blob),
      width: 0, height: 0, isSVG: (blob.type || "").includes("svg"),
    };
    let decoded = false;
    try {
      const bmp = await createImageBitmap(blob);   // instant GPU-backed decode
      if (bmp.width && bmp.height) { rec.bitmap = bmp; rec.width = bmp.width; rec.height = bmp.height; decoded = true; }
      else bmp.close();
    } catch (err) { /* SVG / unsupported codecs fall through */ }
    if (!decoded) {
      const img = new Image();
      img.src = rec.blobUrl;                        // decode from blob URL, no Base64
      try { await img.decode(); } catch (err) { /* handled below */ }
      if (!img.naturalWidth) throw new Error("Unsupported image: " + rec.name);
      rec.img = img; rec.width = img.naturalWidth; rec.height = img.naturalHeight;
      rec.isSVG = rec.isSVG || /\.svg$/i.test(rec.name);
    }
    assets.set(id, rec);
    return rec;
  }

  function get(id) { return assets.get(id) || null; }
  function count() { return assets.size; }

  function dispose(rec) {
    if (!rec) return;
    if (rec.blobUrl) URL.revokeObjectURL(rec.blobUrl);
    if (rec.bitmap && rec.bitmap.close) rec.bitmap.close();
    assets.delete(rec.id);
  }

  /* Free every asset that is not referenced by artboards or undo history. */
  function gc(usedIds) {
    let freed = 0;
    for (const rec of Array.from(assets.values())) {
      if (!usedIds.has(rec.id)) { dispose(rec); freed++; }
    }
    return freed;
  }

  function releaseAll() { for (const rec of Array.from(assets.values())) dispose(rec); }

  /* Drawable source for ctx.drawImage: bitmap when possible, else <img>. */
  function sourceOf(rec) { return rec.bitmap || rec.img; }

  return { assets, fromBlob, get, count, dispose, gc, releaseAll, sourceOf };
})();

/* =====================================================================
   MODULE: MiniZip — minimal ZIP reader/writer used as an offline
   fallback when the JSZip CDN is unreachable. Writer: STORE only.
   Reader: STORE + DEFLATE via DecompressionStream('deflate-raw').
   ===================================================================== */
const MiniZip = (() => {
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
    return t;
  })();
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function dosDateTime(d) {
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { time, date };
  }
  async function build(files) { // files: [{name, data: string|Blob|Uint8Array}]
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const now = dosDateTime(new Date());
    for (const f of files) {
      const nameU8 = enc.encode(f.name);
      let data = f.data;
      if (typeof data === "string") data = enc.encode(data);
      else if (data instanceof Blob) data = new Uint8Array(await data.arrayBuffer());
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, now.time, true); lh.setUint16(12, now.date, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, nameU8.length, true); lh.setUint16(28, 0, true);
      chunks.push(new Uint8Array(lh.buffer), nameU8, data);
      central.push({ nameU8, crc, size: data.length, offset });
      offset += 30 + nameU8.length + data.length;
    }
    const cdStart = offset;
    for (const e of central) {
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true); cd.setUint16(12, now.time, true); cd.setUint16(14, now.date, true);
      cd.setUint32(16, e.crc, true); cd.setUint32(20, e.size, true); cd.setUint32(24, e.size, true);
      cd.setUint16(28, e.nameU8.length, true);
      cd.setUint32(42, e.offset, true);
      chunks.push(new Uint8Array(cd.buffer), e.nameU8);
      offset += 46 + e.nameU8.length;
    }
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(8, central.length, true); eocd.setUint16(10, central.length, true);
    eocd.setUint32(12, offset - cdStart, true); eocd.setUint32(16, cdStart, true);
    chunks.push(new Uint8Array(eocd.buffer));
    return new Blob(chunks, { type: "application/zip" });
  }
  async function read(file) { // returns Map name -> Blob
    const buf = await file.arrayBuffer();
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    const minEocd = Math.max(0, buf.byteLength - 65558 - 22);
    for (let i = buf.byteLength - 22; i >= minEocd; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("Not a ZIP archive");
    const count = dv.getUint16(eocd + 10, true);
    let ptr = dv.getUint32(eocd + 16, true);
    const out = new Map();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(ptr, true) !== 0x02014b50) break;
      const method = dv.getUint16(ptr + 10, true);
      const compSize = dv.getUint32(ptr + 20, true);
      const nameLen = dv.getUint16(ptr + 28, true), extraLen = dv.getUint16(ptr + 30, true), commentLen = dv.getUint16(ptr + 32, true);
      const lho = dv.getUint32(ptr + 42, true);
      const name = new TextDecoder().decode(u8.subarray(ptr + 46, ptr + 46 + nameLen));
      const lNameLen = dv.getUint16(lho + 26, true), lExtraLen = dv.getUint16(lho + 28, true);
      const dataStart = lho + 30 + lNameLen + lExtraLen;
      let blob;
      if (method === 0) blob = buf.slice(dataStart, dataStart + compSize);
      else if (method === 8 && "DecompressionStream" in window) {
        const stream = new Blob([buf.slice(dataStart, dataStart + compSize)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        blob = await new Response(stream).blob();
      } else throw new Error("Unsupported compression method " + method);
      if (!name.endsWith("/")) out.set(name, blob);
      ptr += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }
  return { build, read };
})();

/* =====================================================================
   MODULE: ProjectStorage — binary project format (.ptrn = ZIP archive)
   archive: project.json (light metadata, layers reference assetId)
            images/<assetId><ext> (raw blobs, no Base64 encoding)
   Uses JSZip when available (CDN), falls back to embedded MiniZip.
   Autosave: the same payload persisted to IndexedDB (blobs natively).
   ===================================================================== */
const ProjectStorage = (() => {
  const APP_TAG = "pattern-studio";
  const VERSION = 2;
  const IDB_NAME = "pattern-studio-idb", IDB_STORE = "project", IDB_KEY = "current";

  function layerJSON(l) {
    return { id: l.id, assetId: l.assetId, name: l.name, x: l.x, y: l.y, width: l.width, height: l.height,
             rotation: l.rotation, opacity: l.opacity, visible: l.visible, flipH: l.flipH, flipV: l.flipV, locked: !!l.locked };
  }
  function guideJSON(g) { return { id: g.id, type: g.type, pos: g.pos }; }
  function metaJSON() {
    return {
      app: APP_TAG, version: VERSION, savedAt: new Date().toISOString(),
      activeArtboardId: state.activeArtboardId,
      artboards: state.artboards.map(ab => ({
        id: ab.id, name: ab.name, canvasSize: { ...ab.canvasSize },
        backgroundColor: ab.backgroundColor, bgAlpha: ab.bgAlpha, previewMode: !!ab.previewMode,
        layers: ab.layers.map(layerJSON),
        guides: (ab.guides || []).map(guideJSON),
      })),
    };
  }
  /* All assets referenced by any artboard. */
  function usedAssets() {
    const map = new Map();
    state.artboards.forEach(ab => ab.layers.forEach(l => {
      const a = AssetManager.get(l.assetId); if (a) map.set(a.id, a);
    }));
    return map;
  }
  function assetMeta(records) {
    return records.map(a => ({ id: a.id, name: a.name, type: a.type, file: "images/" + a.id + extFor(a.type) }));
  }

  /* ---- Export: build the archive as a Blob (never a Base64 string) ---- */
  async function buildZipBlob() {
    const records = [...usedAssets().values()];
    const meta = metaJSON();
    meta.assets = assetMeta(records);
    const json = JSON.stringify(meta, null, 2);
    if (window.JSZip) {
      const zip = new JSZip();
      zip.file("project.json", json);
      records.forEach(a => zip.file("images/" + a.id + extFor(a.type), a.blob));
      return await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
    }
    const files = [{ name: "project.json", data: json },
      ...records.map(a => ({ name: "images/" + a.id + extFor(a.type), data: a.blob }))];
    return await MiniZip.build(files);
  }
  /* Saved file name = the ACTIVE TAB's name (what the user sees on the tab),
     not a generic dated name. Forbidden filename characters are replaced,
     the result is trimmed and de-dotted (trailing dots/spaces break Windows);
     an empty/unusable name falls back to "pattern". */
  function sanitizeFileNameBase(name) {
    return (String(name || ""))
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/[\s.]+$/, "")
      .trim()
      .slice(0, 64);
  }
  function fileNameBase() {
    const ab = getActiveArtboard();
    return sanitizeFileNameBase((ab && ab.name) || "") || "pattern";
  }
  async function saveProjectToFile(nameBase) {   // nameBase: fixed project name (Save As / quick save)
    const blob = await buildZipBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = (nameBase || fileNameBase()) + ".ptrn";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---- Unsaved-changes tracking: a tab shows a dot while its artboard differs
     from the last state SAVED TO A FILE. The comparison is a deterministic
     content signature (no ids-of-the-moment, no zoom/pan — view state lives
     only in memory). Autosave-to-browser is NOT a file save and never
     clears the dots. */
  let savedSigs = null;              // { artboardId: signature } at the last file save/open
  const dirtyTabs = new Set();       // artboard ids with unsaved changes
  let structuralDirty = false;       // a saved artboard was deleted/its set changed
  function artboardSig(ab) {
    return JSON.stringify([
      ab.name, ab.canvasSize.width, ab.canvasSize.height, ab.backgroundColor, ab.bgAlpha, !!ab.previewMode,
      ab.layers.map(l => [l.assetId, l.name, l.x, l.y, l.width, l.height, l.rotation, l.opacity, l.visible, l.flipH, l.flipV, l.locked]),
      (ab.guides || []).map(g => [g.type, g.pos]),
    ]);
  }
  function recomputeDirty() {
    const next = new Set();
    if (savedSigs) {
      // structural change: an artboard that IS in the saved file is gone
      // (tab closed) -> the whole project differs from the file
      structuralDirty = Object.keys(savedSigs).some(id => !state.artboards.some(ab => ab.id === id));
      state.artboards.forEach(ab => {
        if (structuralDirty || savedSigs[ab.id] !== artboardSig(ab)) next.add(ab.id);
      });
    }
    const changed = next.size !== dirtyTabs.size || [...next].some(id => !dirtyTabs.has(id));
    dirtyTabs.clear(); next.forEach(id => dirtyTabs.add(id));
    if (changed && typeof renderTabs === "function") renderTabs();   // dots live on the tabs
  }
  function markFileSaved() {          // baseline = the current content (file save / open / fresh boot)
    savedSigs = {};
    state.artboards.forEach(ab => { savedSigs[ab.id] = artboardSig(ab); });
    recomputeDirty();
  }

  /* ---- Import: unzip, read project.json, decode images straight to Blob ---- */
  async function readProjectFile(file) {
    let zip = null, entryMap = null;
    if (window.JSZip) zip = await JSZip.loadAsync(file);
    else entryMap = await MiniZip.read(file);
    const getEntry = (name) => zip ? zip.file(name) : (entryMap.get(name) || null);
    const pj = getEntry("project.json");
    if (!pj) throw new Error("project.json not found in archive");
    const meta = zip ? JSON.parse(await pj.async("string")) : JSON.parse(await pj.text());
    if (!meta || meta.app !== APP_TAG) throw new Error("Not a Pattern Studio project");
    for (const am of meta.assets || []) {
      const entry = getEntry(am.file);
      if (!entry) continue;
      const raw = zip ? await entry.async("blob") : entry;   // raw binary, no data: URL
      const blob = new Blob([raw], { type: am.type || mimeForName(am.file) });
      await AssetManager.fromBlob(blob, am.name || am.file, am.id);
    }
    return meta;
  }

  /* ---- Apply a project meta (import / autosave restore) ---- */
  function applyProject(meta) {
    state.artboards = (meta.artboards || []).map(ab => {
      const transparent = ab.backgroundColor === "transparent" || !ab.backgroundColor;
      return {
        id: ab.id || uid("ab"), name: ab.name || "Artboard",
        canvasSize: ab.canvasSize || { width: 400, height: 400 },
        backgroundColor: transparent ? "#ffffff" : ab.backgroundColor,
        bgAlpha: transparent ? 0 : (typeof ab.bgAlpha === "number" ? ab.bgAlpha : 100),
        layers: (ab.layers || []).map(l => ({ ...l })),
        guides: (ab.guides || []).map(g => ({ id: g.id || uid("guide"), type: g.type === "v" ? "v" : "h", pos: g.pos || 0 })),
        zoom: 1, pan: { x: 0, y: 0 }, previewMode: !!ab.previewMode,
      };
    });
    if (!state.artboards.length) state.artboards.push(newArtboard());
    state.activeArtboardId = meta.activeArtboardId && state.artboards.some(a => a.id === meta.activeArtboardId)
      ? meta.activeArtboardId : state.artboards[0].id;
    state.selectedLayerIds = []; state.lastClickedLayerId = null;
  }

  /* ---- Autosave to IndexedDB (Blob-native, no Base64) ---- */
  function idb() {
    return new Promise((res, rej) => {
      const rq = indexedDB.open(IDB_NAME, 1);
      rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(IDB_STORE)) rq.result.createObjectStore(IDB_STORE); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
  }
  let autosaveTimer = null;
  function scheduleAutosave() {
    recomputeDirty();               // tab dots / close prompt work even with autosave OFF
    if (!state.autosaveEnabled) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => { autosaveNow().catch(() => {}); }, 800);
  }
  async function autosaveNow() {
    try {
      const records = [...usedAssets().values()];
      const meta = metaJSON(); meta.assets = assetMeta(records);
      const db = await idb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put({ savedAt: Date.now(), meta, blobs: records.map(a => ({ id: a.id, name: a.name, type: a.type, blob: a.blob })) }, IDB_KEY);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
      });
      db.close();
    } catch (err) { console.warn("Autosave failed:", err); }
  }
  async function restoreAutosave() {
    try {
      const db = await idb();
      const payload = await new Promise((res, rej) => {
        const rq = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(IDB_KEY);
        rq.onsuccess = () => res(rq.result || null); rq.onerror = () => rej(rq.error);
      });
      db.close();
      if (!payload || !payload.meta) return false;
      for (const rec of payload.blobs || []) await AssetManager.fromBlob(rec.blob, rec.name, rec.id);
      applyProject(payload.meta);
      return true;
    } catch (err) { console.warn("Autosave restore failed:", err); return false; }
  }
  async function clearAutosave() {
    try {
      const db = await idb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
      db.close();
    } catch (err) { /* ignore */ }
  }

  return { metaJSON, usedAssets, buildZipBlob, saveProjectToFile, readProjectFile, applyProject,
           scheduleAutosave, autosaveNow, restoreAutosave, clearAutosave,
           sanitizeFileNameBase, markFileSaved, isTabDirty: (id) => dirtyTabs.has(id),
           anyDirty: () => dirtyTabs.size > 0 || structuralDirty };
})();

/* =====================================================================
   MODULE: History — undo/redo. Snapshots contain ONLY light layer data
   (assetId references): no bitmaps, no Base64 strings. Memory per
   snapshot is ~100 bytes per layer.
   ===================================================================== */
const History = (() => {
  const past = [], future = []; const max = 60;

  function snapshot() {
    return JSON.parse(JSON.stringify({
      artboards: state.artboards.map(ab => ({
        id: ab.id, name: ab.name, canvasSize: { ...ab.canvasSize },
        backgroundColor: ab.backgroundColor, bgAlpha: ab.bgAlpha, previewMode: !!ab.previewMode,
        zoom: ab.zoom, pan: { ...ab.pan },
        layers: ab.layers.map(l => ({ ...l })),
        guides: (ab.guides || []).map(g => ({ ...g })),
      })),
      activeArtboardId: state.activeArtboardId,
    }));
  }
  function restore(snap) {
    state.artboards = snap.artboards.map(ab => ({
      id: ab.id, name: ab.name, canvasSize: { ...ab.canvasSize },
      backgroundColor: ab.backgroundColor, bgAlpha: ab.bgAlpha, previewMode: !!ab.previewMode,
      zoom: ab.zoom, pan: { ...ab.pan },
      layers: ab.layers.map(l => ({ ...l })),
      guides: (ab.guides || []).map(g => ({ ...g })),
    }));
    state.activeArtboardId = snap.activeArtboardId;
    state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null;
    state.groupBox = null;   // rotated multi-frame is stale after undo/redo
  }
  /* Asset ids referenced by history — keeps bitmaps alive while undoable. */
  function assetIds() {
    const s = new Set();
    for (const snap of past) for (const ab of snap.artboards) for (const l of ab.layers) s.add(l.assetId);
    for (const snap of future) for (const ab of snap.artboards) for (const l of ab.layers) s.add(l.assetId);
    state.artboards.forEach(ab => ab.layers.forEach(l => s.add(l.assetId)));
    return s;
  }
  function checkpoint() {
    past.push(snapshot());
    if (past.length > max) past.shift();
    future.length = 0;
    updateUndoMenu();
  }
  function undo() {
    if (!past.length) return;
    future.push(snapshot());
    restore(past.pop());
    updateUndoMenu(); refreshAfterUndo();
  }
  function redo() {
    if (!future.length) return;
    past.push(snapshot());
    restore(future.pop());
    updateUndoMenu(); refreshAfterUndo();
  }
  function clear() { past.length = 0; future.length = 0; updateUndoMenu(); }
  function updateUndoMenu() {
    if (dom.btnUndo) dom.btnUndo.disabled = past.length === 0;
    if (dom.btnRedo) dom.btnRedo.disabled = future.length === 0;
  }
  return { checkpoint, undo, redo, clear, assetIds, updateUndoMenu };
})();

function checkpointOnce(it) {
  if (it && !it.checkpointed) { History.checkpoint(); it.checkpointed = true; }
}
function gcAssets() { AssetManager.gc(History.assetIds()); }

/* ============================== ARTBOARDS ============================== */
function newArtboard(name) {
  return {
    id: uid("ab"), name: name || "Artboard " + (state.artboards.length + 1),
    canvasSize: { width: 400, height: 400 }, backgroundColor: "#ffffff", bgAlpha: 0,
    layers: [], guides: [], zoom: 1, pan: { x: 0, y: 0 }, previewMode: false,
  };
}
function addArtboard() {
  History.checkpoint();
  const ab = newArtboard();
  state.artboards.push(ab);
  state.activeArtboardId = ab.id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null;
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.scheduleAutosave();
  return ab;
}
function switchArtboard(id) {
  if (id === state.activeArtboardId) return;
  state.activeArtboardId = id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null;
  refreshAll();
}
function closeArtboard(id) {
  History.checkpoint();
  const idx = state.artboards.findIndex(a => a.id === id);
  if (idx === -1) return;
  state.artboards.splice(idx, 1);
  if (state.activeArtboardId === id) {
    state.activeArtboardId = state.artboards[0] ? state.artboards[0].id : null;
    state.selectedLayerIds = [];
    if (!state.artboards.length) state.artboards.push(newArtboard()), state.activeArtboardId = state.artboards[0].id;
  }
  gcAssets();                       // free bitmaps + blob URLs of removed artboard
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.scheduleAutosave();
}
function renameArtboard(id, newName) {
  const ab = state.artboards.find(a => a.id === id);
  if (ab && newName) { History.checkpoint(); ab.name = newName.slice(0, 32); renderTabs(); ProjectStorage.scheduleAutosave(); }
}

/* ============================== LAYERS ============================== */
function makeLayerFromAsset(ab, asset) {
  const maxW = ab.canvasSize.width * 0.7, maxH = ab.canvasSize.height * 0.7;
  let w = asset.width || 100, h = asset.height || 100;
  if (asset.isSVG && (!w || !h)) { w = 200; h = 200; }
  const ratio = w / h;
  if (w > maxW) { w = maxW; h = w / ratio; }
  if (h > maxH) { h = maxH; w = h * ratio; }
  if (w < 10) w = 100; if (h < 10) h = 100;
  return {
    id: uid("layer"), assetId: asset.id,
    name: ((asset.name || "image").replace(/\.[^.]+$/, "")).slice(0, 24) || "Layer",
    x: Math.round((ab.canvasSize.width - w) / 2 + (Math.random() - 0.5) * 40),
    y: Math.round((ab.canvasSize.height - h) / 2 + (Math.random() - 0.5) * 40),
    width: Math.round(w), height: Math.round(h),
    rotation: 0, opacity: 1, visible: true, flipH: false, flipV: false,
  };
}

/* Add image files: each file becomes ONE cached asset; layers only reference it. */
async function addFiles(fileList) {
  const files = Array.from(fileList)
    .filter(f => (f.type || "").startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(f.name));
  if (!files.length) return;
  const ab = getActiveArtboard(); if (!ab) return;
  History.checkpoint();
  const created = [];
  for (const file of files) {
    try {
      const asset = await AssetManager.fromBlob(file, file.name);
      const layer = makeLayerFromAsset(ab, asset);
      ab.layers.push(layer);
      created.push(layer);
    } catch (err) { console.warn("Skipped file:", file.name, err); }
  }
  if (created.length) {
    const last = created[created.length - 1];
    state.selectedLayerIds = [last.id]; state.lastClickedLayerId = last.id;
  }
  refreshAfterStructureChange();
}
function updateLayer(id, props) {
  const layer = getLayer(id); if (!layer) return;
  Object.assign(layer, props);
  Scheduler.mark({ canvas: true });
  ProjectStorage.scheduleAutosave();
}
function selectLayer(id, opts = {}) {
  const ab = getActiveArtboard(); if (!ab) return;
  const { additive = false, range = false } = opts;
  if (!id) { state.selectedLayerIds = []; state.lastClickedLayerId = null; renderAfterSelectionChange(); return; }
  if (state.selectedGuideId) { state.selectedGuideId = null; Guides.updateSelection(); updateToolbar(); }   // guide vs layer: only ONE selection at a time
  if (range && state.lastClickedLayerId) {
    const fromIdx = ab.layers.findIndex(l => l.id === state.lastClickedLayerId);
    const toIdx = ab.layers.findIndex(l => l.id === id);
    if (fromIdx !== -1 && toIdx !== -1) {
      const s = Math.min(fromIdx, toIdx), e = Math.max(fromIdx, toIdx);
      const set = new Set([...state.selectedLayerIds, ...ab.layers.slice(s, e + 1).map(l => l.id)]);
      state.selectedLayerIds = Array.from(set);
    } else state.selectedLayerIds = [id];
  } else if (additive) {
    const idx = state.selectedLayerIds.indexOf(id);
    if (idx === -1) state.selectedLayerIds.push(id); else state.selectedLayerIds.splice(idx, 1);
  } else state.selectedLayerIds = [id];
  state.lastClickedLayerId = id;
  renderAfterSelectionChange();
}
function selectAllLayers() {
  const ab = getActiveArtboard(); if (!ab || !ab.layers.length) return;
  state.selectedLayerIds = ab.layers.map(l => l.id);
  renderAfterSelectionChange();
}
function deleteSelected() {
  if (!state.selectedLayerIds.length) return;
  const ab = getActiveArtboard(); if (!ab) return;
  History.checkpoint();
  const set = new Set(state.selectedLayerIds);
  ab.layers = ab.layers.filter(l => !set.has(l.id));
  state.selectedLayerIds = []; state.lastClickedLayerId = null;
  gcAssets();
  refreshAfterStructureChange();
}
function duplicateSelected() {
  if (!state.selectedLayerIds.length) return;
  const ab = getActiveArtboard(); if (!ab) return;
  History.checkpoint();
  const newIds = [];
  state.selectedLayerIds.forEach(id => {
    const l = getLayer(id); if (!l) return;
    const copy = { ...l, id: uid("layer"), name: l.name + " copy", x: l.x + 16, y: l.y + 16, locked: false }; // same assetId: shared bitmap; copies start UNlocked
    ab.layers.push(copy); newIds.push(copy.id);
  });
  state.selectedLayerIds = newIds;
  refreshAfterStructureChange();
}
/* Group toggle for the eye/lock buttons (toolbar + context menu): if EVERY
   selected layer has the flag on, switch it off for all — otherwise on for all.
   Returns the new state (used to re-render the calling button). */
function toggleSelectedProp(prop) {
  const sel = getSelectedLayers(); if (!sel.length) return null;
  const turnOn = !sel.every(l => l[prop]);
  History.checkpoint();
  sel.forEach(l => { l[prop] = turnOn; });
  Scheduler.mark({ canvas: true, preview: true, gizmo: true });   // gizmo: locked layers drop their frame
  renderLayersPanel(); updateToolbar();
  ProjectStorage.scheduleAutosave();
  return turnOn;
}
/* Reset transform: rotation -> 0, flips -> off, size -> the asset's natural
   size; the layer's center stays where it was. Asset-less layers keep size. */
function resetTransformations(ids) {
  const ab = getActiveArtboard(); if (!ab) return;
  const list = (ids || state.selectedLayerIds).map(id => getLayer(id)).filter(Boolean);
  if (!list.length) return;
  History.checkpoint();
  let changed = false;
  list.forEach(l => {
    const a = l.assetId ? AssetManager.get(l.assetId) : null;
    const nw = a && a.width ? a.width : l.width;
    const nh = a && a.height ? a.height : l.height;
    if (l.rotation === 0 && !l.flipH && !l.flipV && l.width === nw && l.height === nh) return;
    const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
    l.rotation = 0; l.flipH = false; l.flipV = false;
    l.width = nw; l.height = nh; l.x = cx - nw / 2; l.y = cy - nh / 2;
    changed = true;
  });
  if (changed) {
    state.groupBox = null;   // the remembered frame is stale — rebuild from the reset layers
    Scheduler.mark({ canvas: true, gizmo: true }); updateToolbar(); ProjectStorage.scheduleAutosave();
  }
}
function reorderLayer(fromId, toId) {
  const ab = getActiveArtboard(); if (!ab) return;
  const fromIdx = ab.layers.findIndex(l => l.id === fromId);
  const toIdx = ab.layers.findIndex(l => l.id === toId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
  History.checkpoint();
  const [moved] = ab.layers.splice(fromIdx, 1);
  ab.layers.splice(toIdx, 0, moved);
  refreshAfterStructureChange();
}
/* ONE z-order engine for the panel DnD and the keyboard shortcuts.
   mode: -1/+1 = one step, "bottom"/"top" = extreme. A step never jumps OVER a
   selected sibling, and nothing checkpoints unless the order really changed. */
function moveLayersZ(mode) {
  const ab = getActiveArtboard(); if (!ab || !state.selectedLayerIds.length) return;
  const set = new Set(state.selectedLayerIds);
  if (mode === "top" || mode === "bottom") {
    const next = mode === "top"
      ? [...ab.layers.filter(l => !set.has(l.id)), ...ab.layers.filter(l => set.has(l.id))]
      : [...ab.layers.filter(l => set.has(l.id)), ...ab.layers.filter(l => !set.has(l.id))];
    if (next.some((l, i) => l !== ab.layers[i])) {
      History.checkpoint(); ab.layers = next; refreshAfterStructureChange();
    }
    return;
  }
  const step = mode === 1 ? 1 : -1;
  const indices = ab.layers.map((l, i) => set.has(l.id) ? i : -1).filter(i => i >= 0);
  let moved = false;
  (step > 0 ? indices.slice().sort((a, b) => b - a) : indices).forEach(i => {
    const j = i + step;
    if (j < 0 || j >= ab.layers.length || set.has(ab.layers[j].id)) return;
    [ab.layers[i], ab.layers[j]] = [ab.layers[j], ab.layers[i]];
    moved = true;
  });
  if (moved) { History.checkpoint(); refreshAfterStructureChange(); }
}
function sendBackward() { moveLayersZ(-1); }
function bringForward() { moveLayersZ(1); }
function bringToFront() { moveLayersZ("top"); }
function sendToBack() { moveLayersZ("bottom"); }

/* ============================== PROJECT FILES ============================== */
/* Ctrl+S: a NEVER-SAVED project first opens the save dialog (name it once);
   afterwards every Ctrl+S silently re-saves into that same file. */
function smartSaveProject() {
  if (state.projectFileName) saveProjectAs(state.projectFileName);
  else openSaveDialog();
}
async function saveProjectAs(nameBase) {
  await ProjectStorage.saveProjectToFile(nameBase);
  state.projectFileName = nameBase;
  ProjectStorage.markFileSaved();   // baseline = what is now on disk
}
async function openProjectFile(file) {
  try {
    const meta = await ProjectStorage.readProjectFile(file);  // decodes images/ -> assets
    ProjectStorage.applyProject(meta);
    gcAssets();                                               // frees assets of the replaced project
    History.clear(); History.checkpoint();
    refreshAll();
    requestAnimationFrame(() => zoomToFit());
    // The opened FILE becomes the current project: further Ctrl+S saves go into it.
    state.projectFileName = ProjectStorage.sanitizeFileNameBase(file.name.replace(/\.(ptrn|pattern|zip)$/i, "")) || "pattern";
    ProjectStorage.markFileSaved();
  } catch (err) { alert("Failed to open project: " + err.message); }
}
function newProject() {
  if (state.artboards.some(ab => ab.layers.length) && !confirm("Close the current project and start a new one?")) return;
  AssetManager.releaseAll();       // revokeObjectURL + bitmap.close() for every asset
  ProjectStorage.clearAutosave();
  state.artboards = [newArtboard()];
  state.activeArtboardId = state.artboards[0].id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null;
  History.clear(); History.checkpoint();
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  state.projectFileName = null;   // fresh project -> the next Ctrl+S opens the save dialog
  ProjectStorage.markFileSaved();
}

/* =====================================================================
   MODULE: SeamlessCanvasRenderer
   - draws layers onto <canvas> via ctx.drawImage(asset.bitmap, ...)
   - seamless tiling: a layer crossing a canvas edge is automatically
     duplicated from the opposite edge (overlap-tested 3x3 neighbourhood,
     typically <= 4 draws per boundary layer)
   - preview mode: fills the viewport with ctx.createPattern(mainCanvas,
     'repeat') — the tile is NOT re-rendered per-screen-tile
   - bakeTile(): renders one seamless tile at 1:1 for PNG export
   ===================================================================== */
const Renderer = (() => {
  const cv = dom.canvas, ctx = cv.getContext("2d");
  const pcv = dom.previewCanvas;
  let dpr = 1;

  function ensureBacking(canvas, w, h, scale) {
    const bw = Math.max(1, Math.round(w * scale)), bh = Math.max(1, Math.round(h * scale));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
  }

  /* Which shifted copies (dx, dy) of a rotated layer intersect the canvas. */
  function tilesForLayer(ab, layer) {
    const W = ab.canvasSize.width, H = ab.canvasSize.height;
    const r = degToRad(layer.rotation);
    const aw = (Math.abs(layer.width * Math.cos(r)) + Math.abs(layer.height * Math.sin(r))) / 2;
    const ah = (Math.abs(layer.width * Math.sin(r)) + Math.abs(layer.height * Math.cos(r))) / 2;
    const cx = layer.x + layer.width / 2, cy = layer.y + layer.height / 2;
    const out = [];
    for (const dx of [0, -W, W]) {
      for (const dy of [0, -H, H]) {
        const x0 = cx + dx - aw, x1 = cx + dx + aw, y0 = cy + dy - ah, y1 = cy + dy + ah;
        if (x1 > 0 && x0 < W && y1 > 0 && y0 < H) out.push([dx, dy]);
      }
    }
    return out;
  }

  function drawLayerOn(c, layer, asset, dx, dy) {
    const source = AssetManager.sourceOf(asset);
    if (!source) return;
    c.save();
    c.translate(layer.x + layer.width / 2 + dx, layer.y + layer.height / 2 + dy);
    c.rotate(degToRad(layer.rotation));
    c.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    c.globalAlpha = layer.opacity;
    try {
      // ONE path for bitmaps AND SVGs: drawn stretched to layer.width × layer.height,
      // so resizing along a single axis stretches the artwork exactly like a bitmap.
      c.drawImage(source, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
    } catch (err) { /* broken asset — skip silently */ }
    c.restore();
  }

  /* Main artboard canvas: backing store = canvasSize * dpr. */
  function renderMain(ab) {
    dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    ensureBacking(cv, ab.canvasSize.width, ab.canvasSize.height, dpr);
    cv.style.width = ab.canvasSize.width + "px";
    cv.style.height = ab.canvasSize.height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, ab.canvasSize.width, ab.canvasSize.height);
    // background = color * alpha (0% = fully transparent, checker shows through)
    const alpha = clamp((typeof ab.bgAlpha === "number" ? ab.bgAlpha : 100) / 100, 0, 1);
    cv.classList.toggle("bg-solid", alpha >= 1);
    cv.style.backgroundColor = alpha > 0 ? hexToRgba(ab.backgroundColor, alpha) : "#ffffff";
    if (alpha > 0) { ctx.fillStyle = hexToRgba(ab.backgroundColor, alpha); ctx.fillRect(0, 0, ab.canvasSize.width, ab.canvasSize.height); }
    for (const layer of ab.layers) {
      if (!layer.visible) continue;
      const asset = AssetManager.get(layer.assetId);
      if (!asset) continue;                    // pruned / missing asset — skip
      for (const [dx, dy] of tilesForLayer(ab, layer)) drawLayerOn(ctx, layer, asset, dx, dy);
    }
    updateDisplay(ab);
  }

  /* Below 50% zoom the browser's single-pass CSS downscale of #canvas turns
     fine detail into mush. #display-canvas takes over on screen: the backing
     is produced by PROGRESSIVE HALVING (each step <= 2x), which keeps edges
     clean. #canvas (full resolution) stays the tile source for the preview
     pattern and for export. */
  function updateDisplay(ab) {
    const dcv = dom.displayCanvas;
    if (!dcv) return;
    const active = ab.zoom < 0.5 && !ab.previewMode;
    cv.style.visibility = active ? "hidden" : "";
    dcv.style.display = active ? "block" : "none";
    if (!active) return;
    const W = ab.canvasSize.width, H = ab.canvasSize.height;
    const tw = Math.max(1, Math.round(W * ab.zoom * dpr)), th = Math.max(1, Math.round(H * ab.zoom * dpr));
    if (dcv.width !== tw || dcv.height !== th) { dcv.width = tw; dcv.height = th; }
    dcv.style.width = W + "px"; dcv.style.height = H + "px";
    const g = dcv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, tw, th);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    let src = cv, sw = cv.width, sh = cv.height;
    while (sw / 2 >= tw && sh / 2 >= th && sw > 2 && sh > 2) {
      const hw = Math.max(1, Math.floor(sw / 2)), hh = Math.max(1, Math.floor(sh / 2));
      if (!updateDisplay._tmp) updateDisplay._tmp = document.createElement("canvas");
      const t = updateDisplay._tmp;
      if (t.width !== hw || t.height !== hh) { t.width = hw; t.height = hh; }
      const tg = t.getContext("2d");
      tg.setTransform(1, 0, 0, 1, 0, 0);
      tg.imageSmoothingEnabled = true;
      tg.imageSmoothingQuality = "high";
      tg.clearRect(0, 0, hw, hh);
      tg.drawImage(src, 0, 0, sw, sh, 0, 0, hw, hh);
      src = t; sw = hw; sh = hh;
    }
    g.drawImage(src, 0, 0, sw, sh, 0, 0, tw, th);
  }

  /* Preview: viewport-sized canvas filled with createPattern(mainCanvas). */
  function renderPreview(ab) {
    const rect = dom.artboardArea.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    ensureBacking(pcv, rect.width, rect.height, dpr);
    const pc = pcv.getContext("2d");
    pc.setTransform(1, 0, 0, 1, 0, 0);
    pc.clearRect(0, 0, pcv.width, pcv.height);
    pc.scale(dpr, dpr);
    const pattern = pc.createPattern(cv, "repeat");
    if (pattern && pattern.setTransform) {
      // map pattern pixels (canvas backing = world * dpr) -> screen CSS px
      pattern.setTransform(new DOMMatrix([ab.zoom / dpr, 0, 0, ab.zoom / dpr, ab.pan.x, ab.pan.y]));
    }
    pc.fillStyle = pattern || "rgba(128,128,128,0.15)";
    pc.fillRect(0, 0, rect.width, rect.height);
  }

  /* One seamless tile at 1:1 — source of truth for export. */
  function bakeTile(ab) {
    const off = document.createElement("canvas");
    off.width = ab.canvasSize.width; off.height = ab.canvasSize.height;
    const c = off.getContext("2d");
    const alpha = clamp((typeof ab.bgAlpha === "number" ? ab.bgAlpha : 100) / 100, 0, 1);
    if (alpha > 0) {
      c.fillStyle = hexToRgba(ab.backgroundColor, alpha);
      c.fillRect(0, 0, off.width, off.height);
    }
    for (const layer of ab.layers) {
      if (!layer.visible) continue;
      const asset = AssetManager.get(layer.assetId);
      if (!asset) continue;
      for (const [dx, dy] of tilesForLayer(ab, layer)) drawLayerOn(c, layer, asset, dx, dy);
    }
    return off;
  }

  /* Export PNG: async, non-blocking toBlob + temporary blob: URL. */
  function exportPNG(ab) {
    bakeTile(ab).toBlob((blob) => {
      if (!blob) { alert("Export failed"); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "pattern-" + ab.canvasSize.width + "x" + ab.canvasSize.height + ".png";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, "image/png");
  }

  return { renderMain, renderPreview, bakeTile, exportPNG, tilesForLayer };
})();

/* =====================================================================
   MODULE: Scheduler — reactive rendering. No rAF loop runs permanently:
   a frame is requested only when state changes (needsRender flag).
   One frame = canvas redraw (if dirty) + preview pattern (if dirty)
   + one gizmo transform sync. 60 FPS guaranteed under continuous input.
   ===================================================================== */
const Scheduler = (() => {
  let raf = 0, canvasDirty = false, previewDirty = false, gizmoDirty = false, rulersDirty = false;
  function mark(flags = {}) {
    if (flags.canvas) canvasDirty = true;
    if (flags.preview) previewDirty = true;
    if (flags.gizmo) gizmoDirty = true;
    if (flags.rulers) rulersDirty = true;
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    raf = 0;
    const ab = getActiveArtboard();
    if (!ab) { canvasDirty = previewDirty = gizmoDirty = rulersDirty = false; return; }
    if (canvasDirty) {
      Renderer.renderMain(ab);
      if (ab.previewMode) previewDirty = true;   // pattern follows the tile
    }
    if (previewDirty && ab.previewMode) Renderer.renderPreview(ab);
    if (canvasDirty || previewDirty || gizmoDirty) { Gizmo.update(); Guides.update(); }
    if (canvasDirty || gizmoDirty || rulersDirty) Rulers.draw();
    canvasDirty = previewDirty = gizmoDirty = rulersDirty = false;
  }
  return { mark };
})();

/* ============================== WORLD / VIEW ============================== */
function updateWorldTransform() {
  const ab = getActiveArtboard(); if (!ab) return;
  dom.world.style.transform = "translate(" + ab.pan.x + "px," + ab.pan.y + "px) scale(" + ab.zoom + ")";
}
function setZoom(newZoom, centerX, centerY) {
  const ab = getActiveArtboard(); if (!ab) return;
  newZoom = clamp(newZoom, 0.05, 16);
  if (centerX === undefined) {
    const rect = dom.artboardArea.getBoundingClientRect();
    centerX = rect.width / 2; centerY = rect.height / 2;
  }
  const worldX = (centerX - ab.pan.x) / ab.zoom, worldY = (centerY - ab.pan.y) / ab.zoom;
  const wasDownsampled = ab.zoom < 0.5;
  ab.zoom = newZoom;
  ab.pan.x = centerX - worldX * newZoom; ab.pan.y = centerY - worldY * newZoom;
  updateWorldTransform();
  // display-canvas resolution follows the zoom — re-render when it is on screen
  Scheduler.mark({ preview: true, gizmo: true, canvas: newZoom < 0.5 || wasDownsampled });
  updateStatus();
}
function zoomToFit() {
  const ab = getActiveArtboard(); if (!ab) return;
  const rect = dom.artboardArea.getBoundingClientRect();
  const pad = 60;
  const sx = (rect.width - pad * 2) / ab.canvasSize.width, sy = (rect.height - pad * 2) / ab.canvasSize.height;
  const z = clamp(Math.min(sx, sy, 4), 0.05, 16);
  ab.zoom = z;
  ab.pan.x = (rect.width - ab.canvasSize.width * z) / 2;
  ab.pan.y = (rect.height - ab.canvasSize.height * z) / 2;
  updateWorldTransform();
  Scheduler.mark({ preview: true, gizmo: true });
  updateStatus();
}
/* Ctrl+1: exactly 100% zoom and the canvas centered in the viewport. */
function zoom100Centered() {
  const ab = getActiveArtboard(); if (!ab) return;
  const rect = dom.artboardArea.getBoundingClientRect();
  ab.zoom = 1;
  ab.pan.x = (rect.width - ab.canvasSize.width) / 2;
  ab.pan.y = (rect.height - ab.canvasSize.height) / 2;
  updateWorldTransform();
  Scheduler.mark({ preview: true, gizmo: true });
  updateStatus();
}
function setPan(x, y) {
  const ab = getActiveArtboard(); if (!ab) return;
  ab.pan.x = x; ab.pan.y = y;
  updateWorldTransform();
  Scheduler.mark({ preview: true, gizmo: true });   // guides + gizmo follow the pan too
}

/* =====================================================================
   MODULE: Rulers — top and left measurement strips, canvas-drawn.
   Adaptive label step (1/2/5×10^k) keeps >= ~40 screen px between labels.
   Redrawn only on pan/zoom/resize/settings change (via Scheduler).
   Dragging OUT of a ruler creates a guide (see interactions).
   ===================================================================== */
const Rulers = (() => {
  const RS = 20;                      // ruler thickness in screen px
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2);

  function stepFor(zoom) {
    const min = 40 / zoom;            // min world distance between labels
    for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000]) {
      if (s >= min) return s;
    }
    return 10000;
  }

  function setup(c, w, h) {
    const bw = Math.max(1, Math.round(w * dpr)), bh = Math.max(1, Math.round(h * dpr));
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    c.style.width = w + "px"; c.style.height = h + "px";
  }

  function drawStrip(c, w, h, axis, ab, colors) {
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const z = ab.zoom, pan = axis === "x" ? ab.pan.x : ab.pan.y;
    const len = axis === "x" ? w : h;
    // The strip is offset by RS from the artboard corner (the corner square
    // sits at 0,0), so a world point v lives at pan + v*z - RS INSIDE the
    // strip. Without the -RS every tick sat 20px away from the canvas origin.
    const worldStart = (RS - pan) / z, worldEnd = worldStart + len / z;
    const step = stepFor(z);
    const minor = step / 5;
    g.fillStyle = colors.text; g.strokeStyle = colors.tick;
    g.lineWidth = 1;
    g.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
    const firstMinor = Math.floor(worldStart / minor) * minor;
    for (let v = firstMinor; v <= worldEnd + minor; v += minor) {
      const p = pan + v * z - RS;             // strip-local screen px
      if (p < -1 || p > len + 1) continue;
      const isMajor = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      const isZero = Math.abs(v) < 1e-6;
      g.strokeStyle = isZero ? colors.accent : (isMajor ? colors.tickStrong : colors.tick);
      g.beginPath();
      if (axis === "x") { g.moveTo(p + 0.5, h); g.lineTo(p + 0.5, h - (isMajor ? 9 : 4)); }
      else { g.moveTo(w, p + 0.5); g.lineTo(w - (isMajor ? 9 : 4), p + 0.5); }
      g.stroke();
      if (isMajor) {
        g.fillStyle = isZero ? colors.accent : colors.text;
        const label = String(Math.round(v));
        if (axis === "x") { g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(label, p, 10); }
        else {
          g.save();
          g.translate(10, p - 2); g.rotate(-Math.PI / 2);
          g.textAlign = "center"; g.textBaseline = "alphabetic";
          g.fillText(label, 0, 0);
          g.restore();
        }
      }
    }
  }

  function draw() {
    const ab = getActiveArtboard(); if (!ab) return;
    const show = !!(state.view.rulers && !ab.previewMode);
    [dom.rulerTop, dom.rulerLeft, dom.rulerCorner].forEach(el => { el.style.display = show ? "block" : "none"; });
    if (!show) return;
    const rect = dom.artboardArea.getBoundingClientRect();
    const cs = getComputedStyle(dom.artboardArea);
    const colors = {
      text: cs.getPropertyValue("--text-muted").trim() || "#888",
      tick: cs.getPropertyValue("--border-strong").trim() || "#555",
      tickStrong: cs.getPropertyValue("--text-faint").trim() || "#777",
      accent: cs.getPropertyValue("--accent").trim() || "#0d99ff",
    };
    const tw = Math.max(0, rect.width - RS), th = Math.max(0, rect.height - RS);
    setup(dom.rulerTop, tw, RS);
    setup(dom.rulerLeft, RS, th);
    drawStrip(dom.rulerTop, tw, RS, "x", ab, colors);
    drawStrip(dom.rulerLeft, RS, th, "y", ab, colors);
  }

  return { draw, thickness: RS };
})();

/* =====================================================================
   MODULE: Guides — user reference lines (Photoshop-style).
   - stored per artboard: ab.guides = [{ id, type: "h"|"v", pos }]
   - DOM divs are cached by guide id; positions are updated every frame
     (screen px, like the gizmo), full rebuild only on list change
   - selection is state.selectedGuideId; Del removes the selected guide
   ===================================================================== */
const Guides = (() => {
  let items = [];                    // [{ id, el }]
  let previewEl = null;              // ghost line while dragging out of a ruler

  function sync() {                  // full rebuild — call on list changes
    const ab = getActiveArtboard(); if (!ab) return;
    const cont = dom.guidesEl;
    cont.textContent = "";
    items = (ab.guides || []).map(g => {
      const el = document.createElement("div");
      el.className = "guide " + g.type;
      el.dataset.id = g.id;
      cont.appendChild(el);
      return { id: g.id, el };
    });
    updateSelection();
    update();
  }

  function update() {                // cheap per-frame position sync
    const ab = getActiveArtboard(); if (!ab) return;
    dom.guidesEl.style.display = ab.previewMode ? "none" : "";
    for (const it of items) {
      const g = ab.guides.find(x => x.id === it.id); if (!g) continue;
      if (g.type === "h") {
        it.el.style.top = (ab.pan.y + g.pos * ab.zoom) + "px";
        it.el.style.left = ""; it.el.style.right = "";
      } else {
        it.el.style.left = (ab.pan.x + g.pos * ab.zoom) + "px";
        it.el.style.top = ""; it.el.style.bottom = "";
      }
    }
  }

  function updateSelection() {
    for (const it of items) it.el.classList.toggle("selected", it.id === state.selectedGuideId);
  }

  function showPreview(type, pos) {
    if (!previewEl) {
      previewEl = document.createElement("div");
      previewEl.className = "guide";
      dom.guidesEl.appendChild(previewEl);
    }
    previewEl.className = "guide " + type + " dragging";
    const ab = getActiveArtboard(); if (!ab) return;
    if (type === "h") previewEl.style.top = (ab.pan.y + pos * ab.zoom) + "px";
    else previewEl.style.left = (ab.pan.x + pos * ab.zoom) + "px";
  }
  function hidePreview() { if (previewEl) { previewEl.remove(); previewEl = null; } }

  return { sync, update, updateSelection, showPreview, hidePreview };
})();

/* =====================================================================
   MODULE: TransformGizmo — ONE HTML overlay for ALL layers.
   Lives directly in #artboard-area and is positioned in SCREEN pixels
   (pan + world*zoom), so border thickness, handle size and corner
   rounding are identical at every zoom level. Handles are static CSS;
   per frame only left/top/width/height/rotate are written.
   ===================================================================== */
const Gizmo = (() => {
  const root = dom.gizmo;
  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  /* Handle direction from the frame center, in SCREEN degrees (y axis down).
     Used for the per-handle CSS cursor, rotated together with the layer. */
  const HDIR_ANGLE = { nw: -135, n: -90, ne: -45, e: 0, se: 45, s: 90, sw: 135, w: 180 };
  const CURSORS = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];

  function ensureDom() {
    if (root._built) return;
    root._box = document.createElement("div");
    root._box.className = "gz-box";
    root.appendChild(root._box);
    root._handles = {};
    HANDLES.forEach((name) => {
      const el = document.createElement("div");
      el.className = "gz-handle"; el.dataset.h = name;
      root.appendChild(el); root._handles[name] = el;
    });
    root._built = true;
  }

  /* Model-space frame of the current selection: { x, y, w, h, rot }. */
  function frameGeometry() {
    const sel = getTransformableLayers();   // same filter as update(): locked layers never frame
    if (!sel.length) return null;
    if (sel.length === 1) { const l = sel[0]; return { x: l.x, y: l.y, w: l.width, h: l.height, rot: l.rotation }; }
    const it = state.interaction;
    if (it && it.type === "rotate" && it.isGroup) {
      const b = it.groupBox;
      return { x: b.cx - b.w / 2, y: b.cy - b.h / 2, w: b.w, h: b.h, rot: it.groupRotation || 0 };
    }
    const gb = getGroupBox();
    return gb ? { x: gb.cx - gb.w / 2, y: gb.cy - gb.h / 2, w: gb.w, h: gb.h, rot: gb.rot } : null;
  }

  function update() {
    const ab = getActiveArtboard();
    const sel = getTransformableLayers();   // locked layers get no frame/handles
    const show = !!ab && sel.length > 0 && !(ab.previewMode && !state.previewEditable);
    if (!show) { root.classList.add("hidden"); return; }
    root.classList.remove("hidden");
    ensureDom();
    const isMulti = sel.length > 1;
    root.classList.toggle("multi", isMulti);
    const f = frameGeometry();
    // Single source of truth: model -> screen px -> one transform write per frame.
    root.style.left = (ab.pan.x + f.x * ab.zoom) + "px";
    root.style.top = (ab.pan.y + f.y * ab.zoom) + "px";
    root.style.width = (f.w * ab.zoom) + "px";
    root.style.height = (f.h * ab.zoom) + "px";
    root.style.transform = "rotate(" + f.rot + "deg)";
    // Handle cursors follow the frame rotation (nwse/nesw/ns/ew snapped to 45°)
    for (const name of HANDLES) {
      const a = (((HDIR_ANGLE[name] + f.rot) % 180) + 180) % 180;
      root._handles[name].style.cursor = CURSORS[Math.round(a / 45) % 4];
    }
  }

  return { update, frameGeometry };
})();

/* ============================== HIT TESTING ============================== */
/* Point-in-rotated-rect test across the tiled copies: returns the tile
   offset [dx, dy] of the copy under the point, or null. */
function hitTestLayer(worldX, worldY, ab, layer) {
  const cx = layer.x + layer.width / 2, cy = layer.y + layer.height / 2;
  const r = degToRad(layer.rotation), cos = Math.cos(r), sin = Math.sin(r);
  for (const [dx, dy] of Renderer.tilesForLayer(ab, layer)) {
    const px = worldX - (cx + dx), py = worldY - (cy + dy);
    const lx = px * cos + py * sin, ly = -px * sin + py * cos;
    if (Math.abs(lx) <= layer.width / 2 && Math.abs(ly) <= layer.height / 2) return [dx, dy];
  }
  return null;
}
/* Reverse pass: topmost layer first (end of array = top z-order).
   Returns { layer, dx, dy } — which tiled copy was actually clicked.
   Only points ON the canvas are hit-testable: outside it tiled copies are
   clipped away by the canvas backing store and simply do not exist. */
function pickLayerAt(world) {
  const ab = getActiveArtboard(); if (!ab) return null;
  if (world.x < 0 || world.y < 0 || world.x > ab.canvasSize.width || world.y > ab.canvasSize.height) return null;
  for (let i = ab.layers.length - 1; i >= 0; i--) {
    const l = ab.layers[i];
    if (!l.visible) continue;
    if (l.locked) continue;               // click falls THROUGH a locked layer
    if (!AssetManager.get(l.assetId)) continue;
    const t = hitTestLayer(world.x, world.y, ab, l);
    if (t) return { layer: l, dx: t[0], dy: t[1] };
  }
  return null;
}
function rectIntersects(rx, ry, rw, rh, mx, my, mw, mh) {
  return !(rx + rw < mx || rx > mx + mw || ry + rh < my || ry > my + mh);
}

/* ============================== SNAP TO GRID / AXES / GUIDES ============================== */
/* Snapping is active if EITHER grid snapping or guide snapping is enabled
   (Alt always suppresses both). Each source contributes its own candidates. */
function snapActive(e) { return (state.grid.snapEnabled || state.guides.snapEnabled) && !(e && e.altKey); }
function snapStep() { return { x: state.grid.sizeW, y: state.grid.sizeH }; }

/* Snap candidates along an axis: canvas edges + center (grid snapping)
   and/or user guides (guide snapping) — each source only when enabled. */
function snapCandidates(axis, ab) {
  const cands = [];
  if (state.grid.snapEnabled) {
    const W = ab.canvasSize.width, H = ab.canvasSize.height;
    cands.push(...(axis === "x" ? [0, W / 2, W] : [0, H / 2, H]));
  }
  if (state.guides.snapEnabled) {
    for (const g of ab.guides || []) {
      if ((axis === "x" && g.type === "v") || (axis === "y" && g.type === "h")) cands.push(g.pos);
    }
  }
  return cands;
}

/* Snap for MOVING a selection. CRITICAL: `box` must be the AABB of the
   START positions (captured on pointerdown), never of the current ones —
   snapping an already-snapped box accumulates shifts and makes the
   selection jitter back and forth. */
function computeMoveSnap(box, dx, dy, e) {
  const guides = [];
  if (!snapActive(e)) return { dx, dy, guides };
  const ab = getActiveArtboard(); if (!ab) return { dx, dy, guides };
  const step = snapStep();
  const useGrid = state.grid.snapEnabled;
  const threshold = 8 / Math.max(ab.zoom, 0.001);
  const axisSnap = (ref, d, stepV, cands) => {
    const moved = ref + d;
    let gDist = Infinity, g = moved;
    if (useGrid) { g = Math.round(moved / stepV) * stepV; gDist = Math.abs(moved - g); }
    let aPos = null, aDist = Infinity;
    cands.forEach(c => { const dist = Math.abs(moved - c); if (dist < aDist) { aDist = dist; aPos = c; } });
    if (gDist <= threshold && (aDist > threshold || gDist <= aDist)) return { shift: g - moved, pos: g };
    if (aDist <= threshold) return { shift: aPos - moved, pos: aPos };
    return null;
  };
  const xs = [box.x, box.x + box.width / 2, box.x + box.width]
    .map(ref => axisSnap(ref, dx, step.x, snapCandidates("x", ab))).filter(Boolean);
  const ys = [box.y, box.y + box.height / 2, box.y + box.height]
    .map(ref => axisSnap(ref, dy, step.y, snapCandidates("y", ab))).filter(Boolean);
  if (xs.length) { const best = xs.reduce((a, b) => Math.abs(b.shift) < Math.abs(a.shift) ? b : a); dx += best.shift; guides.push({ type: "v", pos: best.pos }); }
  if (ys.length) { const best = ys.reduce((a, b) => Math.abs(b.shift) < Math.abs(a.shift) ? b : a); dy += best.shift; guides.push({ type: "h", pos: best.pos }); }
  return { dx, dy, guides };
}
function snapCoord(value, axis, e) {
  if (!snapActive(e)) return { value, guide: null };
  const ab = getActiveArtboard(); if (!ab) return { value, guide: null };
  let gDist = Infinity, g = value;
  if (state.grid.snapEnabled) {
    const step = snapStep()[axis];
    g = Math.round(value / step) * step;
    gDist = Math.abs(value - g);
  }
  const cands = snapCandidates(axis, ab);
  let aPos = null, aDist = Infinity;
  cands.forEach(c => { const d = Math.abs(value - c); if (d < aDist) { aDist = d; aPos = c; } });
  const threshold = 8 / Math.max(ab.zoom, 0.001);
  if (aDist <= threshold && aDist <= gDist) return { value: aPos, guide: aPos };
  if (gDist <= threshold) return { value: g, guide: g };
  return { value, guide: null };
}
function showSnapGuides(guides) {
  const ab = getActiveArtboard();
  const gv = guides && guides.find(g => g.type === "v");
  const gh = guides && guides.find(g => g.type === "h");
  if (gv && ab) { dom.snapGuideV.style.display = "block"; dom.snapGuideV.style.left = (ab.pan.x + gv.pos * ab.zoom) + "px"; }
  else dom.snapGuideV.style.display = "none";
  if (gh && ab) { dom.snapGuideH.style.display = "block"; dom.snapGuideH.style.top = (ab.pan.y + gh.pos * ab.zoom) + "px"; }
  else dom.snapGuideH.style.display = "none";
}

/* ============================== GROUP BOX ==============================
   Multi-selection transform frame: a rectangle { key, cx, cy, w, h, rot }.
   Unlike a plain AABB it REMEMBERS ITS ROTATION: after turning the frame
   with the rotate handle it stays rotated (also after deselect/select),
   and side-handle resizing follows the frame's OWN axes, not the screen's.
   Rebuilt as a plain AABB (rot=0) whenever the selection set changes. */
function groupKeyOf(ids) { return ids.slice().sort().join(","); }
/* Locked layers never join a transform: everything below filters them out,
   so the gizmo, move/resize/rotate gestures and group box all agree. */
function getTransformableLayers() { return getSelectedLayers().filter(l => !l.locked); }
function getGroupBox() {
  const sel = getTransformableLayers();
  if (sel.length < 2) { state.groupBox = null; return null; }
  const key = groupKeyOf(sel.map(l => l.id));
  const prev = state.groupBox && state.groupBox.key === key ? state.groupBox : null;
  // A ROTATED frame is a remembered box (it must keep its own w/h/rot).
  // A CTRL-SPREAD frame too: the layers don't fill it edge-to-edge (only the
  // gaps scale), so an AABB rebuild would shrink it onto the layers.
  // An unrotated one is simply the CURRENT AABB of the layers — rebuilt from
  // the model every time, so moves, undo, nudge and reset can never leave
  // a stale cached frame behind.
  if (prev && (prev.rot !== 0 || prev.spread)) return prev;
  const aabb = getGroupAABB(sel);
  const gb = { key, cx: aabb.x + aabb.width / 2, cy: aabb.y + aabb.height / 2, w: aabb.width, h: aabb.height, rot: 0 };
  state.groupBox = gb;
  return gb;
}

/* ============================== INTERACTIONS ============================== */
function angleFromCenter(e, ab, wx, wy) {
  const rect = dom.artboardArea.getBoundingClientRect();
  return Math.atan2(e.clientY - rect.top - ab.pan.y - wy * ab.zoom, e.clientX - rect.left - ab.pan.x - wx * ab.zoom);
}

function startHandleInteraction(e, hName) {
  const sel = getTransformableLayers(); if (!sel.length) return;   // locked: no resize/rotate
  e.preventDefault(); e.stopPropagation();
  const ab = getActiveArtboard();
  if (hName === "rot") {
    if (sel.length === 1) {
      const layer = sel[0];
      state.interaction = {
        type: "rotate", checkpointed: false, layerId: layer.id,
        startRotation: layer.rotation,
        centerX: layer.x + layer.width / 2, centerY: layer.y + layer.height / 2,
        startAngle: angleFromCenter(e, ab, layer.x + layer.width / 2, layer.y + layer.height / 2),
      };
    } else {
      const gb = getGroupBox();
      const gc = { x: gb.cx, y: gb.cy };
      state.interaction = {
        type: "rotate", isGroup: true, checkpointed: false,
        groupCenter: gc, groupBox: { ...gb }, groupRotation: gb.rot, startGroupRot: gb.rot,
        layerIds: sel.map(l => l.id),
        startCenters: sel.map(l => ({ x: l.x + l.width / 2, y: l.y + l.height / 2 })),
        startRotations: sel.map(l => l.rotation),
        startAngle: angleFromCenter(e, ab, gc.x, gc.y),
      };
    }
  } else {
    if (sel.length === 1) {
      const layer = sel[0];
      state.interaction = { type: "resize", checkpointed: false, handle: hName, layerId: layer.id, layerStart: { ...layer } };
    } else {
      const gb = getGroupBox();
      state.interaction = {
        type: "resize", isGroup: true, checkpointed: false, handle: hName,
        groupStart: { ...gb },   // { key, cx, cy, w, h, rot } — rot-aware group resizing
        layerStarts: sel.map(l => ({ id: l.id, x: l.x, y: l.y, width: l.width, height: l.height, rotation: l.rotation, flipH: l.flipH, flipV: l.flipV })),
      };
    }
  }
}

/* ============================== ROTATE GESTURE ==============================
   No dedicated rotate handle anymore (Figma/Photoshop style): hovering just
   OUTSIDE a corner handle of the frame shows a CURVED-ARROW cursor, oriented
   along the outer radius (it follows the frame's rotation AND the corner).
   Pressing there starts a rotation around the frame center. */
function gizmoCornersScreen() {
  const ab = getActiveArtboard(); if (!ab) return null;
  if (ab.previewMode && !state.previewEditable) return null;
  const f = Gizmo.frameGeometry(); if (!f) return null;
  const rad = degToRad(f.rot), cos = Math.cos(rad), sin = Math.sin(rad);
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  return [
    { key: "nw", lx: -f.w / 2, ly: -f.h / 2 }, { key: "ne", lx: f.w / 2, ly: -f.h / 2 },
    { key: "se", lx: f.w / 2, ly: f.h / 2 }, { key: "sw", lx: -f.w / 2, ly: f.h / 2 },
  ].map(c => {
    const wx = cx + c.lx * cos - c.ly * sin, wy = cy + c.lx * sin + c.ly * cos;
    return {
      key: c.key,
      sx: ab.pan.x + wx * ab.zoom, sy: ab.pan.y + wy * ab.zoom,
      outDeg: radToDeg(Math.atan2(c.ly, c.lx)) + f.rot,   // outward direction on screen
    };
  });
}
/* Curved-arrow cursor (half arc + arrowhead), rotated so the arc's outer
   side always faces the corner. Quantized to 15° and cached. */
const ROT_CURSORS = new Map();
function rotateCursorFor(deg) {
  const q = Math.round((((deg + 90) % 360) + 360) % 360 / 15) * 15 % 360;
  if (ROT_CURSORS.has(q)) return ROT_CURSORS.get(q);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    '<g transform="rotate(' + q + ' 12 12)" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M4 13 A8 8 0 0 1 20 13" stroke="#ffffff" stroke-width="4.6"/>' +
    '<path d="M4 13 A8 8 0 0 1 20 13" stroke="#1a1a1a" stroke-width="2.2"/>' +
    '<path d="M17.8 13.4 L20 16.2 L22.2 13.4" stroke="#ffffff" stroke-width="4.2"/>' +
    '<path d="M17.8 13.4 L20 16.2 L22.2 13.4" stroke="#1a1a1a" stroke-width="1.9"/>' +
    '</g></svg>';
  const url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") 12 12, crosshair';
  ROT_CURSORS.set(q, url);
  return url;
}
const ROTATE_ZONE = 26;               // px around a corner handle
let rotHoverOn = false;
function updateRotateHover(e) {
  const ab = getActiveArtboard();
  if (state.spaceDown || !ab || (ab.previewMode && !state.previewEditable)) { clearRotateCursor(); return; }
  const rect = dom.artboardArea.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  let best = null, bestD = ROTATE_ZONE;
  for (const c of gizmoCornersScreen() || []) {
    const d = Math.hypot(c.sx - mx, c.sy - my);
    if (d < bestD) { bestD = d; best = c; }
  }
  if (best) { dom.artboardArea.style.cursor = rotateCursorFor(best.outDeg); rotHoverOn = true; }
  else clearRotateCursor();
}
function clearRotateCursor() {
  if (!rotHoverOn) return;
  dom.artboardArea.style.cursor = ""; rotHoverOn = false;
}
/* Is the event inside the rotate zone of a frame corner? */
function inRotateZone(e) {
  if (state.spaceDown) return false;
  const ab = getActiveArtboard(); if (!ab) return false;
  if (ab.previewMode && !state.previewEditable) return false;
  const rect = dom.artboardArea.getBoundingClientRect();
  const mx = e.clientX - rect.left, my = e.clientY - rect.top;
  for (const c of gizmoCornersScreen() || []) {
    if (Math.hypot(c.sx - mx, c.sy - my) < ROTATE_ZONE) return true;
  }
  return false;
}

function onPointerDown(e) {
  if (e.button === 2) return;
  const ab = getActiveArtboard(); if (!ab) return;
  closeAllPopovers();
  if (e.target.closest("#zoom-controls")) return;   // let zoom buttons work
  // Dragging OUT of a ruler creates a new guide (Photoshop-style).
  if (!state.spaceDown && !ab.previewMode && (e.target === dom.rulerTop || e.target === dom.rulerLeft)) {
    startGuideNew(e, e.target === dom.rulerTop ? "h" : "v");
    return;
  }
  const handleEl = e.target.closest(".gz-handle");
  if (handleEl && handleEl.dataset.h) { startHandleInteraction(e, handleEl.dataset.h); return; }
  // Clicking an existing guide selects it for dragging (Del removes it).
  const gEl = e.target.closest(".guide");
  if (gEl && gEl.dataset.id && !state.spaceDown && !ab.previewMode) { startGuideMove(gEl.dataset.id, e); return; }
  // Rotate gesture: press just OUTSIDE a frame corner (curved-arrow cursor zone)
  if (inRotateZone(e)) { startHandleInteraction(e, "rot"); return; }
  if (state.selectedGuideId) { state.selectedGuideId = null; Guides.updateSelection(); updateToolbar(); }
  if (state.spaceDown || e.button === 1) { startPan(e); return; }
  if (ab.previewMode && !state.previewEditable) return;
  const world = getMouseWorld(e);
  const pick = pickLayerAt(world);
  if (pick) {
    const hit = pick.layer;
    // The clicked TILED COPY becomes the primary (main) position of the layer
    // ON THE FIRST CLICK — no second click needed. Tiling is periodic, so
    // shifting x/y by whole canvas sizes changes nothing visually, but the
    // gizmo and all interactions now live on the copy the user sees.
    if (pick.dx !== 0 || pick.dy !== 0) {
      hit.x += pick.dx; hit.y += pick.dy;   // tile offsets are already in world px
      Scheduler.mark({ canvas: true });
      Gizmo.update();                       // frame appears on the clicked copy immediately
    }
    if (e.shiftKey) selectLayer(hit.id, { range: true });
    else if (e.ctrlKey || e.metaKey) selectLayer(hit.id, { additive: true });
    else if (!state.selectedLayerIds.includes(hit.id)) selectLayer(hit.id);
    const starts = {};
    state.selectedLayerIds.forEach(id => {
      const l = getLayer(id);
      if (l && !l.locked) starts[id] = { x: l.x, y: l.y, width: l.width, height: l.height, rotation: l.rotation };   // locked layers stay put
    });
    // startBox = AABB of START geometries — the stable snap base (no jitter).
    state.interaction = {
      type: "move", checkpointed: false, startWorld: world, layerStarts: starts,
      startBox: getGroupAABB(Object.values(starts)),
      gbStart: state.groupBox ? { cx: state.groupBox.cx, cy: state.groupBox.cy } : null,   // rotated-frame move base
      altClonePending: e.altKey, cloned: false,
    };
  } else {
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) selectLayer(null);
    state.interaction = {
      type: "marquee", checkpointed: false, startWorld: world, currentWorld: world,
      additive: e.shiftKey || e.ctrlKey || e.metaKey, baseSelection: [...state.selectedLayerIds],
    };
    updateMarquee();
  }
}
function startPan(e) {
  e.preventDefault();
  const ab = getActiveArtboard(); if (!ab) return;
  state.interaction = { type: "pan", startClient: { x: e.clientX, y: e.clientY }, startPan: { ...ab.pan } };
  dom.artboardArea.classList.add("active");
}

/* --- Guide interactions --- */
function startGuideNew(e, type) {
  e.preventDefault();
  state.interaction = { type: "guide-new", guideType: type, pos: null, moved: false };
}
function startGuideMove(id, e) {
  e.preventDefault();
  const ab = getActiveArtboard(); if (!ab) return;
  const g = (ab.guides || []).find(x => x.id === id); if (!g) return;
  // Selecting a guide DROPS the layer selection — only one selection at a time.
  if (state.selectedLayerIds.length) { state.selectedLayerIds = []; state.lastClickedLayerId = null; renderAfterSelectionChange(); }
  state.selectedGuideId = id;
  Guides.updateSelection();
  updateToolbar();
  state.interaction = {
    type: "guide-move", guideId: id, gType: g.type, startPos: g.pos,
    startWorld: getMouseWorld(e), checkpointed: false,
  };
}
/* Guides snap to the GRID while being dragged (when grid snapping is on). */
function guideSnapPos(pos, type, e) {
  if (!state.grid.snapEnabled || (e && e.altKey)) return pos;
  const ab = getActiveArtboard(); if (!ab) return pos;
  const step = type === "h" ? state.grid.sizeH : state.grid.sizeW;
  return Math.round(pos / step) * step;
}
function deleteGuide(id) {
  const ab = getActiveArtboard(); if (!ab || !id) return;
  const g = (ab.guides || []).find(x => x.id === id); if (!g) return;
  History.checkpoint();
  ab.guides = ab.guides.filter(x => x.id !== id);
  if (state.selectedGuideId === id) state.selectedGuideId = null;
  Guides.sync();
  ProjectStorage.scheduleAutosave();
}

/* Screen-space marquee rect (lives in #artboard-area). */
function updateMarquee() {
  const it = state.interaction;
  if (!it || it.type !== "marquee") { dom.marquee.style.display = "none"; return; }
  const ab = getActiveArtboard(); if (!ab) return;
  const x1 = Math.min(it.startWorld.x, it.currentWorld.x), y1 = Math.min(it.startWorld.y, it.currentWorld.y);
  const w = Math.abs(it.currentWorld.x - it.startWorld.x), h = Math.abs(it.currentWorld.y - it.startWorld.y);
  dom.marquee.style.display = "block";
  dom.marquee.style.left = (ab.pan.x + x1 * ab.zoom) + "px";
  dom.marquee.style.top = (ab.pan.y + y1 * ab.zoom) + "px";
  dom.marquee.style.width = (w * ab.zoom) + "px";
  dom.marquee.style.height = (h * ab.zoom) + "px";
}

function onPointerMove(e) {
  if (!state.interaction) {
    dom.artboardArea.classList.toggle("panning", state.spaceDown);
    updateRotateHover(e);      // curved-arrow cursor near the frame corners
    return;
  }
  dom.artboardArea.classList.remove("panning");
  clearRotateCursor();
  const it = state.interaction;
  const ab = getActiveArtboard();
  if (!ab) { state.interaction = null; return; }
  switch (it.type) {
    case "pan":
      setPan(it.startPan.x + (e.clientX - it.startClient.x), it.startPan.y + (e.clientY - it.startClient.y));
      return;
    case "guide-new": {
      // Ghost line follows the cursor out of the ruler; snaps to the grid.
      const w = getMouseWorld(e);
      const pos = guideSnapPos(it.guideType === "h" ? w.y : w.x, it.guideType, e);
      it.pos = pos;
      it.moved = true;
      Guides.showPreview(it.guideType, pos);
      return;
    }
    case "guide-move": {
      const g = (ab.guides || []).find(x => x.id === it.guideId); if (!g) return;
      const w = getMouseWorld(e);
      const raw = it.startPos + ((it.gType === "h" ? w.y : w.x) - (it.gType === "h" ? it.startWorld.y : it.startWorld.x));
      const pos = guideSnapPos(raw, it.gType, e);
      if (pos !== g.pos) {
        checkpointOnce(it);
        g.pos = pos;
        Guides.update();
      }
      return;
    }
    case "marquee": {
      it.currentWorld = getMouseWorld(e);
      updateMarquee();
      const rx = Math.min(it.startWorld.x, it.currentWorld.x), ry = Math.min(it.startWorld.y, it.currentWorld.y);
      const rw = Math.abs(it.currentWorld.x - it.startWorld.x), rh = Math.abs(it.currentWorld.y - it.startWorld.y);
      if (rw < 2 && rh < 2) return;
      const hitIds = [];
      for (const l of ab.layers) {
        if (!l.visible || l.locked) continue;   // marquee never captures locked layers
        let hit = false;
        for (const [dx, dy] of Renderer.tilesForLayer(ab, l)) {
          if (rectIntersects(l.x + dx, l.y + dy, l.width, l.height, rx, ry, rw, rh)) { hit = true; break; }
        }
        if (hit) hitIds.push(l.id);
      }
      if (it.additive) { const set = new Set([...it.baseSelection, ...hitIds]); state.selectedLayerIds = Array.from(set); }
      else state.selectedLayerIds = hitIds;
      state.lastClickedLayerId = state.selectedLayerIds[state.selectedLayerIds.length - 1] || null;
      Gizmo.update(); renderLayersPanel(); updateStatus();
      return;
    }
    case "move": {
      const w = getMouseWorld(e);
      let dx = w.x - it.startWorld.x, dy = w.y - it.startWorld.y;
      if (it.altClonePending && !it.cloned && (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)) {
        History.checkpoint();
        const newStarts = {}; const cloneIds = [];
        state.selectedLayerIds.forEach(sid => {
          const l = getLayer(sid); if (!l) return;
          const copy = { ...l, id: uid("layer"), name: l.name + " copy" };   // shared assetId
          ab.layers.push(copy);
          cloneIds.push(copy.id);
          newStarts[copy.id] = { x: copy.x, y: copy.y, width: copy.width, height: copy.height, rotation: copy.rotation };
        });
        state.selectedLayerIds = cloneIds;
        it.layerStarts = newStarts;
        it.cloned = true;
        renderLayersPanel();
      }
      if (dx !== 0 || dy !== 0) checkpointOnce(it);
      let guides = [];
      if (snapActive(e) && (dx !== 0 || dy !== 0)) {
        // Snap base = START box (captured on pointerdown) — never the current,
        // already-snapped one: that accumulation is what made dragging jitter.
        const res = computeMoveSnap(it.startBox, dx, dy, e);
        dx = res.dx; dy = res.dy; guides = res.guides;
      }
      showSnapGuides(guides);
      // Mutate the model, then ONE rAF syncs the HTML frame + the canvas.
      state.selectedLayerIds.forEach(id => {
        const start = it.layerStarts[id], l = getLayer(id);
        if (start && l) { l.x = start.x + dx; l.y = start.y + dy; }
      });
      // A ROTATED group frame is a remembered box: move it by the FULL drag
      // delta, ABSOLUTE from the drag start. Same for a CTRL-SPREAD frame
      // (rot === 0 but remembered: the layers don't fill it edge-to-edge, so
      // an AABB rebuild would snap it onto the layers). A plain rot === 0
      // frame needs no help — getGroupBox rebuilds it from the layers.
      const gb = state.groupBox;
      if (gb && (gb.rot !== 0 || gb.spread) && it.gbStart && gb.key === groupKeyOf(getTransformableLayers().map(l => l.id))) {
        gb.cx = it.gbStart.cx + dx;
        gb.cy = it.gbStart.cy + dy;
      }
      Scheduler.mark({ canvas: true });
      return;
    }
    case "resize":
      if (it.isGroup) groupResize(e, it);
      else {
        const layer = getLayer(it.layerId); if (!layer) return;
        checkpointOnce(it);
        resizeLayer(layer, it.handle, getMouseWorld(e), e.shiftKey, it.layerStart, e);
      }
      return;
    case "rotate":
      if (it.isGroup) groupRotate(e, it);
      else {
        const layer = getLayer(it.layerId); if (!layer) return;
        checkpointOnce(it);
        const rect = dom.artboardArea.getBoundingClientRect();
        const cxScreen = rect.left + ab.pan.x + it.centerX * ab.zoom;
        const cyScreen = rect.top + ab.pan.y + it.centerY * ab.zoom;
        const angle = Math.atan2(e.clientY - cyScreen, e.clientX - cxScreen);
        let deg = radToDeg(angle - it.startAngle) + it.startRotation;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        layer.rotation = normalizeAngle(deg);
        Scheduler.mark({ canvas: true });
      }
      return;
  }
}

function resizeLayer(layer, handle, mouseWorld, proportional, start, e) {
  const r = degToRad(start.rotation);
  const cos = Math.cos(r), sin = Math.sin(r);
  const w0 = start.width, h0 = start.height;
  const cx0 = start.x + w0 / 2, cy0 = start.y + h0 / 2;
  // ALT: resize symmetrically FROM THE CENTER — both edges move, center stays.
  // t < 0 means the mouse went PAST the center: the layer keeps growing THROUGH
  // it, mirrored (flip flips).
  if (e && e.altKey) {
    const dcx = mouseWorld.x - cx0, dcy = mouseWorld.y - cy0;
    const lcx = dcx * cos + dcy * sin, lcy = -dcx * sin + dcy * cos;
    let newW = w0, newH = h0, signX = 1, signY = 1;
    if (handle.includes("e")) { const t = 2 * lcx;  signX = t >= 0 ? 1 : -1; newW = Math.max(1, Math.abs(t)); }
    else if (handle.includes("w")) { const t = -2 * lcx; signX = t >= 0 ? 1 : -1; newW = Math.max(1, Math.abs(t)); }
    if (handle.includes("s")) { const t = 2 * lcy;  signY = t >= 0 ? 1 : -1; newH = Math.max(1, Math.abs(t)); }
    else if (handle.includes("n")) { const t = -2 * lcy; signY = t >= 0 ? 1 : -1; newH = Math.max(1, Math.abs(t)); }
    if (proportional && handle.length === 2) {
      const ratio = w0 / h0;
      if (newW / newH > ratio) newW = newH * ratio; else newH = newW / ratio;
    }
    showSnapGuides([]);   // Alt = no snapping (and no fixed edge to snap to)
    layer.x = cx0 - newW / 2; layer.y = cy0 - newH / 2;
    layer.width = newW; layer.height = newH;
    // mirrored when the mouse crossed the center (absolute from the drag start)
    layer.flipH = !!(start.flipH || false) !== (signX < 0);
    layer.flipV = !!(start.flipV || false) !== (signY < 0);
    Scheduler.mark({ canvas: true });
    return;
  }
  const NW = { x: -w0 / 2, y: -h0 / 2 }, NE = { x: w0 / 2, y: -h0 / 2 };
  const SE = { x: w0 / 2, y: h0 / 2 }, SW = { x: -w0 / 2, y: h0 / 2 };
  let fixedLocal;
  if (handle === "nw") fixedLocal = SE;
  else if (handle === "ne") fixedLocal = SW;
  else if (handle === "se") fixedLocal = NW;
  else if (handle === "sw") fixedLocal = NE;
  else if (handle === "n")  fixedLocal = { x: 0, y: h0 / 2 };
  else if (handle === "s")  fixedLocal = { x: 0, y: -h0 / 2 };
  else if (handle === "e")  fixedLocal = { x: -w0 / 2, y: 0 };
  else if (handle === "w")  fixedLocal = { x: w0 / 2, y: 0 };
  const fixedWorld = { x: cx0 + fixedLocal.x * cos - fixedLocal.y * sin, y: cy0 + fixedLocal.x * sin + fixedLocal.y * cos };
  let dx = mouseWorld.x - fixedWorld.x, dy = mouseWorld.y - fixedWorld.y;
  const snapGuides = [];
  if (snapActive(e) && Math.abs(start.rotation) < 0.01) {
    const movingWorld = { x: fixedWorld.x + dx, y: fixedWorld.y + dy };
    const sx = snapCoord(movingWorld.x, "x", e);
    const sy = snapCoord(movingWorld.y, "y", e);
    if (sx.guide !== null) { dx += sx.value - movingWorld.x; snapGuides.push({ type: "v", pos: sx.value }); }
    if (sy.guide !== null) { dy += sy.value - movingWorld.y; snapGuides.push({ type: "h", pos: sy.value }); }
  }
  showSnapGuides(snapGuides);
  const localDx = dx * cos + dy * sin, localDy = -dx * sin + dy * cos;
  // RAW signed sizes: t < 0 means the mouse went PAST the fixed edge — the layer
  // keeps growing THROUGH it, mirrored (flip flips). Sizes are |t| (min 1px so
  // the crossing through zero stays smooth), the sign carries the mirror state.
  let newW = w0, newH = h0, signX = 1, signY = 1;
  if (handle === "se")      { newW = localDx;  newH = localDy; }
  else if (handle === "nw") { newW = -localDx; newH = -localDy; }
  else if (handle === "ne") { newW = localDx;  newH = -localDy; }
  else if (handle === "sw") { newW = -localDx; newH = localDy; }
  else if (handle === "e")  { newW = localDx;  newH = h0; }
  else if (handle === "w")  { newW = -localDx; newH = h0; }
  else if (handle === "s")  { newW = w0;       newH = localDy; }
  else if (handle === "n")  { newW = w0;       newH = -localDy; }
  if (handle.includes("e") || handle.includes("w")) { signX = newW >= 0 ? 1 : -1; newW = Math.max(1, Math.abs(newW)); }
  if (handle.includes("n") || handle.includes("s")) { signY = newH >= 0 ? 1 : -1; newH = Math.max(1, Math.abs(newH)); }
  const isCorner = handle.length === 2;
  if (proportional && isCorner) {
    const ratio = w0 / h0;
    if (newW / newH > ratio) newW = newH * ratio; else newH = newW / ratio;
  }
  // the fixed edge's position inside the NEW layer box — SIGNED, so when the
  // drag mirrors past it the anchor switches to the opposite side of the box
  const swW = signX * newW, swH = signY * newH;
  let newFixedLocal;
  if (handle === "nw") newFixedLocal = { x: swW / 2, y: swH / 2 };
  else if (handle === "ne") newFixedLocal = { x: -swW / 2, y: swH / 2 };
  else if (handle === "se") newFixedLocal = { x: -swW / 2, y: -swH / 2 };
  else if (handle === "sw") newFixedLocal = { x: swW / 2, y: -swH / 2 };
  else if (handle === "n")  newFixedLocal = { x: 0, y: swH / 2 };
  else if (handle === "s")  newFixedLocal = { x: 0, y: -swH / 2 };
  else if (handle === "e")  newFixedLocal = { x: -swW / 2, y: 0 };
  else if (handle === "w")  newFixedLocal = { x: swW / 2, y: 0 };
  const newFixedOffset = { x: newFixedLocal.x * cos - newFixedLocal.y * sin, y: newFixedLocal.x * sin + newFixedLocal.y * cos };
  layer.x = (fixedWorld.x - newFixedOffset.x) - newW / 2;
  layer.y = (fixedWorld.y - newFixedOffset.y) - newH / 2;
  layer.width = newW; layer.height = newH;
  // mirrored when the mouse crossed the fixed edge (absolute from the drag start)
  layer.flipH = !!(start.flipH || false) !== (signX < 0);
  layer.flipV = !!(start.flipV || false) !== (signY < 0);
  Scheduler.mark({ canvas: true });
}

function groupRotate(e, it) {
  checkpointOnce(it);
  const ab = getActiveArtboard();
  const rect = dom.artboardArea.getBoundingClientRect();
  const cxScreen = rect.left + ab.pan.x + it.groupCenter.x * ab.zoom;
  const cyScreen = rect.top + ab.pan.y + it.groupCenter.y * ab.zoom;
  const angle = Math.atan2(e.clientY - cyScreen, e.clientX - cxScreen);
  let deltaDeg = radToDeg(angle - it.startAngle);
  if (e.shiftKey) deltaDeg = Math.round(deltaDeg / 15) * 15;
  const rad = degToRad(deltaDeg), cos = Math.cos(rad), sin = Math.sin(rad);
  it.layerIds.forEach((id, i) => {
    const l = getLayer(id); if (!l) return;
    const sc = it.startCenters[i];
    const ox = sc.x - it.groupCenter.x, oy = sc.y - it.groupCenter.y;
    const nx = ox * cos - oy * sin, ny = ox * sin + oy * cos;
    l.x = it.groupCenter.x + nx - l.width / 2;
    l.y = it.groupCenter.y + ny - l.height / 2;
    l.rotation = normalizeAngle(it.startRotations[i] + deltaDeg);
  });
  // the frame itself rotates around its center — and REMEMBERS the rotation
  it.groupRotation = it.startGroupRot + deltaDeg;
  const gb = state.groupBox;
  if (gb && gb.key === groupKeyOf(it.layerIds)) gb.rot = it.groupRotation;
  Scheduler.mark({ canvas: true });
}

/* Group resize in the frame's OWN (rotated) axes. The anchor is the side
   opposite the grabbed handle; the mouse is projected into the frame's
   local coordinate system, so a 90°-turned frame still resizes along the
   edges you SEE on screen. Layers keep their rotation; centers and sizes
   are scaled inside the local frame space. */
const GROUP_HDIR = { e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1], ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1] };
function groupResize(e, it) {
  checkpointOnce(it);
  const w = getMouseWorld(e);
  const gs = it.groupStart;                       // { key, cx, cy, w, h, rot }
  const rot = degToRad(gs.rot || 0), cos = Math.cos(rot), sin = Math.sin(rot);
  const [hx, hy] = GROUP_HDIR[it.handle] || [1, 0];
  let newW = gs.w, newH = gs.h, newCx, newCy;
  let anchor = null;   // opposite side/corner (non-Alt): stays fixed for the whole drag
  let signX = 1, signY = 1;   // NEGATIVE when the drag went PAST the opposite edge/center
  if (e.altKey) {
    // ALT: scale symmetrically FROM THE FRAME CENTER — center stays put.
    const rx0 = w.x - gs.cx, ry0 = w.y - gs.cy;
    const lcx = rx0 * cos + ry0 * sin, lcy = -rx0 * sin + ry0 * cos;
    if (hx !== 0) { const t = hx * 2 * lcx; signX = t >= 0 ? 1 : -1; newW = Math.max(1, Math.abs(t)); }
    if (hy !== 0) { const t = hy * 2 * lcy; signY = t >= 0 ? 1 : -1; newH = Math.max(1, Math.abs(t)); }
  } else {
    // anchor: the opposite side/corner of the frame, in world coordinates
    const ax = -hx * gs.w / 2, ay = -hy * gs.h / 2;
    anchor = { x: gs.cx + ax * cos - ay * sin, y: gs.cy + ax * sin + ay * cos };
    // mouse in the frame's local system (origin at the anchor). t < 0 means the
    // mouse went PAST the anchor — the frame keeps growing THROUGH it, mirrored.
    const rx = w.x - anchor.x, ry = w.y - anchor.y;
    const lx = rx * cos + ry * sin, ly = -rx * sin + ry * cos;
    if (hx !== 0) { const t = hx === 1 ? lx : -lx; signX = t >= 0 ? 1 : -1; newW = Math.max(1, Math.abs(t)); }
    if (hy !== 0) { const t = hy === 1 ? ly : -ly; signY = t >= 0 ? 1 : -1; newH = Math.max(1, Math.abs(t)); }
  }
  const isCorner = it.handle.length === 2;
  // Shift on a corner handle = proportional; plain drag = free (per-axis) resize
  if (e.shiftKey && isCorner) {
    const s = Math.max(newW / gs.w, newH / gs.h);
    newW = gs.w * s; newH = gs.h * s;
  }
  if (snapActive(e)) {           // MAGNET snap to the tile grid (same feel as the
    const step = snapStep();     // single-layer resize): pull newW/newH to a multiple
    const abz = getActiveArtboard();   // of the tile only WITHIN a small threshold —
    const th = 8 / Math.max(abz ? abz.zoom : 1, 0.001);   // outside it the frame follows
    const magnet = (v, stepV) => {                     // the mouse smoothly, no 50px jumps
      const g = Math.round(v / stepV) * stepV;
      return Math.abs(v - g) <= th ? g : v;
    };
    if (hx !== 0) { const t = magnet(newW, step.x); if (t >= 1) newW = t; }
    if (hy !== 0) { const t = magnet(newH, step.y); if (t >= 1) newH = t; }
  }
  // The center is derived LAST — AFTER proportion/snap adjusted the sizes — from
  // the SAME fixed anchor (or the fixed Alt center). Deriving it earlier made
  // corner drags with proportional lock or snap pulls DRIFT the whole frame and
  // its layers: the size changed, but the center didn't follow. The SIGNED half
  // size lets the frame extend PAST the anchor when the drag mirrors it.
  if (e.altKey) { newCx = gs.cx; newCy = gs.cy; }
  else {
    const nlx = hx * signX * newW / 2, nly = hy * signY * newH / 2;
    newCx = anchor.x + nlx * cos - nly * sin;
    newCy = anchor.y + nlx * sin + nly * cos;
  }
  // SIGNED scale factors: sx < 0 / sy < 0 mirror the content in the frame axes.
  const sx = signX * newW / gs.w, sy = signY * newH / gs.h;
  const fDeg = gs.rot || 0;
  // CTRL = SPREAD the layout: the LAYERS keep their size, flip and rotation —
  // only the GAPS between them change, and the frame STAYS ON THE EXTREME
  // layers: every gap scales by the SAME factor k = (newSize - sumWidths) /
  // oldGaps, and layers are packed from one frame edge out. So the outermost
  // layers keep hugging the frame edges no matter how far the frame is
  // stretched (plain center-scaling made them drift off the edges). Corner
  // handles lay out each axis independently; Ctrl+Shift keeps the proportions
  // (the plain shiftKey check above covers it); Alt spreads from the center.
  // Mirroring past the edge mirrors the LAYOUT order only, not layer content.
  // Only the axes the handle moves (hx/hy) are re-laid out; the other axis
  // keeps its old spacing (newSize == oldSize there).
  const spread = e.ctrlKey || e.metaKey;
  if (spread) {
    // half-size of a layer PROJECTED onto the frame's local axes (handles
    // layers rotated relative to the frame)
    const halfIn = (ls, axis) => {
      const dd = degToRad((ls.rotation || 0) - (gs.rot || 0));
      const c = Math.abs(Math.cos(dd)), s2 = Math.abs(Math.sin(dd));
      return axis === "x" ? ls.width / 2 * c + ls.height / 2 * s2
                          : ls.width / 2 * s2 + ls.height / 2 * c;
    };
    const localOf = ls => {
      const scx = ls.x + ls.width / 2, scy = ls.y + ls.height / 2;
      const ox = scx - gs.cx, oy = scy - gs.cy;
      return { lox: ox * cos + oy * sin, loy: -ox * sin + oy * cos };
    };
    // one axis of the layout: from old local centers to the packed spread
    const relayout = (axis, active, size, sign) => {
      const arr = it.layerStarts.map(ls => {
        const l = getLayer(ls.id); if (!l) return null;
        const lo = localOf(ls);
        return { ls, lo: axis === "x" ? lo.lox : lo.loy, hw: halfIn(ls, axis) };
      }).filter(Boolean);
      if (!active || arr.length < 2) return arr;   // axis untouched by the handle
      arr.sort((a, b) => a.lo - b.lo);
      const sumW = arr.reduce((acc, t) => acc + t.hw * 2, 0);
      const last = arr[arr.length - 1], first = arr[0];
      const gaps0 = (last.lo + last.hw) - (first.lo - first.hw) - sumW;
      const k = gaps0 > 1e-6 ? Math.max(0, (size - sumW) / gaps0) : 1;
      let cursor = -size / 2;                      // pack from one frame edge
      arr.forEach((t, i) => {
        if (i > 0) cursor += ((t.lo - t.hw) - (arr[i - 1].lo + arr[i - 1].hw)) * k;
        t.loNew = cursor + t.hw;
        cursor += t.hw * 2;
      });
      if (sign < 0) arr.forEach(t => { t.loNew = -t.loNew; });   // mirrored drag
      return arr;
    };
    const xArr = relayout("x", hx !== 0, newW, signX);
    const yArr = relayout("y", hy !== 0, newH, signY);
    it.layerStarts.forEach(ls => {
      const l = getLayer(ls.id); if (!l) return;
      const xT = xArr.find(t => t.ls === ls), yT = yArr.find(t => t.ls === ls);
      const lox = xT.loNew !== undefined ? xT.loNew : xT.lo;
      const loy = yT.loNew !== undefined ? yT.loNew : yT.lo;
      const wxc = newCx + lox * cos - loy * sin, wyc = newCy + lox * sin + loy * cos;
      l.x = wxc - ls.width / 2; l.y = wyc - ls.height / 2;
      // Ctrl can be pressed MID-DRAG, after a plain-resize phase already scaled,
      // flipped or rotated the layers. Spread must present the START geometry,
      // or the layers keep their stretched sizes and the spread looks broken.
      l.width = ls.width; l.height = ls.height;
      l.flipH = !!ls.flipH; l.flipV = !!ls.flipV;
      l.rotation = ls.rotation || 0;
    });
    const gb = state.groupBox;
    if (gb && gb.key === gs.key) { gb.cx = newCx; gb.cy = newCy; gb.w = newW; gb.h = newH; gb.spread = true; }
    Scheduler.mark({ canvas: true });
    return;
  }
  it.layerStarts.forEach(ls => {
    const l = getLayer(ls.id); if (!l) return;
    // scale the layer's center inside the frame's local axes
    const scx = ls.x + ls.width / 2, scy = ls.y + ls.height / 2;
    const ox = scx - gs.cx, oy = scy - gs.cy;
    const lox = ox * cos + oy * sin, loy = -ox * sin + oy * cos;
    const sxn = lox * sx, syn = loy * sy;
    const wxc = newCx + sxn * cos - syn * sin, wyc = newCy + sxn * sin + syn * cos;
    const newWl = Math.max(8, ls.width * Math.abs(sx)), newHl = Math.max(8, ls.height * Math.abs(sy));
    l.x = wxc - newWl / 2; l.y = wyc - newHl / 2;
    l.width = newWl; l.height = newHl;
    // Drag past the opposite edge mirrors the CONTENT in the frame's local axes.
    // X mirror: flipH ^= 1 and rotation -> 2f - r;  Y mirror: flipV ^= 1 and
    // rotation -> 2f + 180 - r. Derived ABSOLUTELY from the drag start, so it
    // stays idempotent when the mouse crosses the edge back and forth.
    let fh = ls.flipH, fv = ls.flipV, rr = ls.rotation;
    if (sx < 0) { fh = !fh; rr = 2 * fDeg - rr; }
    if (sy < 0) { fv = !fv; rr = 2 * fDeg + 180 - rr; }
    l.flipH = fh; l.flipV = fv; l.rotation = normalizeAngle(rr);
  });
  const gb = state.groupBox;
  if (gb && gb.key === gs.key) { gb.cx = newCx; gb.cy = newCy; gb.w = newW; gb.h = newH; gb.spread = spread; }
  Scheduler.mark({ canvas: true });
}

function onPointerUp() {
  const it = state.interaction;
  const ab = getActiveArtboard();
  state.interaction = null;
  dom.artboardArea.classList.remove("active");
  dom.marquee.style.display = "none";
  showSnapGuides([]);
  if (it && (it.type === "guide-new" || it.type === "guide-move") && ab) {
    Guides.hidePreview();
    if (it.type === "guide-new") {
      // Commit the guide only if it was dropped on the canvas area.
      const limit = it.guideType === "h" ? ab.canvasSize.height : ab.canvasSize.width;
      if (it.moved && it.pos !== null && it.pos >= 0 && it.pos <= limit) {
        History.checkpoint();
        ab.guides.push({ id: uid("guide"), type: it.guideType, pos: it.pos });
        state.selectedGuideId = ab.guides[ab.guides.length - 1].id;
        Guides.sync();
        ProjectStorage.scheduleAutosave();
      }
    } else {
      // Dragged back over a ruler (outside the canvas) — delete the guide.
      const limit = it.gType === "h" ? ab.canvasSize.height : ab.canvasSize.width;
      const g = (ab.guides || []).find(x => x.id === it.guideId);
      if (g && (g.pos < -1e-6 || g.pos > limit + 1e-6)) deleteGuide(g.id);
      else if (it.checkpointed) ProjectStorage.scheduleAutosave();
    }
  }
  if (it && it.type !== "pan") updateToolbar();
  ProjectStorage.scheduleAutosave();
  Scheduler.mark({ canvas: true });
}

/* =====================================================================
   UI: layers panel, tabs, toolbar, status, grid, popovers
   The panel is rebuilt ONLY on structural/selection changes — never
   during drags. Thumbnails reference the cached asset blob URL.
   ===================================================================== */
const EYE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
const LOCK_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const LOCK_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.9-.9"/></svg>';

function renderLayersPanel() {
  const ab = getActiveArtboard();
  dom.layersList.textContent = "";
  if (!ab || ab.layers.length === 0) {
    const empty = document.createElement("div");
    empty.className = "layer-empty";
    empty.innerHTML = 'No layers.<br>Click "+" or drop files on the canvas.';
    dom.layersList.appendChild(empty);
    dom.layerCount.textContent = "0";
    return;
  }
  dom.layerCount.textContent = ab.layers.length;
  const selSet = new Set(state.selectedLayerIds);
  const isMulti = selSet.size > 1;
  for (let i = ab.layers.length - 1; i >= 0; i--) {   // top layer first
    const layer = ab.layers[i];
    const asset = AssetManager.get(layer.assetId);
    const item = document.createElement("div");
    const selected = selSet.has(layer.id);
    item.className = "layer-item" + (selected ? " selected" : "") + (selected && isMulti ? " multi" : "") + (layer.visible ? "" : " not-visible") + (layer.locked ? " is-locked" : "");
    item.draggable = true;
    item.dataset.id = layer.id;
    item.title = layer.name;
    const thumb = document.createElement("div");
    thumb.className = "layer-thumb";
    if (asset) thumb.style.backgroundImage = 'url("' + asset.blobUrl + '")';  // blob URL: only for UI
    const name = document.createElement("div");
    name.className = "layer-name";
    name.textContent = layer.name;
    const vis = document.createElement("div");
    vis.className = "layer-vis" + (layer.visible ? "" : " is-hidden");
    vis.title = layer.visible ? "Hide" : "Show";
    vis.innerHTML = layer.visible ? EYE_ON : EYE_OFF;
    vis.addEventListener("click", (e) => {
      e.stopPropagation();
      History.checkpoint();
      updateLayer(layer.id, { visible: !layer.visible });
      renderLayersPanel();
    });
    const lockBtn = document.createElement("div");
    lockBtn.className = "layer-lock" + (layer.locked ? " is-locked" : "");
    lockBtn.title = layer.locked ? "Unlock" : "Lock (no move / no resize)";
    lockBtn.innerHTML = layer.locked ? LOCK_ON : LOCK_OFF;
    lockBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      History.checkpoint();
      updateLayer(layer.id, { locked: !layer.locked });
      renderLayersPanel(); updateToolbar();
      Gizmo.update();   // a locked layer loses its frame/handles instantly
    });
    item.appendChild(thumb); item.appendChild(name); item.appendChild(lockBtn); item.appendChild(vis);
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!state.selectedLayerIds.includes(layer.id)) selectLayer(layer.id, { additive: e.ctrlKey || e.metaKey });
      showContextMenu(e.clientX, e.clientY);
    });
    item.addEventListener("click", (e) => selectLayer(layer.id, { additive: e.ctrlKey || e.metaKey, range: e.shiftKey }));
    name.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const n = prompt("Layer name:", layer.name);
      if (n) { History.checkpoint(); updateLayer(layer.id, { name: n.slice(0, 32) }); renderLayersPanel(); }
    });
    item.addEventListener("dragstart", (e) => { item.classList.add("dragging"); e.dataTransfer.setData("text/plain", layer.id); e.dataTransfer.effectAllowed = "move"; });
    item.addEventListener("dragend", () => item.classList.remove("dragging"));
    item.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; item.classList.add("drag-over"); });
    item.addEventListener("dragleave", () => item.classList.remove("drag-over"));
    item.addEventListener("drop", (e) => {
      e.preventDefault(); item.classList.remove("drag-over");
      const f = e.dataTransfer.getData("text/plain");
      if (f && f !== layer.id && !f.startsWith("asset_")) reorderLayer(f, layer.id);
    });
    dom.layersList.appendChild(item);
  }
}

function renderTabs() {
  dom.tabsBar.textContent = "";
  state.artboards.forEach(ab => {
    const tab = document.createElement("div");
    tab.className = "tab" + (ab.id === state.activeArtboardId ? " active" : "");
    tab.dataset.id = ab.id;
    const name = document.createElement("span");
    name.className = "tab-name"; name.textContent = ab.name;
    name.title = ab.name + " (double-click to rename)";
    name.addEventListener("dblclick", (e) => { e.stopPropagation(); const n = prompt("Artboard name:", ab.name); if (n) renameArtboard(ab.id, n); });
    tab.appendChild(name);
    if (ProjectStorage.isTabDirty(ab.id)) {   // unsaved-changes dot on the tab
      const dot = document.createElement("span");
      dot.className = "tab-dot"; dot.title = "Unsaved changes (Ctrl+S to save)";
      tab.appendChild(dot);
    }
    const close = document.createElement("button");
    close.className = "tab-close"; close.textContent = "×"; close.title = "Close artboard";
    close.addEventListener("click", (e) => { e.stopPropagation(); closeArtboard(ab.id); });
    tab.appendChild(close);
    tab.addEventListener("click", () => switchArtboard(ab.id));
    dom.tabsBar.appendChild(tab);
  });
}

function updateToolbar() {
  const ab = getActiveArtboard();
  const sel = getSelectedLayers();
  const guide = ab && state.selectedGuideId ? (ab.guides || []).find(g => g.id === state.selectedGuideId) : null;
  const hasSel = sel.length > 0, hasSingle = sel.length === 1, guideSel = !!guide;
  dom.layerControls.classList.toggle("hidden", !hasSel && !guideSel);
  dom.layerControlsDivider.classList.toggle("hidden", !hasSel && !guideSel);
  dom.layerProps.classList.toggle("hidden", !hasSingle);
  // Figma-style alignment toolbar — visible for a multi-selection (2+ layers)
  dom.alignProps.classList.toggle("hidden", sel.length < 2);
  dom.guideProps.classList.toggle("hidden", !guideSel);
  $("btn-flip-h").disabled = !hasSel;
  $("btn-flip-v").disabled = !hasSel;
  $("btn-hide").disabled = !hasSel;
  $("btn-lock-layer").disabled = !hasSel;
  $("btn-reset-transform").disabled = !hasSel;
  $("btn-duplicate").disabled = !hasSel;
  $("btn-delete").disabled = !hasSel && !guideSel;
  dom.btnTrash.classList.toggle("hidden", !hasSel);
  dom.btnLock.classList.toggle("active", state.proportionalLock);
  if (hasSel) {   // group hide/lock icons mirror the "all on" state of the selection
    const allHidden = sel.every(l => !l.visible);
    const allLocked = sel.every(l => l.locked);
    $("btn-hide").innerHTML = allHidden ? EYE_OFF : EYE_ON;
    $("btn-lock-layer").innerHTML = allLocked ? LOCK_ON : LOCK_OFF;
    $("btn-lock-layer").classList.toggle("active", allLocked);
    $("btn-hide").title = allHidden ? "Show selected layers" : "Hide selected layers";
    $("btn-lock-layer").title = allLocked ? "Unlock selected layers" : "Lock selected layers (no move / no resize)";
  }
  // guide offset field: X for vertical lines, Y for horizontal ones
  if (guideSel) {
    dom.guidePosField.dataset.prefix = guide.type === "v" ? "X" : "Y";
    dom.inputGuidePos.max = guide.type === "v" ? ab.canvasSize.width : ab.canvasSize.height;
    if (document.activeElement !== dom.inputGuidePos) dom.inputGuidePos.value = Math.round(guide.pos);
  }
  const previewOn = ab ? ab.previewMode : false;
  $("btn-preview").classList.toggle("active", previewOn);
  dom.previewIcon.innerHTML = previewOn
    ? '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'
    : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
  dom.previewLabel.textContent = previewOn ? "Previewing" : "Preview";
  dom.previewEditBtn.classList.toggle("hidden", !previewOn);
  dom.previewEditBtn.classList.toggle("active", state.previewEditable);
  $("preview-edit-label").textContent = state.previewEditable ? "Editing" : "Edit";
  if (hasSingle) {
    const l = sel[0];
    if (document.activeElement !== dom.inputWidth)    dom.inputWidth.value    = Math.round(l.width);
    if (document.activeElement !== dom.inputHeight)   dom.inputHeight.value   = Math.round(l.height);
    if (document.activeElement !== dom.inputRotation) dom.inputRotation.value = Math.round(l.rotation);
    if (document.activeElement !== dom.inputOpacity)  dom.inputOpacity.value  = Math.round(l.opacity * 100);
  }
}

function updateStatus() {
  const ab = getActiveArtboard(); if (!ab) return;
  dom.statusCanvas.textContent = ab.canvasSize.width + " × " + ab.canvasSize.height;
  dom.statusLayers.textContent = ab.layers.length;
  dom.statusAssets.textContent = AssetManager.count();
  dom.statusZoom.textContent = Math.round(ab.zoom * 100) + "%";
  dom.zoomLevel.textContent = Math.round(ab.zoom * 100) + "%";
  const selN = state.selectedLayerIds.length;
  dom.statusSelection.textContent = selN > 0 ? "Selected: " + selN : "";
  updateGridStatus();
}

/* ============================== GRID ============================== */
function renderGrid() {
  const ab = getActiveArtboard();
  dom.artboardArea.classList.toggle("grid-visible", !!ab && state.grid.visible);
  if (!ab || !state.grid.visible) { dom.gridOverlay.innerHTML = ""; return; }
  const g = state.grid;
  const W = ab.canvasSize.width, H = ab.canvasSize.height;
  const cellW = Math.max(4, g.sizeW), cellH = Math.max(4, g.sizeH);
  const ext = Math.max(W, H, 1024);
  const startX = ext % cellW, startY = ext % cellH;
  const totalW = W + ext * 2, totalH = H + ext * 2;
  const cols = Math.ceil((totalW - startX) / cellW), rows = Math.ceil((totalH - startY) / cellH);
  if (cols * rows > 40000) { dom.gridOverlay.innerHTML = ""; return; }
  let svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + totalW + '" height="' + totalH + '" viewBox="0 0 ' + totalW + " " + totalH + '" style="left:' + -ext + "px;top:" + -ext + 'px">';
  if (g.style === "dots") {
    const r = Math.max(0.6, Math.min(1.4, cellW / 24));
    const dots = [];
    for (let c = 0; c <= cols; c++) {
      for (let rw = 0; rw <= rows; rw++) {
        const x = startX + c * cellW, y = startY + rw * cellH;
        const wx = x - ext, wy = y - ext;
        if (wx <= 0 || wx >= W || wy <= 0 || wy >= H) continue;   // no dots ON the canvas border
        const onAxis = g.emphasizeAxes && (Math.abs(wx) < 1e-6 || Math.abs(wx - W) < 1e-6 || Math.abs(wy) < 1e-6 || Math.abs(wy - H) < 1e-6);
        dots.push('<circle cx="' + x + '" cy="' + y + '" r="' + (onAxis ? r * 1.6 : r) + '" fill="var(--' + (onAxis ? "grid-line-strong" : "grid-line") + ')"/>');
      }
    }
    svg += dots.join("");
  } else {
    let lines = "";
    for (let c = 0; c <= cols; c++) {
      const x = startX + c * cellW;
      const wx = x - ext;
      if (wx <= 0 || wx >= W) continue;   // border lines would read as a FRAME around the canvas
      const isAxis = g.emphasizeAxes && (Math.abs(wx) < 1e-6 || Math.abs(wx - W) < 1e-6);
      lines += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + totalH + '" class="' + (isAxis ? "ga" : "gl") + '"/>';
    }
    for (let rw = 0; rw <= rows; rw++) {
      const y = startY + rw * cellH;
      const wy = y - ext;
      if (wy <= 0 || wy >= H) continue;
      const isAxis = g.emphasizeAxes && (Math.abs(wy) < 1e-6 || Math.abs(wy - H) < 1e-6);
      lines += '<line x1="0" y1="' + y + '" x2="' + totalW + '" y2="' + y + '" class="' + (isAxis ? "ga" : "gl") + '"/>';
    }
    svg += lines;
  }
  svg += "</svg>";
  dom.gridOverlay.innerHTML = svg;
}
function updateGridStatus() {
  const g = state.grid;
  dom.statusGrid.classList.toggle("hidden", !(g.visible || g.snapEnabled));
  dom.statusGridVal.textContent = g.sizeW + "×" + g.sizeH;
  dom.statusSnap.classList.toggle("hidden", !g.snapEnabled);
}
/* Applies ALL view settings to the DOM: theme segment, canvas fields,
   popover checks, CSS color vars, grid overlay, artboard dots, rulers —
   and persists the settings. */
function applyViewUI() {
  const g = state.grid;
  const ab = getActiveArtboard();
  dom.btnView.classList.toggle("active", g.visible);
  // theme segment
  if (dom.themeSeg) dom.themeSeg.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.tset === state.theme));
  // canvas section
  dom.btnCanvasLock.classList.toggle("active", state.canvasRatioLock);
  if (ab) {
    if (document.activeElement !== dom.inputCanvasW) dom.inputCanvasW.value = ab.canvasSize.width;
    if (document.activeElement !== dom.inputCanvasH) dom.inputCanvasH.value = ab.canvasSize.height;
    dom.bgPick.value = ab.backgroundColor || "#ffffff";
    if (document.activeElement !== dom.inputBgAlpha) {
      dom.inputBgAlpha.value = typeof ab.bgAlpha === "number" ? Math.round(ab.bgAlpha) : 100;
    }
  }
  // grid section
  $("gp-row-grid").classList.toggle("on", g.visible);
  $("gp-row-snap").classList.toggle("on", g.snapEnabled);
  $("gp-row-axes").classList.toggle("on", g.emphasizeAxes);
  $("gp-row-guides-snap").classList.toggle("on", state.guides.snapEnabled);
  $("gp-row-rulers").classList.toggle("on", state.view.rulers);
  $("gp-row-dots").classList.toggle("on", state.view.artboardDots);
  if (document.activeElement !== dom.gpSizeW) dom.gpSizeW.value = g.sizeW;
  if (document.activeElement !== dom.gpSizeH) dom.gpSizeH.value = g.sizeH;
  if (document.activeElement !== dom.gpStyle) dom.gpStyle.value = g.style;
  if (document.activeElement !== dom.gpGridColor) dom.gpGridColor.value = g.color;
  if (document.activeElement !== dom.gpGuideColor) dom.gpGuideColor.value = state.guides.color;
  // grid color -> CSS vars used by the SVG overlay (lines and dots)
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--grid-line", hexToRgba(g.color, 0.45));
  rootStyle.setProperty("--grid-line-strong", hexToRgba(g.color, 0.85));
  rootStyle.setProperty("--guide-color", state.guides.color);
  dom.artboardArea.classList.toggle("no-dots", !state.view.artboardDots);
  renderGrid(); updateGridStatus();
  Scheduler.mark({ gizmo: true, rulers: true });   // guides recolor + rulers redraw
  saveSettings();
}
function toggleGrid(visible) { state.grid.visible = visible !== undefined ? visible : !state.grid.visible; applyViewUI(); }
function toggleSnap(enabled) { state.grid.snapEnabled = enabled !== undefined ? enabled : !state.grid.snapEnabled; applyViewUI(); }
function applyGridSize() {
  const ab = getActiveArtboard();   // "50%" in a grid-size field = half the canvas side
  state.grid.sizeW = clamp(Math.round(evalNumericField(dom.gpSizeW.value, ab ? ab.canvasSize.width : 0) ?? state.grid.sizeW), 4, 512);
  state.grid.sizeH = clamp(Math.round(evalNumericField(dom.gpSizeH.value, ab ? ab.canvasSize.height : 0) ?? state.grid.sizeH), 4, 512);
  dom.gpSizeW.value = state.grid.sizeW; dom.gpSizeH.value = state.grid.sizeH;
  applyViewUI();
}

/* ============================== PREVIEW MODE ============================== */
function applyPreviewModeClass() {
  const ab = getActiveArtboard();
  const on = !!(ab && ab.previewMode);
  dom.artboardArea.classList.toggle("preview-mode", on);
}
function togglePreviewMode() {
  const ab = getActiveArtboard(); if (!ab) return;
  ab.previewMode = !ab.previewMode;
  applyPreviewModeClass();
  updateToolbar();
  Scheduler.mark({ canvas: true, preview: true, gizmo: true });
  ProjectStorage.scheduleAutosave();
}
function togglePreviewEditable() {
  state.previewEditable = !state.previewEditable;
  updateToolbar();
  Scheduler.mark({ gizmo: true });
  saveSettings();
}

/* ============================== ACTIONS ============================== */
function applyActionToSelected(fn) {
  History.checkpoint();
  getSelectedLayers().forEach(l => fn(l));
  Scheduler.mark({ canvas: true });
  updateToolbar();
  ProjectStorage.scheduleAutosave();
}
function actFlipH() { applyActionToSelected(l => { l.flipH = !l.flipH; }); }
function actFlipV() { applyActionToSelected(l => { l.flipV = !l.flipV; }); }

/* ==================== MULTI-SELECTION ALIGN / DISTRIBUTE ====================
   Figma-style: alignment is measured on each layer's WORLD bounding box (the
   axis-aligned box a rotated layer visually occupies) and targets the common
   bounding box of the whole selection. Distribute puts equal GAPS between the
   neighboring boxes along the axis; the two extreme layers stay in place.
   Locked layers are skipped. */
function layerWorldAABB(l) {
  const r = degToRad(l.rotation || 0), c = Math.cos(r), s = Math.sin(r);
  const hw = Math.abs(l.width / 2 * c) + Math.abs(l.height / 2 * s);
  const hh = Math.abs(l.width / 2 * s) + Math.abs(l.height / 2 * c);
  const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
  return { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh, cx, cy, hw, hh };
}
function alignAction(mode) {
  const sel = getSelectedLayers().filter(l => !l.locked);
  if (sel.length < 2) return;
  History.checkpoint();
  const boxes = sel.map(layerWorldAABB);
  if (mode === "distribute") {
    smartDistribute(sel, boxes);
  } else {
    const gl = Math.min(...boxes.map(b => b.left)), gr = Math.max(...boxes.map(b => b.right));
    const gt = Math.min(...boxes.map(b => b.top)), gb2 = Math.max(...boxes.map(b => b.bottom));
    sel.forEach((l, i) => {
      const b = boxes[i];
      if (mode === "left") l.x += gl + b.hw - b.cx;
      else if (mode === "right") l.x += gr - b.hw - b.cx;
      else if (mode === "centerX") l.x += (gl + gr) / 2 - b.cx;
      else if (mode === "top") l.y += gt + b.hh - b.cy;
      else if (mode === "bottom") l.y += gb2 - b.hh - b.cy;
      else if (mode === "centerY") l.y += (gt + gb2) / 2 - b.cy;
    });
  }
  // Keep the group frame's remembered rotation: dropping the cache rebuilds it
  // unrotated, so restore prevRot on the fresh box after the relayout.
  const prevRot = (state.groupBox && state.groupBox.rot) || 0;
  state.groupBox = null;   // the group frame is rebuilt from the new layout
  Scheduler.mark({ canvas: true });
  renderAfterSelectionChange();
  if (prevRot) {
    const g = getGroupBox();
    if (g) { g.rot = prevRot; state.groupBox = g; }
  }
  updateToolbar();
  ProjectStorage.scheduleAutosave();
}
/* Figma's tidy-up: when the selection spreads mostly along ONE axis, the gaps
   are evened out along that axis. When layers are scattered in BOTH axes, they
   form a grid: rows of items with equal gaps inside each row, equal gaps
   between rows, and rows centered on the common bounding box. */
function smartDistribute(sel, boxes) {
  const cxs = boxes.map(b => b.cx), cys = boxes.map(b => b.cy);
  const spreadX = Math.max(...cxs) - Math.min(...cxs);
  const spreadY = Math.max(...cys) - Math.min(...cys);
  const bothAxes = spreadX > 8 && spreadY > 8 &&
    Math.min(spreadX, spreadY) > 0.35 * Math.max(spreadX, spreadY);
  if (!bothAxes) {
    distributeSelection(sel, boxes, spreadX >= spreadY ? "x" : "y");
    return;
  }
  tidyUpGrid(sel, boxes);
}
function tidyUpGrid(sel, boxes) {
  // 1) rows = groups of boxes whose vertical ranges overlap
  const order = sel.map((_, i) => i).sort((a, b) => boxes[a].cy - boxes[b].cy);
  const rows = [];
  order.forEach(i => {
    const b = boxes[i];
    let row = rows.find(r => {
      const top = Math.min(...r.map(j => boxes[j].top));
      const bottom = Math.max(...r.map(j => boxes[j].bottom));
      return Math.min(b.bottom, bottom) > Math.max(b.top, top);
    });
    if (!row) { row = []; rows.push(row); }
    row.push(i);
  });
  // 2) ONE unified gap for the whole grid — the smallest natural gap found
  //    inside the rows and between the rows — so the result reads as a grid.
  const rowNatural = rows.map(r => {
    if (r.length < 2) return Infinity;
    const span = Math.max(...r.map(i => boxes[i].right)) - Math.min(...r.map(i => boxes[i].left));
    const w = r.reduce((s, i) => s + (boxes[i].right - boxes[i].left), 0);
    return (span - w) / (r.length - 1);
  });
  const rowH = rows.map(r => Math.max(...r.map(i => boxes[i].bottom)) - Math.min(...r.map(i => boxes[i].top)));
  const totalH = rowH.reduce((a, b) => a + b, 0);
  const spanY = Math.max(...boxes.map(b => b.bottom)) - Math.min(...boxes.map(b => b.top));
  const naturalY = rows.length >= 2 ? (spanY - totalH) / (rows.length - 1) : Infinity;
  const gap = Math.max(0, Math.min(naturalY, ...rowNatural));
  // 3) lay each row out with the unified gap, centered on its old center
  rows.forEach((r, k) => {
    const left0 = Math.min(...r.map(i => boxes[i].left)), right0 = Math.max(...r.map(i => boxes[i].right));
    const center = (left0 + right0) / 2;
    const w = r.reduce((s, i) => s + (boxes[i].right - boxes[i].left), 0);
    let cursor = center - (w + gap * (r.length - 1)) / 2;
    r.forEach(i => {
      const b = boxes[i];
      sel[i].x += (cursor + (b.right - b.left) / 2) - b.cx;
      cursor += (b.right - b.left) + gap;
    });
  });
  // 4) stack the rows with the same gap, centered on the old vertical center
  const cyBefore = (Math.min(...boxes.map(b => b.top)) + Math.max(...boxes.map(b => b.bottom))) / 2;
  let yCursor = cyBefore - (totalH + gap * (rows.length - 1)) / 2;
  rows.forEach((r, k) => {
    const top = Math.min(...r.map(i => boxes[i].top));   // y not touched in step 3
    const dy = yCursor - top;
    r.forEach(i => { sel[i].y += dy; });
    yCursor += rowH[k] + gap;
  });
}
function distributeSelection(sel, boxes, axis) {
  const horiz = axis === "x";
  const order = sel.map((_, i) => i).sort((a, b) => boxes[a][horiz ? "cx" : "cy"] - boxes[b][horiz ? "cx" : "cy"]);
  const startEdge = boxes[order[0]][horiz ? "left" : "top"];
  const endEdge = boxes[order[order.length - 1]][horiz ? "right" : "bottom"];
  const sizes = order.reduce((s, i) => s + (horiz ? boxes[i].right - boxes[i].left : boxes[i].bottom - boxes[i].top), 0);
  const gap = (endEdge - startEdge - sizes) / (order.length - 1);   // equal spacing between neighbors
  let cursor = startEdge;
  order.forEach(i => {
    const l = sel[i], b = boxes[i];
    if (horiz) { l.x += cursor + b.hw - b.cx; cursor += (b.right - b.left) + gap; }
    else { l.y += cursor + b.hh - b.cy; cursor += (b.bottom - b.top) + gap; }
  });
}
/* Numeric fields accept MATH, not just plain numbers: "10+20" -> 30,
   "(100+50)/2" -> 75. A number with a trailing % resolves to that percent of
   the CANVAS side the field belongs to: "50%" in a WIDTH-ish field (layer W,
   grid W, vertical guide pos) = half the canvas width; "50%+10" computes the
   pixels first, then does the arithmetic. Fields with no canvas side
   (rotation, opacity, bg alpha, canvas size) accept pure arithmetic; a bare
   "50%" there keeps the old parseFloat leniency (just 50).
   Safe recursive-descent parser — NO eval(), junk characters reject. */
function evalNumericField(raw, base) {
  let s = String(raw == null ? "" : raw).trim().replace(/,/g, ".");   // comma decimals too
  if (!s) return null;
  const hasPct = s.includes("%");
  if (hasPct) {
    const bare = s.match(/^(\d+(?:\.\d+)?)\s*%$/);   // whole input is one N%
    if (bare && !(base > 0)) return parseFloat(bare[1]);
    if (!(base > 0)) return null;
    s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, (_, n) => "(" + (parseFloat(n) / 100 * base) + ")");
    if (s.includes("%")) return null;
  }
  const toks = s.match(/(?:\d+(?:\.\d+)?|\.\d+)|[+\-*/()]/g);
  if (!toks || toks.join("") !== s.replace(/\s+/g, "")) return null;   // junk -> reject
  let i = 0;
  const peek = () => toks[i], next = () => toks[i++];
  function parseExpr() {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") { const op = next(), r = parseTerm(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  function parseTerm() {
    let v = parseUnary();
    while (peek() === "*" || peek() === "/") { const op = next(), r = parseUnary(); if (!isFinite(r) || (op === "/" && r === 0)) return NaN; v = op === "*" ? v * r : v / r; }
    return v;
  }
  function parseUnary() {
    if (peek() === "-") { next(); return -parseUnary(); }
    if (peek() === "+") { next(); return parseUnary(); }
    return parseAtom();
  }
  function parseAtom() {
    if (peek() === "(") {
      next();
      const v = parseExpr();
      if (peek() !== ")") { i = toks.length + 1; return NaN; }   // unbalanced
      next();
      return v;
    }
    const t = next();
    return t !== undefined && /^\d|\./.test(t) ? parseFloat(t) : NaN;
  }
  const v = parseExpr();
  return i === toks.length && isFinite(v) ? v : null;
}
/* Layer W/H input commit — ONE function for both axes (proportional lock aware). */
function applyLayerSize(axis) {
  const l = getSelectedLayers()[0]; if (!l || l.locked) return;
  const ab = getActiveArtboard();
  const inp = axis === "w" ? dom.inputWidth : dom.inputHeight;
  const v = evalNumericField(inp.value, ab ? (axis === "w" ? ab.canvasSize.width : ab.canvasSize.height) : 0);
  if (v == null || v < 1) { inp.value = Math.round(axis === "w" ? l.width : l.height); return; }   // junk -> revert to current
  History.checkpoint();
  if (axis === "w") updateLayer(l.id, state.proportionalLock
    ? { width: v, height: Math.max(1, Math.round(v * (l.height / l.width))) }
    : { width: v });
  else updateLayer(l.id, state.proportionalLock
    ? { height: v, width: Math.max(1, Math.round(v * (l.width / l.height))) }
    : { height: v });
  updateToolbar();
  // Write the RESULT back into the fields: the input keeps focus after Enter,
  // so updateToolbar's activeElement guard would leave "10+20" in the box.
  dom.inputWidth.value = Math.round(l.width);
  dom.inputHeight.value = Math.round(l.height);
}
function applyRotationFromInput() {
  const l = getSelectedLayers()[0]; if (!l) return;
  const v = evalNumericField(dom.inputRotation.value);
  if (v == null) { dom.inputRotation.value = Math.round(l.rotation); return; }
  History.checkpoint(); updateLayer(l.id, { rotation: normalizeAngle(v) });
  updateToolbar();
  dom.inputRotation.value = Math.round(l.rotation);
}
function applyOpacityFromInput() {
  const l = getSelectedLayers()[0]; if (!l) return;
  const v = evalNumericField(dom.inputOpacity.value);
  if (v == null) { dom.inputOpacity.value = Math.round(l.opacity * 100); return; }
  History.checkpoint(); updateLayer(l.id, { opacity: clamp(v, 0, 100) / 100 });
  updateToolbar();
  dom.inputOpacity.value = Math.round(l.opacity * 100);
}
/* Selected guide: its offset from the canvas origin (X for vertical, Y for horizontal). */
function applyGuidePosFromInput() {
  const ab = getActiveArtboard(); if (!ab) return;
  const g = (ab.guides || []).find(x => x.id === state.selectedGuideId); if (!g) return;
  const v = evalNumericField(dom.inputGuidePos.value, g.type === "v" ? ab.canvasSize.width : ab.canvasSize.height);
  if (v == null) { dom.inputGuidePos.value = Math.round(g.pos); return; }
  History.checkpoint();
  g.pos = clamp(Math.round(v), 0, g.type === "v" ? ab.canvasSize.width : ab.canvasSize.height);
  Guides.update();
  ProjectStorage.scheduleAutosave();
  updateToolbar();
  dom.inputGuidePos.value = g.pos;   // the input keeps focus after Enter
}
function applyCanvasSize(sourceId) {
  const ab = getActiveArtboard(); if (!ab) return;
  let w = clamp(Math.round(evalNumericField(dom.inputCanvasW.value) ?? ab.canvasSize.width), 32, 2048);
  let h = clamp(Math.round(evalNumericField(dom.inputCanvasH.value) ?? ab.canvasSize.height), 32, 2048);
  if (state.canvasRatioLock) {                 // keep W:H when one side is edited
    const ratio = ab.canvasSize.height / ab.canvasSize.width;
    if (sourceId === "input-canvas-w") h = Math.round(w * ratio);
    else if (sourceId === "input-canvas-h") w = Math.round(h / ratio);
  }
  dom.inputCanvasW.value = w; dom.inputCanvasH.value = h;
  History.checkpoint();
  ab.canvasSize = { width: w, height: h };
  renderGrid();
  Scheduler.mark({ canvas: true, preview: true, gizmo: true });
  updateStatus(); updateToolbar();
  ProjectStorage.scheduleAutosave();
}

/* ============================== POPOVERS / MENU ============================== */
/* Only ONE popover can be open: each open closes the other. The popovers also
   close when the window itself loses focus (switching apps/tabs). */
/* Keep a popover inside the viewport: on narrow phones the trigger sits near
   the right edge, so anchor from the LEFT but never past innerWidth - width. */
function placePopover(el, btn, minWidth) {
  const rect = btn.getBoundingClientRect();
  el.style.top = (rect.bottom + 4) + "px";
  el.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - minWidth - 8)) + "px";
}
function openMenu() {
  closeViewPopover();
  placePopover(dom.menuPopover, $("btn-menu"), 240);
  dom.menuPopover.classList.remove("hidden");
  History.updateUndoMenu();
  $("menu-autosave").classList.toggle("checked", state.autosaveEnabled);
}
function closeMenu() { dom.menuPopover.classList.add("hidden"); }
function openHelpPopover() {
  closeMenu(); closeViewPopover();
  placePopover(dom.helpPopover, $("btn-help"), 240);
  dom.helpPopover.classList.remove("hidden");
}
function closeHelpPopover() { dom.helpPopover.classList.add("hidden"); }
function openShortcutsModal() {
  dom.shortcutsModal.classList.remove("hidden");
}
function closeShortcutsModal() {
  dom.shortcutsModal.classList.add("hidden");
}
/* ---- Save-project dialog (first Ctrl+S on a new project, and Ctrl+Shift+S).
   A different name RENAMES the active tab, then the project is saved under it
   and every later Ctrl+S goes into that file silently. */
function openSaveDialog() {
  const ab = getActiveArtboard();
  dom.saveNameInput.value = state.projectFileName || (ab ? ab.name : "pattern");
  dom.saveModal.classList.remove("hidden");
  dom.saveNameInput.focus(); dom.saveNameInput.select();
}
function closeSaveDialog() { dom.saveModal.classList.add("hidden"); }
async function confirmSaveDialog() {
  const name = ProjectStorage.sanitizeFileNameBase(dom.saveNameInput.value);
  if (!name) { dom.saveNameInput.select(); return; }   // empty after sanitize -> stay open
  closeSaveDialog();
  const ab = getActiveArtboard();
  if (ab && name !== ab.name) renameArtboard(ab.id, name);   // the tab follows the project name
  await saveProjectAs(name);
}
function openViewPopover() {
  closeMenu();
  placePopover(dom.viewPopover, dom.btnView, 250);
  applyViewUI();
  dom.viewPopover.classList.remove("hidden");
}
function closeViewPopover() { dom.viewPopover.classList.add("hidden"); }
/* ===== Layer context menu (right-click on a panel item OR a canvas layer).
   Same actions as the layer toolbar buttons — no duplicated logic. */
function showContextMenu(x, y) {
  const sel = getSelectedLayers(); if (!sel.length) return;
  const allHidden = sel.every(l => !l.visible);
  const allLocked = sel.every(l => l.locked);
  $("ctx-hide-label").textContent = allHidden ? "Show" : "Hide";
  $("ctx-lock-label").textContent = allLocked ? "Unlock" : "Lock";
  dom.contextMenu.style.left = "0px"; dom.contextMenu.style.top = "0px";
  dom.contextMenu.classList.remove("hidden");
  const r = dom.contextMenu.getBoundingClientRect();
  dom.contextMenu.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 6)) + "px";
  dom.contextMenu.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 6)) + "px";
}
function closeContextMenu() { dom.contextMenu.classList.add("hidden"); }
function handleContextAction(action) {
  closeContextMenu();
  if (action === "hide") toggleSelectedProp("visible");
  else if (action === "lock") toggleSelectedProp("locked");
  else if (action === "reset") resetTransformations();
  else if (action === "front") bringToFront();
  else if (action === "forward") bringForward();
  else if (action === "backward") sendBackward();
  else if (action === "bottom") sendToBack();
  else if (action === "duplicate") duplicateSelected();
  else if (action === "delete") deleteSelected();
}
function closeAllPopovers() { closeMenu(); closeViewPopover(); closeHelpPopover(); closeContextMenu(); }
function handleMenuAction(action) {
  switch (action) {
    case "new-artboard": addArtboard(); break;
    case "new-project": newProject(); break;
    case "save": smartSaveProject(); break;
    case "save-as": openSaveDialog(); break;
    case "open": dom.projectInput.click(); break;
    case "export": { const ab = getActiveArtboard(); if (ab) Renderer.exportPNG(ab); break; }
    case "undo": History.undo(); break;
    case "redo": History.redo(); break;
    case "autosave":
      state.autosaveEnabled = !state.autosaveEnabled;
      $("menu-autosave").classList.toggle("checked", state.autosaveEnabled);
      saveSettings();
      if (state.autosaveEnabled) ProjectStorage.scheduleAutosave();
      return;
  }
}

/* ============================== THEME / SIDEBAR ============================== */
function applyTheme(theme) {
  state.theme = theme;
  const actual = theme === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
  document.documentElement.setAttribute("data-theme", actual);
  // the View popover segment (and any open ruler) follows instantly
  if (dom.themeSeg) dom.themeSeg.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.tset === theme));
  Scheduler.mark({ rulers: true });
  try { localStorage.setItem("pattern-studio-theme", theme); } catch (err) {}
  saveSettings();
}
function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  dom.app.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  saveSettings();
  setTimeout(() => Scheduler.mark({ preview: true, rulers: true }), 200);   // after grid-column transition
}

/* ============================== SETTINGS ============================== */
function saveSettings() {
  try {
    localStorage.setItem("pattern-studio-settings", JSON.stringify({
      autosaveEnabled: state.autosaveEnabled, theme: state.theme,
      sidebarCollapsed: state.sidebarCollapsed, proportionalLock: state.proportionalLock,
      canvasRatioLock: state.canvasRatioLock,
      previewEditable: state.previewEditable, grid: state.grid,
      guides: state.guides, view: state.view,
    }));
  } catch (err) { /* ignore */ }
}
function loadSettings() {
  try {
    const raw = localStorage.getItem("pattern-studio-settings"); if (!raw) return;
    const s = JSON.parse(raw);
    state.autosaveEnabled = s.autosaveEnabled !== false;
    state.theme = s.theme || "system";
    state.sidebarCollapsed = !!s.sidebarCollapsed;
    state.proportionalLock = !!s.proportionalLock;
    state.canvasRatioLock = !!s.canvasRatioLock;
    state.previewEditable = s.previewEditable !== false;
    if (s.grid) state.grid = Object.assign(state.grid, s.grid);
    if (s.guides) state.guides = Object.assign(state.guides, s.guides);
    if (s.view) state.view = Object.assign(state.view, s.view);
  } catch (err) { /* ignore */ }
}

/* ============================== SCRUB INPUTS ==============================
   Figma-style numeric scrubbing: hover shows the <-> cursor; drag left/right
   on the input changes the value live (Ctrl = x10 step). A click WITHOUT
   movement focuses the field for typing instead. One History checkpoint is
   taken at the start of a scrub, not per pixel. */
/* Figma-style numeric scrubbing, ONE implementation shared by EVERY number
   field. The drag host is the WHOLE field — label/icon inside the input
   included — so the <-> cursor and the drag work everywhere on it. */
function enableScrub(input, apply) {
  if (!input) return;
  const host = input.closest(".sz-field, .tb-field") || input;
  input.classList.add("scrubbable");
  let s = null;
  host.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const v0 = parseFloat(input.value);
    s = { startX: e.clientX, v0: isFinite(v0) ? v0 : 0, moved: false, checkpointed: false };
    try { host.setPointerCapture(e.pointerId); } catch (err) { /* lost/synthetic pointer */ }
    e.preventDefault();   // no caret placement; a no-move click refocuses below
  });
  host.addEventListener("pointermove", (e) => {
    if (!s) return;
    const dx = e.clientX - s.startX;
    if (!s.moved && Math.abs(dx) < 3) return;
    s.moved = true;
    if (!s.checkpointed) { History.checkpoint(); s.checkpointed = true; }
    const mult = (e.ctrlKey || e.metaKey) ? 10 : 1;
    let v = s.v0 + dx * mult;
    const min = parseFloat(input.min), max = parseFloat(input.max);
    if (isFinite(min)) v = Math.max(min, v);
    if (isFinite(max)) v = Math.min(max, v);
    v = Math.round(v);
    input.value = v;
    apply(v);
  });
  const end = () => {
    if (!s) return;
    const moved = s.moved;
    s = null;
    if (moved) { ProjectStorage.scheduleAutosave(); updateToolbar(); }
    else { input.focus(); input.select(); }   // plain click -> type a value
  };
  host.addEventListener("pointerup", end);
  host.addEventListener("pointercancel", end);
}
/* ONE wiring for every number input: drag-to-scrub + commit on change/Enter.
   Layer W/H, rotation, opacity, canvas W/H, grid W/H, guide pos and bg alpha
   all go through exactly this path — no per-field special cases. */
function bindNumberField(input, { scrub, commit }) {
  if (!input) return;
  if (scrub) enableScrub(input, scrub);
  if (commit) {
    input.addEventListener("change", commit);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { commit(); input.blur(); } });
  }
}
/* ONE scrub helper per CONCEPT (not per field): layer size, canvas size. */
function layerSizeScrub(axis) {
  return (v) => {
    const l = getSelectedLayers()[0]; if (!l || l.locked) return;
    if (axis === "w") updateLayer(l.id, state.proportionalLock
      ? { width: v, height: Math.max(1, Math.round(v * (l.height / l.width))) }
      : { width: v });
    else updateLayer(l.id, state.proportionalLock
      ? { height: v, width: Math.max(1, Math.round(v * (l.width / l.height))) }
      : { height: v });
  };
}
function canvasSizeScrub(axis) {
  return (v) => {
    const ab = getActiveArtboard(); if (!ab) return;
    const cur = ab.canvasSize, lock = state.canvasRatioLock;
    const w = axis === "w" ? v : (lock ? Math.round(v * (cur.width / cur.height)) : cur.width);
    const h = axis === "h" ? v : (lock ? Math.round(v * (cur.height / cur.width)) : cur.height);
    ab.canvasSize = { width: clamp(w, 32, 2048), height: clamp(h, 32, 2048) };
    if (lock) (axis === "w" ? dom.inputCanvasH : dom.inputCanvasW).value = axis === "w" ? ab.canvasSize.height : ab.canvasSize.width;
    renderGrid(); Scheduler.mark({ canvas: true, preview: true, gizmo: true }); updateStatus();
  };
}
function setupScrubbableInputs() {
  bindNumberField(dom.inputWidth,  { scrub: layerSizeScrub("w"), commit: () => applyLayerSize("w") });
  bindNumberField(dom.inputHeight, { scrub: layerSizeScrub("h"), commit: () => applyLayerSize("h") });
  bindNumberField(dom.inputRotation, {
    scrub: (v) => { const l = getSelectedLayers()[0]; if (l && !l.locked) updateLayer(l.id, { rotation: normalizeAngle(v) }); },
    commit: applyRotationFromInput,
  });
  bindNumberField(dom.inputOpacity, {
    scrub: (v) => { const l = getSelectedLayers()[0]; if (l) updateLayer(l.id, { opacity: clamp(v, 0, 100) / 100 }); },
    commit: applyOpacityFromInput,
  });
  bindNumberField(dom.inputCanvasW, { scrub: canvasSizeScrub("w"), commit: () => applyCanvasSize("input-canvas-w") });
  bindNumberField(dom.inputCanvasH, { scrub: canvasSizeScrub("h"), commit: () => applyCanvasSize("input-canvas-h") });
  bindNumberField(dom.inputBgAlpha, {
    scrub: (v) => { const ab = getActiveArtboard(); if (!ab) return; ab.bgAlpha = clamp(v, 0, 100); Scheduler.mark({ canvas: true, preview: true }); },
    commit: () => {
      const ab = getActiveArtboard(); if (!ab) return;
      const v = clamp(evalNumericField(dom.inputBgAlpha.value) ?? 0, 0, 100);
      History.checkpoint();
      ab.bgAlpha = v; dom.inputBgAlpha.value = Math.round(v);
      Scheduler.mark({ canvas: true, preview: true });
      ProjectStorage.scheduleAutosave();
    },
  });
  bindNumberField(dom.gpSizeW, { scrub: (v) => { state.grid.sizeW = clamp(v, 4, 512); renderGrid(); updateGridStatus(); }, commit: applyGridSize });
  bindNumberField(dom.gpSizeH, { scrub: (v) => { state.grid.sizeH = clamp(v, 4, 512); renderGrid(); updateGridStatus(); }, commit: applyGridSize });
  bindNumberField(dom.inputGuidePos, {
    scrub: (v) => {
      const ab = getActiveArtboard(); if (!ab) return;
      const g = (ab.guides || []).find(x => x.id === state.selectedGuideId); if (!g) return;
      g.pos = clamp(Math.round(v), 0, g.type === "v" ? ab.canvasSize.width : ab.canvasSize.height);
      Guides.update();
    },
    commit: applyGuidePosFromInput,
  });
}

/* ============================== KEYBOARD ============================== */
function handleKeyDown(e) {
  const mod = e.ctrlKey || e.metaKey;
  // Global app shortcuts are matched by e.code — the PHYSICAL key — so they
  // survive any keyboard layout (on Cyrillic the Z key reports e.key "я",
  // which made every letter shortcut die until the layout was switched back).
  // Every one calls preventDefault() so the browser never acts on them
  // (bookmarks, print, reset zoom, first tab, ...).
  if (mod && e.altKey && !e.shiftKey && e.code === "KeyN") { e.preventDefault(); addArtboard(); return; }
  if (mod && !e.altKey && e.code === "KeyS") {
    e.preventDefault();
    if (e.shiftKey) openSaveDialog();   // Ctrl+Shift+S = Save As (rename the tab / retarget the file)
    else smartSaveProject();            // Ctrl+S = dialog for a never-saved project, then silent saves
    return;
  }
  if (mod && !e.shiftKey && !e.altKey && e.code === "KeyO") { e.preventDefault(); dom.projectInput.click(); return; }
  if (mod && e.shiftKey && !e.altKey && e.code === "KeyE") { e.preventDefault(); const ab = getActiveArtboard(); if (ab) Renderer.exportPNG(ab); return; }
  if (mod && !e.altKey && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) History.redo(); else History.undo(); return; }
  if (mod && !e.shiftKey && !e.altKey && e.code === "KeyY") { e.preventDefault(); History.redo(); return; }
  if (mod && !e.shiftKey && !e.altKey && e.code === "KeyP") { e.preventDefault(); togglePreviewMode(); return; }
  if (mod && !e.shiftKey && !e.altKey && e.code === "KeyE") { e.preventDefault(); togglePreviewEditable(); return; }
  if (mod && !e.shiftKey && !e.altKey && e.code === "KeyD") { e.preventDefault(); duplicateSelected(); return; }
  if (mod && !e.shiftKey && !e.altKey && e.code === "KeyA") { e.preventDefault(); selectAllLayers(); return; }
  if (mod && e.shiftKey && !e.altKey && e.code === "KeyG") { e.preventDefault(); toggleSnap(); return; }
  if (mod && !e.shiftKey && !e.altKey && e.code === "Quote") { e.preventDefault(); toggleGrid(); return; }
  if (mod && !e.altKey && (e.code === "Digit0" || e.code === "Numpad0")) { e.preventDefault(); zoomToFit(); return; }        // fit to screen
  if (mod && !e.altKey && (e.code === "Digit1" || e.code === "Numpad1")) { e.preventDefault(); zoom100Centered(); return; }  // 100% + centered
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
  if (e.code === "Space" && !state.spaceDown) { state.spaceDown = true; dom.artboardArea.classList.add("panning"); e.preventDefault(); return; }
  if (e.code === "Slash" && !e.ctrlKey && !e.altKey && !e.metaKey) {   // shortcuts sheet ("?" on en / "?" keys on other layouts)
    e.preventDefault();
    if (dom.shortcutsModal.classList.contains("hidden")) openShortcutsModal(); else closeShortcutsModal();
    return;
  }
  if (e.code === "Delete" || e.code === "Backspace") {
    if (state.selectedGuideId) { e.preventDefault(); deleteGuide(state.selectedGuideId); return; }
    if (state.selectedLayerIds.length > 0) { e.preventDefault(); deleteSelected(); }
    return;
  }
  if (e.code === "Escape") {
    e.preventDefault();
    if (!dom.shortcutsModal.classList.contains("hidden")) { closeShortcutsModal(); return; }
    if (!dom.saveModal.classList.contains("hidden")) { closeSaveDialog(); return; }
    if (state.selectedGuideId) { state.selectedGuideId = null; Guides.updateSelection(); return; }
    selectLayer(null); closeAllPopovers(); return;
  }
  // z-order: [ / ] = one step down / up, Ctrl+[ / Ctrl+] = to the very bottom / top
  if (e.code === "BracketLeft") { e.preventDefault(); if (mod) sendToBack(); else sendBackward(); return; }
  if (e.code === "BracketRight") { e.preventDefault(); if (mod) bringToFront(); else bringForward(); return; }
  const sel = getTransformableLayers();   // arrow-key nudging skips locked layers
  if (sel.length > 0) {
    const step = e.shiftKey ? 10 : 1;
    let dx = 0, dy = 0;
    if (e.code === "ArrowLeft") dx = -step;
    else if (e.code === "ArrowRight") dx = step;
    else if (e.code === "ArrowUp") dy = -step;
    else if (e.code === "ArrowDown") dy = step;
    else return;
    e.preventDefault();
    if (!state._kbCheckpoint) { History.checkpoint(); state._kbCheckpoint = true; }
    sel.forEach(l => { l.x += dx; l.y += dy; });
    const gb = state.groupBox;   // a ROTATED remembered frame follows the nudge
    if (gb && gb.rot !== 0 && gb.key === groupKeyOf(sel.map(l => l.id))) { gb.cx += dx; gb.cy += dy; }
    Scheduler.mark({ canvas: true });
    ProjectStorage.scheduleAutosave();
  }
}
function handleKeyUp(e) {
  if (e.code === "Space") { state.spaceDown = false; dom.artboardArea.classList.remove("panning"); }
  if (state._kbCheckpoint) state._kbCheckpoint = false;
}
function handleWheel(e) {
  const ab = getActiveArtboard(); if (!ab) return;
  e.preventDefault();
  const rect = dom.artboardArea.getBoundingClientRect();
  const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
  if (e.ctrlKey || e.metaKey) { setZoom(ab.zoom * Math.pow(1.0015, -e.deltaY), cx, cy); return; }
  if (e.shiftKey) setPan(ab.pan.x - e.deltaY, ab.pan.y);
  else setPan(ab.pan.x - e.deltaX, ab.pan.y - e.deltaY);
}

/* ============================== FILE DROP / PASTE ============================== */
function setupFileDrop() {
  dom.artboardArea.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (Array.from(e.dataTransfer.types).includes("Files")) dom.artboardArea.classList.add("drag-over");
  });
  dom.artboardArea.addEventListener("dragleave", (e) => { if (e.target === dom.artboardArea) dom.artboardArea.classList.remove("drag-over"); });
  dom.artboardArea.addEventListener("drop", (e) => {
    e.preventDefault(); dom.artboardArea.classList.remove("drag-over");
    if (e.dataTransfer.files && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
    else if (e.dataTransfer.getData("text/plain")) { /* layer reorder from panel — handled there */ }
  });
  window.addEventListener("dragover", (e) => { if (!dom.artboardArea.contains(e.target)) e.preventDefault(); });
  window.addEventListener("drop", (e) => e.preventDefault());
}
function setupPasteListener() {
  window.addEventListener("paste", (e) => {
    const items = e.clipboardData && e.clipboardData.items; if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
}

/* ============================== REFRESH HELPERS ============================== */
function renderAfterSelectionChange() {
  Gizmo.update();
  renderLayersPanel();
  updateToolbar();
  updateStatus();
}
function refreshAfterStructureChange() {
  renderLayersPanel(); renderTabs();
  updateToolbar(); updateStatus();
  Gizmo.update();
  Scheduler.mark({ canvas: true, preview: true });
  gcAssets();
  ProjectStorage.scheduleAutosave();
}
function refreshAfterUndo() {
  state.groupBox = null;   // an undone group frame position/size is stale
  renderLayersPanel(); renderTabs();
  updateToolbar(); updateStatus();
  applyPreviewModeClass();
  renderGrid();
  updateWorldTransform();
  Gizmo.update();
  Guides.sync();
  Scheduler.mark({ canvas: true, preview: true });
  ProjectStorage.scheduleAutosave();
}
function refreshAll() {
  applyPreviewModeClass();
  updateWorldTransform();
  renderLayersPanel(); renderTabs();
  updateToolbar(); updateStatus();
  applyViewUI();
  Gizmo.update();
  Guides.sync();
  Scheduler.mark({ canvas: true, preview: true });
}

/* ============================== WIRE-UP ============================== */
function wireEvents() {
  dom.fileInput.addEventListener("change", (e) => { if (e.target.files.length) addFiles(e.target.files); e.target.value = ""; });
  dom.projectInput.addEventListener("change", (e) => { if (e.target.files.length) openProjectFile(e.target.files[0]); e.target.value = ""; });

  $("btn-menu").addEventListener("click", (e) => {
    e.stopPropagation();
    if (dom.menuPopover.classList.contains("hidden")) openMenu(); else closeMenu();
  });
  // HELP popover: one item — the keyboard-shortcuts bottom sheet
  $("btn-help").addEventListener("click", (e) => {
    e.stopPropagation();
    if (dom.helpPopover.classList.contains("hidden")) openHelpPopover(); else closeHelpPopover();
  });
  dom.helpPopover.addEventListener("click", (e) => {
    const item = e.target.closest(".menu-item"); if (!item) return;
    if (item.dataset.action === "shortcuts") { closeHelpPopover(); openShortcutsModal(); }
  });
  $("btn-shortcuts-close").addEventListener("click", closeShortcutsModal);
  dom.shortcutsModal.querySelector(".sc-backdrop").addEventListener("click", closeShortcutsModal);
  // save-project dialog: Save / Cancel / backdrop / Enter / Esc
  $("btn-save-ok").addEventListener("click", confirmSaveDialog);
  $("btn-save-cancel").addEventListener("click", closeSaveDialog);
  $("btn-save-close").addEventListener("click", closeSaveDialog);
  dom.saveModal.querySelector(".sc-backdrop").addEventListener("click", closeSaveDialog);
  dom.saveNameInput.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") confirmSaveDialog();
    else if (e.key === "Escape") closeSaveDialog();
  });
  dom.menuPopover.addEventListener("click", (e) => {
    const item = e.target.closest(".menu-item"); if (!item || item.classList.contains("disabled")) return;
    const action = item.dataset.action;
    if (action === "autosave") { handleMenuAction(action); return; }
    handleMenuAction(action); closeMenu();
  });
  dom.viewPopover.addEventListener("click", (e) => {
    const row = e.target.closest(".gp-row[data-gp]"); if (!row) return;
    const key = row.dataset.gp;
    if (key === "grid") toggleGrid();
    else if (key === "snap") toggleSnap();
    else if (key === "axes") { state.grid.emphasizeAxes = !state.grid.emphasizeAxes; applyViewUI(); }
    else if (key === "guides-snap") { state.guides.snapEnabled = !state.guides.snapEnabled; applyViewUI(); }
    else if (key === "rulers") { state.view.rulers = !state.view.rulers; applyViewUI(); }
    else if (key === "dots") { state.view.artboardDots = !state.view.artboardDots; applyViewUI(); }
  });
  dom.btnCanvasLock.addEventListener("click", () => {
    state.canvasRatioLock = !state.canvasRatioLock;
    applyViewUI();
  });
  if (dom.themeSeg) dom.themeSeg.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tset]"); if (!b) return;
    applyTheme(b.dataset.tset);
  });
  // grid size fields: wired in setupScrubbableInputs (bindNumberField)
  dom.gpStyle.addEventListener("change", () => { state.grid.style = dom.gpStyle.value; applyViewUI(); });
  dom.gpGridColor.addEventListener("input", () => { state.grid.color = dom.gpGridColor.value; applyViewUI(); });
  dom.gpGuideColor.addEventListener("input", () => { state.guides.color = dom.gpGuideColor.value; applyViewUI(); });

  document.addEventListener("click", (e) => {
    if (!dom.menuPopover.contains(e.target) && !$("btn-menu").contains(e.target)) closeMenu();
    if (!dom.viewPopover.contains(e.target) && !dom.btnView.contains(e.target)) closeViewPopover();
    if (!dom.helpPopover.contains(e.target) && !$("btn-help").contains(e.target)) closeHelpPopover();
    if (!dom.contextMenu.contains(e.target)) closeContextMenu();
  });

  dom.btnAddLayer.addEventListener("click", () => dom.fileInput.click());
  dom.btnTrash.addEventListener("click", deleteSelected);
  dom.btnUndo.addEventListener("click", () => History.undo());
  dom.btnRedo.addEventListener("click", () => History.redo());
  $("btn-collapse-sidebar").addEventListener("click", toggleSidebar);
  dom.btnView.addEventListener("click", (e) => {
    e.stopPropagation();
    if (dom.viewPopover.classList.contains("hidden")) openViewPopover(); else closeViewPopover();
  });
  dom.previewEditBtn.addEventListener("click", togglePreviewEditable);

  $("btn-flip-h").addEventListener("click", actFlipH);
  $("btn-flip-v").addEventListener("click", actFlipV);
  // alignment toolbar (multi-selection): one delegated listener for all 8 buttons
  dom.alignProps.addEventListener("click", (e) => {
    const b = e.target.closest("[data-align]"); if (!b || b.disabled) return;
    alignAction(b.dataset.align);
  });
  // group visibility / lock / reset — the SAME actions the context menu uses
  $("btn-hide").addEventListener("click", () => toggleSelectedProp("visible"));
  $("btn-lock-layer").addEventListener("click", () => toggleSelectedProp("locked"));
  $("btn-reset-transform").addEventListener("click", () => resetTransformations());
  dom.contextMenu.addEventListener("click", (e) => {
    const item = e.target.closest(".menu-item[data-ctx]"); if (!item) return;
    handleContextAction(item.dataset.ctx);
  });
  $("btn-duplicate").addEventListener("click", duplicateSelected);
  $("btn-delete").addEventListener("click", () => {
    if (state.selectedGuideId) deleteGuide(state.selectedGuideId);   // selected guide first
    else deleteSelected();
  });
  dom.btnLock.addEventListener("click", () => { state.proportionalLock = !state.proportionalLock; updateToolbar(); saveSettings(); });

  // every number field (layer W/H, rotation, opacity, canvas W/H, grid W/H,
  // guide pos, bg alpha) is wired ONCE, in setupScrubbableInputs()
  setupScrubbableInputs();
  window.addEventListener("blur", closeAllPopovers);   // popover dies with window focus
  dom.bgPick.addEventListener("input", (e) => {
    const ab = getActiveArtboard(); if (!ab) return;
    History.checkpoint();
    ab.backgroundColor = e.target.value;
    if (ab.bgAlpha === 0) ab.bgAlpha = 100;      // picking a color makes it visible
    Scheduler.mark({ canvas: true, preview: true });
    updateToolbar();
    ProjectStorage.scheduleAutosave();
  });
  // bg alpha field: wired in setupScrubbableInputs (bindNumberField)
  $("btn-preview").addEventListener("click", togglePreviewMode);

  $("btn-zoom-in").addEventListener("click", () => { const ab = getActiveArtboard(); if (ab) setZoom(ab.zoom * 1.25); });
  $("btn-zoom-out").addEventListener("click", () => { const ab = getActiveArtboard(); if (ab) setZoom(ab.zoom / 1.25); });
  $("btn-zoom-fit").addEventListener("click", zoomToFit);
  $("btn-zoom-reset").addEventListener("click", zoom100Centered);

  dom.artboardArea.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  dom.artboardArea.addEventListener("wheel", handleWheel, { passive: false });
  dom.artboardArea.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const ab = getActiveArtboard();
    if (!ab || (ab.previewMode && !state.previewEditable)) return;
    const pick = pickLayerAt(getMouseWorld(e));
    if (pick) {
      if (!state.selectedLayerIds.includes(pick.layer.id)) selectLayer(pick.layer.id, { additive: e.ctrlKey || e.metaKey });
      showContextMenu(e.clientX, e.clientY);
    }
    // right-click on empty space: native menu suppressed, nothing to show
  });
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);

  setupFileDrop();
  setupPasteListener();
  window.addEventListener("beforeunload", () => { if (state.autosaveEnabled) ProjectStorage.autosaveNow().catch(() => {}); });
  window.addEventListener("resize", () => Scheduler.mark({ preview: true, rulers: true }));
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (state.theme === "system") applyTheme("system"); });
}

/* ============================== INIT ============================== */
async function init() {
  loadSettings();
  applyTheme(state.theme);
  dom.app.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  wireEvents();
  const restored = await ProjectStorage.restoreAutosave();
  if (!restored) {
    state.artboards = [newArtboard()];
    state.activeArtboardId = state.artboards[0].id;
  }
  History.clear();
  History.checkpoint();
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.markFileSaved();   // boot baseline: tab dots start clean
  // Closing with unsaved changes: with browser autosave OFF the work would be
  // LOST, so the browser's leave-confirm asks first. (Autosave ON -> the state
  // is already in IndexedDB and reopens safely, no prompt.)
  window.addEventListener("beforeunload", (e) => {
    if (!state.autosaveEnabled && ProjectStorage.anyDirty()) { e.preventDefault(); e.returnValue = ""; }
  });
}
init();

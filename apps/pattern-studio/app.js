"use strict";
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
  ghostCanvas: $("ghost-canvas"),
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
  layoutModal: $("layout-modal"), lyName: $("ly-name"), lyPreset: $("ly-preset"),
  lyUnit: $("ly-unit"), lyDpi: $("ly-dpi"), lyDpiRow: $("ly-dpi-row"),
  lyW: $("ly-w"), lyH: $("ly-h"), lyPortrait: $("ly-portrait"), lyLandscape: $("ly-landscape"),
  lyPattern: $("ly-pattern"),
  patpickModal: $("patpick-modal"), patpickList: $("patpick-list"), btnPatpickOk: $("btn-patpick-ok"),
  addPopover: $("add-popover"),
  canvasProps: $("canvas-props"),
  sidePatterns: $("side-patterns"), sideLayouts: $("side-layouts"),
  sideTitle: $("side-title"), sideCount: $("side-count"),
  btnNewBoard: $("btn-new-board"), boardList: $("board-list"),
  btnLock: $("btn-lock"), inputCanvasW: $("input-canvas-w"), inputCanvasH: $("input-canvas-h"),
  btnCanvasLock: $("btn-canvas-lock"), bgPick: $("canvas-bg-pick"), inputBgAlpha: $("input-canvas-bg-alpha"),
  tabsBar: $("tabs-bar"), layerControls: $("layer-controls"),
  layerControlsDivider: $("layer-controls-divider"), layerProps: $("layer-props"),
  inputPosX: $("input-pos-x"), inputPosY: $("input-pos-y"),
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

/* ============================== STATE ==============================
   One TAB = one project. A project = its own patterns + layouts (artboards),
   its own file name, dirty baseline and undo history. The sidebar switches
   between the project's Patterns and Layouts; the canvas always shows the
   active artboard of the active project. */
const state = {
  projects: [], activeProjectId: null,
  selectedLayerIds: [], lastClickedLayerId: null, selectedGuideId: null,
  interaction: null, spaceDown: false, proportionalLock: false, canvasRatioLock: false,
  groupBox: null,   // multi-selection transform frame { key, cx, cy, w, h, rot } — survives rotation
  previewEditable: true, autosaveEnabled: true, particleMode: false,
  theme: "system", sidebarCollapsed: false,
  grid: { visible: false, snapEnabled: false, sizeW: 50, sizeH: 50, style: "lines", emphasizeAxes: true, color: "#9e9e9e" },
  guides: { color: "#18a0ff", snapEnabled: true },     // guide line color + snapping layers to guides
  view: { rulers: true, artboardDots: true, ghosts: false }, // rulers + dotted artboard background + layers beyond canvas
  _kbCheckpoint: false,
};

function activeProject() { return state.projects.find(p => p.id === state.activeProjectId) || null; }
function getActiveArtboard() {
  const p = activeProject(); if (!p) return null;
  return p.artboards.find(a => a.id === p.activeId) || null;
}
/* A layout's pattern layer points at a PATTERN artboard of the same project. */
function patternArtboardById(id) {
  const p = activeProject(); if (!p || !id) return null;
  const a = p.artboards.find(x => x.id === id);
  return a && a.kind !== "layout" ? a : null;
}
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
/* Union AABB of the given layers (or plain start objects {x,y,w,h}). A
   group contributes the AABB of its whole subtree (it has no own geometry). */
function getGroupAABB(layers) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let any = false;
  layers.forEach(l => {
    const b = (typeof l.type === "string" || typeof l.kind === "string") ? layerWorldAABB(l) : null;
    if (b) {
      minX = Math.min(minX, b.left); minY = Math.min(minY, b.top);
      maxX = Math.max(maxX, b.right); maxY = Math.max(maxY, b.bottom); any = true;
    } else if (l.x != null && l.width != null) {
      const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
      const r = degToRad(l.rotation), cos = Math.cos(r), sin = Math.sin(r);
      const hw = l.width / 2, hh = l.height / 2;
      [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(([dx, dy]) => {
        const wx = cx + dx * cos - dy * sin, wy = cy + dx * sin + dy * cos;
        if (wx < minX) minX = wx; if (wy < minY) minY = wy;
        if (wx > maxX) maxX = wx; if (wy > maxY) maxY = wy;
      });
      any = true;
    }   // an empty folder has no geometry of its own — contributes nothing
  });
  if (!any) return { x: 0, y: 0, width: 0, height: 0 };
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
   Autosave: EVERY open project tab persisted to IndexedDB (blobs natively).
   ===================================================================== */
const ProjectStorage = (() => {
  const APP_TAG = "pattern-studio";
  const VERSION = 4;
  const IDB_NAME = "pattern-studio-idb", IDB_STORE = "project", IDB_KEY = "current";

  function layerJSON(l) {
    const o = { id: l.id, assetId: l.assetId, name: l.name, x: l.x, y: l.y, width: l.width, height: l.height,
               rotation: l.rotation, opacity: l.opacity, visible: l.visible, flipH: l.flipH, flipV: l.flipV, locked: !!l.locked };
    if (l.type === "group") {          // a plain folder row: no geometry, no asset
      o.type = "group"; o.collapsed = !!l.collapsed;
      if (l.parentId) o.parentId = l.parentId;
    } else if (l.kind === "pattern") {           // pattern layer: a pattern artboard as a page-filling layer
      o.kind = "pattern"; o.patternId = l.patternId || null;
      o.hiddenParticles = (l.hiddenParticles && typeof l.hiddenParticles === "object") ? { ...l.hiddenParticles } : {};
      if (l.parentId) o.parentId = l.parentId;
    } else if (l.parentId || l.parentLayerId) {  // extracted particle: rides its pattern layer
      o.parentId = l.parentId || l.parentLayerId;
    }
    return o;
  }
  function guideJSON(g) { return { id: g.id, type: g.type, pos: g.pos }; }
  function artboardJSON(ab) {
    return {
      id: ab.id, name: ab.name, kind: ab.kind || "pattern",
      canvasSize: { ...ab.canvasSize },
      backgroundColor: ab.backgroundColor, bgAlpha: ab.bgAlpha, previewMode: !!ab.previewMode,
      layers: ab.layers.map(layerJSON),
      guides: (ab.guides || []).map(guideJSON),
    };
  }
  /* Autosave payload entry for ONE project (the file gets the same artboards). */
  function projectLite(p) {
    return {
      name: p.name || "Project", projectFileName: p.projectFileName || null,
      side: p.side === "layout" ? "layout" : "pattern",
      lastPatternId: p.lastPatternId || null, lastLayoutId: p.lastLayoutId || null,
      activeId: p.activeId || null, savedSigs: p.savedSigs || null,
      artboards: p.artboards.map(artboardJSON),
    };
  }
  /* Assets referenced by one project / by every open project. */
  function usedAssets(p) {
    const map = new Map();
    (p ? [p] : []).forEach(pr => pr.artboards.forEach(ab => ab.layers.forEach(l => {
      const a = AssetManager.get(l.assetId); if (a) map.set(a.id, a);
    })));
    return map;
  }
  function usedAssetsAll() {
    const map = new Map();
    state.projects.forEach(p => p.artboards.forEach(ab => ab.layers.forEach(l => {
      const a = AssetManager.get(l.assetId); if (a) map.set(a.id, a);
    })));
    return map;
  }
  function assetMeta(records) {
    return records.map(a => ({ id: a.id, name: a.name, type: a.type, file: "images/" + a.id + extFor(a.type) }));
  }

  /* ---- Export: build the archive as a Blob (never a Base64 string) ---- */
  async function buildZipBlob(p) {
    const proj = p || activeProject(); if (!proj) throw new Error("No project");
    const records = [...usedAssets(proj).values()];
    const meta = {
      app: APP_TAG, version: VERSION, savedAt: new Date().toISOString(),
      activeArtboardId: proj.activeId,
      artboards: proj.artboards.map(artboardJSON),
    };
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
  /* Saved file name = the PROJECT's name (what its tab shows), not a generic
     dated name. Forbidden filename characters are replaced, the result is
     trimmed and de-dotted; an empty/unusable name falls back to "pattern". */
  function sanitizeFileNameBase(name) {
    return (String(name || ""))
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/[\s.]+$/, "")
      .trim()
      .slice(0, 64);
  }
  async function saveProjectToFile(nameBase, p) {
    const proj = p || activeProject(); if (!proj) return;
    const blob = await buildZipBlob(proj);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = (sanitizeFileNameBase(nameBase) || sanitizeFileNameBase(proj.name) || "pattern") + ".ptrn";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---- Unsaved-changes tracking: a project TAB shows a dot while any of its
     artboards differs from the last state SAVED TO A FILE. The comparison is
     a deterministic content signature (no ids-of-the-moment, no zoom/pan —
     view state lives only in memory). Autosave-to-browser is NOT a file save
     and never clears the dots. */
  function artboardSig(ab) {
    return JSON.stringify([
      ab.kind || "pattern", ab.name, ab.canvasSize.width, ab.canvasSize.height, ab.backgroundColor, ab.bgAlpha, !!ab.previewMode,
      ab.layers.map(l => [l.type || 0, l.kind || 0, l.assetId || 0, l.patternId || 0, l.parentId || l.parentLayerId || 0, l.name,
        l.x || 0, l.y || 0, l.width || 0, l.height || 0, l.rotation || 0, l.opacity, l.visible, l.flipH, l.flipV, l.locked,
        l.kind === "pattern" ? JSON.stringify(l.hiddenParticles || {}) : 0]),
      (ab.guides || []).map(g => [g.type, g.pos]),
    ]);
  }
  function recomputeDirty() {
    let changed = false;
    state.projects.forEach(p => {
      const next = new Set();
      if (p.savedSigs) {
        // structural change: an artboard that IS in the saved file is gone
        // (closed) -> the whole project differs from the file
        const struct = Object.keys(p.savedSigs).some(id => !p.artboards.some(ab => ab.id === id));
        p._structDirty = struct;
        p.artboards.forEach(ab => { if (struct || p.savedSigs[ab.id] !== artboardSig(ab)) next.add(ab.id); });
      } else p._structDirty = false;
      const prev = p._dirty;
      if (!prev || prev.size !== next.size || [...next].some(id => !prev.has(id))) changed = true;
      p._dirty = next;
    });
    if (changed && typeof renderTabs === "function") renderTabs();   // dots live on the tabs
  }
  function markFileSaved(p) {           // baseline = the current content (file save / open / fresh boot)
    const proj = p || activeProject(); if (!proj) return;
    proj.savedSigs = {};
    proj.artboards.forEach(ab => { proj.savedSigs[ab.id] = artboardSig(ab); });
    recomputeDirty();
  }
  function isProjectDirty(p) { return !!(p && ((p._dirty && p._dirty.size) || p._structDirty)); }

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

  /* ---- Meta -> runtime objects ---- */
  function layerFromMeta(l) {
    if (l.type === "group") {   // plain folder
      return { id: l.id || uid("grp"), type: "group", name: l.name || "Group", visible: l.visible !== false,
               locked: !!l.locked, collapsed: !!l.collapsed, parentId: l.parentId || null };
    }
    const o = {
      id: l.id || uid("layer"), assetId: l.assetId, name: l.name || "Layer",
      x: l.x || 0, y: l.y || 0, width: l.width || 100, height: l.height || 100,
      rotation: l.rotation || 0, opacity: typeof l.opacity === "number" ? l.opacity : 1,
      visible: l.visible !== false, flipH: !!l.flipH, flipV: !!l.flipV, locked: !!l.locked,
    };
    if (l.kind === "pattern") {
      o.kind = "pattern"; o.patternId = l.patternId || null; o.assetId = undefined;
      o.hiddenParticles = (l.hiddenParticles && typeof l.hiddenParticles === "object") ? { ...l.hiddenParticles } : {};
    }
    if (l.parentId || l.parentLayerId) o.parentId = l.parentId || l.parentLayerId;   // v3 used parentLayerId
    return o;
  }
  function artboardFromMeta(m) {
    const isLay = m.kind === "layout";
    const transparent = m.backgroundColor === "transparent" || !m.backgroundColor;
    const ab = {
      id: m.id || uid("ab"), name: m.name || (isLay ? "Layout" : "Pattern"), kind: isLay ? "layout" : "pattern",
      canvasSize: m.canvasSize || { width: 400, height: 400 },
      backgroundColor: transparent ? "#ffffff" : m.backgroundColor,
      bgAlpha: transparent ? 0 : (typeof m.bgAlpha === "number" ? m.bgAlpha : 100),
      layers: (m.layers || []).map(layerFromMeta),
      guides: (m.guides || []).map(g => ({ id: g.id || uid("guide"), type: g.type === "v" ? "v" : "h", pos: g.pos || 0 })),
      zoom: 1, pan: { x: 0, y: 0 }, previewMode: false,
    };
    // v2 -> v3: a layout's single pattern fill becomes a pattern LAYER
    // (its extracted particles' hidden map moves onto that layer)
    if (isLay && m.patternId) {
      ab.layers.unshift({
        id: uid("layer"), kind: "pattern", patternId: m.patternId, name: "Pattern",
        x: 0, y: 0, width: 400, height: 400, rotation: 0, opacity: 1, visible: true,
        flipH: false, flipV: false, locked: false,
        hiddenParticles: (m.hiddenParticles && typeof m.hiddenParticles === "object") ? { ...m.hiddenParticles } : {},
        _mig: true,   // resolved to the pattern's tile size once the whole project is built
      });
    }
    return ab;
  }
  /* Resolve a project's runtime invariants: pattern-layer names from their
   patterns (their BOX is their own — resizable), a valid activeId and side,
   lastPattern/lastLayout. */
  function normalizeProject(p) {
    // v2 legacy fills: the migrated pattern layer takes the tile size + name
    // of its pattern (knowable only once every artboard is built)
    p.artboards.forEach(ab => {
      if (ab.kind !== "layout") return;
      ab.layers.forEach(l => {
        if (l.kind !== "pattern" || !l._mig) return;
        delete l._mig;
        const pat = p.artboards.find(a => a.id === l.patternId && a.kind !== "layout");
        if (pat) {
          l.width = pat.canvasSize.width; l.height = pat.canvasSize.height;
          if (!l.name || l.name === "Pattern") l.name = pat.name;
        }
      });
    });
    p.artboards.forEach(ab => {
      if (ab.kind !== "layout") return;
      ab.layers.forEach(l => {
        if (l.kind !== "pattern") return;
        const pat = p.artboards.find(a => a.id === l.patternId && a.kind !== "layout");
        if (pat && (!l.name || l.name === "Pattern")) l.name = pat.name;
        if (!l.hiddenParticles || typeof l.hiddenParticles !== "object") l.hiddenParticles = {};
      });
    });
    if (!p.artboards.some(a => a.id === p.activeId)) {
      const keep = p.artboards.find(a => a.id === p.lastPatternId) || p.artboards.find(a => a.id === p.lastLayoutId);
      p.activeId = keep ? keep.id : (p.artboards[0] || {}).id || null;
    }
    const act = p.artboards.find(a => a.id === p.activeId);
    if (act) {
      p.side = act.kind === "layout" ? "layout" : "pattern";
      if (act.kind === "layout") p.lastLayoutId = act.id; else p.lastPatternId = act.id;
    }
    if (p.lastPatternId && !p.artboards.some(a => a.id === p.lastPatternId && a.kind !== "layout"))
      p.lastPatternId = (p.artboards.find(a => a.kind !== "layout") || {}).id || null;
    if (p.lastLayoutId && !p.artboards.some(a => a.id === p.lastLayoutId && a.kind === "layout"))
      p.lastLayoutId = (p.artboards.find(a => a.kind === "layout") || {}).id || null;
    if (!p._dirty) p._dirty = new Set();
  }
  function projectFromLite(pl) {         // autosave payload item -> project shell
    const p = newProjectShell(pl.name);
    p.projectFileName = pl.projectFileName || null;
    p.artboards = (pl.artboards || []).map(artboardFromMeta);
    p.side = pl.side === "layout" ? "layout" : "pattern";
    p.lastPatternId = pl.lastPatternId || null;
    p.lastLayoutId = pl.lastLayoutId || null;
    p.activeId = pl.activeId || null;
    p.savedSigs = (pl.savedSigs && typeof pl.savedSigs === "object") ? pl.savedSigs : null;
    normalizeProject(p);
    return p;
  }
  /* File meta (readProjectFile) -> activated project. A pristine fresh
     project is replaced in place; anything else opens as a NEW TAB. */
  function applyProject(meta) {
    const p = newProjectShell("pattern");
    p.artboards = (meta.artboards || []).map(artboardFromMeta);
    p.activeId = meta.activeArtboardId && p.artboards.some(a => a.id === meta.activeArtboardId)
      ? meta.activeArtboardId : (p.artboards[0] || {}).id || null;
    normalizeProject(p);
    const cur = activeProject();
    const pristine = cur && !cur.projectFileName && cur.artboards.length === 1
      && cur.artboards[0].kind !== "layout" && !cur.artboards[0].layers.length && !isProjectDirty(cur);
    if (pristine) { p.id = cur.id; state.projects[state.projects.indexOf(cur)] = p; }
    else state.projects.push(p);
    state.activeProjectId = p.id;
    state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
    return p;
  }

  /* ---- Autosave to IndexedDB (Blob-native, no Base64) — ALL open projects ---- */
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
      const records = [...usedAssetsAll().values()];
      const payload = {
        savedAt: Date.now(), activeProjectId: state.activeProjectId,
        projects: state.projects.map(projectLite),
        blobs: records.map(a => ({ id: a.id, name: a.name, type: a.type, blob: a.blob })),
      };
      const db = await idb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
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
      if (!payload || !Array.isArray(payload.projects) || !payload.projects.length) return false;
      for (const rec of payload.blobs || []) await AssetManager.fromBlob(rec.blob, rec.name, rec.id);
      state.projects = payload.projects.map(projectFromLite);
      state.activeProjectId = payload.activeProjectId && state.projects.some(p => p.id === payload.activeProjectId)
        ? payload.activeProjectId : state.projects[0].id;
      return true;
    } catch (err) { console.warn("Autosave restore failed:", err); return false; }
  }
  async function clearAutosave() {
    try {
      const db = await idb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
      });
      db.close();
    } catch (err) { /* ignore */ }
  }

  return { buildZipBlob, saveProjectToFile, readProjectFile, applyProject, projectFromLite, normalizeProject,
           scheduleAutosave, autosaveNow, restoreAutosave, clearAutosave,
           sanitizeFileNameBase, markFileSaved, isProjectDirty, anyDirty: () => state.projects.some(isProjectDirty) };
})();

/* =====================================================================
   MODULE: History — undo/redo, PER PROJECT. Snapshots contain ONLY light
   layer data (assetId references): no bitmaps, no Base64 strings. Memory
   per snapshot is ~100 bytes per layer.
   ===================================================================== */
const History = (() => {
  const stacks = new Map();          // projectId -> { past: [], future: [] }
  const max = 60;

  function stackOf(pid) {
    let s = stacks.get(pid);
    if (!s) { s = { past: [], future: [] }; stacks.set(pid, s); }
    return s;
  }
  function serializeArtboard(ab) {
    return {
      id: ab.id, name: ab.name, kind: ab.kind || "pattern",
      canvasSize: { ...ab.canvasSize },
      backgroundColor: ab.backgroundColor, bgAlpha: ab.bgAlpha, previewMode: !!ab.previewMode,
      zoom: ab.zoom, pan: { ...ab.pan },
      // hiddenParticles MUST be copied by value: a shared reference would let
      // later extractions leak into the snapshot (undo would keep them hidden)
      layers: ab.layers.map(l => (l.kind === "pattern"
        ? { ...l, hiddenParticles: { ...(l.hiddenParticles || {}) } }
        : { ...l })),
      guides: (ab.guides || []).map(g => ({ ...g })),
    };
  }
  function snapshot() {
    const p = activeProject(); if (!p) return null;
    return {
      id: p.id, side: p.side === "layout" ? "layout" : "pattern",
      lastPatternId: p.lastPatternId || null, lastLayoutId: p.lastLayoutId || null,
      activeId: p.activeId || null,
      artboards: p.artboards.map(serializeArtboard),
    };
  }
  function restoreInto(snap) {
    const p = state.projects.find(x => x.id === snap.id); if (!p) return false;
    p.side = snap.side; p.lastPatternId = snap.lastPatternId; p.lastLayoutId = snap.lastLayoutId;
    p.artboards = snap.artboards.map(serializeArtboard);
    p.activeId = snap.activeId && p.artboards.some(a => a.id === snap.activeId) ? snap.activeId : (p.artboards[0] || {}).id || null;
    state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null;
    state.groupBox = null;   // rotated multi-frame is stale after undo/redo
    return true;
  }
  /* Asset ids referenced by history — keeps bitmaps alive while undoable. */
  function assetIds() {
    const s = new Set();
    const eachLayer = fn => {
      for (const st of stacks.values()) for (const snap of [...st.past, ...st.future])
        for (const ab of snap.artboards) for (const l of ab.layers) fn(l);
      state.projects.forEach(p => p.artboards.forEach(ab => ab.layers.forEach(fn)));
    };
    eachLayer(l => { if (l.assetId) s.add(l.assetId); });
    return s;
  }
  function checkpoint() {
    const p = activeProject(); if (!p) return;
    const st = stackOf(p.id);
    const snap = snapshot(); if (!snap) return;
    st.past.push(snap);
    if (st.past.length > max) st.past.shift();
    st.future.length = 0;
    updateUndoMenu();
  }
  function undo() {
    const p = activeProject(); if (!p) return;
    const st = stackOf(p.id);
    if (!st.past.length) return;
    const snap = st.past[st.past.length - 1];
    const cur = snapshot();
    st.past.pop();
    if (restoreInto(snap)) st.future.push(cur);
    updateUndoMenu(); refreshAfterUndo();
  }
  function redo() {
    const p = activeProject(); if (!p) return;
    const st = stackOf(p.id);
    if (!st.future.length) return;
    const snap = st.future[st.future.length - 1];
    const cur = snapshot();
    st.future.pop();
    if (restoreInto(snap)) st.past.push(cur);
    updateUndoMenu(); refreshAfterUndo();
  }
  function reset(pid) { stacks.set(pid, { past: [], future: [] }); updateUndoMenu(); }
  function drop(pid) { stacks.delete(pid); updateUndoMenu(); }
  function clear() { stacks.clear(); updateUndoMenu(); }
  function updateUndoMenu() {
    const p = activeProject();
    const st = p && stacks.get(p.id);
    if (dom.btnUndo) dom.btnUndo.disabled = !st || st.past.length === 0;
    if (dom.btnRedo) dom.btnRedo.disabled = !st || st.future.length === 0;
  }
  return { checkpoint, undo, redo, clear, reset, drop, assetIds, updateUndoMenu };
})();

function checkpointOnce(it) {
  if (it && !it.checkpointed) { History.checkpoint(); it.checkpointed = true; }
}
function gcAssets() { AssetManager.gc(History.assetIds()); }

/* ============================== PROJECTS ==============================
   One TAB = one project: its own patterns + layouts, its own file name,
   dirty baseline and undo stack. Tabs live in state.projects. */
function newProjectShell(name) {
  return {
    id: uid("proj"), name: name || "Project " + (state.projects.length + 1),
    projectFileName: null,          // base name of the saved .ptrn file; null = never saved
    side: "pattern",               // which sidebar tab is open: "pattern" | "layout"
    lastPatternId: null, lastLayoutId: null,
    activeId: null,                 // the artboard shown on the canvas
    artboards: [], savedSigs: null, _dirty: new Set(), _structDirty: false,
  };
}
function newProjectTab() {
  const p = newProjectShell();
  const ab = newArtboard("Pattern 1");
  p.artboards.push(ab); p.activeId = ab.id; p.lastPatternId = ab.id;
  state.projects.push(p);
  state.activeProjectId = p.id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
  History.reset(p.id); History.checkpoint();
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.markFileSaved(p);
  ProjectStorage.scheduleAutosave();
  return p;
}
function switchProject(id) {
  if (id === state.activeProjectId) return;
  if (!state.projects.some(p => p.id === id)) return;
  state.activeProjectId = id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
  refreshAll();
}
function closeProject(id) {
  const p = state.projects.find(x => x.id === id); if (!p) return;
  if (ProjectStorage.isProjectDirty(p) && !confirm('Close project "' + p.name + '"? Unsaved changes will be lost.')) return;
  state.projects = state.projects.filter(x => x.id !== id);
  History.drop(id);
  if (state.activeProjectId === id) {
    if (state.projects.length) state.activeProjectId = state.projects[0].id;
    else { newProjectTab(); return; }
  }
  gcAssets();
  refreshAll();
  ProjectStorage.scheduleAutosave();
}

/* ============================== ARTBOARDS ============================== */
function newArtboard(name) {
  return {
    id: uid("ab"), name: name || "Pattern",
    canvasSize: { width: 400, height: 400 }, backgroundColor: "#ffffff", bgAlpha: 0,
    layers: [], guides: [], zoom: 1, pan: { x: 0, y: 0 }, previewMode: false,
  };
}
function addPatternArtboard() {
  const p = activeProject(); if (!p) return null;
  History.checkpoint();
  const ab = newArtboard("Pattern " + (p.artboards.filter(a => a.kind !== "layout").length + 1));
  p.artboards.push(ab);
  p.activeId = ab.id; p.side = "pattern"; p.lastPatternId = ab.id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.scheduleAutosave();
  return ab;
}
function activateArtboard(id) {
  const p = activeProject(); if (!p) return;
  const ab = p.artboards.find(a => a.id === id); if (!ab) return;
  p.activeId = id;
  p.side = isLayout(ab) ? "layout" : "pattern";
  if (isLayout(ab)) p.lastLayoutId = id; else p.lastPatternId = id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
  refreshAll();
}
function closeArtboard(id) {
  const p = activeProject(); if (!p) return;
  const ab = p.artboards.find(a => a.id === id); if (!ab) return;
  if (ab.kind !== "layout") {
    const uses = p.artboards.filter(a => isLayout(a) && a.layers.some(l => l.kind === "pattern" && l.patternId === id)).length;
    if (uses && !confirm('"' + ab.name + '" is used by ' + uses + " layout" + (uses > 1 ? "s" : "") + ". Delete it anyway?")) return;
  }
  History.checkpoint();
  p.artboards = p.artboards.filter(a => a.id !== id);
  if (p.activeId === id) {
    const sameKind = p.artboards.find(a => isLayout(a) === isLayout(ab));
    const target = sameKind || p.artboards[0] || null;
    if (target) p.activeId = target.id;
    else { const nab = newArtboard("Pattern 1"); p.artboards.push(nab); p.activeId = nab.id; }
  }
  if (p.lastPatternId === id || !p.artboards.some(a => a.id === p.lastPatternId && !isLayout(a)))
    p.lastPatternId = (p.artboards.find(a => !isLayout(a)) || {}).id || null;
  if (p.lastLayoutId === id || !p.artboards.some(a => a.id === p.lastLayoutId && isLayout(a)))
    p.lastLayoutId = (p.artboards.find(a => isLayout(a)) || {}).id || null;
  if (p.activeId && isLayout(p.artboards.find(a => a.id === p.activeId))) p.side = "layout";
  else if (p.activeId) p.side = "pattern";
  state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
  gcAssets();                       // free bitmaps + blob URLs of removed artboard
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.scheduleAutosave();
}
function renameArtboard(id, newName) {
  const p = activeProject(); if (!p) return;
  const ab = p.artboards.find(a => a.id === id);
  if (ab && newName) {
    History.checkpoint();
    ab.name = newName.slice(0, 32);
    // a renamed PATTERN keeps its layout layers in sync: every pattern layer
    // pointing at this artboard shows the pattern's current name
    if (ab.kind !== "layout") {
      p.artboards.forEach(o => {
        if (!isLayout(o)) return;
        o.layers.forEach(l => { if (l.kind === "pattern" && l.patternId === id) l.name = ab.name; });
      });
    }
    renderSidebar(); renderTabs(); renderLayersPanel();
    ProjectStorage.scheduleAutosave();
  }
}

/* ============================== LAYOUTS (макеты) ==============================
   A layout is a PAGE (A4 & co) with its own layers. A PATTERN LAYER
   (kind: "pattern", patternId) is a pattern artboard used as a layer: its
   seamless tile fills the whole page from the layer's own frame — move or
   rotate the frame to steer the flow. Pattern layers cannot be resized.
   Particle edit mode turns a pattern INSTANCE editable by EXTRACTING it:
   a real layer copy (parentLayerId -> the pattern layer) takes the
   instance's place (full gizmo/fields/undo support for free) and the fill
   hides the original instance. Extracted particles RIDE their pattern
   layer: any rigid move/rotation of the layer is applied to them by
   syncPatternChildren — but they keep their own positions and properties
   inside the flow. */
function isLayout(ab) { return !!ab && ab.kind === "layout"; }
function isPatternLayer(l) { return !!l && l.kind === "pattern"; }
function particleKey(layerId, tx, ty) { return layerId + "@" + tx + "," + ty; }
function newLayout(name, w, h) {
  return {
    id: uid("lay"), kind: "layout", name: name || "Layout",
    canvasSize: { width: Math.round(w), height: Math.round(h) },
    backgroundColor: "#ffffff", bgAlpha: 100,
    layers: [], guides: [], zoom: 1, pan: { x: 0, y: 0 }, previewMode: false,
  };
}
/* ============================== LAYER TREE ==============================
   FOLDERS: a plain group (type: "group") or a pattern layer (kind: "pattern")
   can have CHILDREN — layers with parentId pointing at it. Children live in
   the flat z-order array right after their folder (a contiguous span), so
   render order = array order and the panel nests by parentId.
   - a GROUP is a pure folder: no geometry of its own; its frame is the live
     AABB of its children. Gestures transform the descendants directly.
   - a PATTERN LAYER is a folder AND a fill: its box is the wallpaper cell
     (freely movable, rotatable, RESIZABLE, flippable). Extracted particles
     (children) ride its FULL affine transform (syncPatternChildren). */
function isGroupLayer(l) { return !!l && l.type === "group"; }
function isFolder(l) { return !!l && (l.type === "group" || l.kind === "pattern"); }
function childrenOf(ab, id) { return ab.layers.filter(l => l.parentId === id); }
function descendantsOf(ab, id) {
  const out = [], queue = [id];
  while (queue.length) {
    const cur = queue.shift();
    ab.layers.forEach(l => { if (l.parentId === cur) { out.push(l); queue.push(l.id); } });
  }
  return out;
}
function ancestorIds(ab, l) {
  const out = [];
  for (let p = l && l.parentId; p; ) {
    out.push(p);
    const par = ab.layers.find(x => x.id === p);
    p = par ? par.parentId : null;
  }
  return out;
}
/* Effective flags: a hidden/locked FOLDER hides/locks its whole subtree. */
function effectiveVisible(ab, l) {
  if (!l.visible) return false;
  return ancestorIds(ab, l).every(id => { const a = ab.layers.find(x => x.id === id); return !a || a.visible; });
}
function effectivelyLocked(ab, l) {
  if (l.locked) return true;
  return ancestorIds(ab, l).some(id => { const a = ab.layers.find(x => x.id === id); return a && a.locked; });
}
/* The array index just past a layer's whole subtree (children are contiguous). */
function layerSpanEnd(ab, idx) {
  const id = ab.layers[idx].id;
  let end = idx + 1;
  while (end < ab.layers.length) {
    if (!ancestorIds(ab, ab.layers[end]).includes(id)) break;
    end++;
  }
  return end;
}
/* World AABB of a layer (rotated box); a group's = the union of its subtree. */
function layerWorldAABB(l) {
  const ab = getActiveArtboard();
  if (isGroupLayer(l)) {
    const ds = ab ? descendantsOf(ab, l.id) : [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    ds.forEach(d => {
      const b = layerWorldAABB(d); if (!b) return;
      minX = Math.min(minX, b.left); minY = Math.min(minY, b.top);
      maxX = Math.max(maxX, b.right); maxY = Math.max(maxY, b.bottom);
    });
    if (minX === Infinity) return null;
    const w = maxX - minX, h = maxY - minY;
    return { left: minX, top: minY, right: maxX, bottom: maxY, cx: minX + w / 2, cy: minY + h / 2, hw: w / 2, hh: h / 2 };
  }
  const r = degToRad(l.rotation || 0), c = Math.cos(r), s = Math.sin(r);
  const hw = Math.abs(l.width / 2 * c) + Math.abs(l.height / 2 * s);
  const hh = Math.abs(l.width / 2 * s) + Math.abs(l.height / 2 * c);
  const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
  return { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh, cx, cy, hw, hh };
}
/* Flatten a selection for TRANSFORM gestures: a group becomes its whole
   subtree (transformed directly); a pattern layer stays itself (its children
   ride the affine sync). Pattern children whose pattern is ALSO in the set
   are skipped (flowSkips) — the sync moves them, the gesture never twice. */
function flattenForTransform(ids) {
  const ab = getActiveArtboard(); if (!ab) return [];
  const out = [], seen = new Set();
  ids.forEach(id => {
    const l = getLayer(id); if (!l) return;
    if (isGroupLayer(l)) descendantsOf(ab, id).forEach(d => { if (!seen.has(d.id)) { seen.add(d.id); out.push(d); } });
    else if (!seen.has(l.id)) { seen.add(l.id); out.push(l); }
  });
  const skip = flowSkips(out.map(l => l.id));
  return out.filter(l => !skip.has(l.id) && !effectivelyLocked(ab, l));
}
function makePatternLayer(pat, x, y) {
  return {
    id: uid("player"), kind: "pattern", patternId: pat.id, name: pat.name || "Pattern",
    x: Math.round(x), y: Math.round(y),
    width: pat.canvasSize.width, height: pat.canvasSize.height,   // the tile box — freely resizable
    rotation: 0, opacity: 1, visible: true, flipH: false, flipV: false, locked: false,
    hiddenParticles: {},
    _ls: null,   // sync snapshot of the full transform, set on the first sync
  };
}
function addLayout(name, w, h, patternId) {
  const p = activeProject(); if (!p) return null;
  History.checkpoint();
  const lay = newLayout(name, w, h);
  if (patternId) {
    const pat = p.artboards.find(a => a.id === patternId && !isLayout(a));
    if (pat) lay.layers.push(makePatternLayer(pat, 0, 0));
  }
  p.artboards.push(lay);
  p.activeId = lay.id; p.side = "layout"; p.lastLayoutId = lay.id;
  state.selectedLayerIds = []; state.lastClickedLayerId = null; state.selectedGuideId = null; state.groupBox = null;
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  ProjectStorage.scheduleAutosave();
  return lay;
}
/* Insert patterns as LAYERS of a layout (from the "+" popover picker).
   Fills live at the BOTTOM of their parent — they cover the whole page, so
   they never hide images added before them. The first checked ends lowest. */
function addPatternLayers(ab, patternIds) {
  const p = activeProject(); if (!p || !ab || !patternIds.length) return [];
  History.checkpoint();
  const created = [];
  const fold = selectedFolder();   // a selected folder takes the new fills
  patternIds.map((pid, k) => ({ pid, k })).reverse().forEach(({ pid, k }) => {
    const pat = p.artboards.find(a => a.id === pid && !isLayout(a)); if (!pat) return;
    const pl = makePatternLayer(pat, k * 24, k * 24);
    if (fold) { pl.parentId = fold.id; const i = ab.layers.findIndex(x => x.id === fold.id); ab.layers.splice(layerSpanEnd(ab, i), 0, pl); }
    else ab.layers.unshift(pl);
    created.unshift(pl);
  });
  if (created.length) {
    state.selectedLayerIds = created.map(l => l.id);
    state.lastClickedLayerId = created[created.length - 1].id;
  }
  refreshAfterStructureChange();
  return created;
}
/* Where "+" adds new layers: inside a single selected folder, else on top. */
function selectedFolder() {
  const sel = getSelectedLayers();
  return sel.length === 1 && isFolder(sel[0]) ? sel[0] : null;
}
/* Pattern layers keep a valid hidden-map; the tile box is THEIRS now. */
function syncPatternLayers(ab) {
  if (!ab || !isLayout(ab)) return;
  for (const l of ab.layers) {
    if (l.kind !== "pattern") continue;
    if (!l.hiddenParticles || typeof l.hiddenParticles !== "object") l.hiddenParticles = {};
  }
}
/* ---- Affine children sync ----
   A pattern layer's children ride its FULL transform: between two syncs the
   layer maps the SAME tile-space point to different world positions, so the
   delta D = M_now ∘ M_last⁻¹ is a complete affine (translate + rotate +
   scale + reflection). Applied to each child: center = D(center), box edge
   vectors = D(u), D(v), and the image mirrors when det(D) < 0. */
function plSnap(pl) { return { x: pl.x, y: pl.y, w: pl.width, h: pl.height, r: pl.rotation || 0, fh: !!pl.flipH, fv: !!pl.flipV }; }
function plMatrix(pl, s) {
  const pat = patternArtboardById(pl.patternId);
  const TW0 = pat ? pat.canvasSize.width : s.w, TH0 = pat ? pat.canvasSize.height : s.h;
  const rot = degToRad(s.r), cos = Math.cos(rot), sin = Math.sin(rot);
  const fx = s.fh ? -1 : 1, fy = s.fv ? -1 : 1;
  const sx = (s.w || 1) / (TW0 || 1), sy = (s.h || 1) / (TH0 || 1);
  const a = cos * fx * sx, b = sin * fx * sx, c = -sin * fy * sy, d = cos * fy * sy;
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  const ox = TW0 / 2, oy = TH0 / 2;
  return { a, b, c, d, e: cx - (a * ox + c * oy), f: cy - (b * ox + d * oy) };
}
function matInvert(m) {
  const det = m.a * m.d - m.b * m.c;
  if (!det || !isFinite(det)) return null;
  return { a: m.d / det, b: -m.b / det, c: -m.c / det, d: m.a / det,
           e: (m.c * m.f - m.d * m.e) / det, f: (m.b * m.e - m.a * m.f) / det };
}
function matMul(m1, m2) {   // m1 ∘ m2
  return {
    a: m1.a * m2.a + m1.c * m2.b, b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d, d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e, f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}
function applyAffineToLayer(l, D) {
  const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
  const ncx = D.a * cx + D.c * cy + D.e, ncy = D.b * cx + D.d * cy + D.f;
  const r = degToRad(l.rotation || 0);
  const ux = Math.cos(r) * l.width / 2, uy = Math.sin(r) * l.width / 2;
  const vx = -Math.sin(r) * l.height / 2, vy = Math.cos(r) * l.height / 2;
  const nux = D.a * ux + D.c * uy, nuy = D.b * ux + D.d * uy;
  const nvx = D.a * vx + D.c * vy, nvy = D.b * vx + D.d * vy;
  l.width = Math.max(1, 2 * Math.hypot(nux, nuy));
  l.height = Math.max(1, 2 * Math.hypot(nvx, nvy));
  l.rotation = normalizeAngle(radToDeg(Math.atan2(nuy, nux)));
  l.x = ncx - l.width / 2; l.y = ncy - l.height / 2;
  if ((D.a * D.d - D.b * D.c) < 0) l.flipH = !l.flipH;   // a mirrored delta mirrors the image
}
function syncSame(a, b) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.r === b.r && a.fh === b.fh && a.fv === b.fv;
}
function syncPatternChildren(ab) {
  if (!ab || !isLayout(ab)) return;
  for (const pl of ab.layers) {
    if (pl.kind !== "pattern") continue;
    const cur = plSnap(pl);
    if (!pl._ls) { pl._ls = cur; continue; }
    if (syncSame(cur, pl._ls)) continue;
    const inv = matInvert(plMatrix(pl, pl._ls));
    if (inv) {
      const D = matMul(plMatrix(pl, cur), inv);
      for (const ch of ab.layers) if (ch.parentId === pl.id) applyAffineToLayer(ch, D);
    }
    pl._ls = cur;
  }
}
/* Layers excluded from a gesture: children whose PATTERN layer is also in
   the same gesture — they ride the parent's affine sync instead. (Children
   of plain groups are flattened INTO the gesture, nothing skips them.) */
function flowSkips(ids) {
  const set = new Set(ids), skip = new Set();
  ids.forEach(id => {
    const l = getLayer(id);
    if (l && l.parentId && set.has(l.parentId)) {
      const p = getLayer(l.parentId);
      if (p && p.kind === "pattern") skip.add(id);
    }
  });
  return skip;
}
/* One pattern instance -> a real layer on the layout, right INSIDE its
   pattern folder; the fill hides the original. Returns the new layer, or
   null when it is already extracted. */
function extractParticle(layout, pLayer, layer, tx, ty) {
  const F = Renderer.fillFrameOf(pLayer); if (!F.pat) return null;
  const key = particleKey(layer.id, tx, ty);
  if (!pLayer.hiddenParticles) pLayer.hiddenParticles = {};
  if (pLayer.hiddenParticles[key]) return null;
  const t = F.instanceOf(layer, tx, ty);
  const child = {
    id: uid("layer"), assetId: layer.assetId, name: layer.name, parentId: pLayer.id,
    x: t.cx - t.w / 2, y: t.cy - t.h / 2,
    width: t.w, height: t.h,
    rotation: t.rot, flipH: t.flipH, flipV: t.flipV,
    opacity: layer.opacity, visible: layer.visible, locked: false,
  };
  const idx = layout.layers.findIndex(x => x.id === pLayer.id);
  const end = idx === -1 ? layout.layers.length : layerSpanEnd(layout, idx);
  layout.layers.splice(end, 0, child);
  pLayer.hiddenParticles[key] = 1;
  return child;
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

/* Add image files: each file becomes ONE cached asset; layers only reference
   it. A selected folder takes the new layers (they land inside it). */
async function addFiles(fileList) {
  const files = Array.from(fileList)
    .filter(f => (f.type || "").startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|bmp)$/i.test(f.name));
  if (!files.length) return;
  const ab = getActiveArtboard(); if (!ab) return;
  History.checkpoint();
  const created = [];
  const fold = selectedFolder();
  for (const file of files) {
    try {
      const asset = await AssetManager.fromBlob(file, file.name);
      const layer = makeLayerFromAsset(ab, asset);
      if (fold) {
        layer.parentId = fold.id;
        const i = ab.layers.findIndex(x => x.id === fold.id);
        ab.layers.splice(layerSpanEnd(ab, i), 0, layer);
      } else ab.layers.push(layer);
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
  // deleting a folder takes its whole subtree with it
  const set = new Set(state.selectedLayerIds);
  state.selectedLayerIds.forEach(id => descendantsOf(ab, id).forEach(d => set.add(d.id)));
  ab.layers = ab.layers.filter(l => !set.has(l.id));
  state.selectedLayerIds = []; state.lastClickedLayerId = null;
  gcAssets();
  refreshAfterStructureChange();
}
/* Pattern layers own a hidden-particle map — a copy must not share it. */
function cloneLayer(l) {
  const c = { ...l, id: uid("layer") };
  if (c.kind === "pattern") { c.hiddenParticles = { ...(l.hiddenParticles || {}) }; c._ls = null; }
  return c;
}
function duplicateSelected() {
  if (!state.selectedLayerIds.length) return;
  const ab = getActiveArtboard(); if (!ab) return;
  History.checkpoint();
  // clone each selected layer WITH its subtree, right after the original span
  const selSet = new Set(state.selectedLayerIds);
  const units = ab.layers.filter(l => selSet.has(l.id) && !(l.parentId && selSet.has(l.parentId)));
  const clones = [];
  units.forEach(u => {
    const idx = ab.layers.findIndex(x => x.id === u.id);
    const end = layerSpanEnd(ab, idx);
    const block = ab.layers.slice(idx, end);
    const map = new Map();
    block.forEach(x => map.set(x.id, cloneLayer(x)));
    const arr = block.map(x => map.get(x.id));
    arr.forEach(c => {
      if (c.parentId && map.has(c.parentId)) c.parentId = map.get(c.parentId).id;   // stay inside the clone
      c.x += 16; c.y += 16; c.locked = false;
    });
    ab.layers.splice(end, 0, ...arr);
    clones.push(...arr);
  });
  if (clones.length) { state.selectedLayerIds = clones.map(c => c.id); state.lastClickedLayerId = clones[clones.length - 1].id; }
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
/* Mirror a layer's box across a vertical/horizontal axis through (cx, cy);
   the image flip toggles and the box rotation negates. */
function mirrorLayer(l, axis, cx, cy) {
  if (axis === "h") { l.flipH = !l.flipH; l.x = 2 * cx - (l.x + l.width); }
  else { l.flipV = !l.flipV; l.y = 2 * cy - (l.y + l.height); }
  l.rotation = normalizeAngle(-l.rotation);
}
/* Flip: a GROUP mirrors its CONTENT around the group box's center; a plain
   layer or pattern layer flips around its own center (a flipped pattern
   layer mirrors fill + children via the affine sync). */
function flipSelection(axis) {
  const ab = getActiveArtboard(); if (!ab) return;
  const sel = getSelectedLayers().filter(l => !effectivelyLocked(ab, l));
  if (!sel.length) return;
  History.checkpoint();
  sel.forEach(u => {
    if (isGroupLayer(u)) {
      const b = layerWorldAABB(u);
      if (b) descendantsOf(ab, u.id).forEach(l => mirrorLayer(l, axis, (b.left + b.right) / 2, (b.top + b.bottom) / 2));
    } else {
      u[axis === "h" ? "flipH" : "flipV"] = !u[axis === "h" ? "flipH" : "flipV"];
    }
  });
  Scheduler.mark({ canvas: true, gizmo: true });
  renderLayersPanel(); updateToolbar();
  ProjectStorage.scheduleAutosave();
}
/* Reset transform: rotation -> 0, flips -> off, size -> the natural size
   (asset size for images, the pattern's tile for pattern layers); centers
   stay. A group resets its whole subtree. */
function resetTransformations(ids) {
  const ab = getActiveArtboard(); if (!ab) return;
  const list = flattenForTransform(ids || state.selectedLayerIds);
  if (!list.length) return;
  History.checkpoint();
  let changed = false;
  list.forEach(l => {
    if (isGroupLayer(l)) return;
    let nw = l.width, nh = l.height;
    if (l.kind === "pattern") {
      const pat = patternArtboardById(l.patternId);
      if (pat) { nw = pat.canvasSize.width; nh = pat.canvasSize.height; }
    } else {
      const a = l.assetId ? AssetManager.get(l.assetId) : null;
      if (a && a.width) nw = a.width;
      if (a && a.height) nh = a.height;
    }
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

/* ============================== GROUPS (folders) ============================== */
function newGroupLayer(name) {
  return { id: uid("grp"), type: "group", name: name || "Group", visible: true, locked: false, collapsed: false, parentId: null };
}
/* "+" -> "Add group": an EMPTY folder the user can drop layers into. A single
   selected folder takes it (it lands inside), otherwise it goes on top. */
function addGroupLayer() {
  const ab = getActiveArtboard(); if (!ab) return null;
  History.checkpoint();
  const grp = newGroupLayer("Group " + (ab.layers.filter(isGroupLayer).length + 1));
  const fold = selectedFolder();
  if (fold) {
    grp.parentId = fold.id;
    const i = ab.layers.findIndex(x => x.id === fold.id);
    ab.layers.splice(layerSpanEnd(ab, i), 0, grp);
  } else ab.layers.push(grp);
  state.selectedLayerIds = [grp.id]; state.lastClickedLayerId = grp.id;
  refreshAfterStructureChange();
  return grp;
}
/* Group the selection (Ctrl+G): a folder takes the selected layers (each with
   its whole subtree), placed where the topmost selected layer was. A pattern
   layer keeps its children; a child selected without its parent leaves the
   parent's folder — an explicit move. */
function groupSelected() {
  const ab = getActiveArtboard(); if (!ab) return;
  const sel = getSelectedLayers(); if (!sel.length) return;
  const memberIds = new Set(sel.map(l => l.id));
  const moveIds = new Set(memberIds);
  sel.forEach(l => descendantsOf(ab, l.id).forEach(d => moveIds.add(d.id)));
  const firstIdx = ab.layers.findIndex(l => moveIds.has(l.id));
  if (firstIdx < 0) return;
  History.checkpoint();
  const grp = newGroupLayer("Group " + (ab.layers.filter(isGroupLayer).length + 1));
  const moved = ab.layers.filter(l => moveIds.has(l.id));   // keeps relative order
  ab.layers = ab.layers.filter(l => !moveIds.has(l.id));
  moved.forEach(l => {
    // members join the folder — unless their parent is a member too (they stay nested)
    if (memberIds.has(l.id) && !(l.parentId && memberIds.has(l.parentId))) l.parentId = grp.id;
  });
  const at = Math.max(0, Math.min(firstIdx, ab.layers.length));
  ab.layers.splice(at, 0, grp, ...moved);
  state.selectedLayerIds = [grp.id]; state.lastClickedLayerId = grp.id;
  refreshAfterStructureChange();
}
/* Ungroup (Ctrl+Shift+G): the folder row disappears, its children become
   siblings of the folder (inside the folder's own parent, if any). */
function ungroupSelected() {
  const ab = getActiveArtboard(); if (!ab) return;
  const groups = getSelectedLayers().filter(isGroupLayer);
  if (!groups.length) return;
  History.checkpoint();
  const outIds = [];
  groups.forEach(g => {
    const idx = ab.layers.findIndex(l => l.id === g.id); if (idx < 0) return;
    const end = layerSpanEnd(ab, idx);
    const direct = childrenOf(ab, g.id);
    direct.forEach(l => { l.parentId = g.parentId || null; });
    ab.layers.splice(idx, 1);   // remove the folder row only; children stay in place
    direct.forEach(l => outIds.push(l.id));
  });
  state.selectedLayerIds = [...new Set(outIds)];
  state.lastClickedLayerId = outIds[outIds.length - 1] || null;
  refreshAfterStructureChange();
}
/* ================= PANEL DnD ENGINE (Figma-style) =================
   The array is bottom->top (index 0 = under everything); the panel shows it
   reversed (top layer first). Every move takes each dragged layer WITH its
   whole subtree as one contiguous block and keeps blocks in their original
   relative order.
   Target model (what the panel promises):
     above  = insert right AFTER the target layer's span in the array
              (= directly on top of it in the panel)
     below  = insert right BEFORE the target's span (= right underneath)
     inside = append at the end of the folder's children (topmost slot),
              target.parentId = folder
     list-bottom (empty space) = insert at the array's START (bottom root)  */
function draggedBlocks(ab, ids) {
  // the ids of every layer that moves: each dragged unit + its whole subtree
  const set = new Set();
  ids.forEach(id => { set.add(id); descendantsOf(ab, id).forEach(d => set.add(d.id)); });
  // top-level units only: a layer whose ancestor is also dragged rides it;
  // scanned from the array's END so the order matches the panel (top first)
  const ordered = [];
  for (let i = ab.layers.length - 1; i >= 0; i--) {
    const l = ab.layers[i];
    if (set.has(l.id) && !ancestorIds(ab, l).some(a => set.has(a))) ordered.push(l);
  }
  return ordered;
}
/* Extract each unit's contiguous span (from the array's end backwards, so
   earlier indices never shift). Returns the blocks in PANEL order: blocks[0]
   is the LOWEST of the dragged units. */
function extractBlocks(ab, units) {
  const blocks = [];
  const spans = units.map(u => {
    const i = ab.layers.findIndex(l => l.id === u.id);
    return i < 0 ? null : { i, e: layerSpanEnd(ab, i) };
  }).filter(Boolean).sort((a, b) => b.i - a.i);
  spans.forEach(s => { blocks.unshift(ab.layers.splice(s.i, s.e - s.i)); });
  return blocks;
}
/* Re-insert the extracted blocks at `at`: blocks[0] lands lowest (closest to
   the target). Every block's TOP layer gets `parentId`; deeper layers keep
   theirs (their parent is inside the same block — the subtree stays intact). */
function insertBlocks(ab, blocks, parentId, at) {
  if (at < 0 || at > ab.layers.length) at = ab.layers.length;
  const tops = new Set(blocks.map(b => b[0].id));
  ab.layers.splice(at, 0, ...blocks.flat());
  tops.forEach(id => {
    const l = ab.layers.find(x => x.id === id);
    if (l) l.parentId = parentId || null;
  });
}
/* Core move, works on any {layers}-shaped object — the real artboard or a
   shallow simulation clone used to detect no-op drops before any history
   checkpoint. Returns false when the move is refused (into own subtree...). */
function applyLayerMove(ab, ids, targetId, rel) {
  const target = targetId ? ab.layers.find(l => l.id === targetId) : null;
  if (rel !== "end" && !target) return false;
  const moving = new Set();
  ids.forEach(id => { moving.add(id); descendantsOf(ab, id).forEach(d => moving.add(d.id)); });
  if (targetId && moving.has(targetId)) return false;          // target rides the drag
  if (rel === "inside" && !isFolder(target)) return false;
  const units = draggedBlocks(ab, ids);
  if (!units.length) return false;
  if (rel === "end") {
    /* Empty-space drop = the escape hatch OUT of folders: each unit that has
       a parent detaches to a ROOT and lands right after its former parent's
       span (an extracted particle stays visually on top of the pattern fill
       it just left). Root units do not move at all. Escapes from the same
       parent stack in their original order via the lastAt cursor. */
    const esc = units.filter(u => u.parentId);
    if (!esc.length) return true;                    // all roots — nothing to do
    const blocks = extractBlocks(ab, esc);
    const lastAt = new Map();
    blocks.forEach(block => {                        // blocks[0] = the lowest unit
      const pid = block[0].parentId;
      const pi = ab.layers.findIndex(l => l.id === pid);
      const base = pi === -1 ? ab.layers.length : layerSpanEnd(ab, pi);
      const at = Math.max(base, lastAt.get(pid) || 0);
      lastAt.set(pid, at + block.length);
      block[0].parentId = null;                      // the unit becomes a root
      ab.layers.splice(at, 0, ...block);             // children inside keep their parentId
    });
    return true;
  }
  const blocks = extractBlocks(ab, units);
  // anchor AFTER extraction — the indices just shifted, these are fresh
  let parentId = null, at = ab.layers.length;
  if (target) {
    const i = ab.layers.findIndex(l => l.id === targetId);
    if (i < 0) return false;
    if (rel === "inside") { parentId = targetId; at = layerSpanEnd(ab, i); }
    else { parentId = target.parentId || null; at = rel === "above" ? layerSpanEnd(ab, i) : i; }
  }
  insertBlocks(ab, blocks, parentId, at);
  if (rel === "inside" && target.collapsed) target.collapsed = false;   // reveal where it landed
  return true;
}
/* The single public mover behind every panel drop: rel = "above" | "below" |
   "inside" | "end". Runs once on a throwaway clone first — a drop that
   changes nothing must not pollute the undo stack. */
function moveLayersRel(ids, targetId, rel) {
  const ab = getActiveArtboard(); if (!ab || !ids || !ids.length) return false;
  const valid = ids.filter(id => getLayer(id)); if (!valid.length) return false;
  const sig = (l) => l.id + ":" + (l.parentId || "");
  const sim = { layers: ab.layers.map(l => ({ ...l })) };
  if (!applyLayerMove(sim, valid, targetId, rel)) return false;
  if (sim.layers.map(sig).join("|") === ab.layers.map(sig).join("|")) {
    // nothing moves — but a drop INTO a collapsed folder still expands it, so
    // the user sees where the layer already sits (same as the arrow click)
    const t = targetId ? getLayer(targetId) : null;
    if (rel === "inside" && t && t.collapsed) { t.collapsed = false; renderLayersPanel(); ProjectStorage.scheduleAutosave(); }
    return false;
  }
  History.checkpoint();
  applyLayerMove(ab, valid, targetId, rel);
  refreshAfterStructureChange();
  return true;
}
/* Single-layer helpers kept for the context menu / other callers. */
function moveLayerInto(fromId, parentId) { moveLayersRel([fromId], parentId, "inside"); }
/* ONE z-order engine for the keyboard shortcuts — SPAN-aware: a layer moves
   with its whole subtree and never leaves its parent's span.
   mode: -1/+1 = one step, "bottom"/"top" = extreme of the parent's span. */
function moveLayersZ(mode) {
  const ab = getActiveArtboard(); if (!ab || !state.selectedLayerIds.length) return;
  const set = new Set(state.selectedLayerIds);
  // top-level units of the selection: a layer whose parent is also selected moves with the parent
  const units = ab.layers.filter(l => set.has(l.id) && !(l.parentId && set.has(l.parentId)));
  if (!units.length) return;
  const idxOf = (id) => ab.layers.findIndex(l => l.id === id);
  const spanOf = (l) => { const i = idxOf(l.id); return { i, e: layerSpanEnd(ab, i) }; };
  const boundsOf = (l) => {   // allowed positions: inside the parent's span (or the whole array)
    if (!l.parentId) return { lo: 0, hi: ab.layers.length };
    const pi = idxOf(l.parentId);
    if (pi < 0) return { lo: 0, hi: ab.layers.length };
    return { lo: pi + 1, hi: layerSpanEnd(ab, pi) };
  };
  const isSel = (i) => i < ab.layers.length && i >= 0 && set.has(ab.layers[i].id);
  if (mode === "top" || mode === "bottom") {
    // ONE stable partition per parent span: the selected units (with their
    // subtrees) move to the span's extreme, everything else keeps its order.
    // Each group's bounds are recomputed FRESH at apply time — splicing one
    // parent's span shifts the indices of every later group (stale bounds
    // duplicated layers into their neighbours).
    const byParent = new Map();
    units.forEach(u => {
      const key = u.parentId || "";
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(u);
    });
    const partition = (list) => {   // the span's new order, or null if no change
      const b = boundsOf(list[0]);
      const selIds = new Set();
      list.forEach(u => { selIds.add(u.id); descendantsOf(ab, u.id).forEach(d => selIds.add(d.id)); });
      const span = ab.layers.slice(b.lo, b.hi);
      const sel = span.filter(l => selIds.has(l.id));
      const rest = span.filter(l => !selIds.has(l.id));
      const order = mode === "bottom" ? sel.concat(rest) : rest.concat(sel);
      return order.some((l, i) => l !== span[i]) ? order : null;
    };
    let willChange = false;
    byParent.forEach(list => { if (partition(list)) willChange = true; });
    if (!willChange) return;
    History.checkpoint();
    byParent.forEach(list => {
      const order = partition(list);   // fresh: the array changed since the check
      if (order) {
        const b = boundsOf(list[0]);
        ab.layers.splice(b.lo, b.hi - b.lo, ...order);
      }
    });
    refreshAfterStructureChange();
    return;
  }
  const step = mode === 1 ? 1 : -1;
  let movedAny = false;
  units.forEach(u => {
    const b = boundsOf(u);
    const s = spanOf(u);
    if (step < 0) {
      // one step down (earlier): swap with the layer before the span, if it
      // is inside the parent's bounds and not part of the selection
      if (s.i - 1 < b.lo || isSel(s.i - 1)) return;
      const pIdx = s.i - 1;
      const pSpan = { i: pIdx, e: layerSpanEnd(ab, pIdx) };
      const other = ab.layers.slice(pSpan.i, pSpan.e);
      if (pSpan.e > s.e) return;   // overlaps our span — impossible with contiguous spans
      ab.layers.splice(pSpan.i, pSpan.e - pSpan.i);
      // reinsert the neighbour AFTER our span — BEFORE it the swap was a
      // no-op (our block slid down by the neighbour's length and back)
      const ns = spanOf(u);
      ab.layers.splice(ns.e, 0, ...other);
      movedAny = true;
    } else {
      // one step up (later): swap with the next layer's span
      if (s.e >= b.hi || isSel(s.e)) return;
      const nSpan = { i: s.e, e: layerSpanEnd(ab, s.e) };
      const other = ab.layers.slice(nSpan.i, nSpan.e);
      ab.layers.splice(nSpan.i, nSpan.e - nSpan.i);
      ab.layers.splice(spanOf(u).i, 0, ...other);
      movedAny = true;
    }
  });
  if (movedAny) { History.checkpoint(); refreshAfterStructureChange(); }
}
function sendBackward() { moveLayersZ(-1); }
function bringForward() { moveLayersZ(1); }
function bringToFront() { moveLayersZ("top"); }
function sendToBack() { moveLayersZ("bottom"); }

/* ============================== PROJECT FILES ============================== */
/* Ctrl+S: a NEVER-SAVED project first opens the save dialog (name it once);
   afterwards every Ctrl+S silently re-saves into that same file. */
function smartSaveProject() {
  const p = activeProject(); if (!p) return;
  if (p.projectFileName) saveProjectAs(p.projectFileName);
  else openSaveDialog();
}
async function saveProjectAs(nameBase) {
  const p = activeProject(); if (!p) return;
  await ProjectStorage.saveProjectToFile(nameBase, p);
  p.projectFileName = ProjectStorage.sanitizeFileNameBase(nameBase);
  if (p.projectFileName && p.name !== p.projectFileName) { p.name = p.projectFileName; renderTabs(); }
  ProjectStorage.markFileSaved(p);   // baseline = what is now on disk
}
async function openProjectFile(file) {
  try {
    const meta = await ProjectStorage.readProjectFile(file);  // decodes images/ -> assets
    const p = ProjectStorage.applyProject(meta);              // activates as a tab (replaces a pristine one)
    gcAssets();                                               // frees assets nothing references anymore
    History.reset(p.id); History.checkpoint();
    refreshAll();
    requestAnimationFrame(() => zoomToFit());
    // The opened FILE becomes the project: further Ctrl+S saves go into it.
    const base = ProjectStorage.sanitizeFileNameBase(file.name.replace(/\.(ptrn|pattern|zip)$/i, "")) || "pattern";
    p.projectFileName = base; p.name = base;
    ProjectStorage.markFileSaved(p);
    renderTabs();
  } catch (err) { alert("Failed to open project: " + err.message); }
}
function newProject() {
  // "New project" now opens a NEW TAB — nothing is closed, no confirm needed
  return newProjectTab();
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

  /* Backing-store caps: WebKit (Safari/iOS) silently stops drawing canvases
     over 16,777,216 px of area — on a retina screen (dpr 2) that is a
     2048×2048 artboard — and some GPUs cap one side at 8192. Big artboards
     keep a slightly reduced backing scale instead of going blank. */
  const MAX_BACKING_AREA = 16_000_000, MAX_BACKING_SIDE = 8192;
  function backingScale(w, h, dpr) {
    let s = dpr;
    if (Math.max(w, h) * s > MAX_BACKING_SIDE) s = Math.min(s, MAX_BACKING_SIDE / Math.max(w, h));
    if (w * h * s * s > MAX_BACKING_AREA) s = Math.max(0.25, Math.sqrt(MAX_BACKING_AREA / (w * h)));
    return Math.max(0.25, s);
  }

  /* Which shifted copies (dx, dy) of a rotated layer intersect a region.
     Region = the canvas by default; ext > 0 widens it by ext world px on every
     side (the beyond-canvas ghost strip). */
  function tilesForLayer(ab, layer, ext) {
    if (ab.kind === "layout") return [[0, 0]];   // a page layer never wraps — no seamless tiling
    const W = ab.canvasSize.width, H = ab.canvasSize.height, E = ext || 0;
    const r = degToRad(layer.rotation);
    const aw = (Math.abs(layer.width * Math.cos(r)) + Math.abs(layer.height * Math.sin(r))) / 2;
    const ah = (Math.abs(layer.width * Math.sin(r)) + Math.abs(layer.height * Math.cos(r))) / 2;
    const cx = layer.x + layer.width / 2, cy = layer.y + layer.height / 2;
    const out = [];
    for (const dx of [0, -W, W]) {
      for (const dy of [0, -H, H]) {
        const x0 = cx + dx - aw, x1 = cx + dx + aw, y0 = cy + dy - ah, y1 = cy + dy + ah;
        if (x1 > -E && x0 < W + E && y1 > -E && y0 < H + E) out.push([dx, dy]);
      }
    }
    return out;
  }

  function drawLayerOn(c, layer, asset, dx, dy, alphaMul) {
    const source = AssetManager.sourceOf(asset);
    if (!source) return;
    c.save();
    c.translate(layer.x + layer.width / 2 + dx, layer.y + layer.height / 2 + dy);
    c.rotate(degToRad(layer.rotation));
    c.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    c.globalAlpha = layer.opacity * (alphaMul || 1);
    try {
      // ONE path for bitmaps AND SVGs: drawn stretched to layer.width × layer.height,
      // so resizing along a single axis stretches the artwork exactly like a bitmap.
      c.drawImage(source, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
    } catch (err) { /* broken asset — skip silently */ }
    c.restore();
  }

  /* ---- Pattern layers: the pattern's seamless tile fills the page from the
     layer's own frame. The tile is baked ONCE per pattern revision (cache),
     then drawn at every grid position (i,j) of the layer's ROTATED frame that
     intersects the page. Tile (0,0) is the layer itself — the frame you drag.
     Extracted particles (hidden instances) force per-instance drawing. ---- */
  const bakeCache = new Map();       // pattern artboard id + bake width -> { sig, tile, thumb }
  function patternSig(pat) {
    return JSON.stringify([pat.canvasSize.width, pat.canvasSize.height, pat.backgroundColor, pat.bgAlpha,
      pat.layers.map(l => [l.assetId || 0, Math.round(l.x * 2) / 2, Math.round(l.y * 2) / 2, Math.round(l.width), Math.round(l.height), Math.round(l.rotation * 10) / 10, l.opacity, l.visible, l.flipH, l.flipV])]);
  }
  /* The baked tile is RE-SAMPLED content (assets -> tile bitmap), so drawing
     it stretched onto a differently-sized layer used to double-resample and
     blur. The bake now targets the layer's own on-screen scale: bakeW is the
     largest halving of the pattern's native width that still covers the
     destination width, so each draw is ~1:1 and the halving quantization
     keeps a resize drag from re-baking more than once per octave. */
  function bakeWidthFor(pat, targetW) {
    const native = Math.max(16, Math.round(pat.canvasSize.width || 16));
    let bw = native;
    while (bw > 16 && bw / 2 >= targetW) bw /= 2;
    return Math.round(bw);
  }
  function getBaked(pat, bakeW) {
    const native = Math.max(16, Math.round(pat.canvasSize.width || 16));
    const bw = clamp(Math.round(bakeW || native), 16, native);
    const sig = patternSig(pat);
    const key = pat.id + "@" + bw;
    let e = bakeCache.get(key);
    if (!e || e.sig !== sig) {
      if (bakeCache.size > 24) bakeCache.clear();
      const tile = bakeTile(pat, bw / native);
      e = { sig, tile, thumb: null };
      if (bw === native) {          // the thumbnail comes from the full-res bake only
        const th = document.createElement("canvas");
        th.width = 40; th.height = 40;
        const tc = th.getContext("2d");
        const s = Math.min(40 / tile.width, 40 / tile.height);
        tc.drawImage(tile, (40 - tile.width * s) / 2, (40 - tile.height * s) / 2, tile.width * s, tile.height * s);
        e.thumb = th.toDataURL("image/png");
      }
      bakeCache.set(key, e);
    }
    return e;
  }
  function patternThumbURL(pat) { return pat ? (getBaked(pat).thumb || "") : ""; }
  /* Local tile range (i, j) of a pattern layer that covers the region. The
     range is computed in the UNFLIPPED frame and mirrored back for flipped
     layers (a flip maps tile i -> -i). ext widens the region beyond the
     canvas (the ghost strip); 0 = the canvas itself. */
  function fillTileRange(ab, pLayer, ext) {
    const E = ext || 0;
    const TW = pLayer.width, TH = pLayer.height;
    const cx = pLayer.x + TW / 2, cy = pLayer.y + TH / 2;
    const rot = degToRad(pLayer.rotation || 0), cos = Math.cos(rot), sin = Math.sin(rot);
    let minLx = Infinity, maxLx = -Infinity, minLy = Infinity, maxLy = -Infinity;
    [[-E, -E], [ab.canvasSize.width + E, -E], [-E, ab.canvasSize.height + E], [ab.canvasSize.width + E, ab.canvasSize.height + E]].forEach(([px, py]) => {
      const dx = px - cx, dy = py - cy;
      const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
      if (lx < minLx) minLx = lx; if (lx > maxLx) maxLx = lx;
      if (ly < minLy) minLy = ly; if (ly > maxLy) maxLy = ly;
    });
    let i0 = Math.floor((minLx - TW / 2) / TW), i1 = Math.ceil((maxLx + TW / 2) / TW);
    let j0 = Math.floor((minLy - TH / 2) / TH), j1 = Math.ceil((maxLy + TH / 2) / TH);
    if (pLayer.flipH) { const t = i0; i0 = -i1; i1 = -t; }
    if (pLayer.flipV) { const t = j0; j0 = -j1; j1 = -t; }
    return { cx, cy, cos, sin, i0, i1, j0, j1 };
  }

  /* ---- The pattern layer's fill frame, ONE source of truth for drawing,
     picking, extraction and the children sync. The tile of the PATTERN
     artboard (TW0 × TH0) maps to the layer's box (pl.width × pl.height):
     frame = T(center) ∘ R(rotation) ∘ F(flipH/flipV) ∘ S(width/TW0, height/TH0)
     with the tile's own center as the frame origin. pl.width/pl.height are
     freely RESIZABLE — the tile stretches, the wallpaper cell grows with it. */
  function fillFrameOf(pl) {
    const pat = patternArtboardById(pl.patternId);
    const TW = pl.width, TH = pl.height;
    const fx = pl.flipH ? -1 : 1, fy = pl.flipV ? -1 : 1;
    const rot = degToRad(pl.rotation || 0), cos = Math.cos(rot), sin = Math.sin(rot);
    return {
      pat, TW, TH, fx, fy, cos, sin,
      cx: pl.x + TW / 2, cy: pl.y + TH / 2,
      sx: pat && pat.canvasSize.width ? TW / pat.canvasSize.width : 1,
      sy: pat && pat.canvasSize.height ? TH / pat.canvasSize.height : 1,
      /* frame-linear part applied to a (pre-flip) frame vector */
      lin(x, y) { const mx = x * this.fx, my = y * this.fy; return { x: mx * this.cos - my * this.sin, y: mx * this.sin + my * this.cos }; },
      /* a fill-frame offset (centered, scaled units) -> world point */
      offToWorld(ox, oy) { const v = this.lin(ox, oy); return { x: this.cx + v.x, y: this.cy + v.y }; },
      /* world point -> fill-frame offset (centered, scaled units) */
      fromWorld(wx, wy) {
        const dx = wx - this.cx, dy = wy - this.cy;
        const rx = dx * this.cos + dy * this.sin, ry = -dx * this.sin + dy * this.cos;
        return { x: rx * this.fx, y: ry * this.fy };
      },
      /* World geometry of pattern element l placed at tile (i, j): the box
         {cx, cy, w, h, rot} + the IMAGE flips. Exact for axis-aligned frames;
         rotated elements under non-uniform stretch are approximated (no skew
         support in the layer model). Reflections decompose exactly into
         rotation + image-flip toggles. */
      instanceOf(l, i, j) {
        const w2 = l.width * this.sx, h2 = l.height * this.sy;
        const lcx = (l.x + l.width / 2) * this.sx, lcy = (l.y + l.height / 2) * this.sy;
        const c = this.offToWorld(i * this.TW - this.TW / 2 + lcx, j * this.TH - this.TH / 2 + lcy);
        const lr = degToRad(l.rotation || 0);
        const u = this.lin(Math.cos(lr) * w2 / 2, Math.sin(lr) * w2 / 2);
        const v = this.lin(-Math.sin(lr) * h2 / 2, Math.cos(lr) * h2 / 2);
        const det = u.x * v.y - u.y * v.x;
        return {
          cx: c.x, cy: c.y, w: 2 * Math.hypot(u.x, u.y), h: 2 * Math.hypot(v.x, v.y),
          rot: normalizeAngle(radToDeg(Math.atan2(u.y, u.x))),
          flipH: det < 0 ? !l.flipH : !!l.flipH,
          flipV: det < 0 ? !l.flipV : !!l.flipV,
        };
      },
    };
  }

  /* opts: ext = widen the tile range beyond the canvas (ghost strip),
     alphaMul = extra transparency (ghosts), scale = the ctx's world->backing
     scale, used only to pick the bake resolution. */
  function drawPatternFill(c, ab, pLayer, opts) {
    const O = opts || {};
    const F = fillFrameOf(pLayer); if (!F.pat) return;
    const TW = F.TW, TH = F.TH;
    const r = fillTileRange(ab, pLayer, O.ext);
    const alpha = (typeof pLayer.opacity === "number" ? pLayer.opacity : 1) * (O.alphaMul || 1);
    const hidden = pLayer.hiddenParticles || {};
    if (!Object.keys(hidden).length) {
      // fast path: the whole baked tile (background + seamless edges included),
      // stretched to the layer's box; F flips the whole wallpaper. The tile is
      // baked at ~the destination resolution (bakeWidthFor), and createPattern
      // fills the whole frame in ONE call instead of one drawImage per tile.
      const tile = getBaked(F.pat, bakeWidthFor(F.pat, Math.max(16, TW * (O.scale || 1)))).tile;
      c.save();
      c.globalAlpha = alpha;
      c.translate(r.cx, r.cy);
      c.rotate(degToRad(pLayer.rotation || 0));
      c.scale(F.fx, F.fy);
      const pat = c.createPattern(tile, "repeat");
      if (pat && pat.setTransform) {
        pat.setTransform(new DOMMatrix().translate(-TW / 2, -TH / 2).scale(TW / tile.width, TH / tile.height));
        c.fillStyle = pat;
        c.fillRect(r.i0 * TW - TW / 2, r.j0 * TH - TH / 2, (r.i1 - r.i0 + 1) * TW, (r.j1 - r.j0 + 1) * TH);
      } else {
        for (let i = r.i0; i <= r.i1; i++) {
          for (let j = r.j0; j <= r.j1; j++) {
            c.save();
            c.translate(i * TW, j * TH);
            c.drawImage(tile, -TW / 2, -TH / 2, TW, TH);
            c.restore();
          }
        }
      }
      c.restore();
      return;
    }
    // per-instance drawing: extracted instances are simply skipped
    for (const l of F.pat.layers) {
      if (!l.visible) continue;
      const asset = AssetManager.get(l.assetId); if (!asset) continue;
      for (let i = r.i0; i <= r.i1; i++) {
        for (let j = r.j0; j <= r.j1; j++) {
          if (hidden[particleKey(l.id, i, j)]) continue;
          drawInstance(c, l, asset, F.instanceOf(l, i, j), alpha);
        }
      }
    }
  }
  /* One particle instance at an exact world geometry (from fillFrameOf). */
  function drawInstance(c, l, asset, t, alphaMul) {
    const source = AssetManager.sourceOf(asset); if (!source) return;
    c.save();
    c.translate(t.cx, t.cy); c.rotate(degToRad(t.rot));
    c.scale(t.flipH ? -1 : 1, t.flipV ? -1 : 1);
    c.globalAlpha = (typeof l.opacity === "number" ? l.opacity : 1) * alphaMul;
    try { c.drawImage(source, -t.w / 2, -t.h / 2, t.w, t.h); } catch (err) { /* broken asset */ }
    c.restore();
  }

  /* ---- Layout page: pattern layers fill the page from their own frames
     (in z-order), images draw as plain non-wrapping layers. A hidden FOLDER
     (group / pattern layer) hides its whole subtree. opts pass through to
     drawPatternFill (ghost ext/alpha) and alphaMul for image layers. ---- */
  function drawLayoutPage(c, ab, opts) {
    const O = opts || {};
    syncPatternLayers(ab);
    for (const layer of ab.layers) {
      if (layer.type === "group") continue;             // a plain folder draws nothing
      if (!effectiveVisible(ab, layer)) continue;
      if (layer.kind === "pattern") { drawPatternFill(c, ab, layer, O); continue; }
      const asset = AssetManager.get(layer.assetId);
      if (!asset) continue;
      drawLayerOn(c, layer, asset, 0, 0, O.alphaMul);
    }
  }

  /* Main artboard canvas: backing store = canvasSize * dpr (area-capped).
     While a drag/resize/rotate gesture is running the backing runs at HALF
     resolution (4x fewer pixels) and medium smoothing — a big page with a
     pattern fill stays responsive; releasing the handle re-renders at full
     quality in the very next frame. */
  function renderMain(ab) {
    const inter = !!state.interaction && ["move", "resize", "rotate"].includes(state.interaction.type);
    dpr = backingScale(ab.canvasSize.width, ab.canvasSize.height, clamp(window.devicePixelRatio || 1, 1, 2)) * (inter ? 0.5 : 1);
    ensureBacking(cv, ab.canvasSize.width, ab.canvasSize.height, dpr);
    cv.style.width = ab.canvasSize.width + "px";
    cv.style.height = ab.canvasSize.height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = inter ? "medium" : "high";
    ctx.clearRect(0, 0, ab.canvasSize.width, ab.canvasSize.height);
    // background = color * alpha (0% = fully transparent, checker shows through)
    const alpha = clamp((typeof ab.bgAlpha === "number" ? ab.bgAlpha : 100) / 100, 0, 1);
    cv.classList.toggle("bg-solid", alpha >= 1);
    cv.style.backgroundColor = alpha > 0 ? hexToRgba(ab.backgroundColor, alpha) : "#ffffff";
    if (alpha > 0) { ctx.fillStyle = hexToRgba(ab.backgroundColor, alpha); ctx.fillRect(0, 0, ab.canvasSize.width, ab.canvasSize.height); }
    if (ab.kind === "layout") {
      drawLayoutPage(ctx, ab, { scale: dpr });
    } else {
      for (const layer of ab.layers) {
        if (layer.type === "group") continue;
        if (!effectiveVisible(ab, layer)) continue;
        const asset = AssetManager.get(layer.assetId);
        if (!asset) continue;                    // pruned / missing asset — skip
        for (const [dx, dy] of tilesForLayer(ab, layer)) drawLayerOn(ctx, layer, asset, dx, dy);
      }
    }
    updateDisplay(ab);
    renderGhost(ab);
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
    const inter = !!state.interaction;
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
    // Progressive halving — but PING-PONG between two scratch canvases: the
    // old single scratch drew ITSELF onto itself once it had become the
    // source (resizing it for pass 2 cleared it, so the snapshot was blank —
    // everything vanished at zooms needing >= 2 halvings, i.e. <= 25% at
    // dpr 2). Skipped entirely mid-gesture: one cheaper pass is enough for
    // a fast preview, the full chain reruns on release.
    if (!inter) {
      if (!updateDisplay._tmpA) { updateDisplay._tmpA = document.createElement("canvas"); updateDisplay._tmpB = document.createElement("canvas"); }
      let useA = true;
      while (sw / 2 >= tw && sh / 2 >= th && sw > 2 && sh > 2) {
        const hw = Math.max(1, Math.floor(sw / 2)), hh = Math.max(1, Math.floor(sh / 2));
        const t = useA ? updateDisplay._tmpA : updateDisplay._tmpB;
        useA = !useA;
        if (t.width !== hw || t.height !== hh) { t.width = hw; t.height = hh; }
        const tg = t.getContext("2d");
        tg.setTransform(1, 0, 0, 1, 0, 0);
        tg.imageSmoothingEnabled = true;
        tg.imageSmoothingQuality = "high";
        tg.clearRect(0, 0, hw, hh);
        tg.drawImage(src, 0, 0, sw, sh, 0, 0, hw, hh);
        src = t; sw = hw; sh = hh;
      }
    }
    g.drawImage(src, 0, 0, sw, sh, 0, 0, tw, th);
  }

  /* ---- Beyond-canvas GHOSTS (View toggle) — ONLY the parts of layers that
     actually stick out beyond the canvas, at their real positions:
       · a layer pulled fully outside shows as ONE dimmed copy (not the 8
         wrapped instances — those would read as random "instances");
       · while a layer is being DRAGGED fully outside the canvas it is drawn
         semi-transparent right where it is (the drag preview);
       · a layout page: each out-of-page layer shows alone; a PATTERN layer
         keeps filling the page (canvas intact) and shows its anchor ghost;
     The canvas rect itself is hole-punched out, so ghosts never cover the
     artboard. ---- */
  const GHOST_ALPHA = 0.35, DRAG_ALPHA = 0.5;
  function ghostCandidates(ab) {
    // layers whose own rect has any part beyond the canvas (per axis)
    const W = ab.canvasSize.width, H = ab.canvasSize.height;
    return ab.layers.filter(l => l.type !== "group" && effectiveVisible(ab, l)
      && (l.x < 0 || l.y < 0 || l.x + l.width > W || l.y + l.height > H));
  }
  /* A pattern layer's ghost on a page: only its ANCHOR BOX (the tile the
     gizmo frames) beyond the page — showing the PATTERN'S OWN IMAGE
     (baked tile), not a gray placeholder. No hard clip at the anchor edges:
     the layer's own box is the boundary; the ghost field clips the rest, so
     the image never looks "cut" while it is dragged around. */
  function ghostPatternAnchor(g, ab, l, alpha, M, gs) {
    const pat = patternArtboardById(l.patternId);
    const tile = pat ? getBaked(pat).tile : null;
    if (!tile) return;
    g.save();
    g.globalAlpha = alpha;
    g.translate(l.x + l.width / 2, l.y + l.height / 2);
    g.rotate(degToRad(l.rotation || 0));
    const fx = l.flipH ? -1 : 1, fy = l.flipV ? -1 : 1;
    g.scale(fx, fy);
    g.drawImage(tile, -l.width / 2, -l.height / 2, l.width, l.height);
    g.restore();
    g.save();
    // the frame around the anchor so its bounds stay readable
    g.globalAlpha = Math.min(1, alpha + 0.25);
    g.strokeStyle = "#888";
    g.lineWidth = 1 / gs;
    g.setLineDash([4 / gs, 3 / gs]);
    g.strokeRect(l.x, l.y, l.width, l.height);
    g.restore();
  }
  function renderGhost(ab) {
    const gcv = dom.ghostCanvas;
    if (!gcv) return;
    if (!state.view.ghosts || ab.previewMode) { gcv.style.display = "none"; if (gcv.width) { gcv.width = 0; gcv.height = 0; } return; }
    const W = ab.canvasSize.width, H = ab.canvasSize.height;
    // margin around the canvas: at least half the bigger side, and never a
    // narrow ring — a big layer dragged far out must stay visible, not get
    // cut off at the ghost field's edge (that was the "starts clipping" bug)
    const M = Math.max(Math.round(Math.max(W, H) * 0.5), Math.round(Math.max(W + H, 1200) * 0.75), 600);
    const gw = W + 2 * M, gh = H + 2 * M;
    // decorative overlay: cap the area at ~4MP — never a perf problem
    const gs = Math.min(1, backingScale(gw, gh, 1), Math.sqrt(4e6 / (gw * gh)));
    ensureBacking(gcv, gw, gh, Math.max(0.1, gs));
    gcv.style.display = "block";
    gcv.style.width = gw + "px"; gcv.style.height = gh + "px";
    gcv.style.left = -M + "px"; gcv.style.top = -M + "px";
    const g = gcv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, gcv.width, gcv.height);
    // the ghost canvas' (0,0) is WORLD (-M,-M): everything below draws in
    // canvas coords = world + M (via the gs scale)
    g.setTransform(gs, 0, 0, gs, M * gs, M * gs);
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    const dragging = !!(state.interaction && ["move", "resize", "rotate"].includes(state.interaction.type));
    const dragged = dragging && state.interaction.layerStarts ? new Set(Object.keys(state.interaction.layerStarts)) : null;
    if (isLayout(ab)) {
      // On a page the fill belongs to the CANVAS (it stays there, painted by
      // the main render); beyond the page a pattern layer shows only its
      // ANCHOR ghost — the actual IMAGE, semi-transparent while dragging
      // (and the frame alone when ghosts are off, via the gizmo outline).
      for (const l of ab.layers) {
        if (l.kind !== "pattern" || !effectiveVisible(ab, l)) continue;
        const alpha = dragged && dragged.has(l.id) ? DRAG_ALPHA : GHOST_ALPHA;
        ghostPatternAnchor(g, ab, l, alpha, M, gs);
      }
      for (const l of ghostCandidates(ab)) {
        if (l.kind === "pattern") continue;                       // handled above (anchor ghost)
        const asset = AssetManager.get(l.assetId); if (!asset) continue;
        const alpha = dragged && dragged.has(l.id) ? DRAG_ALPHA : GHOST_ALPHA;
        drawLayerOn(g, l, asset, 0, 0, alpha);
      }
    } else if (dragging && dragged && dragged.size) {
      // PATTERN edit mode, mid-drag: BEYOND the canvas only the ORIGINAL of
      // each dragged layer is shown, semi-transparent — no wrapped
      // instances, no cutting at the canvas edge: what left the canvas is
      // simply still visible, like a separate layer dragged out.
      for (const l of ghostCandidates(ab)) {
        const asset = AssetManager.get(l.assetId); if (!asset) continue;
        const alpha = dragged.has(l.id) ? DRAG_ALPHA : GHOST_ALPHA;
        drawLayerOn(g, l, asset, 0, 0, alpha);
      }
    } else {
      // idle: only the real out-of-canvas parts — ONE copy per layer at its
      // true position (the wrapped "instances" were the confusion bug)
      for (const l of ghostCandidates(ab)) {
        const asset = AssetManager.get(l.assetId); if (!asset) continue;
        drawLayerOn(g, l, asset, 0, 0, GHOST_ALPHA);
      }
    }
    // punch the artboard hole — the ghosts live BEYOND the canvas only
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(Math.round(M * gs), Math.round(M * gs), Math.ceil(W * gs), Math.ceil(H * gs));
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

  /* One seamless tile, at 1:1 by default or scaled down to `scale` — the
     scaled bake is what keeps downsized pattern layers sharp (see
     bakeWidthFor / getBaked). */
  function bakeTile(ab, scale) {
    const s = clamp(scale || 1, 0.02, 1);
    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.round(ab.canvasSize.width * s)); off.height = Math.max(1, Math.round(ab.canvasSize.height * s));
    const c = off.getContext("2d");
    c.scale(s, s);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    const alpha = clamp((typeof ab.bgAlpha === "number" ? ab.bgAlpha : 100) / 100, 0, 1);
    if (alpha > 0) {
      c.fillStyle = hexToRgba(ab.backgroundColor, alpha);
      c.fillRect(0, 0, ab.canvasSize.width, ab.canvasSize.height);
    }
    if (ab.kind === "layout") { drawLayoutPage(c, ab, { scale: s }); return off; }   // the whole page: fill + layers
    for (const layer of ab.layers) {
      if (layer.type === "group") continue;
      if (!effectiveVisible(ab, layer)) continue;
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
      a.href = url; a.download = (ab.kind === "layout" ? "layout-" : "pattern-") + ab.canvasSize.width + "x" + ab.canvasSize.height + ".png";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, "image/png");
  }

  return { renderMain, renderPreview, bakeTile, exportPNG, tilesForLayer, patternThumbURL, fillTileRange, fillFrameOf, renderGhost, bakeWidthFor, getBaked };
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
    syncPatternLayers(ab);      // pattern layers mirror their pattern's tile size
    syncPatternChildren(ab);    // extracted particles ride their pattern layer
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

  /* Model-space frame of the current selection: { x, y, w, h, rot }. A group
     shows the live AABB of its children (it has no geometry of its own). */
  function frameGeometry() {
    const sel = getTransformableLayers();   // same filter as update(): locked layers never frame
    if (!sel.length) return null;
    if (sel.length === 1) {
      const l = sel[0];
      if (isGroupLayer(l)) {
        const b = layerWorldAABB(l);
        return b ? { x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top, rot: 0 } : null;
      }
      return { x: l.x, y: l.y, w: l.width, h: l.height, rot: l.rotation };
    }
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
    const f = frameGeometry();
    if (!f) { root.classList.add("hidden"); return; }   // an empty group has no frame yet
    const isMulti = sel.length > 1;
    root.classList.toggle("multi", isMulti);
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
   offset [dx, dy] of the copy under the point, or null. ALL wrap offsets
   are tested (not just the ones intersecting the canvas): the point may sit
   on the part of a layer that pokes out BEYOND the canvas — that part is
   clickable/movable too. */
function hitTestLayer(worldX, worldY, ab, layer) {
  const cx = layer.x + layer.width / 2, cy = layer.y + layer.height / 2;
  const r = degToRad(layer.rotation), cos = Math.cos(r), sin = Math.sin(r);
  const offs = isLayout(ab) ? [[0, 0]] : [[0, 0], [-ab.canvasSize.width, 0], [ab.canvasSize.width, 0], [0, -ab.canvasSize.height], [0, ab.canvasSize.height],
    [-ab.canvasSize.width, -ab.canvasSize.height], [ab.canvasSize.width, -ab.canvasSize.height], [-ab.canvasSize.width, ab.canvasSize.height], [ab.canvasSize.width, ab.canvasSize.height]];
  for (const [dx, dy] of offs) {
    const px = worldX - (cx + dx), py = worldY - (cy + dy);
    const lx = px * cos + py * sin, ly = -px * sin + py * cos;
    if (Math.abs(lx) <= layer.width / 2 && Math.abs(ly) <= layer.height / 2) return [dx, dy];
  }
  return null;
}
/* Reverse pass: topmost layer first (end of array = top z-order).
   Returns { layer, dx, dy } — which tiled copy was actually clicked.
   Points OUTSIDE the canvas are hit-testable too: a layer poking beyond the
   canvas (or its wrapped copy) is selectable and draggable where it shows,
   not only through the layers panel.
   Folders are not picked here — groups have no pixels, pattern layers are
   grabbed by their anchor tile instead (pickPatternLayerAt). */
function pickLayerAt(world) {
  const ab = getActiveArtboard(); if (!ab) return null;
  for (let i = ab.layers.length - 1; i >= 0; i--) {
    const l = ab.layers[i];
    if (!effectiveVisible(ab, l)) continue;         // a hidden folder hides its subtree
    if (effectivelyLocked(ab, l)) continue;          // click falls THROUGH a locked layer
    if (l.kind === "pattern" || l.type === "group") continue;
    if (!AssetManager.get(l.assetId)) continue;
    const t = hitTestLayer(world.x, world.y, ab, l);
    if (t) return { layer: l, dx: t[0], dy: t[1] };
  }
  return null;
}
function rectIntersects(rx, ry, rw, rh, mx, my, mw, mh) {
  return !(rx + rw < mx || rx > mx + mw || ry + rh < my || ry > my + mh);
}

/* The anchor tile (the framed copy, tile (0,0)) of a pattern layer under the
   point — topmost layer wins. opts.onlySelected: only layers already selected
   (used to keep dragging one in particle edit mode). */
function pickPatternLayerAt(world, opts = {}) {
  const ab = getActiveArtboard(); if (!isLayout(ab)) return null;
  for (let k = ab.layers.length - 1; k >= 0; k--) {
    const pl = ab.layers[k];
    if (pl.kind !== "pattern" || !effectiveVisible(ab, pl) || effectivelyLocked(ab, pl)) continue;
    if (opts.onlySelected && !state.selectedLayerIds.includes(pl.id)) continue;
    const cx = pl.x + pl.width / 2, cy = pl.y + pl.height / 2;
    const rot = degToRad(pl.rotation || 0), cos = Math.cos(rot), sin = Math.sin(rot);
    const dx = world.x - cx, dy = world.y - cy;
    const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
    if (Math.abs(lx) <= pl.width / 2 && Math.abs(ly) <= pl.height / 2) return pl;
  }
  return null;
}

/* ============================== PARTICLE PICKING ==============================
   Particle edit mode on a LAYOUT tab: a pattern element INSTANCE = pattern
   layer l of a PATTERN artboard placed at tile (i, j) of a pattern LAYER's
   frame. Topmost pattern layer (fill) wins; within it the top element layer
   and the front tile win. Extracted (hidden) instances are not pickable.
   All geometry goes through Renderer.fillFrameOf — the exact transform the
   fill draws with (scale, rotation AND flips of the pattern layer). */
function pickParticleAt(world) {
  const ab = getActiveArtboard(); if (!isLayout(ab)) return null;
  for (let k = ab.layers.length - 1; k >= 0; k--) {
    const pl = ab.layers[k];
    if (pl.kind !== "pattern" || !effectiveVisible(ab, pl) || effectivelyLocked(ab, pl)) continue;
    const F = Renderer.fillFrameOf(pl); if (!F.pat) continue;
    const hidden = pl.hiddenParticles || {};
    const p = F.fromWorld(world.x, world.y);   // fill-frame coords of the point
    for (let m = F.pat.layers.length - 1; m >= 0; m--) {
      const l = F.pat.layers[m];
      if (!l.visible) continue;
      if (l.locked) continue;               // click falls THROUGH a locked element
      if (!AssetManager.get(l.assetId)) continue;
      const t0 = F.instanceOf(l, 0, 0);      // sizes in fill-frame units
      const half = (t0.w + t0.h) / 2;
      const lcx = (l.x + l.width / 2) * F.sx, lcy = (l.y + l.height / 2) * F.sy;
      // candidate tiles around the point (mirrored back for flipped layers)
      const cix = p.x * F.fx + F.TW / 2 - lcx, ciy = p.y * F.fy + F.TH / 2 - lcy;
      const iA = Math.floor((cix - half) / F.TW) - 1, iB = Math.ceil((cix + half) / F.TW) + 1;
      const jA = Math.floor((ciy - half) / F.TH) - 1, jB = Math.ceil((ciy + half) / F.TH) + 1;
      for (let i = iA; i <= iB; i++) {
        for (let j = jA; j <= jB; j++) {
          if (hidden[particleKey(l.id, i, j)]) continue;
          const t = F.instanceOf(l, i, j);
          const rr = degToRad(t.rot), tc = Math.cos(rr), ts = Math.sin(rr);
          const dx = world.x - t.cx, dy = world.y - t.cy;
          const lx = dx * tc + dy * ts, ly = -dx * ts + dy * tc;
          if (Math.abs(lx) <= t.w / 2 && Math.abs(ly) <= t.h / 2) return { pLayer: pl, layer: l, i, j };
        }
      }
    }
  }
  return null;
}
/* All pattern instances intersecting a rect (marquee), across every pattern
   layer of the layout. Same AABB approximation as the layer marquee. */
function particlesInRect(rx, ry, rw, rh) {
  const ab = getActiveArtboard(); if (!isLayout(ab)) return [];
  const out = [];
  for (const pl of ab.layers) {
    if (pl.kind !== "pattern" || !effectiveVisible(ab, pl)) continue;
    const F = Renderer.fillFrameOf(pl); if (!F.pat) continue;
    const range = Renderer.fillTileRange(ab, pl);
    const hidden = pl.hiddenParticles || {};
    for (const l of F.pat.layers) {
      if (!l.visible || l.locked) continue;   // marquee never captures locked elements
      if (!AssetManager.get(l.assetId)) continue;
      const t0 = F.instanceOf(l, 0, 0);
      const rr = degToRad(t0.rot), tc = Math.cos(rr), ts = Math.sin(rr);
      const hw = Math.abs(t0.w / 2 * tc) + Math.abs(t0.h / 2 * ts);
      const hh = Math.abs(t0.w / 2 * ts) + Math.abs(t0.h / 2 * tc);
      for (let i = range.i0; i <= range.i1; i++) {
        for (let j = range.j0; j <= range.j1; j++) {
          if (hidden[particleKey(l.id, i, j)]) continue;
          const t = F.instanceOf(l, i, j);
          if (rectIntersects(t.cx - hw, t.cy - hh, hw * 2, hh * 2, rx, ry, rw, rh)) out.push({ pLayer: pl, layer: l, i, j });
        }
      }
    }
  }
  return out;
}

/* ============================== FOLDER SELECT ============================== */
/* A plain canvas click on a layer that lives inside a FOLDER (a group or a
   pattern layer) selects the WHOLE outermost folder — dragging then moves
   the folder as one unit. Ctrl+click keeps the layer alone (additive).
   Particle edit mode keeps per-particle clicks: editing individual
   particles is its whole point. */
function folderSelectId(id) {
  const ab = getActiveArtboard(); if (!ab) return id;
  const l = getLayer(id); if (!l) return id;
  let top = id;
  for (const anc of ancestorIds(ab, l)) {
    const a = ab.layers.find(x => x.id === anc);
    if (a && isFolder(a)) top = a.id;   // ancestorIds walks up: last folder = outermost
  }
  return top;
}

/* Seamless patterns: when a drag ENDS and a layer was left FULLY outside
   the canvas (per axis), it re-anchors onto its wrapped copy inside the
   canvas field — tiling is periodic, so the pixels do not change, but the
   gizmo/anchor now sit on the copy the user can actually see and grab. A
   layer only PARTIALLY outside keeps its position: its copy on the other
   side is equally valid, and the user's last placement wins. */
function reanchorOutsideLayers(ab, ids) {
  if (!ab || isLayout(ab) || !ids || !ids.length) return false;
  const W = ab.canvasSize.width, H = ab.canvasSize.height;
  let moved = false;
  ids.forEach(id => {
    const l = getLayer(id); if (!l) return;
    let nx = l.x, ny = l.y;
    if (l.x + l.width <= 0 || l.x >= W) nx = ((l.x % W) + W) % W;
    if (l.y + l.height <= 0 || l.y >= H) ny = ((l.y % H) + H) % H;
    if (nx !== l.x || ny !== l.y) { l.x = nx; l.y = ny; moved = true; }
  });
  return moved;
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
   so the gizmo, move/resize/rotate gestures and group box all agree. A
   locked FOLDER locks its whole subtree (effectivelyLocked). */
function getTransformableLayers() {
  const ab = getActiveArtboard();
  return getSelectedLayers().filter(l => !effectivelyLocked(ab, l));
}
function getGroupBox() {
  const sel = getTransformableLayers();
  if (sel.length < 2 && !(sel.length === 1 && isGroupLayer(sel[0]))) { state.groupBox = null; return null; }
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
  e.preventDefault(); e.stopPropagation();
  const ab = getActiveArtboard();
  const sel = getSelectedLayers().filter(l => !effectivelyLocked(ab, l));
  if (!sel.length) return;
  // A single non-group selection transforms that one layer (a pattern layer
  // included — fully transformable now). A GROUP selection (or a mix)
  // transforms the flattened set around the common frame.
  const single = sel.length === 1 && !isGroupLayer(sel[0]);
  const flat = flattenForTransform(state.selectedLayerIds);
  if (!flat.length) return;
  if (hName === "rot") {
    if (single) {
      const layer = sel[0];
      state.interaction = {
        type: "rotate", checkpointed: false, layerId: layer.id,
        startRotation: layer.rotation,
        centerX: layer.x + layer.width / 2, centerY: layer.y + layer.height / 2,
        startAngle: angleFromCenter(e, ab, layer.x + layer.width / 2, layer.y + layer.height / 2),
      };
    } else {
      const gb = getGroupBox(); if (!gb) return;
      const gc = { x: gb.cx, y: gb.cy };
      state.interaction = {
        type: "rotate", isGroup: true, checkpointed: false,
        groupCenter: gc, groupBox: { ...gb }, groupRotation: gb.rot, startGroupRot: gb.rot,
        layerIds: flat.map(l => l.id),
        startCenters: flat.map(l => ({ x: l.x + l.width / 2, y: l.y + l.height / 2 })),
        startRotations: flat.map(l => l.rotation),
        startAngle: angleFromCenter(e, ab, gc.x, gc.y),
      };
    }
  } else {
    if (single) {
      const layer = sel[0];
      state.interaction = { type: "resize", checkpointed: false, handle: hName, layerId: layer.id, layerStart: { ...layer } };
    } else {
      const gb = getGroupBox(); if (!gb) return;
      state.interaction = {
        type: "resize", isGroup: true, checkpointed: false, handle: hName,
        groupStart: { ...gb },   // { key, cx, cy, w, h, rot } — rot-aware group resizing
        layerStarts: flat.map(l => ({ id: l.id, x: l.x, y: l.y, width: l.width, height: l.height, rotation: l.rotation, flipH: l.flipH, flipV: l.flipV })),
      };
    }
  }
}

/* Move-start map shared by every move gesture: groups are flattened to
   their descendants (transformed directly); pattern children whose pattern
   is in the gesture ride the affine sync instead (flattenForTransform). */
function moveStartsOf(ids) {
  const starts = {};
  flattenForTransform(ids).forEach(l => {
    starts[l.id] = { x: l.x, y: l.y, width: l.width, height: l.height, rotation: l.rotation };
  });
  return starts;
}
function beginMoveInteraction(world, e, extra = {}) {
  const starts = moveStartsOf(state.selectedLayerIds);
  // startBox = AABB of START geometries — the stable snap base (no jitter).
  state.interaction = Object.assign({
    type: "move", checkpointed: false, startWorld: world, layerStarts: starts,
    startBox: getGroupAABB(Object.values(starts)),
    gbStart: state.groupBox ? { cx: state.groupBox.cx, cy: state.groupBox.cy } : null,   // rotated-frame move base
    altClonePending: e.altKey, cloned: false,
  }, extra);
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
  syncPatternLayers(ab); syncPatternChildren(ab);   // fresh model before picking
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
    else {
      // plain click: a layer inside a folder drags its WHOLE outermost folder
      // (Ctrl = the layer alone). If the folder is already selected the
      // selection is kept as is — dragging moves everything selected.
      const gid = state.particleMode ? hit.id : folderSelectId(hit.id);
      if (!state.selectedLayerIds.includes(gid)) selectLayer(gid);
    }
    beginMoveInteraction(world, e);
  } else if (isLayout(ab)) {
    // particle edit mode: clicking a pattern element EXTRACTS it —
    // a real layer copy takes the instance's place, so gizmo, fields, undo and
    // persistence all work with zero special cases from here on. (Extraction
    // wins over grabbing the layer — move the pattern layer with the mode OFF.)
    if (state.particleMode) {
      const pp = pickParticleAt(world);
      if (pp) {
        History.checkpoint();
        const additive = e.shiftKey || e.ctrlKey || e.metaKey;
        const prev = additive ? [...state.selectedLayerIds] : [];
        const nl = extractParticle(ab, pp.pLayer, pp.layer, pp.i, pp.j);
        if (nl) {
          state.selectedLayerIds = [...prev, nl.id];
          state.lastClickedLayerId = nl.id;
          beginMoveInteraction(world, e, { checkpointed: true });
          renderAfterSelectionChange();
          return;
        }
      }
    } else {
      // click on the anchor tile (the framed copy) of a pattern layer:
      // select it and drag the whole fill with it
      const pl = pickPatternLayerAt(world);
      if (pl) {
        if (!state.selectedLayerIds.includes(pl.id)) selectLayer(pl.id);
        beginMoveInteraction(world, e);
        return;
      }
    }
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) selectLayer(null);
    state.interaction = {
      type: "marquee", checkpointed: false, startWorld: world, currentWorld: world,
      additive: e.shiftKey || e.ctrlKey || e.metaKey, baseSelection: [...state.selectedLayerIds],
      particleHits: null,
    };
    updateMarquee();
  } else {
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) selectLayer(null);
    state.interaction = {
      type: "marquee", checkpointed: false, startWorld: world, currentWorld: world,
      additive: e.shiftKey || e.ctrlKey || e.metaKey, baseSelection: [...state.selectedLayerIds],
      particleHits: null,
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
        if (l.type === "group") continue;                      // folders hold no pixels
        if (!effectiveVisible(ab, l) || effectivelyLocked(ab, l)) continue;   // marquee never captures hidden/locked
        let hit = false;
        for (const [dx, dy] of Renderer.tilesForLayer(ab, l)) {
          if (rectIntersects(l.x + dx, l.y + dy, l.width, l.height, rx, ry, rw, rh)) { hit = true; break; }
        }
        if (hit) hitIds.push(l.id);
      }
      if (it.additive) { const set = new Set([...it.baseSelection, ...hitIds]); state.selectedLayerIds = Array.from(set); }
      else state.selectedLayerIds = hitIds;
      state.lastClickedLayerId = state.selectedLayerIds[state.selectedLayerIds.length - 1] || null;
      // particle edit mode: pattern instances crossed by the marquee are
      // collected live (no visual yet) and EXTRACTED on pointerup — one
      // history step for the whole batch
      it.particleHits = state.particleMode && isLayout(ab) ? particlesInRect(rx, ry, rw, rh) : null;
      Gizmo.update(); renderLayersPanel(); updateStatus();
      return;
    }
    case "move": {
      const w = getMouseWorld(e);
      let dx = w.x - it.startWorld.x, dy = w.y - it.startWorld.y;
      if (it.altClonePending && !it.cloned && (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)) {
        History.checkpoint();
        // clone each selected top unit WITH its subtree (groups, patterns and
        // their children stay whole); children remap to cloned parents
        const selSet = new Set(state.selectedLayerIds);
        const units = ab.layers.filter(l => selSet.has(l.id) && !(l.parentId && selSet.has(l.parentId)));
        const cloneIds = [];
        units.forEach(u => {
          const idx = ab.layers.findIndex(x => x.id === u.id);
          const end = layerSpanEnd(ab, idx);
          const block = ab.layers.slice(idx, end);
          const map = new Map();
          block.forEach(x => map.set(x.id, cloneLayer(x)));   // shared assetId; pattern layers deep-copy their hidden map
          const arr = block.map(x => map.get(x.id));
          arr.forEach(c => {
            if (c.parentId && map.has(c.parentId)) c.parentId = map.get(c.parentId).id;
            c.x += 16; c.y += 16; c.locked = false;
          });
          ab.layers.splice(end, 0, ...arr);
          cloneIds.push(...arr.map(c => c.id));
        });
        state.selectedLayerIds = cloneIds;
        it.layerStarts = moveStartsOf(cloneIds);
        it.startBox = getGroupAABB(Object.values(it.layerStarts));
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
      Object.keys(it.layerStarts).forEach(id => {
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
  // seamless patterns: a layer dragged FULLY outside the canvas re-anchors
  // onto its wrapped copy inside the canvas field (visual no-op, anchor fix)
  if (it && it.type === "move" && it.checkpointed && it.layerStarts && !isLayout(ab)) {
    if (reanchorOutsideLayers(ab, Object.keys(it.layerStarts))) Scheduler.mark({ canvas: true });
  }
  dom.artboardArea.classList.remove("active");
  dom.marquee.style.display = "none";
  showSnapGuides([]);
  // marquee over pattern particles: extract everything it crossed and add the
  // new layers to the (live-computed) layer selection
  if (it && it.type === "marquee" && isLayout(ab) && it.particleHits && it.particleHits.length) {
    History.checkpoint();
    const ids = it.particleHits
      .map(h => { const nl = extractParticle(ab, h.pLayer, h.layer, h.i, h.j); return nl ? nl.id : null; })
      .filter(Boolean);
    if (ids.length) {
      state.selectedLayerIds = [...new Set([...state.selectedLayerIds, ...ids])];
      state.lastClickedLayerId = ids[ids.length - 1];
    }
    renderAfterSelectionChange();
  }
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

const FOLDER_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 14 12 20 18 14"/></svg>';
const FOLDER_CLOSED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 14 12 9 18"/></svg>';
const GROUP_THUMB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

/* The panel renders the layer TREE: folders (groups + pattern layers) nest
   their children; children are indented by depth. Rebuilt only on structural
   or selection changes — never during drags. */
/* =====================================================================
   MODULE: LayerDnD — the panel's Figma-style drag & drop
   - every row is THREE drop zones: top strip ABOVE, bottom strip BELOW,
     a folder's middle INSIDE (plain rows widen the strips instead)
   - the whole SELECTION rides the drag (a row outside the selection
     first becomes the selection, exactly like Figma)
   - live feedback: 2px insertion line for above/below, accent outline for
     inside; a dropped-on collapsed folder auto-expands after 700ms hover
   - auto-scroll near the list's top/bottom edges
   - Esc during a drag cancels it (the browser's own drag ghost keeps
     moving, but the drop is refused when the flag is set)
   ===================================================================== */
const LayerDnD = (() => {
  const EDGE = 0.28;          // top/bottom strip height as a share of the row
  const FOLDER_MIDDLE = 0.5;  // a folder's middle band (below EDGE, above 1-EDGE)
  const EXPAND_MS = 700;      // hover time before a collapsed folder opens
  const SCROLL_STEP = 9;      // px per frame while hovering the list's edges
  let dragIds = [];           // ids of the units riding the drag
  let dragging = false;
  let cancelled = false;      // Esc was pressed mid-drag
  let hovered = null;         // { item, zone } currently showing feedback
  let expandTimer = null;     // pending auto-expand of a collapsed folder
  let scrollTimer = null;     // rAF loop id for edge auto-scroll
  let scrollDir = 0;          // -1 up / +1 down / 0 idle

  const clearFeedback = () => {
    if (hovered && hovered.item && hovered.item.isConnected) {
      hovered.item.classList.remove("drop-above", "drop-below", "drop-into");
    }
    hovered = null;
    if (expandTimer) { clearTimeout(expandTimer); expandTimer = null; }
  };
  const clearDrag = () => {
    document.querySelectorAll("#layers-list .layer-item.dragging").forEach(el => el.classList.remove("dragging"));
  };
  function setFeedback(item, zone) {
    if (hovered && hovered.item === item && hovered.zone === zone) return;
    clearFeedback();
    hovered = { item, zone };
    item.classList.add(zone === "into" ? "drop-into" : zone === "above" ? "drop-above" : "drop-below");
  }
  /* Which drop zone does the cursor sit in, for this row? */
  function zoneFor(e, item, isFolder) {
    const r = item.getBoundingClientRect();
    const y = (e.clientY - r.top) / Math.max(1, r.height);
    if (isFolder) {
      if (y < EDGE) return "above";
      if (y > 1 - EDGE) return "below";
      return "into";
    }
    return y < FOLDER_MIDDLE ? "above" : "below";
  }
  /* Can this drop actually do anything? (into own subtree = no-op) */
  function dropAllowed(ids, targetId, zone) {
    const ab = getActiveArtboard(); if (!ab) return false;
    const target = getLayer(targetId); if (!target) return false;
    const moving = new Set();
    ids.forEach(id => { moving.add(id); descendantsOf(ab, id).forEach(d => moving.add(d.id)); });
    if (moving.has(targetId)) return false;
    if (zone === "into") return isFolder(target);
    // a block can always be placed around a target outside its own subtree
    return true;
  }
  function scheduleExpand(folder) {
    if (expandTimer) clearTimeout(expandTimer);
    expandTimer = setTimeout(() => {
      expandTimer = null;
      const ab = getActiveArtboard(); if (!ab || !dragging) return;
      const f = getLayer(folder.id);
      if (f && f.collapsed) {
        f.collapsed = false;
        renderLayersPanel();   // rebuilds rows; the drag keeps going
        ProjectStorage.scheduleAutosave();
      }
    }, EXPAND_MS);
  }
  /* Edge auto-scroll: one rAF loop while the cursor rides the list's edges. */
  function startScroll(dir) {
    if (scrollDir === dir && scrollTimer) return;
    scrollDir = dir;
    if (scrollTimer) return;
    const tick = () => {
      if (!dragging || !scrollDir) { scrollTimer = null; return; }
      dom.layersList.scrollTop += scrollDir * SCROLL_STEP;
      scrollTimer = requestAnimationFrame(tick);
    };
    scrollTimer = requestAnimationFrame(tick);
  }
  function stopScroll() { scrollDir = 0; }

  return {
    get dragging() { return dragging; },
    get cancelled() { return cancelled; },
    /* The ids that ride a drag started on `layerId`: the selection if it
       contains the row, else the row alone (already re-selected by then). */
    dragUnits() {
      const ids = state.selectedLayerIds.filter(id => getLayer(id));
      return ids.length ? ids : [];
    },
    /* Select just the dragged row WITHOUT rebuilding the panel — a DOM
       rebuild inside dragstart kills the native drag. Classes are toggled
       in place; dragend does the full re-render. */
    syncSelection(ids, clickedId) {
      state.selectedLayerIds = ids;
      state.lastClickedLayerId = clickedId || null;
      if (state.selectedGuideId) state.selectedGuideId = null;
      const selSet = new Set(ids);
      document.querySelectorAll("#layers-list .layer-item").forEach(el => {
        const on = selSet.has(el.dataset.id);
        el.classList.toggle("selected", on);
        el.classList.toggle("multi", on && selSet.size > 1);
      });
    },
    afterDragEnd() {
      // the drag may have silently changed the selection (drag an unselected
      // row) — now it is safe to sync gizmo/toolbar/status with a full render
      renderAfterSelectionChange();
    },
    dimRows(ids) {
      const set = new Set(ids);
      document.querySelectorAll("#layers-list .layer-item").forEach(el => {
        if (set.has(el.dataset.id)) el.classList.add("dragging");
      });
    },
    /* A small translucent pill as the drag image (the browser default shows
       a full-width row screenshot, which looks broken for multi-drags). */
    ghost(ids) {
      const g = document.createElement("div");
      g.style.cssText = "position:fixed;top:-100px;left:-100px;background:var(--accent);color:#fff;" +
        "font:600 12px/1 system-ui;padding:8px 14px;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.35);white-space:nowrap;";
      g.textContent = ids.length > 1 ? ids.length + " layers" : ((getLayer(ids[0]) || {}).name || "Layer");
      document.body.appendChild(g);
      setTimeout(() => g.remove(), 0);
      return g;
    },
    rowDragOver(e, item, layer, isFolder) {
      if (!Array.from(e.dataTransfer.types).includes("text/plain")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (cancelled) return;                     // Esc mid-drag: no feedback, no drop
      const zone = zoneFor(e, item, isFolder);
      if (!dropAllowed(dragIds, layer.id, zone)) { clearFeedback(); stopScroll(); return; }
      setFeedback(item, zone === "into" ? "into" : zone);
      if (isFolder && layer.collapsed && zone === "into") scheduleExpand(layer);
      else if (expandTimer) { clearTimeout(expandTimer); expandTimer = null; }
      // edge auto-scroll, even while over a row
      const r = dom.layersList.getBoundingClientRect();
      if (e.clientY < r.top + 24) startScroll(-1);
      else if (e.clientY > r.bottom - 24) startScroll(1);
      else stopScroll();
    },
    rowDrop(e, item, layer, isFolder) {
      e.preventDefault(); e.stopPropagation();
      const zone = zoneFor(e, item, isFolder);
      const ids = dragIds.slice();
      clearFeedback(); stopScroll();
      if (cancelled || !ids.length) return;
      if (!ids.includes(layer.id)) moveLayersRel(ids, layer.id, zone === "into" ? "inside" : zone);
    },
    /* A row was left (cursor moved to another row or out of the list). */
    rowDragLeave() {
      // the NEXT row's dragover sets its own feedback right after; only the
      // auto-scroll keeps running until the next dragover decides otherwise
    },
    listDragOver(e) {
      e.dataTransfer.dropEffect = "move";
      if (cancelled) return;
      clearFeedback();
      dom.layersList.classList.add("drop-end");
      const r = dom.layersList.getBoundingClientRect();
      if (e.clientY < r.top + 24) startScroll(-1);
      else if (e.clientY > r.bottom - 24) startScroll(1);
      else stopScroll();
    },
    listDrop(e) {
      const ids = (e.dataTransfer.getData("text/plain") || "").split(",")
        .filter(id => id && !id.startsWith("asset_"));
      clearFeedback(); stopScroll();
      dom.layersList.classList.remove("drop-end");
      if (cancelled || !ids.length) return;
      moveLayersRel(ids, null, "end");
    },
    endDrag() {
      dragging = false; cancelled = false; dragIds = [];
      clearFeedback(); stopScroll(); clearDrag();
      dom.layersList.classList.remove("drop-end");
      if (scrollTimer) { cancelAnimationFrame(scrollTimer); scrollTimer = null; }
      this.afterDragEnd();
    },
    /* Called by the dragstart handler: records the riding ids. */
    begin(ids) {
      dragging = true; cancelled = false; dragIds = ids;
    },
    cancel() {
      if (!dragging) return;
      cancelled = true;
      clearFeedback(); stopScroll();
    },
  };
})();
function renderLayersPanel() {
  const ab = getActiveArtboard();
  dom.layersList.textContent = "";
  if (!ab || ab.layers.length === 0) {
    const empty = document.createElement("div");
    empty.className = "layer-empty";
    empty.innerHTML = isLayout(ab)
      ? "No layers.<br>Click \u201C+\u201D to add an image file, a pattern or a group."
      : "No layers.<br>Click \u201C+\u201D to add an image file or a group, or drop files on the canvas.";
    dom.layersList.appendChild(empty);
    dom.layerCount.textContent = "0";
    return;
  }
  dom.layerCount.textContent = ab.layers.length;
  const selSet = new Set(state.selectedLayerIds);
  const isMulti = selSet.size > 1;
  const kids = new Map();      // folder id -> children (array order)
  const roots = [];
  ab.layers.forEach(l => {
    const p = l.parentId && ab.layers.some(x => x.id === l.parentId) ? l.parentId : null;
    if (p) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(l); }
    else roots.push(l);
  });
  const renderRow = (layer, depth) => {
    const isPat = layer.kind === "pattern";
    const isGrp = layer.type === "group";
    const folder = isPat || isGrp;
    const asset = folder ? null : AssetManager.get(layer.assetId);
    const item = document.createElement("div");
    const selected = selSet.has(layer.id);
    item.className = "layer-item" + (selected ? " selected" : "") + (selected && isMulti ? " multi" : "")
      + (layer.visible ? "" : " not-visible") + (layer.locked ? " is-locked" : "")
      + (isPat ? " pattern-layer" : "") + (isGrp ? " group-layer" : "") + (depth > 0 ? " child-layer" : "")
      + (folder ? " folder" : "");
    // child indent = the folder's arrow slot + flex gap (pad 7 + arrow 12 +
    // margin 3 + gap 8 = 30): the child's FIRST element (its thumbnail)
    // sits right UNDER the folder's thumbnail
    if (depth > 0) item.style.paddingLeft = (depth * 30) + "px";
    item.draggable = true;
    item.dataset.id = layer.id;
    item.title = isGrp
      ? "Group — drag layers ONTO it to add them inside; drop above/below to reorder; Ctrl+Shift+G ungroups"
      : isPat
        ? "Pattern layer — fills the whole page; double-click to open the pattern, its extracted particles live inside it"
        : (layer.parentId ? "Particle layer — rides its pattern layer" : layer.name);
    if (folder) {
      const arrow = document.createElement("div");
      arrow.className = "layer-arrow" + (layer.collapsed ? "" : " open");
      arrow.innerHTML = layer.collapsed ? FOLDER_CLOSED : FOLDER_OPEN;
      arrow.title = layer.collapsed ? "Expand" : "Collapse";
      arrow.addEventListener("click", (e) => {
        e.stopPropagation();
        layer.collapsed = !layer.collapsed;
        renderLayersPanel();
        ProjectStorage.scheduleAutosave();
      });
      item.appendChild(arrow);
    }
    const thumb = document.createElement("div");
    thumb.className = "layer-thumb";
    if (isPat) {
      const url = Renderer.patternThumbURL(patternArtboardById(layer.patternId));
      if (url) thumb.style.backgroundImage = 'url("' + url + '")';
    } else if (isGrp) {
      thumb.innerHTML = GROUP_THUMB;
    } else if (asset) {
      thumb.style.backgroundImage = 'url("' + asset.blobUrl + '")';  // blob URL: only for UI
    }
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
      if (isPat) {
        // a pattern layer's dbl-click OPENS that pattern for editing — renaming
        // a pattern happens on the patterns list (the sidebar), not here
        const p = patternArtboardById(layer.patternId);
        if (p) activateArtboard(p.id);
        return;
      }
      const n = prompt("Layer name:", layer.name);
      if (n) { History.checkpoint(); updateLayer(layer.id, { name: n.slice(0, 32) }); renderLayersPanel(); }
    });
    item.addEventListener("dragstart", (e) => {
      e.stopPropagation();
      // dragging a row the selection does NOT contain switches the selection
      // to that row first (Figma semantics), otherwise the WHOLE selection
      // rides the drag as one block of units. The panel is NOT rebuilt here
      // (a rebuild inside dragstart aborts the native drag) — classes are
      // synced in place and the full render happens on dragend.
      let ids;
      if (state.selectedLayerIds.includes(layer.id)) {
        ids = LayerDnD.dragUnits();
      } else {
        LayerDnD.syncSelection([layer.id], layer.id);
        ids = [layer.id];
      }
      LayerDnD.begin(ids);
      LayerDnD.dimRows(ids);
      e.dataTransfer.setData("text/plain", ids.join(","));
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setDragImage(LayerDnD.ghost(ids), 12, 12); } catch (_) {}
    });
    item.addEventListener("dragend", () => { LayerDnD.endDrag(); });
    // Figma-style zones per row: top strip = ABOVE, bottom strip = BELOW,
    // a folder's middle = INSIDE it. Feedback: insertion line for above/below,
    // soft outline for inside. All feedback is managed by LayerDnD so it
    // never flickers between rows.
    item.addEventListener("dragover", (e) => LayerDnD.rowDragOver(e, item, layer, folder));
    item.addEventListener("drop", (e) => LayerDnD.rowDrop(e, item, layer, folder));
    dom.layersList.appendChild(item);
  };
  const renderList = (list, depth) => {
    for (let i = list.length - 1; i >= 0; i--) {   // top layer first
      const layer = list[i];
      renderRow(layer, depth);
      if (isFolder(layer) && !layer.collapsed) {
        renderList(kids.get(layer.id) || [], depth + 1);
      }
    }
  };
  renderList(roots, 0);
}

/* One TAB = one project: its own patterns + layouts, its own file name.
   The dot marks unsaved changes (vs the last file save/open). */
function renderTabs() {
  dom.tabsBar.textContent = "";
  state.projects.forEach(p => {
    const tab = document.createElement("div");
    tab.className = "tab" + (p.id === state.activeProjectId ? " active" : "");
    tab.dataset.id = p.id;
    const name = document.createElement("span");
    name.className = "tab-name"; name.textContent = p.name;
    name.title = p.name + (p.projectFileName ? " (" + p.projectFileName + ".ptrn)" : " (not saved yet)") + " — double-click to rename";
    name.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const n = prompt("Project name:", p.name);
      if (n) { p.name = n.slice(0, 32); renderTabs(); ProjectStorage.scheduleAutosave(); }
    });
    tab.appendChild(name);
    if (ProjectStorage.isProjectDirty(p)) {   // unsaved-changes dot on the tab
      const dot = document.createElement("span");
      dot.className = "tab-dot"; dot.title = "Unsaved changes (Ctrl+S to save)";
      tab.appendChild(dot);
    }
    const close = document.createElement("button");
    close.className = "tab-close"; close.textContent = "×"; close.title = "Close project";
    close.addEventListener("click", (e) => { e.stopPropagation(); closeProject(p.id); });
    tab.appendChild(close);
    tab.addEventListener("click", () => switchProject(p.id));
    dom.tabsBar.appendChild(tab);
  });
  const plus = document.createElement("button");
  plus.className = "tab-plus"; plus.textContent = "+";
  plus.title = "New project (new tab)";
  plus.addEventListener("click", (e) => { e.stopPropagation(); newProjectTab(); });
  dom.tabsBar.appendChild(plus);
}

/* The sidebar: the project's Patterns / Layouts switcher + the artboard list.
   The layers panel below always shows the ACTIVE artboard (the canvas). */
function renderSidebar() {
  const p = activeProject();
  dom.boardList.textContent = "";
  if (!p) { dom.sideTitle.textContent = "Patterns"; dom.sideCount.textContent = "0"; return; }
  const isLaySide = p.side === "layout";
  dom.sidePatterns.classList.toggle("active", !isLaySide);
  dom.sideLayouts.classList.toggle("active", isLaySide);
  dom.sideTitle.textContent = isLaySide ? "Layouts" : "Patterns";
  dom.btnNewBoard.title = isLaySide ? "New layout…" : "New pattern";
  const list = p.artboards.filter(a => isLayout(a) === isLaySide);
  dom.sideCount.textContent = String(list.length);
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "board-empty";
    empty.innerHTML = isLaySide
      ? "No layouts yet.<br>Click + to create one."
      : "No patterns yet.<br>Click + to create one.";
    dom.boardList.appendChild(empty);
    return;
  }
  list.forEach(ab => {
    const row = document.createElement("div");
    row.className = "board-item" + (ab.id === p.activeId ? " active" : "");
    row.title = ab.name + " (" + ab.canvasSize.width + "×" + ab.canvasSize.height + ") — double-click to rename";
    const ic = document.createElement("span");
    ic.className = "board-ic";
    ic.innerHTML = isLayout(ab)
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="7.5" r="2.2"/><circle cx="16.5" cy="7.5" r="2.2"/><circle cx="7.5" cy="16.5" r="2.2"/><circle cx="16.5" cy="16.5" r="2.2"/></svg>';
    const name = document.createElement("span");
    name.className = "board-name"; name.textContent = ab.name;
    const size = document.createElement("span");
    size.className = "board-size"; size.textContent = ab.canvasSize.width + "×" + ab.canvasSize.height;
    const close = document.createElement("button");
    close.className = "board-close"; close.textContent = "×";
    close.title = isLayout(ab) ? "Close layout" : "Close pattern";
    close.addEventListener("click", (e) => { e.stopPropagation(); closeArtboard(ab.id); });
    row.appendChild(ic); row.appendChild(name); row.appendChild(size); row.appendChild(close);
    row.addEventListener("click", () => activateArtboard(ab.id));
    name.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      const n = prompt("Name:", ab.name);
      if (n) renameArtboard(ab.id, n);
    });
    dom.boardList.appendChild(row);
  });
}

/* Sidebar tab click: switch the side and open its last (or first) artboard.
   A side with NO artboards does not keep showing the other side's canvas —
   for Layouts that state opens the NEW-LAYOUT form right away (the user
   came here to make a layout), for Patterns it falls back to a fresh
   pattern artboard. */
function switchSide(side) {
  const p = activeProject(); if (!p) return;
  const isLay = side === "layout";
  if (p.side === (isLay ? "layout" : "pattern")) return;
  const last = isLay ? p.lastLayoutId : p.lastPatternId;
  const first = p.artboards.find(a => isLayout(a) === isLay);
  const target = (last && p.artboards.some(a => a.id === last)) ? last : (first || {}).id || null;
  if (target) { activateArtboard(target); return; }
  if (isLay) {
    p.side = "layout";
    p.activeId = null;                 // no layout to show yet
    refreshAll();
    openLayoutDialog();                // the creation form IS the artboard's content now
    return;
  }
  const nab = newArtboard("Pattern 1");
  p.artboards.push(nab); p.activeId = nab.id;
  activateArtboard(nab.id);
}

function updateToolbar() {
  const ab = getActiveArtboard();
  const sel = getSelectedLayers();
  const guide = ab && state.selectedGuideId ? (ab.guides || []).find(g => g.id === state.selectedGuideId) : null;
  const hasSel = sel.length > 0, hasSingle = sel.length === 1, guideSel = !!guide;
  dom.layerControls.classList.toggle("hidden", !hasSel && !guideSel);
  dom.layerControlsDivider.classList.toggle("hidden", !hasSel && !guideSel);
  // Canvas properties = the "nothing selected" state: click the empty canvas
  // (or outside it) and the page's size + background take the layer fields' place
  const showCanvasProps = !hasSel && !guideSel && !!ab;
  dom.canvasProps.classList.toggle("hidden", !showCanvasProps);
  if (showCanvasProps) {
    if (document.activeElement !== dom.inputCanvasW) dom.inputCanvasW.value = ab.canvasSize.width;
    if (document.activeElement !== dom.inputCanvasH) dom.inputCanvasH.value = ab.canvasSize.height;
    dom.bgPick.value = ab.backgroundColor || "#ffffff";
    if (document.activeElement !== dom.inputBgAlpha) {
      dom.inputBgAlpha.value = typeof ab.bgAlpha === "number" ? Math.round(ab.bgAlpha) : 100;
    }
  }
  const singleGroup = hasSingle && isGroupLayer(sel[0]);   // a group has no size fields of its own
  dom.layerProps.classList.toggle("hidden", !hasSingle);   // X/Y shown for layers AND groups; W/H only for layers
  Array.from(dom.layerProps.querySelectorAll(".sz-field[data-prefix='W'], .sz-field[data-prefix='H'], #btn-lock"))
    .forEach(el => el.classList.toggle("hidden", singleGroup));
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
  const isLay = isLayout(ab);
  const previewOn = ab ? ab.previewMode : false;
  $("btn-preview").classList.toggle("active", previewOn);
  $("btn-preview").classList.toggle("hidden", isLay);      // layouts have no tile preview
  // particle edit mode: shown for a selected pattern layer OR while it is on
  // (so it can be turned OFF with a child selected). The mode ends when the
  // ACTIVE ARTBOARD changes — but NOT when the selection changes: extracting
  // one particle selects the child, and the next click must still extract.
  const patSel = isLay && sel.some((l) => l.kind === "pattern");
  if (state._particleModeOnAb !== (ab ? ab.id : null)) {
    state._particleModeOnAb = ab ? ab.id : null;
    state.particleMode = false;
  }
  $("btn-particles").classList.toggle("hidden", !(isLay && (state.particleMode || patSel)));
  $("btn-particles").classList.toggle("active", state.particleMode);
  $("particles-label").textContent = state.particleMode ? "Particles: on" : "Particles";
  dom.previewIcon.innerHTML = previewOn
    ? '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'
    : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
  dom.previewLabel.textContent = previewOn ? "Previewing" : "Preview";
  dom.previewEditBtn.classList.toggle("hidden", isLay || !previewOn);
  dom.previewEditBtn.classList.toggle("active", state.previewEditable);
  $("preview-edit-label").textContent = state.previewEditable ? "Editing" : "Edit";
  // "+" in the layers panel: image / pattern (layout) / group
  dom.btnAddLayer.title = isLay ? "Add — image file, pattern or group" : "Add — image file or group";
  if (hasSingle) {
    const l = sel[0];
    if (!singleGroup) {
      if (document.activeElement !== dom.inputWidth)    dom.inputWidth.value    = Math.round(l.width);
      if (document.activeElement !== dom.inputHeight)   dom.inputHeight.value   = Math.round(l.height);
    }
    // X/Y work for a plain layer AND for a group (the group's AABB top-left)
    if (document.activeElement !== dom.inputPosX) dom.inputPosX.value = Math.round(posFieldValue("x") || 0);
    if (document.activeElement !== dom.inputPosY) dom.inputPosY.value = Math.round(posFieldValue("y") || 0);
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
  $("gp-row-ghosts").classList.toggle("on", state.view.ghosts);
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
  const ab = getActiveArtboard(); if (!ab || ab.kind === "layout") return;   // a page has no tile preview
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
/* Flips: a GROUP mirrors its whole content around the group box; a layer or
   pattern layer flips around its own center (a flipped pattern layer mirrors
   the fill, its children ride via the affine sync). */
function actFlipH() { flipSelection("h"); }
function actFlipV() { flipSelection("v"); }

/* ==================== MULTI-SELECTION ALIGN / DISTRIBUTE ====================
   Figma-style: alignment is measured on each layer's WORLD bounding box (the
   axis-aligned box a rotated layer visually occupies) and targets the common
   bounding box of the whole selection. Distribute puts equal GAPS between the
   neighboring boxes along the axis; the two extreme layers stay in place.
   Locked layers are skipped; groups contribute their whole subtree
   (flattenForTransform) — a folder aligns as one would expect its content to. */
function alignAction(mode) {
  const flat = flattenForTransform(state.selectedLayerIds);   // groups -> descendants
  const sel = flat.filter(l => !isGroupLayer(l));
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
/* Layer W/H input commit — ONE function for both axes (proportional lock aware).
   Groups have no size fields of their own (their frame = the children AABB). */
function applyLayerSize(axis) {
  const l = getSelectedLayers()[0]; if (!l || l.locked || isGroupLayer(l)) return;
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
/* ==================== LAYER POSITION (panel X/Y strip) ====================
   X/Y of the selected layer, measured from the canvas origin — or, for a
   layer inside a PATTERN, from the pattern layer's top-left corner in the
   pattern's own (rotated) frame. Math and drag-scrubbing work like every
   other number field. */
function posRefFrame() {
  const ab = getActiveArtboard(); if (!ab) return null;
  const l = getSelectedLayers()[0]; if (!l) return null;
  for (const anc of ancestorIds(ab, l)) {
    const a = ab.layers.find(x => x.id === anc);
    if (a && a.kind === "pattern") return Renderer.fillFrameOf(a);   // nearest pattern-layer ancestor
  }
  return null;
}
function posFieldValue(axis) {
  const l = getSelectedLayers()[0]; if (!l) return null;
  // a GROUP's position is its AABB top-left (children move as one via setLayerPos)
  if (isGroupLayer(l)) {
    const b = layerWorldAABB(l); if (!b) return 0;
    return axis === "x" ? b.left : b.top;
  }
  const F = posRefFrame();
  if (F && F.pat) {
    const p = F.fromWorld(l.x, l.y);
    return axis === "x" ? p.x + F.TW / 2 : p.y + F.TH / 2;
  }
  return axis === "x" ? l.x : l.y;
}
function setLayerPos(axis, v) {
  const l = getSelectedLayers()[0]; if (!l || l.locked) return;
  // a GROUP: shifting the AABB's edge shifts every descendant by the delta
  if (isGroupLayer(l)) {
    const ab = getActiveArtboard(); if (!ab) return;
    const b = layerWorldAABB(l); if (!b) return;
    const d = axis === "x" ? v - b.left : v - b.top;
    if (!d) return;
    History.checkpoint();
    descendantsOf(ab, l.id).forEach(c => updateLayer(c.id, axis === "x" ? { x: c.x + d } : { y: c.y + d }));
    refreshAfterStructureChange();
    return;
  }
  const F = posRefFrame();
  if (F && F.pat) {
    const cur = F.fromWorld(l.x, l.y);
    const w = F.offToWorld(axis === "x" ? v - F.TW / 2 : cur.x, axis === "y" ? v - F.TH / 2 : cur.y);
    updateLayer(l.id, { x: w.x, y: w.y });
  } else updateLayer(l.id, axis === "x" ? { x: v } : { y: v });
}
function applyLayerPos(axis) {
  const l = getSelectedLayers()[0]; if (!l) return;
  const ab = getActiveArtboard();
  const F = posRefFrame();
  const inp = axis === "x" ? dom.inputPosX : dom.inputPosY;
  const base = F && F.pat ? (axis === "x" ? F.TW : F.TH)
    : (ab ? (axis === "x" ? ab.canvasSize.width : ab.canvasSize.height) : 0);
  const v = evalNumericField(inp.value, base);
  if (v == null) { inp.value = Math.round(posFieldValue(axis) || 0); return; }   // junk -> revert to current
  History.checkpoint();
  setLayerPos(axis, v);
  updateToolbar();
  inp.value = Math.round(posFieldValue(axis) || 0);   // the input keeps focus after Enter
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
  let w = clamp(Math.round(evalNumericField(dom.inputCanvasW.value) ?? ab.canvasSize.width), 32, 4096);
  let h = clamp(Math.round(evalNumericField(dom.inputCanvasH.value) ?? ab.canvasSize.height), 32, 4096);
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
/* Place a popover under its button, clamped to the viewport so it never
   runs off the right/left edge on narrow phones. Call AFTER un-hiding. */
function placePopover(pop, btn, minWidth) {
  const rect = btn.getBoundingClientRect();
  const w = Math.max(minWidth || 0, pop.offsetWidth || 0);
  pop.style.top = (rect.bottom + 4) + "px";
  pop.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - w - 8)) + "px";
}
function openMenu() {
  closeViewPopover();
  dom.menuPopover.classList.remove("hidden");
  placePopover(dom.menuPopover, $("btn-menu"), 200);
  History.updateUndoMenu();
  $("menu-autosave").classList.toggle("checked", state.autosaveEnabled);
}
function closeMenu() { dom.menuPopover.classList.add("hidden"); }
function openHelpPopover() {
  closeMenu(); closeViewPopover();
  dom.helpPopover.classList.remove("hidden");
  placePopover(dom.helpPopover, $("btn-help"), 200);
}
function closeHelpPopover() { dom.helpPopover.classList.add("hidden"); }
function openShortcutsModal() {
  dom.shortcutsModal.classList.remove("hidden");
}
function closeShortcutsModal() {
  dom.shortcutsModal.classList.add("hidden");
}
/* ---- Save-project dialog (first Ctrl+S on a new project, and Ctrl+Shift+S).
   A different name RENAMES the project tab, then the project is saved under it
   and every later Ctrl+S goes into that file silently. */
function openSaveDialog() {
  const p = activeProject();
  dom.saveNameInput.value = (p && p.projectFileName) || (p ? p.name : "pattern");
  dom.saveModal.classList.remove("hidden");
  dom.saveNameInput.focus(); dom.saveNameInput.select();
}
function closeSaveDialog() { dom.saveModal.classList.add("hidden"); }
async function confirmSaveDialog() {
  const name = ProjectStorage.sanitizeFileNameBase(dom.saveNameInput.value);
  if (!name) { dom.saveNameInput.select(); return; }   // empty after sanitize -> stay open
  closeSaveDialog();
  await saveProjectAs(name);   // also renames the project tab to the file name
}

/* ============================== NEW LAYOUT DIALOG ==============================
   Photoshop-style: preset (A4 & co), units (px/mm/cm/in) + dpi, size with math
   (evalNumericField), orientation, and which pattern fills the new page. */
const LAYOUT_PRESETS = [
  { id: "a4", label: "A4 · 210 × 297 mm", w: 210, h: 297, unit: "mm" },
  { id: "a3", label: "A3 · 297 × 420 mm", w: 297, h: 420, unit: "mm" },
  { id: "a5", label: "A5 · 148 × 210 mm", w: 148, h: 210, unit: "mm" },
  { id: "a2", label: "A2 · 420 × 594 mm", w: 420, h: 594, unit: "mm" },
  { id: "letter", label: "Letter · 8.5 × 11 in", w: 8.5, h: 11, unit: "in" },
  { id: "legal", label: "Legal · 8.5 × 14 in", w: 8.5, h: 14, unit: "in" },
  { id: "tabloid", label: "Tabloid · 11 × 17 in", w: 11, h: 17, unit: "in" },
  { id: "fhd", label: "Full HD · 1920 × 1080 px", w: 1920, h: 1080, unit: "px" },
  { id: "square", label: "Square · 1080 × 1080 px", w: 1080, h: 1080, unit: "px" },
  { id: "story", label: "Story · 1080 × 1920 px", w: 1080, h: 1920, unit: "px" },
  { id: "custom", label: "Custom", w: 0, h: 0, unit: "px" },
];
let lyPrevUnit = "mm";
function lyUnit() { return dom.lyUnit.value || "px"; }
function lyDpi() { return parseInt(dom.lyDpi.value, 10) || 96; }
function unitToPx(v, unit, dpi) {
  if (unit === "px") return v;
  if (unit === "mm") return (v / 25.4) * dpi;
  if (unit === "cm") return ((v * 10) / 25.4) * dpi;
  if (unit === "in") return v * dpi;
  return v;
}
function pxToUnit(px, unit, dpi) {
  if (unit === "px") return px;
  if (unit === "mm") return (px * 25.4) / dpi;
  if (unit === "cm") return ((px / 10) * 25.4) / dpi;
  if (unit === "in") return px / dpi;
  return px;
}
function lySyncOrientation() {
  const w = parseFloat(dom.lyW.value) || 0, h = parseFloat(dom.lyH.value) || 0;
  dom.lyPortrait.classList.toggle("active", w <= h);
  dom.lyLandscape.classList.toggle("active", w > h);
}
function lyUpdateUnitUI() { dom.lyDpiRow.style.display = lyUnit() === "px" ? "none" : "flex"; }
function lyApplyPreset() {
  const p = LAYOUT_PRESETS.find(x => x.id === dom.lyPreset.value);
  if (!p || p.id === "custom") return;
  lyPrevUnit = p.unit;
  dom.lyUnit.value = p.unit;
  dom.lyW.value = p.w;
  dom.lyH.value = p.h;
  lyUpdateUnitUI();
  lySyncOrientation();
}
function lyConvertUnits(oldUnit) {
  const dpi = lyDpi();
  const pxW = unitToPx(parseFloat(dom.lyW.value) || 0, oldUnit, dpi);
  const pxH = unitToPx(parseFloat(dom.lyH.value) || 0, oldUnit, dpi);
  dom.lyW.value = Math.round(pxToUnit(pxW, lyUnit(), dpi) * 100) / 100;
  dom.lyH.value = Math.round(pxToUnit(pxH, lyUnit(), dpi) * 100) / 100;
  lySyncOrientation();
}
function lySwapOrientation() {
  const w = dom.lyW.value, h = dom.lyH.value;
  dom.lyW.value = h; dom.lyH.value = w;
  lySyncOrientation();
}
function openLayoutDialog() {
  const p = activeProject(); if (!p) return;
  dom.lyName.value = "Layout " + (p.artboards.filter(isLayout).length + 1);
  // presets
  dom.lyPreset.textContent = "";
  LAYOUT_PRESETS.forEach(preset => {
    const o = document.createElement("option");
    o.value = preset.id; o.textContent = preset.label;
    dom.lyPreset.appendChild(o);
  });
  // optional pre-fill: which pattern becomes the first pattern layer
  const pats = p.artboards.filter(a => !isLayout(a));
  dom.lyPattern.textContent = "";
  const none = document.createElement("option");
  none.value = ""; none.textContent = "No pattern fill";
  dom.lyPattern.appendChild(none);
  pats.forEach(pat => {
    const o = document.createElement("option");
    o.value = pat.id;
    o.textContent = pat.name + " (" + pat.canvasSize.width + "×" + pat.canvasSize.height + ")";
    dom.lyPattern.appendChild(o);
  });
  const act = getActiveArtboard();
  const def = act && !isLayout(act) ? act
    : (pats.find(x => x.id === p.lastPatternId) || pats.find(x => x.layers.length) || pats[0] || null);
  dom.lyPattern.value = def ? def.id : "";
  dom.lyPreset.value = "a4";
  lyApplyPreset();
  dom.layoutModal.classList.remove("hidden");
  dom.lyName.focus(); dom.lyName.select();
}
function closeLayoutDialog() { dom.layoutModal.classList.add("hidden"); }
function confirmLayoutDialog() {
  const unit = lyUnit(), dpi = lyDpi();
  const evW = evalNumericField(dom.lyW.value), evH = evalNumericField(dom.lyH.value);
  if (evW == null || evH == null || evW <= 0 || evH <= 0) { dom.lyW.focus(); return; }
  const w = Math.round(clamp(unitToPx(evW, unit, dpi), 32, 4096));
  const h = Math.round(clamp(unitToPx(evH, unit, dpi), 32, 4096));
  const p = activeProject(); if (!p) return;
  closeLayoutDialog();
  const name = (dom.lyName.value || "").trim().slice(0, 32) || ("Layout " + (p.artboards.filter(isLayout).length + 1));
  addLayout(name, w, h, dom.lyPattern.value || null);
}
/* ============================== "+" POPOVER & PATTERN PICKER ==============================
   The layers panel "+": add an image file (system picker), a pattern of this
   project (layout only — patterns fill a page), or an empty GROUP folder
   that layers can be dropped into. */
function openAddPopover() {
  closeAllPopovers();
  const ab = getActiveArtboard(); if (!ab) return;
  const patItem = $("add-item-pattern");
  if (patItem) patItem.classList.toggle("hidden", !isLayout(ab));   // patterns only fill pages
  const rect = dom.btnAddLayer.getBoundingClientRect();
  dom.addPopover.style.top = (rect.bottom + 4) + "px";
  dom.addPopover.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 200 - 8)) + "px";
  dom.addPopover.classList.remove("hidden");
}
function closeAddPopover() { dom.addPopover.classList.add("hidden"); }
function openPatpickModal() {
  const p = activeProject();
  const ab = getActiveArtboard();
  if (!p || !isLayout(ab)) return;
  dom.patpickList.textContent = "";
  const pats = p.artboards.filter(a => !isLayout(a));
  if (!pats.length) {
    const empty = document.createElement("div");
    empty.className = "pp-empty";
    empty.textContent = "No patterns in this project yet. Create one on the Patterns tab first.";
    dom.patpickList.appendChild(empty);
  } else {
    pats.forEach(pat => {
      const label = document.createElement("label");
      label.className = "pp-item";
      const cb = document.createElement("input");
      cb.type = "checkbox"; cb.value = pat.id;
      const thumb = document.createElement("span");
      thumb.className = "pp-thumb";
      const url = Renderer.patternThumbURL(pat);
      if (url) thumb.style.backgroundImage = 'url("' + url + '")';
      const nm = document.createElement("span");
      nm.className = "pp-name"; nm.textContent = pat.name;
      const sz = document.createElement("span");
      sz.className = "pp-size"; sz.textContent = pat.canvasSize.width + "×" + pat.canvasSize.height;
      label.appendChild(cb); label.appendChild(thumb); label.appendChild(nm); label.appendChild(sz);
      dom.patpickList.appendChild(label);
    });
  }
  updatePatpickOk();
  dom.patpickModal.classList.remove("hidden");
}
function patpickChecked() { return Array.from(dom.patpickList.querySelectorAll("input:checked")).map(i => i.value); }
function updatePatpickOk() { dom.btnPatpickOk.disabled = patpickChecked().length === 0; }
function closePatpickModal() { dom.patpickModal.classList.add("hidden"); }
function confirmPatpickModal() {
  const ids = patpickChecked(); if (!ids.length) return;
  const ab = getActiveArtboard(); if (!ab) return;
  closePatpickModal();
  addPatternLayers(ab, ids);
}

function openViewPopover() {
  closeMenu();
  const rect = dom.btnView.getBoundingClientRect();
  dom.viewPopover.style.top = (rect.bottom + 4) + "px";
  dom.viewPopover.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 270 - 8)) + "px";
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
  else if (action === "group") groupSelected();
  else if (action === "ungroup") ungroupSelected();
}
function closeAllPopovers() { closeMenu(); closeViewPopover(); closeHelpPopover(); closeContextMenu(); closeAddPopover(); }
function handleMenuAction(action) {
  switch (action) {
    case "new-pattern": addPatternArtboard(); break;
    case "new-layout": openLayoutDialog(); break;
    case "new-project": newProjectTab(); break;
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
   all go through exactly this path — no per-field special cases. The change
   event right after an Enter commit is swallowed (the blur would otherwise
   commit the same value a second time and pollute undo with a no-op step). */
function bindNumberField(input, { scrub, commit }) {
  if (!input) return;
  if (scrub) enableScrub(input, scrub);
  if (commit) {
    let committedByKey = false;
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { committedByKey = true; commit(); input.blur(); }
    });
    input.addEventListener("change", () => {
      if (committedByKey) { committedByKey = false; return; }
      commit();
    });
  }
}
/* ONE scrub helper per CONCEPT (not per field): layer size, canvas size. */
function layerSizeScrub(axis) {
  return (v) => {
    const l = getSelectedLayers()[0]; if (!l || l.locked || isGroupLayer(l)) return;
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
    ab.canvasSize = { width: clamp(w, 32, 4096), height: clamp(h, 32, 4096) };
    if (lock) (axis === "w" ? dom.inputCanvasH : dom.inputCanvasW).value = axis === "w" ? ab.canvasSize.height : ab.canvasSize.width;
    renderGrid(); Scheduler.mark({ canvas: true, preview: true, gizmo: true }); updateStatus();
  };
}
function setupScrubbableInputs() {
  bindNumberField(dom.inputWidth,  { scrub: layerSizeScrub("w"), commit: () => applyLayerSize("w") });
  bindNumberField(dom.inputHeight, { scrub: layerSizeScrub("h"), commit: () => applyLayerSize("h") });
  bindNumberField(dom.inputPosX, { scrub: (v) => setLayerPos("x", v), commit: () => applyLayerPos("x") });
  bindNumberField(dom.inputPosY, { scrub: (v) => setLayerPos("y", v), commit: () => applyLayerPos("y") });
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
  if (mod && e.altKey && !e.shiftKey && e.code === "KeyN") { e.preventDefault(); addPatternArtboard(); return; }
  if (mod && e.altKey && !e.shiftKey && e.code === "KeyL") { e.preventDefault(); openLayoutDialog(); return; }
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
  if (mod && e.altKey && !e.shiftKey && e.code === "KeyG") { e.preventDefault(); toggleSnap(); return; }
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
    if (LayerDnD.dragging) { LayerDnD.cancel(); return; }   // Esc cancels a panel drag-in-progress
    if (!dom.shortcutsModal.classList.contains("hidden")) { closeShortcutsModal(); return; }
    if (!dom.saveModal.classList.contains("hidden")) { closeSaveDialog(); return; }
    if (!dom.layoutModal.classList.contains("hidden")) { closeLayoutDialog(); return; }
    if (!dom.patpickModal.classList.contains("hidden")) { closePatpickModal(); return; }
    if (state.selectedGuideId) { state.selectedGuideId = null; Guides.updateSelection(); return; }
    selectLayer(null); closeAllPopovers(); return;
  }
  // z-order: [ / ] = one step down / up, Ctrl+[ / Ctrl+] = to the very bottom / top
  if (e.code === "BracketLeft") { e.preventDefault(); if (mod) sendToBack(); else sendBackward(); return; }
  if (e.code === "BracketRight") { e.preventDefault(); if (mod) bringToFront(); else bringForward(); return; }
  // groups: Ctrl+G groups the selection, Ctrl+Shift+G ungroups selected folders
  if (mod && !e.altKey && e.code === "KeyG") {
    e.preventDefault();
    if (e.shiftKey) ungroupSelected(); else groupSelected();
    return;
  }
  // arrow-key nudging flattens groups (their children move) and skips locked
  // layers AND children whose pattern layer is also selected (they ride sync)
  const sel = flattenForTransform(state.selectedLayerIds);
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
  renderLayersPanel(); renderTabs(); renderSidebar();
  updateToolbar(); updateStatus();
  Gizmo.update();
  Scheduler.mark({ canvas: true, preview: true });
  gcAssets();
  ProjectStorage.scheduleAutosave();
}
function refreshAfterUndo() {
  state.groupBox = null;   // an undone group frame position/size is stale
  renderLayersPanel(); renderTabs(); renderSidebar();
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
  // No active artboard (e.g. the Layouts tab of a project with no layouts):
  // hide the stale canvas instead of showing the other side's artboard
  dom.artboardArea.classList.toggle("no-board", !getActiveArtboard());
  updateWorldTransform();
  renderLayersPanel(); renderTabs(); renderSidebar();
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
  // new-layout dialog: preset / units / dpi / orientation / pattern / create
  $("btn-layout-ok").addEventListener("click", confirmLayoutDialog);
  $("btn-layout-cancel").addEventListener("click", closeLayoutDialog);
  $("btn-layout-close").addEventListener("click", closeLayoutDialog);
  dom.layoutModal.querySelector(".sc-backdrop").addEventListener("click", closeLayoutDialog);
  dom.lyPreset.addEventListener("change", lyApplyPreset);
  dom.lyUnit.addEventListener("change", () => { lyConvertUnits(lyPrevUnit); lyPrevUnit = lyUnit(); lyUpdateUnitUI(); });
  dom.lyW.addEventListener("input", lySyncOrientation);
  dom.lyH.addEventListener("input", lySyncOrientation);
  dom.lyPortrait.addEventListener("click", () => { const w = parseFloat(dom.lyW.value) || 0, h = parseFloat(dom.lyH.value) || 0; if (w > h) lySwapOrientation(); });
  dom.lyLandscape.addEventListener("click", () => { const w = parseFloat(dom.lyW.value) || 0, h = parseFloat(dom.lyH.value) || 0; if (w <= h) lySwapOrientation(); });
  [dom.lyName, dom.lyW, dom.lyH].forEach(inp => inp.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") confirmLayoutDialog();
    else if (e.key === "Escape") closeLayoutDialog();
  }));
  // particle edit mode toggle (layout tabs only — button is hidden elsewhere)
  $("btn-particles").addEventListener("click", () => { state.particleMode = !state.particleMode; updateToolbar(); });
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
    else if (key === "ghosts") { state.view.ghosts = !state.view.ghosts; applyViewUI(); Scheduler.mark({ canvas: true }); }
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
    if (!dom.addPopover.contains(e.target) && !dom.btnAddLayer.contains(e.target)) closeAddPopover();
  });

  // sidebar: Patterns/Layouts tabs, new-board + collapse, "+" (file|pattern popover)
  dom.sidePatterns.addEventListener("click", () => switchSide("pattern"));
  dom.sideLayouts.addEventListener("click", () => switchSide("layout"));
  dom.btnNewBoard.addEventListener("click", () => {
    const p = activeProject(); if (!p) return;
    if (p.side === "layout") openLayoutDialog(); else addPatternArtboard();
  });
  dom.btnAddLayer.addEventListener("click", (e) => {
    e.stopPropagation();
    const ab = getActiveArtboard(); if (!ab) return;
    // the "+" popover serves BOTH kinds: file + group on a pattern tab,
    // file + pattern + group on a layout tab
    if (dom.addPopover.classList.contains("hidden")) openAddPopover(); else closeAddPopover();
  });
  dom.addPopover.addEventListener("click", (e) => {
    const item = e.target.closest(".menu-item[data-add]"); if (!item) return;
    closeAddPopover();
    if (item.dataset.add === "file") dom.fileInput.click();
    else if (item.dataset.add === "pattern") openPatpickModal();
    else if (item.dataset.add === "group") addGroupLayer();
  });
  // add-patterns modal: ok / cancel / close / backdrop / checkbox counter
  $("btn-patpick-ok").addEventListener("click", confirmPatpickModal);
  $("btn-patpick-cancel").addEventListener("click", closePatpickModal);
  $("btn-patpick-close").addEventListener("click", closePatpickModal);
  dom.patpickModal.querySelector(".sc-backdrop").addEventListener("click", closePatpickModal);
  dom.patpickList.addEventListener("change", updatePatpickOk);
  // The layers list's EMPTY space (below all rows): the dragged block lands
  // at the very BOTTOM of the panel (bottom root) — the escape hatch that
  // pulls layers OUT of any folder. The live feedback (a drop line at the
  // list's bottom edge + autoscroll) is managed by LayerDnD.
  dom.layersList.addEventListener("dragover", (e) => {
    if (!Array.from(e.dataTransfer.types).includes("text/plain")) return;   // OS files are not ours
    if (e.target.closest(".layer-item")) return;   // rows handle themselves
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    LayerDnD.listDragOver(e);
  });
  dom.layersList.addEventListener("drop", (e) => {
    if (e.target.closest(".layer-item")) return;   // a row already handled this drop
    e.preventDefault();
    if (!Array.from(e.dataTransfer.types).includes("text/plain")) return;
    LayerDnD.listDrop(e);
  });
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
      // same rule as a plain click: a layer inside a folder right-clicks its
      // whole outermost folder (Ctrl = the layer alone)
      const gid = (e.ctrlKey || e.metaKey) ? pick.layer.id : folderSelectId(pick.layer.id);
      if (!state.selectedLayerIds.includes(gid)) selectLayer(gid, { additive: e.ctrlKey || e.metaKey });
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
/* Boot: restore EVERY open project tab from the browser autosave; without
   one, a fresh single-project session starts. Projects restored without a
   file-save baseline (never saved to a file) get it now, so their tab dots
   stay clean until the first real edit. */
function bootProject(name) {
  const p = newProjectShell(name);
  const ab = newArtboard("Pattern 1");
  p.artboards.push(ab); p.activeId = ab.id; p.lastPatternId = ab.id;
  return p;
}
async function init() {
  loadSettings();
  applyTheme(state.theme);
  dom.app.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
  wireEvents();
  const restored = await ProjectStorage.restoreAutosave();
  if (!restored) {
    state.projects = [bootProject("Project 1")];
    state.activeProjectId = state.projects[0].id;
  }
  if (!state.projects.length) { state.projects = [bootProject("Project 1")]; }
  if (!activeProject()) state.activeProjectId = state.projects[0].id;
  let p = activeProject();
  if (!p.artboards.length) { const ab = newArtboard("Pattern 1"); p.artboards.push(ab); p.activeId = ab.id; p.lastPatternId = ab.id; }
  if (!getActiveArtboard()) ProjectStorage.normalizeProject(p);
  state.projects.forEach(pr => { if (!pr.savedSigs) ProjectStorage.markFileSaved(pr); });
  History.clear();
  History.checkpoint();
  gcAssets();   // drop autosave leftovers nothing references
  refreshAll();
  requestAnimationFrame(() => zoomToFit());
  // Closing with unsaved changes: with browser autosave OFF the work would be
  // LOST, so the browser's leave-confirm asks first. (Autosave ON -> the state
  // is already in IndexedDB and reopens safely, no prompt.)
  window.addEventListener("beforeunload", (e) => {
    if (!state.autosaveEnabled && ProjectStorage.anyDirty()) { e.preventDefault(); e.returnValue = ""; }
  });
}
init();

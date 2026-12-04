'use strict';
/* =====================================================================
   Voronoi Studio — core engine (geometry, field, particles, rendering)
   ===================================================================== */

/* ---------- tiny utils ---------- */
const $ = id => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const XLINKNS = 'http://www.w3.org/1999/xlink';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const fnum = (v, d = 2) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return Object.is(r, -0) ? '0' : String(r);
};
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------- state ---------- */
const state = {
  count: 140,
  seed: (Math.random() * 2 ** 31) | 0,
  cellT: 3, cellR: 26,
  canvasR: 70,                      // canvas corner radius in canvas units (half the short side = full circle)
  offset: 0,                        // particle repulsion from the outer cells boundary
  padding: 0,                       // visible empty gap between the canvas edge and the cells
  renderMode: 'lines',              // 'lines' | 'shapes'
  bg: '#111111', cellStroke: '#FFFFFF',   // cells color paints lines and filled cells
  canvas: { w: 1000, h: 1000 },     // user units — they define the proportions and the shared unit
  dimsLocked: true,
  shape: {
    enabled: false,                 // master toggle in the section header
    selected: false,                // selection overlay with handles (not persisted)
    source: 'preset',               // 'preset' | 'custom'
    preset: 'circle',               // 'circle' | 'rect' | 'star' | 'hexagon'
    scale: 30,                      // % of min(canvas side) — max shape dimension
    pad: 20,                        // canvas units
    dx: 0, dy: 0,                   // center offset from the canvas middle
    rot: 0,                         // rotation, degrees
    t: null,                        // free transform from resize handles: {cx,cy,w,h} in canvas units
    custom: null,                   // {bbox:{x,y,w,h}, geom:<g>}
    customName: '',
    paint: 'grid',                  // 'grid' | 'original'
  },
  fmt: 'svg',
  pngW: 1000, pngH: 1000,
};

/* ---------- ring cleaning / path helpers ---------- */
function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
function ringLength(ring) {
  let L = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    L += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  return L;
}
/* normalize raw cell polygon: drop closing dup, duplicates, collinear points; force CCW */
function cleanRing(ring) {
  if (!ring || ring.length < 3) return null;
  let pts = ring.map(p => [+p[0], +p[1]]);
  const closeGap = () => {
    const a = pts[0], b = pts[pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop();
  };
  closeGap();
  pts = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-7);
  if (pts.length < 3) return null;
  closeGap();
  if (pts.length < 3) return null;
  // drop (near-)collinear vertices
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const v1x = c[0] - p[0], v1y = c[1] - p[1];
    const v2x = q[0] - c[0], v2y = q[1] - c[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-7 || l2 < 1e-7) continue;
    const cross = v1x * v2y - v1y * v2x;
    if (Math.abs(cross) < 1e-7 * l1 * l2) continue; // straight or reversal
    out.push(c);
  }
  if (out.length < 3 || Math.abs(signedArea(out)) < 1e-6) return null;
  if (signedArea(out) < 0) out.reverse();   // CCW
  return out;
}

/* corner-rounded closed path from a ring using quadratic Béziers.
   radius clamped to half of each adjacent edge to prevent artifacts. */
function roundedPath(ring, r) {
  const n = ring.length;
  if (n < 3) return '';
  const S = [], E = [], has = [];
  for (let i = 0; i < n; i++) {
    const p = ring[(i - 1 + n) % n], c = ring[i], q = ring[(i + 1) % n];
    const v1x = p[0] - c[0], v1y = p[1] - c[1];
    const v2x = q[0] - c[0], v2y = q[1] - c[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    let ri = 0;
    if (l1 > 1e-9 && l2 > 1e-9) ri = Math.min(r, l1 / 2, l2 / 2);
    if (ri < 1e-6) {
      has.push(false); S.push(c); E.push(c);
    } else {
      has.push(true);
      S.push([c[0] + v1x / l1 * ri, c[1] + v1y / l1 * ri]);
      E.push([c[0] + v2x / l2 * ri, c[1] + v2y / l2 * ri]);
    }
  }
  let d = `M${fnum(S[0][0])} ${fnum(S[0][1])}`;
  for (let i = 0; i < n; i++) {
    if (has[i]) d += `Q${fnum(ring[i][0])} ${fnum(ring[i][1])} ${fnum(E[i][0])} ${fnum(E[i][1])}`;
    const s = S[(i + 1) % n];
    d += `L${fnum(s[0])} ${fnum(s[1])}`;
  }
  return d + 'Z';
}

/* rounded rectangle path (quadratic corners, same idiom as cells) */
function roundedRectPath(x, y, w, h, r) {
  if (w <= 0 || h <= 0) return '';
  r = clamp(r, 0, Math.min(w, h) / 2);
  const xr = x + r, xw = x + w, yh = y + h, yr = y + h - r, x2 = x + w - r, y2 = y + r;
  return `M${fnum(xr)} ${fnum(y)}H${fnum(x2)}Q${fnum(xw)} ${fnum(y)} ${fnum(xw)} ${fnum(y2)}` +
    `V${fnum(yr)}Q${fnum(xw)} ${fnum(yh)} ${fnum(x2)} ${fnum(yh)}H${fnum(xr)}` +
    `Q${fnum(x)} ${fnum(yh)} ${fnum(x)} ${fnum(yr)}V${fnum(y2)}Q${fnum(x)} ${fnum(y)} ${fnum(xr)} ${fnum(y)}Z`;
}

function pointInConvex(ring, p) {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey);
    const cr = ex * (p[1] - a[1]) - ey * (p[0] - a[0]);
    if (cr < -1e-4 * len) return false;  // interior is left of each CCW edge
  }
  return true;
}

/* inward offset of a convex CCW ring by d; null when the cell collapses */
function insetConvex(ring, d) {
  const n = ring.length;
  if (n < 3 || d <= 0) return ring.slice();
  const L = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey);
    if (l < 1e-9) return null;
    const nx = -ey / l, ny = ex / l;      // inward normal for CCW
    L.push({ px: a[0] + nx * d, py: a[1] + ny * d, dx: ex / l, dy: ey / l });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const A = L[(i - 1 + n) % n], B = L[i];
    const den = A.dx * B.dy - A.dy * B.dx;
    if (Math.abs(den) < 1e-9) { out.push([B.px, B.py]); continue; }
    const s = ((B.px - A.px) * B.dy - (B.py - A.py) * B.dx) / den;
    const wx = A.px + A.dx * s, wy = A.py + A.dy * s;
    if (!isFinite(wx) || !isFinite(wy)) return null;
    out.push([wx, wy]);
  }
  const ar = signedArea(out);
  if (!(ar > 1e-4)) return null;
  for (const v of out) if (!pointInConvex(ring, v)) return null;
  return out;
}

/* ---------- Voronoi cells (d3-delaunay, half-plane fallback) ---------- */
function clipHalfPlane(poly, mx, my, nx, ny) {
  // keep points with dot(p - m, n) <= 0
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const da = (a[0] - mx) * nx + (a[1] - my) * ny;
    const db = (b[0] - mx) * nx + (b[1] - my) * ny;
    if (da <= 1e-12) out.push(a);
    if ((da < -1e-12 && db > 1e-12) || (da > 1e-12 && db < -1e-12)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
function voronoiCells(pts, box) {
  const cells = new Array(pts.length).fill(null);
  if (window.d3 && window.d3.Delaunay) {
    try {
      const del = window.d3.Delaunay.from(pts);
      const vor = del.voronoi([box.x0, box.y0, box.x1, box.y1]);
      for (let i = 0; i < pts.length; i++) cells[i] = cleanRing(vor.cellPolygon(i));
      return cells;
    } catch (e) { /* fall through to fallback */ }
  }
  // fallback: per-point half-plane clipping (O(n^2), fine for n<=300)
  for (let i = 0; i < pts.length; i++) {
    let poly = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]];
    for (let j = 0; j < pts.length && poly.length >= 3; j++) {
      if (j === i) continue;
      const px = pts[j][0] - pts[i][0], py = pts[j][1] - pts[i][1];
      poly = clipHalfPlane(poly, (pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2, px, py);
    }
    cells[i] = cleanRing(poly);
  }
  return cells;
}

/* ---------- exact EDT (Felzenszwalb) over a raster shape mask ---------- */
function edt1d(f, n, d, v, z) {
  const INF = 1e20;
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}
/* inside[]: true where shape covers; returns squared distance (grid px) to nearest inside cell */
function edt2d(inside, gw, gh) {
  const INF = 1e20;
  const f = new Float64Array(gw * gh);
  for (let i = 0; i < f.length; i++) f[i] = inside[i] ? 0 : INF;
  const m = Math.max(gw, gh);
  const d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  const tmp = new Float64Array(m);
  for (let x = 0; x < gw; x++) {
    for (let y = 0; y < gh; y++) tmp[y] = f[y * gw + x];
    edt1d(tmp, gh, d, v, z);
    for (let y = 0; y < gh; y++) f[y * gw + x] = d[y];
  }
  for (let y = 0; y < gh; y++) {
    const row = y * gw;
    for (let x = 0; x < gw; x++) tmp[x] = f[row + x];
    edt1d(tmp, gw, d, v, z);
    for (let x = 0; x < gw; x++) f[row + x] = d[x];
  }
  return f;
}

/* ---------- shape geometry (presets + custom SVG) ---------- */
const PRESET_BBOX = { x: -1, y: -1, w: 2, h: 2 };
const PRESET_DS = {
  circle: 'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0 -1 0Z',
  rect: 'M-1 -1H1V1H-1Z',
  star: starPath(5, 1, 0.4),
  hexagon: polygonPath(6, 1, -90),
};
function starPath(points, R, r) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = (-90 + i * 180 / points) * Math.PI / 180;
    d += (i === 0 ? 'M' : 'L') + fnum(Math.cos(a) * rad, 4) + ' ' + fnum(Math.sin(a) * rad, 4);
  }
  return d + 'Z';
}
function polygonPath(n, R, startDeg) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (startDeg + i * 360 / n) * Math.PI / 180;
    d += (i === 0 ? 'M' : 'L') + fnum(Math.cos(a) * R, 4) + ' ' + fnum(Math.sin(a) * R, 4);
  }
  return d + 'Z';
}

const shapeRt = {
  bbox: null,          // current local bbox {x,y,w,h}
  probe: null,         // hidden path element for isPointInFill (presets)
  img: null,           // decoded Image for custom svg rasterization
  imgErr: false,
  geomReady: false,
};
function ensureProbe() {
  if (shapeRt.probe) return shapeRt.probe;
  // isPointInFill only works when the path belongs to an <svg> context
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('style', 'position:absolute;left:-9999px;top:-9999px');
  document.body.appendChild(svg);
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('fill', '#000');
  svg.appendChild(p);
  shapeRt.probe = p;
  return p;
}
function shapeActive() {
  const s = state.shape;
  if (!s.enabled) return false;
  if (s.source === 'preset') return !!PRESET_DS[s.preset];
  return !!(s.custom && s.custom.geom);
}
function currentShapeBBox() {
  const s = state.shape;
  if (s.source === 'preset') return PRESET_BBOX;
  if (s.custom) return s.custom.bbox;
  return null;
}
function shapePlacement(bbox) {
  const bb = bbox || shapeRt.bbox;
  const W = state.canvas.w, H = state.canvas.h;
  const s = state.shape;
  const rot = s.rot || 0;
  if (s.t) {
    // free transform from the resize handles (possibly non-uniform)
    const t = s.t;
    const sx = bb.w > 0 ? t.w / bb.w : 1, sy = bb.h > 0 ? t.h / bb.h : 1;
    return { sx, sy, rot, cx: t.cx, cy: t.cy, w: t.w, h: t.h };
  }
  const cx = W / 2 + s.dx, cy = H / 2 + s.dy;
  const S = s.scale / 100 * Math.min(W, H);
  const m = Math.max(bb.w, bb.h);
  const k = m > 0 ? S / m : 1;
  return { sx: k, sy: k, rot, cx, cy, w: bb.w * k, h: bb.h * k };
}
/* transform string for the shape <g>:
   scale about the local bbox center -> rotate in FINAL (screen) space -> center in place.
   Rotating after the scale keeps non-uniformly scaled shapes shear-free. */
function placementTransform(plc, bbox) {
  const bb = bbox || shapeRt.bbox;
  const ccx = bb.x + bb.w / 2, ccy = bb.y + bb.h / 2;
  const rot = plc.rot || 0;
  const rz = rot ? ` rotate(${fnum(rot, 2)})` : '';
  return `translate(${fnum(plc.cx)} ${fnum(plc.cy)})${rz}` +
         ` scale(${fnum(plc.sx, 4)} ${fnum(plc.sy, 4)})` +
         ` translate(${fnum(-ccx)} ${fnum(-ccy)})`;
}
function applyPlacement(el, plc, bbox) {
  el.setAttribute('transform', placementTransform(plc, bbox));
}
function shapeLocalToGlobal(pt, plc, bbox) {
  const bb = bbox || shapeRt.bbox;
  const ccx = bb.x + bb.w / 2, ccy = bb.y + bb.h / 2;
  const a = (plc.rot || 0) * Math.PI / 180;
  const rx = plc.sx * (pt[0] - ccx), ry = plc.sy * (pt[1] - ccy);
  return [plc.cx + rx * Math.cos(a) - ry * Math.sin(a),
          plc.cy + rx * Math.sin(a) + ry * Math.cos(a)];
}
function shapeGlobalToLocal(x, y, plc, bbox) {
  const bb = bbox || shapeRt.bbox;
  const ccx = bb.x + bb.w / 2, ccy = bb.y + bb.h / 2;
  const a = -(plc.rot || 0) * Math.PI / 180;
  const dx = x - plc.cx, dy = y - plc.cy;
  const ux = dx * Math.cos(a) - dy * Math.sin(a);
  const uy = dx * Math.sin(a) + dy * Math.cos(a);
  return [ccx + ux / plc.sx, ccy + uy / plc.sy];
}

/* strip dangerous / style-leaking nodes and attributes from imported SVG */
function sanitizeImport(root) {
  root.querySelectorAll('script,style,foreignObject,animate,animateTransform,set').forEach(el => el.remove());
  root.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) {
      const nm = attr.name.toLowerCase();
      if (nm.startsWith('on') || (nm === 'href' && /^javascript:/i.test(attr.value)) ||
          ((nm === 'href' || nm === 'xlink:href') && !/^(#|data:image)/i.test(attr.value.trim()) && el.tagName.toLowerCase() !== 'use')) {
        el.removeAttribute(attr.name);
      }
    }
  });
}
/* clone shape geometry repainted for a target layer ('mask' | 'grid' | 'original') */
function paintClone(srcGeom, mode, plc) {
  const g = srcGeom.cloneNode(true);
  g.removeAttribute('id');   // clones must not duplicate #shapeGeom
  const bg = state.bg, cs = state.cellStroke;
  if (mode === 'original') {
    g.setAttribute('transform', '');
    return g;
  }
  g.querySelectorAll('*').forEach(el => {
    const tag = el.tagName.toLowerCase();
    const style = el.style;
    const attrFill = el.getAttribute('fill');
    const styleFill = style.getPropertyValue('fill');
    const origFill = styleFill || attrFill || (tag === 'line' || tag === 'polyline' ? 'none' : 'inherit-default');
    const origStroke = style.getPropertyValue('stroke') || el.getAttribute('stroke') || '';
    const hasStroke = origStroke && origStroke !== 'none';
    if (mode === 'mask') {
      style.setProperty('fill', origFill === 'none' ? 'none' : '#000', 'important');
      style.setProperty('stroke', hasStroke ? '#000' : 'none', 'important');
      if (hasStroke) style.setProperty('stroke-opacity', '1', 'important');
    } else { // grid paint
      style.setProperty('fill', origFill === 'none' ? 'none' : bg, 'important');
      style.setProperty('stroke', 'none', 'important');
    }
    style.removeProperty('fill-opacity');
    style.removeProperty('stroke-dasharray');
    if (mode === 'mask') style.removeProperty('stroke-opacity');
  });
  return g;
}

/* rebuild #shapeGeom from state; returns true when geometry is present */
function rebuildShapeGeometry() {
  const g = $('shapeGeom');
  while (g.firstChild) g.removeChild(g.firstChild);
  shapeRt.img = null; shapeRt.imgErr = false; shapeRt.geomReady = false;
  const s = state.shape;
  if (!shapeActive()) { shapeRt.bbox = null; return false; }
  if (s.source === 'preset') {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', PRESET_DS[s.preset]);
    p.setAttribute('fill-rule', 'evenodd');
    g.appendChild(p);
    const probe = ensureProbe();
    probe.setAttribute('d', PRESET_DS[s.preset]);
    shapeRt.bbox = { ...PRESET_BBOX };
  } else {
    g.appendChild(s.custom.geom.cloneNode(true));
    shapeRt.bbox = { ...s.custom.bbox };
    rasterCustom();
  }
  shapeRt.geomReady = true;
  return true;
}

/* rasterize custom svg geometry to an Image for the distance field */
let customImageToken = 0;
function rasterCustom() {
  const s = state.shape;
  if (!s.custom) return;
  const myToken = ++customImageToken;
  const bb = s.custom.bbox;
  const wrap = document.createElementNS(SVGNS, 'svg');
  wrap.setAttribute('xmlns', SVGNS);
  wrap.setAttribute('viewBox', `${fnum(bb.x)} ${fnum(bb.y)} ${fnum(bb.w)} ${fnum(bb.h)}`);
  wrap.setAttribute('width', Math.max(1, Math.round(bb.w)));
  wrap.setAttribute('height', Math.max(1, Math.round(bb.h)));
  wrap.appendChild(s.custom.geom.cloneNode(true));
  const xml = new XMLSerializer().serializeToString(wrap);
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  const img = new Image();
  img.onload = () => {
    if (myToken !== customImageToken) return;
    shapeRt.img = img; shapeRt.imgErr = false;
    scheduleRender();
  };
  img.onerror = () => {
    if (myToken !== customImageToken) return;
    shapeRt.img = null; shapeRt.imgErr = true;
    scheduleRender();
  };
  img.src = url;
}

/* import raw svg markup (upload / code tab) */
function importCustomSVG(markup, name) {
  let doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  if (doc.querySelector('parsererror')) { toast('Could not parse SVG markup', true); return false; }
  let root = doc.documentElement;
  // markup without xmlns parses into the null namespace (unrenderable in SVG); re-inject it
  if (!root || root.namespaceURI !== SVGNS) {
    if (!root || root.tagName.toLowerCase() !== 'svg') { toast('No <svg> root element found', true); return false; }
    doc = new DOMParser().parseFromString(markup.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"'), 'image/svg+xml');
    if (doc.querySelector('parsererror')) { toast('Could not parse SVG markup', true); return false; }
    root = doc.documentElement;
  }
  if (!root || root.tagName.toLowerCase() !== 'svg') { toast('No <svg> root element found', true); return false; }
  sanitizeImport(root);
  // measure content bbox via a hidden probe
  const probeSvg = document.createElementNS(SVGNS, 'svg');
  probeSvg.setAttribute('width', '0'); probeSvg.setAttribute('height', '0');
  probeSvg.setAttribute('style', 'position:absolute;left:-99999px;top:-99999px;visibility:hidden;overflow:visible');
  probeSvg.appendChild(document.importNode(root, true));
  document.body.appendChild(probeSvg);
  let bb;
  try {
    const svgEl = probeSvg.firstElementChild;
    bb = svgEl.getBBox ? svgEl.getBBox() : null;
    if (!bb || !isFinite(bb.width) || bb.width <= 0 || bb.height <= 0 || !isFinite(bb.x)) bb = null;
  } catch (e) { bb = null; }
  // fall back to declared viewBox / size
  if (!bb) {
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0) {
      bb = { x: vb[0], y: vb[1], width: vb[2], height: vb[3] };
    } else {
      const w = parseFloat(root.getAttribute('width')) || 100;
      const h = parseFloat(root.getAttribute('height')) || 100;
      bb = { x: 0, y: 0, width: w, height: h };
    }
  }
  // adopt children
  const geom = document.createElementNS(SVGNS, 'g');
  for (const child of [...root.childNodes]) {
    if (child.nodeType === 1) geom.appendChild(document.importNode(child, true));
  }
  if (!geom.firstElementChild) { toast('SVG has no drawable content', true); probeSvg.remove(); return false; }
  sanitizeImport(geom);
  document.body.removeChild(probeSvg);
  state.shape.custom = { bbox: { x: bb.x, y: bb.y, w: bb.width, h: bb.height }, geom };
  state.shape.customName = name || 'custom.svg';
  state.shape.source = 'custom';
  updatePaintRow();        // shape paint options apply to uploaded / pasted SVGs only
  rebuildShapeGeometry();
  scheduleRender();
  return true;
}

/* point containment for hit-testing (isPointInFill for presets, raster mask otherwise) */
function shapeHit(x, y) {
  if (!shapeActive()) return false;
  const plc = shapePlacement(shapeRt.bbox);
  const s = state.shape;
  if (s.source === 'preset') {
    const probe = ensureProbe();
    const [lx, ly] = shapeGlobalToLocal(x, y, plc);
    try { return probe.isPointInFill(new DOMPoint(lx, ly)); }
    catch (e) { return false; }
  }
  if (shapeField.ready) return shapeField.inside(x, y) === true;
  // bbox fallback before raster ready
  const [lx, ly] = shapeGlobalToLocal(x, y, plc);
  return lx >= s.custom.bbox.x && lx <= s.custom.bbox.x + s.custom.bbox.w &&
         ly >= s.custom.bbox.y && ly <= s.custom.bbox.y + s.custom.bbox.h;
}

/* ---------- distance field (repulsion) ---------- */
const shapeField = {
  ready: false,
  gw: 0, gh: 0, k: 1, rx0: 0, ry0: 0,   // grid -> unit mapping: unit = gridPx/k + (rx0,ry0)
  dist: null,                            // Float32Array, unit distance to silhouette
  padEff: 0,
  inside(x, y) {
    if (!this.ready) return false;
    const gx = (x - this.rx0) * this.k, gy = (y - this.ry0) * this.k;
    const ix = Math.round(gx), iy = Math.round(gy);
    if (ix < 0 || iy < 0 || ix >= this.gw || iy >= this.gh) return false;
    return this.dist[iy * this.gw + ix] === 0;
  },
  distAt(x, y) {
    if (!this.ready) return Infinity;
    const gx = (x - this.rx0) * this.k - 0.5, gy = (y - this.ry0) * this.k - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    if (x0 < -1 || y0 < -1 || x0 > this.gw || y0 > this.gh) return Infinity;
    const fx = gx - x0, fy = gy - y0;
    const s = (ix, iy) => {
      const cx = clamp(ix, 0, this.gw - 1), cy = clamp(iy, 0, this.gh - 1);
      return this.dist[cy * this.gw + cx];
    };
    return lerp(lerp(s(x0, y0), s(x0 + 1, y0), fx), lerp(s(x0, y0 + 1), s(x0 + 1, y0 + 1), fx), fy);
  },
};
function rebuildField() {
  const s = state.shape;
  const W = state.canvas.w, H = state.canvas.h;
  const fieldOn = shapeActive();
  if (!fieldOn) { shapeField.ready = false; return; }
  const plc = shapePlacement(shapeRt.bbox);
  // cover the rotated shape too: it can poke beyond the canvas by up to half its diagonal
  const bb = shapeRt.bbox;
  const halfDiag = plc.sx * Math.hypot(bb.w, bb.h) / 2;
  const extra = Math.max(0, halfDiag - Math.hypot(W, H) / 2);
  const M = s.pad + 24 + extra;
  const rx0 = -M, ry0 = -M, rw = W + 2 * M, rh = H + 2 * M;
  const RES = 560;
  const k = RES / Math.max(rw, rh);
  const gw = Math.max(2, Math.round(rw * k)), gh = Math.max(2, Math.round(rh * k));
  const cvs = document.createElement('canvas');
  cvs.width = gw; cvs.height = gh;
  const ctx = cvs.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, gw, gh);
  // world -> grid, then the placement: translate(cx,cy) rotate scale translate(-cc)
  // (rotation AFTER the scale — matches the on-screen transform, no shear)
  ctx.setTransform(k, 0, 0, k, -k * rx0, -k * ry0);
  ctx.translate(plc.cx, plc.cy);
  if (plc.rot) ctx.rotate(plc.rot * Math.PI / 180);
  ctx.scale(plc.sx, plc.sy);
  ctx.translate(-(bb.x + bb.w / 2), -(bb.y + bb.h / 2));
  let covered = false;
  if (s.source === 'preset') {
    ctx.fillStyle = '#000';
    ctx.fill(new Path2D(PRESET_DS[s.preset]));
    covered = true;
  } else if (shapeRt.img) {
    const bb = s.custom.bbox;
    ctx.drawImage(shapeRt.img, bb.x, bb.y, bb.w, bb.h);
    covered = true;
  }
  if (!covered) { // custom image not decoded yet (or failed): bbox fallback
    shapeField.ready = false;
    shapeField.pendingPlc = plc;
    return;
  }
  const data = ctx.getImageData(0, 0, gw, gh).data;
  const inside = new Uint8Array(gw * gh);
  let any = false;
  for (let i = 0; i < inside.length; i++) { const a = data[i * 4 + 3] > 60; inside[i] = a ? 1 : 0; if (a) any = true; }
  if (!any) { shapeField.ready = false; shapeField.pendingPlc = plc; return; }
  const sq = edt2d(inside, gw, gh);
  const dist = new Float32Array(sq.length);
  for (let i = 0; i < sq.length; i++) dist[i] = Math.sqrt(sq[i]) / k;  // grid px -> units
  shapeField.gw = gw; shapeField.gh = gh; shapeField.k = k;
  shapeField.rx0 = rx0; shapeField.ry0 = ry0;
  shapeField.dist = dist;
  shapeField.padEff = Math.max(s.pad, 0.8);
  shapeField.ready = true;
}

/* ---------- particles ---------- */
/* inside test for a rounded rect R inset by margin m (corner-aware) */
function insideRounded(x, y, R, m) {
  const x0 = R.x + m, y0 = R.y + m, x1 = R.x + R.w - m, y1 = R.y + R.h - m;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const r = Math.max(0, R.r - m);
  if (r <= 0) return true;
  // corner zones keep their centers at R.x+R.r / R.y+R.r; only the allowed radius shrinks
  const inX = x < R.x + R.r || x > R.x + R.w - R.r;
  const inY = y < R.y + R.r || y > R.y + R.h - R.r;
  if (!inX || !inY) return true;            // on a straight edge zone
  const cx = x < R.x + R.w / 2 ? R.x + R.r : R.x + R.w - R.r;
  const cy = y < R.y + R.h / 2 ? R.y + R.r : R.y + R.h - R.r;
  const dx = x - cx, dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}
function sampleParticles(n, rng, box, fieldOn, R, m) {
  const pts = [];
  let guard = n * 80;
  while (pts.length < n && guard-- > 0) {
    const x = lerp(box.x0, box.x1, rng()), y = lerp(box.y0, box.y1, rng());
    if (R && !insideRounded(x, y, R, m)) continue;
    if (fieldOn) {
      const d = shapeField.distAt(x, y);
      if (d < shapeField.padEff) continue;
    }
    pts.push([x, y]);
  }
  return pts;
}
function pointValid(x, y, box, fieldOn, R, m) {
  if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) return false;
  if (R && !insideRounded(x, y, R, m)) return false;
  if (fieldOn && shapeField.distAt(x, y) < shapeField.padEff) return false;
  return true;
}
function polygonCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-9) return ring[0].slice();
  a *= 0.5;
  return [cx / (6 * a), cy / (6 * a)];
}
/* margin between particle centers and the rounded cells boundary:
   user offset + a small automatic breathing room so cells flow around the
   rounded corners organically instead of being flat-cut by the clip */
function cellBoundaryMargin() {
  const W = state.canvas.w, H = state.canvas.h;
  const g = canvasGeom();
  const auto = 0.35 * Math.sqrt(W * H / Math.max(state.count, 1));
  return clamp(state.offset + auto, 0.5, Math.max(1, Math.min(g.clip.w, g.clip.h)) * 0.45);
}
function buildParticles() {
  const g = canvasGeom();
  const m = cellBoundaryMargin();
  const R = g.clip;                                          // rounded cells boundary (padding inset)
  const box = { x0: g.clip.x + m, y0: g.clip.y + m, x1: g.clip.x + g.clip.w - m, y1: g.clip.y + g.clip.h - m };
  // voronoi computed within the padded region itself: perimeter cells stay closed
  // polygons with a real side along the boundary (no open/stretched cells)
  const vb = { x0: g.clip.x, y0: g.clip.y, x1: g.clip.x + g.clip.w, y1: g.clip.y + g.clip.h };
  const fieldOn = shapeActive() && shapeField.ready;
  let pts = sampleParticles(state.count, mulberry32(state.seed), box, fieldOn, R, m);
  // 2 Lloyd iterations for organic, even cells
  for (let it = 0; it < 2; it++) {
    const cells = voronoiCells(pts, vb);
    for (let i = 0; i < pts.length; i++) {
      const ring = cells[i];
      if (!ring) continue;
      const c = polygonCentroid(ring);
      if (pointValid(c[0], c[1], box, fieldOn, R, m)) pts[i] = c;
    }
  }
  return pts;
}

/* ---------- derived canvas geometry ---------- */
function canvasGeom() {
  const W = state.canvas.w, H = state.canvas.h;
  const pad = Math.max(0, state.padding);
  const r = Math.max(0, Math.min(state.canvasR, Math.min(W, H) / 2));
  // cells clip = canvas rounded rect inset by the visible padding
  const clip = { x: pad, y: pad, w: Math.max(0, W - 2 * pad), h: Math.max(0, H - 2 * pad), r: Math.max(0, r - pad) };
  return { r, pad, clip, hasClip: pad > 0 || r > 0 };
}

/* ---------- geometry computation (shared by render + export) ---------- */
function computeGeometry() {
  const W = state.canvas.w, H = state.canvas.h;
  const cg = canvasGeom();
  const fieldOn = shapeActive() && shapeField.ready;
  const pts = buildParticles();
  // same padded region as in buildParticles: perimeter cells close along the boundary
  const vb = { x0: cg.clip.x, y0: cg.clip.y, x1: cg.clip.x + cg.clip.w, y1: cg.clip.y + cg.clip.h };
  const cells = voronoiCells(pts, vb);

  const cellPaths = [];        // {d} centerline stroke paths (lines mode)
  const cellShapes = [];       // {d} filled inset shapes (shapes mode)
  const d = Math.max(state.cellT / 2, 0);
  const shapesMode = state.renderMode === 'shapes';
  for (let i = 0; i < cells.length; i++) {
    const ring = cells[i];
    if (!ring) continue;
    cellPaths.push({ d: roundedPath(ring, state.cellR) });
    if (shapesMode) {
      const inset = insetConvex(ring, d);
      if (inset) cellShapes.push({ d: roundedPath(inset, Math.max(0, state.cellR - d)) });
    }
  }
  const shapeOn = shapeActive();
  return { W, H, cg, pts, cells, cellPaths, cellShapes, shapeOn, fieldOn };
}

/* ---------- live render into the board SVG ---------- */
let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); saveState(); });
}
function render() {
  const W = state.canvas.w, H = state.canvas.h;
  rebuildField();
  const G = computeGeometry();
  const cg = G.cg;

  // artboard paper (corners follow the canvas radius)
  $('bgRect').setAttribute('x', 0); $('bgRect').setAttribute('y', 0);
  $('bgRect').setAttribute('width', fnum(W)); $('bgRect').setAttribute('height', fnum(H));
  $('bgRect').setAttribute('fill', state.bg);
  $('bgRect').setAttribute('rx', fnum(cg.r));
  const sh = $('shadowRect');
  sh.setAttribute('x', fnum(-10)); sh.setAttribute('y', fnum(6));
  sh.setAttribute('width', fnum(W + 20)); sh.setAttribute('height', fnum(H + 26));
  sh.setAttribute('rx', fnum(cg.r));
  sh.style.display = '';

  // clip rect: canvas rounded rect inset by the visible padding
  const cr = $('clipRect');
  cr.setAttribute('x', fnum(cg.clip.x)); cr.setAttribute('y', fnum(cg.clip.y));
  cr.setAttribute('width', fnum(cg.clip.w)); cr.setAttribute('height', fnum(cg.clip.h));
  cr.setAttribute('rx', fnum(cg.clip.r));

  // mask region
  const mask = $('shapeMask');
  mask.setAttribute('x', -100); mask.setAttribute('y', -100);
  mask.setAttribute('width', fnum(W + 200)); mask.setAttribute('height', fnum(H + 200));
  const mb = $('maskBg');
  mb.setAttribute('x', -100); mb.setAttribute('y', -100);
  mb.setAttribute('width', fnum(W + 200)); mb.setAttribute('height', fnum(H + 200));

  // cells group — all cells joined into ONE path element
  const cgc = $('cellGroup');
  if (cg.hasClip) cgc.setAttribute('clip-path', 'url(#frameClip)'); else cgc.removeAttribute('clip-path');
  if (shapeActive()) cgc.setAttribute('mask', 'url(#shapeMask)'); else cgc.removeAttribute('mask');
  let cellD = '';
  if (state.renderMode === 'shapes') {
    for (const c of G.cellShapes) cellD += c.d;
    cgc.setAttribute('fill', state.cellStroke);
    cgc.setAttribute('stroke', 'none');
    cgc.removeAttribute('stroke-width');
    cgc.removeAttribute('stroke-linejoin');
    cgc.innerHTML = `<path d="${cellD}"/>`;
  } else {
    for (const c of G.cellPaths) cellD += c.d;
    cgc.setAttribute('fill', state.bg);
    cgc.setAttribute('stroke', state.cellStroke);
    cgc.setAttribute('stroke-width', fnum(state.cellT));
    cgc.setAttribute('stroke-linejoin', 'round');
    cgc.innerHTML = `<path d="${cellD}"/>`;
  }

  // shape layer + mask
  const sl = $('shapeLayer'), ms = $('maskShape');
  while (sl.firstChild) sl.removeChild(sl.firstChild);
  while (ms.firstChild) ms.removeChild(ms.firstChild);
  if (shapeActive()) {
    const plc = shapePlacement(shapeRt.bbox);
    const strokeK = Math.max(1e-6, (plc.sx + plc.sy) / 2);
    applyPlacement(ms, plc);
    ms.appendChild(paintClone($('shapeGeom'), 'mask', plc));
    applyPlacement(sl, plc);
    let vis;
    if (state.shape.source === 'preset') {
      vis = document.createElementNS(SVGNS, 'path');
      vis.setAttribute('d', PRESET_DS[state.shape.preset]);
      vis.setAttribute('fill', state.bg);
      vis.setAttribute('stroke', state.cellStroke);
      // stroke lives in the scaled local space: compensate so it reads as cellT global units
      vis.setAttribute('stroke-width', fnum(state.cellT / strokeK, 5));
      vis.setAttribute('stroke-linejoin', 'round');
    } else {
      vis = paintClone($('shapeGeom'), state.shape.paint === 'original' ? 'original' : 'grid', plc);
    }
    sl.appendChild(vis);
  }
  // hide center-snap guides (shown only while dragging)
  $('guideLayer').style.display = 'none';
  $('seedLabel').textContent = String(state.seed >>> 0);
  updateHud();
  updateSelectionLayer();
}

/* =====================================================================
   Voronoi Studio — UI bindings, viewport, drag, export
   ===================================================================== */

/* ---------- toast ---------- */
let toastTimer = 0;
function toast(msg, isErr) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('err', !!isErr);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- figma-style value scrubbing (drag anywhere on the field) ---------- */
function attachScrub(el, getV, applyV) {
  // parentNode keeps working for inputs inside hidden panes (offsetLeft re-measured on hover)
  const parent = el.parentNode;
  if (!parent) return;
  const s = document.createElement('div');
  s.className = 'scrub';
  s.dataset.for = el.id;
  const place = () => {
    s.style.left = el.offsetLeft + 'px';
    s.style.top = el.offsetTop + 'px';
    s.style.width = el.offsetWidth + 'px';
    s.style.height = el.offsetHeight + 'px';
  };
  place();
  parent.appendChild(s);
  s.addEventListener('pointerenter', place);   // re-measure when the pane becomes visible
  if (window.ResizeObserver) {
    // fields created inside collapsed sections measure 0x0 and can never be hovered:
    // re-place the overlay as soon as the section/pane expands and the parent resizes
    new ResizeObserver(place).observe(parent);
  }
  let sx = 0, sy = 0, sv = 0, moved = false, pid = null;
  s.addEventListener('pointerdown', e => {
    e.preventDefault();
    place();
    pid = e.pointerId; sx = e.clientX; sy = e.clientY; sv = getV(); moved = false;
    try { s.setPointerCapture(pid); } catch (err) {}
    s.classList.add('active');
  });
  s.addEventListener('pointermove', e => {
    if (pid === null || !s.hasPointerCapture(pid)) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    // horizontal intent only: vertical jitter must not hijack a plain click (typing),
    // and a small threshold keeps accidental micro-drags from eating clicks too
    if (!moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { moved = true; el.blur(); }
    if (moved) applyV(sv + dx);
  });
  const up = e => {
    if (pid === null) return;
    if (!moved) { el.focus(); el.select(); }   // plain click -> text editing
    pid = null; moved = false;
    s.classList.remove('active');
    try { s.releasePointerCapture(e.pointerId); } catch (err) {}
  };
  s.addEventListener('pointerup', up);
  s.addEventListener('pointercancel', up);
}

/* ---------- number field binding (no max limits; scrub or type) ---------- */
function bindNum(nid, getV, setV, opt = {}) {
  const n = $(nid);
  const min = opt.min !== undefined ? opt.min : 0;
  const dec = opt.dec !== undefined ? opt.dec : 1;
  const fmt = v => {
    let x = +v;
    if (!isFinite(x)) x = getV();
    x = Math.max(min, x);
    if (opt.int) x = Math.round(x);
    return x;
  };
  const handle = raw => {
    setV(fmt(raw));
    n.value = fnum(getV(), dec);
    scheduleRender();
  };
  n.addEventListener('change', () => handle(n.value));
  attachScrub(n, () => getV(), raw => handle(raw));
  n.value = fnum(getV(), dec);
  return () => { n.value = fnum(getV(), dec); };
}

/* ---------- canvas dims (user units — they define proportions & the shared unit) ---------- */
function clampDim(v, fallback) {
  v = +v;
  if (!isFinite(v)) v = fallback;
  return Math.max(10, v);
}
function updateCanvasUI() {
  $('dimW').value = fnum(state.canvas.w, 1);
  $('dimH').value = fnum(state.canvas.h, 1);
  if (window.__pngKeep) {          // keep restored PNG dims when they already match the ratio
    $('pngW').value = state.pngW; $('pngH').value = state.pngH;
    window.__pngKeep = false;
  } else {
    syncPngDims(null);
  }
}
function setCanvasDims(w, h, drive) {
  // drive: 'w' | 'h' — the edited dimension; when locked the other follows proportionally
  if (state.dimsLocked && drive) {
    const cur = state.canvas;
    const ratio = drive === 'w' ? cur.h / cur.w : cur.w / cur.h;
    if (drive === 'w') h = w * ratio; else w = h * ratio;
  }
  state.canvas = { w: clampDim(w, state.canvas.w), h: clampDim(h, state.canvas.h) };
  updateCanvasUI();
  scheduleRender();
}
function syncPngDims(drive) {
  // drive: 'w' | 'h' — one side typed/scrubbed manually, the other keeps the canvas ratio;
  // null — default: PNG pixels simply follow the canvas size
  const { w: W, h: H } = state.canvas;
  const min = v => Math.max(16, Math.round(v));
  if (drive === 'w') {
    state.pngW = min(+($('pngW').value) || state.pngW);
    state.pngH = min(state.pngW * H / W);
  } else if (drive === 'h') {
    state.pngH = min(+($('pngH').value) || state.pngH);
    state.pngW = min(state.pngH * W / H);
  } else {
    state.pngW = min(W);
    state.pngH = min(H);
  }
  $('pngW').value = state.pngW;
  $('pngH').value = state.pngH;
}

/* ---------- color binding ---------- */
function bindColor(cid, hid, key) {
  const c = $(cid), h = $(hid);
  const fromColor = () => {
    state[key] = c.value.toUpperCase();
    h.value = c.value.slice(1).toUpperCase();
    scheduleRender();
  };
  const fromHex = () => {
    let v = h.value.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(v)) {
      state[key] = ('#' + v).toUpperCase();
      c.value = '#' + v;
      scheduleRender();
    } else {
      h.value = state[key].slice(1).toUpperCase();
    }
  };
  c.addEventListener('input', fromColor);
  h.addEventListener('change', fromHex);
  h.addEventListener('blur', fromHex);
  fromColor();
}

/* ---------- viewport ---------- */
const view = { x: 0, y: 0, z: 1 };
const board = $('board'), art = $('art'), stage = $('stage');
function applyView() {
  art.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.z})`);
  $('zoomBadge').textContent = Math.round(view.z * 100) + '%';
  updateSelectionLayer();   // screen-space overlay follows pan/zoom
}
function clientToUnit(cx, cy) {
  const r = board.getBoundingClientRect();
  return [(cx - r.left - view.x) / view.z, (cy - r.top - view.y) / view.z];
}
function zoomAt(px, py, factor) {
  const nz = clamp(view.z * factor, 0.02, 64);
  const k = nz / view.z;
  view.x = px - (px - view.x) * k;
  view.y = py - (py - view.y) * k;
  view.z = nz;
  applyView();
}
function fitToScreen() {
  const r = board.getBoundingClientRect();
  const W = state.canvas.w, H = state.canvas.h;
  const m = 80;
  const z = clamp(Math.min((r.width - 2 * m) / W, (r.height - 2 * m) / H), 0.02, 64);
  view.z = z;
  view.x = (r.width - W * z) / 2;
  view.y = (r.height - H * z) / 2;
  applyView();
}
board.addEventListener('wheel', e => {
  e.preventDefault();
  const r = board.getBoundingClientRect();
  const f = Math.exp(-e.deltaY * 0.0018);
  zoomAt(e.clientX - r.left, e.clientY - r.top, f);
}, { passive: false });
$('fitBtn').addEventListener('click', fitToScreen);
$('zoomBadge').addEventListener('click', () => {
  const r = board.getBoundingClientRect();
  const W = state.canvas.w, H = state.canvas.h;
  zoomAt(r.width / 2, r.height / 2, 1 / view.z);
  const cx = r.width / 2 - (W / 2) * view.z, cy = r.height / 2 - (H / 2) * view.z;
  view.x = cx; view.y = cy;
  applyView();
});
function updateHud() { $('zoomBadge').textContent = Math.round(view.z * 100) + '%'; }

/* ---------- shape selection (figma-style: move / resize / rotate) ---------- */
function selectShape() {
  if (!state.shape.selected) { state.shape.selected = true; updateSelectionLayer(); }
}
function deselectShape() {
  if (state.shape.selected) { state.shape.selected = false; updateSelectionLayer(); }
}
/* adopt the free-transform box from the current scale-based placement */
function ensureT() {
  const s = state.shape;
  if (s.t || !shapeRt.bbox) return;
  const plc = shapePlacement(shapeRt.bbox);
  s.t = { cx: plc.cx, cy: plc.cy, w: plc.w, h: plc.h };
}
function updateSelectionLayer() {
  const layer = $('selLayer');
  if (!layer) return;
  if (!shapeActive() || !state.shape.selected || !shapeRt.bbox) {
    layer.style.display = 'none'; layer.innerHTML = ''; return;
  }
  const plc = shapePlacement(shapeRt.bbox);
  const z = view.z;
  const cx = view.x + plc.cx * z, cy = view.y + plc.cy * z;
  const w = Math.max(2, plc.w * z), h = Math.max(2, plc.h * z);
  const rot = plc.rot || 0;
  const HS = 8;   // handle size, screen px
  const POS = { nw: [-w / 2, -h / 2], n: [0, -h / 2], ne: [w / 2, -h / 2], e: [w / 2, 0], se: [w / 2, h / 2], s: [0, h / 2], sw: [-w / 2, h / 2], w: [-w / 2, 0] };
  const tr = `translate(${fnum(cx, 1)} ${fnum(cy, 1)}) rotate(${fnum(rot, 2)})`;
  // rotate zones shrink on small selections so they never swallow the edge handles
  const zs = Math.max(14, Math.min(22, Math.min(w, h) / 2 - HS));
  const parts = [`<rect class="selBox" data-ht="move" x="${fnum(-w / 2, 1)}" y="${fnum(-h / 2, 1)}" width="${fnum(w, 1)}" height="${fnum(h, 1)}" transform="${tr}"/>`];
  for (const key of Object.keys(POS)) {
    const [px, py] = POS[key];
    if (key.length === 2) {   // corners: invisible rotate zone just outside the handle
      parts.push(`<rect class="rotZone" data-ht="rotate" data-h="${key}" x="${fnum(px - zs / 2, 1)}" y="${fnum(py - zs / 2, 1)}" width="${fnum(zs, 1)}" height="${fnum(zs, 1)}" transform="${tr}"/>`);
    }
    parts.push(`<rect class="selHandle" data-ht="scale" data-h="${key}" x="${fnum(px - HS / 2, 1)}" y="${fnum(py - HS / 2, 1)}" width="${HS}" height="${HS}" transform="${tr}"/>`);
  }
  layer.innerHTML = parts.join('');
  layer.style.display = '';
  setHandleCursors(layer, rot);
}
function setHandleCursors(layer, rot) {
  const CUR = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  const BASE = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
  layer.querySelectorAll('.selHandle').forEach(el => {
    const ang = ((BASE[el.dataset.h] + rot) % 180 + 180) % 180;
    el.style.cursor = CUR[Math.round(ang / 45) % 4];
  });
  const ROTCUR = "url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 18 18'%3E%3Cpath d='M13.6 3.4A6.4 6.4 0 1 0 15.4 9' fill='none' stroke='%23ffffff' stroke-width='3.6' stroke-linecap='round'/%3E%3Cpath d='M13.6 3.4A6.4 6.4 0 1 0 15.4 9' fill='none' stroke='%23202024' stroke-width='1.7' stroke-linecap='round'/%3E%3Cpath d='M11.8 1.3l3.6 1.7-3.1 2.6z' fill='%23202024'/%3E%3C/svg%3E\") 9 9, auto";
  layer.querySelectorAll('.rotZone').forEach(el => { el.style.cursor = ROTCUR; });
}
/* pointer drag on a selection handle: scale or rotate */
function startHandleDrag(handleEl, e) {
  if (!shapeActive() || !shapeRt.bbox) return;
  e.preventDefault();
  const mode = handleEl.dataset.ht;          // 'scale' | 'rotate'
  const h = handleEl.dataset.h;
  ensureT();
  const t = state.shape.t;
  const a = (state.shape.rot || 0) * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  const DIR = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
  const D = DIR[h] || DIR.se;
  const hw0 = t.w / 2, hh0 = t.h / 2;
  const ax = -D[0] * hw0, ay = -D[1] * hh0;          // opposite side anchor, local coords
  const c0x = t.cx, c0y = t.cy;                      // drag-start center: frozen local frame
  const toLocal = (ux, uy) => {
    const dx = ux - c0x, dy = uy - c0y;
    return [dx * ca + dy * sa, -dx * sa + dy * ca];
  };
  const [ux0, uy0] = clientToUnit(e.clientX, e.clientY);
  const ang0 = Math.atan2(uy0 - c0y, ux0 - c0x);
  const rot0 = state.shape.rot || 0;
  const pid = e.pointerId;
  try { board.setPointerCapture(pid); } catch (err) {}
  stage.classList.add('shapedrag');

  const move = ev => {
    const [ux, uy] = clientToUnit(ev.clientX, ev.clientY);
    if (mode === 'rotate') {
      const ang = Math.atan2(uy - t.cy, ux - t.cx);
      let deg = rot0 + (ang - ang0) * 180 / Math.PI;
      if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
      state.shape.rot = ((deg % 360) + 540) % 360 - 180;   // keep in [-180, 180)
      lightShapeUpdate();
      updateSelectionLayer();
      return;
    }
    const p = toLocal(ux, uy);
    let nw2, nh2, lcx, lcy;
    if (D[0] !== 0 && D[1] !== 0) {
      nw2 = Math.max(4, Math.abs(p[0] - ax));
      nh2 = Math.max(4, Math.abs(p[1] - ay));
      if (ev.shiftKey) {
        const s = Math.max(nw2 / (2 * hw0), nh2 / (2 * hh0));
        nw2 = 2 * hw0 * s; nh2 = 2 * hh0 * s;
      }
      lcx = (p[0] + ax) / 2; lcy = (p[1] + ay) / 2;
    } else if (D[0] !== 0) {                  // e / w
      nw2 = Math.max(4, Math.abs(p[0] - ax));
      nh2 = t.h;
      lcx = (p[0] + ax) / 2; lcy = 0;
    } else {                                  // n / s
      nw2 = t.w;
      nh2 = Math.max(4, Math.abs(p[1] - ay));
      lcx = 0; lcy = (p[1] + ay) / 2;
    }
    t.w = nw2; t.h = nh2;
    t.cx = c0x + lcx * ca - lcy * sa;
    t.cy = c0y + lcx * sa + lcy * ca;
    const W = state.canvas.w, H = state.canvas.h;
    state.shape.dx = t.cx - W / 2;
    state.shape.dy = t.cy - H / 2;
    state.shape.scale = Math.round(Math.max(t.w, t.h) / Math.min(W, H) * 100);
    if ($('scaleN')) $('scaleN').value = fnum(state.shape.scale, 1);
    lightShapeUpdate();
    updateSelectionLayer();
  };
  const up = () => {
    board.removeEventListener('pointermove', move);
    board.removeEventListener('pointerup', up);
    board.removeEventListener('pointercancel', up);
    stage.classList.remove('shapedrag');
    try { board.releasePointerCapture(pid); } catch (err) {}
    scheduleRender();               // rebuild cells around the new silhouette
    saveState();
  };
  board.addEventListener('pointermove', move);
  board.addEventListener('pointerup', up);
  board.addEventListener('pointercancel', up);
}

/* ---------- pointer interactions (pan + shape drag) ---------- */
const pointer = {
  mode: null,          // 'pan' | 'shape'
  sx: 0, sy: 0, vx: 0, vy: 0,
  ux0: 0, uy0: 0, dx0: 0, dy0: 0,
  lightTimer: 0,
};
let spaceDown = false;
window.addEventListener('keydown', e => {
  const tag = (e.target && e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
  if (e.code === 'Space' && !typing) {
    e.preventDefault();
    if (!spaceDown) { spaceDown = true; stage.classList.add('spacepan'); }
  }
  if (e.key === 'Escape' && !typing) deselectShape();
});
window.addEventListener('keyup', e => {
  if (e.code === 'Space') { spaceDown = false; stage.classList.remove('spacepan'); }
});
board.addEventListener('pointerdown', e => {
  const pan = e.button === 1 || (e.button === 0 && spaceDown);
  if (pan) {
    e.preventDefault();
    pointer.mode = 'pan';
    pointer.sx = e.clientX; pointer.sy = e.clientY;
    pointer.vx = view.x; pointer.vy = view.y;
    board.setPointerCapture(e.pointerId);
    stage.classList.add('panning');
    return;
  }
  if (e.button !== 0) return;
  // selection handles live in the screen-space overlay
  const htEl = e.target.closest ? e.target.closest('[data-ht]') : null;
  if (htEl && htEl.dataset.ht !== 'move') {
    startHandleDrag(htEl, e);
    return;
  }
  const [ux, uy] = clientToUnit(e.clientX, e.clientY);
  const hitShape = (htEl && htEl.dataset.ht === 'move') || (shapeActive() && shapeHit(ux, uy));
  if (hitShape) {
    e.preventDefault();
    selectShape();
    pointer.mode = 'shape';
    pointer.ux0 = ux; pointer.uy0 = uy;
    pointer.dx0 = state.shape.dx; pointer.dy0 = state.shape.dy;
    board.setPointerCapture(e.pointerId);
    stage.classList.add('shapedrag');
    return;
  }
  if (state.shape.selected) deselectShape();   // click on empty canvas
});
board.addEventListener('pointermove', e => {
  if (!pointer.mode) {
    // hover cursor feedback
    const [ux, uy] = clientToUnit(e.clientX, e.clientY);
    const over = shapeActive() && shapeHit(ux, uy);
    stage.classList.toggle('shapedrag', over && !spaceDown);
    return;
  }
  if (pointer.mode === 'pan') {
    view.x = pointer.vx + (e.clientX - pointer.sx);
    view.y = pointer.vy + (e.clientY - pointer.sy);
    applyView();
    return;
  }
  // shape drag (also keeps the free-transform box in sync)
  const [ux, uy] = clientToUnit(e.clientX, e.clientY);
  let dx = pointer.dx0 + (ux - pointer.ux0);
  let dy = pointer.dy0 + (uy - pointer.uy0);
  if (e.shiftKey) {
    // Shift locks movement to the dominant axis
    if (Math.abs(ux - pointer.ux0) >= Math.abs(uy - pointer.uy0)) dy = pointer.dy0;
    else dx = pointer.dx0;
  }
  // light magnet: snap to the canvas center when the middles coincide
  const W = state.canvas.w, H = state.canvas.h;
  const tol = Math.max(8, Math.min(W, H) * 0.012);
  const snapX = Math.abs(dx) < tol, snapY = Math.abs(dy) < tol;
  if (snapX) dx = 0;
  if (snapY) dy = 0;
  state.shape.dx = dx; state.shape.dy = dy;
  if (state.shape.t) {
    state.shape.t.cx = W / 2 + dx;
    state.shape.t.cy = H / 2 + dy;
  }
  lightShapeUpdate();
  updateSelectionLayer();
  updateGuides(snapX, snapY);
  clearTimeout(pointer.lightTimer);
  pointer.lightTimer = setTimeout(() => scheduleRender(), 140);
});
function endPointer(e) {
  if (!pointer.mode) return;
  const wasShape = pointer.mode === 'shape';
  pointer.mode = null;
  stage.classList.remove('panning');
  $('guideLayer').style.display = 'none';
  board.releasePointerCapture && e.pointerId !== undefined && board.releasePointerCapture(e.pointerId);
  if (wasShape) scheduleRender();
}
board.addEventListener('pointerup', endPointer);
board.addEventListener('pointercancel', endPointer);
board.addEventListener('contextmenu', e => e.preventDefault());

/* cheap live update while transforming the shape: move silhouette only, keep particles */
function lightShapeUpdate() {
  if (!shapeActive() || !shapeRt.bbox) return;
  const t = placementTransform(shapePlacement(shapeRt.bbox));
  $('shapeLayer').setAttribute('transform', t);
  $('maskShape').setAttribute('transform', t);
}
/* center-snap guides shown while dragging near the middle */
function updateGuides(showV, showH) {
  const gl = $('guideLayer');
  if (!shapeActive() || (!showV && !showH)) { gl.style.display = 'none'; return; }
  const W = state.canvas.w, H = state.canvas.h;
  const gv = $('guideV'), gh = $('guideH');
  gv.setAttribute('x1', fnum(W / 2)); gv.setAttribute('x2', fnum(W / 2));
  gv.setAttribute('y1', -20); gv.setAttribute('y2', fnum(H + 20));
  gh.setAttribute('y1', fnum(H / 2)); gh.setAttribute('y2', fnum(H / 2));
  gh.setAttribute('x1', -20); gh.setAttribute('x2', fnum(W + 20));
  gv.style.display = showV ? '' : 'none';
  gh.style.display = showH ? '' : 'none';
  gl.style.display = '';
}

/* ---------- settings persistence (localStorage; v1 migration below) ---------- */
const LS_KEY = 'voronoi-studio-settings-v2';
const LS_KEY_V1 = 'voronoi-studio-settings';
function saveState() {
  try {
    const open = {};
    document.querySelectorAll('section.collapsible').forEach(s => { open[s.dataset.sec] = !s.classList.contains('collapsed'); });
    localStorage.setItem(LS_KEY, JSON.stringify({
      count: state.count, seed: state.seed, cellT: state.cellT, cellR: state.cellR,
      canvasR: state.canvasR, offset: state.offset, padding: state.padding,
      renderMode: state.renderMode, bg: state.bg, cellStroke: state.cellStroke,
      canvas: state.canvas, dimsLocked: state.dimsLocked,
      shape: {
        enabled: state.shape.enabled, preset: state.shape.preset, scale: state.shape.scale,
        pad: state.shape.pad, dx: state.shape.dx, dy: state.shape.dy, rot: state.shape.rot,
        t: state.shape.t, paint: state.shape.paint,
      },
      fmt: state.fmt, pngW: state.pngW, pngH: state.pngH, open,
    }));
  } catch (e) { /* storage unavailable — settings just stay session-only */ }
}
function readLS(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
}
/* v1 had a frame band: frameR was % of half the short side; frameOffset is now Offset */
function migrateV1(d) {
  const W = d.canvas && isFinite(d.canvas.w) ? clampDim(d.canvas.w, 1000) : 1000;
  const H = d.canvas && isFinite(d.canvas.h) ? clampDim(d.canvas.h, 1000) : 1000;
  const rMax = Math.min(W, H) / 2;
  d.canvasR = (typeof d.frameR === 'number' && isFinite(d.frameR)) ? d.frameR / 100 * rMax : 70;
  d.offset = (typeof d.frameOffset === 'number' && isFinite(d.frameOffset)) ? d.frameOffset : 0;
  d.padding = 0;
  return d;
}
function loadState() {
  let d = readLS(LS_KEY);
  if (!d) { const v1 = readLS(LS_KEY_V1); if (v1 && typeof v1 === 'object') d = migrateV1(v1); }
  if (!d || typeof d !== 'object') return;
  const num = (v, def, min) => (typeof v === 'number' && isFinite(v) ? Math.max(min, v) : def);
  state.count = Math.round(num(d.count, state.count, 2));
  if (typeof d.seed === 'number' && isFinite(d.seed)) state.seed = d.seed >>> 0;
  state.cellT = num(d.cellT, state.cellT, 0);
  state.cellR = num(d.cellR, state.cellR, 0);
  state.canvasR = num(d.canvasR, state.canvasR, 0);
  state.offset = num(d.offset, state.offset, 0);
  state.padding = num(d.padding, state.padding, 0);
  if (d.renderMode === 'shapes' || d.renderMode === 'lines') state.renderMode = d.renderMode;
  if (typeof d.bg === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.bg)) state.bg = d.bg.toUpperCase();
  if (typeof d.cellStroke === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.cellStroke)) state.cellStroke = d.cellStroke.toUpperCase();
  if (d.canvas && isFinite(d.canvas.w) && isFinite(d.canvas.h)) {
    state.canvas = { w: clampDim(d.canvas.w, 1000), h: clampDim(d.canvas.h, 1000) };
  }
  state.dimsLocked = d.dimsLocked !== false;
  if (d.shape && typeof d.shape === 'object') {
    state.shape.enabled = !!d.shape.enabled;
    if (['circle', 'rect', 'star', 'hexagon'].includes(d.shape.preset)) state.shape.preset = d.shape.preset;
    state.shape.scale = num(d.shape.scale, state.shape.scale, 1);
    state.shape.pad = num(d.shape.pad, state.shape.pad, 0);
    state.shape.dx = num(d.shape.dx, 0, -1e9);
    state.shape.dy = num(d.shape.dy, 0, -1e9);
    state.shape.rot = num(d.shape.rot, 0, -1e9);
    if (d.shape.t && isFinite(d.shape.t.cx) && isFinite(d.shape.t.cy) && d.shape.t.w > 0 && d.shape.t.h > 0) {
      state.shape.t = { cx: d.shape.t.cx, cy: d.shape.t.cy, w: d.shape.t.w, h: d.shape.t.h };
    }
    if (d.shape.paint === 'original' || d.shape.paint === 'grid') state.shape.paint = d.shape.paint;
    // custom SVG geometry cannot be persisted (file input) — falls back to the preset
  }
  if (d.fmt === 'svg' || d.fmt === 'png') state.fmt = d.fmt;
  state.pngW = Math.round(num(d.pngW, 1000, 16));
  state.pngH = Math.round(num(d.pngH, 1000, 16));
  if (d.open && typeof d.open === 'object') window.__savedOpen = d.open;
}

/* ---------- sidebar bindings ---------- */
function initControls() {
  bindNum('countN', () => state.count, v => { state.count = Math.round(v); }, { min: 2, int: true });
  bindNum('cellTN', () => state.cellT, v => { state.cellT = v; }, { min: 0 });
  bindNum('cellRN', () => state.cellR, v => { state.cellR = v; }, { min: 0 });
  bindNum('radiusN', () => state.canvasR, v => { state.canvasR = v; }, { min: 0 });
  bindNum('offsetN', () => state.offset, v => { state.offset = v; }, { min: 0 });
  bindNum('paddingN', () => state.padding, v => { state.padding = v; }, { min: 0 });
  bindNum('scaleN', () => state.shape.scale, v => {
    state.shape.scale = v;
    state.shape.t = null;          // scale edits reset the size to the shape's own aspect ratio
  }, { min: 1 });
  bindNum('padN', () => state.shape.pad, v => { state.shape.pad = v; }, { min: 0 });
  bindColor('bgC', 'bgHex', 'bg');
  bindColor('cellSC', 'cellSHex', 'cellStroke');

  /* canvas dims: raw user values, scrub + type, optional proportional lock */
  $('dimW').addEventListener('change', () => setCanvasDims(clampDim($('dimW').value, state.canvas.w), state.canvas.h, 'w'));
  $('dimH').addEventListener('change', () => setCanvasDims(state.canvas.w, clampDim($('dimH').value, state.canvas.h), 'h'));
  attachScrub($('dimW'), () => state.canvas.w, raw => setCanvasDims(Math.round(raw), state.canvas.h, 'w'));
  attachScrub($('dimH'), () => state.canvas.h, raw => setCanvasDims(state.canvas.w, Math.round(raw), 'h'));
  attachScrub($('pngW'), () => state.pngW, raw => { $('pngW').value = Math.round(Math.max(16, raw)); syncPngDims('w'); });
  attachScrub($('pngH'), () => state.pngH, raw => { $('pngH').value = Math.round(Math.max(16, raw)); syncPngDims('h'); });
  $('lockBtn').addEventListener('click', () => {
    state.dimsLocked = !state.dimsLocked;
    $('lockBtn').classList.toggle('on', state.dimsLocked);
    $('lockBtn').dataset.locked = String(state.dimsLocked);
    $('lockBtn').title = state.dimsLocked ? 'Keep proportions when editing' : 'Edit sizes independently';
    $('lockBtn').setAttribute('aria-pressed', String(state.dimsLocked));
    $('lockIcon').setAttribute('href', state.dimsLocked ? '#i-lock' : '#i-lock_open');
    saveState();
  });

  $('randomBtn').addEventListener('click', () => {
    const u = new Uint32Array(1);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(u) : (u[0] = (Math.random() * 2 ** 31) | 0);
    state.seed = u[0] >>> 0;
    scheduleRender();
    toast('New seed: ' + state.seed);
  });

  /* rendering mode */
  $('modeLines').addEventListener('click', () => setMode('lines'));
  $('modeShapes').addEventListener('click', () => setMode('shapes'));
  function setMode(m) {
    state.renderMode = m;
    $('modeLines').classList.toggle('on', m === 'lines');
    $('modeShapes').classList.toggle('on', m === 'shapes');
    scheduleRender();
  }

  /* accordion sections (state persisted with the rest of the settings) */
  document.querySelectorAll('section.collapsible').forEach(sec => {
    sec.querySelector('.secHead').addEventListener('click', e => {
      if (e.target.closest('.secTog')) return;   // the embedded-shape checkbox has its own action
      sec.classList.toggle('collapsed');
      refreshScrubs();
      saveState();
    });
  });
  function refreshScrubs() {
    // sections changing visibility can move the scrub overlays — re-measure them lazily;
    // overlays re-place themselves on pointerenter, force it for hidden panes too
    document.querySelectorAll('.scrub').forEach(s => { const ev = new Event('pointerenter'); s.dispatchEvent(ev); });
  }

  /* embedded shape: master toggle in the section header */
  $('shapeEnable').addEventListener('change', () => {
    state.shape.enabled = $('shapeEnable').checked;
    if (state.shape.enabled) {
      $('shapeSec').classList.remove('collapsed');
      rebuildShapeGeometry();
      refreshScrubs();   // overlays measured 0x0 while the section was collapsed
    }
    scheduleRender();
    saveState();
  });

  /* shape tabs */
  const panes = { upload: $('pane-upload'), shapes: $('pane-shapes'), code: $('pane-code') };
  $('shapeTabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    for (const btn of $('shapeTabs').querySelectorAll('button')) btn.classList.toggle('on', btn === b);
    for (const [k, el] of Object.entries(panes)) el.classList.toggle('hidden', k !== b.dataset.tab);
  });

  /* preset shape toggles (picking a shape enables the embedded shape and selects it) */
  $('shapeGrid').addEventListener('click', e => {
    const b = e.target.closest('button[data-shape]');
    if (!b) return;
    for (const btn of $('shapeGrid').querySelectorAll('button')) btn.classList.toggle('on', btn === b);
    state.shape.preset = b.dataset.shape;
    state.shape.source = 'preset';
    state.shape.dx = 0; state.shape.dy = 0;
    state.shape.rot = 0; state.shape.t = null;
    if (!state.shape.enabled) {
      state.shape.enabled = true;
      $('shapeEnable').checked = true;
      $('shapeSec').classList.remove('collapsed');
      refreshScrubs();
    }
    updatePaintRow();                 // preset shapes always paint with the grid
    rebuildShapeGeometry();
    state.shape.selected = true;      // handles appear right after insertion
    scheduleRender();
    saveState();
  });

  /* upload */
  const dz = $('dropzone'), fi = $('fileInput');
  dz.addEventListener('click', () => fi.click());
  dz.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') fi.click(); });
  fi.addEventListener('change', () => {
    const f = fi.files && fi.files[0];
    if (f) readSvgFile(f);
    fi.value = '';
  });
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) readSvgFile(f);
  });
  function readSvgFile(f) {
    if (!/\.svg$/i.test(f.name) && f.type !== 'image/svg+xml') { toast('Not an SVG file', true); return; }
    const rd = new FileReader();
    rd.onload = () => {
      if (importCustomSVG(String(rd.result), f.name)) {
        $('dzText').textContent = f.name;
        state.shape.dx = 0; state.shape.dy = 0;
        state.shape.rot = 0; state.shape.t = null;
        state.shape.selected = true;   // handles appear right after insertion
        toast('SVG imported: ' + f.name);
        scheduleRender();
      }
    };
    rd.readAsText(f);
  }

  /* code */
  $('applyCode').addEventListener('click', () => {
    const src = $('codeArea').value;
    if (!src.trim()) { toast('Paste SVG markup first', true); return; }
    if (importCustomSVG(src, 'pasted.svg')) {
      state.shape.dx = 0; state.shape.dy = 0;
      state.shape.rot = 0; state.shape.t = null;
      state.shape.selected = true;     // handles appear right after insertion
      toast('SVG applied');
      scheduleRender();
    }
  });

  /* paint mode */
  $('paintGrid').addEventListener('click', () => setPaint('grid'));
  $('paintOrig').addEventListener('click', () => setPaint('original'));
  function setPaint(m) {
    state.shape.paint = m;
    $('paintGrid').classList.toggle('on', m === 'grid');
    $('paintOrig').classList.toggle('on', m === 'original');
    scheduleRender();
  }

  /* export controls */
  $('fmtSel').addEventListener('change', () => {
    state.fmt = $('fmtSel').value;
    $('pngOpts').classList.toggle('hidden', state.fmt !== 'png');
    $('exportBtnLabel').textContent = state.fmt === 'svg' ? 'Export SVG' : 'Export PNG';
    if (state.fmt === 'png' && !window.__pngEdited) syncPngDims(null);   // default: canvas size
    refreshScrubs();   // px-field overlays were 0x0 while the pane was hidden
  });
  const pngEdit = () => { window.__pngEdited = true; };
  $('pngW').addEventListener('change', () => { pngEdit(); syncPngDims('w'); });
  $('pngH').addEventListener('change', () => { pngEdit(); syncPngDims('h'); });
  $('exportBtn').addEventListener('click', doExport);
}

/* ---------- shape paint row visibility (upload / code only) ---------- */
function updatePaintRow() {
  const row = $('paintRow');
  if (row) row.classList.toggle('hidden', state.shape.source !== 'custom');
}

/* ---------- export ---------- */
function buildSvgString(rasterDims) {
  rebuildField();
  const G = computeGeometry();
  const { W, H, cg } = G;
  const shapes = state.renderMode === 'shapes';
  const IND = '  ';
  const L = [];
  const px = rasterDims || null;
  let svgW = fnum(W), svgH = fnum(H);
  if (px) {
    const ppu = (W >= H ? px.w / W : px.h / H);
    svgW = Math.max(1, Math.round(W * ppu));
    svgH = Math.max(1, Math.round(H * ppu));
  }
  L.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fnum(W)} ${fnum(H)}" width="${svgW}" height="${svgH}">`);

  // defs only when actually needed (rounded corners / embedded shape cutout)
  const defs = [];
  if (cg.hasClip) {
    defs.push(`${IND}${IND}<clipPath id="vp-clip"><rect x="${fnum(cg.clip.x)}" y="${fnum(cg.clip.y)}" width="${fnum(cg.clip.w)}" height="${fnum(cg.clip.h)}" rx="${fnum(cg.clip.r)}"/></clipPath>`);
  }
  if (G.shapeOn) {
    const plc = shapePlacement(shapeRt.bbox);
    defs.push(`${IND}${IND}<mask id="shape-cut" maskUnits="userSpaceOnUse" x="${fnum(-100)}" y="${fnum(-100)}" width="${fnum(W + 200)}" height="${fnum(H + 200)}">`);
    defs.push(`${IND}${IND}${IND}<rect x="${fnum(-100)}" y="${fnum(-100)}" width="${fnum(W + 200)}" height="${fnum(H + 200)}" fill="#fff"/>`);
    defs.push(`${IND}${IND}${IND}<g transform="${placementTransform(plc)}">${serializeShapeClone('mask')}</g>`);
    defs.push(`${IND}${IND}</mask>`);
  }
  if (defs.length) L.push(`${IND}<defs>\n${defs.join('\n')}\n${IND}</defs>`);

  // one object: the canvas
  L.push(`${IND}<rect x="0" y="0" width="${fnum(W)}" height="${fnum(H)}" rx="${fnum(cg.r)}" fill="${state.bg}"/>`);

  // one group with the cells — every cell joined into a single path
  const clipAttr = cg.hasClip ? ` clip-path="url(#vp-clip)"` : '';
  const maskAttr = G.shapeOn ? ` mask="url(#shape-cut)"` : '';
  let cellD = '';
  if (shapes) {
    for (const c of G.cellShapes) cellD += c.d;
    L.push(`${IND}<g fill="${state.cellStroke}"${clipAttr}${maskAttr}><path d="${cellD}"/></g>`);
  } else {
    for (const c of G.cellPaths) cellD += c.d;
    L.push(`${IND}<g fill="${state.bg}" stroke="${state.cellStroke}" stroke-width="${fnum(state.cellT)}" stroke-linejoin="round"${clipAttr}${maskAttr}><path d="${cellD}"/></g>`);
  }

  // optional third element: the embedded shape (only when active)
  if (G.shapeOn) {
    const plc = shapePlacement(shapeRt.bbox);
    const strokeK = Math.max(1e-6, (plc.sx + plc.sy) / 2);
    const mode = (state.shape.paint === 'original' && state.shape.source === 'custom') ? 'original' : 'grid';
    const inner = serializeShapeClone(mode === 'grid' && state.shape.source === 'preset' ? 'presetGrid' : mode, plc, strokeK);
    L.push(`${IND}<g transform="${placementTransform(plc)}">${inner}</g>`);
  }
  L.push('</svg>');
  return L.join('\n');
}
/* serialize a repainted clone of the shape geometry for export */
function serializeShapeClone(mode, plc, strokeK) {
  const geom = $('shapeGeom');
  if (!geom.firstChild) return '';
  if (mode === 'presetGrid') {
    const p = geom.firstElementChild.cloneNode(false);
    p.removeAttribute('id');
    p.setAttribute('fill', state.bg);
    p.setAttribute('stroke', state.cellStroke);
    p.setAttribute('stroke-width', fnum(state.cellT / (strokeK || 1), 5));
    return new XMLSerializer().serializeToString(p);
  }
  const clone = paintClone(geom, mode, null);
  return new XMLSerializer().serializeToString(clone);
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function doExport() {
  try {
    if (state.fmt === 'svg') {
      const str = buildSvgString(null);
      // sanity: must be valid XML
      const chk = new DOMParser().parseFromString(str, 'image/svg+xml');
      if (chk.querySelector('parsererror')) throw new Error('Invalid SVG produced');
      downloadBlob(new Blob([str], { type: 'image/svg+xml;charset=utf-8' }), 'voronoi-studio.svg');
      toast('Exported voronoi-studio.svg');
    } else {
      const str = buildSvgString({ w: state.pngW, h: state.pngH });
      const img = new Image();
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
      img.onload = () => {
        try {
          const w = img.naturalWidth || state.pngW, h = img.naturalHeight || state.pngH;
          const cvs = document.createElement('canvas');
          cvs.width = w; cvs.height = h;
          const ctx = cvs.getContext('2d');
          ctx.drawImage(img, 0, 0);
          cvs.toBlob(b => {
            if (!b) { toast('PNG encoding failed', true); return; }
            downloadBlob(b, 'voronoi-studio.png');
            toast(`Exported voronoi-studio.png (${w}×${h})`);
          }, 'image/png');
        } catch (err) { toast('PNG raster failed: ' + err.message, true); }
      };
      img.onerror = () => toast('PNG raster failed to decode', true);
      img.src = url;
    }
  } catch (err) {
    toast('Export failed: ' + err.message, true);
  }
}

/* ---------- init ---------- */
function init() {
  loadState();
  initControls();
  // restore accordion states (defaults: everything open except the embedded shape)
  const saved = window.__savedOpen;
  document.querySelectorAll('section.collapsible').forEach(sec => {
    const k = sec.dataset.sec;
    if (saved && k in saved) sec.classList.toggle('collapsed', !saved[k]);
  });
  // sync controls that render straight from state
  $('shapeEnable').checked = state.shape.enabled;
  $('modeLines').classList.toggle('on', state.renderMode === 'lines');
  $('modeShapes').classList.toggle('on', state.renderMode === 'shapes');
  $('paintGrid').classList.toggle('on', state.shape.paint === 'grid');
  $('paintOrig').classList.toggle('on', state.shape.paint === 'original');
  $('shapeGrid').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.shape === state.shape.preset));
  $('lockBtn').classList.toggle('on', state.dimsLocked);
  $('lockBtn').dataset.locked = String(state.dimsLocked);
  $('lockIcon').setAttribute('href', state.dimsLocked ? '#i-lock' : '#i-lock_open');
  $('fmtSel').value = state.fmt;
  $('pngOpts').classList.toggle('hidden', state.fmt !== 'png');
  $('exportBtnLabel').textContent = state.fmt === 'svg' ? 'Export SVG' : 'Export PNG';
  if (state.fmt === 'png') window.__pngKeep = true;   // keep saved PNG dims across reload
  updatePaintRow();   // custom geometry cannot persist — the paint row starts hidden
  rebuildShapeGeometry();
  render();
  fitToScreen();
  updateCanvasUI();
  window.addEventListener('resize', () => { /* keep view; HUD stays accurate */ });
}
window.addEventListener('load', init);
/* expose a tiny API for debugging/automation */
window.VS = {
  state, render: scheduleRender, fit: fitToScreen,
  exportSvgString: () => buildSvgString(null),
  exportPngString: () => buildSvgString({ w: state.pngW, h: state.pngH }),
  geometry: computeGeometry,
  select: v => { state.shape.selected = v === undefined ? !state.shape.selected : !!v; updateSelectionLayer(); },
};

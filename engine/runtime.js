// terminal-news runtime: loads the piece (piece.json, voice.json, story.js), cuts it into shots on the voice lines,
// builds each shot's elements from its scene function, and renders any frame on demand: window.renderFrame(t).
// Pipeline per frame: cell buffer -> glass canvas (screen black, phosphor haze, the grid through a gentle camera zoom,
// status bar, typed captions) -> two blurred copies for bloom -> the CRT pass (kit/crt.js) on the output canvas.
// Deterministic: a frame depends only on t. Exposes window.TIMELINE, renderFrame, textBoxes, renderAudioWav, captionsSrt.
import * as util from './kit/util.js';
import * as glyphs from './kit/glyphs.js';
import { PALETTES, BOX, makeGrid, makeBuffer, drawGrid, install } from './kit/term.js';
import { buildChunks, makeHud, srtFromVoice, norm } from './kit/hud.js';
import { makeCRT } from './kit/crt.js';
import { renderScore } from './kit/audio.js';

const { clamp, lerp, EASE, rgb } = util;
const QS = new URLSearchParams(location.search);
const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const PIECE = await get('/piece/piece.json');
let VOICE = null; try { VOICE = await get('/piece/voice.json'); } catch { VOICE = null; }
const FORMAT = QS.get('format') || (PIECE.formats || ['9:16'])[0];
const [W, H] = FORMAT === '16:9' ? [1920, 1080] : FORMAT === '1:1' ? [1080, 1080] : [1080, 1920];
const WIDE = W > H, FPS = PIECE.fps || 30;

// font (OFL, bundled): VT323 for everything on the tube
const FAM = 'TermFont';
try { const f = new FontFace(FAM, 'url(/engine/fonts/VT323-Regular.ttf)'); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', e.message); }
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const FM = (() => { const c = mk(200, 200).getContext('2d'); c.font = `100px ${FAM}`; const m = c.measureText('M'); return { adv: m.width / 100, cap: (m.actualBoundingBoxAscent || 70) / 100 }; })();
const P = { ...(PALETTES[PIECE.palette || 'green'] || PALETTES.green), ...(PIECE.colors || {}) };
const G = makeGrid(W, H, PIECE, FM);
const FONT = `${G.fontPx}px ${FAM}`;

// images for S.ascii (piece.json "images": { "name": "media/file.png" })
const IMAGES = {};
for (const [k, v] of Object.entries(PIECE.images || {})) { try { const img = new Image(); img.src = `/piece/${v}`; await img.decode(); IMAGES[k] = img; } catch (e) { console.warn('image', k, e.message); } }

// timeline: one shot per voice line (cut a hair before the line starts), plus optional word splits
if (!VOICE) {
  let t = 0.35; const lines = [];
  const sc = await get('/piece/voice/script.json').catch(() => ({ lines: [] }));
  for (const L of sc.lines) { const words = L.text.split(/\s+/).filter(Boolean), d = words.length / 3.1; lines.push({ id: L.id, text: L.text, t0: t, t1: t + d, words: words.map((w, i) => ({ w, t0: t + (i * d) / words.length, t1: t + ((i + 1) * d) / words.length })) }); t += d + (L.after ?? 0.3); }
  VOICE = { duration: t + 0.8, lines, estimated: true };
}
const DURATION = PIECE.duration || VOICE.duration;
const FRAMES = Math.ceil(DURATION * FPS);
const TERM = { scenes: {}, splits: [], util, glyphs, PALETTES, BOX, piece: PIECE, voice: VOICE, format: FORMAT, W, H, wide: WIDE, G, P };
TERM.split = (line, word, n = 1, key) => TERM.splits.push({ line, word, n, key });
window.TERM = TERM;
await import('/piece/story.js');

const LEAD = PIECE.cutLead ?? 0.06;
const cuts = VOICE.lines.map((L, i) => ({ key: L.id, t: i === 0 ? 0 : Math.max(0, L.t0 - LEAD), line: L }));
for (const sp of TERM.splits) {
  const L = VOICE.lines.find((l) => l.id === sp.line); if (!L) { console.warn('split: no line', sp.line); continue; }
  let seen = 0; const w = L.words.find((x) => norm(x.w) === norm(sp.word) && ++seen === sp.n);
  if (!w) { console.warn('split: word not found', sp.line, sp.word); continue; }
  cuts.push({ key: sp.key, t: Math.max(0, w.t0 - 0.05), line: L });
}
cuts.sort((a, b) => a.t - b.t);
const SHOTS = cuts.map((c, i) => ({ ...c, t0: c.t, t1: i + 1 < cuts.length ? cuts[i + 1].t : DURATION, index: i }));
// caption chunks: as many characters as fit one centred line (9:16: left of the Shorts buttons)
const capChar = G.capPx * FM.adv, capFit = Math.floor((W * (WIDE ? 0.8 : 0.71) - G.capPx * 0.8) / capChar);
const CHUNKS = buildChunks(VOICE, { maxChars: PIECE.captions?.maxChars ?? Math.min(WIDE ? 32 : 19, capFit), maxWords: PIECE.captions?.maxWords ?? (WIDE ? 7 : 5) });

// canvases: glass (flat screen), two bloom copies, the output (WebGL CRT pass, or plain 2D as a fallback)
const out = document.getElementById('c'); out.width = W; out.height = H; out.style.width = `${Math.min(W, 540 * W / H)}px`;
const glass = mk(W, H), gx = glass.getContext('2d');
const gridC = mk(W, H), gcx = gridC.getContext('2d');
const bloomA = mk(Math.ceil(W / 4), Math.ceil(H / 4)), bax = bloomA.getContext('2d');
const bloomB = mk(Math.ceil(W / 10), Math.ceil(H / 10)), bbx = bloomB.getContext('2d');
let CRT = null; if (PIECE.crt !== false) { try { CRT = makeCRT(out, W, H); } catch (e) { console.warn('crt', e.message); } }
const ctx2d = CRT ? null : out.getContext('2d');
const BUF = makeBuffer(G);
const HUD = makeHud(G, P, PIECE, FAM);
const CRTO = { curve: WIDE ? 0.06 : 0.05, scan: 0.34, scanPx: WIDE ? 4.5 : 5, bloomA: 0.6, bloomB: 0.4, noise: 0.024, chroma: 2.4, vignette: 0.32, reflect: 0.03, corner: 0.035, margin: WIDE ? 10 : 14, ...(PIECE.crt || {}) };

// ascii pictures: a drawing function or a preloaded image, sampled into w x h cells (glyphs.asciiFromCanvas)
// mode 'ascii' = a character ramp; 'blocks' = 2x2 quadrant blocks per cell (solid pixels); 'braille' = 2x4 dots per cell
const QUAD = [' ', '▘', '▝', '▀', '▖', '▌', '▞', '▛', '▗', '▚', '▐', '▜', '▄', '▙', '▟', '█'];
function asciiArt(src, w, h, o = {}) {
  const aspect = G.chh / G.cw, pxW = w * 8, pxH = Math.round(h * 8 * aspect);
  const c = mk(pxW, pxH), x = c.getContext('2d', { willReadFrequently: true });
  if (typeof src === 'function') src(x, pxW, pxH);
  else { const img = IMAGES[src]; if (!img) throw new Error(`ascii: no image "${src}" (list it in piece.json "images")`); const s = Math.max(pxW / img.width, pxH / img.height) * (o.zoom ?? 1), iw = img.width * s, ih = img.height * s; x.fillStyle = '#000'; x.fillRect(0, 0, pxW, pxH); x.drawImage(img, (pxW - iw) / 2 + (o.dx ?? 0) * pxW, (pxH - ih) / 2 + (o.dy ?? 0) * pxH, iw, ih); }
  const mode = o.mode || 'ascii';
  if (mode === 'ascii') return glyphs.asciiFromCanvas(c, w, h, o);
  // sub-pixel grid: average each sub-cell (luma x alpha), then threshold
  const sx = 2, sy = mode === 'braille' ? 4 : 2, gw = w * sx, gh = h * sy, sm = mk(gw, gh), sx2 = sm.getContext('2d', { willReadFrequently: true });
  sx2.imageSmoothingEnabled = true; sx2.imageSmoothingQuality = 'high'; sx2.drawImage(c, 0, 0, gw, gh);
  const d = sx2.getImageData(0, 0, gw, gh).data, thr = o.threshold ?? 0.42, inv = !!o.invert;
  const on = (i, j) => { const k = (j * gw + i) * 4; let v = ((0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]) / 255) * (d[k + 3] / 255); if (inv) v = 1 - v; return v > thr; };
  const lines = [], levels = [];
  for (let r = 0; r < h; r++) {
    let s = ''; const lv = [];
    for (let q = 0; q < w; q++) {
      if (mode === 'blocks') { const b = (on(q * 2, r * 2) ? 1 : 0) | (on(q * 2 + 1, r * 2) ? 2 : 0) | (on(q * 2, r * 2 + 1) ? 4 : 0) | (on(q * 2 + 1, r * 2 + 1) ? 8 : 0); s += QUAD[b]; }
      else { const B = [[0, 0, 0x01], [0, 1, 0x02], [0, 2, 0x04], [1, 0, 0x08], [1, 1, 0x10], [1, 2, 0x20], [0, 3, 0x40], [1, 3, 0x80]]; let bits = 0; for (const [dx, dy, bit] of B) if (on(q * 2 + dx, r * 4 + dy)) bits |= bit; s += bits ? String.fromCharCode(0x2800 + bits) : ' '; }
      lv.push(1);
    }
    lines.push(s); levels.push(lv);
  }
  return { lines, levels };
}

// ---------- shots ----------
function makeS(shot) {
  const S = { key: shot.key, t0: shot.t0, t1: shot.t1, dur: shot.t1 - shot.t0, line: shot.line, index: shot.index, format: FORMAT, wide: WIDE, W, H, updaters: [] };
  S.at = (word, n = 1) => { let seen = 0; const w = shot.line.words.find((x) => norm(x.w) === norm(word) && ++seen === n); if (!w) { console.warn(`S.at: "${word}" not in line ${shot.line.id}`); return 0; } return Math.max(0, w.t0 - shot.t0); };
  S.word = S.at;
  S.tt = (v, d = 0) => (typeof v === 'string' ? S.at(v) : v ?? d);
  S.every = (fn) => { S.updaters.push(fn); return S; };
  install(S, G, P, { piece: PIECE, idBase: shot.index * 10000, asciiArt });
  return S;
}
function defaultScene(S) { S.print(['no scene for this line'], { row: 2, color: 'dim' }); }
let CUR = null;
const shotAt = (t) => { let i = SHOTS.length - 1; while (i > 0 && SHOTS[i].t0 > t) i--; return SHOTS[i]; };
function build(shot) {
  if (CUR && CUR.shot === shot) return CUR;
  const S = makeS(shot), fn = TERM.scenes[shot.key];
  if (!fn) console.warn(`no scene for "${shot.key}", using a default`);
  (fn || defaultScene)(S);
  S.dy = 0;
  if ((S.valignMode ?? PIECE.valign ?? 'middle') === 'middle') S.dy = centreRows(S);
  CUR = { shot, S };
  return CUR;
}
// vertical centring: move the shot's content (its rows over the shot) so the block sits a little above the middle of the stage
function centreRows(S) {
  let r0 = Infinity, r1 = -Infinity;
  for (const f of [0.3, 0.65, 0.97]) {
    fillBuffer(S, f * S.dur, true, 0);
    for (const [id, b] of BUF.boxes) { const e = S.els.find((x) => x.id === id); if (e && e.free) continue; r0 = Math.min(r0, b[1]); r1 = Math.max(r1, b[3]); }
    for (const [el] of pxEls(S, f * S.dur)) { if (!el.box || el.free) continue; const b = el.box(f * S.dur); r0 = Math.min(r0, Math.floor((b[1] - G.oy) / G.chh)); r1 = Math.max(r1, Math.ceil((b[3] - G.oy) / G.chh) - 1); }
  }
  if (!isFinite(r0)) return 0;
  const h = r1 - r0 + 1, top = G.stage0 + Math.floor(Math.max(0, G.stageRows - h) * (PIECE.valignAt ?? 0.42));
  return Math.max(G.stage0 - r0, Math.min(G.stage1 - r1, top - r0));
}

// camera: zoom z around a focus point (px); default a slow 2.5% push on the middle of the stage
function camAt(S, lt) {
  const stageF = [W / 2, (G.y(G.stage0) + G.y(G.stage1 + 1)) / 2];
  const fpx = (f) => (Array.isArray(f) ? [G.x(f[0] === 'center' ? G.cols / 2 : f[0]), G.y(G.stage0 + f[1]) + G.chh / 2] : stageF);
  const keys = S.camKeys || [[0, { z: 1 }], [S.dur, { z: PIECE.drift ?? 1.025 }]];
  let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= lt) i++;
  const [ta, va] = keys[i], [tb, vb] = keys[Math.min(i + 1, keys.length - 1)];
  const k = tb > ta ? (EASE[S.camEase || 'inOut'] || EASE.inOut)((lt - ta) / (tb - ta)) : 0;
  const fa = fpx(va.f), fb = fpx(vb.f ?? va.f);
  return { z: lerp(va.z ?? 1, vb.z ?? va.z ?? 1, k), fx: lerp(fa[0], fb[0], k), fy: lerp(fa[1], fb[1], k) };
}
// frame the cells for time t into BUF (track = record boxes/conflicts for the check)
function fillBuffer(S, lt, track, dy = S.dy ?? 0) {
  BUF.clear(); BUF.track = !!track; BUF.dy = dy;
  for (const f of S.updaters) f(lt);
  const order = [...S.els.filter((e) => e.under), ...S.els.filter((e) => !e.under)];
  for (const el of order) {
    if (lt < el.t0 - 1e-6) continue;
    let fade = 1;
    if (lt >= el.t1) { if (lt >= el.t1 + el.fade) continue; fade = 1 - (lt - el.t1) / el.fade; }
    BUF.cur = el;
    if (fade < 1) { const put = BUF.put; BUF.put = (c, r, s, st = {}) => put(c, r, s, { ...st, a: (st.a ?? 1) * fade * 0.6 }); try { el.draw(BUF, lt); } finally { BUF.put = put; } }
    else el.draw(BUF, lt);
  }
  BUF.cur = null;
}
// elements that paint in pixels (dot-matrix banners, big counters), with their fade-out alpha
function pxEls(S, lt) {
  const out = [];
  for (const el of S.els) { if (!el.px || lt < el.t0 - 1e-6) continue; if (lt >= el.t1) { if (lt < el.t1 + el.fade) out.push([el, (1 - (lt - el.t1) / el.fade) * 0.6]); continue; } out.push([el, 1]); }
  return out;
}
function fxAt(S, lt, t) {
  const u = { glitch: 0, roll: 0, flash: 0 };
  if (S.index > 0) {
    if (S.cutKind === 'flash') { u.flash += 0.22 * Math.exp(-lt / 0.035); u.roll += lt < 0.07 ? 0.004 * (1 - lt / 0.07) : 0; }
    else if (S.cutKind === 'glitch') u.glitch = Math.max(u.glitch, lt < 0.14 ? 1 - lt / 0.14 : 0);
    else if (S.cutKind === 'roll') u.roll += lt < 0.3 ? 0.35 * (1 - EASE.out(lt / 0.3)) : 0;
  }
  for (const f of S.fx) {
    const d = lt - f.t; if (d < 0 || d > f.dur + 0.2) continue;
    if (f.kind === 'glitch') u.glitch = Math.max(u.glitch, d < f.dur ? 0.6 + 0.4 * Math.sin(d * 90) ** 2 : 0);
    if (f.kind === 'flash') u.flash += (f.amt ?? 1) * 0.7 * Math.exp(-d / 0.05);
    if (f.kind === 'roll') u.roll += d < f.dur ? 0.4 * (1 - EASE.out(d / f.dur)) : 0;
  }
  let power = 1;
  if (PIECE.boot !== false && t < 0.4) power = t / 0.4;
  if (PIECE.off !== false && t > DURATION - 0.5) power = Math.max(0, (DURATION - t) / 0.5);
  return { ...u, power };
}
function renderFrame(t) {
  t = clamp(t, 0, DURATION - 1e-4);
  const { shot, S } = build(shotAt(t)); const lt = t - shot.t0, frame = Math.round(t * FPS);
  fillBuffer(S, lt, false);
  // glass: screen black + a soft phosphor haze in the middle
  gx.setTransform(1, 0, 0, 1, 0, 0); gx.globalAlpha = 1; gx.filter = 'none'; gx.globalCompositeOperation = 'source-over';
  gx.fillStyle = P.bg; gx.fillRect(0, 0, W, H);
  const hz = gx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.45, Math.hypot(W, H) * 0.55); hz.addColorStop(0, util.rgba(P.glow, PIECE.haze ?? 0.3)); hz.addColorStop(1, util.rgba(P.glow, 0)); gx.fillStyle = hz; gx.fillRect(0, 0, W, H);
  // the cells are painted 1:1 on their own canvas (box lines and blocks snap to whole pixels), then the camera zooms it
  const cam = camAt(S, lt);
  gcx.setTransform(1, 0, 0, 1, 0, 0); gcx.globalAlpha = 1; gcx.clearRect(0, 0, W, H);
  drawGrid(gcx, G, BUF, P, lt, FONT);
  for (const [el, fade] of pxEls(S, lt)) { gcx.save(); gcx.translate(0, (S.dy || 0) * G.chh); try { el.px(gcx, lt, fade); } catch (e) { console.warn('px', el.name, e.message); } gcx.restore(); }
  gx.save(); gx.translate(cam.fx, cam.fy); gx.scale(cam.z, cam.z); gx.translate(-cam.fx, -cam.fy); gx.drawImage(gridC, 0, 0); gx.restore();
  HUD.status(gx, S, t);
  HUD.captions(gx, t, CHUNKS, S.capOpts);
  if (!CRT) { ctx2d.drawImage(glass, 0, 0); return true; }
  bax.filter = 'blur(2px) brightness(1.15)'; bax.clearRect(0, 0, bloomA.width, bloomA.height); bax.drawImage(glass, 0, 0, bloomA.width, bloomA.height);
  bbx.filter = 'blur(3px) brightness(1.2)'; bbx.clearRect(0, 0, bloomB.width, bloomB.height); bbx.drawImage(glass, 0, 0, bloomB.width, bloomB.height);
  const fx = fxAt(S, lt, t), O = CRTO, tint = rgb(P.fg).map((v) => v / 255);
  const flick = 1 + 0.01 * Math.sin(frame * 1.91) + 0.006 * util.noise1(frame * 0.37, 'flk');
  CRT.draw(glass, bloomA, bloomB, { uFrame: frame, uTime: t, uCurve: O.curve, uScan: O.scan, uScanN: H / O.scanPx, uVig: O.vignette, uBA: O.bloomA, uBB: O.bloomB, uNoise: O.noise, uGlitch: fx.glitch, uRoll: fx.roll, uFlash: fx.flash, uChroma: O.chroma, uCorner: O.corner, uPower: fx.power, uRefl: O.reflect, uFlick: flick, uBezelK: O.margin, uBezel: rgb(P.bezel).map((v) => v / 255), uTint: tint });
  return true;
}
window.renderFrame = renderFrame;

// ---------- check support ----------
// text boxes (px) at time t: captions, status bar, and one box per element (its written cells, through the camera),
// plus cell conflicts (two elements writing the same cell) and elements that ran off the grid
window.textBoxes = (t) => {
  t = clamp(t, 0, DURATION - 1e-4);
  const { shot, S } = build(shotAt(t)); const lt = t - shot.t0;
  fillBuffer(S, lt, true);
  const cam = camAt(S, lt), tp = (px, py) => [cam.fx + (px - cam.fx) * cam.z, cam.fy + (py - cam.fy) * cam.z];
  const names = new Map(S.els.map((e) => [e.id, e])), boxes = [];
  for (const [id, b] of BUF.boxes) { const e = names.get(id); if (!e || e.under) continue; const a = tp(G.x(b[0]), G.y(b[1])), z = tp(G.x(b[2] + 1), G.y(b[3] + 1)); boxes.push({ kind: e.kind, text: e.name, x: a[0], y: a[1], w: z[0] - a[0], h: z[1] - a[1] }); }
  for (const [el] of pxEls(S, lt)) { if (!el.box) continue; const b0 = el.box(lt), sh = (S.dy || 0) * G.chh, b = [b0[0], b0[1] + sh, b0[2], b0[3] + sh], a = tp(b[0], b[1]), z = tp(b[2], b[3]); boxes.push({ kind: el.kind, text: el.name, x: a[0], y: a[1], w: z[0] - a[0], h: z[1] - a[1], px: true }); }
  const cap = HUD.capBox(t, CHUNKS, S.capOpts); if (cap) boxes.push(cap);
  const conflicts = [...new Set(BUF.conflicts.map(([a, b, c, r]) => `${names.get(a)?.name} and ${names.get(b)?.name} write the same cell (col ${c}, row ${r - G.stage0})`))];
  // elements must stay on the stage rows (below them sit the captions)
  const below = [];
  for (const [id, b] of BUF.boxes) { const e = names.get(id); if (e && !e.free && b[3] > G.stage1) below.push(`${e.kind} "${e.name}" runs below the stage (row ${b[3] - G.stage0}, last stage row ${G.stage1 - G.stage0})`); }
  for (const [el] of pxEls(S, lt)) { if (!el.box || el.free) continue; const bb = el.box(lt); if (bb[3] + (S.dy || 0) * G.chh > G.y(G.stage1 + 1) + 2) below.push(`${el.kind} "${el.name}" runs below the stage`); }
  return { boxes, conflicts, over: [...BUF.over], below, shot: shot.key };
};
window.renderAudioWav = async () => {
  const events = [];
  for (const sh of SHOTS) {
    const S = makeS(sh); const fn = TERM.scenes[sh.key]; try { (fn || defaultScene)(S); } catch (e) { console.warn('audio build', sh.key, e.message); continue; }
    if (S.index > 0 && S.cutKind === 'glitch') events.push({ type: 'glitch', t: sh.t0, dur: 0.14 });
    for (const ev of S.sfxList) { const tg = sh.t0 + ev.t; if (ev.t >= -1e-6 && tg < sh.t1 + 0.02) events.push({ ...ev, t: tg }); }
  }
  CUR = null;
  if (PIECE.boot !== false) events.push({ type: 'boot', t: 0 });
  if (PIECE.off !== false) events.push({ type: 'off', t: Math.max(0, DURATION - 0.5) });
  return renderScore(DURATION, PIECE.music || {}, events);
};
window.captionsSrt = () => srtFromVoice(VOICE);
window.GRID = { cols: G.cols, rows: G.rows, cw: G.cw, chh: G.chh, fontPx: G.fontPx, stage0: G.stage0, stage1: G.stage1, stageRows: G.stageRows, colL: G.colL, colR: G.colR, colRLow: G.colRLow, capY: G.capY, status: G.status, adv: FM.adv, cap: FM.cap };
window.TIMELINE = { fps: FPS, frames: FRAMES, width: W, height: H, duration: DURATION, shots: SHOTS.map((s) => ({ key: s.key, t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), hasScene: !!TERM.scenes[s.key] })), estimated: !!VOICE.estimated, chunks: CHUNKS.length, crt: !!CRT };
if (!QS.has('export')) {
  if (QS.has('t')) renderFrame(parseFloat(QS.get('t')));
  else { const start = performance.now(); const tick = () => { renderFrame(((performance.now() - start) / 1000) % DURATION); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
}
window.READY = true;

// terminal-news term: the character grid, the colour presets and every on-screen element.
// A shot's scene function adds ELEMENTS (typed commands, printed output, block-letter banners, panels, bar charts,
// counters, sparklines, braille plots, ASCII pictures, progress bars, tables, alerts, callouts). Each frame the runtime
// clears a cell buffer, lets every live element write its cells (char, colour, background, alpha, birth time), then
// drawGrid() paints the cells onto the glass canvas. Fresh cells flash white-hot for a moment like real phosphor.
// Positions are cells: `col` counts from the left edge of the grid ('center' centres the block), `row` counts from the
// first STAGE row (the rows between the status bar and the captions), so the same scene works in 9:16 and 16:9.
import { clamp, lerp, EASE, RNG, bright, rgba } from './util.js';
import { bannerRows, bannerWidth, isSpecial, drawSpecial, asciiFromCanvas, brailleCanvas, sparkline, hbar } from './glyphs.js';

// ---------- colour presets ----------
// fg = the phosphor, dim = secondary text, hi = white-hot highlights, accent/ok/warn/err/info = semantic colours
// (mono presets keep them in the same hue so the screen stays one colour, like a real monochrome tube)
export const PALETTES = {
  green: { bg: '#020704', glow: '#0a2615', fg: '#3dff88', dim: '#1f9a50', hi: '#d8ffe6', accent: '#9effc6', ok: '#3dff88', warn: '#e9ff86', err: '#ffffff', info: '#9effc6', mag: '#c4ffd9', bezel: '#0b0c0b' },
  amber: { bg: '#070402', glow: '#2b1806', fg: '#ffb43c', dim: '#a96a17', hi: '#ffe8bd', accent: '#ffd47d', ok: '#ffb43c', warn: '#fff1d6', err: '#ffffff', info: '#ffd47d', mag: '#ffd9a0', bezel: '#0d0c0b' },
  ice: { bg: '#02050a', glow: '#0c1a2c', fg: '#bfe1ff', dim: '#5b7fa8', hi: '#ffffff', accent: '#7fd8ff', ok: '#9cf6c6', warn: '#ffe38c', err: '#ff8f8f', info: '#7fd8ff', mag: '#d6b8ff', bezel: '#0b0c0e' },
  ansi: { bg: '#04060a', glow: '#0c1524', fg: '#d9e5f2', dim: '#62758b', hi: '#ffffff', accent: '#46d5ff', ok: '#52f08e', warn: '#ffd04c', err: '#ff6159', info: '#46d5ff', mag: '#ff72c9', bezel: '#0b0c0f' },
};
export const BOX = {
  light: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│', lt: '├', rt: '┤', tt: '┬', bt: '┴', x: '┼' },
  heavy: { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃', lt: '┣', rt: '┫', tt: '┳', bt: '┻', x: '╋' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║', lt: '╠', rt: '╣', tt: '╦', bt: '╩', x: '╬' },
  round: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│', lt: '├', rt: '┤', tt: '┬', bt: '┴', x: '┼' },
};

// ---------- grid metrics ----------
// fm = the terminal font's metrics at 1 px: { adv, cap } (advance width and cap height as fractions of the size)
export function makeGrid(W, H, PIECE, fm) {
  const wide = W > H, g = { ...((wide ? PIECE.gridWide : PIECE.grid) || {}) };
  const cols = g.cols ?? (wide ? 56 : 26);
  const cw = Math.floor((W * (g.width ?? (wide ? 0.9 : 0.92))) / cols);
  const fontPx = Math.floor(cw / fm.adv);
  const chh = Math.round(fontPx * (g.line ?? 0.82));
  const rows = Math.floor((H * 0.965) / chh);
  const ox = Math.round((W - cols * cw) / 2), oy = Math.round((H - rows * chh) / 2);
  const rowTop = (y) => Math.max(0, Math.ceil((y - oy) / chh)); // first row whose top is at or below y
  const rowBottom = (y) => Math.floor((y - oy) / chh) - 1; // last row whose bottom is at or above y
  const status = rowTop(H * (g.statusY ?? (wide ? 0.055 : 0.078)));
  const stage0 = status + (g.stageGap ?? 2), stage1 = rowBottom(H * (g.stageEnd ?? (wide ? 0.8 : 0.635)));
  // usable columns: inside the text safe zone (9:16: x 0.05-0.95, and left of 0.86 W in the lower half)
  const mX = wide ? 0.075 : 0.055, safeL = Math.max(0, Math.ceil((W * mX - ox) / cw)), safeR = Math.min(cols - 1, Math.floor((W * (1 - mX) - ox) / cw) - 1);
  // 16:9: left-aligned text starts at the left edge of a centred page (g.page columns wide), not at the frame edge
  const page = Math.min(safeR - safeL + 1, g.page ?? (wide ? 42 : 99)), colL = Math.max(safeL, Math.floor((cols - page) / 2)), colR = Math.min(safeR, colL + page - 1);
  const colRLow = wide ? colR : Math.min(cols - 1, Math.floor((W * 0.855 - ox) / cw) - 1);
  return {
    W, H, wide, cols, rows, cw, chh, fontPx, ox, oy, status, stage0, stage1, stageRows: stage1 - stage0 + 1,
    colL, colR, colRLow, stageCols: colR - colL + 1, mid: Math.floor(cols / 2),
    capY: H * (g.capY ?? (wide ? 0.885 : 0.7)), capPx: Math.round(fontPx * (g.capScale ?? 1.0)),
    baseline: Math.round((chh + fm.cap * fontPx) / 2), adv: fm.adv, cap: fm.cap,
    x: (c) => ox + c * cw, y: (r) => oy + r * chh,
  };
}

// word wrap to a width in cells (words longer than the width are cut)
export function wrapText(str, width) {
  const out = []; let cur = '';
  for (const word of String(str).split(/\s+/).filter(Boolean)) {
    let wd = word;
    while (Array.from(wd).length > width) { if (cur) { out.push(cur); cur = ''; } out.push(Array.from(wd).slice(0, width).join('')); wd = Array.from(wd).slice(width).join(''); }
    if (!cur) cur = wd; else if (Array.from(cur).length + 1 + Array.from(wd).length <= width) cur += ' ' + wd; else { out.push(cur); cur = wd; }
  }
  if (cur || !out.length) out.push(cur);
  return out;
}

// ---------- the per-frame cell buffer ----------
export function makeBuffer(G) {
  const N = G.cols * G.rows;
  const B = { ch: new Array(N).fill(''), fg: new Array(N).fill(null), bg: new Array(N).fill(null), a: new Float32Array(N), born: new Float32Array(N), heat: new Float32Array(N), bga: new Float32Array(N), owner: new Int32Array(N).fill(-1), under: new Uint8Array(N) };
  B.cur = null; B.track = false; B.boxes = new Map(); B.conflicts = []; B.over = new Set();
  B.clear = () => { B.ch.fill(''); B.fg.fill(null); B.bg.fill(null); B.a.fill(0); B.born.fill(-99); B.heat.fill(0); B.bga.fill(0); B.owner.fill(-1); B.under.fill(0); B.boxes.clear(); B.conflicts.length = 0; B.over.clear(); };
  // put(col, row, text, { fg, bg, a, born, heat, solid }) with absolute grid col/row. Spaces are transparent unless
  // `bg` or `solid` is set. Cells outside the grid are dropped and reported by the check (text running off the screen).
  B.put = (c, r, str, st = {}) => {
    const el = B.cur, chars = Array.from(String(str)); c = Math.round(c); r = Math.round(r) + (B.dy || 0);
    const a = st.a ?? 1; if (a <= 0.004) return;
    for (let i = 0; i < chars.length; i++) {
      const x = c + i, ch = chars[i], blank = ch === ' ' || ch === '\u2800';
      if (blank && !st.bg && !st.solid) continue;
      if (x < 0 || x >= G.cols || r < 0 || r >= G.rows) { if (el && !blank) B.over.add(el.name); continue; }
      const k = r * G.cols + x;
      if (B.track && el && !el.under && !blank && B.owner[k] >= 0 && B.owner[k] !== el.id && !B.under[k] && B.ch[k] && B.ch[k] !== ' ') B.conflicts.push([B.owner[k], el.id, x, r]);
      if (!blank || st.solid) { B.ch[k] = blank ? '' : ch; B.fg[k] = st.fg ?? null; B.a[k] = a; B.born[k] = st.born ?? -99; B.heat[k] = st.heat ?? 1; }
      if (st.bg) { B.bg[k] = st.bg; B.bga[k] = st.bga ?? a; }
      if (el) { B.owner[k] = el.id; B.under[k] = el.under ? 1 : 0; if (B.track && !blank) { const b = B.boxes.get(el.id); if (!b) B.boxes.set(el.id, [x, r, x, r]); else { if (x < b[0]) b[0] = x; if (r < b[1]) b[1] = r; if (x > b[2]) b[2] = x; if (r > b[3]) b[3] = r; } } }
    }
  };
  return B;
}

// ---------- painting the cells ----------
const brightCache = new Map();
const hot = (c, k) => { const q = Math.round(k * 20) / 20, key = c + '|' + q; let v = brightCache.get(key); if (!v) { v = bright(c, q); brightCache.set(key, v); } return v; };
export function drawGrid(x, G, B, P, t, font) {
  const { cols, rows, cw, chh } = G;
  // backgrounds (inverse video, bars)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = r * cols + c; if (!B.bg[k]) continue;
    x.globalAlpha = B.bga[k]; x.fillStyle = P[B.bg[k]] || B.bg[k];
    const x0 = Math.round(G.x(c)), y0 = Math.round(G.y(r)); x.fillRect(x0, y0, Math.round(G.x(c + 1)) - x0, Math.round(G.y(r + 1)) - y0);
  }
  x.font = font; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  let lastFill = null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = r * cols + c, ch = B.ch[k]; if (!ch) continue;
    const base = P[B.fg[k]] || B.fg[k] || P.fg, age = t - B.born[k];
    const flash = age >= 0 && age < 0.4 ? B.heat[k] * Math.exp(-age / 0.075) : 0;
    const col = flash > 0.02 ? hot(base, 1 + flash) : base;
    x.globalAlpha = B.a[k];
    const px = G.x(c), py = G.y(r);
    if (isSpecial(ch)) { drawSpecial(x, ch, px, py, cw, chh, col, { alpha: B.a[k] }); lastFill = null; continue; }
    if (col !== lastFill) { x.fillStyle = col; lastFill = col; }
    x.fillText(ch, px, py + G.baseline);
  }
  x.globalAlpha = 1;
}

// ---------- elements ----------
// install(S, G, P, ctx): adds the element API to a shot. Times are seconds into the shot or spoken words (S.at).
export function install(S, G, P, env) {
  let nextId = env.idBase;
  S.els = []; S.sfxList = []; S.fx = []; S.statusOpts = null; S.capOpts = {}; S.camKeys = null; S.cutKind = env.piece.cut ?? 'flash';
  const tt = (v, d = 0) => (typeof v === 'string' ? S.at(v) : v ?? d);
  const col = (c, w = 0) => (c === 'center' || c == null ? Math.floor((G.cols - w) / 2) : c === 'left' ? G.colL : c === 'right' ? G.colR - w + 1 : c < 0 ? G.colR + c - w + 2 : c);
  const row = (r, o = {}) => (o.abs ? r : G.stage0 + (r ?? 0));
  const add = (el) => { el.id = nextId++; el.name = el.name || `${el.kind}${S.els.length}`; el.t1 = el.t1 ?? 1e9; el.fade = el.fade ?? 0.1; S.els.push(el); return el; };
  S.sfx = (type, at, o = {}) => { const t = tt(at, 0); S.sfxList.push({ ...o, type, t }); return S; };
  S.col = col; S.row = row; S.G = G; S.P = P;
  S.color = (name) => P[name] || name;

  // plain text, shown at `at` (one string or a list of lines)
  S.text = (str, o = {}) => {
    const lines = Array.isArray(str) ? str : [str], w = Math.max(...lines.map((l) => Array.from(String(typeof l === 'object' ? l.text : l)).length)), t0 = tt(o.at, 0);
    const c0 = col(o.col, w), r0 = row(o.row, o);
    return add({ kind: 'text', name: o.name, t0, t1: o.until != null ? tt(o.until) : undefined, under: !!o.under, draw(B, t) {
      lines.forEach((L, i) => { const s = typeof L === 'object' ? L : { text: L }; const cc = o.align === 'center' ? col('center', Array.from(String(s.text)).length) : c0; B.put(cc, r0 + i * (o.gap ?? 1), s.text, { fg: s.color || o.color || 'fg', bg: s.bg || (o.inv || s.inv ? s.color || o.color || 'fg' : o.bg), born: t0, heat: o.heat ?? 0.7, a: o.a ?? 1 }); if (o.inv || s.inv) B.put(cc, r0 + i * (o.gap ?? 1), s.text, { fg: 'bg', born: t0, heat: 0 }); });
    } });
  };

  // the widest line that fits from column c0 on rows r0..r0+n (9:16 rows in the lower half stop left of the Shorts buttons)
  const rightCol = (r) => (!G.wide && G.y(r + 1) > G.H * 0.45 ? G.colRLow : G.colR);
  const roomFrom = (c0, r0, n = 3) => Math.min(...Array.from({ length: n + 1 }, (_, i) => rightCol(r0 + i))) - c0 + 1;
  // the widest block that can sit centred on rows r0..r0+n-1 and stay inside the safe columns (capped at want)
  const fitW = (r0, n = 1, want = 99) => { let w = Math.min(want, G.cols); const rc = Math.min(...Array.from({ length: Math.max(1, n) }, (_, i) => rightCol(r0 + i))); while (w > 3 && (Math.floor((G.cols - w) / 2) < G.colL || Math.floor((G.cols - w) / 2) + w - 1 > rc)) w--; return w; };
  S.fitW = (row0 = 0, n = 1, want = 99) => fitW(row(row0), n, want);
  S.wrap = wrapText;

  // a typed command: the prompt appears at `at`, then the text types out (keys sound), Enter at the end. Long text
  // wraps under itself (width = o.width or the room left on the stage). Returns the element; .end = time after Enter,
  // .rows = how many rows it used.
  S.type = (str, o = {}) => {
    const t0 = tt(o.at, 0), prompt = o.prompt ?? '> ', pl = Array.from(prompt).length, cps = o.cps ?? 17, R = RNG('type', S.key, str, t0);
    const r0 = row(o.row, o), cStart = o.col == null && !o.center ? G.colL : null;
    const width0 = o.width ?? (cStart != null ? roomFrom(cStart, r0) - pl - 1 : fitW(r0, 3) - pl - 1);
    const lines = wrapText(String(str), Math.max(4, width0)), wmax = Math.max(...lines.map((l) => Array.from(l).length));
    const c0 = cStart != null ? cStart : col(o.center ? 'center' : o.col, pl + wmax + 1);
    const cells = []; lines.forEach((L, li) => Array.from(L).forEach((ch, i) => cells.push({ ch, li, i })));
    const times = []; let tc = t0 + (o.delay ?? 0.22);
    for (let i = 0; i < cells.length; i++) { times.push(tc); const ch = cells[i].ch, wrapNext = cells[i + 1] && cells[i + 1].li !== cells[i].li; tc += (1 / cps) * (0.7 + 0.6 * R.f()) * (ch === ' ' || wrapNext ? 1.35 : /[.,:;!?]/.test(ch) ? 1.6 : 1); }
    const doneT = tc + 0.08, endT = o.enter === false ? doneT : doneT + 0.14;
    cells.forEach((c, i) => S.sfx(c.ch === ' ' ? 'space' : 'key', times[i], { i }));
    if (o.enter !== false) S.sfx('enter', doneT + 0.06);
    const fg = o.color || 'hi';
    const el = add({ kind: 'type', name: o.name || `type "${String(str).slice(0, 18)}"`, t0, t1: o.until != null ? tt(o.until) : undefined, end: endT, rows: lines.length, draw(B, t) {
      B.put(c0, r0, prompt, { fg: o.promptColor || 'dim', born: t0, heat: 0.4 });
      let n = 0; while (n < cells.length && t >= times[n]) n++;
      for (let i = 0; i < n; i++) { const c = cells[i]; B.put(c0 + pl + c.i, r0 + c.li, c.ch, { fg, born: times[i], heat: 1 }); }
      const typing = t < doneT && n > 0;
      const showCur = o.cursor !== false && (t < endT || o.keepCursor) && (typing || Math.floor((t - t0) * 2.2) % 2 === 0);
      if (showCur) { const last = n ? cells[n - 1] : null, cc = last ? c0 + pl + last.i + 1 : c0 + pl, cr = last ? r0 + last.li : r0; B.put(cc, cr, '\u2588', { fg, a: 0.9 }); }
    } });
    return el;
  };

  // printed output: lines appear one after another (teletype rattle), or type out at cps when cps > 0
  S.print = (lines, o = {}) => {
    const r0 = row(o.row, o), cStart = o.col == null && !o.center && o.align !== 'center' ? G.colL : null;
    const width0 = o.width ?? (cStart != null ? roomFrom(cStart, r0, 6) : fitW(r0, 6));
    const L = [];
    for (const l0 of Array.isArray(lines) ? lines : [lines]) { const l = typeof l0 === 'object' ? l0 : { text: String(l0) }; const parts = o.wrap === false ? [l.text] : wrapText(l.text, Math.max(4, width0)); parts.forEach((p) => L.push({ ...l, text: p })); }
    const t0 = tt(o.at, 0), gap = o.gap ?? 0.09, cps = o.cps ?? 0, w = Math.max(...L.map((l) => Array.from(l.text).length));
    const c0 = cStart != null ? cStart : col(o.center ? 'center' : o.col, w);
    const starts = []; let tc = t0; for (const l of L) { starts.push(tc); tc += cps > 0 ? Array.from(l.text).length / cps + gap : gap; }
    if (o.sound !== false) starts.forEach((s, i) => { if (L[i].text.trim()) S.sfx('print', s, { dur: cps > 0 ? Math.min(0.6, Array.from(L[i].text).length / cps) : 0.07 + 0.004 * L[i].text.length }); });
    return add({ kind: 'print', name: o.name || `print "${L[0]?.text.slice(0, 18)}"`, t0, end: tc, rows: L.length, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      L.forEach((l, i) => {
        if (t < starts[i]) return;
        const chars = Array.from(l.text), n = cps > 0 ? Math.min(chars.length, Math.floor((t - starts[i]) * cps) + 1) : chars.length;
        const cc = o.align === 'center' || l.center ? col('center', chars.length) : c0, fg = l.color || o.color || 'fg';
        const st = { fg, born: starts[i], heat: o.heat ?? 0.65, bg: l.inv || o.inv ? fg : l.bg };
        B.put(cc, r0 + i * (o.lineGap ?? 1), chars.slice(0, n).join(''), st);
        if (l.inv || o.inv) B.put(cc, r0 + i * (o.lineGap ?? 1), chars.slice(0, n).join(''), { fg: 'bg', heat: 0 });
      });
    } });
  };

  // big dot-matrix banner (glyphs.BLOCK_FONT drawn as square phosphor dots, not grid cells, so the letters keep their
  // shape on the tall terminal cells). size = dot pitch in px (default: fits the stage width, at most 0.8 of a cell);
  // reveal: 'type' (letter by letter) | 'wipe' (left to right) | 'rain' (dots fall into place) | 'instant'
  S.banner = (text, o = {}) => {
    const T = String(text).toUpperCase(), t0 = tt(o.at, 0), rowsB = bannerRows(T, { gap: o.gap ?? 1 }), w = rowsB[0].length, h = rowsB.length;
    const stageW = G.wide ? G.x(G.colR + 1) - G.x(G.colL) : G.W * 0.705, px = o.size ?? Math.min(G.cw * (o.scale ?? 0.8), (stageW * 0.96) / w);
    const bw = w * px, bh = h * px, x0 = o.col == null || o.col === 'center' ? (G.W - bw) / 2 : G.x(col(o.col, 0)), y0 = G.y(row(o.row, o)) + (o.dy ?? 0) * G.chh;
    const reveal = o.reveal || 'type', letters = T.length, dur = o.dur ?? (reveal === 'type' ? Math.min(1.1, 0.12 * letters) : 0.5), fg = o.color || 'hi';
    if (reveal === 'type') for (let i = 0; i < letters; i++) { if (T[i] !== ' ') S.sfx('key', t0 + (dur * i) / letters, { i: i + 7 }); }
    if (reveal === 'wipe' || reveal === 'rain') S.sfx('whoosh', Math.max(0, t0 - 0.05), { dur: dur + 0.1 });
    if (o.thud !== false) S.sfx('thud', t0 + dur);
    const letterAt = []; { let x = 0; for (let i = 0; i < letters; i++) { const lw = bannerWidth(T[i], { gap: 0 }) + (i < letters - 1 ? (o.gap ?? 1) : 0); for (let j = 0; j < lw; j++) letterAt[x + j] = i; x += lw; } }
    const R = RNG('rain', S.key, T, t0), drops = rowsB.map((L) => Array.from(L).map(() => R.f()));
    const gapF = o.dot ?? 0.14, round = o.round ?? 0.3;
    return add({ kind: 'banner', name: o.name || `banner ${T}`, t0, w, h, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined,
      box: () => [x0, y0, x0 + bw, y0 + bh],
      px(x, t, alpha) {
        const k = clamp((t - t0) / Math.max(1e-3, dur)), base = P[fg] || fg, s = px * (1 - gapF), r = s * round;
        for (let j = 0; j < h; j++) { const L = rowsB[j]; for (let i = 0; i < w; i++) {
          if (L[i] === ' ') continue;
          let born = t0 + dur, yy = y0 + j * px;
          if (reveal === 'type') { const li = letterAt[i] ?? 0; if (k < 1 && li >= Math.floor(k * letters + 1e-6)) continue; born = t0 + (dur * li) / letters; }
          else if (reveal === 'wipe') { if (k < 1 && i / w >= k) continue; born = t0 + (i / w) * dur; }
          else if (reveal === 'rain') { const d0 = drops[j][i] * dur * 0.55, kk = EASE.out3(clamp((t - t0 - d0) / (dur * 0.45))); if (kk <= 0) continue; yy = lerp(y0 - bh * 0.9 - drops[j][i] * bh, yy, kk); born = t0 + d0 + dur * 0.45; }
          const age = t - born, hotK = age >= 0 && age < 0.4 ? 0.9 * Math.exp(-age / 0.08) : 0;
          x.globalAlpha = alpha; x.fillStyle = hotK > 0.02 ? bright(base, 1 + hotK) : base;
          const xx = x0 + i * px + (px - s) / 2, y1 = yy + (px - s) / 2;
          if (r > 0.5) { x.beginPath(); x.roundRect(xx, y1, s, s, r); x.fill(); } else x.fillRect(xx, y1, s, s);
        } }
        x.globalAlpha = 1;
      },
      draw() {} });
  };

  // a panel frame with an optional title in the top border; reveal 'trace' draws the border around the box
  S.box = (o = {}) => {
    const t0 = tt(o.at, 0), st = BOX[o.style || 'light'], w = o.w ?? 20, h = o.h ?? 6, c0 = col(o.col ?? 'center', w), r0 = row(o.row, o), dur = o.dur ?? 0.35;
    const per = 2 * (w - 1) + 2 * (h - 1);
    const pts = []; for (let i = 0; i < w; i++) pts.push([i, 0]); for (let j = 1; j < h; j++) pts.push([w - 1, j]); for (let i = w - 2; i >= 0; i--) pts.push([i, h - 1]); for (let j = h - 2; j > 0; j--) pts.push([0, j]);
    const chAt = (i, j) => (i === 0 && j === 0 ? st.tl : i === w - 1 && j === 0 ? st.tr : i === 0 && j === h - 1 ? st.bl : i === w - 1 && j === h - 1 ? st.br : j === 0 || j === h - 1 ? st.h : st.v);
    if ((o.reveal ?? 'trace') === 'trace' && o.sound !== false) S.sfx('print', t0, { dur });
    const el = add({ kind: 'box', name: o.name, t0, under: true, t1: o.until != null ? tt(o.until) : undefined, inner: { col: c0 + 1, row: r0 + 1 - G.stage0, w: w - 2, h: h - 2 }, draw(B, t) {
      const k = (o.reveal ?? 'trace') === 'trace' ? clamp((t - t0) / dur) : 1, n = Math.ceil(k * pts.length);
      if (o.fill) for (let j = 1; j < h - 1; j++) B.put(c0 + 1, r0 + j, ' '.repeat(w - 2), { bg: o.fill, bga: o.fillA ?? 0.12, fg: 'fg' });
      for (let q = 0; q < n; q++) { const [i, j] = pts[q]; B.put(c0 + i, r0 + j, chAt(i, j), { fg: o.color || 'dim', born: t0 + (q / pts.length) * dur, heat: 0.5 }); }
      if (o.title && k > 0.3) { const tl = ` ${o.title} `; B.put(c0 + 2, r0, tl, { fg: o.titleColor || 'hi', born: t0 + dur * 0.3, heat: 0.8, solid: true }); }
    } });
    return el;
  };

  // horizontal bar chart: items [{ label, value, color, text }]; bars grow one after another, values count up
  S.bars = (items, o = {}) => {
    const t0 = tt(o.at, 0), dur = o.dur ?? 0.8, stag = o.stagger ?? 0.22, max = o.max ?? Math.max(...items.map((i) => i.value));
    const labelW = o.labelW ?? Math.max(...items.map((i) => Array.from(i.label).length)) + 1, valueW = o.valueW ?? Math.max(...items.map((i) => (i.text ?? fmtN(i.value, o)).length)) + 1;
    const r0 = row(o.row, o), gap = o.gap ?? 2, width = o.width ?? fitW(r0, (items.length - 1) * gap + 1, G.wide ? 40 : 26), barW = Math.max(3, width - labelW - valueW), c0 = col(o.col ?? 'center', width);
    items.forEach((it, i) => S.sfx('blip', t0 + i * stag, { f: 880 + i * 220 }));
    return add({ kind: 'bars', name: o.name, t0, end: t0 + (items.length - 1) * stag + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      items.forEach((it, i) => {
        const s0 = t0 + i * stag; if (t < s0) return;
        const k = EASE.out3((t - s0) / dur), r = r0 + i * gap, fg = it.color || o.color || 'fg';
        B.put(c0, r, it.label.padEnd(labelW), { fg: o.labelColor || 'dim', born: s0, heat: 0.4 });
        B.put(c0 + labelW, r, hbar((it.value / max) * k, barW), { fg, born: -99 });
        const v = it.text != null ? (k >= 1 ? it.text : fmtN(it.value * k, o)) : fmtN(it.value * k, o);
        B.put(c0 + labelW + barW + 1, r, v, { fg: o.valueColor || 'hi', born: k >= 1 ? s0 + dur : -99, heat: 0.8 });
      });
    } });
  };
  const fmtN = (v, o = {}) => (o.fmt ? o.fmt(v) : (o.decimals ? v.toFixed(o.decimals) : Math.round(v).toLocaleString('en-US')) + (o.suffix || ''));

  // a number that counts up (big: block-letter digits)
  S.counter = (to, o = {}) => {
    const t0 = tt(o.at, 0), dur = o.dur ?? 1.0, from = o.from ?? 0, fmt = (v) => (o.prefix || '') + (o.fmt ? o.fmt(v) : (o.decimals ? v.toFixed(o.decimals) : Math.round(v).toLocaleString('en-US'))) + (o.suffix || '');
    const finalStr = fmt(to), big = !!o.big;
    for (let i = 0; i < 6; i++) S.sfx('blip', t0 + (dur * i) / 6, { f: 1100 + i * 90 });
    if (big && o.thud !== false) S.sfx('thud', t0 + dur);
    if (big) {
      // dot-matrix digits: the width is fixed by the final value so the number doesn't jump around while counting
      const rowsF = bannerRows(finalStr.toUpperCase(), { gap: 1 }), w = rowsF[0].length, h = rowsF.length, stageW = G.wide ? G.x(G.colR + 1) - G.x(G.colL) : G.W * 0.705, px = o.size ?? Math.min(G.cw * (o.scale ?? 0.8), (stageW * 0.96) / w);
      const bw = w * px, x0 = (G.W - bw) / 2, y0 = G.y(row(o.row, o)), fg = o.color || 'hi', s0 = px * 0.86;
      return add({ kind: 'counter', name: o.name || `counter ${finalStr}`, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, box: () => [x0, y0, x0 + bw, y0 + h * px], draw() {},
        px(x, t, alpha) {
          const k = EASE.out3((t - t0) / dur), s = k >= 1 ? finalStr : fmt(from + (to - from) * k), rowsB = bannerRows(s.toUpperCase(), { gap: 1 }), off = (w - rowsB[0].length) * px;
          const age = t - t0 - dur, hk = age >= 0 && age < 0.4 ? 0.9 * Math.exp(-age / 0.08) : 0, base = P[fg] || fg;
          x.globalAlpha = alpha; x.fillStyle = hk > 0.02 ? bright(base, 1 + hk) : base;
          rowsB.forEach((L, j) => { for (let i = 0; i < L.length; i++) if (L[i] !== ' ') { x.beginPath(); x.roundRect(x0 + off + i * px + (px - s0) / 2, y0 + j * px + (px - s0) / 2, s0, s0, s0 * 0.3); x.fill(); } });
          x.globalAlpha = 1;
        } });
    }
    return add({ kind: 'counter', name: o.name, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const k = EASE.out3((t - t0) / dur), v = k >= 1 ? to : from + (to - from) * k, s = k >= 1 ? finalStr : fmt(v);
      const w = Array.from(finalStr).length; B.put(col(o.col ?? 'center', w) + (w - Array.from(s).length), row(o.row, o), s, { fg: o.color || 'hi', bg: o.inv ? o.color || 'hi' : null, born: k >= 1 ? t0 + dur : -99, heat: 0.9 }); if (o.inv) B.put(col(o.col ?? 'center', w) + (w - Array.from(s).length), row(o.row, o), s, { fg: 'bg' });
    } });
  };

  // sparkline (▁▂▃▄▅▆▇█) revealed left to right
  S.spark = (values, o = {}) => {
    const r0 = row(o.row, o), lab = o.label ? o.label + ' ' : '', t0 = tt(o.at, 0), dur = o.dur ?? 0.8, w = o.width ?? Math.min(values.length * 2, fitW(r0, 1) - Array.from(lab).length), s = sparkline(values, w, o);
    const c0 = col(o.col ?? 'center', w + Array.from(lab).length);
    S.sfx('print', t0, { dur });
    return add({ kind: 'spark', name: o.name, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const n = Math.ceil(clamp((t - t0) / dur) * w);
      if (lab) B.put(c0, r0, lab, { fg: o.labelColor || 'dim', born: t0, heat: 0.4 });
      B.put(c0 + Array.from(lab).length, r0, Array.from(s).slice(0, n).join(''), { fg: o.color || 'fg', born: -99 });
    } });
  };

  // braille line chart: values (or fn(x 0..1) -> value), drawn left to right; axis adds a left and bottom rule
  S.plot = (values, o = {}) => {
    const h = o.h ?? 5, t0 = tt(o.at, 0), dur = o.dur ?? 1.1, axis = o.axis !== false, w = o.w ?? fitW(row(o.row, o), h + 1, G.wide ? 36 : 24) - (axis ? 1 : 0);
    const vals = typeof values === 'function' ? Array.from({ length: w * 2 }, (_, i) => values(i / (w * 2 - 1))) : values;
    const c0 = col(o.col ?? 'center', w + (axis ? 1 : 0)), r0 = row(o.row, o);
    S.sfx('print', t0, { dur: dur * 0.8 });
    const steps = 24, frames = [];
    for (let q = 0; q <= steps; q++) { const bc = brailleCanvas(w, h), n = Math.max(2, Math.round((q / steps) * vals.length)); bc.plot(vals.slice(0, n), { min: o.min, max: o.max, x0: 0, x1: ((n - 1) / Math.max(1, vals.length - 1)) * (bc.w - 1) }); frames.push(bc.lines()); }
    return add({ kind: 'plot', name: o.name, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const q = Math.round(clamp((t - t0) / dur) * steps), lines = frames[q];
      if (axis) { for (let j = 0; j < h; j++) B.put(c0, r0 + j, '│', { fg: o.axisColor || 'dim' }); B.put(c0, r0 + h, '└' + '─'.repeat(w), { fg: o.axisColor || 'dim' }); }
      lines.forEach((L, j) => B.put(c0 + (axis ? 1 : 0), r0 + j, L, { fg: o.color || 'hi' }));
    } });
  };

  // ASCII picture: src = draw(ctx, w, h) on a scratch canvas, or the name of an image in piece.json "images"
  // reveal: 'scan' (rows top to bottom) | 'fade' | 'type' (cell by cell, random order) | 'instant'
  S.ascii = (src, o = {}) => {
    const h = o.h ?? 8, t0 = tt(o.at, 0), w = o.w ?? fitW(row(o.row, o), h, 22), dur = o.dur ?? 0.9, reveal = o.reveal || 'scan';
    const art = env.asciiArt(src, w, h, o), c0 = col(o.col ?? 'center', w), r0 = row(o.row, o);
    if (reveal !== 'instant' && o.sound !== false) S.sfx('print', t0, { dur: Math.min(1.2, dur) });
    const R = RNG('ascii', S.key, t0), order = Array.from({ length: w * h }, (_, i) => [R.f(), i]).sort((a, b) => a[0] - b[0]).map((p) => p[1]), rank = new Int32Array(w * h); order.forEach((c, i) => (rank[c] = i));
    return add({ kind: 'ascii', name: o.name, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const k = clamp((t - t0) / dur);
      for (let j = 0; j < h; j++) {
        const L = Array.from(art.lines[j] || '');
        for (let i = 0; i < w; i++) {
          const ch = L[i]; if (!ch || ch === ' ') continue;
          let a = o.levels === false ? 1 : 0.35 + 0.65 * (art.levels[j]?.[i] ?? 1);
          if (reveal === 'scan' && j / h >= k) continue;
          if (reveal === 'type' && rank[j * w + i] / (w * h) >= k) continue;
          if (reveal === 'fade') a *= k;
          B.put(c0 + i, r0 + j, ch, { fg: o.color || 'fg', a, born: reveal === 'scan' ? t0 + (j / h) * dur : -99, heat: 0.6 });
        }
      }
    } });
  };

  // [██████░░░░] 64%  (blips every 10%), then the done label
  S.progress = (o = {}) => {
    const lab = o.label ? o.label : '', t0 = tt(o.at, 0), dur = o.dur ?? 1.2, width = o.width ?? Math.min(G.wide ? 30 : 20, fitW(row(o.row, o) + (lab ? 1 : 0), 1) - 7), done = o.done ?? '';
    const total = width + 2 + 5, c0 = col(o.col ?? 'center', Math.max(total, Array.from(lab).length)), r0 = row(o.row, o);
    for (let i = 1; i <= 10; i++) S.sfx('blip', t0 + (dur * i) / 10, { f: 700 + i * 70 });
    return add({ kind: 'progress', name: o.name, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const k = clamp((t - t0) / dur), kk = o.ease === false ? k : EASE.inOut(k);
      if (lab) B.put(c0, r0, lab, { fg: o.labelColor || 'dim', born: t0, heat: 0.5 });
      const rr = r0 + (lab ? 1 : 0); B.put(c0, rr, '[', { fg: 'dim' }); B.put(c0 + 1, rr, hbar(kk, width).replace(/ /g, '░'), { fg: o.color || 'fg' }); B.put(c0 + width + 1, rr, ']', { fg: 'dim' });
      B.put(c0 + width + 3, rr, (k >= 1 && done ? done : `${Math.round(kk * 100)}%`).padStart(4), { fg: 'hi', born: k >= 1 ? t0 + dur : -99, heat: 0.8 });
    } });
  };

  // a box-drawn table, rows printed one by one: rows = [[cell, cell], ...]; first row = header unless header: false
  S.table = (rowsT, o = {}) => {
    const t0 = tt(o.at, 0), gap = o.gap ?? 0.1, st = BOX[o.style || 'light'], ncol = Math.max(...rowsT.map((r) => r.length));
    const widths = o.widths || Array.from({ length: ncol }, (_, j) => Math.max(...rowsT.map((r) => Array.from(String(r[j] ?? '')).length)) + 2);
    const line = (l, m, r) => l + widths.map((w) => st.h.repeat(w)).join(m) + r, fmtRow = (r) => st.v + widths.map((w, j) => (' ' + String(r[j] ?? '')).padEnd(w)).join(st.v) + st.v;
    const header = o.header !== false, out = [{ text: line(st.tl, st.tt, st.tr), c: o.ruleColor || 'dim' }];
    rowsT.forEach((r, i) => { out.push({ text: fmtRow(r), c: header && i === 0 ? o.headColor || 'hi' : o.color || 'fg', row: i }); if (header && i === 0) out.push({ text: line(st.lt, st.x, st.rt), c: o.ruleColor || 'dim' }); });
    out.push({ text: line(st.bl, st.bt, st.br), c: o.ruleColor || 'dim' });
    const w = Array.from(out[0].text).length, c0 = col(o.col ?? 'center', w), r0 = row(o.row, o);
    out.forEach((l, i) => S.sfx('print', t0 + i * gap, { dur: 0.08 }));
    return add({ kind: 'table', name: o.name, t0, end: t0 + out.length * gap, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      out.forEach((l, i) => { const s = t0 + i * gap; if (t < s) return; B.put(c0, r0 + i, l.text, { fg: /[│┃║]/.test(Array.from(l.text)[0]) ? l.c : l.c, born: s, heat: 0.5 }); if (/^[│┃║]/.test(l.text)) { Array.from(l.text).forEach((ch, x) => { if (/[│┃║]/.test(ch)) B.put(c0 + x, r0 + i, ch, { fg: o.ruleColor || 'dim' }); }); } });
    } });
  };

  // inverse-video alert line that blinks, with the terminal bell
  S.alert = (text, o = {}) => {
    const t0 = tt(o.at, 0), s = ` ${text} `, w = Array.from(s).length, c0 = col(o.col ?? 'center', w), r0 = row(o.row, o), fg = o.color || 'hi';
    if (o.beep !== false) S.sfx('beep', t0, { f: o.f ?? 880 });
    return add({ kind: 'alert', name: o.name, t0, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const lt = t - t0, on = o.blink === false || lt > 0.9 || Math.floor(lt * 6) % 2 === 0;
      if (on) { B.put(c0, r0, s, { fg, bg: fg, born: t0, heat: 0.6 }); B.put(c0, r0, s, { fg: 'bg', heat: 0 }); }
      else B.put(c0, r0, s, { fg, born: t0, heat: 0 });
    } });
  };

  // highlight pill for a spoken number or name (inverse video), or big block letters (big: true, half height)
  S.callout = (text, o = {}) => {
    if (o.big) return S.banner(text, { reveal: 'wipe', dur: 0.35, ...o });
    const t0 = tt(o.at, 0), s = ` ${text} `, w = Array.from(s).length, c0 = col(o.col ?? 'center', w), r0 = row(o.row, o), fg = o.color || 'hi';
    S.sfx('blip', t0, { f: 1500 });
    return add({ kind: 'callout', name: o.name, t0, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      const k = clamp((t - t0) / 0.18), n = Math.max(1, Math.ceil(k * w)), part = Array.from(s).slice(0, n).join('');
      B.put(c0, r0, part, { fg, bg: fg, born: t0, heat: 0.7 }); B.put(c0, r0, part, { fg: 'bg', heat: 0 });
    } });
  };

  // spinner then a status word: 'loading model ⠹' -> 'loading model ... OK'
  S.loading = (text, o = {}) => {
    const t0 = tt(o.at, 0), dur = o.dur ?? 1.0, done = o.done ?? 'OK', spin = o.spinner || '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏', frames = Array.from(spin);
    const w = Array.from(text).length + 6 + Array.from(done).length, c0 = col(o.col ?? (o.center ? 'center' : G.colL), w), r0 = row(o.row, o);
    S.sfx('print', t0, { dur: 0.08 }); if (o.beep) S.sfx('beep', t0 + dur, { f: 1320, dur: 0.08 }); else S.sfx('blip', t0 + dur, { f: 1320 });
    return add({ kind: 'loading', name: o.name, t0, end: t0 + dur, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) {
      B.put(c0, r0, text, { fg: o.color || 'fg', born: t0, heat: 0.5 });
      const n = Array.from(text).length;
      if (t < t0 + dur) B.put(c0 + n + 1, r0, frames[Math.floor((t - t0) * 12) % frames.length], { fg: 'hi' });
      else { B.put(c0 + n + 1, r0, '...', { fg: 'dim' }); B.put(c0 + n + 5, r0, done, { fg: o.doneColor || 'ok', born: t0 + dur, heat: 1 }); }
    } });
  };

  S.cursor = (o = {}) => { const t0 = tt(o.at, 0); return add({ kind: 'cursor', name: o.name, t0, under: true, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) { if (Math.floor((t - t0) * 2.2) % 2 === 0) B.put(col(o.col ?? G.colL, 1), row(o.row, o), '█', { fg: o.color || 'hi', a: 0.9 }); } }); };
  // custom: draw(B, t, api) each frame (B.put(col, row, text, style) with absolute cells; api.col/api.row convert)
  S.draw = (fn, o = {}) => add({ kind: 'draw', name: o.name, t0: tt(o.at, 0), under: !!o.under, t1: o.until != null ? tt(o.until) : undefined, draw(B, t) { fn(B, t, { col, row, G, P }); } });
  // everything added so far disappears at `at` (like a clear screen); later elements are untouched
  S.clear = (at) => { const t = tt(at, 0); for (const e of S.els) e.t1 = Math.min(e.t1, t); S.sfx('print', t, { dur: 0.05 }); return S; };

  // screen effects (shader): glitch tear, flash, vertical roll
  S.glitch = (at, dur = 0.18) => { const t = tt(at, 0); S.fx.push({ kind: 'glitch', t, dur }); S.sfx('glitch', t, { dur }); return S; };
  S.flash = (at, amt = 1) => { S.fx.push({ kind: 'flash', t: tt(at, 0), dur: 0.12, amt }); return S; };
  S.roll = (at, dur = 0.35) => { S.fx.push({ kind: 'roll', t: tt(at, 0), dur }); S.sfx('glitch', tt(at, 0), { dur: 0.12 }); return S; };
  S.cut = (kind = 'flash') => { S.cutKind = kind; return S; };
  // status bar text for this shot (left, right); false hides it
  S.status = (left, right, o = {}) => { S.statusOpts = left === false ? { hide: true } : { left, right, ...o }; return S; };
  S.captions = (o = {}) => { S.capOpts = o; return S; };
  // vertical placement of the shot's content on the stage: 'middle' (default: the block is centred a little above the
  // middle) or 'top' (rows as written)
  S.valign = (m = 'middle') => { S.valignMode = m; return S; };
  // camera on the grid (captions and the status bar don't move): zoom from -> to around a focus cell
  S.cam = {
    zoom(o = {}) { const f = o.focus; S.camKeys = [[tt(o.t0, 0), { z: o.from ?? 1, f }], [tt(o.t1, S.dur), { z: o.to ?? 1.035, f: o.focusTo ?? f }]]; S.camEase = o.ease || 'inOut'; return S.cam; },
    set(o = {}) { S.camKeys = [[0, { z: o.z ?? 1, f: o.focus }]]; return S.cam; },
    keys(list, ease = 'inOut') { S.camKeys = list.map(([t, v]) => [tt(t, 0), v]); S.camEase = ease; return S.cam; },
  };
  return S;
}

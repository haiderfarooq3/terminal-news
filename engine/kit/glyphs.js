// terminal-news glyphs: the banner font, box drawing, block elements, braille, ASCII art and small text charts.
// Special characters are drawn as Canvas 2D shapes (never taken from a font) and snapped to whole pixels, so box
// panels, bars and braille charts tile with no gaps or overlaps at any cell size. Original design, MIT (see LICENSE).
// Deterministic (no randomness, no clock). No DOM access at import time: the scratch canvas is made on first use.
import { clamp } from './util.js';

// ---------- 1. banner font ----------
// A sturdy 5x7 dot-matrix capital font drawn for this skill: 7 rows of 5 cells, '#' on, '.' off.
const g7 = (s) => s.split(' ');
export const BLOCK_FONT = {
  A: g7('.###. #...# #...# ##### #...# #...# #...#'),
  B: g7('####. #...# #...# ####. #...# #...# ####.'),
  C: g7('.###. #...# #.... #.... #.... #...# .###.'),
  D: g7('####. #...# #...# #...# #...# #...# ####.'),
  E: g7('##### #.... #.... ####. #.... #.... #####'),
  F: g7('##### #.... #.... ####. #.... #.... #....'),
  G: g7('.###. #...# #.... #.### #...# #...# .####'),
  H: g7('#...# #...# #...# ##### #...# #...# #...#'),
  I: g7('.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.'),
  J: g7('..### ....# ....# ....# ....# #...# .###.'),
  K: g7('#...# #..#. #.#.. ##... #.#.. #..#. #...#'),
  L: g7('#.... #.... #.... #.... #.... #.... #####'),
  M: g7('#...# ##.## #.#.# #.#.# #...# #...# #...#'),
  N: g7('#...# #...# ##..# #.#.# #..## #...# #...#'),
  O: g7('.###. #...# #...# #...# #...# #...# .###.'),
  P: g7('####. #...# #...# ####. #.... #.... #....'),
  Q: g7('.###. #...# #...# #...# #.#.# #..#. .##.#'),
  R: g7('####. #...# #...# ####. #.#.. #..#. #...#'),
  S: g7('.###. #...# #.... .###. ....# #...# .###.'),
  T: g7('##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..'),
  U: g7('#...# #...# #...# #...# #...# #...# .###.'),
  V: g7('#...# #...# #...# #...# #...# .#.#. ..#..'),
  W: g7('#...# #...# #...# #.#.# #.#.# #.#.# .#.#.'),
  X: g7('#...# #...# .#.#. ..#.. .#.#. #...# #...#'),
  Y: g7('#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..'),
  Z: g7('##### ....# ...#. ..#.. .#... #.... #####'),
  0: g7('.###. #...# #..## #.#.# ##..# #...# .###.'),
  1: g7('..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.'),
  2: g7('.###. #...# ....# ...#. ..#.. .#... #####'),
  3: g7('.###. #...# ....# ..##. ....# #...# .###.'),
  4: g7('...#. ..##. .#.#. #..#. ##### ...#. ...#.'),
  5: g7('##### #.... ####. ....# ....# #...# .###.'),
  6: g7('..##. .#... #.... ####. #...# #...# .###.'),
  7: g7('##### ....# ...#. ..#.. .#... .#... .#...'),
  8: g7('.###. #...# #...# .###. #...# #...# .###.'),
  9: g7('.###. #...# #...# .#### ....# ...#. .##..'),
  ' ': g7('..... ..... ..... ..... ..... ..... .....'),
  '.': g7('..... ..... ..... ..... ..... .##.. .##..'),
  ',': g7('..... ..... ..... ..... .##.. .##.. .#...'),
  '!': g7('..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..'),
  '?': g7('.###. #...# ....# ...#. ..#.. ..... ..#..'),
  "'": g7('..#.. ..#.. ..... ..... ..... ..... .....'),
  '"': g7('.#.#. .#.#. ..... ..... ..... ..... .....'),
  ':': g7('..... .##.. .##.. ..... .##.. .##.. .....'),
  ';': g7('..... .##.. .##.. ..... .##.. .##.. .#...'),
  '-': g7('..... ..... ..... .###. ..... ..... .....'),
  '+': g7('..... ..#.. ..#.. ##### ..#.. ..#.. .....'),
  '=': g7('..... ..... ##### ..... ##### ..... .....'),
  '/': g7('....# ....# ...#. ..#.. .#... #.... #....'),
  '\\': g7('#.... #.... .#... ..#.. ...#. ....# ....#'),
  '%': g7('##..# ##..# ...#. ..#.. .#... #..## #..##'),
  $: g7('..#.. .#### #.#.. .###. ..#.# ####. ..#..'),
  '&': g7('.##.. #..#. #.#.. .#... #.#.# #..#. .##.#'),
  '(': g7('...#. ..#.. .#... .#... .#... ..#.. ...#.'),
  ')': g7('.#... ..#.. ...#. ...#. ...#. ..#.. .#...'),
  '[': g7('.###. .#... .#... .#... .#... .#... .###.'),
  ']': g7('.###. ...#. ...#. ...#. ...#. ...#. .###.'),
  '{': g7('...#. ..#.. ..#.. .#... ..#.. ..#.. ...#.'),
  '}': g7('.#... ..#.. ..#.. ...#. ..#.. ..#.. .#...'),
  '#': g7('.#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.'),
  '@': g7('.###. #...# #.### #.#.# #.### #.... .###.'),
  '*': g7('..... ..#.. #.#.# .###. #.#.# ..#.. .....'),
  _: g7('..... ..... ..... ..... ..... ..... #####'),
  '<': g7('...#. ..#.. .#... #.... .#... ..#.. ...#.'),
  '>': g7('.#... ..#.. ...#. ....# ...#. ..#.. .#...'),
  '^': g7('..#.. .#.#. #...# ..... ..... ..... .....'),
  '~': g7('..... ..... .#... #.#.# ...#. ..... .....'),
  '|': g7('..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..'),
  '█': g7('##### ##### ##### ##### ##### ##### #####'),
};

// ---------- 2. banners ----------
const glyphOf = (ch) => (/\s/.test(ch) ? BLOCK_FONT[' '] : BLOCK_FONT[ch] || BLOCK_FONT[ch.toUpperCase()] || BLOCK_FONT['?']);
// columns of a glyph that are used: all 5 (monospace, the default) or trimmed to its ink (prop: true; a space is 2 wide)
function glyphSpan(g, prop) {
  if (!prop) return [0, 5];
  let a = 5, b = 0;
  for (const row of g) for (let i = 0; i < 5; i++) if (row[i] === '#') { if (i < a) a = i; if (i + 1 > b) b = i + 1; }
  return a < b ? [a, b] : [0, 2];
}
function lineWidth(line, gap, prop) {
  let n = 0, i = 0;
  for (const ch of line) { const [a, b] = glyphSpan(glyphOf(ch), prop); n += (i++ ? gap : 0) + b - a; }
  return n;
}
// number of cells the banner is wide (the widest line when the text has '\n')
export function bannerWidth(text, { gap = 1, prop = false } = {}) {
  return Math.max(0, ...String(text ?? '').split('\n').map((l) => lineWidth(l, gap, prop)));
}
// rows of '█' (on) and ' ' (off): 7 rows, or 4 rows of '▀' '▄' '█' ' ' with half: true (square-ish dots in tall cells).
// Several lines ('\n') stack with one blank dot row between them. prop: true trims each glyph to its ink.
export function bannerRows(text, { gap = 1, half = false, prop = false } = {}) {
  const lines = String(text ?? '').split('\n'), width = bannerWidth(text, { gap, prop }), out = [];
  lines.forEach((line, li) => {
    const rows = ['', '', '', '', '', '', ''];
    let i = 0;
    for (const ch of line) {
      const g = glyphOf(ch), [a, b] = glyphSpan(g, prop), sep = i++ ? '.'.repeat(gap) : '';
      for (let r = 0; r < 7; r++) rows[r] += sep + g[r].slice(a, b);
    }
    const dots = rows.map((r) => r.padEnd(width, '.'));
    if (half) {
      dots.push('.'.repeat(width));
      for (let r = 0; r < 8; r += 2) {
        let s = '';
        for (let x = 0; x < width; x++) { const t = dots[r][x] === '#', u = dots[r + 1][x] === '#'; s += t && u ? '█' : t ? '▀' : u ? '▄' : ' '; }
        out.push(s);
      }
    } else {
      if (li) out.push(' '.repeat(width));
      for (const r of dots) out.push(r.replace(/#/g, '█').replace(/\./g, ' '));
    }
  });
  return out;
}

// ---------- 3/4. special characters drawn as shapes ----------
const GEOM = new Set([0x25cf, 0x25cb, 0x25c6, 0x25c7, 0x25a0, 0x25a1, 0x25b2, 0x25bc, 0x25ba, 0x25c4, 0x25b6, 0x25c0, 0x2022, 0x2713, 0x2717, 0x00d7]); // ● ○ ◆ ◇ ■ □ ▲ ▼ ► ◄ ▶ ◀ • ✓ ✗ ×
const codeOf = (ch) => (typeof ch === 'number' ? ch : ch ? String(ch).codePointAt(0) : -1);
const specialCode = (c) => (c >= 0x2500 && c <= 0x259f) || (c >= 0x2800 && c <= 0x28ff) || GEOM.has(c);
// true for the characters drawSpecial draws itself: box drawing, block elements, braille and a few shapes
export function isSpecial(ch) { return specialCode(codeOf(ch)); }

// Box drawing U+2500-U+257F. Arms as 4 digits up, right, down, left (0 none, 1 light, 2 heavy, 3 double);
// h/H/v/V + n = light/heavy horizontal/vertical line in n dashes; a0-a3 = rounded corners ╭ ╮ ╯ ╰; x1-x3 = ╱ ╲ ╳.
const BOX = ('0101 0202 1010 2020 h3 H3 v3 V3 h4 H4 v4 V4 0110 0210 0120 0220 0011 0012 0021 0022 1100 1200 2100 2200 ' +
  '1001 1002 2001 2002 1110 1210 2110 1120 2120 2210 1220 2220 1011 1012 2011 1021 2021 2012 1022 2022 0111 0112 0211 0212 ' +
  '0121 0122 0221 0222 1101 1102 1201 1202 2101 2102 2201 2202 1111 1112 1211 1212 2111 1121 2121 2112 2211 1122 1221 2212 ' +
  '1222 2122 2221 2222 h2 H2 v2 V2 0303 3030 0310 0130 0330 0013 0031 0033 1300 3100 3300 1003 3001 3003 1310 3130 3330 1013 ' +
  '3031 3033 0313 0131 0333 1303 3101 3303 1313 3131 3333 a0 a1 a2 a3 x1 x2 x3 0001 1000 0100 0010 0002 2000 0200 0020 ' +
  '0201 1020 0102 2010').split(' ');
const QUAD = [4, 8, 1, 13, 9, 7, 11, 2, 6, 14]; // ▖ ▗ ▘ ▙ ▚ ▛ ▜ ▝ ▞ ▟ as bits: 1 upper left, 2 upper right, 4 lower left, 8 lower right
const BRAILLE_AT = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]]; // [col, row] of dots 1-8 (bit 0-7)

// whole-pixel snap; the tiny bias makes x + cw and the next cell's x round the same way despite float noise
const snap = (v) => Math.floor(v + 0.5 + 1e-6);
const cellBox = (x, y, cw, ch) => { const x0 = snap(x), y0 = snap(y), x1 = snap(x + cw), y1 = snap(y + ch); return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
// a rectangle by its corners, wound like ctx.rect (shapes in one path union under the 'nonzero' rule)
const R = (c, xa, ya, xb, yb) => { if (xb > xa && yb > ya) c.rect(xa, ya, xb - xa, yb - ya); };
// the same rectangle wound the other way: a hole when it sits inside a filled R()
const H = (c, xa, ya, xb, yb) => { if (xb > xa && yb > ya) { c.moveTo(xa, ya); c.lineTo(xa, yb); c.lineTo(xb, yb); c.lineTo(xb, ya); c.closePath(); } };
function poly(c, pts) { // a polygon wound like ctx.rect
  let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; }
  const p = s < 0 ? [...pts].reverse() : pts;
  c.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); c.closePath();
}

function boxGlyph(c, i, b, t1) {
  const tok = BOX[i], k = tok[0], { x0, y0, x1, y1, w, h } = b;
  const hy = (T) => { const a = y0 + Math.floor((h - T) / 2); return [a, a + T]; }; // rows of a horizontal stroke
  const vx = (T) => { const a = x0 + Math.floor((w - T) / 2); return [a, a + T]; }; // columns of a vertical stroke
  if (k === 'h' || k === 'H' || k === 'v' || k === 'V') { // dashes centred in n equal parts: rows of dashed cells read as one even line
    const n = +tok[1], T = k === 'h' || k === 'v' ? t1 : t1 * 2;
    if (k === 'h' || k === 'H') { const [a, z] = hy(T); for (let j = 0; j < n; j++) R(c, snap(x0 + ((j + 0.2) * w) / n), a, snap(x0 + ((j + 0.8) * w) / n), z); }
    else { const [a, z] = vx(T); for (let j = 0; j < n; j++) R(c, a, snap(y0 + ((j + 0.2) * h) / n), z, snap(y0 + ((j + 0.8) * h) / n)); }
    return 'fill';
  }
  if (k === 'a') { arcGlyph(c, +tok[1], b, t1); return 'fill'; }
  if (k === 'x') { // diagonals corner to corner, clipped to the cell
    c.rect(x0, y0, w, h); c.clip(); c.beginPath();
    const seg = (ax, ay, bx, by) => {
      const L = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / L, dy = (by - ay) / L, e = t1, n = t1 / 2;
      poly(c, [[ax - dx * e - dy * n, ay - dy * e + dx * n], [bx + dx * e - dy * n, by + dy * e + dx * n], [bx + dx * e + dy * n, by + dy * e - dx * n], [ax - dx * e + dy * n, ay - dy * e - dx * n]]);
    };
    if (tok[1] !== '2') seg(x1, y0, x0, y1);
    if (tok[1] !== '1') seg(x0, y0, x1, y1);
    return 'fill';
  }
  const U = +tok[0], Rt = +tok[1], D = +tok[2], L = +tok[3], TH = [0, t1, t1 * 2];
  const Hm = Math.max(L, Rt), Vm = Math.max(U, D);
  if (Hm < 3 && Vm < 3) { // light and heavy: each arm runs from its edge across the junction (corners come out square)
    const xm = x0 + Math.round(w / 2), ym = y0 + Math.round(h / 2);
    if (L) { const [a, z] = hy(TH[L]); R(c, x0, a, Vm ? vx(TH[Vm])[1] : xm, z); }
    if (Rt) { const [a, z] = hy(TH[Rt]); R(c, Vm ? vx(TH[Vm])[0] : xm, a, x1, z); }
    if (U) { const [a, z] = vx(TH[U]); R(c, a, y0, z, Hm ? hy(TH[Hm])[1] : ym); }
    if (D) { const [a, z] = vx(TH[D]); R(c, a, Hm ? hy(TH[Hm])[0] : ym, z, y1); }
    return 'fill';
  }
  // double lines: two light strokes with a light-sized gap, centred where a light line would be
  const oW = 3 * t1, yo0 = y0 + Math.floor((h - oW) / 2), yo1 = yo0 + oW, xo0 = x0 + Math.floor((w - oW) / 2), xo1 = xo0 + oW;
  const Hd = L === 3 || Rt === 3, Vd = U === 3 || D === 3;
  if ((Hd || !Hm) && (Vd || !Vm)) { // all double: the walls of the union of the channels (outer pieces minus inner pieces)
    R(c, xo0, yo0, xo1, yo1);
    if (L) R(c, x0, yo0, xo0, yo1); if (Rt) R(c, xo1, yo0, x1, yo1); if (U) R(c, xo0, y0, xo1, yo0); if (D) R(c, xo0, yo1, xo1, y1);
    const xi0 = xo0 + t1, xi1 = xo1 - t1, yi0 = yo0 + t1, yi1 = yo1 - t1;
    H(c, xi0, yi0, xi1, yi1);
    if (L) H(c, x0, yi0, xi0, yi1); if (Rt) H(c, xi1, yi0, x1, yi1); if (U) H(c, xi0, y0, xi1, yi0); if (D) H(c, xi0, yi1, xi1, y1);
    return 'fill';
  }
  // one axis double, the other single (╒ ╞ ╤ ╪ ╓ ╟ ╥ ╫ ...): a single arm stops at the near double line when the double runs
  // straight through and the single doesn't; otherwise it reaches the far line (corners) or runs straight on (crossings)
  const Ht = L > 0 && Rt > 0, Vt = U > 0 && D > 0;
  if (Hd) {
    const [va, vb] = vx(t1), near = Ht && !Vt;
    for (const [a, z] of [[yo0, yo0 + t1], [yo1 - t1, yo1]]) { if (L) R(c, x0, a, vb, z); if (Rt) R(c, va, a, x1, z); }
    if (U) R(c, va, y0, vb, near ? yo0 + t1 : yo1);
    if (D) R(c, va, near ? yo1 - t1 : yo0, vb, y1);
  } else {
    const [ha, hb] = hy(t1), near = Vt && !Ht;
    for (const [a, z] of [[xo0, xo0 + t1], [xo1 - t1, xo1]]) { if (U) R(c, a, y0, z, hb); if (D) R(c, a, ha, z, y1); }
    if (L) R(c, x0, ha, near ? xo0 + t1 : xo1, hb);
    if (Rt) R(c, near ? xo1 - t1 : xo0, ha, x1, hb);
  }
  return 'fill';
}

// rounded corners ╭ ╮ ╯ ╰: a quarter ring as big as the cell allows, then straight runs to the cell edges
function arcGlyph(c, which, b, t1) {
  const { x0, y0, x1, y1, w, h } = b;
  const lx = x0 + Math.floor((w - t1) / 2), ly = y0 + Math.floor((h - t1) / 2), cxl = lx + t1 / 2, cyl = ly + t1 / 2;
  const right = which === 0 || which === 3, down = which === 0 || which === 1;
  const r = Math.max(t1 / 2, Math.min(right ? x1 - cxl : cxl - x0, down ? y1 - cyl : cyl - y0));
  const Cx = cxl + (right ? r : -r), Cy = cyl + (down ? r : -r);
  const a0 = [Math.PI, Math.PI * 1.5, 0, Math.PI * 0.5][which], a1 = a0 + Math.PI / 2, Ro = r + t1 / 2, Ri = Math.max(0, r - t1 / 2);
  c.moveTo(Cx + Ro * Math.cos(a0), Cy + Ro * Math.sin(a0));
  c.arc(Cx, Cy, Ro, a0, a1, false);
  c.lineTo(Cx + Ri * Math.cos(a1), Cy + Ri * Math.sin(a1));
  c.arc(Cx, Cy, Ri, a1, a0, true);
  c.closePath();
  if (down) R(c, lx, Cy, lx + t1, y1); else R(c, lx, y0, lx + t1, Cy);
  if (right) R(c, Cx, ly, x1, ly + t1); else R(c, x0, ly, Cx, ly + t1);
}

// block elements U+2580-U+259F: halves, eighths (bottom- or left-aligned), shades (flat alpha), quadrants
function blockGlyph(c, i, b) {
  const { x0, y0, x1, y1, w, h } = b, X = (k) => x0 + Math.round((w * k) / 8), Y = (k) => y0 + Math.round((h * k) / 8);
  if (i === 0) R(c, x0, y0, x1, Y(4)); // ▀
  else if (i <= 8) R(c, x0, Y(8 - i), x1, y1); // ▁ ▂ ▃ ▄ ▅ ▆ ▇ █
  else if (i <= 15) R(c, x0, y0, X(16 - i), y1); // ▉ ▊ ▋ ▌ ▍ ▎ ▏
  else if (i === 16) R(c, X(4), y0, x1, y1); // ▐
  else if (i <= 19) { c.globalAlpha *= [0.25, 0.5, 0.75][i - 17]; R(c, x0, y0, x1, y1); } // ░ ▒ ▓ (flat: dither patterns shimmer after video compression)
  else if (i === 20) R(c, x0, y0, x1, Y(1)); // ▔
  else if (i === 21) R(c, X(7), y0, x1, y1); // ▕
  else {
    const q = QUAD[i - 22], xm = X(4), ym = Y(4);
    if (q & 1) R(c, x0, y0, xm, ym); if (q & 2) R(c, xm, y0, x1, ym); if (q & 4) R(c, x0, ym, xm, y1); if (q & 8) R(c, xm, ym, x1, y1);
  }
}

// ● ○ ◆ ◇ ■ □ ▲ ▼ ► ◄ ▶ ◀ • ✓ ✗ ×, centred in the cell, about 70% of the cell width
function geomGlyph(c, code, x, y, cw, ch, t1) {
  const u = Math.min(cw, ch), cx = x + cw / 2, cy = y + ch / 2;
  const circ = (r, back = false) => { c.moveTo(cx + r, cy); c.arc(cx, cy, r, 0, Math.PI * 2, back); };
  const P = (pts) => poly(c, pts.map(([px, py]) => [cx + px * u, cy + py * u]));
  const sq = (s) => { const a = snap(cx - s / 2), z = snap(cy - s / 2); return [a, z, a + snap(s), z + snap(s)]; };
  const diamond = (a) => [[0, -a], [a, 0], [0, a], [-a, 0]];
  const line = (pts) => { c.moveTo(cx + pts[0][0] * u, cy + pts[0][1] * u); for (let k = 1; k < pts.length; k++) c.lineTo(cx + pts[k][0] * u, cy + pts[k][1] * u); };
  switch (code) {
    case 0x25cf: circ(u * 0.36); return 'fill'; // ●
    case 0x25cb: circ(u * 0.36); circ(Math.max(0, u * 0.36 - t1), true); return 'fill'; // ○
    case 0x2022: circ(u * 0.17); return 'fill'; // •
    case 0x25a0: { const [a, z, b2, z2] = sq(u * 0.64); R(c, a, z, b2, z2); return 'fill'; } // ■
    case 0x25a1: { const [a, z, b2, z2] = sq(u * 0.64); R(c, a, z, b2, z2); H(c, a + t1, z + t1, b2 - t1, z2 - t1); return 'fill'; } // □
    case 0x25c6: P(diamond(0.4)); return 'fill'; // ◆
    case 0x25c7: { P(diamond(0.4)); const inner = diamond(Math.max(0, 0.4 - (t1 * Math.SQRT2) / u)).reverse(); c.moveTo(cx + inner[0][0] * u, cy + inner[0][1] * u); for (const [px, py] of inner.slice(1)) c.lineTo(cx + px * u, cy + py * u); c.closePath(); return 'fill'; } // ◇
    case 0x25b2: P([[0, -0.33], [0.38, 0.33], [-0.38, 0.33]]); return 'fill'; // ▲
    case 0x25bc: P([[0, 0.33], [-0.38, -0.33], [0.38, -0.33]]); return 'fill'; // ▼
    case 0x25b6: P([[0.33, 0], [-0.33, 0.38], [-0.33, -0.38]]); return 'fill'; // ▶
    case 0x25c0: P([[-0.33, 0], [0.33, -0.38], [0.33, 0.38]]); return 'fill'; // ◀
    case 0x25ba: P([[0.33, 0], [-0.33, 0.28], [-0.33, -0.28]]); return 'fill'; // ►
    case 0x25c4: P([[-0.33, 0], [0.33, -0.28], [0.33, 0.28]]); return 'fill'; // ◄
    case 0x2713: c.lineWidth = Math.max(2, u * 0.16); c.lineCap = 'round'; c.lineJoin = 'round'; line([[-0.32, 0.02], [-0.09, 0.27], [0.34, -0.3]]); return 'stroke'; // ✓
    case 0x2717: c.lineWidth = Math.max(2, u * 0.16); c.lineCap = 'round'; line([[-0.29, -0.31], [0.29, 0.31]]); line([[0.29, -0.31], [-0.29, 0.31]]); return 'stroke'; // ✗
    case 0x00d7: c.lineWidth = t1; c.lineCap = 'round'; line([[-0.22, -0.22], [0.22, 0.22]]); line([[0.22, -0.22], [-0.22, 0.22]]); return 'stroke'; // ×
    default: return 'none';
  }
}

// draw a special character into the cell at (x, y) px, cw x ch px, in `color`. o.alpha multiplies the context's alpha,
// o.light overrides the light line thickness (px). Each glyph is one fill (or one stroke), so o.alpha < 1 never
// darkens the places where its strokes meet. The context should map 1 unit to 1 pixel (no scale) for crisp edges.
// Returns false (and draws nothing) for characters isSpecial() rejects.
export function drawSpecial(ctx, ch, x, y, cw, chh, color, o = {}) {
  const code = codeOf(ch);
  if (!specialCode(code)) return false;
  const alpha = o.alpha ?? 1;
  if (code === 0x2800 || !(alpha > 0)) return true; // blank braille draws nothing
  const t1 = o.light ?? Math.max(2, Math.round(cw * 0.12));
  ctx.save();
  ctx.fillStyle = color; ctx.strokeStyle = color;
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.beginPath();
  let mode = 'fill';
  if (code >= 0x2500 && code <= 0x257f) mode = boxGlyph(ctx, code - 0x2500, cellBox(x, y, cw, chh), t1);
  else if (code >= 0x2580 && code <= 0x259f) blockGlyph(ctx, code - 0x2580, cellBox(x, y, cw, chh));
  else if (code >= 0x2800 && code <= 0x28ff) { // dots ~0.32 of the cell width, kept apart in short cells
    const bits = code - 0x2800, r = Math.min(cw * 0.16, chh * 0.105);
    for (let k = 0; k < 8; k++) if (bits & (1 << k)) { const [col, row] = BRAILLE_AT[k], px = x + ((col + 0.5) * cw) / 2, py = y + ((row + 0.5) * chh) / 4; ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, Math.PI * 2); }
  } else mode = geomGlyph(ctx, code, x, y, cw, chh, t1);
  if (mode === 'fill') ctx.fill('nonzero'); else if (mode === 'stroke') ctx.stroke();
  ctx.restore();
  return true;
}

// ---------- 5. ASCII art from a canvas ----------
let SCR = null, SCX = null;
function pixelsOf(src) {
  if (src && src.data && !src.getContext && src.width && src.height) return src; // an ImageData
  const W = src.naturalWidth || src.videoWidth || src.width, Hh = src.naturalHeight || src.videoHeight || src.height;
  if (!SCR) { SCR = document.createElement('canvas'); SCR.width = W; SCR.height = Hh; SCX = SCR.getContext('2d', { willReadFrequently: true }); }
  if (SCR.width !== W || SCR.height !== Hh) { SCR.width = W; SCR.height = Hh; } else { SCX.setTransform(1, 0, 0, 1, 0, 0); SCX.clearRect(0, 0, W, Hh); }
  SCX.globalAlpha = 1; SCX.globalCompositeOperation = 'source-over';
  SCX.drawImage(src, 0, 0);
  return SCX.getImageData(0, 0, W, Hh);
}
// per cell: the average of luminance x alpha (0..1) over the cell's box of the source, then invert, contrast around 0.5,
// gamma (v^(1/gamma): above 1 lifts the mid-tones) and the ramp (equal steps, dark to bright). Cells below threshold
// get ' '. levels[row][col] keeps the final 0..1 value so the caller can vary brightness per cell.
export function asciiFromCanvas(canvas, cols, rows, { ramp = ' .:-=+*#%@', invert = false, gamma = 1, contrast = 1, threshold = 0 } = {}) {
  cols = Math.max(1, Math.floor(cols)); rows = Math.max(1, Math.floor(rows));
  const img = pixelsOf(canvas), W = img.width, Hh = img.height, d = img.data, chars = Array.from(ramp), n = chars.length;
  const sum = new Float64Array(cols * rows), cnt = new Uint32Array(cols * rows), colOf = new Int32Array(W), rowOf = new Int32Array(Hh);
  for (let x = 0; x < W; x++) colOf[x] = Math.min(cols - 1, Math.floor((x * cols) / W));
  for (let y = 0; y < Hh; y++) rowOf[y] = Math.min(rows - 1, Math.floor((y * rows) / Hh)) * cols;
  for (let y = 0, i = 0; y < Hh; y++) { const ry = rowOf[y]; for (let x = 0; x < W; x++, i += 4) { const j = ry + colOf[x]; cnt[j]++; if (d[i + 3]) sum[j] += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * d[i + 3]; } }
  const K = 1 / (255 * 255), lines = [], levels = [];
  for (let r = 0; r < rows; r++) {
    let s = ''; const lv = [];
    for (let col = 0; col < cols; col++) {
      const j = r * cols + col;
      let v = 0;
      if (cnt[j]) v = (sum[j] * K) / cnt[j];
      else if (W && Hh) { // more cells than pixels: the pixel under the cell centre
        const px = Math.min(W - 1, Math.floor(((col + 0.5) * W) / cols)), py = Math.min(Hh - 1, Math.floor(((r + 0.5) * Hh) / rows)), i = (py * W + px) * 4;
        v = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * d[i + 3] * K;
      }
      if (invert) v = 1 - v;
      if (contrast !== 1) v = (v - 0.5) * contrast + 0.5;
      v = clamp(v, 0, 1);
      if (gamma !== 1 && gamma > 0) v = Math.pow(v, 1 / gamma);
      lv.push(v);
      s += !n || v < threshold ? ' ' : chars[Math.min(n - 1, Math.floor(v * n))];
    }
    lines.push(s); levels.push(lv);
  }
  return { lines, levels };
}

// ---------- 6. braille canvas: a 2 x 4 dot grid per character cell ----------
const BR = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]]; // [row][col] -> bit
export function brailleCanvas(cols, rows) {
  cols = Math.max(1, Math.floor(cols)); rows = Math.max(1, Math.floor(rows));
  const w = cols * 2, h = rows * 4, B = new Uint8Array(cols * rows);
  const idx = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? (y >> 2) * cols + (x >> 1) : -1);
  const api = {
    w, h, cols, rows,
    set(x, y) { x = Math.round(x); y = Math.round(y); const j = idx(x, y); if (j >= 0) B[j] |= BR[y & 3][x & 1]; return api; },
    clear(x, y) { x = Math.round(x); y = Math.round(y); const j = idx(x, y); if (j >= 0) B[j] &= ~BR[y & 3][x & 1] & 0xff; return api; },
    get(x, y) { x = Math.round(x); y = Math.round(y); const j = idx(x, y); return j >= 0 && (B[j] & BR[y & 3][x & 1]) !== 0; },
    reset() { B.fill(0); return api; },
    line(xa, ya, xb, yb) {
      if (![xa, ya, xb, yb].every(Number.isFinite)) return api;
      let x0 = Math.round(xa), y0 = Math.round(ya); const x1 = Math.round(xb), y1 = Math.round(yb);
      const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = dx - dy + 2; guard > 0; guard--) {
        api.set(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
      return api;
    },
    rect(xa, ya, xb, yb, fill = false) {
      const x0 = Math.round(Math.min(xa, xb)), x1 = Math.round(Math.max(xa, xb)), y0 = Math.round(Math.min(ya, yb)), y1 = Math.round(Math.max(ya, yb));
      if (fill) { for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) api.set(x, y); }
      else { api.line(x0, y0, x1, y0); api.line(x1, y0, x1, y1); api.line(x1, y1, x0, y1); api.line(x0, y1, x0, y0); }
      return api;
    },
    // circle (or ellipse with ry) in dot units; outline unless fill
    circle(cx, cy, r, fill = false, ry = r) {
      if (!(r > 0) || !(ry > 0)) return api.set(cx, cy);
      if (fill) for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) { const k = (y - cy) / ry, half = r * Math.sqrt(Math.max(0, 1 - k * k)); api.line(cx - half, y, cx + half, y); }
      const n = Math.max(12, Math.ceil(Math.PI * 2 * Math.max(r, ry)));
      let px = cx + r, py = cy;
      for (let k = 1; k <= n; k++) { const a = (k / n) * Math.PI * 2, x = cx + r * Math.cos(a), y = cy + ry * Math.sin(a); api.line(px, py, x, y); px = x; py = y; }
      return api;
    },
    // a line chart across x0..x1 (default the full width): max at y0 (top), min at y1 (bottom); non-numbers break the line
    plot(values, { min, max, x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1 } = {}) {
      const v = Array.from(values || [], Number), n = v.length;
      if (!n) return api;
      let lo = min, hi = max;
      if (lo == null || hi == null) { let a = Infinity, z = -Infinity; for (const q of v) if (Number.isFinite(q)) { if (q < a) a = q; if (q > z) z = q; } if (lo == null) lo = a; if (hi == null) hi = z; }
      const X = (i) => (n === 1 ? (x0 + x1) / 2 : x0 + (i * (x1 - x0)) / (n - 1));
      const Y = (q) => (hi > lo ? y1 - ((clamp(q, lo, hi) - lo) / (hi - lo)) * (y1 - y0) : (y0 + y1) / 2);
      let prev = null;
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(v[i])) { prev = null; continue; }
        const p = [X(i), Y(v[i])];
        if (prev) api.line(prev[0], prev[1], p[0], p[1]); else api.set(p[0], p[1]);
        prev = p;
      }
      return api;
    },
    // rows strings of U+2800 + bits (an empty cell is U+2800, which drawSpecial draws as nothing)
    lines() { const out = []; for (let r = 0; r < rows; r++) { let s = ''; for (let col = 0; col < cols; col++) s += String.fromCharCode(0x2800 + B[r * cols + col]); out.push(s); } return out; },
  };
  return api;
}

// ---------- 7-9. text charts ----------
const SPARK = '▁▂▃▄▅▆▇█', LEFT8 = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'], LOW8 = ['', '▁', '▂', '▃', '▄', '▅', '▆', '▇'];
function resample(values, n) {
  const src = Array.from(values || [], Number), L = src.length;
  if (!L) return null;
  if (L === 1) return new Array(n).fill(src[0]);
  const out = new Array(n);
  if (L >= n) { // average each bucket
    for (let i = 0; i < n; i++) { const a = Math.floor((i * L) / n), z = Math.max(a + 1, Math.floor(((i + 1) * L) / n)); let s = 0, k = 0; for (let j = a; j < z; j++) if (Number.isFinite(src[j])) { s += src[j]; k++; } out[i] = k ? s / k : NaN; }
  } else { // interpolate between neighbours
    for (let i = 0; i < n; i++) { const p = n === 1 ? 0 : (i * (L - 1)) / (n - 1), a = Math.floor(p), z = Math.min(L - 1, a + 1); out[i] = src[a] + (src[z] - src[a]) * (p - a); }
  }
  return out;
}
// ▁▂▃▄▅▆▇█ across `width` cells (values resampled to the width); min/max default to the data's own range
export function sparkline(values, width, { min, max } = {}) {
  width = Math.max(0, Math.floor(width));
  if (!width) return '';
  const v = resample(values, width);
  if (!v) return ' '.repeat(width);
  let lo = min, hi = max;
  if (lo == null || hi == null) { let a = Infinity, z = -Infinity; for (const q of v) if (Number.isFinite(q)) { if (q < a) a = q; if (q > z) z = q; } if (lo == null) lo = a; if (hi == null) hi = z; }
  return v.map((q) => (!Number.isFinite(q) ? ' ' : SPARK[hi > lo ? Math.round(clamp((q - lo) / (hi - lo)) * 7) : 3])).join('');
}
// a horizontal bar exactly `width` cells long: full blocks, one left-aligned eighth, then spaces
export function hbar(frac, width) {
  width = Math.max(0, Math.floor(width));
  const e = Math.round(clamp(Number(frac) || 0) * width * 8), full = Math.floor(e / 8), rem = e % 8;
  return ('█'.repeat(full) + LEFT8[rem]).padEnd(width, ' ');
}
// a vertical bar as `height` characters from TOP to BOTTOM: spaces, one bottom-aligned eighth, full blocks
export function vbar(frac, height) {
  height = Math.max(0, Math.floor(height));
  const e = Math.round(clamp(Number(frac) || 0) * height * 8), full = Math.floor(e / 8), rem = e % 8, out = new Array(height).fill(' ');
  for (let i = 0; i < full; i++) out[height - 1 - i] = '█';
  if (rem && full < height) out[height - 1 - full] = LOW8[rem];
  return out;
}

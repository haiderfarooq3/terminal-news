// terminal-news hud: the status bar across the top and the typed captions (the narration types itself out at the
// speaking pace with a block cursor), plus caption chunks and the SRT file. Drawn on the glass after the grid, so the
// camera's zoom doesn't move them; the CRT pass still curves and scans them like everything else on the tube.
import { clamp, RNG } from './util.js';

export const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
// group the voice's words into chunks that fit one caption line (maxChars) and break after punctuation
export function buildChunks(voice, opts = {}) {
  const maxW = opts.maxWords ?? 5, maxC = opts.maxChars ?? 20, out = [];
  if (!voice) return out;
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) out.push({ text: cur.map((w) => w.w).join(' '), words: cur.map((w) => ({ w: w.w, t0: w.t0, t1: w.t1 })), t0: cur[0].t0, t1: cur[cur.length - 1].t1, line: L.id }); cur = []; };
    for (const w of L.words) {
      const next = [...cur, w], chars = next.map((x) => x.w).join(' ').length;
      if (cur.length && (next.length > maxW || chars > maxC)) flush();
      cur.push(w);
      if (/[.,!?;:]$/.test(w.w)) flush();
    }
    flush();
  }
  for (let i = 0; i < out.length; i++) { const nx = out[i + 1]; out[i].hide = nx ? Math.min(nx.t0, Math.max(out[i].t1 + 0.45, nx.t0 - 0.02)) : out[i].t1 + 0.7; }
  return out;
}

export function makeHud(G, P, PIECE, fontFam) {
  const C = { uppercase: true, cursor: true, color: 'hi', band: 0.55, ...(PIECE.captions || {}) };
  const up = (s) => (C.uppercase ? s.toUpperCase() : s);
  const capFont = (px) => `${px}px ${fontFam}`;
  const capAdv = G.adv; // monospace: every char is adv * size wide
  const capGeom = (o, str) => { const px = Math.round(G.capPx * (o.size ?? 1)), w = Array.from(str).length * capAdv * px, y = o.y != null ? G.H * o.y : G.capY, cur = C.cursor ? px * 0.7 : 0; return { px, w, x: G.W / 2 - (w + cur) / 2, y }; };
  const statusText = (S) => { const so = S.statusOpts || {}; const base = PIECE.status || {}; return { left: so.left ?? base.left ?? '', right: so.right ?? base.right ?? '', hide: so.hide || base === false || PIECE.status === false, blink: so.blink ?? base.blink ?? true }; };
  return {
    // inverse-video bar across the status row: left text, right text and a blinking dot
    status(x, S, t) {
      const st = statusText(S); if (st.hide) return null;
      const r = G.status, y0 = G.y(r), c0 = G.colL, c1 = G.colR, x0 = G.x(c0), w = G.x(c1 + 1) - x0, fg = P[st.color] || P.fg;
      x.save(); x.globalAlpha = 0.92; x.fillStyle = fg; x.fillRect(Math.round(x0), Math.round(y0), Math.round(w), G.chh); x.globalAlpha = 1;
      x.font = `${G.fontPx}px ${fontFam}`; x.textBaseline = 'alphabetic'; x.fillStyle = P.bg;
      const L = up(String(st.left)), R = up(String(st.right)), room = c1 - c0 + 1;
      x.fillText(L, G.x(c0 + 1), y0 + G.baseline);
      const dot = st.blink && Math.floor(t * 1.6) % 2 === 0;
      const rx = G.x(c1 - Array.from(R).length - (st.blink ? 2 : 0)); x.fillText(R, rx, y0 + G.baseline);
      if (st.blink && dot) { x.beginPath(); x.arc(G.x(c1) + G.cw * 0.45, y0 + G.chh * 0.5, G.cw * 0.28, 0, Math.PI * 2); x.fill(); }
      x.restore();
      const over = Array.from(L).length + Array.from(R).length + 4 > room;
      return { kind: 'status', text: `${L} | ${R}`, x: x0, y: y0, w, h: G.chh, over };
    },
    // typed captions: the chunk types out letter by letter over each word's spoken time, a block cursor follows
    captions(x, t, chunks, o = {}) {
      if (PIECE.captions === false || o.hide) return null;
      const ch = chunks.find((c) => t >= c.t0 - 0.03 && t < c.hide); if (!ch) return null;
      const full = up(ch.text), g = capGeom(o, full);
      // how many characters are visible: each word types over 70% of its spoken time
      let shown = 0, pos = 0, typing = false;
      ch.words.forEach((w, i) => {
        const s = up(w.w), n = Array.from(s).length, d = Math.max(0.06, (w.t1 - w.t0) * 0.7), k = clamp((t - w.t0 + 0.02) / d);
        if (k > 0) { shown = pos + Math.round(k * n); if (k < 1) typing = true; }
        pos += n + (i < ch.words.length - 1 ? 1 : 0);
      });
      if (t >= ch.t1) shown = Array.from(full).length;
      const vis = Array.from(full).slice(0, shown).join('');
      x.save();
      if (C.band > 0) { x.globalAlpha = C.band; x.fillStyle = P.bg; x.fillRect(Math.round(g.x - g.px * 0.6), Math.round(g.y - g.px * 0.72), Math.round(g.w + g.px * 1.2), Math.round(g.px * 1.3)); x.globalAlpha = 1; }
      x.font = capFont(g.px); x.textBaseline = 'alphabetic'; x.fillStyle = P[C.color] || C.color;
      const base = g.y + (G.cap * g.px) / 2;
      x.fillText(vis, g.x, base);
      if (C.cursor) { const on = typing || Math.floor(t * 2.4) % 2 === 0; if (on) { x.globalAlpha = 0.9; x.fillRect(g.x + Array.from(vis).length * capAdv * g.px + g.px * 0.06, base - G.cap * g.px * 1.02, capAdv * g.px * 0.92, G.cap * g.px * 1.12); } }
      x.restore();
      return { kind: 'caption', text: full, x: g.x - g.px * 0.1, y: g.y - g.px * 0.62, w: g.w + g.px * (C.cursor ? 0.7 : 0.2), h: g.px * 1.24 };
    },
    capBox(t, chunks, o = {}) { if (PIECE.captions === false || o.hide) return null; const ch = chunks.find((c) => t >= c.t0 - 0.03 && t < c.hide); if (!ch) return null; const full = up(ch.text), g = capGeom(o, full); return { kind: 'caption', text: full, x: g.x - g.px * 0.1, y: g.y - g.px * 0.62, w: g.w + g.px * (C.cursor ? 0.7 : 0.2), h: g.px * 1.24 }; },
  };
}

// SRT cues from the voice words: phrases up to ~42 characters / 7 words, broken at punctuation
export function srtFromVoice(voice) {
  const cues = []; if (!voice) return '';
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) cues.push({ t0: cur[0].t0, t1: cur[cur.length - 1].t1, text: cur.map((w) => w.w).join(' ') }); cur = []; };
    for (const w of L.words) { const next = [...cur, w].map((q) => q.w).join(' '); if (cur.length && (next.length > 42 || cur.length >= 7)) flush(); cur.push(w); if (/[.!?;:]$/.test(w.w) || (/,$/.test(w.w) && cur.length >= 4)) flush(); }
    flush();
  }
  const ts = (s) => { const ms = Math.max(0, Math.round(s * 1000)), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  for (let i = 0; i < cues.length; i++) { const nx = cues[i + 1]; cues[i].end = Math.max(cues[i].t1 + 0.15, cues[i].t0 + 0.6); if (nx) cues[i].end = Math.min(cues[i].end, nx.t0 - 0.02); }
  return cues.map((c, i) => `${i + 1}\n${ts(c.t0)} --> ${ts(c.end)}\n${c.text}\n`).join('\n');
}
export { RNG };

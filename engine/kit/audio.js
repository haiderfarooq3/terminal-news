// terminal-news audio: the music bed and the terminal sound effects, synthesized at render time in one
// OfflineAudioContext (48 kHz stereo). Original synthesis only: no samples, no recordings.
// Deterministic: seeded noise, fixed schedules, no clock in the sound, so a piece always renders the same WAV
// (same md5). Music and effects are drawn in JS sample by sample; Web Audio only runs the two reverbs, the EQ and the
// fade, and no node ever sums more than 2 inputs (Chrome adds 3+ inputs in an order that changes between runs).
//
//   renderScore(duration, opts = {}, events = []) -> base64 of a 16-bit stereo 48 kHz WAV with exactly
//   Math.ceil(duration * 48000) frames. The exporter mixes the voice over it (ducked) and normalises to -14 LUFS.
//
//   opts   mood: 'wire' (default: ~100 bpm minor news-desk bed: soft kick on 1 and 3, closed hats, pulsing bass,
//                a plucked square/saw arpeggio, pad chords on a 4-bar loop, gentle pumping on the kick)
//                'mainframe' (slow ambient: low drone, evolving pad, sparse pentatonic computer bleeps)
//                'calm' (warm pads + a slow arpeggio + soft bass, no drums)
//                'none' (effects + hum only)
//          seed (key, chord progression and every random choice), fadeIn 0.6, fadeOut 2 (music only, s),
//          musicGain 1, sfxGain 1, keysGain 1 (key/space/enter/back), hum true (quiet 60 Hz CRT hum, ~-42 dBFS)
//   events [{ t, type, ...params, gain?, pan? }] in any order; t in seconds; t < 0 or t >= duration is dropped.
//          key { i }            one key press: crisp 5-10 ms click + low 'thock'; i picks the variation
//                               (RNG('key', i, seed)); typing runs of 15-25 keys a second stay separate
//          space, enter, back   deeper/longer, heavy clunk + rattle, lighter click
//          print { dur = 0.25 } dot-matrix/teletype burst (~60 ticks a second, level wobble, motor buzz)
//          beep { f = 880, dur = 0.14 }   terminal bell (soft square)
//          boot                 CRT power-on: thump + degauss hum swell + soft rising tone (0.6 s)
//          off                  power-off falling zap (0.4 s)
//          glitch { dur = 0.18 } crackly bit-crushed static
//          blip { f = 1320 }    tiny UI blip (counters, progress steps)
//          whoosh { dur = 0.5 } filtered noise sweep, loudest at 60% of dur (banner reveals)
//          thud                 low impact for a headline drop (0.3 s)
//          gain multiplies one event, pan (-1..1) overrides its stereo place.
// Levels (measured): each mood's music alone is about -24 LUFS (peaks -10 to -14 dBFS), weighted below 300 Hz, with a
// ~4.5 dB dip around 1.5 kHz to leave room for the voice; it dips 3-5 dB more under boot/off/thud/whoosh/glitch.
// Effect peaks at gain 1 (dBFS): key -13 (+-2 per key, -20 dB after ~13 ms), space -12, enter -10, back -15,
// print -15, beep -14, boot -7.5, off -10, glitch -12, blip -16, whoosh -10.5, thud -7. Hum ~-42 LUFS.
// A look-ahead limiter holds the whole bed's sample peak at or below -6 dBFS (true peak about -6 dBTP).
import { RNG, clamp } from './util.js';

const SR = 48000, TAU = Math.PI * 2, NM = (1 << 17) - 1, CEIL = 0.5; // limiter ceiling: -6 dBFS
const MIDI = (m) => 440 * 2 ** ((m - 69) / 12);
const db = (d) => 10 ** (d / 20);
const sm = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
// diagnostics of the last render (not part of the sound): peak before the limiter, limiter gain, NaNs, timings
export const lastStats = {};

// ---------- sample-level helpers (mono Float32Arrays at 48 kHz) ----------
const arr = (sec) => new Float32Array(Math.max(1, Math.ceil(sec * SR)));
const fill = (sec, fn) => { const a = arr(sec); for (let i = 0; i < a.length; i++) a[i] = fn(i / SR, i); return a; };
function peakOf(...as) { let p = 0; for (const a of as) for (let i = 0; i < a.length; i++) { const v = a[i] < 0 ? -a[i] : a[i]; if (v > p) p = v; } return p; }
// scale one or more arrays together so their joint peak is `target`; returns the first
function norm(target, ...as) { const p = peakOf(...as); if (p > 1e-9) { const k = target / p; for (const a of as) for (let i = 0; i < a.length; i++) a[i] *= k; } return as[0]; }
// sum parts into one array, each scaled to its own peak first: mixdown(0.3, [click, 1], [body, 0.5])
function mixdown(sec, ...parts) { const out = arr(sec); for (const [p, g] of parts) { const k = g / Math.max(1e-9, peakOf(p)), n = Math.min(out.length, p.length); for (let i = 0; i < n; i++) out[i] += p[i] * k; } return out; }
function fadeEnds(a, inS = 0, outS = 0.003) { const ni = Math.min(a.length, Math.round(inS * SR)), no = Math.min(a.length, Math.round(outS * SR)); for (let i = 0; i < ni; i++) a[i] *= i / ni; for (let i = 0; i < no; i++) a[a.length - 1 - i] *= i / no; return a; }
// equal-power pan, unity in both channels at the centre
const panGains = (pan) => { const th = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4; return [Math.cos(th) * Math.SQRT2, Math.sin(th) * Math.SQRT2]; };
// add a mono sound (panned) or a stereo pair (a = left, aR = right) into a bus { L, R, n } at time t
function place(B, a, t, gain = 1, pan = 0, aR = null) {
  const i0 = Math.round(t * SR); if (i0 < 0 || i0 >= B.n) return;
  const n = Math.min(a.length, B.n - i0, aR ? aR.length : Infinity);
  if (aR) for (let i = 0; i < n; i++) { B.L[i0 + i] += a[i] * gain; B.R[i0 + i] += aR[i] * gain; }
  else { const [gl, gr] = panGains(pan); for (let i = 0; i < n; i++) { const v = a[i] * gain; B.L[i0 + i] += v * gl; B.R[i0 + i] += v * gr; } }
  B.used = true;
}
// state-variable filter (trapezoidal integration, stable under fast cutoff changes): .lp .bp (unity peak) .hp
function SVF(fc = 1000, q = 0.707) {
  const f = {
    ic1: 0, ic2: 0, k: 1, a1: 0, a2: 0, a3: 0, lp: 0, bp: 0, hp: 0,
    set(fc2, q2 = 0.707) { const g = Math.tan((Math.PI * clamp(fc2, 10, SR * 0.45)) / SR); f.k = 1 / q2; f.a1 = 1 / (1 + g * (g + f.k)); f.a2 = g * f.a1; f.a3 = g * f.a2; return f; },
    run(v0) { const v3 = v0 - f.ic2, v1 = f.a1 * f.ic1 + f.a2 * v3, v2 = f.ic2 + f.a2 * f.ic1 + f.a3 * v3; f.ic1 = 2 * v1 - f.ic1; f.ic2 = 2 * v2 - f.ic2; f.lp = v2; f.bp = v1 * f.k; f.hp = v0 - f.k * v1 - v2; return f; },
  };
  return f.set(fc, q);
}
// 2.7 s of seeded white noise; every sound reads it from its own seeded offset
function noiseTable(seed) { const R = RNG('noise', seed), a = new Float32Array(NM + 1); for (let i = 0; i <= NM; i++) a[i] = R.f() * 2 - 1; return a; }
// a band-passed noise click added into `a` at t0: 0.25 ms attack, exponential decay with time constant tau
function burst(a, t0, f, q, tau, g, noise, off) {
  const i0 = Math.max(0, Math.round(t0 * SR)), n = Math.min(a.length - i0, Math.ceil(tau * 8 * SR)), bp = SVF(f, q), at = Math.max(1, Math.round(0.00025 * SR));
  for (let i = 0; i < n; i++) a[i0 + i] += bp.run(noise[(off + i) & NM]).bp * Math.min(1, i / at) * Math.exp(-i / (tau * SR)) * g;
}

// ---------- keyboard ----------
// click Hz, click decay ms, body Hz, body decay ms, length s, body level vs click, peak level, rattle ticks
const KEYS = {
  key: { cf: [2600, 4800], ct: [1.1, 1.8], bf: [170, 280], bt: [7, 11], len: 0.045, body: 0.5, lvl: 0.2, rattle: 0 },
  space: { cf: [1900, 2800], ct: [1.5, 2.3], bf: [105, 150], bt: [13, 19], len: 0.085, body: 0.75, lvl: 0.24, rattle: 2 },
  enter: { cf: [2000, 3000], ct: [1.4, 2.2], bf: [85, 120], bt: [16, 24], len: 0.14, body: 0.9, lvl: 0.3, rattle: 4 },
  back: { cf: [3800, 5600], ct: [0.8, 1.2], bf: [240, 340], bt: [5, 8], len: 0.03, body: 0.35, lvl: 0.15, rattle: 0 },
};
function keySound(kind, R, noise) {
  const P = KEYS[kind], len = P.len, cf = R.r(...P.cf), ct = R.r(...P.ct) / 1000;
  // the switch: a band-passed noise click, then a smaller clack a moment later when the key bottoms out
  const click = arr(len);
  burst(click, 0, cf, R.r(1.1, 1.8), ct, 1, noise, R.i(0, NM));
  burst(click, R.r(0.0015, 0.0032), cf * R.r(0.6, 0.8), 1.3, ct * 0.8, R.r(0.35, 0.6), noise, R.i(0, NM));
  // big keys: the stabiliser wire rattles a few times and dies away
  for (let r = 0; r < P.rattle; r++) burst(click, R.r(0.012, 0.022) + r * R.r(0.007, 0.014), R.r(3500, 6000), 1.6, 0.0006, 0.4 * 0.7 ** r, noise, R.i(0, NM));
  // the body: a short low 'thock' (a sine that drops a little in pitch) and a puff of low-passed noise
  const bf = R.r(...P.bf), bt = R.r(...P.bt) / 1000, lp = SVF(R.r(700, 1100), 0.7), off = R.i(0, NM); let ph = R.r(0, TAU);
  const body = fill(len, (t, i) => { ph += (TAU * bf * (1 + 0.35 * Math.exp(-t / 0.004))) / SR; return (Math.sin(ph) * Math.exp(-t / bt) + lp.run(noise[(off + i) & NM]).lp * 1.4 * Math.exp(-t / 0.004)) * Math.min(1, i / 24); });
  const a = fadeEnds(mixdown(len, [click, 1], [body, P.body]), 0, 0.003), top = SVF(R.r(8500, 10500), 0.6);
  for (let i = 0; i < a.length; i++) a[i] = top.run(a[i]).lp; // plastic, not hiss: nothing much above ~10 kHz
  return norm(P.lvl * db(R.r(-2.5, 1.5)), a);
}

// ---------- terminal effects ----------
function printSound(R, noise, dur) {
  dur = clamp(dur ?? 0.25, 0.05, 6);
  const len = dur + 0.02, ticks = arr(len), n = Math.max(2, Math.round(dur * 60)), ph = R.r(0, TAU), rate = R.r(0.9, 1.8);
  for (let j = 0; j < n; j++) {
    const t0 = 0.001 + j / 60 + R.r(-0.0012, 0.0012), wob = (0.6 + 0.4 * Math.sin(ph + j * rate)) * R.r(0.7, 1), pins = R.i(2, 3);
    for (let p = 0; p < pins; p++) burst(ticks, Math.max(0, t0 + p * R.r(0.0005, 0.0011)), R.r(3000, 5200), 1.6, 0.0006, wob * (p ? 0.55 : 1), noise, R.i(0, NM));
  }
  // the carriage motor under the ticks: a low buzz
  const f0 = R.r(85, 105), lp = SVF(380, 0.8); let q = 0;
  const motor = fill(len, (t) => { q = (q + f0 / SR) % 1; return lp.run(2 * q - 1).lp * clamp(t / 0.006) * clamp((dur + 0.012 - t) / 0.03); });
  return mixdown(len, [ticks, 1], [motor, 0.12]);
}
function beepSound(f, dur) {
  f = clamp(f ?? 880, 60, 8000); dur = clamp(dur ?? 0.14, 0.03, 3);
  const hs = []; for (let h = 1; h <= 9 && h * f < 7000; h += 2) hs.push([h, 0.8 ** (h - 1) / h]); // soft square: odd harmonics, rolled off
  const N = Math.ceil(dur * SR), at = 0.003 * SR, rel = Math.min(0.03, dur * 0.3) * SR;
  return fill(dur, (t, i) => { let v = 0; for (const [h, g] of hs) v += g * Math.sin(TAU * f * h * t); return v * Math.max(0, Math.min(1, i / at, (N - 1 - i) / rel)) * (1 - (0.15 * i) / N); });
}
function bootSound(R, noise) {
  const L = 0.62; let p1 = 0, p3 = 0;
  const thump = fill(L, (t) => { p1 += (TAU * (45 + 50 * Math.exp(-t / 0.04))) / SR; return Math.sin(p1) * clamp(t / 0.002) * Math.exp(-t / 0.11); });
  // degauss: a 60 Hz family buzz that swells, rattles at 120 Hz and dies away
  const H = [[1, 1], [2, 0.8], [3, 0.55], [4, 0.4], [5, 0.3], [6, 0.22], [7, 0.15], [9, 0.1]];
  const degauss = fill(L, (t) => { let v = 0; for (const [h, g] of H) v += g * Math.sin(TAU * 60 * h * t + h); const env = t < 0.18 ? sm((t - 0.02) / 0.16) : Math.exp(-(t - 0.18) / 0.12) * clamp((0.6 - t) / 0.06); return v * (0.8 + 0.2 * Math.tanh(4 * Math.sin(TAU * 120 * t))) * env; });
  const rise = fill(L, (t) => { const k = sm((t - 0.05) / 0.5); p3 += (TAU * 220 * 4 ** k) / SR; return (Math.sin(p3) + 0.3 * Math.sin(2 * p3)) * clamp((t - 0.05) / 0.15) * clamp((0.6 - t) / 0.12); });
  const crackle = arr(L); for (let j = 0; j < 9; j++) burst(crackle, R.r(0.005, 0.3), R.r(2000, 7000), 1.4, 0.0005, R.r(0.3, 1), noise, R.i(0, NM));
  return fadeEnds(mixdown(L, [thump, 1], [degauss, 0.5], [rise, 0.22], [crackle, 0.3]), 0, 0.01);
}
function offSound(R, noise) {
  const L = 0.4; let p = 0;
  const zap = fill(L, (t) => { const k = clamp(t / 0.34); p += (TAU * 1400 * (55 / 1400) ** (k ** 0.6)) / SR; return (Math.sin(p) + 0.25 * Math.sin(3 * p)) * clamp(t / 0.002) * (1 - sm((t - 0.18) / 0.2)); });
  const click = arr(L); burst(click, 0, 2200, 1.2, 0.001, 1, noise, R.i(0, NM));
  const tail = arr(L); for (let j = 0; j < 6; j++) burst(tail, R.r(0.08, 0.36), R.r(2500, 6500), 1.5, 0.0005, R.r(0.3, 1), noise, R.i(0, NM));
  return fadeEnds(mixdown(L, [zap, 1], [click, 0.45], [tail, 0.18]), 0, 0.01);
}
// stepped sample-and-hold noise, crushed to 2-5 bits, gated in 8-30 ms chunks, with a little square-wave buzz
function glitchSound(R, noise, dur) {
  dur = clamp(dur ?? 0.18, 0.04, 2);
  const N = Math.ceil(dur * SR), aL = new Float32Array(N), aR = new Float32Array(N), oL = R.i(0, NM), oR = R.i(0, NM);
  let i = 0;
  while (i < N) {
    const seg = Math.max(64, Math.round(R.r(0.008, 0.03) * SR)), on = R.f() < 0.82, hold = R.pick([1, 2, 3, 5, 8, 13, 24, 40]), q = 2 ** (R.pick([2, 3, 4, 5]) - 1), amp = R.r(0.45, 1), bf = R.r(70, 320), bz = R.r(0, 0.45);
    let hl = 0, hr = 0;
    for (let j = 0; j < seg && i < N; j++, i++) {
      if (!on) continue;
      if (j % hold === 0) { hl = Math.round(noise[(oL + i) & NM] * q) / q; hr = Math.round(noise[(oR + i) & NM] * q) / q; }
      const sq = Math.sin((TAU * bf * j) / SR) >= 0 ? 1 : -1;
      aL[i] = (hl * (1 - bz) + sq * bz) * amp; aR[i] = (hr * (1 - bz) + sq * bz) * amp;
    }
  }
  // no rumble under ~100 Hz, no fizz over ~8.5 kHz, short fades at the ends
  for (const a of [aL, aR]) { const hp = SVF(100, 0.7), lp = SVF(8500, 0.7); for (let k = 0; k < N; k++) { hp.run(a[k]); a[k] = lp.run(hp.hp).lp; } fadeEnds(a, 0.002, 0.012); }
  return [aL, aR];
}
function blipSound(f) {
  f = clamp(f ?? 1320, 100, 8000); const L = 0.07; let p = 0;
  return fill(L, (t) => { p += (TAU * f * (1 + 0.02 * clamp(t / 0.01))) / SR; return (Math.sin(p) + 0.15 * Math.sin(2 * p)) * clamp(t / 0.0015) * Math.exp(-t / 0.018) * clamp((L - t) / 0.006); });
}
// band-passed noise (separate noise left and right) sweeping up and back down while it pans across
function whooshSound(R, noise, dur) {
  dur = clamp(dur ?? 0.5, 0.15, 4);
  const N = Math.ceil(dur * SR), aL = new Float32Array(N), aR = new Float32Array(N), fL = SVF(300, 0.9), fR = SVF(300, 0.9), oL = R.i(0, NM), oR = R.i(0, NM);
  const lo = R.r(220, 320), hi = R.r(2600, 3600), pk = 0.6, pan0 = R.sign() * 0.6;
  for (let i = 0; i < N; i++) {
    const k = i / N, up = k < pk, s = up ? Math.sin(((k / pk) * Math.PI) / 2) : Math.cos((((k - pk) / (1 - pk)) * Math.PI) / 2);
    if ((i & 15) === 0) { const fc = lo * (hi / lo) ** s; fL.set(fc, 0.9); fR.set(fc, 0.9); }
    const env = up ? (k / pk) ** 1.6 : s ** 1.5, [gl, gr] = panGains(pan0 * (1 - 2 * k));
    aL[i] = fL.run(noise[(oL + i) & NM]).bp * env * gl; aR[i] = fR.run(noise[(oR + i) & NM]).bp * env * gr;
  }
  return [aL, aR];
}
function thudSound(R, noise) {
  const L = 0.3; let p = 0;
  const tone = fill(L, (t) => { p += (TAU * (52 + 68 * Math.exp(-t / 0.03))) / SR; return Math.sin(p) * clamp(t / 0.001) * Math.exp(-t / 0.095) * clamp((L - t) / 0.03); });
  const lp = SVF(R.r(1100, 1600), 0.7), off = R.i(0, NM);
  const hit = fill(L, (t, i) => lp.run(noise[(off + i) & NM]).lp * Math.exp(-t / 0.006));
  const a = mixdown(L, [tone, 1], [hit, 0.35]), k = Math.tanh(1.8);
  for (let i = 0; i < a.length; i++) a[i] = Math.tanh(1.8 * a[i]) / k; // soft saturation for weight
  return a;
}
const LEVEL = { print: 0.16, beep: 0.2, boot: 0.42, off: 0.32, glitch: 0.25, blip: 0.14, whoosh: 0.3, thud: 0.45 };
// list: events already checked (0 <= t < duration) and sorted by time
function renderEvents(B, list, opts, seed, noise) {
  const sfxG = opts.sfxGain ?? 1, keyG = opts.keysGain ?? 1, warned = new Set();
  for (const e of list) {
    const ty = e.type, t = e.t, g = e.gain ?? 1, R = RNG(ty, e.i ?? `t${Math.round(t * 1000)}`, seed);
    if (KEYS[ty]) { const a = keySound(ty, R, noise); place(B, a, t, keyG * g, e.pan ?? R.r(-0.22, 0.22)); continue; }
    const s = sfxG * g;
    switch (ty) {
      case 'print': place(B, norm(LEVEL.print, printSound(R, noise, e.dur)), t, s, e.pan ?? R.r(-0.15, 0.15)); break;
      case 'beep': place(B, norm(LEVEL.beep, beepSound(e.f, e.dur)), t, s, e.pan ?? 0); break;
      case 'boot': place(B, norm(LEVEL.boot, bootSound(R, noise)), t, s, e.pan ?? 0); break;
      case 'off': place(B, norm(LEVEL.off, offSound(R, noise)), t, s, e.pan ?? 0); break;
      case 'blip': place(B, norm(LEVEL.blip, blipSound(e.f)), t, s, e.pan ?? R.r(-0.2, 0.2)); break;
      case 'thud': place(B, norm(LEVEL.thud, thudSound(R, noise)), t, s, e.pan ?? 0); break;
      case 'glitch': { const [l, r] = glitchSound(R, noise, e.dur); norm(LEVEL.glitch, l, r); place(B, l, t, s, 0, r); break; }
      case 'whoosh': { const [l, r] = whooshSound(R, noise, e.dur); norm(LEVEL.whoosh, l, r); place(B, l, t, s, 0, r); break; }
      default: if (!warned.has(ty)) { warned.add(ty); console.warn(`terminal-news audio: unknown event type "${ty}" (skipped)`); }
    }
  }
  return list.length;
}

// ---------- the CRT hum: a quiet 60 Hz bed with a faint electrical buzz, about -42 dBFS ----------
function addHum(L, R, n, seed, noise) {
  const P = 800, tab = new Float32Array(P), H = [[1, 1], [2, 0.7], [3, 0.22], [4, 0.14], [5, 0.07], [6, 0.05], [8, 0.025], [10, 0.015]];
  for (let i = 0; i < P; i++) { let v = 0; for (const [h, g] of H) v += g * Math.sin((TAU * h * i) / P + h * 0.9); tab[i] = v; } // one 60 Hz period = 800 samples
  let rms = 0; for (let i = 0; i < P; i++) rms += tab[i] * tab[i]; rms = Math.sqrt(rms / P);
  const k = db(-42) / rms, Rh = RNG('hum', seed), p1 = Rh.r(0, TAU), p2 = Rh.r(0, TAU), off = Rh.i(0, NM), lp = SVF(1500, 0.7);
  let wob = 1;
  for (let i = 0; i < n; i++) {
    if ((i & 63) === 0) { const t = i / SR; wob = 1 + 0.06 * Math.sin(TAU * 0.13 * t + p1) + 0.04 * Math.sin(TAU * 0.37 * t + p2); }
    const m = 0.5 + 0.5 * tab[(i * 2) % P] / 2.6, buzz = lp.run(noise[(off + i) & NM]).lp * m * m * m * 0.012;
    const v = tab[i % P] * k * wob + buzz;
    L[i] += v; R[i] += v * 0.97;
  }
}

// ---------- music (drawn in JS sample by sample, like the effects) ----------
const OSC = { sine: 0, sawtooth: 1, square: 2, triangle: 3 };
// PolyBLEP: rounds off the jump in a saw or square wave so the note doesn't alias
function blep(t, dt) { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; }
// one synth note drawn into bus B at time t: oscillators -> SVF low-pass (swept or slowly moving) -> amp envelope -> pan
//   o: { f, dur, types, mix, det (cents), gain, a, d, s, r, cut, cut2, cutT, q, pan, pluck, lfo: { rate, depth, ph } }
//   pluck: the amp falls exponentially to -60 dB over dur; otherwise attack a, decay d to s, hold to dur, release r
function voice(B, t, o) {
  // every option becomes a plain number or typed array first, so the sample loop stays fast for every note shape
  const a = Math.max(0.0005, o.a ?? 0.01), g = o.gain ?? 0.1, rel = Math.max(0.001, o.r ?? 0.1), dur = Math.max(0.01, o.dur), pluck = o.pluck ? 1 : 0;
  const i0 = Math.round(t * SR), n = Math.min(Math.ceil((pluck ? a + dur : dur + rel) * SR), B.n - i0); if (n <= 0 || i0 < 0) return;
  const names = o.types || ['sawtooth'], K = names.length, types = new Int32Array(K), mix = new Float64Array(K), dt = new Float64Array(K), ph = new Float64Array(K);
  for (let k = 0; k < K; k++) { types[k] = OSC[names[k]] ?? 1; mix[k] = (o.mix || [])[k] ?? 1; dt[k] = (o.f * 2 ** (((o.det || [])[k] ?? 0) / 1200)) / SR; }
  const q = o.q ?? 0.7, cut = o.cut ?? 2000, sweep = o.cut2 ? 1 : 0, cut2 = o.cut2 || cut, cutT = o.cutT ?? 0.15, flt = SVF(cut, q), [gl, gr] = panGains(o.pan ?? 0);
  const lfoRate = o.lfo ? o.lfo.rate : 0, lfoDepth = o.lfo ? o.lfo.depth : 0, lfoPh = o.lfo ? o.lfo.ph ?? 0 : 0, moving = sweep || lfoDepth ? 1 : 0;
  const s = o.s ?? 0.8, d = Math.max(0.001, Math.min(o.d ?? 0.2, dur - a - 0.002)), kd = -6.9 / dur;
  for (let i = 0; i < n; i++) {
    const tt = i / SR;
    if (moving && (i & 15) === 0) {
      let fc = sweep ? (tt < cutT ? cut * (cut2 / cut) ** (tt / cutT) : cut2) : cut;
      fc += lfoDepth * Math.sin(TAU * lfoRate * (t + tt) + lfoPh); // absolute time: every pad shares one LFO
      flt.set(fc > 30 ? fc : 30, q);
    }
    let x = 0;
    for (let k = 0; k < K; k++) {
      const p = ph[k], w = dt[k]; let v;
      switch (types[k]) {
        case 0: v = Math.sin(TAU * p); break;
        case 1: v = 2 * p - 1 - blep(p, w); break;
        case 2: v = (p < 0.5 ? 1 : -1) + blep(p, w) - blep(p >= 0.5 ? p - 0.5 : p + 0.5, w); break;
        default: v = 1 - 4 * Math.abs(p - 0.5); // triangle: its corners alias very little
      }
      x += mix[k] * v; const np = p + w; ph[k] = np >= 1 ? np - 1 : np;
    }
    const env = pluck ? (tt < a ? tt / a : Math.exp(kd * (tt - a)))
      : tt < a ? tt / a : tt < a + d ? 1 + ((s - 1) * (tt - a)) / d : tt < dur ? s : s * Math.max(0, 1 - (tt - dur) / rel);
    const v = flt.run(x).lp * env * g;
    B.L[i0 + i] += v * gl; B.R[i0 + i] += v * gr;
  }
  B.used = true;
}
// sidechain-style pumping: the bus dips by `depth` at each time (kicks) and recovers with time constant tau
function pumpBus(B, times, depth = 0.4, att = 0.012, tau = 0.1) {
  for (let j = 0; j < times.length; j++) {
    const i0 = Math.round(times[j] * SR), i1 = Math.min(B.n, j + 1 < times.length ? Math.round(times[j + 1] * SR) : i0 + Math.round(0.9 * SR));
    for (let i = Math.max(0, i0); i < i1; i++) { const x = (i - i0) / SR, k = 1 - depth * (x < att ? x / att : Math.exp(-(x - att) / tau)); B.L[i] *= k; B.R[i] *= k; }
  }
}
// seeded noise impulse response: exponential decay to -60 dB at rt60, darker as it decays, optional early taps
function makeIR(ac, sec, rt60, key, damp = 0.55, pre = 0.012, early = null) {
  const n = Math.ceil(sec * SR), ir = ac.createBuffer(2, n, SR), p0 = Math.round(pre * SR);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c), R = RNG('ir', key, c); let lp = 0;
    for (let i = p0; i < n; i++) { const t = (i - p0) / SR, x = (R.f() * 2 - 1) * Math.exp((-6.9 * t) / rt60); lp += (x - lp) * (1 - damp * Math.min(1, 0.3 + t / rt60)); d[i] = lp; }
    if (early) for (const [ms, g] of early) { const j = Math.round((ms * (c ? 1.13 : 1) * SR) / 1000); if (j < n) d[j] += g * (c ? 0.9 : 1); }
  }
  return ir;
}
function kickSample(noise) {
  const L = 0.42; let p = 0;
  const body = fill(L, (t) => { p += (TAU * (46 + 74 * Math.exp(-t / 0.028))) / SR; return Math.sin(p) * clamp(t / 0.0012) * Math.exp(-t / 0.13) * clamp((L - t) / 0.05); });
  const click = arr(L), lp = SVF(1800, 0.7); for (let i = 0; i < 240; i++) click[i] = lp.run(noise[(777 + i) & NM]).lp * Math.exp(-i / (0.002 * SR));
  return mixdown(L, [body, 1], [click, 0.18]);
}
function hatSample(noise, R, tau, len) {
  const hp = SVF(R.r(7200, 8400), 0.8), bp = SVF(R.r(9500, 11000), 1.3), off = R.i(0, NM);
  return norm(1, fill(len, (t, i) => { const x = noise[(off + i) & NM]; hp.run(x); bp.run(x); return (hp.hp * 0.7 + bp.bp * 0.5) * clamp(t / 0.0006) * Math.exp(-t / tau) * clamp((len - t) / 0.005); }));
}
function bleepSample(f, len) { let p = 0; return fill(len + 0.01, (t) => { p += (TAU * f) / SR; return Math.sin(p) * clamp(t / 0.001) * Math.exp(-t / (len / 3)) * clamp((len + 0.01 - t) / 0.005); }); }

// wire: ~100 bpm minor news bed. Hats from bar 1, kick (+ pumping) from bar 2, arpeggio from bar 3.
const WIRE_PATS = [[0, 2, 4, 2, 3, 5, 4, 2], [0, 1, 2, 4, 3, 2, 1, 2], [2, 0, 3, 1, 4, 2, 5, 3]];
function wireMusic(c) {
  const { T, D, noise, seed, beat, bar, nBars, duration, prog, root } = c;
  const KICK = kickSample(noise), HATS = [0, 1, 2, 3].map((v) => hatSample(noise, RNG('hat', v, seed), 0.011, 0.05)), OPEN = hatSample(noise, RNG('ohat', seed), 0.07, 0.25), kicks = [];
  for (let b = 0; b < nBars; b++) {
    const t0 = b * bar; if (t0 >= duration) break;
    const ch = prog[b % prog.length], pat = WIRE_PATS[RNG('pat', Math.floor(b / 4), seed).i(0, WIRE_PATS.length - 1)], thin = b % 8 === 7; // every 8th bar breathes
    for (let s = 0; s < 16; s++) {
      const tt = t0 + (s * beat) / 4; if (tt >= duration) break;
      if (thin && s % 2) continue;
      const v = [0.55, 0.22, 0.85, 0.22][s % 4] * (0.85 + 0.15 * RNG('hv', b, s, seed).f());
      if (b % 4 === 3 && s === 14) place(D, OPEN, tt, 0.1, 0.15); else place(D, HATS[s % 4], tt, 0.11 * v, s % 2 ? 0.18 : -0.12);
    }
    if (b >= 1) for (const q of [0, 2]) { const tk = t0 + q * beat; if (tk < duration) { place(D, KICK, tk, 0.32); kicks.push(tk); } }
    // pad: the bar's chord, held
    ch.forEach((m, j) => voice(T, t0, { f: MIDI(root + 12 + m), dur: bar, types: ['sawtooth', 'triangle'], mix: [0.55, 1], det: [-9, 8], a: 0.3, d: 0.6, s: 0.7, r: 0.5, cut: 1100, q: 0.4, gain: 0.06, pan: [-0.35, 0.05, 0.35][j] ?? 0 }));
    // bass: eighths on the chord root with an octave bounce, a few left out
    for (let s = 0; s < 8; s++) {
      const tt = t0 + (s * beat) / 2; if (tt >= duration) break;
      if (s && RNG('bass', b, s, seed).f() < 0.12) continue;
      voice(T, tt, { f: MIDI(root - 12 + ch[0] + (s % 4 === 3 ? 12 : 0)), dur: beat * 0.42, pluck: true, types: ['sawtooth', 'sine'], mix: [0.6, 1], a: 0.004, cut: 700, cut2: 160, cutT: 0.12, q: 1.1, gain: 0.13 });
    }
    if (b < 2) continue;
    const tones = [...ch, ...ch.map((x) => x + 12)];
    for (let s = 0; s < 8; s++) {
      const tt = t0 + (s * beat) / 2; if (tt >= duration) break;
      voice(T, tt, { f: MIDI(root + 12 + tones[pat[s] % tones.length]), dur: beat * 0.46, pluck: true, types: ['square', 'sawtooth'], mix: [0.6, 0.45], det: [0, 7], a: 0.003, cut: 2400, cut2: 380, cutT: 0.11, q: 2.2, gain: 0.075, pan: s % 2 ? 0.28 : -0.28 });
    }
  }
  pumpBus(T, kicks);
}
// mainframe: slow ambient. A drone for the whole piece, pads every 2 bars, sparse computer bleeps.
function mainMusic(c) {
  const { T, seed, beat, bar, nBars, duration, prog, root } = c;
  // drone: two detuned saws on the root, a sine an octave below, a soft fifth; the low-pass breathes slowly
  voice(T, 0, { f: MIDI(root), dur: duration, types: ['sawtooth', 'sawtooth', 'sine', 'triangle'], mix: [0.5, 0.5, 0.6, 0.3], det: [-6, 7, -1200, 700], a: Math.min(3, duration / 2), d: 0.001, s: 1, r: 0.05, cut: 330, q: 0.9, lfo: { rate: 0.055, depth: 120 }, gain: 0.1 });
  for (let b = 0; b < nBars; b += 2) {
    const t0 = b * bar; if (t0 >= duration) break;
    const ch = prog[(b / 2) % prog.length];
    ch.forEach((m, j) => voice(T, t0, { f: MIDI(root + 12 + m), dur: bar * 2, types: ['triangle', 'sawtooth'], mix: [1, 0.3], det: [-5, 9], a: 1.6, d: 1.2, s: 0.8, r: 2, cut: 900, q: 0.6, gain: 0.04, pan: (j / Math.max(1, ch.length - 1) - 0.5) * 0.8, lfo: { rate: 0.08, depth: 300 } }));
  }
  const scale = [0, 3, 5, 7, 10]; // minor pentatonic
  for (let s = 0; ; s++) {
    const tt = 1.2 + (s * beat) / 4; if (tt >= duration - 0.3) break;
    const Rb = RNG('bleep', s, seed); if (Rb.f() > 0.14) continue;
    const k = Rb.i(1, 3), base = Rb.i(0, 9), step = Rb.pick([1, 2, -1]);
    for (let q = 0; q < k; q++) {
      const deg = base + q * step, oct = Math.floor(deg / 5), m = root + 24 + scale[((deg % 5) + 5) % 5] + 12 * oct;
      place(T, bleepSample(MIDI(m), Rb.r(0.035, 0.08)), tt + q * Rb.r(0.05, 0.08), Rb.r(0.05, 0.085), Rb.r(-0.6, 0.6));
    }
  }
}
// calm: warm pads, a soft bass and a slow plucked arpeggio, no drums
function calmMusic(c) {
  const { T, seed, beat, bar, nBars, duration, prog, root } = c;
  for (let b = 0; b < nBars; b++) {
    const t0 = b * bar; if (t0 >= duration) break;
    const ch = prog[b % prog.length];
    ch.forEach((m, j) => voice(T, t0, { f: MIDI(root + 12 + m), dur: bar, types: ['triangle', 'sine'], mix: [1, 0.5], det: [-4, 5], a: 0.8, d: 0.6, s: 0.85, r: 1.2, cut: 950, q: 0.5, gain: 0.04, pan: (j / Math.max(1, ch.length - 1) - 0.5) * 0.7 }));
    voice(T, t0, { f: MIDI(root - 12 + ch[0]), dur: bar, types: ['sine', 'triangle'], mix: [1, 0.35], a: 0.25, d: 0.5, s: 0.8, r: 0.6, cut: 420, gain: 0.08 });
    if (b < 1) continue;
    const tones = [ch[0], ch[1], ch[2], ch[0] + 12, ch[1] + 12], pat = [0, 1, 2, 3, 4, 3, 2, 1];
    for (let s = 0; s < 8; s++) {
      const tt = t0 + (s * beat) / 2; if (tt >= duration) break;
      if (s && RNG('carp', b, s, seed).f() < 0.15) continue;
      voice(T, tt, { f: MIDI(root + 12 + tones[pat[s]]), dur: 1.0, pluck: true, types: ['triangle', 'sine'], mix: [0.8, 0.35], det: [0, 1200], a: 0.006, cut: 1700, cut2: 650, cutT: 0.5, q: 0.7, gain: 0.05, pan: s % 2 ? 0.22 : -0.22 });
    }
  }
}
// chord progressions are semitones from the root; the seed picks one progression and one root per piece
const MOODS = {
  wire: { bpm: 100, roots: [45, 50, 52, 43], verb: 0.2, trim: 0.785, drums: true, make: wireMusic,
    progs: [[[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]], [[0, 3, 7], [-4, 0, 3], [-7, -4, 0], [-5, -2, 2]], [[0, 3, 7], [-2, 2, 5], [-4, 0, 3], [-5, -1, 2]]] },
  mainframe: { bpm: 72, roots: [45, 43, 47], verb: 0.38, trim: 0.79, make: mainMusic, progs: [[[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -4, 0, 3], [-2, 2, 5, 9]]] },
  calm: { bpm: 76, roots: [48, 46, 50], verb: 0.42, trim: 0.846, make: calmMusic, progs: [[[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 5]]] },
};
// Draws the mood into AudioBuffers, then: tones -> reverb -> wet; (tones + drums) + wet -> high-pass -> voice-room
// dip -> trim -> fade -> dest. Every point where signals add up has at most 2 inputs: Chrome adds a node's inputs in
// an order that can change between runs, and 3+ float inputs added in another order differ in the last bits.
// the music dips under the big effects (boot, off, thud, whoosh, glitch) so they land without the limiter squashing them
const DUCK = { boot: [0.6, 4], off: [0.4, 5], thud: [0.3, 5], whoosh: [null, 3], glitch: [null, 3] };
function duckCurve(len, events) {
  let g = null;
  for (const e of events) {
    const D = DUCK[e.type]; if (!D) continue;
    g = g || new Float32Array(len).fill(1);
    const dur = D[0] ?? clamp(e.dur ?? (e.type === 'whoosh' ? 0.5 : 0.18), 0.05, 4), depth = 10 ** (-D[1] / 20), i0 = Math.round((e.t - 0.015) * SR), i1 = Math.round((e.t + dur) * SR), i2 = i1 + Math.round(0.25 * SR);
    for (let i = Math.max(0, i0); i < Math.min(len, i2); i++) { const k = i < i0 + 720 ? (i - i0) / 720 : i < i1 ? 1 : 1 - (i - i1) / (i2 - i1), v = 1 - (1 - depth) * k; if (v < g[i]) g[i] = v; }
  }
  return g;
}
function buildMusic(ac, dest, len, duration, name, opts, seed, noise, events) {
  const M = MOODS[name], R = RNG('music', name, seed), beat = 60 / M.bpm;
  const bus = () => { const b = ac.createBuffer(2, len, SR); return { b, L: b.getChannelData(0), R: b.getChannelData(1), n: len, used: false }; };
  const c = { noise, seed, duration, beat, bar: beat * 4, prog: M.progs[R.i(0, M.progs.length - 1)], root: M.roots[R.i(0, M.roots.length - 1)], T: bus(), D: M.drums ? bus() : null };
  c.nBars = Math.ceil(duration / c.bar);
  M.make(c);
  const dk = duckCurve(len, events);
  if (dk) for (const B of [c.T, c.D]) if (B && B.used) for (let i = 0; i < len; i++) { B.L[i] *= dk[i]; B.R[i] *= dk[i]; }
  const src = (B) => { const s = ac.createBufferSource(); s.buffer = B.b; s.start(0); return s; };
  const tones = src(c.T), verb = ac.createConvolver(), wet = ac.createGain(), s1 = ac.createGain(), s2 = ac.createGain();
  const hp = ac.createBiquadFilter(), eq = ac.createBiquadFilter(), trim = ac.createGain(), fade = ac.createGain();
  verb.buffer = makeIR(ac, 2.6, 2.2, `${name}|${seed}`); wet.gain.value = M.verb; trim.gain.value = M.trim;
  hp.type = 'highpass'; hp.frequency.value = 32; hp.Q.value = 0.7;
  eq.type = 'peaking'; eq.frequency.value = 1500; eq.Q.value = 0.75; eq.gain.value = -4.5;
  tones.connect(verb); verb.connect(wet);
  tones.connect(s1); if (c.D && c.D.used) src(c.D).connect(s1);
  s1.connect(s2); wet.connect(s2);
  s2.connect(hp); hp.connect(eq); eq.connect(trim); trim.connect(fade); fade.connect(dest);
  const g = Math.max(0, opts.musicGain ?? 1), fi = clamp(opts.fadeIn ?? 0.6, 0.001, duration / 2), fo = clamp(opts.fadeOut ?? 2, 0.001, duration / 2);
  fade.gain.setValueAtTime(0, 0); fade.gain.linearRampToValueAtTime(g, fi); fade.gain.setValueAtTime(g, duration - fo); fade.gain.linearRampToValueAtTime(0, duration);
}

// ---------- master: limiter, edge fades, WAV ----------
// look-ahead peak limiter: gain falls ~1.5 ms before a peak over the ceiling and recovers over ~120 ms
function limit(L, R, n, ceil) {
  const g = new Float32Array(n); let low = 1;
  for (let i = 0; i < n; i++) { const a = Math.abs(L[i]), b = Math.abs(R[i]), p = a > b ? a : b; g[i] = p > ceil ? ceil / p : 1; if (g[i] < low) low = g[i]; }
  if (low >= 1) return 1;
  const kA = 1 - Math.exp(-1 / (0.0015 * SR)), kR = 1 - Math.exp(-1 / (0.12 * SR));
  for (let i = n - 2; i >= 0; i--) { const v = g[i + 1] + (1 - g[i + 1]) * kA; if (v < g[i]) g[i] = v; }
  for (let i = 1; i < n; i++) { const v = g[i - 1] + (1 - g[i - 1]) * kR; if (v < g[i]) g[i] = v; }
  for (let i = 0; i < n; i++) { L[i] *= g[i]; R[i] *= g[i]; }
  return low;
}
function edgeFade(L, R, n) {
  const a = Math.min(n, Math.round(0.004 * SR)), b = Math.min(n, Math.round(0.012 * SR));
  for (let i = 0; i < a; i++) { const k = i / a; L[i] *= k; R[i] *= k; }
  for (let i = 0; i < b; i++) { const k = i / b, j = n - 1 - i; L[j] *= k; R[j] *= k; }
}
function encodeWav(L, R, n) {
  const bytes = new Uint8Array(44 + n * 4), v = new DataView(bytes.buffer);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 4, true);
  let nan = 0;
  const q = (x) => { if (x !== x) { nan++; return 0; } return Math.round((x > 1 ? 1 : x < -1 ? -1 : x) * 32767); };
  for (let i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, q(L[i]), true); v.setInt16(o + 2, q(R[i]), true); }
  lastStats.nan = nan;
  return base64(bytes);
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64(u8) {
  const A = new Uint8Array(64); for (let i = 0; i < 64; i++) A[i] = B64.charCodeAt(i);
  const n = u8.length, out = new Uint8Array(Math.ceil(n / 3) * 4); let o = 0, i = 0;
  for (; i + 2 < n; i += 3) { const x = (u8[i] << 16) | (u8[i + 1] << 8) | u8[i + 2]; out[o++] = A[x >> 18]; out[o++] = A[(x >> 12) & 63]; out[o++] = A[(x >> 6) & 63]; out[o++] = A[x & 63]; }
  if (i < n) { const two = i + 1 < n, x = (u8[i] << 16) | ((two ? u8[i + 1] : 0) << 8); out[o++] = A[x >> 18]; out[o++] = A[(x >> 12) & 63]; out[o++] = two ? A[(x >> 6) & 63] : 61; out[o++] = 61; }
  return new TextDecoder('latin1').decode(out);
}

export async function renderScore(duration, opts = {}, events = []) {
  const T0 = performance.now();
  opts = opts || {};
  duration = Math.max(0, Number(duration) || 0);
  const n = Math.ceil(duration * SR), len = Math.max(1, n), seed = String(opts.seed ?? 'tn');
  const want = opts.mood ?? 'wire', mood = want === 'none' || want === false ? 'none' : MOODS[want] ? want : 'wire';
  if (mood !== want && want !== false) console.warn(`terminal-news audio: unknown mood "${want}", using wire`);
  const ac = new OfflineAudioContext(2, len, SR), noise = noiseTable(seed);
  const list = (Array.isArray(events) ? events : []).map((e, idx) => ({ e, idx, t: e ? Number(e.t) : NaN }))
    .filter((x) => Number.isFinite(x.t) && x.t >= 0 && x.t < duration).sort((a, b) => a.t - b.t || a.idx - b.idx).map((x) => ({ ...x.e, t: x.t }));
  if (mood !== 'none' && duration > 0.05) buildMusic(ac, ac.destination, len, duration, mood, opts, seed, noise, list);
  // effects: drawn sample by sample into one AudioBuffer, played dry + a touch of small-room reverb (2-input sum)
  const fxb = ac.createBuffer(2, len, SR), FX = { L: fxb.getChannelData(0), R: fxb.getChannelData(1), n: len, used: false };
  const nEv = renderEvents(FX, list, opts, seed, noise);
  if (FX.used) {
    const s = ac.createBufferSource(), room = ac.createConvolver(), wet = ac.createGain(), sum = ac.createGain();
    s.buffer = fxb; room.buffer = makeIR(ac, 0.35, 0.28, `room|${seed}`, 0.45, 0.003, [[5, 0.5], [9, 0.35], [14, 0.28], [21, 0.2], [29, 0.12]]); wet.gain.value = 0.12;
    s.connect(sum); s.connect(room); room.connect(wet); wet.connect(sum); sum.connect(ac.destination); s.start(0);
  }
  const T1 = performance.now();
  const out = await ac.startRendering();
  const T2 = performance.now();
  const L = out.getChannelData(0), R = out.getChannelData(1);
  if (opts.hum !== false) addHum(L, R, len, seed, noise);
  const peakBefore = peakOf(L, R), limiterMinGain = limit(L, R, len, CEIL);
  edgeFade(L, R, n);
  const wav = encodeWav(L, R, n);
  Object.assign(lastStats, { mood, events: nEv, peakBefore, limiterMinGain, buildMs: Math.round(T1 - T0), renderMs: Math.round(T2 - T1), totalMs: Math.round(performance.now() - T0) });
  return wav;
}

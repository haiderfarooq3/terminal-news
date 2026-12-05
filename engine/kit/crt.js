// terminal-news crt: the tube. One WebGL2 pass turns the flat glass canvas into a curved CRT screen: barrel curve,
// rounded corners in a dark bezel, scanlines that bright text glows over, phosphor bloom (two blurred copies),
// a little colour fringing toward the edges, grain, a slow refresh band, vignette, a faint glass reflection, plus
// the timed effects (power on/off, glitch tear, vertical roll, flash). Written from scratch for this skill.
// Deterministic: noise is hashed from the frame number, never the clock.
const VS = `#version 300 es
in vec2 p; out vec2 vUv;
void main() { vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D uGlass, uBloomA, uBloomB;
uniform vec2 uRes;
uniform float uFrame, uTime, uCurve, uScan, uScanN, uVig, uBA, uBB, uNoise, uGlitch, uRoll, uFlash, uChroma, uCorner, uPower, uRefl, uFlick, uBezelK;
uniform vec3 uBezel, uTint;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 warp(vec2 uv) {
  vec2 c = uv * 2.0 - 1.0; float asp = uRes.x / uRes.y;
  vec2 q = vec2(c.x * asp, c.y); float r2 = dot(q, q) / (1.0 + asp * asp);
  c *= (1.0 + uCurve * r2) / (1.0 + uCurve * 0.18);
  return c * 0.5 + 0.5;
}
// signed distance (px) to the rounded glass rectangle: negative inside
float glassDist(vec2 uv) {
  vec2 px = (uv - 0.5) * uRes; vec2 hs = 0.5 * uRes - vec2(uBezelK);
  float r = uCorner * min(uRes.x, uRes.y);
  vec2 d = abs(px) - (hs - vec2(r));
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
void main() {
  vec2 uv = vUv;
  // power on/off: the picture squeezes into a bright horizontal line, then a dot
  float pw = clamp(uPower, 0.0, 1.0), sy = max(0.004, smoothstep(0.28, 1.0, pw)), sx = max(0.004, smoothstep(0.0, 0.3, pw));
  vec2 puv = vec2(0.5 + (uv.x - 0.5) / sx, 0.5 + (uv.y - 0.5) / sy);
  vec2 w = warp(puv);
  if (uGlitch > 0.0) {
    float band = floor(w.y * 42.0), fr = floor(uFrame / 2.0), h = hash12(vec2(band, fr));
    if (h > 1.0 - 0.5 * uGlitch) w.x += (hash12(vec2(band * 1.7, fr + 3.0)) - 0.5) * 0.09 * uGlitch;
    float big = hash12(vec2(floor(w.y * 7.0), fr + 11.0)); if (big > 1.0 - 0.25 * uGlitch) w.x += (big - 0.5) * 0.05 * uGlitch;
  }
  float rolled = w.y + uRoll; float rbar = 0.0;
  if (uRoll != 0.0) { rbar = smoothstep(0.03, 0.0, abs(fract(rolled) - 0.0)); rolled = fract(rolled); }
  vec2 s = vec2(w.x, rolled);
  float gd = glassDist(w);
  vec2 ca = (s - 0.5) * uChroma / uRes.x * vec2(1.0, 0.35);
  vec3 col = vec3(texture(uGlass, s + ca).r, texture(uGlass, s).g, texture(uGlass, s - ca).b);
  vec3 bl = texture(uBloomA, s).rgb * uBA + texture(uBloomB, s).rgb * uBB;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float sc = 0.5 + 0.5 * cos(s.y * uScanN * 6.2831853);
  col *= mix(1.0, mix(1.0 - uScan, 1.0, sc), 1.0 - 0.6 * clamp(lum * 1.5, 0.0, 1.0));
  col += bl * (1.0 - 0.25 * (1.0 - sc));
  float band = fract(uTime * 0.09) * 1.3 - 0.15; col *= 1.0 + 0.045 * exp(-pow((s.y - band) * 8.0, 2.0));
  col *= uFlick;
  float gf = floor(uFrame / 2.0); col += (hash12(gl_FragCoord.xy + vec2(gf * 17.0, gf * 5.0)) - 0.5) * uNoise;
  col *= 1.0 - rbar * 0.85;
  vec2 vv = (w - 0.5) * vec2(uRes.x / max(uRes.x, uRes.y), uRes.y / max(uRes.x, uRes.y)); col *= 1.0 - uVig * dot(vv, vv) * 2.4;
  col += uFlash * uTint * 0.35;
  // the glass: a faint reflection and the dark rim where it meets the bezel
  float refl = uRefl * smoothstep(0.75, 0.0, length((uv - vec2(0.18, 0.1)) * vec2(1.0, 1.7)));
  col += vec3(refl);
  col *= smoothstep(0.0, -26.0, gd) * 0.35 + 0.65 * smoothstep(1.0, -3.0, gd);
  // power on/off brightness and the outside of the squeezed picture
  float inPw = step(0.0, puv.x) * step(puv.x, 1.0) * step(0.0, puv.y) * step(puv.y, 1.0);
  col = col * inPw * (1.0 + 2.5 * (1.0 - smoothstep(0.25, 1.0, pw))) + (1.0 - inPw) * vec3(0.0);
  // bezel outside the glass: dark plastic with a soft inner shade
  float inside = smoothstep(1.0, -1.0, gd);
  vec3 bez = uBezel * (1.0 - 0.5 * smoothstep(0.0, 40.0, gd));
  col = mix(bez, col, inside);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export function makeCRT(canvas, W, H) {
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false, premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('crt shader: ' + gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('crt link: ' + gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const T = [tex(0), tex(1), tex(2)];
  gl.uniform1i(gl.getUniformLocation(prog, 'uGlass'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'uBloomA'), 1); gl.uniform1i(gl.getUniformLocation(prog, 'uBloomB'), 2);
  const U = {}; for (const n of ['uRes', 'uFrame', 'uTime', 'uCurve', 'uScan', 'uScanN', 'uVig', 'uBA', 'uBB', 'uNoise', 'uGlitch', 'uRoll', 'uFlash', 'uChroma', 'uCorner', 'uPower', 'uRefl', 'uFlick', 'uBezelK', 'uBezel', 'uTint']) U[n] = gl.getUniformLocation(prog, n);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.viewport(0, 0, W, H);
  return {
    gl,
    draw(glass, bloomA, bloomB, u) {
      [glass, bloomA, bloomB].forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, T[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); });
      gl.uniform2f(U.uRes, W, H);
      for (const [k, v] of Object.entries(u)) { const L = U[k]; if (!L) continue; if (Array.isArray(v)) gl.uniform3f(L, v[0], v[1], v[2]); else gl.uniform1f(L, v); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

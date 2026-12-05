// ELIZA, 1966: the showcase piece for terminal-news. Facts and quotes: sources.md.
// Conversations shown as ELIZA sessions are the ones Weizenbaum printed in his January 1966 paper
// (ELIZA printed its replies in capitals and without question marks: on that system '?' deleted the line).
const { scenes, split, G } = window.TERM;

// a sentence that a scan highlight walks over word by word; key words stay lit (inverse video)
function scan(S, lines, keys, o = {}) {
  const t0 = o.at ?? 0, step = o.step ?? 0.16; let idx = 0;
  const words = lines.map((L) => L.split(' ').map((w) => ({ w, i: idx++ })));
  S.sfx('print', t0, { dur: idx * step });
  return S.draw((B, t, api) => {
    words.forEach((ws, li) => {
      const text = ws.map((x) => x.w).join(' '), c0 = api.col('center', text.length), r = api.row((o.row ?? 0) + li * (o.gap ?? 1));
      let x = c0;
      for (const { w, i } of ws) {
        const st = t0 + i * step, key = keys.includes(w), lit = t >= st && t < st + step, found = key && t >= st;
        if (found) B.put(x, r, w, { fg: 'bg', bg: 'hi', born: st, heat: 0.6 });
        else if (lit) B.put(x, r, w, { fg: 'bg', bg: 'dim' });
        else B.put(x, r, w, { fg: 'fg', born: t0, heat: 0.4 });
        x += w.length + 1;
      }
    });
  }, { at: t0, name: 'scan' });
}

// a person at a desk typing into a terminal, drawn in code and turned into ASCII by S.ascii
function deskScene(x, w, h) {
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
  const u = w / 100, g = (y0, y1, a, b) => { const gr = x.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, a); gr.addColorStop(1, b); return gr; };
  // desk
  x.fillStyle = '#9a9a9a'; x.fillRect(6 * u, h * 0.68, 88 * u, h * 0.06); x.fillRect(12 * u, h * 0.74, 5 * u, h * 0.26); x.fillRect(83 * u, h * 0.74, 5 * u, h * 0.26);
  // terminal: a box with a glowing screen
  x.fillStyle = '#bdbdbd'; x.beginPath(); x.roundRect(56 * u, h * 0.2, 34 * u, h * 0.48, 3 * u); x.fill();
  x.fillStyle = g(h * 0.25, h * 0.6, '#ffffff', '#d0d0d0'); x.beginPath(); x.roundRect(60 * u, h * 0.26, 26 * u, h * 0.3, 2 * u); x.fill();
  // keyboard
  x.fillStyle = '#e0e0e0'; x.fillRect(46 * u, h * 0.63, 26 * u, h * 0.05);
  // person: head, back, arm reaching to the keys, chair
  x.fillStyle = '#777'; x.fillRect(14 * u, h * 0.42, 4 * u, h * 0.4); x.fillRect(10 * u, h * 0.78, 22 * u, h * 0.04);
  x.fillStyle = g(h * 0.15, h * 0.8, '#ffffff', '#8a8a8a');
  x.beginPath(); x.ellipse(30 * u, h * 0.24, 7.5 * u, h * 0.11, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.roundRect(19 * u, h * 0.36, 18 * u, h * 0.38, 7 * u); x.fill();
  x.lineCap = 'round'; x.strokeStyle = '#cfcfcf'; x.lineWidth = 5 * u; x.beginPath(); x.moveTo(32 * u, h * 0.45); x.lineTo(44 * u, h * 0.6); x.lineTo(52 * u, h * 0.62); x.stroke();
}

// ---- hook ----
split('hook', 'people', 1, 'secrets');
split('hook', 'understood', 1, 'nothing');
scenes.hook = (S) => {
  S.banner('1966', { at: 0.45, row: 1, reveal: 'type', dur: 0.7 });
  S.print(['CAMBRIDGE, MASSACHUSETTS'], { at: 1.2, row: 5, align: 'center', color: 'dim' });
};
scenes.secrets = (S) => {
  S.type("I've never told anyone this", { at: 0, row: 1, cps: 24, delay: 0.05 });
  S.type('please keep it between us', { at: 1.25, row: 4, cps: 26, delay: 0.05 });
  S.cam.zoom({ from: 1, to: 1.05 });
};
scenes.nothing = (S) => {
  S.print(['UNDERSTANDING'], { at: 0, row: 1, align: 'center', color: 'dim' });
  S.draw((B, t, api) => { const s = '[' + '.'.repeat(16) + ']  0%'; B.put(api.col('center', s.length), api.row(3), s, { fg: 'fg', born: 0, heat: 0.4 }); }, { at: 0.05, name: 'bar0' });
  S.alert('NOTHING', { at: 'nothing', row: 6 });
};

// ---- name ----
split('name', 'Joseph', 1, 'author');
scenes.name = (S) => {
  S.type('run ELIZA', { at: 0, row: 0, cps: 20, delay: 0.05 });
  S.banner('ELIZA', { at: 'ELIZA', row: 2, reveal: 'rain', dur: 0.5 });
};
scenes.author = (S) => {
  S.box({ at: 0, row: 1, w: 22, h: 6, title: 'AUTHOR', style: 'double' });
  S.print(['JOSEPH', 'WEIZENBAUM'], { at: 0.2, row: 2, align: 'center', color: 'hi', gap: 0.25 });
  S.print(['MIT, 1964-66'], { at: 'MIT', row: 5, align: 'center', color: 'fg' });
};

// ---- typed: the first lines of the 1966 sample conversation ----
scenes.typed = (S) => {
  S.text('SESSION 1', { at: 0, row: 0, col: 'center', color: 'dim' });
  S.type('Men are all alike.', { at: 0.15, row: 2, cps: 16 });
  S.print(['IN WHAT WAY'], { at: S.at('typed', 2) - 0.1, row: 4, cps: 22, color: 'hi' });
};

// ---- trick: key words, then the swap ----
scenes.trick = (S) => {
  S.text('SCANNING FOR KEY WORDS', { at: 0, row: 0, col: 'center', color: 'dim' });
  scan(S, ['MY BOYFRIEND MADE', 'ME COME HERE'], ['MY', 'ME'], { at: 0.25, row: 2, step: 0.17, gap: 1 });
  S.table([['MY', 'YOUR'], ['ME', 'YOU']], { at: 'flipped', row: 5, header: false, widths: [6, 8], gap: 0.12 });
};

// ---- example: the real exchange from the paper ----
scenes.example = (S) => {
  S.type('Well, my boyfriend made me come here.', { at: 0.1, row: 1, cps: 22 });
  S.print(['YOUR BOYFRIEND MADE YOU COME HERE'], { at: S.at('said') + 0.15, row: 5, cps: 26, color: 'hi' });
};

// ---- stock: no key word ----
scenes.stock = (S) => {
  S.type('Hmm.', { at: 0.05, row: 1, cps: 12 });
  S.print(['PLEASE GO ON'], { at: S.at('please') - 0.1, row: 3, cps: 22, color: 'hi' });
};

// ---- doctor: the therapist script turns it back into a question ----
scenes.doctor = (S) => {
  S.text(' SCRIPT: DOCTOR ', { at: 0, row: 0, col: 'center', color: 'hi', inv: true });
  S.type("They're always bugging us about something or other.", { at: 0.2, row: 2, cps: 26 });
  S.print(['CAN YOU THINK OF A SPECIFIC EXAMPLE'], { at: S.at('everything') - 0.1, row: 6, cps: 30, color: 'hi' });
};

// ---- secretary ----
split('secretary', 'leave', 1, 'leave');
scenes.secretary = (S) => {
  S.ascii(deskScene, { at: 0, row: 0, h: 9, mode: 'blocks', reveal: 'scan', dur: 0.9 });
};
scenes.leave = (S) => {
  S.box({ at: 0, row: 1, w: 20, h: 5, title: 'PRIVATE', style: 'heavy', color: 'fg' });
  S.print(['PLEASE LEAVE', 'THE ROOM'], { at: 0.15, row: 2, align: 'center', color: 'hi', gap: 0.2 });
  S.alert('SESSION IN USE', { at: 'alone', row: 7, beep: true });
};

// ---- shock: the warning ----
scenes.shock = (S) => {
  S.cut('glitch');
  S.alert('WARNING', { at: 0.1, row: 0 });
  S.print(['IT MATCHES WORDS.'], { at: 'warning', row: 3, align: 'center', cps: 26, color: 'fg' });
  S.print(['IT DOES NOT', 'UNDERSTAND THEM.'], { at: 'mistake', row: 5, align: 'center', cps: 26, color: 'hi' });
};

// ---- today: the name ----
scenes.today = (S) => {
  S.cut('roll');
  S.banner('ELIZA', { at: 'name', row: 0, reveal: 'wipe', dur: 0.35, thud: false });
  S.banner('EFFECT', { at: 'effect', row: 4, reveal: 'wipe', dur: 0.4 });
};

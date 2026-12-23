// terminal-news starter: one scene per voice line (scenes.<line id>), split a line into more shots with
// split(lineId, word, n, newKey). Rows count from the first stage row (0); col 'center' centres a block.
// Times are seconds into the shot or spoken words ('numbers' = when the narrator says "numbers").
const { scenes, split, G } = window.TERM;

scenes.hook = (S) => {
  const cmd = S.type('news --today', { at: 0.05, row: 0 });
  S.banner('NEWS', { at: cmd.end, row: 2, reveal: 'type' });
  S.callout('TYPED LIVE', { at: 'say', row: 7 });
};

split('parts', 'numbers', 1, 'numbers');
scenes.parts = (S) => {
  S.type('run --demo', { at: 0, row: 0, cps: 22 });
  S.box({ at: 0.3, row: 2, w: Math.min(24, G.stageCols), h: 8, title: 'DEMO', style: 'round' });
  S.print(['> loading parts', '> drawing cells', '> ready'], { at: 0.6, row: 3, col: 'center', gap: 0.25 });
};
scenes.numbers = (S) => {
  S.counter(1966, { at: 0.1, row: 0, big: true, dur: 0.9, fmt: (v) => String(Math.round(v)) });
  S.bars([{ label: 'TYPED', value: 92 }, { label: 'DRAWN', value: 64 }, { label: 'PRINTED', value: 38 }], { at: 'charts', row: 5, width: 18, suffix: '%' });
};

scenes.local = (S) => {
  S.ascii((x, w, h) => { const g = x.createRadialGradient(w * 0.42, h * 0.38, 2, w / 2, h / 2, w * 0.46); g.addColorStop(0, '#fff'); g.addColorStop(1, '#000'); x.fillStyle = g; x.beginPath(); x.arc(w / 2, h / 2, Math.min(w, h) * 0.46, 0, Math.PI * 2); x.fill(); }, { at: 0, row: 0, w: 16, h: 8 });
  S.alert('100% LOCAL', { at: 'code', row: 9 });
};

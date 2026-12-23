---
name: "terminal-news"
description: "Make a narrated retro CRT terminal video: a glowing green, amber or white phosphor screen where commands type themselves out as the narrator speaks, output prints line by line, dot-matrix banners and numbers count up, bar charts, sparklines, braille plots, tables and ASCII or block pictures draw in, and the narration types itself out as captions with a block cursor; curved glass, scanlines, bloom, glitch cuts and keyboard sounds. Free and local: Canvas 2D plus one WebGL pass in headless Chromium, Phonon or Kokoro voice, whisper.cpp word timing, ffmpeg. 9:16 and 16:9 from the same piece. Use for AI news Shorts, computing history, dev-tool explainers, 'how it works' stories told as a terminal session, or when the user asks for a retro terminal, hacker screen or CRT look."
argument-hint: "[topic or story] [9:16 | 16:9]"
---

# terminal-news

You make 30-90 s videos (or 3-4 minute ones) that play out on an old CRT terminal. The voice is the clock: each spoken line is a shot, and inside a shot things happen on spoken words. Commands type themselves (with key clicks), output prints, big dot-matrix words and numbers land, charts draw, and the narration types itself out at the bottom as captions. The tube does the rest: curved glass, scanlines, phosphor bloom, a flash of fresh phosphor on every new character, a slow refresh band, glitch and roll cuts, power on at the start and off at the end.

Everything runs through `bin/terminal-news.mjs` in this skill folder. Call it `TN="node <this skill dir>/bin/terminal-news.mjs"`. Pieces live in the user's project, e.g. `<project>/pieces/<name>/`.

## 0. Setup check
`$TN doctor` checks Node, ffmpeg, Playwright + Chromium, WebGL2, whisper-cli + model and the narrator, and prints the fix for anything missing. No Phonon yet? `$TN voice --setup` installs it once (free, Python 3.9 or newer). The older Kokoro voices are optional: set `KOKORO_PY` to a Python that has `kokoro-onnx` and `soundfile` if `python` on PATH doesn't.

## 1. Script (facts first)
- 10-14 lines for a 45-60 s Short (about 3 words a second), 30-45 lines for 3-4 minutes. One idea per line. Open on a hook with a date, a number or a surprising claim.
- Check every claim against two reliable sources (for news: the primary source, with its date) and keep the list for the description. When sources disagree, use the safer number or cut it.
- Write digits in `text` (they show in the captions) and the spoken form in `say` when the narrator would misread them: `{ "id": "year", "text": "In 1966,", "say": "In nineteen sixty-six," }`.
- Put the script in `voice/script.json`: `{ "lead": 0.5, "tail": 1.2, "lines": [{ "id": "hook", "text": "...", "after": 0.3 }] }`. A line id can't be `voice`. Keep `lead` >= 0.45 s: the tube powers on in the first 0.4 s.

## 2. Voice + timing
`$TN new <project>/pieces/<name>` copies the starter (`--from eliza` copies the full worked example). Edit the script, then `$TN voice <piece> [--voice Preston] [--speed 1.1]`.
- The narrator writes one take per line, `voice.mjs` joins them, `align.mjs` times every word with whisper.cpp, one line at a time.
- Read the `align: N/M words heard` line (aim for 90%+). Reword anything misheard and redo just those lines with `--only id1,id2`; a line faster than ~3.5 words a second sounds rushed: give it `"speed": 1.0` in script.json and redo it.
- **The narrator** is Phonon, a small voice model that runs on the CPU and reads English only. The default here is `Preston` at speed 1.1: crisp and low, like a newsreader. Others: `Miles` (drops low and comes back up: stories, twists, how things work), `Juniper` (a warm woman's voice: gentle and personal stories), `Sterling` (a showman: old newsreels, ads), `Micah` (bright and quick: light, funny videos). Pick one with `--voice`, or put `"voice": "Juniper"` at the top of script.json; a line can have its own `"voice"` and `"speed"`. Phonon reads a year the way people say it (1849 is "eighteen forty-nine"); for a count, write 1,849 with the comma.
- **One line again:** `--only id1` keeps the voice of the lines around it, and `--seed 2` gives another reading. Put `"seed": 2` on that line in script.json to keep that reading when the whole script is read again.
- **Kokoro** still reads when a script or `--voice` names a Kokoro voice (`am_michael`, `af_heart`, `bm_george` ...), with `--engine kokoro`, when a line isn't in English (Kokoro then reads it with English sounds), and when Phonon isn't installed.

## 3. Scenes
Write `story.js` in the piece folder: `const { scenes, split, G } = window.TERM;` then one `scenes.<line id> = (S) => { ... }` per line. Cut inside a line with `split(lineId, word, n, newKey)` and add `scenes[newKey]`. Aim for a new shot every 1.5-3 s. Read `examples/eliza/story.js` first.

### The grid
The screen is a grid of character cells (VT323, a free terminal font). 9:16 has 26 columns, 16:9 has 56 (left-aligned text starts at the edge of a centred 42-column page). Between the status bar and the captions sit the STAGE rows: `row` options count from the first stage row (0) and there are 10 of them in both formats (`G.stageRows`). `col` is a cell column, `'center'` (default for most elements) centres the block, `'left'`/`'right'` use the safe edges. In 9:16, rows in the lower half must stay left of the Shorts buttons, so centred blocks there are at most ~20 cells wide; elements size themselves to fit (`S.fitW(row, nRows)` tells you the room).
- Each shot's content is centred vertically on the stage by default (`S.valign('top')` keeps your rows as written), so write rows from 0 and don't worry about the empty space.
- Times are seconds into the shot or a spoken word of the shot's line: `at: 'boyfriend'` (the nth time: `S.at('typed', 2)`). Every element returns itself; `.end` is when it finishes, so you can chain: `const c = S.type('ls', { row: 0 }); S.print(['a', 'b'], { at: c.end, row: 2 });`.
- Colours are preset names: `fg` (the phosphor), `dim`, `hi` (white-hot), `accent`, `ok`, `warn`, `err`, `info`, `bg`; or any CSS colour.

### Elements
- `S.type(text, { at, row, col, prompt: '> ', cps: 17, color: 'hi', enter: true, cursor: true, keepCursor, width, delay })`: a command typed key by key with click sounds and a jittered rhythm, then Enter. Long text wraps under itself.
- `S.print(lines, { at, row, col, align: 'center', gap: 0.09, cps: 0, color, inv, width, wrap })`: output lines (strings or `{ text, color, inv }`), one after another with a teletype rattle; `cps > 0` types each line out.
- `S.text(str | lines, { at, until, row, col, color, inv, bg })`: static text; `inv: true` = inverse video.
- `S.banner(text, { at, row, reveal: 'type' | 'wipe' | 'rain' | 'instant', dur, color: 'hi', size })`: big dot-matrix letters (5x7 dots per letter, about 3 rows tall). Short words: a 9:16 frame fits about 6 letters.
- `S.counter(value, { at, row, dur, from, big, fmt, prefix, suffix, decimals })`: a number that counts up (`big: true` = dot-matrix digits). Years need `fmt: (v) => String(Math.round(v))` (no thousands comma).
- `S.callout(text, { at, row, big })`: an inverse-video pill for a spoken number or name; `big` = a wiped banner.
- `S.alert(text, { at, row, beep: true, blink: true })`: blinking inverse line with the terminal bell.
- `S.box({ at, row, col, w, h, title, style: 'light' | 'heavy' | 'double' | 'round', reveal: 'trace', fill })`: a panel frame drawn around; `.inner` = `{ col, row, w, h }` for content (rows are stage rows).
- `S.table(rows, { at, row, widths, header: true, style })`: a box-drawn table printed row by row.
- `S.bars(items, { at, row, width, max, dur, stagger, gap: 2, suffix, decimals, fmt })`: horizontal bar chart (`{ label, value, color, text }`); bars grow and values count up.
- `S.spark(values, { at, row, width, label })`, `S.plot(values | fn, { at, row, w, h, dur, min, max, axis })`: sparkline (▁▂▃▅▇) and braille line chart.
- `S.progress({ at, dur, row, width, label, done })`: `[████░░░░] 54%` with blips, then the done word.
- `S.loading(text, { at, dur, row, done: 'OK' })`: braille spinner, then `... OK`.
- `S.ascii(src, { at, row, w, h, mode: 'ascii' | 'blocks' | 'braille', reveal: 'scan' | 'type' | 'fade' | 'instant', ramp, threshold, invert })`: a picture made of characters. `src` is a drawing function `(ctx, w, h) => {}` (white on black, drawn in code) or the name of an image listed in piece.json `"images": { "moon": "media/moon.png" }` (public domain or CC0 only, credited). `blocks` gives the clearest silhouettes, `braille` the finest detail, `ascii` the classic look.
- `S.cursor({ at, row, col })`, `S.draw((B, t, api) => { B.put(api.col('center', 5), api.row(2), 'HELLO', { fg: 'hi', bg: 'fg' }) })` for anything custom (absolute cells via `api.col`/`api.row`), `S.clear(at)` wipes everything added before it.
- Screen effects: `S.glitch(at, dur)`, `S.flash(at)`, `S.roll(at)`; the cut INTO a shot: `S.cut('flash' | 'glitch' | 'roll' | 'none')` (default flash, a quick brightness kick).
- Camera: every shot drifts in 2.5%; `S.cam.zoom({ from: 1, to: 1.06, focus: [col, row] })` pushes in on a cell; captions and the status bar never move.
- Status bar: piece.json `"status": { "left": "MIT 1966", "right": "ELIZA" }`, per shot `S.status(left, right)` or `S.status(false)`. Captions: `S.captions({ hide: true })` for a shot.

### Look (piece.json)
`"palette": "green" | "amber" | "ice" | "ansi"` (ansi = a modern dark terminal with colour), `"colors": { ... }` to override, `"crt": { "curve": 0.05, "scan": 0.34, "scanPx": 5, "bloomA": 0.6, "bloomB": 0.4, "noise": 0.035, "chroma": 2.4, "vignette": 0.32, "reflect": 0.03 }` or `"crt": false` for a flat screen, `"haze": 0.3`, `"drift": 1.025`, `"boot": false` / `"off": false` to skip the power on/off, `"grid": { "cols": 26 }` / `"gridWide": { "cols": 56, "page": 42 }`, `"captions": { "uppercase": true, "cursor": true, "maxChars": 18 }` or `"captions": false`, `"music": { "mood": "wire" | "mainframe" | "calm" | "none" }`, `"musicDb": -13`.

## 4. Check, then export
- `$TN still <piece> shots sheet.png --scale 0.25 --cols 7` renders every shot (60% in); `late` (90% in) and `early` (15%) catch typing that hasn't finished before the cut. Add `--format 16:9` for the wide cut. Look at the sheets.
- `$TN check <piece> [--format 16:9] [--all]` must say `text: PASS`, `cells: PASS` and `deterministic: true` in each format you export. It fails text or pictures outside the safe zone (9:16: y 0.08-0.80, x 0.05-0.95 and left of 0.86 in the lower half), anything below the last stage row or in the caption band, captions overlapping anything, two elements writing the same cell, text running off the grid, banners covering text, and frames that differ between two renders. Fix the scene, not the check.
- `$TN export <piece> out.mp4 [--format 16:9]` renders 1080x1920 (or 1920x1080) at 30 fps, H.264 + AAC at about -14 LUFS (music ducked under the voice), writes `out.srt` from the word times and deletes the frame cache.
- You can't hear the mix: run whisper on the final MP4 and say so; ask the user to listen once.

## 5. Deliver
Give the MP4 and SRT paths, the shot sheet, the check result, the weakest shot and the source list. Never post anywhere without the user's go-ahead.

## Gotchas
- Typing takes time: a 40-character command at 17 cps needs ~2.6 s. If a reply must land on a spoken word, start the command early or type faster (`cps: 24-30`), and check the `late` sheet for text that is still typing at the cut.
- Rows are limited (10 per shot): one idea per shot, 2-5 short lines. Long sentences wrap; wrapped lines are fine for typed input, not for headlines.
- Deterministic only: no `Math.random()` or the clock in a scene; use `window.TERM.util.RNG(...)` and the shot time.
- Show quotes as quotes, with the source in the description. Pictures from `S.ascii` drawn in code are fine; photos must be public domain or CC0.
- Don't clone a channel's signature look or a real product's UI. This is a generic retro terminal drawn from scratch.

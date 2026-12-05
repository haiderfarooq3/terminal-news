# terminal-news

Narrated videos that play out on an old green-screen terminal, made entirely in code on your own computer. A Claude Code skill.

Commands type themselves out with key clicks while the narrator speaks, output prints line by line, big dot-matrix words and numbers land, bar charts and braille plots draw in, and the narration types itself out as captions with a block cursor. The picture goes through a CRT pass: curved glass, scanlines, phosphor glow, a flash of fresh phosphor on every new character, glitch and roll cuts, and the tube powering on and off.

Free and local: Canvas 2D plus one WebGL shader in headless Chromium, the Kokoro voice, whisper.cpp word timing and ffmpeg. No paid APIs, no stock footage, no cloud models. 9:16 Shorts and 16:9 videos come from the same piece.

![Frames from the example piece](docs/demo-frames.jpg)

Demo Short: [People told their secrets to a 1966 chatbot](https://youtube.com/shorts/n9Ao8WibEXo) (ELIZA, 1966; public from December 14, 2026).

Write-up: https://haiderfarooq.dev/blog/terminal-news-retro-crt-terminal-videos-in-code

A 540x960 preview of the example is in [docs/demo.mp4](docs/demo.mp4).

## What you can put on the screen

- typed commands with a jittered typing rhythm, key clicks and Enter
- printed output, tables and panels drawn with box characters
- dot-matrix banners and counters (a 5x7 dot font made for this skill)
- bar charts, sparklines, progress bars, spinners and braille line charts
- pictures made of characters: classic ASCII, solid block pixels or braille dots, from a drawing in code or a public-domain image
- alerts, callouts and inverse-video highlights that land on spoken words
- four looks: green, amber, ice (white-blue) and ansi (a modern dark terminal in colour)

## Install

You need Node 18+, ffmpeg, and for the voice Kokoro (`pip install kokoro-onnx soundfile` plus the model files) and whisper.cpp with `ggml-base.en.bin`.

```
git clone https://github.com/haiderfarooq3/terminal-news ~/.claude/skills/terminal-news
cd ~/.claude/skills/terminal-news
npm install
npx playwright install chromium
node bin/terminal-news.mjs doctor
```

`doctor` checks everything and prints the fix for whatever is missing.

## Use it

Ask Claude Code for "a terminal-style Short about ..." and it follows SKILL.md. By hand:

```
TN="node ~/.claude/skills/terminal-news/bin/terminal-news.mjs"
$TN new pieces/my-story --from eliza      # or without --from for the small starter
# write voice/script.json (one line per shot) and story.js (one scene per line)
$TN voice pieces/my-story                 # Kokoro takes + whisper.cpp word times
$TN still pieces/my-story shots sheet.png --scale 0.25 --cols 7
$TN check pieces/my-story                 # safe zones, caption band, cell clashes, determinism
$TN export pieces/my-story out.mp4        # 1080x1920, H.264 + AAC, about -14 LUFS, plus out.srt
$TN export pieces/my-story wide.mp4 --format 16:9
```

A scene is a few lines of JavaScript:

```js
const { scenes, split } = window.TERM;
scenes.hook = (S) => {
  S.banner('1966', { at: 0.45, row: 1 });
  const cmd = S.type('Men are all alike.', { at: 'typed', row: 5 });
  S.print(['IN WHAT WAY'], { at: cmd.end, row: 7, color: 'hi' });
};
```

`examples/eliza` is the full example: a 45-second Short about ELIZA, the 1966 chatbot, with its sources in `sources.md`.

## Tested on

- Windows 11, Intel Iris Xe (Chromium through ANGLE/Direct3D 11): about 20 ms a frame, a 45 s Short renders in under a minute.
- macOS and Linux: the same commands should work (the GPU flags for Metal and Vulkan are in place), but they haven't been tested yet. If something breaks, open an issue.

## Notes

- Check every fact you put on screen; the example lists a source for each line.
- Pictures from files must be public domain or CC0, credited in the description.
- The look is a generic retro terminal drawn from scratch. Credits and licences of what it uses are in NOTICE.md.

## License

MIT, see LICENSE. Bundled font: VT323 (SIL Open Font License 1.1).

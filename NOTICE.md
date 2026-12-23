# Notices

terminal-news is MIT licensed (see LICENSE). It uses, but does not include, these open source projects:

- Playwright (Apache-2.0), installed by `npm install`, drives headless Chromium. Every frame is drawn with the browser's Canvas 2D API and one WebGL2 shader pass.
- Phonon, installed separately, for the voice: the `phonon-31m-en` model and its voices by Gradium (Apache-2.0, https://huggingface.co/gradium/phonon-31m-en and https://huggingface.co/gradium/phonon-voices) and the `ptts` package that runs them (MIT or Apache-2.0, https://github.com/gradium-ai/xn-ptts). Only this English 31m model: Gradium's other sizes are CC BY-NC.
- Kokoro (kokoro-onnx, MIT; Kokoro-82M weights, Apache-2.0), installed separately, optional, for the older voices and lines that aren't in English.
- whisper.cpp (MIT), installed separately, for word timing.
- ffmpeg (LGPL/GPL builds), installed separately, for encoding.

Bundled:

- `engine/fonts/VT323-Regular.ttf`: VT323 by Peter Hull and The VT323 Project Authors, SIL Open Font License 1.1 (`engine/fonts/VT323-OFL.txt`).
- `tools/voice.mjs`, `tools/align.mjs`, `tools/kokoro_lines.py`, `tools/server.mjs` and the frame/check/export flow in `tools/render.mjs` come from toon-pov, cel-story and paper-reel (MIT, Haider Farooq). `tools/voice.mjs` was itself adapted from the MIT-licensed animate skill by cth9191 (https://github.com/cth9191/animate), Copyright (c) 2026 cth9191.

Written for this skill: the cell grid and elements (`engine/kit/term.js`), the glyph kit (`engine/kit/glyphs.js`: the 5x7 dot-matrix font, box drawing, block and braille characters, ASCII sampling), the CRT shader (`engine/kit/crt.js`), the captions (`engine/kit/hud.js`) and the synthesized score and sound effects (`engine/kit/audio.js`). No code was taken from cool-retro-term, libretro/RetroArch shaders or any other CRT project.

No footage, images, fonts or music from anyone else are used beyond the above: every frame is drawn in code and the sound is synthesized at render time. The example piece quotes the sample conversation Joseph Weizenbaum printed in his 1966 paper (sources in `examples/eliza/sources.md`).

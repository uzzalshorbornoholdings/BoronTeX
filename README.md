<p align="center">
  <img src="src/images/borontex-logo.png" width="140" alt="BoronTeX logo">
</p>

<h1 align="center">BoronTeX</h1>

<p align="center">
  <b>Offline-first, open-source LaTeX editor that runs entirely in the browser.</b><br>
  Live preview · On-device PDF · AI LaTeX Copilot · Media Studio · No account, no server.
</p>

<p align="center">
  <a href="https://www.gnu.org/licenses/gpl-3.0.html"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3"></a>
  <img src="https://img.shields.io/badge/offline-capable-yes-green.svg" alt="offline capable">
  <img src="https://img.shields.io/badge/zero--install-browser--only-mint.svg" alt="zero install">
</p>

<p align="center">
  <img src="src/docs/images/manual-workspace.png" width="800" alt="BoronTeX workspace screenshot">
</p>

By **Dining Philosophers** — Uzzal Chandra Boissha (System Architect) and Md. Mosaddek Al Hameem (Full Stack Developer).

---

## What is this?

BoronTeX is a free, open-source LaTeX editor that runs entirely in the browser with zero installation, live preview, and on-device PDF export. It combines a CodeMirror-powered editor with LaTeX autocomplete, offline spellcheck, twelve templates, and instant client-side compilation via latex.js and KaTeX. An AI LaTeX Copilot helps fix errors, explain code, and generate tables, figures, and slides, while the Media Studio creates AI images, flowcharts, and TikZ figures. Everything works offline after the first load, with autosave, share links, and a privacy mode that stops all network features on demand. Licensed under GPLv3, it keeps your code private — preview and PDF never touch a server, only the AI prompts you explicitly send.

## Features

- **Live preview** — recompiles on every keystroke (650 ms debounce), latex.js primary engine + built-in fallback renderer, KaTeX math
- **On-device PDF** — export via html2pdf (fully offline), `window.print()` fallback
- **Smart editor** — 200+ LaTeX command autocomplete, offline spellcheck (10k-word dictionary, embedded for `file://`), symbols / snippets / 12 templates
- **AI LaTeX Copilot** — chat, fix-errors, explain, generate, complete (streaming), optional own OpenAI-compatible endpoint + key
- **Media Studio** — AI images (style presets, seeds), Mermaid flowcharts (SVG/PNG export), TikZ figures (sandboxed render), on-device figure gallery
- **Logs tab** — syntax + spelling report, session log, one-click log download
- **Privacy mode** — one click on the logo kills every network/AI feature; violet Tor-inspired theme
- **Offline-first** — all CDN libraries cached after first online load; autosaves to the browser; shareable `#tex=` links
- **Hidden telemetry** — 7 clicks on the logo opens a local-only diagnostics dump (never uploaded) for bug reports
- **Mobile ready** — three-column layout collapses to overlays at 390 px

## Quick start

**Option A — double-click (Windows):**
Double-click `run.bat` (requires [Python](https://www.python.org/downloads/) with "Add to PATH"). The app opens at `http://localhost:8000`.

**Option B — any OS:**
```bash
python serve.py        # or: python serve.py 8080
# open http://localhost:8000
```

**Option C — just open it:**
Open `index.html` directly in a browser. Editor, preview and PDF work; the local server (A/B) is recommended for correct UTF-8 headers and the same-origin AI proxy.

> Why `serve.py` instead of `python -m http.server`? Plain http.server sends no charset header, so ✓ — … ⚡ render as mojibake, and it maps `.js` inconsistently. `serve.py` sends `charset=utf-8` for all text and adds a localhost-only AI proxy (`/__borontex_ai`, `/__borontex_img`) for restricted networks.

## Project structure

```
BoronTeX/
├── index.html              # App shell (topbar, editor, preview, AI drawer, modals)
├── run.bat / serve.py      # Standalone launcher + UTF-8 static server
├── src/
│   ├── app.js              # ALL application logic (single module, banner-guided)
│   ├── styles.css          # Apple-style design system (dark / light / privacy themes)
│   ├── dict.js             # Embedded offline dictionary (for file:// contexts)
│   ├── words-en.txt        # 10k-word spellcheck source
│   ├── images/             # Brand logo
│   ├── docs/               # User manual + screenshots + security audit
│   ├── README.md           # Developer/contributor notes
│   └── SOP.md              # Novice step-by-step procedure (read before modifying)
└── docs/
    └── SDLC-Report.pdf     # Full SDLC documentation for this project
```

> **Contributing?** Read `src/SOP.md` first — it maps every task to the exact file, banner and function. Never put raw LaTeX in `index.html` or `main.pjs` (template control chars), never use native `confirm()`/`alert()` (use `askConfirm()`), and verify with the 2-minute test matrix after every change.

## Tech stack

| Layer | Technology | Purpose |
|---|---|---|
| Editor | CodeMirror 5.65 (stex) | Syntax highlight, brackets, autocomplete (textarea fallback) |
| Math | KaTeX 0.16.9 | All `$…$` / `$$…$$` rendering |
| LaTeX engine | latex.js 0.12.6 (pinned) + `smartTexToHtml` fallback | Local document rendering |
| PDF | html2pdf.js (html2canvas + jsPDF) | On-device PDF export |
| Diagrams | Mermaid 10, TikZJax (sandboxed iframe) | Flowcharts, TikZ figures |
| AI text / image | Perchance `ai-text-plugin` / `text-to-image-plugin` (hosted) or any OpenAI-compatible endpoint | Copilot + Media Studio |
| Storage | localStorage (autosave) + IndexedDB (figures) + LZ-String `#tex=` links | Persistence + sharing |

The hosted edition additionally uses the Perchance generator platform (`main.pjs` + plugins); this repo is the standalone edition — same code, no account needed.

## SDLC

The project followed a seven-phase iterative SDLC — Planning → Requirement Analysis → Design → Implementation → Testing → Deployment → Maintenance — with testing feeding defects back into implementation and maintenance feeding feedback into planning. The full report (phase details, architecture and pipeline diagrams, test matrix, roadmap) is in [`docs/SDLC-Report.pdf`](docs/SDLC-Report.pdf).

## Screenshots

| Workspace | AI Copilot | Media Studio |
|---|---|---|
| ![](src/docs/images/manual-workspace.png) | ![](src/docs/images/manual-ai.png) | ![](src/docs/images/manual-media-diagram.png) |

More in the [illustrated user manual](src/docs/user-manual.html): tools, logs, info/privacy, mobile layout, help cheatsheet.

## License

Free and open-source software under the **GNU General Public License v3 (GPLv3)** — free to use, study, modify and share.
Full text: [`LICENSE`](LICENSE) · https://www.gnu.org/licenses/gpl-3.0.html

BoronTeX, Copyright (C) 2026 Uzzal Chandra Boissha, Md. Mosaddek Al Hameem.

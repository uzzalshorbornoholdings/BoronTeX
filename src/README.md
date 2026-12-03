# BoronTeX — Online LaTeX Editor (by Dining Philosophers)

> New here or modifying the code? Read `src/SOP.md` first — it is the
> step-by-step novice procedure (understand → locate → modify → verify),
> written to match the guide comments inside every source file.
> Security posture: see `src/docs/SECURITY-AUDIT.md` (2026-11-26 audit:
> sinks traced, SVG sanitizer, privacy engine gates, file-size caps).
> End-user help: `src/docs/user-manual.html` — illustrated SOP/User Manual
> (9 real screenshots, linked from the app Info tab, printable).

BoronTeX is an open-source, lightweight, multi-platform LaTeX editor with
real-time client-side compilation — a zero-install web solution featuring a
modular code editor, live syntax preview, an AI-integrated writing assistant,
and on-device PDF generation. Licensed under the GNU General Public License
v3 (GPLv3) — BoronTeX, Copyright (C) 2026 Uzzal Chandra Boissha,
Md. Mosaddek Al Hameem. Full license: https://www.gnu.org/licenses/gpl-3.0.html
(see the Info tab in the app for the license notice).

Contributors:
- [Uzzal Chandra Boissha](https://uzzal-portfolio.github.io/portfolio/) — System Architect of BoronTeX
- Md. Mosaddek Al Hameem — Full Stack Developer of BoronTeX

Web-based LaTeX editor with realtime preview, client-side PDF export
(works offline after first load), and an AI LaTeX copilot.

## Files
- `main.pjs` — `$meta` + `generateText = {import:ai-text-plugin}` /
  `generateImage = {import:text-to-image-plugin}` only.
  Keep LaTeX OUT of pjs lists: `{ } [ ] ^` are template control chars and
  will throw template errors. Default document lives in `src/app.js`.
- `index.html` — app shell (topbar with BoronTeX logo, tools/editor/preview
  columns, AI drawer, help modal). IMPORTANT: visible text nodes in index.html
  are template-processed, so never put literal LaTeX with `{...}`/`[...]`
  in static HTML — the help cheatsheet cells are filled at runtime from
  `src/app.js` (`data-cheat`).
- `src/images/borontex-logo.png` — brand logo (dining-philosophers table).
  Also uploaded as `$meta.icon` for the tab/listing icon.
- `src/styles.css` — Apple-style design system: system fonts
  (-apple-system / SF Pro / SF Mono with fallbacks), semantic color tokens —
  palette follows shorbornoholdings.com: dark = deep teal (`#052128` bg,
  `#07313b` panels, sea-foam `#9ebac1` muted text, mint `#c1ffb4` accent with
  dark ink) and light = warm white (`#f3f6f7` bg, white panels, deep teal
  `#0c5263` accent with white ink), segmented `.tabs`, `.btn.primary` solid blue as the single primary
  action with soft-tint PDF/AI/Media buttons and status pills,
  `focus-visible` rings, 40px touch targets on mobile,
  `prefers-reduced-motion` support. Blur is limited to the topbar (with solid
  fallback) for performance. NOTE: `.card{display:flex}` beats plain
  `.preview-col{display:none}`, so responsive hiding uses higher-specificity
  `.layout > .preview-col` selectors.
- `src/dict.js` — embedded offline dictionary (`window.__boronDict`, built from
  `src/words-en.txt`). Loaded before `src/app.js` so spellcheck works on
  `file://` and in the standalone zip where `fetch(words-en.txt)` is blocked.
  Rebuild it from `words-en.txt` if the word list changes.
- `src/standalone/` — NOT part of the hosted app: `serve.py` (UTF-8 +
  `file://`-safe local server with optional same-origin AI proxy
  `/__borontex_ai`, `/__borontex_img`, `/__borontex_ping` used only on
  localhost) and `run.bat` (double-click launcher). The standalone zip also
  prepends `<!DOCTYPE html>` + `<meta charset="utf-8">` to `index.html`.
- `src/app.js` — all logic (IIFE, exposes `window.BoronTeX`, with
  `window.TeXForge` kept as a legacy alias). Theme via
  `applyTheme()`: saved choice wins, else the OS
  `prefers-color-scheme`; follows live OS changes until the user picks
  explicitly. Syncs CodeMirror theme, toggle label (Light/Dark), `color-scheme`
  and `theme-color`. Mermaid renders on white in both modes. The left
  Tools/Quick sidebar is fully hidden — the Tools topbar button opens it as a
  floating overlay (same on mobile), `Esc` closes overlays. Cards inside are
  still collapsible (`makeCollapsible()`).
  NOTE: `localStorage` keys intentionally keep the legacy `texforge.*` names
  so autosaved documents survive the BoronTeX rebrand.

## How it works
- **Editor**: type `\` for offline autocomplete of 200+ LaTeX commands
  (Enter/Tab accepts, ↑↓ navigates, Esc dismisses; after `\begin{` it
  completes environment names). Offline spellcheck underlines possible
  typos with red dashes (10k-word English dictionary in
  `src/words-en.txt` + built-in tech words + your own `[+]` additions in
  the Logs tab, persisted on-device); commands, math, labels, keys and
  filenames are never flagged. Toggle with the Spell checkbox.
  Syntax issues (unbalanced `$`, brace/begin-end mismatches, common typos)
  are reported in the Logs tab — click the status pill to open it.
- **Preview**: tries `latex.js` (jsdelivr `latex.js@0.12.6/dist/latex.min.js` —
  that exact version/path matters, 0.12.11 404s) with fallback to built-in
  `smartTexToHtml` (math-aware: stashes `$..$`/`$$..$$` first, converts
  sections/lists/tables/center/abstract/frames/theorems, restores math).
  KaTeX auto-render finishes math. Beamer `frame`/`theorem` envs have custom
  styling since latex.js lacks them.
- **PDF**: `html2pdf.bundle.js` (html2canvas + jsPDF) renders `#previewDoc`
  on-device → true offline PDF. `window.print()` + print CSS is the fallback.
- **AI**: `root.generateText` streaming (`onChunk`) with modes
  chat/fix/explain/gen/complete; trips to server = the only online-only part.
  The AI drawer has an **AI settings** section (custom OpenAI-compatible
  endpoint + key + model, stored in this browser's `localStorage` only, plus a
  Test connection button). 7 clicks on the topbar logo open the local-only
  **telemetry** modal (full document + logs + settings JSON, never uploaded;
  Copy/Download for bug reports).
- **Media Studio** (Media button → modal, needs internet):
  `generateImage = {import:text-to-image-plugin}` + Mermaid 10 CDN.
  - AI Image: prompt + style preset + resolution + seed → PNG result card
    (Download + Insert-figure); session gallery in `figs` tab. The
    **Upload image** button takes PNG/JPG/WebP/GIF/SVG straight from the
    device (max 10 at once, 25 MB each) — fully offline and allowed in
    privacy mode. Each upload shows an immediate result card (thumbnail +
    Download + Insert figure) plus a persistent status line, and joins the
    gallery + on-device figure cache, so `\includegraphics` resolves uploads
    in preview and PDF. Small images stay byte-identical; huge photos are
    auto-fitted to 1600px JPEG so they always cache/preview/export. Figure
    numbers persist across reloads, so new files never overwrite cached
    figures from earlier sessions.
  - AI Diagram: describe → `generateText` writes Mermaid → live SVG render
    (mermaid init uses `flowchart:{htmlLabels:false}` so canvas PNG export
    isn't tainted; PNG failure falls back to SVG download) → SVG/PNG,
    Insert-figure (auto-downloads the file). Samples injected from JS.
    Picking a Sample preset fills the code, toasts its name and renders
    immediately; the dropdown keeps showing the chosen preset (it resets to
    the placeholder only when the code is hand-edited or AI-written, and
    boots on Flowchart to match the default code). If the mermaid CDN is
    still loading, `renderDiagram()` waits for it (status shown in
    `#diagStatus`) instead of failing silently. SVG/PNG export goes through
    `saveFile()` (system share sheet on iOS, anchor download otherwise) and
    shows an export card (`#diagExportOut`) with preview + Download again +
    Open link, so a swallowed download always has a manual path. Same
    `saveFile()` now backs `downloadDataUrl()` (.tex/.html/PNG/gallery).
  - AI TikZ: describe → `generateText` returns `tikzpicture` → Copy/Insert.
    The TikZ tab now has a **Render** button (real TikZ → SVG via TikZJax,
    lazy-loaded on first use, output box editable so you can paste your own
    code). Inserted `tikzpicture` blocks render as real graphics in the
    preview automatically (async post-pass; TikZ docs bypass latex.js which
    cannot parse them). Pasted full standalone preambles are trimmed
    automatically (`\documentclass`/`\usepackage`/document env are dropped —
    a duplicate `\documentclass` used to trap the engine's wasm), and the
    engine runs inside a hidden iframe so a render can never surface a
    platform error — failures show the friendly fallback instead.
  - Figure blocks are inserted via `insertFigureBlock()` (lands before
    `\end{document}` if the cursor is outside the body — the toast then says
    so and the preview scrolls to + flashes the new figure; pass the dataUrl
    and the image is cached). Inserting from the gallery or result cards now
    also auto-downloads the PNG to the device. Cached figures (IndexedDB
    `kv.figures`, loaded at boot) resolve every `\includegraphics{file}` to
    the real image in preview **and** exported PDF — no manual file handling.
    Static modal HTML contains
    no literal TeX braces (same template rule as the cheatsheet).
- **Persistence**: `localStorage` autosave (debounced). Old `#tex=` hash links
  still open if visited. Offline badge via `navigator.onLine` events.
- **Offline story**: CDN libs (CodeMirror, KaTeX, latex.js, html2pdf, LZ-String)
  are cached by the browser after one online load; afterwards editing, preview
  and PDF need no network. If a CDN fails, CodeMirror falls back to the raw
  `<textarea>` and preview falls back to the built-in renderer.

## Privacy mode
Click the big BoronTeX logo in the **Info** tab (or the Privacy switch next
to it) to toggle privacy mode — the choice persists across reloads:
- **ON**: the whole UI switches to a light-violet Tor-inspired theme and the
  editor is forced to its light style; the status pill shows `● privacy`;
  the app behaves as offline and **all AI features stop** (`askAI`,
  AI image/diagram/TikZ generation, AI panel buttons) — clicking any of them
  shows "🔒 Privacy mode is on". Editing, preview, PDF/print, templates and
  share links keep working fully on-device.
- **OFF** (click the logo again): the previous light/dark theme returns and
  AI access is restored.
- Implementation: `data-privacy="on"` on `<html>` overrides the design
  tokens (placed after the theme blocks so it wins), `privacyMode` in
  `src/app.js` gates every AI entry point, `isOnline()` reports offline while
  private. `window.BoronTeX.togglePrivacy()` / `.openAI()` / `.isPrivacy()`.

## Verified (2026-11-22)
Desktop 1440px + phone 390px screenshots; templates (article/beamer),
symbol/snippet insert, live compile, table/title/emdash rendering,
AI `generateText` round-trip, preview toggle on mobile. No engine errors.
## Rebrand (2026-11-23)
Renamed TeXForge → **BoronTeX by Dining Philosophers** with the
dining-philosophers table logo (`src/images/borontex-logo.png`, also the
`$meta.icon`). App global is now `window.BoronTeX` (`window.TeXForge` alias
kept for compatibility); storage keys unchanged on purpose.

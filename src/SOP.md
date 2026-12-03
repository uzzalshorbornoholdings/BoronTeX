# BoronTeX Novice SOP — understand, modify, verify (read before touching code)

For a beginner with no prior knowledge of this codebase. Follow it in order.
Skipping steps is how the app breaks. Each step points at the exact comments
in the code that explain what you are looking at.

## Step 0 — Know what each file is (5 minutes)

| File | What it is | Rule |
|---|---|---|
| `main.pjs` | App setup: plugin plugs + listing info. 11 lines, each commented. | NEVER put LaTeX here. Backslash, `{ } [ ] ^` are template controls and break the build. |
| `index.html` | The visible app shell: top bar, editor, preview, AI drawer, modals. | NEVER put real LaTeX here. Cheat-sheet cells are filled at runtime for this reason. |
| `src/app.js` | ALL logic (~2,600 lines). Start with the `BORONTEX APP GUIDE` banner at the very top — it maps every section. | Modify through the section banners; keep function names used by buttons in sync. |
| `src/styles.css` | All colors and layout. Start with the `BEGINNER THEME GUIDE` banner at the top. | Change color TOKENS (`--accent`, `--panel`, …), never hardcode colors in rules. |
| `src/SOP.md` | This file. The procedure itself. | Update it when you learn a new gotcha. |

## Step 1 — Understand the system (15 minutes, no edits)

1. Read `src/README.md` → section `How it works` (Editor → Preview → PDF → AI → Media Studio → Persistence → Offline story).
2. Read the `BORONTEX APP GUIDE` banner at the top of `src/app.js`. Memorize the data flow:
   `type → onCodeChanged (650 ms wait) → compileNow → latex.js or smartTexToHtml → KaTeX → preview → logs`.
3. Read the `PAGE MAP FOR BEGINNERS` banner at the top of `index.html` (page order matches screen order).
4. Read the `BEGINNER THEME GUIDE` banner at the top of `src/styles.css`.
5. Open the app, press every button once, and match each button to its banner:
   button in `index.html` → wiring line in `bindUI` (banner `ALL WIRING`) → function it calls.

Do NOT edit anything until you can answer: "which file, which banner, which function" for your task.

## Step 2 — Locate your task (use this table, then the banners)

| I want to… | File | Banner / function |
|---|---|---|
| Change a label, hint, or message | `index.html` or `src/app.js` | The block banner right above it; user messages go through `toast` (`FEEDBACK`) |
| Add a button | `index.html` + `src/app.js` | Copy a button line (give a unique `id`), then add one wiring line in `bindUI` |
| Add a template | `index.html` + `src/app.js` | `TEMPLATES` + dropdown/row; keep the name identical in all three places |
| Add a symbol or snippet | `src/app.js` only | `CLICKABLE CONTENT` → extend `SYMBOLS` or `SNIPPETS`, no other code needed |
| Change colors / theme | `src/styles.css` only | Token block (`:root`, `[data-theme="light"]`, `[data-privacy="on"]`) |
| Change layout / responsive | `src/styles.css` | `RESIZABLE`-area rules + breakpoints `1100px / 760px / 1250px`; test each width |
| Add a syntax check | `src/app.js` | `LINTER` → push `{t:"warn", msg:"…"}` or `{t:"err", msg:"…"}` into `issues` |
| Change preview rendering | `src/app.js` | `FALLBACK RENDERER` (order: stash math/TikZ → escape → convert → restore) |
| Add an AI mode | `src/app.js` + `index.html` | `ASK AI` task builder + a chip button; every path must keep the privacy/offline guards |
| Add a Media control | `src/app.js` + `index.html` | `MEDIA WIRING` (`mediaBind`) + modal markup |
| Change autosave / split / popups | `src/app.js` | `STATUS + AUTOSAVE`, `RESIZABLE PANES`, `COLLAPSIBLE CARDS` |

## Step 3 — Modify carefully (the never-break rules)

1. **IDs must match exactly.** A button's `id` in `index.html` and its `$("#id")` in `bindUI` are the same contract. Rename both or neither.
2. **Text through `escapeHtml`.** Any string from AI, logs, uploads, or URLs goes through `escapeHtml` before `innerHTML` (banner `SAFETY`). Links additionally allow only `http/https/mailto/ftp`.
3. **Network features stay gated.** New online features must check `isOnline()` (banner `ONLINE + PRIVACY`) and show the offline toast + session-log entry, mirroring `askAI`/`genImage`.
4. **Privacy mode is a kill switch.** New AI/network code must no-op under `privacyMode` with the privacy notice, exactly like the existing paths.
5. **Async never throws outward.** New `async` work needs `try/catch` ending in a friendly message (toast or inline box), never a raw exception. Follow `renderDiagram` / `exportPDF` as models.
6. **Boot lines are guarded.** New startup calls go in the `STARTUP ORDER` block wrapped in `try{…}catch(e){}` so one failure cannot stop boot.
7. **Small diffs.** Change one thing, verify, then the next. Never reformat whole files.
8. **Never use native `confirm()` / `alert()` / `prompt()`.** Browsers and the
   hosting page can block them, which silently breaks the feature (and triggers
   a platform popup-blocked warning). Use the custom modal instead:
   `await askConfirm("message")` in `src/app.js` (`#confirmModal` in
   `index.html`) — resolves `true` on OK, `false` on Cancel/backdrop/Esc.

## Step 4 — Verify (required, every time)

1. Reload the preview. The reload report must show **zero** syntax and zero engine errors.
2. Open the browser console. It must be clean (the TikZ crash guard may log a swallowed line only after a TikZ render — that one is expected).
3. Run this 2-minute matrix and confirm each row:
   - Clean starter doc → Logs: "No issues found".
   - Doc with `$x^2$` + `equation` env → math renders, no raw `\begin` text in preview.
   - One template loads and compiles.
   - Your changed control works, and a toast or visible change confirms it.
   - Reload the page → your document and settings survived (autosave intact).
4. If anything fails: revert your last change first (small diffs make this trivial), re-read the banner above the code you touched, then retry.

## Step 5 — Record

- Append one line to `scratch/CURRENT_TASK.md` under the latest entry: what changed, what was verified.
- If you discovered a new gotcha, add it to the relevant banner AND to Step 3 of this file so the next novice inherits it.

## Emergency rollback

Every fix in this project follows the same pattern: the last edit is reverted first,
because verification runs after every step. If the preview ever shows a blank page or
persistent errors, undo the most recent file change, reload, and confirm the clean
starter doc compiles before continuing.

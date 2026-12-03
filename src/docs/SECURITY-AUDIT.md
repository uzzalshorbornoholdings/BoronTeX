# BoronTeX Security Audit Report — 2026-11-26

Scope: full top-to-bottom review of every shipped file
(`main.pjs`, `index.html`, `src/app.js`, `src/styles.css`, assets).
Method: traced every sink where untrusted content meets the page
(`innerHTML`, `srcdoc` iframes, `fetch`, `atob`, hash loading, clipboard,
share, storage) plus a live attack suite in the running app.
Status after this audit: reload clean, zero syntax / engine errors,
all fixes re-verified live.

## 1. XSS — all 30 `innerHTML` sites audited

Already safe (verified, no change needed):
- AI chat bubbles (`renderBot` escapes before markup), session log,
  spell-check words, toasts (`textContent`), preview header, export title,
  figure captions, diagram/TikZ error strings.
- `\url{…}` / `\href{…}`: only `http/https/mailto/ftp` become links;
  `javascript:` and other schemes render as inert text (fixed earlier).

Fixed in this audit — SVG injection (the one genuine XSS vector):
- Engine- and AI-produced SVG was painted with `innerHTML` in 4 places
  (TikZ preview pass, TikZ tab, diagram output, export recovery card)
  while mermaid ran at `securityLevel:"loose"`, which permits
  `javascript:` link targets. A malicious AI answer or pasted diagram
  could have executed script.
- Fix: new `sanitizeSvg()` in `src/app.js` strips `<script>` blocks,
  `on*` event-handler attributes, `javascript:` / `data:text/html` links,
  and `<foreignObject>` (can embed full HTML); shapes, text, and `https`
  links survive. Applied to all 4 paint paths and exposed for testing as
  `BoronTeX.sanitizeSvg`. Mermaid `loose` → `strict`.
- Verified live: attack SVG fully neutralized on every vector, shapes +
  legit links intact; all 5 diagram presets still render; TikZ still renders.

## 2. Backdoor / compromise hunt — none found

- No `eval`, no `new Function`, no `document.write`, no hidden network
  calls, no obfuscation, no minified blobs, no cookies, no analytics,
  no stored secrets, passwords, tokens, or private keys anywhere.
- Complete outbound-traffic inventory: 10 CDN library files, TikZ engine
  (lazy-loaded only when used), AI text/image plugin servers (only on
  explicit user action), same-origin dictionary/logo. Nothing else phones home.
- `#tex=` shared links and opened files only ever fill the editor text —
  never executed. Every `atob` / `JSON.parse` / `fetch` sits in `try/catch`.
- Third-party note (read-only platform code, not ours, cannot fix here):
  the `ai-text-plugin` import contains a `sendBeacon` telemetry ping on
  generation backstop. Flagged for awareness only.

## 3. Privacy

- Session log verified clean: memory-only (never saved or uploaded),
  typo counts without words, AI always labelled exactly "AI", and the
  download file contains no document text, prompts, or filenames.
- Fixed in this audit — Privacy-mode network gap: the mode promised
  "fully on-device", yet TikZ/diagram engine downloads still fired
  (hidden-iframe CDN fetch, 10 s mermaid wait loop, 45 s TikZ timeout).
  Now every engine path fails fast before any download when privacy is ON
  (TikZ iframe gate, TikZ tab gate, diagram wait-loop gate);
  memory-cached art still renders with zero network, and each blocked path
  says plainly that privacy blocked it instead of the generic offline text.
- Verified live (clean room: privacy ON + never-rendered TikZ source →
  blocked message, no SVG, no fetch; privacy OFF → renders normally).
- AI chat / image / diagram / TikZ generation were already correctly gated
  on privacy, offline state, and plugin presence — re-confirmed unchanged.

## 4. Robustness / denial-of-service

- Fixed in this audit: Open-file had no size cap, so a huge file could
  freeze compile. Files over 3 MB are now refused with a toast (verified).
- Already capped, re-confirmed: uploads (25 MB skip, 10 files max, huge
  photos downscaled to 1600 px JPEG so preview/PDF never choke);
  spellcheck capped at 400 marks; TikZ source capped at 20 KB;
  session log capped at 300 entries; every async path ends in a friendly
  message, never an unhandled rejection.

## 5. Residual risks (accepted — not fixable in-app)

1. CDN trust is fundamental: all engine scripts run with full page
   privilege, and the TikZ iframe needs `allow-same-origin` so the SVG can
   be read back. A compromised CDN could touch the page. Remedy: vendor
   the libraries into `src/` so cold starts need zero third parties.
2. KaTeX font / CDN fetches still occur on demand (infrastructure only,
   carry no user content). Same vendoring remedy.
3. AI features intentionally send document text to the plugin servers —
   the product working as designed. The Info tab discloses it ("code never
   leaves the device except AI prompts you send"), and privacy mode is the
   off switch.

## 6. Files changed by this audit (`src/app.js` only)

- `sanitizeSvg()` + `securityLevel:"strict"` + 4 sanitized paint paths
  (+ exposed as `BoronTeX.sanitizeSvg`).
- Privacy fail-fast gates on TikZ engine, TikZ tab, diagram engine wait.
- 3 MB Open-file size cap.
- No logic changes besides these; all comment banners added earlier
  were comments only.

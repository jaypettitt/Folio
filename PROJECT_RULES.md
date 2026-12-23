# Folio Project Rules

These rules establish the non-negotiable engineering standards for Folio going forward. Every new feature, dependency, and UI component must comply with all three pillars.

---

## 1. Permissive MIT Licensing

* **Project License:** Folio is designed to remain releasable under the **MIT License**.
* **Allowed Dependency Licenses:** Only add packages with permissive, MIT-compatible licenses: **MIT**, **ISC**, **BSD-2-Clause / BSD-3-Clause**, **Apache-2.0**, or **SIL OFL-1.1** (for fonts).
* **Restricted Licenses:** Do **not** introduce copyleft dependencies (GPL, LGPL, AGPL, MPL-2.0) or commercial/source-available editor extensions (e.g., Tiptap Pro packages). Build custom editor features directly on MIT-licensed ProseMirror / Tiptap core primitives.
* **Asset Hygiene:** Any bundled icons, fonts, or sample assets must be permissively licensed or original to the project.

---

## 2. Multilingual & Right-to-Left (BiDi) Support

* **Per-Block Directionality:** Writing surfaces must support mixed-language notes via `dir="auto"` by default on blocks and plaintext BiDi (`unicode-bidi: plaintext`) on diffs/code previews, plus an explicit `Auto / LTR / RTL` override.
* **CSS Logical Properties Only:** Prefer logical CSS properties (`padding-inline-start`, `margin-inline-end`, `border-inline-start`, `float: inline-start`) over physical `left`/`right` rules anywhere text flows.
* **Mirrored Spatial Affordances:** Hover handles, popovers, drop indicators, and indentation gestures must inspect computed block direction (`rtl` vs `ltr`) and mirror cleanly into the start gutter without clipping.
* **Script & IME Safety:**
  * Never intercept or mutate text during active IME composition (`view.composing`).
  * Do not assume space-delimited words: respect CJK/Thai/Lao/Khmer scripts in smart-spacing logic and use `Intl.Segmenter` (with Unicode fallback) for word counting.
  * Recognize international punctuation (e.g., Arabic `، ؛ ؟` and CJK `。 、 ！ ？ 「 」`).
  * Keep exported HTML and Markdown output clean UTF-8 without breaking non-Latin characters.
* **UI Localization Readiness:** Keep interface copy plain, concise, and free of concatenated grammar assumptions. Route new UI labels through the typed message dictionary in `src/i18n/messages.ts` (and `src/folio-editor/i18n.ts` inside the editor package) using named `{placeholder}` tokens so additional locales (LTR or RTL) can be added cleanly.

---

## 3. Accessibility Baseline — WCAG 2.2 Level AA

WCAG 2.2 Level AA is the mandatory baseline standard for all interactive features in Folio.

* **Image Alt Text & Captions:** Every inserted, pasted, uploaded, or URL-linked image must support adding and editing descriptive `alt` text and captions directly in WYSIWYG (on the gallery view and in the lightbox). Never duplicate a visible `<figcaption>` into empty `alt` text; fall back to hidden captions only when `alt` is blank and no visible caption is shown.
* **Full Keyboard Parity:** Never lock functionality behind mouse hover or pointer dragging alone.
  * Block reordering must work via keyboard (`Alt + ArrowUp` / `Alt + ArrowDown`) as well as left/right drag handles.
  * Image gallery tiles must be keyboard-focusable buttons with keyboard controls to view full-size, edit alt text, reorder within the collage, and remove.
* **Semantic Controls & ARIA States:**
  * All formatting toggle buttons must provide explicit `aria-label` and `aria-pressed` states (never rely solely on `title` tooltips or color).
  * Dropdown menus must expose `aria-haspopup`, `aria-expanded`, and menu roles; tabs/switches/radiogroups must use standard ARIA patterns.
* **Screen-Reader Feedback:** Transient editor confirmations (reordered blocks, moved phrases, updated alt text, copied/exported Markdown, direction changes) must be announced via an `aria-live="polite"` status region (`role="status"`).
* **Focus Management & Navigation:**
  * Provide a `"Skip to editor"` link as the first focusable element on the page.
  * All modals and lightboxes must trap `Tab` focus while open, close on `Escape`, and restore focus to the triggering element on close.
  * Maintain visible `:focus-visible` focus rings on every interactive control.
* **Visual & Motion Comfort:**
  * Maintain WCAG AA contrast ratios ($\ge 4.5:1$ for normal text, $\ge 3:1$ for large text and UI boundaries) in both Light and Dark themes.
  * Respect `prefers-reduced-motion: reduce`.
  * Keep interactive target sizes comfortable ($\ge 24\times 24\text{px}$ WCAG 2.2 minimum; aim for $\ge 36$–$44\text{px}$ on touch devices).

---

## 4. Code Readability, Style & Maintainability

* **Self-Documenting Code First:** Write code so *what* it does is immediately clear to a human reader with moderate coding knowledge—prefer plain, descriptive names, shallow control flow (early returns over deep nesting), and small single-purpose functions rather than clever shorthand.
* **Comment the *Why*, Not the *What*:** Because the code itself should explain *what* is happening, reserve comments for non-obvious *why* decisions: browser quirks, RTL/BiDi geometry invariants, ProseMirror transaction ordering, or deliberate trade-offs.
* **Strict Type Safety:** Keep `"strict": true` enabled in `tsconfig.json`. Avoid `any`; model component props, editor node attributes, and helper signatures with explicit TypeScript interfaces so types serve as living documentation.
* **Separate Pure Logic from UI:** Keep domain logic (HTML/Markdown serialization & parsing, smart inline spacing, drag/drop geometry, image storage, version history) in plain TypeScript modules under `src/folio-editor/` and `src/storage/`, keep persistence in dedicated hooks/stores, and keep React components focused on rendering and user interaction.
* **Automated Formatting & Linting Baseline:** Respect `.editorconfig` (UTF-8, LF line endings, 2-space indentation). When adding CI or standalone dev tooling, standardize on MIT-licensed **Prettier + ESLint** (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`) or **Biome** so formatting, hook safety, and accessibility checks stay automated.

---

## 5. Security & Safe Content Handling

* **Strict URL & Media Allowlisting:** Validate all link URLs (`http:`, `https:`, `mailto:`, `#anchor`, safe relative paths) and image sources (`http:`, `https:`, safe local asset paths, raster `data:image/*` excluding SVG). Explicitly block `javascript:`, `vbscript:`, `data:text/html`, and `data:image/svg+xml`.
* **Sanitized HTML, Markdown & Paste Parsing:** Strip dangerous tags (`script`, `iframe`, `object`, `embed`, `style`, `svg`, `form`), inline event handlers (`on*`), and unsafe attributes whenever importing HTML, Markdown, or clipboard content into editor nodes.
* **No Raw HTML String Injection:** Insert links and formatted content via structured ProseMirror/Tiptap node and mark objects—never by interpolating user input into HTML strings.
* **Secret Boundaries:** Never hardcode credentials or expose private API keys in client bundles; any future integrations requiring secrets must run strictly server-side via environment variables.

---

## 6. Data Integrity & Zero Lock-In

* **Atomic Undo/Redo:** Every custom editor action (smart inline word dragging, block/nested-list reordering, keyboard moves, image gallery edits) must dispatch as a clean ProseMirror transaction so `Ctrl/Cmd+Z` reverts it predictably in one step.
* **Portable HTML & Markdown:** Persist structured ProseMirror JSON locally, export self-contained semantic `.html` files (with an embedded checksum-verified JSON payload for lossless round-tripping back into Folio), and offer clean CommonMark + GFM `.md`/`.zip` export for plain-text interoperability.
* **Graceful Storage Fallbacks:** Catch IndexedDB and `localStorage` quota or access errors gracefully without losing in-memory edits, and notify the user cleanly if local persistence is unavailable.

---

## 7. Typing Responsiveness & Media Hygiene

* **Zero-Lag Editing:** Keep keystroke handling immediate in ProseMirror JSON; debounce secondary persistence and history checkpointing.
* **Automatic Image Hygiene:** Downscale and compress oversized pasted/dropped raster images automatically, lazy-load gallery tiles, and render resilient fallbacks if external images fail.
* **Smooth Motion:** Animate only compositor-friendly properties (`transform`, `opacity`) for drag handles, hover states, and transitions.

---

## 8. Automated Tests for Pure Logic

* **Cover High-Risk Invariants:** Maintain lightweight unit tests (MIT-licensed **Vitest**) for pure modules in `src/folio-editor/` and `src/storage/`—including URL/HTML sanitization, dual-payload HTML round-tripping, drag-and-drop invariants, captions/alt accessibility, and multilingual word counting—and run `npm test` alongside type-checking before shipping changes.

---

## 9. Privacy-First Defaults

* **Local-First & Tracker-Free:** Keep notes local by default with zero hidden telemetry, analytics, or unsolicited third-party network calls. Only transmit note content externally when the user explicitly triggers an export or opts into future sync.

---

## 10. User-Customizable, Low-Clutter Interface & CSS Themes

* **Tailorable Toolbars:** Keep formatting toolbars calm and configurable so writers can hide tools they rarely use (such as underline, strikethrough, or code blocks) via persisted local preferences validated against an explicit tool allowlist.
* **Non-Destructive Hiding:** Hiding a button from the toolbar must never disable its keyboard shortcut or live Markdown syntax, and the customization trigger must always remain reachable so users can never lock themselves out of restoring tools.
* **Semantic CSS Theme Tokens (`--folio-*`):** Drive writing-surface colors, typography, line height, and reading measure (`--folio-canvas-bg`, `--folio-surface-bg`, `--folio-ink`, `--folio-accent`, `--folio-font-body`, `--folio-font-heading`, `--folio-font-size`, `--folio-line-height`, `--folio-measure`) through CSS custom properties so built-in schemes and portable `.css` user themes work cleanly without invasive overrides.
* **Privacy-Safe Custom CSS:** Sanitize user-authored CSS before applying it via `style.textContent`—blocking external `@import`, `url()`, `image-set()`, HTML tag breakouts, and legacy script bindings so custom themes stay strictly local and safe.





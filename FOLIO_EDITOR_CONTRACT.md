# Folio Editor Contract

Shared engineering contract between **Folio** (`jaypettitt/Folio`, canonical home of the editor) and host applications such as **Note Can Do**. Keep a copy of this file in both repositories so any developer or AI session preserves the boundary.

---

## 1. Single Source of Truth & Sync Workflow

- **Canonical package:** `src/folio-editor/` in `jaypettitt/Folio`.
- **Sync direction:** Build and test editor upgrades in **Folio** first, push to GitHub, then sync `src/folio-editor/` into host apps (such as Note Can Do).
- **No host forks:** Never place Note Can Do–specific logic, types, or imports inside `src/folio-editor/`. Host-specific nodes, storage adapters, and overlays belong in the host app's adapter folder (e.g. `src/components/editor/folioAdapter/`).

---

## 2. Strict Isolation Rules

1. **Zero upward imports:** Files inside `src/folio-editor/` must only import from npm packages or relative paths inside `src/folio-editor/`.
2. **Scoped styles & Tailwind assumption:** `src/folio-editor/folio-editor.css` defines `--folio-*` design tokens and `.folio-*` classes only—never global `html`, `body`, or bare element resets. Host apps must import `folio-editor.css` alongside Tailwind CSS (v4) utilities, which the editor's React toolbar, bubble, and modal components rely on.
3. **License hygiene:** All runtime dependencies used by `src/folio-editor/` must remain permissively licensed (MIT / BSD / Apache-2.0).
4. **Security by default:** Keep strict URL validation (`sanitizeLinkUrl`, `sanitizeImageSrc`), raster-only uploads (block SVG/HTML), and custom CSS sanitization (`sanitizeCustomCss`) enforced inside the package.

---

## 3. Stable Public API (Do Not Break)

Changes to `FolioEditor` and `src/folio-editor/index.ts` must preserve backwards compatibility for these integration hooks:

| Capability | Contract |
|---|---|
| **Structured JSON content** | Controlled ProseMirror / Tiptap JSON (`jsonValue` / `onJsonChange`) with `documentKey` for clean document switching without clobbering cursor state on local edits. |
| **Host extension slots** | `extraExtensions`, `disableBuiltInTaskList`, `extraToolbarActions`, `renderOverlay`, `onEditorReady`, `embedded`. |
| **Pluggable image storage** | `imageAdapter` (`uploadFile`, `resolveSrc`, optional `registerDataUrl` / `toMarkdownSrc`), defaulting to `createLocalImageStore()`. |
| **Schema-agnostic flat-indent drag** | `flatIndent` (`getIndent`, `setIndent`, optional `maxIndent`, `canGroup`, `canNest`, `getIndentOffset`) so flat indented blocks (like Note Can Do tasks) share the same drag-and-drop engine as nested lists. |
| **User customization** | `toolbarPrefs`, `onOpenCustomizeToolbar`, `toolbarConfig` presets (`all`, `minimal`), and `themeConfig` / `--folio-*` CSS tokens. |

---

## 4. Non-Negotiable UX Guarantees

Any change to `src/folio-editor/` must preserve:

- **WYSIWYG + typing shortcuts:** Familiar Markdown-style typing shortcuts (`#`, `- `, `1.`, `a.`, `(a)`, `i.`, `1.1`, `[ ] `, `> `, ```` ``` ````) and clipboard Markdown paste work seamlessly without forcing users into raw syntax.
- **Smart inline phrase drop:** Dragging highlighted text tidies spaces automatically (no double or missing spaces; respects punctuation and non-space-delimited scripts like CJK/Thai).
- **Full-height grab handles:** Grab handles span their block's own height (with a subtle vertical guide rail on tall blocks `> 44px`), stay reachable with zero hover dead zone, mirror in RTL, and offer a click menu for block actions.
- **Parent/child hierarchy dragging:** Reordering, nesting (`inside`), outdenting, cycle prevention, empty-list cleanup, and intact subtree movement for nested lists (`bulletList`, `orderedList`, `taskList`) and `flatIndent` blocks.
- **Uncropped single images & justified collages:** Single images render uncropped with a visible optional `<figcaption>`; multi-image collages pack into clean justified rows with per-image captions tucked behind hover/lightbox controls and an optional shared collage caption. Accessible alt text never double-reads visible captions.
- **Accessibility, BiDi & atomic undo:** `Auto` / `LTR` / `RTL` direction support, keyboard block moves (`Alt+↑` / `Alt+↓`), focus-trapped modals, polite `aria-live` announcements, and single-step `Ctrl/Cmd+Z` undo for every drag or drop.

---

## 5. Responsibility Split

- **Folio (`src/folio-editor/`) owns:** Rich-text editing, typing shortcuts, styled ordered lists, grab handles, drag-and-drop engine, single-image & collage layouts with captions/alt text, lightbox/link modals, toolbar & theme primitives, Markdown import/export converters, and unit tests in `src/folio-editor/__tests__/`.
- **Host apps (e.g. Note Can Do) own:** Persistence/sync (IndexedDB, localStorage, Firestore, Drive), portable HTML export/import, note hierarchy, custom task semantics (one-way parent/child completion, recurring schedules, task metadata), Task Hubs, wiki-links, and version history.

---

## 6. Runtime Peer Dependencies

Host apps embedding `src/folio-editor/` should provide compatible versions of these permissively licensed packages:

- **React:** `react` (19+)
- **Tiptap (v3):** `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-link`, `@tiptap/extension-placeholder`, `@tiptap/extension-task-item`, `@tiptap/extension-task-list`, `@tiptap/extension-underline`
- **Icons & Markdown:** `lucide-react`, `marked`
- **Styling:** Tailwind CSS (v4) plus `import './folio-editor/folio-editor.css'`

---

## 7. Sync Checklist (When Pulling Folio into a Host App)

1. Confirm `npm test` and `npm run lint` pass in Folio first.
2. Replace the host app's `src/folio-editor/` directory cleanly with Folio's latest `src/folio-editor/`.
3. Compare the **Runtime Peer Dependencies** list above against the host's `package.json` for any newly added or upgraded MIT packages.
4. Run `npm test`, `npm run lint`, and `npm run build` in the host app to verify both Folio's test suite and the host adapter bridge pass together.

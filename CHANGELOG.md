# Changelog

Package version (semver) is separate from the document JSON `version`.
While below 1.0.0 the public API may change in minor releases.

## 0.2.1 - Clear formatting button and the side ruler (not yet published)

- New toolbar item `clearFormat` (label "Clear formatting", icon `clearFormat`): removes bold, italic, underline, strikethrough,
  font family, font size and colour from the selection. It is part of the default toolbar, right after strikethrough, and can be
  moved, removed or relabelled like any other item. The icon is a solid T with a bold cross.
- The ruler of `<docs-designer-template ruler>` now has the vertical part too: a ruler as tall as one page stands left of the paper
  and scrolls with it. It sits beside the page in focus (the page of the caret after a click or typing, the page that fills most
  of the window after scrolling; page 1 when a document is loaded) and its top and bottom handles change the page margins.
  It is hidden in view mode and in print, like the horizontal ruler.
- Demo: uses the standard `clearFormat` button (the custom button of 0.2.0 is gone) and still adds one font group of its own.
- Versioning rule from now on: every agreed change bumps the version (semver) and gets an entry here.

## 0.2.0 - built-in toolbar (not yet published)

- New `toolbar` layer (`src/toolbar/`): bold, italic, underline, strikethrough, align left / center / right / Thai distribute,
  undo / redo, line spacing, page margin presets, font size, font family, and a view / edit switch. All icons are hand-drawn SVG
  (solid word-processor style; the Thai distribute icon has edges, uneven lines and two arrows).
- Everything can be extended: `fonts` (add, remove or replace fonts; groups of your own via `group`, `fontGroupLabels`,
  `fontGroupOrder`; `source: 'custom'` for fonts your page loads itself), `items` (built-in names mixed with buttons of your own,
  `CustomToolbarItem`), `icons` (replace any icon with your own `<svg>`), `labels`, `fontSizes`, `lineSpacings`, `marginPresets`.
  The web component takes the same options through its `toolbarOptions` property.
- The font size control shows the size at the caret next to its icon.
- Font menu with international and Thai names. No font files are shipped: names map to CSS stacks, and open fonts are only
  fetched from Google Fonts when the page opts in (`webFonts: true` or `loadGoogleFonts`).
- `<docs-designer-template toolbar>` attribute and `toolbar` / `onModeChange` props on the React component. The toolbar and
  ruler stay visible while the pages scroll.
- New entry `docs-designer-template/full` (element with toolbar and ruler registered). The standalone browser bundle now includes the toolbar.
- Non-breaking: without the `toolbar` attribute nothing changes.

## 0.1.0 - first feature-complete build (not yet published)

- License: MIT (see `docs/LICENSE-EXPLAINED.md`). Third-party notices in `THIRD_PARTY_LICENSES.md`.
- M1: Word-like extensions (alignment, font size, tab stops, indents), document JSON `doc@1` with pass-through of unknown nodes.
- M2: A4 pagination in one editor (widow/orphan, keep-with-next, tables by row, lists), print parity with the screen.
- M3: horizontal/vertical ruler with draggable margins (mouse, touch, keyboard).
- M4: `<docs-designer-template>` Web Component, React adapter, single-file browser bundle, demos (HTML, Next.js, PHP, Go).
- M5: independent review fixes: empty text nodes no longer wipe a document, `setValue` is not undoable and a rejected
  document leaves the current one untouched, pagination re-runs when a hidden editor becomes visible, a ruler registered
  after the element still appears, `layout` before `value` attribute keeps document margins, pasted HTML can no longer smuggle
  raw JSON, `size` validation no longer accepts prototype keys, typed event `detail`, ArrowUp/ArrowDown/PageUp/PageDown
  work across in-paragraph page breaks, pagination is correct under CSS `zoom` / `transform: scale`.
  Known limits: see `docs/journal/M5-review-and-hardening.md`.

## 0.0.0 - M0 skeleton

- TypeScript project: tsup (ESM + CJS + `.d.ts`), Vitest, ESLint with layer-boundary and no-cycle rules.
- `spec/units`: `mmToPx`, `pxToMm`, `PAGE_SIZES_MM`, `PX_PER_MM`.
- `npm run test:pack` consumer check (ESM, CJS, types) and a Next.js demo that installs from the tarball.

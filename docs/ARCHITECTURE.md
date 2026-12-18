# Architecture

_Last edited: 2026-12-18 12:05 (Asia/Bangkok)_

Goal: a Word-like page + ruler editor (A4 by default) that works in any frontend (plain HTML, PHP/Go templates, React, Vue, Next.js).
The backend only stores JSON; it never runs this code.

## Layers (a layer may only import from layers below it; ESLint enforces it)

| Layer | Folder | Needs a DOM? | Job |
| --- | --- | --- | --- |
| spec | `src/spec` | no | units, page sizes, margins, ruler math, document JSON type, JSON load/save rules |
| core | `src/core` | yes | Tiptap editor, extensions, pagination, paper rendering |
| ruler | `src/ruler` | yes | draggable margin ruler (vanilla DOM) |
| toolbar | `src/toolbar` | yes | formatting toolbar (vanilla DOM); items, fonts, icons and labels are options |
| element | `src/element` | yes | `<docs-designer-template>` Web Component |
| react | `src/react` | yes | thin React wrapper (on `core`, `ruler`, `toolbar` and helpers of `element`) |
| vue | `src/vue` | yes | thin Vue wrapper over `<docs-designer-template>`: props become element properties, element events become Vue events |

`react` and `vue` sit side by side and may not import each other. What both hand out on a component `ref` is one type (`src/element/handle.ts`).

## Document JSON (`doc@1`)

```json
{ "version": "doc@1", "layout": { "size": "A4", "marginsMm": {...}, "lineHeight": 1.3 }, "content": { "type": "doc", "content": [...] } }
```

The paper is `layout.size` (`A4`, `A5`, `A3`, `Letter`, `Legal` or `custom` with `widthMm` / `heightMm`) turned by the optional `layout.orientation`.
`pageSizeMm(layout)` (`src/spec/layout.ts`) is the only place that works out the sheet; pagination, rulers, indent limits and the print rule all ask it.
`normalizeLayout` also keeps at least 20 mm of text between opposite margins. Optional keys are written only when used, so older documents are unchanged.

`content` is Tiptap/ProseMirror JSON. "Known" means known to the schema of this editor, so nodes and marks of a host's own `extensions` are loaded as themselves.
Other node types are kept (as opaque `unknownBlock` / `unknownInline` nodes) and written back unchanged. Limits: other *marks* are removed and reported,
unknown *attributes* on known nodes are dropped (the text stays), and unknown top-level keys of the document wrapper are not kept.

A value gets into the editor in one place, `loadDocument` (`src/core/content-io.ts`), at creation and in `setValue`:
`unreadableIssue` (is there a document at all?), then `normalizeDocument` with a collector for what it had to change, then `toEditorContent` with the types of the editor schema, then a check against that schema.
A top-level block the schema does not allow where it is becomes an opaque node, so the editor document stays valid and the block is saved unchanged.
Whatever repairs data also reports it (`InvalidDataReport`); element and React only pass the report on. Every problem is a code, a path and values (`src/spec/invalid-data.ts`),
and its English sentence comes from the one list there, so `errors` and `issues` cannot disagree. Code that needs to know where a problem was reads `path`, never the sentence.

## How pagination works (single editor, in-flow page breaks)

Unlike a design that mirrors one editor per page, we keep **one** contenteditable so typing, selection,
IME (Thai), undo/redo and copy/paste are all native and Word-like.

1. The editor is one tall column. Its left/right padding are the page margins and its top padding is the top margin.
   The white pages are drawn behind the text as absolutely positioned cards (`.ddt-pagecard`, one per page, the size of the sheet, with a shadow),
   and the grey gap between pages is the host background showing through.
2. After every change, a plugin measures the laid-out document **without** page spacers (natural positions).
3. A pure function (`spec/pagination`) walks the measured lines top to bottom and decides, greedily,
   where each page ends: a line that does not fit in the remaining page height moves to the next page.
   Blocks that must not be split (images, table rows, headings) move as a unit; a heading also stays with the next line, and the header rows of a table stay with the row under them.
   A table row is the exception (since 0.17.6 every row, not only one taller than a page): when it crosses the page end, each of its cells is paginated on its own, from the row's start, and the row ends below the longest cell. The lines that close and open such a row are drawn at the page edge. Rows tied by a merged cell (`rowspan`) form one group that is split the same way, cell by cell; the browser would share the extra height of a merged cell over the rows it covers, so the rows of a split group are held at the heights the page breaks were worked out for. Since 0.17.11 a table inside a cell of a split row is cut too: its rows are units of that cell's flow (the measuring in `measure.ts` makes them for every table it meets, not only for a table of the document), so the cell's own pagination cuts between them and a row spacer goes into the nested table. One level only: a nested row is never split itself, and a table inside it is part of it.
   A line taller than the content area of a page (a very large font on a small page) cannot be moved to a place where it fits. Since 0.18.0 (`tallLineOverflow: 'clip'`, the default) it is limited to the content area: a CSS rule gives a span with a font size of more than 36 pt (it carries `data-ddt-big`; a length instead of the plain number of the document changes the line box by about 1 px in Chrome, so smaller sizes are left alone, since 0.18.3) `line-height: min(1.3em, <content height>)` (the editor sets `--ddt-lh` and `--ddt-line-max`), `measure.ts` lets a glyph box taller than the limit stand for the line box (as high as the limit, around the middle of the glyph box, so it does not swallow the small lines below it, since 0.18.3) and works out the box of such a line from it (the glyphs are centred in the capped box and stick out above and below it; `findLineStart` then tells lines apart by the middle of the caret), so every such line takes one page and the text after it starts on a page top. What the glyphs draw outside the paper is cut off: after the layout is final, the plugin gives the paragraph a `clip-path` polygon made of the sheets it really stands on, and no neighbour (since 0.18.1; the caret of a 400 pt font is taller than a small page and would show on the page before and after, `data-ddt-clip`, dropped in print, where the printer clips by itself). `'visible'` skips all of it.
   Which side of a page break the caret is drawn on: the position at the end of the last line of a page is also the start of the first line of the next page, so the line widget is registered with `side: -1` (a caret there is drawn after it, which keeps Home working on the next page). On a mouse press the plugin looks at where the press landed (`posAtCoords`): above the widget means the end of the line before it, and the plugin remembers that position in its state (`upstream`) and registers the widget with `side: 1` for as long as the caret stays exactly there (since 0.18.2). Any other selection change forgets it; typing moves it with the text.
   The caret of a tall line (since 0.18.4, `src/core/tall-caret.ts`): the browser draws a caret as tall as the font box, which the line height does not change, and a `clip-path` on the paragraph cannot cut it per line (the paragraph stands on both sheets). For a caret that would leave its sheet, and for the `upstream` position (the browser draws that caret at the start of the next line), the plugin view sets `data-ddt-own-caret` on the editor (`caret-color: transparent`) and draws a `.ddt-own-caret` element in `.ddt-host` at `coordsAtPos(head, upstream ? -1 : 1)`, cut at the paper of the sheet that holds the middle of the caret (`caretOnPaper`). Not drawn without focus, for a range, while composing, in print or with `tallLineOverflow: 'visible'`. Keys at a page end (since 0.18.5): the browser's own End key leaves its selection at the end of the text before the widget, but ProseMirror then rewrites the DOM selection to the position after the widget, so the caret was drawn on the next page. In the plugin's `apply`, `nativeSide` reads the DOM selection before it is rewritten and sets `upstream` from it (a selection that comes from the keyboard, not from a press). ArrowDown and ArrowUp go through `handleVerticalKey` in `caret-nav.ts`, which sets the selection itself: when it lands on a page-break position it marks the transaction with the same `upstream` meta (end of the line above the widget when the target point is above it), and when it lands at the end of an ordinary soft-wrapped line it places the selection one character earlier and asks the browser to move to the line boundary (`Selection.modify('move', 'forward', 'lineboundary')`), so the caret keeps the end-of-line side and does not jump to the start of the line below. Home, ArrowLeft and ArrowRight were right already in Chromium. In WebKit the start-of-line key (Cmd+Left on a Mac) at the start of the first line of a page went to the page above, so `handleLineBoundaryKey` swallows a start-of-line key when the caret is at a break position and not on the line above it (`upstream !== head`), and an end-of-line key when it is (the caret is already where the key would put it).
   A table in a cell (since 0.19.0, `src/core/table-insert.ts`): the toolbar's "Insert table" calls `insertTable(editor, size)`, which does not use Tiptap's `insertTable` command. It works out on a copy of the state where the table goes (before, after or in place of the paragraph at the caret, or in the middle of it after a split; a place that does not take a table changes nothing), puts the table in with one transaction, adds an empty paragraph below it when it would be the last block of its parent, and moves the caret into the first cell. `canInsertTable` counts the `table` ancestors (`tableDepth`) against the option `tableMaxDepth` (default 2); the pagination code needs no change, because a nested table made this way is the same kind of node as one that is loaded (cut between its own rows, one level).
   Table width (since 0.20.1, `src/core/styles.ts`): Tiptap's table view writes an inline `min-width` (the sum of 25px for each column) on the table and a `min-width: 25px` on each `<col>`. Both counted when the browser worked out the width, so a nested table of 13 or more columns in a cell of about 320px was wider than the cell, although the table has `width: 100%` and `table-layout: fixed`. The editor's CSS sets `min-width: var(--ddt-table-min-width, 0) !important` on tables, `min-width: 0 !important` on columns and `max-width: 100%` on tables, so a table is as wide as its parent and the columns share the width. Columns with their own `colwidth` (`<col style="width">`) are not touched. The pagination code reads heights from the drawn rows, so it needs no change.
   The table size grid (since 0.20.0, toolbar layer only, `createTablePicker` in `src/toolbar/create-toolbar.ts`, CSS in `src/toolbar/css.ts`): a menu entry of kind `picker` drawn at the top of the table menu, above "Insert table". It calls the same `insertTable(editor, { ...tableSize, rows, cols })` and is disabled where `canInsertTable` is false. The cell under the pointer is worked out from `clientX/Y` against the grid's box (a touch is captured by the element it began on, so `event.target` cannot be used), `touch-action: none` keeps the page from scrolling during a drag, and a `mousedown` default is prevented so the editor keeps the focus and the caret. The grid only grows while open (a row or column when the pointer is on the last one, up to `maxRows` x `maxCols`, which are 8 x 8 by default since 0.21.0, so it is fixed unless the option raises them) and is built again at its first size on each opening; hovering only toggles a class on the cells. The dropdown's own arrow-key handling skips a focus inside `.ddt-tb-picker`. Option `tablePicker` is cut to 1..100 rows and 1..20 columns in `normalizeTablePicker`; there is no new core function.
   "Insert table..." and the font size box (since 0.21.0, toolbar layer only, `src/toolbar/create-toolbar.ts`). The table menu entry is a `form` entry (the kind that "Custom" of the line spacing menu already uses); its `fill(panel, close)` now gets the dropdown's `close` and the entry may be disabled. After a form fills the panel the dropdown runs `keepInWindow` again (the form can be wider than the menu was, and near the right edge of the window it would run out of it); `fillTableForm` draws two number fields and a button; the numbers are cut to `tableMaxSize` (`normalizeTableMaxSize`: 20 x 20 by default, at most `TABLE_SIZE_LIMITS`) only when the table is made, not while typing, and the table is made by the same `insertTable(editor, { ...tableSize, rows, cols })` as the grid. The font size control is an `<input>` placed in the dropdown's root before the arrow button (`.ddt-tb-sizebox` is the root), so the list is still the generic dropdown. A typed value goes through `typedSize` (a comma, a trailing "pt", range `fontSizeRange`, kept inside `FONT_SIZE_MIN_PT`..`FONT_SIZE_MAX_PT` of the core) and then `setFontSize` / `unsetFontSize` like the list. Two details matter: the toolbar's `update()` runs after every transaction, so it skips the box while it has the focus (`input.matches(':focus')`, which also works in a shadow root) and the box applies what it had when it lost the focus, captured at once and applied one task later, because in Safari the focus change is made inside another command's transaction ("Applying a mismatched transaction" otherwise). A guard flag stops Enter (which gives the focus back to the editor and so blurs the box) from applying twice. `DEFAULT_FONT_SIZES` is the core's `FONT_SIZE_PRESETS_PT`.
   Selected table cells (since 0.19.1, `src/core/styles.ts`): Tiptap only puts the class `selectedCell` on them, so the library tints them with a `background-image` (a gradient of one colour, `--ddt-cell-selection`) layered over the cell's own background colour. The cell is not positioned and has no overlay: a `position: relative` cell is painted above the collapsed borders of the table, with its background under them (Chromium), and the lines between selected cells vanished. The print rule (`background-image: none`) takes the tint away.
   By default (`layout.widowControl` unless `false`) the word processor rule also applies: no single line of a paragraph alone, so a line
   that wraps past a page end moves the line before along. Switched off, lines already on a page stay there while the user types.
4. For each break the plugin adds a ProseMirror *widget decoration* ("spacer", a block-level box)
   right before the first line of the next page. Its height = rest of the current page + bottom margin + gap + top margin,
   so the next line lands exactly at the top of the next page's content area.
   Heights are written in quarter pixels with the rest carried to the next break, because engines drop fractions of their own steps (1/64 or 1/60 px), which would add up.
   A spacer inside a paragraph can make a browser re-wrap the line above it (Firefox on Windows does with Thai), so that the line
   ends past its page. The plugin checks for this after placing the spacers, marks that line as one that does not fit, and runs
   step 3 again, at most three more times.
5. Page count comes from the last page break and the bottom of the content. Page numbers are drawn as overlays.
6. Printing: every spacer becomes a real CSS page break (`break-after: page`) and the page margins become an `@page` rule
   (`size: <width>mm <height>mm` plus the layout margins, built in `src/core/styles.ts`), so the printed page boundaries equal the on-screen ones.
   Page numbers are printed through the margin boxes of the same `@page` rule. `counter(page)` counts the whole print job, so while more than one
   `printOnly` editor is on the web page, each named page counts with a counter of its own and prints the editor's page count (`createDocumentEditor` rewrites the rules of all of them when one comes or goes).
   Each editor writes two rules (`printPageRules`): a named page (`@page ddt-N`, used by its root with `printOnly`) and an unnamed fallback.
   Every fallback `<style>` is inserted before every named one, because Chromium applies `@page` rules in document order: an unnamed rule
   coming later overrides a named one.
   With the `printOnly` option (default on) the root is marked `data-ddt-print-only` and one `@media print` block (`PRINT_ONLY_CSS`, `:has()` based)
   hides every element that neither contains nor belongs to the editor, and resets the box styling of the elements that contain it.

The decorations are not part of the document, so `getValue()` is never polluted by layout.

## Paragraph indent limit

One rule, in `src/spec/ruler.ts` (`maxIndentMm`, `clampParagraphIndent`): no line starts left of the left margin or closer than 10 mm to the right margin.
The ruler's markers and the editor's indent commands both use it; `createDocumentEditor` tells the commands the current text width (`contentWidthMm`).
It applies when an indent is changed, not when a document is loaded.

## Demos

`demo/` holds 4 demo folders (5 pages), each with its own job: `html/index.html` (main demo = feature showcase, also published as the hosted demo), `html/bare.html` (the smallest page, on purpose), `next-app/` (Next.js/React integration example), `php/` and `go-template/` (backend integration examples, started with `npm run demo:php` / `npm run demo:go`).
Purpose of each, step-by-step run guide and how the hosted copy is made from the main page: `demo/README.md`. The main page is covered by `tests/browser/element-demo.spec.mjs`, the Next.js demo by `npm run test:next-demo`.

## Public API

See `src/core/types.ts` (`createDocumentEditor`, `DocumentEditor`), `src/ruler` (`createRuler`) and `src/toolbar` (`createToolbar`, `ToolbarOptions`).
For reports of wrong data, `src/spec/index.ts` exports `formatInvalidDataIssue`, `INVALID_DATA_MESSAGES` and the types `InvalidDataReport`, `InvalidDataIssue`, `InvalidDataIssueCode`;
the functions that build reports stay inside the library.

The element and the toolbar/ruler know each other only through hooks (`registerRuler`, `registerToolbar`), so a project that imports only `docs-designer-template/element`
stays free of both. `docs-designer-template/full` and the standalone file register all of it.

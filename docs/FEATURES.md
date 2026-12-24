# Features

_Last edited: 2026-12-25 00:25 (Asia/Bangkok) - matches version 0.32.2_

What the library can do, where each thing comes from, and how to reach it when there is no toolbar button.
Everything here is a default you can change: see "Making it your own" at the end.

How to read the tables:

- **Source**: `ours` is code of this library; `Tiptap` is a Tiptap extension that `createExtensions()` switches on (the list is in `src/core/extensions/index.ts`).
- **Button**: is there a button in the built-in toolbar (`toolbar` attribute / `createToolbar`). A feature without a button still works: use the shortcut, the typing rule or the command.
- **Demo**: can you see or try it in the main demo (`demo/html/index.html`, also the hosted demo).
- **Tests**: what is checked here. "fixtures" means a sample document with that content is loaded, round-tripped and paginated in the tests. "commands" means the editor command itself is exercised in a unit test.

## Page and document

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Paper size: A4 (default), A5, A3, Letter, Legal or custom, portrait or landscape (`layout.size`, `orientation`, `widthMm`, `heightMm`) | ours | yes (page with two arrows) | `setLayout()`, `layout` attribute / prop; `pageSizes` toolbar option for your own list | yes (the button, a sample paragraph, a "Try it" line) | unit + browser |
| Header and footer of the pages (shown since 0.29.0, edited on the page since 0.30.0, one mode for both since 0.31.0): double click in the header or footer area of a page (or the toolbar menu "Header & footer") opens the header and the footer of that page together with the text of the pages dimmed, as in Word; the caret goes to the side that was clicked and one click in the other moves it there; every page shows the line and the tab of both areas, and the lines run from one paper edge to the other; Esc, the close button or a double click in the text leaves both. While it is open the toolbar's font, size, colour, bold, italic, underline, strike and align buttons work on it, and extra buttons put in the page number, the number of pages and switch "Different first page"; typing shows on every page at once; the typing in both is one undo step of the text and `onChange` hears it (opening and closing without typing changes nothing). The text of a header and of a footer on every page, with the fields `pageNumber` and `pageCount`; a different first page; the text of the page starts below the header and ends above the footer, like Word (the margin is a least distance), and a header or footer with nothing in it takes no room. The footer stands at least 24 mm above the bottom edge in every browser (`footerMinDistanceMm`), the header 12.7 mm below the top edge (`layout.headerDistanceMm`, `footerDistanceMm`). Printed on every sheet since 0.32.0, where the screen draws them (the old page number is not printed next to a footer); no lists, tables, tab stops or images in a header or footer; a footer with content replaces the old page number | ours | no (while a footer has content the menu entry puts the page number field into it and the number of the old kind is not drawn) | `headerFooter` in the document JSON; `setHeaderFooter()` / `getHeaderFooter()`; `editHeaderFooter()` / `closeHeaderFooter()` / `getHeaderFooterEditing()`; `layout.differentFirstPage`; `headerFooter` option / prop (`header-footer="false"` switches it off) and `headerFooterOptions` (`doubleClickToEdit`, `labels`); toolbar items `headerFooter`, `differentFirstPage`, `pageNumberField`, `pageCountField`, `headerFooterClose`; CSS variables `--ddt-hf-body-dim`, `--ddt-hf-rule` (line colour), `--ddt-hf-rule-style` (`dashed`), `--ddt-hf-rule-width` (`1px`), `--ddt-hf-tag-bg`, `--ddt-hf-tag-color`, `--ddt-hf-field-bg`, CSS variables `--ddt-hf-font-size`, `--ddt-hf-color`, `--ddt-hf-font-family`, `--ddt-hf-line-height` | yes (the button "Add sample header and footer", the toolbar menu, a double click) | unit + browser |
| Page, margins, line height (`layout`) | ours | margins and line spacing menus | `setLayout()`, `layout` attribute; the `layoutchange` event fires only when the layout really changes | yes | unit + browser |
| Automatic page breaks (headings kept whole and with the next line, a table row, also one tied to others by a merged cell, is split over pages wherever a page ends, breaks inside long paragraphs; a table as wide as the page prints one pixel narrower so its right line stays whole, since 0.26.4) | ours | - | automatic | yes | unit + browser |
| Prevent single lines at page breaks (widow / orphan control, on by default) | ours | in the line spacing menu | `setLayout({ widowControl: false })` to switch it off, `layout` attribute / prop | yes (the menu, and a "Try it" line) | unit + browser |
| Page numbers `n / N` (off by default; on / off at run time); printed too: in the margin in Chrome and Edge (at the height of the screen number, since 0.26.1; 15 mm above the bottom edge of the sheet since 0.27.0, 10 mm before; the distance is the CSS variable `--ddt-page-number-bottom`), drawn into the document just before printing in Safari and Firefox (since 0.26.0, at the height of the screen number since 0.26.3, with the bottom margin of the page lowered to 5 mm there; checked in Firefox 162 on Linux since 0.32.2) | ours | yes (page with a number; follows the `show-page-numbers` attribute both ways) | `showPageNumbers` option / `show-page-numbers` attribute, `setShowPageNumbers()`, `pageNumberFormat`; the on / off switch is the entry "Page numbers" of the toolbar menu "Header & footer" since 0.30.0 (the separate button is the item `pageNumbers`, no longer in the default bar) | yes (switched on, with the menu entry) | unit + browser |
| Print only the editor's pages, on the document's paper size (Ctrl/Cmd+P). Several editors on one web page each start on a new sheet; their own paper size and margins apply in Chrome and Edge, not in Safari (editors with and without a header or footer can be mixed there since 0.32.1); the Cmd+P preview of Safari 27.0.1 differs from the PDF it saves (a Safari bug, fixed in Safari Technology Preview 259; see README, Known limits) | ours | - | `printOnly` (on by default); the browser print dialog | no (use the browser print) | browser |
| View mode and edit mode | ours | eye / pencil switch | `setEditable()`, `mode` / `editable` attribute | yes | unit + browser |
| Document JSON `doc@1`, unknown nodes kept unchanged | ours | - | `getValue()` / `setValue()`, `value` | yes (live JSON box) | unit |
| Other keys of the document JSON next to `version` / `layout` / `content` (a title, an id, your own data) are kept and given back (since 0.24.0) | ours | - | `keepExtraKeys` option / prop (default `true`), `keep-extra-keys` attribute; `false` writes only the three keys | yes ("Try it" list, live JSON box) | unit + browser |
| Marks the editor does not have (a `link` or `highlight` from another system) stay on their text, draw nothing and are saved again unchanged; Clear formatting keeps them (since 0.23.0) | ours | - | `keepUnknownMarks` option / prop (default `true`), `keep-unknown-marks` attribute; `false` removes them on load and reports `unknown-mark` | yes ("Try it" list, live JSON box) | unit + browser |
| Report of data that cannot be used as given (document structure, marks, layout, options), each problem with a code to translate (`formatInvalidDataIssue`). Unknown attributes are still dropped without a report; an unknown mark is reported only when `keepUnknownMarks` is `false` | ours | - | `onInvalidData` option / prop, `invaliddata` event; console warning by default | yes ("Load JSON" with a wrong value) | unit + browser |
| Tab key mode and keyboard way out (Escape, then Tab) | ours | - | `tabKey` option (`tab` default, `focus`) / `tab-key` attribute; Escape then Tab always leaves the editor | yes ("Try it" list; press Esc, then Tab) | unit + browser |
| Accessible name of the page for screen readers (`role="textbox"`, multiline) | ours | - | `editorLabel` option (default `Document editor`) / `editor-label` attribute | yes (the default name) | unit + browser |
| Toolbar menus from the keyboard: Enter or Space opens a menu on its first entry, arrows move, Escape closes, Tab out closes | ours | - | automatic | yes | browser |
| Thai input sequence check (WTT 2.0) | ours | - | `thaiInputCheck` option (`strict` default, `basic`, `false`, or `{ mode, typing, paste }`) | yes | unit + browser |
| Spell checking in the page (off by default; on / off at run time, from code only). The checking is done by the browser, not by this library. Known problem, planned after 1.0.0: Chrome checks no word of a paragraph that contains Thai text | ours (the switch) / browser (the checking) | no (removed in 0.5.0) | `spellcheck: true` option, `spell-check` attribute, `setSpellcheck()` | no | unit (the attribute of the editable area) |

## Text

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Bold, italic, underline, strikethrough | Tiptap (underline: Tiptap extension) | yes | Ctrl/Cmd+B, I, U (Ctrl/Cmd+Shift+S for strikethrough); typing `**text**`, `*text*`, `~~text~~` | yes | unit + browser |
| Inline code | Tiptap | yes (`<>`) | Ctrl/Cmd+E, typing `` `text` ``, `toggleCode()` | yes | unit + browser |
| Font family | ours | yes (font menu) | `setFontFamily()` | yes | commands |
| Font size (1-400 pt; the toolbar box takes 1-72 by default) | ours | yes (a box to type in and a list, 5 to 72) | `setFontSize()`, toolbar options `fontSizes` (the list) and `fontSizeRange` (the typed range) | yes | unit + browser (fixtures, `font-size-box`) |
| A line taller than the page content (a very large font on a small page, such as 400 pt on A5): limited to the content area, the text after it starts on the next page, what lies beyond the paper is cut off | ours | - | `tallLineOverflow` option (`'clip'` default, `'visible'`) / `tall-line-overflow` attribute / React and Vue prop | yes (it is the default: set a large size on A5 landscape) | unit + browser |
| Text colour | ours | yes (A with a colour bar; menu of colours, `colors` option) | `setColor('#ff0000')`, `unsetColor()` | yes | commands + unit + browser |
| Clear formatting | ours | yes | `unsetAllMarks()` through the editor | yes | unit |

## Paragraphs and blocks

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Align left, centre, right, Thai distribute (justify) | ours | yes | Ctrl/Cmd+Shift+L, E, R, J; `setTextAlign()` | yes | unit |
| Line spacing | ours | yes (menu, custom value) | `setLayout({ lineHeight })` | yes | unit |
| Tab character and paragraph indent (left, first line, hanging). Every line stays between the left margin and 10 mm before the right margin | ours | indent buttons (left indent; in a list they move the item one level), and the two indent markers on the top ruler (see Rulers). Tab character: no | Tab / Shift+Tab, `insertTab()`, `increaseIndent()`, `setParagraphIndent()`, `getParagraphIndent()` | yes (an indented paragraph; click in it and look at the ruler) | commands + fixtures + unit + browser |
| Room for the page number: with the numbers on and a bottom margin too small for the number (15 mm above the bottom edge), the pages break a little earlier, on screen and in print alike; the margins and the saved layout stay, usual margins change nothing (since 0.27.0). A number lower than 14 mm is printed at 14 mm in Safari and Firefox, and the console says so | ours | the page number follows (page with a 5 mm bottom margin) | `pageNumberReserve` option / prop (default `true`), `page-number-reserve` attribute; `--ddt-page-number-bottom` | yes ("Try it" list: very small bottom margin with the numbers on) | unit + browser |
| A paragraph indent larger than the text area (for example 100 mm on narrow paper) is drawn no further than the text area allows, so the text keeps at least 10 mm; only the drawing changes, the stored value stays (since 0.25.0) | ours | the markers on the ruler and the indent buttons follow the drawn indent | `shrinkIndent` option / prop (default `true`), `shrink-indent` attribute; `false` draws the stored value | yes ("Try it" list: indent a paragraph, then make the paper narrow) | unit + browser |
| Headings H1-H6, sizes 1.6, 1.35, 1.15, 1.1, 1.05 and 1 times the body size | Tiptap (sizes: ours) | yes (text style menu: Paragraph, Heading 1-6) | Ctrl/Cmd+Alt+1..6, typing `# ` ... `###### `, `toggleHeading()`; CSS `--ddt-h1-size` ... `--ddt-h6-size` | yes (H1-H6) | fixtures + unit + browser |
| Bullet list and numbered list | Tiptap | yes (two buttons) | Ctrl/Cmd+Shift+8 and 7, typing `- ` or `1. `, Tab / Shift+Tab to change the level, `toggleBulletList()` | yes | fixtures + unit + browser |
| Block quote | Tiptap | yes | Ctrl/Cmd+Shift+B, typing `> `, `toggleBlockquote()` | yes | fixtures + unit + browser |
| Horizontal line | Tiptap | yes | typing `---`, `setHorizontalRule()` | yes | fixtures + unit + browser |
| Line break inside a paragraph | Tiptap | no | Shift+Enter | no | document loading + browser (key press) |
| Table (rows, columns, header row, merge cells; a table can be put in a cell of a table) | Tiptap, the insert command is ours | yes (table menu), see "Tables" below | `tablePicker` (the size grid of the menu: first and largest size, 8 x 8 and fixed by default), `tableSize` (rows, columns, header row; the first size of the fields of "Insert table..."), `tableMaxSize` (the most that form makes, 20 x 20 by default), `tableMaxDepth` (default 2), `insertTable()`, Tab / Shift+Tab between cells, the Tiptap table commands; CSS `--ddt-cell-selection` (colour of selected cells), `--ddt-table-min-width` (floor of a table's width, default none), `--ddt-tb-picker-cell`, `--ddt-tb-picker-line`, `--ddt-tb-picker-fill` (the size grid) | yes | fixtures + commands + unit + browser |
| Undo and redo | Tiptap | yes | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y | yes | unit + browser |
| Undo and redo of the page setup (paper size, orientation, margins, line spacing, widow rule; since 0.22.2): one undo step each, in order with the typing; a margin drag on the ruler is one step | ours (`LayoutStep` in `src/core/layout-step.ts`, recorded by the Tiptap history) | yes (switch it off with the option `layoutHistory: false`, attribute `layout-history="false"`, prop `layoutHistory`; code calls `setLayout(patch, { undoable: true })`) | same keys as undo and redo | yes | unit + browser (Chromium and WebKit) |

## Rulers

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Horizontal and vertical ruler, drag the margin handles (mouse, touch, keyboard), units cm / mm / in / pt. The handles are thin grey lines on the grey margin zones | ours | - | `ruler`, `ruler-unit`, `ruler-parts` attributes, `createRuler()`; CSS `--ddt-ruler-handle`, `--ddt-ruler-handle-active`, `--ddt-ruler-handle-width` | yes | unit + browser |
| Hover tooltips with the name of every margin handle and indent marker; every text can be replaced | ours | - | on with `ruler`; `rulerOptions` property / prop, `createRuler({ labels, indentLabels })` | yes (rest the pointer on a handle) | unit + browser |
| Paragraph indent markers on the top ruler, in two rows that never overlap: first line (top) and whole paragraph (bottom). Click in a paragraph and the markers show its indent; drag one (or focus it and use the arrow keys, Shift = 5 mm), and the paragraph changes in one undo step. Drag the top marker left of the bottom one for a hanging indent. The markers are hidden in lists, block quotes and table cells, which have an indent of their own | ours | - | on by default with `ruler`; `ruler-indent="false"` / `rulerIndent={false}` leaves them out; `createRuler({ indent: true, onIndentChange })` and `setIndent()` on a ruler of your own | yes | unit + browser |
| While an indent marker is dragged: a dashed guide line runs from it down the page, and a label shows its name and distance in the unit of the ruler (for example `First line indent 1.25 cm`) | ours | - | on with the markers; `rulerOptions.indentGuide: false` switches the line off; `rulerOptions.formatIndentValue` and `indentLabels` change the label text; CSS `--ddt-ruler-guide`; `createRuler({ indentGuide, guideArea, formatIndentValue })` | yes | unit + browser |
| Type an exact indent: click a marker without dragging (or press Enter on a focused marker), type the distance (`1.25`, `1,25`, `12 mm`, `0.5"`) and press Enter; Escape or a click elsewhere cancels | ours | - | on with the markers; `rulerOptions.indentValueInput: false` switches it off; `createRuler({ indentValueInput })`; `parseIndentValue()` and `formatIndentValue()` | yes | unit + browser |

## Keyboard shortcuts

`Mod` is the Cmd key on a Mac and the Ctrl key everywhere else, so one list is right on every system. The library detects the system itself (`detectShortcutPlatform()`) and writes the keys for it in the toolbar tooltips; the main demo shows the table for the visitor's system.
The list is `DEFAULT_SHORTCUTS` (exported, with `shortcutLabel(id)`, `formatShortcut(keys)` and `detectShortcutPlatform()`); this table is made from it.

| Action | Windows / Linux | Mac | Source |
| --- | --- | --- | --- |
| Bold | Ctrl+B | ⌘B | Tiptap |
| Italic | Ctrl+I | ⌘I | Tiptap |
| Underline | Ctrl+U | ⌘U | Tiptap |
| Strikethrough | Ctrl+Shift+S | ⇧⌘S | Tiptap |
| Inline code | Ctrl+E | ⌘E | Tiptap |
| Align left | Ctrl+Shift+L | ⇧⌘L | ours |
| Center | Ctrl+Shift+E | ⇧⌘E | ours |
| Align right | Ctrl+Shift+R | ⇧⌘R | ours |
| Justify | Ctrl+Shift+J | ⇧⌘J | ours |
| Heading 1 | Ctrl+Alt+1 | ⌥⌘1 | Tiptap |
| Heading 2 | Ctrl+Alt+2 | ⌥⌘2 | Tiptap |
| Heading 3 | Ctrl+Alt+3 | ⌥⌘3 | Tiptap |
| Heading 4 | Ctrl+Alt+4 | ⌥⌘4 | Tiptap |
| Heading 5 | Ctrl+Alt+5 | ⌥⌘5 | Tiptap |
| Heading 6 | Ctrl+Alt+6 | ⌥⌘6 | Tiptap |
| Bullet list | Ctrl+Shift+8 | ⇧⌘8 | Tiptap |
| Numbered list | Ctrl+Shift+7 | ⇧⌘7 | Tiptap |
| Block quote | Ctrl+Shift+B | ⇧⌘B | Tiptap |
| Undo | Ctrl+Z | ⌘Z | Tiptap |
| Redo | Ctrl+Y | ⇧⌘Z | Tiptap |
| Insert a tab (inside a list: move the item in) | Tab | Tab | ours |
| Remove the tab before the caret (inside a list: move the item out) | Shift+Tab | ⇧Tab | ours |
| Line break inside a paragraph | Shift+Enter | ⇧Enter | Tiptap |
| Leave the editor (press Escape, then Tab; Shift+Tab goes backward) | Esc, then Tab | Esc, then Tab | ours (not a shortcut of the list above: it needs two key presses) |

- Ctrl+Y and Cmd+Shift+Z both redo on every system; the table shows the one each system uses most.
- Not listed: the browser's own editing keys (copy, paste, select all, arrows, Home, End), which work as they do everywhere else on the system.
- Tab inserts a tab character. Escape then Tab (or Shift+Tab) leaves the editor instead, so the keyboard is never trapped (WCAG 2.1.2); the option `tabKey: 'focus'` (attribute `tab-key="focus"`) makes a plain Tab leave it too. Inside a list it moves the item one level in (Shift+Tab: out); inside a table it moves to the next cell. The paragraph indent has no key: use the indent buttons or the ruler markers.
- A browser may keep a few combinations for itself (for example Ctrl+Shift+J opens the developer tools in Chrome on Windows), and a page cannot take them. The tests press keys inside the page, so they cannot see this: try the keys you rely on in your target browsers.
- Add or change shortcuts with the `extensions` option: a Tiptap extension with `addKeyboardShortcuts()` is appended to the built-in ones and wins over them. The library has no option yet to switch one built-in shortcut off.
- Tested with real key presses in Chromium, once as a Windows page (Ctrl), once as a Mac page (Cmd) and once on the real system the test runs on (`tests/browser/shortcuts.spec.mjs`); that spec also passed in CI on Linux, Windows and macOS (version 0.16.1, 13 December 2026). A real Mac was tried by hand only for typing, not for every shortcut.
- The list and block quote keys (and the toolbar buttons) toggle both ways, also after select-all (Ctrl/Cmd+A). Before 0.9.2 a second press after select-all did not switch the list or quote off.

## Tables

The table button opens a menu. At its top is a **size grid** (since 0.20.0, as in Word): move the mouse over it and the cells up to the one under the pointer light up, with the size written above them (`3 × 5`, rows first); click to insert a table of exactly that size. On a touch screen press, drag and let go; letting go more than one cell outside the grid cancels. The grid is 8 rows x 8 columns and fixed, as in Word (the toolbar option `tablePicker` changes the cells shown and lets it grow by a row or column while the pointer is on its last one, up to a larger `maxRows` x `maxCols`, or switches the grid off with `false`; the texts are `labels.tablePicker` and `labels.tablePickerSize`; the CSS variables `--ddt-tb-picker-cell`, `--ddt-tb-picker-line` and `--ddt-tb-picker-fill` set the cell size and colours). The grid works in a cell too and is greyed out where "Insert table" is. With the keyboard, Shift+Tab from the first entry reaches the grid, the arrow keys choose and Enter inserts. Under the grid: **Insert table...** (since 0.21.0; it opens two fields in the menu, rows and columns, that first show the size of the toolbar option `tableSize`, 3 x 3, and a button Insert; Enter in a field also inserts; the new table has a header row unless `tableSize.headerRow` is false; numbers above the limit of the toolbar option `tableMaxSize`, 20 x 20 by default, are cut to it, rows can be allowed up to 100 and columns up to 20), then, while the caret is in a table, **Add row below**, **Add column to the right**, **Delete row**, **Delete column**,
**Merge cells**, **Split cell**, **Header row on / off**, **Repeat header row on every page** (since 0.22.0, see below) and **Delete table**. An entry that does not apply is greyed out (for example everything but "Insert" outside a table).

**Insert table** also works with the caret in a cell of a table (since 0.19.0): the new table stands in the cell, with the caret in its first cell, and a paragraph is left under it so you can type below. If the caret is in the middle of a paragraph the paragraph is split around the table. The other entries (add row, add column, merge, header row, delete table) act on the table the caret is in, the innermost one, and Tab in the last cell of the nested table adds a row to it. The entry is greyed out when the caret is already as deep as the toolbar option `tableMaxDepth` allows (default 2: a table in a cell of a table, and no table in a cell of that one), while a group of cells is selected, and in view mode. A table nested more than one level deep is not cut at a page end (see below), so a third level (`tableMaxDepth: 3` or more) can run over the margins of a page where the rows of the outer table are cut. A nested table is as wide as the cell that holds it and its columns share that width, like in Word (since 0.20.1; before, every column asked for at least 25px, so 13 or more columns in a cell of a two-column table ran into the next cell); the CSS variable `--ddt-table-min-width` (for example `500px`) puts a floor under the width of tables again.

**Repeat header row on every page** (since 0.22.0, as in Word's "Repeat as header row at the top of each page"). It is a setting of one table, off by default: the table then runs on as one piece and its header row stands on the first page only. Switch it on from the table menu (a tick shows while it is on; it is one undo step) and the header rows of the table (the leading rows made only of header cells, so first "Header row on" must be used) are drawn again at the top of every page the table continues on, on screen and in print. The copy is not part of the document: it cannot be clicked or selected, is not saved or copied, and follows every change of the real header at once; the pages are laid out with the room it takes. The setting is saved as the attribute `repeatHeader` of the table in the JSON (a table without it is saved as before). The entry is greyed out outside a table, in a table without a header row and in a table inside a cell (Word does not repeat a nested table's header either). The copy is drawn both at a break between rows and over the next part of a row that is itself cut by a page break (since 0.22.1: a row taller than the room that is left, such as one long contract clause, runs on over the next page and has the header above its second and later parts; on screen the text of every cell starts below the copy and the row is that much taller, in print the strip is the first thing in each cell on the new sheet). In print the copy is placed against the table itself, not from numbers measured on screen, and the part of the row on the new sheet draws no top border or padding of its own (since 0.27.1: a Safari 27 print had the copy 1.5 px too far left and 2 px too high, with its top and left lines cut off, and Chrome printed its left line missing). Known limits: rows tied by a merged cell that spans rows, and a row with a table in one of its cells, have no copy above their next part; a header that takes half a page or more is not repeated; a row that does not fit under the copy on a page of its own is cut like a row taller than a page. For the developer: toolbar option `tableRepeatHeader: false` leaves the entry out, `tableSize.repeatHeader` (or `insertTable(editor, { repeatHeader: true })`) makes new tables with it on, `labels.toggleRepeatHeader` is the text, the editor option `repeatTableHeaders: false` (attribute `repeat-table-headers="false"`, React and Vue prop `repeatTableHeaders`) never draws a copy whatever the tables say, the CSS variables `--ddt-repeat-header-tint` (a colour over the copied cells) and `--ddt-repeat-header-opacity` change its look, the class `ddt-repeat-head` is on the copied rows, and the commands are `toggleRepeatHeader()` and `setRepeatHeader(true | false)` (`repeatHeaderState(state)` tells a button of yours what to show). The main demo has a long table with it on. Printing a table with a row cut between pages (since 0.28.0): the browser is not asked to cut the row. Just before printing the library makes a copy of the document in which such a table is one box for each page, laid out as on the screen, and prints that; the document you edit is not changed and the copy is gone after printing. It fixes two Chromium prints: a merged cell cut at a page end with the text of the next row printed over its last lines (a Chrome bug that also shows in a plain HTML table) and a row cut over many sheets whose first cell has far less text than the other cells losing the lines of that cell on the last sheet. In Safari and Firefox the same copy is printed. The tests do not check it there; a table with merged cells was looked at in real prints from Safari (macOS 27.0.1) and Firefox 162 (Linux) with 0.32.2, and every line of the table was there. A table of more than a thousand rows takes a few seconds longer to print.

**Merge cells** needs two or more cells selected first, so with the caret in one cell it is greyed out. Select cells by dragging across them like normal text, by clicking one cell and Shift+clicking another (a rectangle of cells), or with Shift+arrow keys from the end of a cell's text; the selected cells are drawn in the browser's own selection colour (change it with the CSS property `--ddt-cell-selection`); the table lines stay visible while cells are selected (since 0.19.1). **Split cell** only undoes a merge: it is available when the caret is in a merged cell, and greyed out in a normal cell (it does not cut a normal cell into several, as Word does). A merged cell that a page break would cut is split over the pages together with the cells beside it, at the page end, like in Word (since 0.17.6; from 0.10.0 to 0.17.5 a group that fitted on one page moved whole to the next page, and since 0.17.5 a taller one was split).

Inside a table: Tab moves to the next cell (and adds a row after the last cell), Shift+Tab goes back. Every other Tiptap table command (`addRowBefore`, `addColumnBefore`, `toggleHeaderColumn`, ...)
is available through `editor.tiptap.commands` or `editor.tiptap.chain()`, so you can add a button of your own for it:

```js
el.toolbarOptions = {
  items: [
    'bold', 'italic', 'separator', 'table', 'separator',
    {
      id: 'row-above',
      label: 'Add row above',
      icon: '+row', // a whole <svg>...</svg> string or a short text
      onClick: (editor) => editor.tiptap.chain().focus().addRowBefore().run(),
    },
  ],
}
```

Page breaks and tables: a table row that crosses the end of a page is split over pages wherever the page ends since 0.17.6 (from 0.17.0 to 0.17.5 only a row taller than one page was split, so a row that merely crossed the page end jumped whole to the next page; the lines that close and open the row are drawn at the page edge, and a header row never stays alone at the bottom of a page). Rows tied together by a merged cell that spans rows are split in the same way (the browser would share the extra height of a tall merged cell over the rows it covers, so the rows of such a group are held at the height the page breaks were worked out for; the last row takes the extra height). A table inside a cell of such a row is cut between its own rows in the same way since 0.17.11 (before, it moved whole to the next page and, when taller than a page, ran through the margins); Word does the same. Known limits: only one level of nesting is cut (a table inside a nested row stays one box with that row), a nested row taller than a page is not split, and the header row is repeated only for a table that has the setting on (see "Repeat header row on every page" above; not in a nested table, as in Word, and not above the second part of a row that is itself cut). See also "Known limits" in the README.

## Not included

These are not part of the editor today: images, links, code blocks (headers and footers are shown since 0.29.0, edited on the page since 0.30.0 and printed since 0.32.0; images, odd and even pages, sections, lists, tables and tab stops in them are not planned for the first version), footnotes, columns, text highlight, subscript and superscript, a different paper size or orientation per section.
Template variables, signatures and anything tied to a database are out of scope for this library (see "Scope" in the README).

## Making it your own

- Toolbar: choose, order and replace buttons (`items`, your own buttons with `CustomToolbarItem`), fonts, icons, labels, sizes, margin presets. See "Toolbar and ruler" in [USAGE.md](USAGE.md).
- Editor: add your own Tiptap extensions with the `extensions` option (they are appended to the built-in ones). Their nodes and marks load and save like the built-in ones. The demo does not show this: it needs a build step.
- Use only what you need: the core editor, the ruler, the toolbar, the Web Component and the React and Vue adapters are separate imports.

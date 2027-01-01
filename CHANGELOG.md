# Changelog

All notable changes to this project are written here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the version numbers follow [Semantic Versioning](https://semver.org/).
Package version (semver) is separate from the document JSON `version` (`doc@1`).

- Versions 0.0.0 to 0.2.x were development builds. None of them was published to npm; the first release on npm is 1.0.0. While the major number is 0, the public API may change in minor releases.
- The date of a version is the date of the git commit that contains it (Asia/Bangkok, UTC+7). Git tags and compare links start with 1.0.0.
- Each entry groups its changes under Added, Changed, Fixed and Removed. Changes to tests and docs are listed under Changed with the prefix "Tests:" or "Docs:".

## Unreleased

Nothing yet.

## 0.33.7 - 2026-12-31

The two things 0.33.6 left open (patch, bug fixes). No new option; nothing looks different until the page has to move.

### Fixed

- Typing, the arrow keys, Enter, Backspace and undo no longer leave the caret under the toolbar and the ruler of `<docs-designer-template>` (and of the Vue component, which is built on it), which stay at the top while the pages scroll: the page moves down by what was hidden, in the text and in an open header or footer. A block that is selected as a whole (a picture from an extension of yours) is brought out as far as there is room, and so is the table cell that a selection of cells made with the keys has reached: all of a low cell, the lower 150 px of a tall one, so that the page does not jump to the start of a long cell (a tall cell that ends close under the toolbar still moves the page by up to about that much). This works inside a scroll box of your page too. A caret that is in view does not move the page, a click or a selection made with the mouse never does, and a toolbar that does not stay at the top of the screen is left alone. On a touch screen the page is moved once it has come to rest, about 0.3 seconds after a key, and not after a finger has been put on it. With the React component or `createToolbar()`, a bar of your own that stays on screen is your page's to allow for.
- "Page number in footer" of the toolbar menu goes to a footer that is already open and had been scrolled away, and puts the number where the caret was in it.

### Changed

- Tests: `tests/browser/caret-under-toolbar.spec.mjs` (new). Two tests that failed on a Mac were at fault themselves, not the library: the printed page number is now measured from the pixels of its digits (the word box of the Mac's system font is about 2.5 mm too tall), and the React scrollbar check gives the box a scrollbar of its own where macOS hides them.

### Known limits (documented, not changed)

- A toolbar taller than the part of the screen that is visible (a small phone with its keyboard open) leaves the pages where they are: there is no room below it for the line.
- The key End on a wrapped line that is under the toolbar brings out the next line, not the one with the caret.
- On a phone, a double tap on a header or footer just below the toolbar can open it without the keyboard focus, because the toolbar grows a row over the point that was tapped. Seen in Chrome's phone emulation only, and the same in 0.33.6.

## 0.33.6 - 2026-12-30

Two defects found on an iPhone simulator (patch, bug fixes).

### Fixed

- "Edit header" and "Edit footer" of the toolbar menu, and `editHeaderFooter()`, scroll to the header or footer they open: to the middle of the window, or to the bottom of it where the toolbar reaches past the middle (a short window, as on a small phone). Before, the page did not move: what was typed could be off the screen or under the sticky toolbar. A double click or double tap on a header or footer does not scroll, as before. A page that calls `editHeaderFooter()` by itself, for example right after loading, is scrolled too.
- On a phone, the box for typing an exact indent (ruler) lost the value: the number keyboard of an iPhone has no Enter, and its ✓ closed the box without a change. In a box opened by a finger or a pen, putting the keyboard away now applies what was typed. Leaving the box in any other way still cancels it: a click or tap elsewhere (also in a frame or in the page around one), Tab, Escape, another window, the editor being taken away. A box opened with the mouse or the keyboard behaves as before.

### Changed

- Tests: `tests/browser/header-footer-reveal.spec.mjs` (new) and the ruler's unit and browser tests cover both. A test or page that calls `blur()` on an indent box opened by a finger or a pen now applies the value: use Escape to cancel.

## 0.33.5 - 2026-12-30

Screen readers: a header or footer was read once for every page (patch, bug fix). Found in the accessibility tree of Chromium; nothing looks different on screen.

### Fixed

- The header and the footer drawn on the pages are given to screen readers once, not once for every page before the text begins. With a different first page, the first page's and the other pages' are each given once. While they are open for editing they are read from their editors only. A page number or page count field in that one copy says the number of the page it stands on.

### Changed

- Tests: `tests/browser/qa/screen-reader.spec.mjs` also checks the header and the footer.

## 0.33.4 - 2026-12-30

Screen readers: five things that would have been read wrongly (patch, bug fix). Found in the accessibility tree of Chromium (what a browser hands to a screen reader); nothing looks different on screen.

### Fixed

- The numbers on the ruler are no longer read as loose text. The ruler's handles still say their name and value.
- While the editor cannot be edited (`editable: false`, `mode="view"`, `setEditable(false)`) the text area has `aria-readonly`, so it is not announced as a box to type in.
- A page break inside a table is no longer counted as one more row of the table.
- Menu entries that run a command ("Insert table...", "Add row below", "Delete table", "Edit header", "Remove footer" and the like) are announced as commands (`role="menuitem"`), no longer as one choice of a set. "Repeat header row on every page" is announced as an on / off entry. Entries that choose a value are as before. A page or a test that looks these entries up by `role="menuitemradio"` has to use `menuitem`.
- The page numbers drawn on the pages (`showPageNumbers`) are no longer read as one block after the end of the text.

### Changed

- Tests: `tests/browser/qa/screen-reader.spec.mjs` checks the five points (the accessibility tree itself in Chromium).

## 0.33.3 - 2026-12-29

React: the top ruler stays over the pages when the component has a style of its own (patch, bug fix).

### Fixed

- React: with `ruler` on, a `style` or `className` that changes the width or the place of the component's box (`width`, `maxWidth`, padding, margin, border, its place in a flex column) moved the pages but not the top ruler (for example 129 px off with `width: 800` in a page 1100 px wide). The ruler is now laid over the box's content area, where the pages are centred, and follows it when the style or the room changes. The Web Component and Vue were not affected. A CSS `zoom`, a `transform` or `position: fixed` set on the component's own box is still not followed: put it on an element around the component.

### Changed

- React: inside `[data-ddt-react-ruler]` the ruler now stands in an element of its own (`data-ddt-react-ruler-area`), which takes over the see-through border that kept the room of a scrollbar free.
- Tests: the React browser test checks the top ruler against the pages under twelve box styles, a style from a class, a right-to-left page and a neighbour that grows in a flex row, and a centred box that scrolls.
- Docs: `docs/USAGE.md` says which styles belong on an element around the React component.

## 0.33.2 - 2026-12-29

A row of a table inside a table cell that is taller than a page is now split over the pages (patch, bug fix). Until now such a row ran through the bottom margin, the gap between the pages and the top margin of the next page, and the line at the page end was cut in half on screen and in print.

### Fixed

- A nested row that no page can hold is split cell by cell, like a row of the outer table: it starts where it stands, and its lines go on at the top of the next pages, inside the padding of the cells around it. The same holds for a group of nested rows tied by a merged cell, and for tables nested deeper. It was so since tables in a cell were first cut between their rows (0.17.11).
- A nested row that a page can hold is laid out as before: it is not split, and no page break moves in a document whose nested rows all fit.

### Changed

- Where a nested row is cut, the nested table is closed and opened by the lines of the outer row at the page edge; it has no lines of its own there.
- In the result of `computePageBreaks`, a break inside such a nested row carries the way to it (`deeper`), and so does its group of rows (`groups[].path`). Both are set only in that case.
- Tests: `tests/browser/qa/table-split.spec.mjs` replaces the check that accepted a nested row running over the page end with seven shapes over four page layouts, typing, deleting and undo in such a row, and the PDF page count; `tests/unit/pagination.test.ts` has three tests of a split row inside a split row.
- Docs: README, `docs/FEATURES.md`, `docs/ARCHITECTURE.md`, the limits table in `docs/journal/M5-review-and-hardening.md` and the `tableMaxDepth` comment no longer name the old limit.

## 0.33.1 - 2026-12-28

### Fixed

- A CSS rule the web page added or removed while the editor was open could leave the page breaks wrong until `relayout()` or a reload: after an edit 0.33.0 looked at only a few blocks. Every block that did not change is now checked, and the next edit measures everything again when one stands otherwise.
- An editor hidden while pages further down were still waiting (a tab of the web page) reported one page until it was shown again. It now keeps its pages.

### Changed

- The pages further down follow an edit sooner (300 pages of long paragraphs, cloud machine: Firefox 2 to 4 s instead of 5 to 7 s, WebKit about 1.5 s instead of 5 to 6 s). In a document of more than 48 pages that work now waits until the changes pause for half a second, so that a key does not wait for it; until then `data-ddt-pending` stays on the editable area.
- Tests: `incremental-layout.spec.mjs` checks a CSS rule added while the editor is open, and an editor hidden while pages wait. `undo-layout.spec.mjs` waits for `data-ddt-pending` to go before it checks the pages.

## 0.33.0 - 2026-12-28

### Added

- The editor option `incrementalLayout` (default `true`; attribute `incremental-layout`, React and Vue prop `incrementalLayout`): `false` measures and draws every page after every edit, as before this version.
- `relayout()` on the editor, the Web Component and the React and Vue refs: measures every page again, now. For a change the library cannot see, such as a CSS rule the web page adds while the editor is open.

### Changed

- Typing in a long document is much faster. After an edit only what changed is measured, the pages in view and at the caret are worked out at once, and the pages further down follow in short steps in the background (the editable area has `data-ddt-pending` while some are waiting; `onPagesChange` and `getPageCount()` settle when they are done, and printing finishes them first). The pages break in the same places as in 0.32.9, apart from the half-pixel case under Fixed. A new value, a change of paper, margins, line spacing or width, a font or an image that arrives, and a very large paste or delete still measure everything. Two kinds of typing still slow down with the number of pages: in WebKit far down a very long document, where the browser takes that long to paint the page sheets, and in Firefox below many tables with merged cells that are cut by a page, which are drawn again on every edit.
- Demo: the box with the document JSON is written 400 ms after typing pauses instead of on every key (on a long document writing it took longer than the edit).
- Tests: the element demo test checks that the JSON box waits for the pause and is up to date before "Load JSON".

### Fixed

- A line that ends exactly half a pixel past the end of a page (seen in Firefox) could stay on that page or move to the next one, depending on rounding noise in the measured numbers. It now always stays on the page.

## 0.32.9 - 2026-12-27

### Fixed

- React: with `ruler` on and the component's own box scrolling itself (a fixed height with `overflow: auto`), the top ruler stood off the paper by half the width of the scrollbar, where scrollbars take room (Windows, or a Mac set to always show them). The ruler now keeps the same room free. The Web Component and the Vue component did not have this problem.
- WebKit, documents with a header or a footer: when the header or footer changed its height by itself (a web font that arrives, a changed font size variable), the browser reported "ResizeObserver loop completed with undelivered notifications" as an error on the web page. The pages are now laid out again in the next frame.
- The correction for a line that a page break pushes onto an extra line of its own (it happens in Firefox on Windows) now tries up to six times instead of three. With three, one line could still run into the bottom margin in WebKit and Firefox in the test that forces this at every page break.

### Changed

- Tests: the React browser test checks the ruler over a box with a visible scrollbar. The page number room test no longer depends on where a page happens to end, so it also holds in Firefox. The typing speed test now names the number of characters it types (360, not 200).

## 0.32.8 - 2026-12-27

No change to the library code.

### Changed

- Docs: docs/USAGE.md. The React and Vue examples that give the editor a fixed height now also set `overflow: auto`: without it the pages ran past the box and covered what came after. The lists of Vue events now name `header-footer-change`, and the list of React props names `onHeaderFooterChange`. The note about which apps the Vue component was tried in is up to date.

## 0.32.7 - 2026-12-27

### Fixed

- In a print from Firefox, a table with a row or a merged cell cut between two pages lost text: the first line of each following sheet of that table was cut off, a little more on every sheet. The rows of such a table now keep in print the height they have on screen (tried with Firefox 162 on Linux; 0.32.6 and 0.32.5 were wrong).
- The text styles of the web page around the editor no longer change the text on the paper, on screen or in a PDF: styles set for the whole page (such as `body { text-align: center }`, `letter-spacing`, `text-transform`, `line-height`) and rules for plain elements (such as `p { ... }`, `h1 { ... }`, `ul { list-style: none }`). To style the paper on purpose, name the editor in the rule, for example `.ddt-host .ProseMirror h1 { ... }`. A web page that relied on a plain rule to style the paper has to change it in this way.
- In Chrome, a sheet that started after a page end between two rows of a table, in a document with a header or a footer, had an extra thin line at its very top, above the header. It is gone.

### Changed

- Tests: new browser tests `host-styles.spec.mjs`, `print-window-rows.spec.mjs` and `print-stray-line.spec.mjs`; `print-row-break.spec.mjs` follows the change to the Chrome print.
- Docs: README (Browser support and Known limits), docs/USAGE.md (styling the text on the paper), docs/FEATURES.md and docs/ARCHITECTURE.md.

## 0.32.6 - 2026-12-26

### Fixed

- In a print from Firefox, a page that ended between two rows of a table did not end there: the rows ran over the foot of the sheet, the sheets after it started lower than on screen or a blank sheet was left, and the header, footer and page number of those sheets were missing or stood in the wrong place. The sheets now start with the same rows as the pages on screen, each with its header, footer and number, also for a table in a quote or in a list (tried with Firefox 162 on Linux; 0.32.5 was wrong). Chrome and Safari print as before.

### Changed

- Tests: `print-row-break.spec.mjs` checks, in print media, that the row of a page break stays a table row in Firefox and that the header and footer in it are as wide as the text area.
- Docs: README, Known limits: the line about a merged cell in Safari says what 0.32.3 fixed, and a new line describes a table with many merged cells that Firefox still prints wrong.

## 0.32.5 - 2026-12-26

### Fixed

- In the print of a table with a row cut over pages, everything after a page break between two rows stood 1 px higher than on screen, and 1 px more after each further one. A row that started a sheet then lost its top line (seen under a repeated header row), and over many pages its text could reach the top edge of the sheet. The rows now stand where the screen has them, and a row that starts a sheet has its whole top line.

### Changed

- Tests: `print-copy.spec.mjs` checks that the rows of the printed table stand where they stand on screen, and that a row starting a sheet has its top line.
- Docs: README, USAGE, FEATURES and the demo say which paper is selected when printing: no web page can set the paper of a real printer; Save as PDF takes the document's size in Chrome and Firefox, not in Safari.

## 0.32.4 - 2026-12-26

### Fixed

- Printed on a paper larger than the document, the text outside tables, the header and the footer wrapped at the width of that paper while the tables kept theirs: the lines broke differently from the screen and the line of a quote ran past its text. Safari takes the paper size from its print dialog, so an A5 document went to A4 unless the person changed it. The text now keeps the width of the document. On a paper of the document's size the lines break as before.

### Changed

- Tests: `header-footer-print.spec.mjs` prints an A5 document on A4 and checks that every word stands where it stands on A5.
- Docs: README, USAGE and FEATURES say how to print a landscape page or another paper size from Safari: set Paper Size and Orientation in the print dialog to match the document. Safari 27.0.1 sets neither from the document. The notes on several editors no longer say that Safari takes the paper size from the last one. The demo says so next to its paper size menu.

## 0.32.3 - 2026-12-26

### Fixed

- A quote that goes over pages drew its side line through everything between the text of two pages: on screen across the foot of one page, the gap and the head of the next, and on a printed sheet with a header or footer through both. The line now stands beside the text only, as in Word, also for a quote in a list, and keeps the width, style and colour your CSS gives it.
- Safari printed about 3 mm of extra space between the first two lines of a merged cell, on the first sheet of a table that was cut inside a row, in a document with a header or footer. (Where less than 5 mm of the sheet is left below the text area, that table prints as before.)

### Changed

- Tests: `header-footer-print.spec.mjs` checks the line of a quote over pages on screen and on every printed sheet.

## 0.32.2 - 2026-12-25

### Fixed

- Firefox printed a blank sheet before and one after the document (7 sheets came out as 9). It now gets no CSS page name (it does not read named `@page` rules anyway) and a new sheet only before an editor that follows another one.
- Firefox put the header, the footer and the page number of every sheet after the first in the wrong place, over the text on some sheets. Each box that opens a sheet now holds them itself there, also when the sheet starts inside a list, a quote or an indented paragraph. Chrome, Edge and Safari take the same path as before.

### Changed

- Tests: `header-footer-print.spec.mjs` checks the placing with Chromium made to answer like Firefox; `print-anchor.test.ts` is new. Printing itself was checked outside the tests with Firefox 162 on Linux (not on macOS or Windows), and by real prints on macOS 27.0.1: Safari (three editors, and a table with merged cells over seven sheets whose text is in the PDF once, the fix of 0.32.1) and Chrome 159 (the same table, with the browser's headers and footers on). In the Safari print the first line of one merged cell stands about 3 mm apart from the second; not fixed, cause not known.
- Docs: what was tested in Firefox, Safari and Chrome.

## 0.32.1 - 2026-12-25

### Fixed

- Safari: several editors on one web page, some with a header or footer and some without, now print correctly. Before, they shared one `@page`, that of the last editor: blank sheets came out (11 sheets for 8 pages with two editors), or the text of an editor without header and footer started 5 mm from the top. While one editor on the page prints a header or footer, every editor now uses the same small `@page` margins there and makes its own top margin inside the page. Chrome and Edge, and a page with one editor or with no header and footer at all, print as before.
- Safari: a table with a row cut over pages no longer puts its whole text into the PDF once for every sheet it stands on (a search or a copy in the PDF found each line several times). In the print copy, what a sheet does not show of the table is now invisible; the lines, the text and the page breaks on paper do not change.

### Changed

- Docs: the browser support claims now say what was tested. Microsoft Edge 159 was tried on Linux only.
- Tests: `print-copy.spec.mjs` checks that every word of a cut table is visible in one box only; `header-footer-print.spec.mjs` checks several editors in a browser without page margin boxes and named pages.

## 0.32.0 - 2026-12-24

The header and the footer are printed. Every sheet of the paper (and of a PDF) gets its own header and footer where the screen draws them, with the right page number and page count, and the page is printed at its real size in Safari 27.0.1 also when it has no page numbers.

### Added

- **Printing the header and the footer.** A document with a header or a footer prints them on every sheet, at the same height as on the screen (the first page's own header and footer with `differentFirstPage`, the fields `pageNumber` and `pageCount` right on every sheet). The text starts where the screen starts it, also on the sheets after the first, also with a table row that is cut between pages, a header taller than the top margin, other paper sizes, landscape and unusual margins. The dashed lines, the "Header" and "Footer" tabs and the dimmed text of the open editing mode are not printed; text typed in an open header is printed. Several editors on one page print their own headers and footers.
- Browser test `tests/browser/qa/header-footer-print.spec.mjs` (printed PDF against the screen: sheets, heights, fields, other paper, a cut table row, the open mode, several editors, the printed width) and unit test `tests/unit/print-sheet-rules.test.ts`.

### Changed

- While a header or footer is printed, the top and bottom margins of `@page` are 5 mm (the left and right ones stay) and the text gets its real top margin inside the page area (the padding of the first sheet, a box as high as the margin at the top of every other sheet). A browser clips what is drawn in the margin of `@page`, and prints its own header and footer in a large one. A document without a header and a footer takes none of this path: its print is the same as in 0.31.0 (checked pixel for pixel in Chromium on five documents: A4, A4 with page numbers, A5 landscape, Letter with unequal margins, and a table with a cut row).
- While a footer has content the old page number (`showPageNumbers`) is no longer printed next to it (before it was printed twice). With a header only and `showPageNumbers`, the old number is printed as before; Chrome and Edge now draw it into the document there too (a 5 mm margin is too small for a margin box).
- Docs: README, FEATURES, ARCHITECTURE and USAGE say that the header and the footer are printed; ARCHITECTURE and USAGE explain how, and what Safari 27.0.1 does with them (measured in real Safari PDFs: the sheets after the first keep their top margin; Safari's own header and footer fall outside the paper at a 5 mm margin).

### Fixed

- **A table with a row cut over pages could print shifted in Safari Technology Preview** (an empty strip above the repeated header row, the last row cut off under the next paragraph; Safari 27.0.1 and Chrome did not do it). WebKit still cuts what lies behind a clipped box of the print copy into pages, and a line that fell on a page end there was pushed down, with everything the box shows. The boxes after the first are now one piece for pagination (`contain: size`). Chrome prints the same as before (checked pixel for pixel). Reproduced and checked with WebKitGTK 2.52, the same layout engine as Safari, and confirmed with PDFs printed from Safari Technology Preview (a table with and without header and footer) and Safari 27.0.1.
- **Safari 27.0.1 printed the page 6.7 % too large** whenever nothing on the printed page was as wide as the text area. That Safari lays a page out at 90 pixels per inch (1.25 times narrower than the page area) and scales the result up, unless something is wider than that layout, then it shrinks the page back to the real size. The old page-number box of Safari (as wide as the text area) did that by accident, so printing with page numbers was right and printing without them was too large (text, margins, table lines, everything). The printed text area (`.ddt-paper`) now has a minimum width equal to the text area, always (`printOnly` editors), so the size is right with and without page numbers. In Chromium the rule changes nothing (the same text positions with and without it; Firefox is checked by the browser tests only); Safari Technology Preview does not enlarge, and the rule changes nothing there.

## 0.31.0 - 2026-12-24

Editing the header and the footer is now one mode, like in Word: opening either one opens both, and the lines that mark them run from one edge of the paper to the other. Printing a header and a footer moves from this version to **0.32.0** (it was planned here); they are still not printed.

### Added

- CSS variables `--ddt-hf-rule-style` (default `dashed`) and `--ddt-hf-rule-width` (default `1px`) next to `--ddt-hf-rule` (the colour): a developer sets the look of the boundary lines the same way as every other part of the editor.
- Every page shows the line and the tab ("Header", "Footer", "First page header", "First page footer") of its header and its footer while the mode is on, so the whole document shows where the areas are, not only the page being edited.

### Changed

- **One mode for both.** A double click (a double tap on a touch screen) in the header area or in the footer area, the toolbar menu "Header & footer" (Edit header, Edit footer), and `editHeaderFooter(kind, { page })` all open the header **and** the footer of that page together. The caret goes to the side that was asked for (the one that was double clicked). One click in the other box moves the caret there, and the toolbar follows it (`getActiveEditor()` and `onActiveEditorChange` report the box that has the caret; `getHeaderFooterEditing()` is still `{ kind, slot, page }` and now names that side). A click in the area of another page opens that page's pair. The text of the pages stays dimmed and cannot be reached; Esc in either box, the close button, or a double click in the text closes both. Calling `editHeaderFooter` again for the other side of the same page only moves the caret.
- **One undo step for both sides.** Everything typed in the header and in the footer between opening and closing is one step of the history of the text, as before for one side. A pair that is opened and closed without typing changes nothing: no `onChange`, no `onHeaderFooterChange`, no undo step (a side is written back only when something was typed in it; the editor writes its text a little differently from the stored one, which used to count as an edit).
- **The boundary lines run from the left edge of the paper to the right edge** on every paper size, in portrait and in landscape (before, they stopped at the margins). The text of the boxes stays inside its margins. The tab stays at the left margin. The footer line stands above the footer box (which keeps its least distance from the bottom edge) and the header line below the header box, on every page.
- The toolbar button `pageNumberField` (puts the page number in) now shows a page with a **"1"**, as the old page number button did, and stands beside the "N" of `pageCountField` (the number of pages). The two read as a pair and neither is the same picture as another button that is shown at the same time. (The old `pageNumbers` button, a page with two lines of text and a small "1", only appears when a developer lists it or turns the feature off.)
- Double click in the footer area of a page whose last paragraph goes on to the next page opened the header of the next page: the first click of the double click moved the caret to the end of that paragraph and the browser scrolled there, so the second click landed elsewhere. The area is now taken from the first click.
- Docs: the printing of a header and a footer is planned for **0.32.0** (it was 0.31.0 in FEATURES, ARCHITECTURE, the README and the demo text); the date of 0.30.0 below is the date of its commit.

### Known limits (documented, not changed)

- Not printed yet (0.32.0).
- Same as 0.30.0: no lists, tables, headings, tab stops, indents or images in a header or footer; the `even` set is stored but not shown; no keyboard shortcut opens a header and no screen sets the distance of the header or footer from the edge.
- Not checked: Safari / WebKit with this build, a real Thai input method (IME) when the caret moves between the two boxes, a real touch screen.

### Changed (tests and docs)

- Tests: `header-footer-edit.spec.mjs` now has 25 checks (11 new or rewritten: both boxes open from the header, from the footer and from the menu; the caret and the toolbar editor follow a click; typing goes to the side that has the caret; open and close without typing changes nothing; one undo step for both sides; Esc and a double click close both; a tab and a line on every page; the lines touch both paper edges on A4, A5, A3 landscape, Letter, Legal landscape and a custom size, and the boxes keep the margins; the CSS variables; different first page for both sides; empty header and footer; Thai text in both boxes). The browser specs ran in Chromium (46 of 46 specs) and the three header and footer specs in Firefox 162 (the one check that needs print media only fails in the test driver); unit tests 726.
- Docs: FEATURES (the row, "not part of the editor today"), USAGE (section "Editing them"), ARCHITECTURE (editing on the page), README (Known limits), the demo text and `src/core/styles.ts` (the variables).

## 0.30.0 - 2026-12-24

The header and the footer can be edited on the page, like in Word: double click in the header or footer area of a page (or use the toolbar menu "Header & footer"), type, and leave with Esc. They are still **not printed** (printing is planned for 0.32.0).

### Added

- Editing on the page: a double click (a double tap on a touch screen) in the header or footer area of any page opens it in a small editor of its own, standing in the box of that page. The text of the pages is dimmed (`--ddt-hf-body-dim`, default 0.4) and cannot be reached, a dashed line marks the edge of the area and a tab names it. What is typed shows on every page at once; the footer grows upwards and a taller header pushes the text down. Esc, the close button, or a double click in the text leaves it. Nothing opens while the editor is read only (`editable: false` or the view mode) or the feature is off. A header or footer left empty is removed.
- A header or footer can be added to a document that has none: double click in the empty area, or the toolbar menu.
- Toolbar items (all in the default toolbar, each can be left out or replaced): `headerFooter` (the menu: Edit header, Edit footer, Different first page, Remove header, Remove footer), and, shown only while a header or footer is open, `differentFirstPage`, `pageNumberField`, `pageCountField` and `headerFooterClose`. The formatting buttons (bold, italic, underline, strike, colour, font, size, alignment, clear formatting, undo, redo) act on the box that is open and show its state; headings, lists, quote, line, indent and table are switched off while one is open.
- API: `editHeaderFooter(kind, { page })`, `closeHeaderFooter()`, `getHeaderFooterEditing()` (`{ kind, slot, page }` or `null`), `insertHeaderFooterField('pageNumber' | 'pageCount')`, `isHeaderFooterEnabled()`, `getActiveEditor()` (the small editor while a box is open, else the text) and `onActiveEditorChange(listener)`; the same methods on the element, the React `ref` and the Vue `ref` (`editHeaderFooter`, `closeHeaderFooter`, `getHeaderFooterEditing`). New types `HeaderFooterEditing`, `SetHeaderFooterOptions`, `HeaderFooterLabels`.
- `setHeaderFooter(value, { undoable: true })` makes the change one undo step.
- Options (`headerFooterOptions`): `doubleClickToEdit` (default `true`) and `labels` (`header`, `footer`, `firstPageHeader`, `firstPageFooter`, `editorLabel`). Toolbar labels `headerFooter`, `editHeader`, `editFooter`, `differentFirstPage`, `removeHeader`, `removeFooter`, `pageNumberField`, `pageCountField`, `headerFooterClose`.
- CSS variables `--ddt-hf-body-dim`, `--ddt-hf-rule`, `--ddt-hf-tag-bg`, `--ddt-hf-tag-color`, `--ddt-hf-field-bg`.
- Undo: everything typed in a header or footer is one step of the history of the text (Ctrl/Cmd+Z after leaving it takes it all back, Ctrl/Cmd+Y brings it back); inside the open box the box's own undo works.
- The indent ruler hides its markers while a header or footer is open (the margin handles still work); the side ruler stands on the page of the box that is open.
- New files: `src/core/header-footer-edit.ts`, `src/core/header-footer-step.ts`, `src/core/extensions/headerFooterFields.ts`, `tests/unit/header-footer-edit.test.ts`, `tests/browser/qa/header-footer-edit.spec.mjs`, `tests/browser/header-footer-toolbar.spec.mjs`.

### Changed

- `setHeaderFooter` is now an edit like any other: it calls `onChange` (the `change` event) as well as `onHeaderFooterChange`. In 0.29.0 it called only `onHeaderFooterChange`. The typing in a header or footer calls both too.
- `editor.focus()` focuses the box while one is open.
- The toolbar reads the editor through `getActiveEditor()`. A custom toolbar item's `onClick(editor)` still receives the editor of the text; call `editor.getActiveEditor()` in it to work on the open box.
- **Default toolbar:** the separate page number button (item `pageNumbers`) is no longer in the default bar. The switch is now the entry "Page numbers" of the "Header & footer" menu: without a footer it switches the page numbers of the old kind on and off exactly as the button did (`showPageNumbers`, `setShowPageNumbers()`, the `show-page-numbers` attribute, printing and saved documents are unchanged). While the document has a footer with content, or a footer is being written, the entry reads "Page number in footer" (new label `pageNumberInFooter`) and puts the `pageNumber` field into the footer, once: a footer that already has the field is not given a second. The number of the old kind is still not drawn next to a footer. A developer who wants the separate button back lists `'pageNumbers'` in `toolbar.items` (React `toolbar={{ items }}`, element `toolbarOptions`); with `headerFooter: false` (no menu) the default bar keeps the separate button.

### Known limits (documented, not changed)

- Not printed yet (planned for 0.32.0).
- No lists, tables, headings, tab stops, indents or images in a header or footer; the indent markers of the ruler rest while one is open.
- The `even` set is stored but not shown or edited; there is no keyboard shortcut that opens a header (the menu, `editHeaderFooter()` and the double click do), and no screen to set the distance of the header or footer from the edge (the layout fields `headerDistanceMm` and `footerDistanceMm` exist).

### Changed (tests and docs)

- Tests: 14 new unit tests (header-footer-edit.test.ts) and two browser specs: `header-footer-edit.spec.mjs` (14 checks: double click, typing, Esc and undo, double click in the text, footer and fields, different first page, moving the box, growing header, nothing opens when read only / off, close on `setEditable(false)` / `setValue` / `destroy`, `setHeaderFooter` and undo, tab and aria label, double tap, keyboard) and `header-footer-toolbar.spec.mjs` (10 checks in the Web Component with the real toolbar and rulers). Two unit tests of 0.29.0 changed for the new `onChange` behaviour.
- Docs: FEATURES (the row), USAGE (section "Editing them", methods, props, toolbar items), ARCHITECTURE (editing a header or footer), README (Known limits), demo text.

## 0.29.0 - 2026-12-23

A document can have a header and a footer: text at the top and at the foot of every page, shown on screen, with the text of the page kept clear of them like in Word. Read only in this version: there is no toolbar to edit them yet, and they are **not printed yet** (the printed page leaves their place empty; printing comes in a later version).

### Added

- Document JSON: the optional top-level key `headerFooter` (`doc@1` is unchanged, a document without the key is laid out exactly as before). It holds `header` and `footer`, each with up to three sets `default`, `first` and `even`; a set is a `doc` of paragraphs with text, the marks bold, italic, underline, strike and `textStyle` (colour, size, font), `textAlign`, `hardBreak`, and the inline fields `pageNumber` and `pageCount`. Heights are never stored.
- Layout fields `headerDistanceMm` and `footerDistanceMm` (0 to 60, default 12.7) and `differentFirstPage`, written only when given.
- The text of a page starts below the header and ends above the footer (the margin is a least distance, like Word); a header or footer with nothing in it takes no room. The footer stands at least 24 mm above the bottom edge (`headerFooterOptions.footerMinDistanceMm`), the clear space to the text is 3 mm (`gapMm`). If both together would leave less than 20 mm for the text they are drawn smaller. One geometry for every page (the tallest shown set). With `differentFirstPage` page 1 shows the `first` set; a first page without a `first` set shows nothing there but keeps the room.
- API: `getHeaderFooter()`, `setHeaderFooter(value | null)`, `hasFooterContent()`, `getHeaderFooterReserveMm()`; option `headerFooter` (`false` switches the feature off and the key passes through), `headerFooterOptions`, `onHeaderFooterChange`; element attribute `header-footer`, properties, methods and the `headerfooterchange` event; React props `headerFooter`, `headerFooterOptions`, `onHeaderFooterChange`; Vue props and the `headerFooterChange` event.
- Invalid-data code `header-footer-unsupported` (a node that a header or footer does not draw is kept as it came and reported once).
- Look: CSS variables `--ddt-hf-font-size`, `--ddt-hf-color`, `--ddt-hf-font-family`, `--ddt-hf-line-height`.
- Demo: the button "Add sample header and footer" (and "Remove ...").
- New files: `src/spec/header-footer.ts`, `src/spec/sanitize.ts` (the plain-JSON helpers moved out of `document-io.ts`), `src/core/header-footer-view.ts`, `tests/unit/header-footer.test.ts`, `tests/browser/qa/header-footer.spec.mjs`.

### Changed

- `pageMetricsPx(layout, reserveBottomMm = 0, reserveTopMm = 0)` has a third optional parameter; with 0 it returns what it returned before.
- While a footer has content the page number of the old kind (`showPageNumbers`) is not drawn on screen and its toolbar button is switched off (new label `pageNumbersInFooter`); put the `pageNumber` field in the footer. Printing still uses the old number in this version.
- The side ruler shades the vertical zones down to where the text starts (`Ruler.setBodyReserve`, called by the element).
- `documentExtras` knows the new key; `headerFooter` is a library-owned key and is kept even with `keepExtraKeys: false` unless the feature is off.

### Known limits (documented, not changed)

- Not printed yet; not editable yet; no undo for `setHeaderFooter`; `onChange` is not called by it (`onHeaderFooterChange` is).
- The `even` set is stored and checked but not drawn; images, odd and even pages, sections and tables in a header or footer are not part of the first version.

### Changed (tests and docs)

- Tests: 46 new unit tests (709 in all, with one new trigger in the own-extensions test) and a browser spec with 11 checks (empty or switched-off feature breaks pages exactly like plain; header and footer places; tall header and footer push the text on every page; distances and `footerMinDistanceMm`; different first page; fields while typing; `setHeaderFooter` and removing them restore the old breaks; narrow wrap and font-size re-measure; hidden in print; saved keys).
- Docs: FEATURES (new row, not-included line), ARCHITECTURE (header and footer model and formulas), USAGE (attribute and property rows, methods, events, a section), README (Known limits).
- Checked: tsc, lint, build, test:pack, unit tests, the whole Chromium browser suite (44 of 44 specs), `test:perf` (300 pages, median layout 279 ms), the demo in Chromium with the sample header and footer (the page number button is switched off, no old page numbers, the saved JSON holds the key).
- Not checked: Firefox and WebKit with this build, a printed page (headers and footers are not printed yet).

## 0.28.1 - 2026-12-22

The left line of a table printed from the print copy is whole in Safari.

### Fixed

- Safari printed the left line of a table cut in boxes (0.28.0) at about half its thickness (0.36 pt instead of 0.75 pt: its ink ran from 71.63 to 72.37 pt on a sheet whose printable area starts at 72 pt, and Safari clips at that edge). 0.28.0 had moved the table half a pixel to the left to keep the right line thick in Chrome, which pushed the left line out. The table in each box is now drawn half a pixel in from both edges with a transform (`translateX(0.5px) scaleX((width - 1) / width)`), so neither line stands on the edge; the layout is not touched, so the lines still break as on the screen (the text is 0.15 % narrower on the paper, which no line wrap can see because the box is squeezed with it).

### Changed (tests and docs)

- Tests: `tests/browser/qa/print-copy.spec.mjs` has two new checks (10 now): the table stands 0.5 px inside its box on both sides (DOM, every engine), and the left and right lines are at least 0.41 pt of ink (a whole line is 0.55 pt, a line cut in half 0.27 pt) on every full sheet of the table, measured at 600 dpi after cutting the sheet at the printable area, for margins of 15 and 25.4 mm (Chromium).
- Docs: ARCHITECTURE (the transform replaces the half-pixel shift); README (Known limits) and FEATURES (the print-only row) tell about the Safari print preview and its cause.
- Checked: tsc, lint, build, test:pack, unit tests, Chromium browser specs (see the 0.28.0 entry for what each covers). In Chromium the demo prints the same words at the same places with and without the copy on the sheets that hold no table (0 differences on 4 of 6 sheets; the two sheets with the table differ by 0.3 to 1.1 pt sideways: the fallback rules draw its first column with separate borders and 1 px less padding, the copy keeps the screen's).
- Checked in Safari 27.0.1 on macOS (the PDF saved from the demo page, the table copy printed): 6 A4 sheets, the first line of text at 72 pt, the page number at the same height on every sheet, the left and right lines of the table 0.53 pt of ink on all four table sheets (0.28.0: left 0.36 pt; a whole line measures 0.55 pt the same way), the row "Work item 25" at its normal height at the top of the next sheet under the repeated header, the quote line on sheet 1 on one line.
- Not checked: Firefox with this build, and a sheet printed on paper from any browser. Chromium cannot show the left-line fault of 0.28.0 itself: it does not clip at the printable area, so the test would also have passed for 0.28.0 in its PDF part; the DOM check is what fails for it.

### Known limit found while checking (documented, not changed)

- The Cmd+P preview of Safari 27.0.1 does not match the PDF it saves (details in the README, Known limits). The PDF is right. The preview, on first open, draws the demo about 0.84 times its size, starting at about 63 mm from the top instead of 25.4 mm. A plain page without this library, with the same `@page` margins, is also drawn in the wrong place (the content frame starts at 16.4 mm instead of 25.4 mm with margins 25.4 / 25.4 / 5 / 25.4 mm, and at 36.6 mm with 25.4 mm all round) and about 7 % too large. Measured later with a test tool on the same WebKit, the cause is a bug of Safari 27.0.1: the preview places the pages with the top and bottom margins of the printer instead of the `@page` margins. Apple has fixed it in Safari Technology Preview 259, where the preview of the demo matches the PDF; when regular Safari gets the fix is not known. No change to the library came out of it, and the omitted-bottom-margin workaround was not taken: it makes the preview right, but the sheets of Safari get shorter by the foot of the printer and a document with a small bottom margin then prints extra sheets (9 instead of 5 in the test). Only partly explained: why the text is drawn smaller on first open. Not tried: a sheet printed on paper, a second printer.
- Checked in Safari Technology Preview 259 (the demo from a local server, PDF saved with "Print headers and footers" ticked): 6 A4 sheets, the numbers 1 / 6 to 6 / 6 each on its own sheet at the same height, clear of Safari's own footer line. A test tool predicted the number on the next sheet with the box ticked; the real application did not do that, so the page number code is unchanged.

## 0.28.0 - 2026-12-22

A table with a row cut between two pages is printed from a copy that the library makes, so the browser has no row to cut and the print follows the screen.

### Added

- `src/core/print-copy.ts` (new): just before printing (`beforeprint`, after the page numbers are marked) the editor puts a copy of its document next to the real one (`div.ddt-host.ddt-pcdoc` inside the paper, hidden on screen). In the copy each table that has a row cut between pages (`table[data-ddt-split]`) is replaced by one box for each page it stands on: a window as high as its part of the table (never higher than the text area of a page, one sheet each) with the table laid out as on the screen behind it, the spacers of the page breaks frozen to their screen size, the print rules of a split table taken off the copy, and the lines that close and open the cut row (`.ddt-rowcuts`) drawn on the edges of the windows. In print only the copy is shown (`.ddt-paper:has(>.ddt-pcdoc)>.ddt-host:not(.ddt-pcdoc)` is hidden); `afterprint` and `destroy()` take it away. The table box is moved half a pixel to the left so the right line of the table is as thick as before. In a browser without page margin boxes (Safari, Firefox) each box after the first is opened by a zero-height `.ddt-pagebreak` that carries the page number, in the same place as before.
- The copy is not made when the page is already in print media (the screen layout is gone, the browser lays the document out as in 0.27.1, the old print rules are kept for that case and for printers that do not fire `beforeprint`), when no table has a cut row, or when `beforeprint` comes twice (the first copy is replaced). The document, the selection and the undo history are never touched: the copy is outside the editable area.

### Fixed

- Chrome and Edge: a tall merged cell cut at a page end no longer has the text of the next row printed over its last lines (a Chrome fragmentation bug that also shows in a plain HTML table; it came back at 2 to 7 places for every position of the page end, and now at none).
- Chrome and Edge: a row cut over eight sheets whose first cell is one line keeps its left line and the line between the columns on the last sheet.
- A cut row has the line that closes it at the foot of every sheet (before, a sheet could end without it).

### Changed (tests and docs)

- Tests: `tests/browser/qa/table-lines-print.spec.mjs`: the two known defects are normal checks now (20 checks, 0 known defects). `tests/browser/qa/print-copy.spec.mjs` (new, 8 checks, the PDF ones Chromium only): the copy is made for a table with a cut row and for no other, one box for each page and none higher than the text area, the DOM, the document JSON, the selection and the undo state are the same while the copy stands and after it is taken away, two `beforeprint` leave one copy, no copy in print media, every sentence of a row cut over many sheets is printed once and the sheets are the pages of the screen, no word is printed over another at 7 positions of the page end, Thai text with stacked marks is whole, and with the page numbers drawn into the document every sheet has its own "n / N" once.
- Docs: USAGE, FEATURES, ARCHITECTURE.
- Measured (Chromium, outside the test suite): the copy takes 4 to 6 ms to make for a table of 100 to 400 rows over 5 to 19 sheets and 58 ms for 1500 rows over 56 sheets; the PDF of the 400-row table took 0.33 s with the copy and 0.05 s without, the 1500-row table 2.9 s against 0.1 s (the copy holds the whole table once for each sheet it stands on, 430 000 nodes in that case). A copy that holds only the rows each box shows was tried and moved the text by 0.8 pt, so it was not kept.
- Checked: tsc, lint, build, test:pack, 662 unit tests, Chromium 42/42 browser specs (43 with the new one).
- Not checked: the Safari app, Safari Technology Preview and Firefox. They have no PDF export that a test can read, and they now print this copy too instead of cutting the row themselves, so the Safari print (the "2 / 6" number and the row "Work item 25" of the demo) needs one new PDF from each before anything is said about it.

## 0.27.2 - 2026-12-22

The print specs check every line of a table on every sheet, and two open Chromium print defects are recorded.

### Changed (tests and docs)

- Tests: `tests/browser/qa/table-lines-print.spec.mjs` (new, Chromium: a PDF of 9 table shapes in A4 with 25.4 and 15 mm margins, 18 checks: a table that fits a sheet, a long table of short rows with and without the repeated header, a row cut once and over three sheets with and without it, merged cells, a table in a cell of a long row). On every sheet the table passes it checks that the left line, the right line and the lines between the columns are inked from the first to the last line across the table (a header copy may stand a pixel off). The spec fails in all 18 checks when the cells' right lines are removed. The PDF reading code moved to `tests/browser/qa/_pdf.mjs`, shared with `repeat-header-print.spec.mjs`.
- Known defects kept in that spec (Chrome, not fixed, no change to the library): (1) a row cut over eight sheets whose first cell is one line loses the left line and the line between the columns on the last sheet (the cell ends before the row does; `height: 100%`, `min-height`, `empty-cells: show`, no `box-decoration-break`, a zero-width character in the cell and padding did not bring the lines back; drawing the left line on the table brings only that line back and would need the line colour of the cells copied to the table; the Safari 27 PDF of the demo does not show this); (2) a tall merged cell cut at a page end has the text of the next row ("Row 0") printed over its last lines on sheet 3 of the test table, with or without the header repeat (not caused by 0.27.1: the 0.27.1 rules are not active without the header copy). Cause: Chrome 159 prints the same overlap for a plain HTML table with none of the library's CSS (collapsed or separate borders). When a cell that spans rows has more content than the rows it spans and a page end cuts it, the last fragment of the last spanned row is sized by its own content only, so the next row is printed over the cell's remaining lines. It does not happen on screen (the rows are stretched there), when the table fits a sheet, or when the other cells hold more text, and whether it shows depends on where the page end falls. `break-inside: avoid` on the rows removes it but moves whole rows and changes the page breaks; `height: 100%`, `contain: layout`, explicit row heights and extra padding in the last spanned row did not remove it (the padding cut 12 overlapping words to 2 over six break positions). Not fixed.
- Docs: USAGE, FEATURES, ARCHITECTURE (known limits and the new spec).
- Checked: tsc, lint, build, test:pack (0.27.2 tarball), Chromium 42/42 browser specs (the unit tests were not run again: no source file changed since 0.27.1). The library code is the same as 0.27.1.
- Not checked: the Safari app and Safari Technology Preview print of 0.27.1 (one PDF from each is needed), Firefox.

## 0.27.1 - 2026-12-22

The header rows drawn again over a row that goes on at the top of a sheet are printed whole.

### Fixed

- In a Safari 27 print of the demo, the header rows that are drawn again over the next part of a row cut by a page break ("Clause / Terms" on sheet 3) stood about 1.5 px too far left and 2 px too high and were 1.5 px wider than the table: their top line and their left line lay outside the printable area and were cut off. Chrome printed the same header with its left line missing (measured on a PDF of the demo, and on four layouts in a test). Cause: the copy is placed from numbers measured in the screen layout (left edge, width, and how far the strip lies under the page top: the cell's border and padding), and the printer lays the table out again, so the numbers no longer fit. In print the copy now stands against the table itself (left edge, width) at the place of the strip, and the part of the row that goes on a sheet starts with that strip: its own top border and padding are not drawn there (the row above draws the line, and the gap goes to a margin on the first block and the strip), so no other line or text moves. Screen layout, page breaks and the saved document are not changed.

### Changed (tests and docs)

- Tests: `tests/browser/qa/repeat-header-print.spec.mjs` (new, Chromium: a PDF of a table with a repeated header and a row taller than a page, A4 with 25.4, 15 and mixed 30 / 18 / 22 / 12 mm margins and Letter landscape; on every sheet no ink above the top margin or outside the left and right margins, and the header copy's top, left and right lines lie on the printable area and on the lines of the table under it; it fails on 0.27.0 in all four layouts).
- Docs: USAGE, FEATURES and ARCHITECTURE (the repeated header paragraph).
- Known: When a split row ends on a sheet, the last part has no left line in Chrome from under the header copy down to the next row (the first cell has no more content there); not new, not fixed. Safari stretches a split row to the bottom of the printable area (the number can touch the table's right line) and one row of the demo ("Work item 25") is printed too tall on sheet 5 in Safari 27; not fixed.
- Checked: tsc, lint, 662 unit tests, build, test:pack (0.27.1 tarball), Chromium 41/41 browser specs; a PDF of the demo before and after: 6 sheets, no line or word moved (0.5 pt at most), the header copy on sheet 3 now has its left line at the table's left edge.
- Not checked: the Safari app and Safari Technology Preview print of this version (safaridriver cannot print to PDF; one PDF from each is needed), Firefox (not run).

## 0.27.0 - 2026-12-22

The page number stands 15 mm above the bottom edge of the sheet, the same in every browser, and a page can change the distance.

### Changed

- The page number was 10 mm above the bottom edge (since 0.26.1 in Chrome and Edge, since 0.26.2 in Safari and Firefox) and is now 15 mm, on screen (`.ddt-pagenum`), in the margin box of Chrome and Edge, and in the number that Safari and Firefox get drawn into the document before printing (`PAGE_NUMBER_BOTTOM_MM`, `src/core/styles.ts`). Reason: Safari Technology Preview 259 with "Print headers and footers" on keeps about 13 mm at the foot of the printable area for its own footer (measured in a PDF of the demo: a stretched table row ended 13.2 mm above the bottom edge, 804.5 pt of 842), so a number 10 mm above the edge stood outside it and was pushed to the next sheet (7 sheets for the 6 pages of 0.26.3). At 15 mm the box stands inside, with about 2 mm to spare.
- Text, tables, page breaks and the saved document are not changed: only the number moves.

### Added

- The CSS variable `--ddt-page-number-bottom` sets the distance (a plain length: mm, cm, in, pt, px or pc; anything else is ignored and 15 mm is used). Set it on the editor or on any element around it; it works in the React and Vue components and in the custom element too, because it is inherited. It is read again at every layout and before printing, and the screen, the `@page` margin box and the drawn number all follow it (`readNumberBottomMm` in `src/core/editor.ts`, `lengthToMm` in `src/core/styles.ts`, a new last parameter `numberBottomMm` of `printPageRules`). The bottom margin that is lowered for Safari and Firefox (0.26.3) is never larger than this distance.

- Room for the number (`pageMetricsPx(layout, reserveBottomMm)`, `src/spec/layout.ts`): with the page numbers on, the text of a page stops at least (the number's distance, not less than 14 mm) + its line (about 4.2 mm) above the bottom edge. A bottom margin that is too small for that (under about 19 mm, the text already stops 3 mm above the margin) makes the pages break a little earlier, on screen and in print the same, so the text never lies under the number. The margins as set, the ruler and the saved layout do not change, and a document with the usual margins (20 mm and more) has the same page breaks as before. Chrome and Edge raise the bottom margin of `@page` to that room, because the margin box would else be too small for its padding and the number landed at the edge of the sheet (found while testing; the text does not move).
- The option `pageNumberReserve` (default `true`; element attribute `page-number-reserve`, React and Vue prop `pageNumberReserve`) turns the room off: the text then runs to the bottom margin as set and the number can lie over it. Read when the editor is created; the element rebuilds the editor from its content when it changes. Switching the page numbers on or off with `setShowPageNumbers` asks for a new layout, because it can move the breaks.
- A distance lower than 14 mm (`PRINT_NUMBER_MIN_BOTTOM_MM`: Safari Technology Preview keeps about 13.2 mm at the foot for its own footer) is printed at 14 mm in Safari and Firefox, where the number is drawn into the document; the screen and Chrome / Edge keep the distance that was set, and the console says so once. The page breaks use 14 mm too, so every browser breaks the pages in the same place. The distance is at most a third of the sheet.

### Changed (tests and docs)

- Tests: `tests/browser/qa/page-number-reserve.spec.mjs` (new: usual margins give the same breaks with numbers on, off and the option off; A4 10 mm and 5 mm, A5 8 mm and Letter landscape 6 mm stop above the number; margins and saved layout as set; switching the numbers; a table with a repeated header and cut rows; the CSS variable; real PDFs of Chromium with margin boxes and as a browser without them: one number per sheet, 15 mm, no text under it); unit tests for `pageMetricsPx`, `printPageRules`, the 14 mm raise and its single warning, and the element attribute; `tests/unit/print-numbers.test.ts` (the 15 mm height, the variable on screen, in the rule and in the drawn number, `lengthToMm`, the margin never above the distance); `tests/browser/qa/print-numbers.spec.mjs` checks the number at 15 mm in a real PDF, in a run where the browser keeps 13.2 mm at the foot for its own footer (the number stays on its sheet; a number at 10 mm is pushed, which shows the simulation works), with the variable, on A5, Letter and A4 landscape, and with the numbers off.
- Docs: USAGE (printing and the options table), FEATURES, ARCHITECTURE, README, the demo's "Try it" list.
- Known: When a table row is cut at the end of a page, Safari stretches the part on that sheet to the end of the printable area, so the number can stand inside the table, against its right line; the margins cannot avoid it (a number below the printable area goes to the next sheet).
- Not checked: the Safari app and Safari Technology Preview with this build (a PDF from each: sheets, the number, the right line of the table on pages 4 and 5), Firefox (not run), STP with "Print headers and footers" off.

## 0.26.4 - 2026-12-22

The right line of a table as wide as the page is printed whole.

### Fixed

- A table as wide as the page (collapsed borders, `width: 100%`) had its right line on the very edge of the printable area, and the printer drew it thinner there: 0.53 pt instead of the 0.75 pt of the left line. It was measured on the pages of the demo that hold the long table (the repeated-header table; pages 4 and 5) in a PDF from Safari 27.0.1, from Safari Technology Preview, and from Chromium; the pages of the table with a split row already drew their line whole. At the size of a print preview the thinner line is dropped, which is how it looked missing. In print a table that stands on the page itself (a child of the editor, not one with a split row) is now `calc(100% - 1px)` wide (`src/core/styles.ts`), and the right line is drawn whole (0.75 pt in Chromium: before 0.53 pt, 0.5 px off the width was not enough). The lines and pages of the text are the same as before (the words of the demo print on the same lines and pages; the position of a word moves by at most 0.6 pt). A table in a cell is not changed. Screen: not changed.

### Changed

- Tests: `tests/browser/print.spec.mjs` checks the width of a table as wide as the page (the page minus 1 px in print, the page on screen) and that a table in a cell keeps the width of its cell in print.
- Docs: ARCHITECTURE (printing step), USAGE (printing), FEATURES.
- Not checked: the Safari app and Safari Technology Preview with the final build (a PDF from either shows whether the right line is 0.75 pt on pages 4 and 5 of the demo), Firefox (not run).
- Known, not changed: with Safari Technology Preview (release 259) and "Print headers and footers" on, the browser keeps about 13 mm at the foot of the text area for its own footer, so the printed page number (10 mm above the bottom edge) falls outside it and moves to the next sheet (7 sheets for the 6 pages of the demo). Safari 27.0.1 does not do this. Not changed here: the position of the number is still to be decided.

## 0.26.3 - 2026-12-22

The printed page number in Safari stays on its own sheet.

### Fixed

- 0.26.2 put the number 10 mm above the bottom edge of the sheet, which is below the text area of the browser's own 25.4 mm margin. The Safari app (not the WebKit print engine that was used to check 0.26.2) moves a box that stands below the text area to the next sheet, like Chrome does: the owner's Safari PDF had 7 sheets, no number on sheet 1, "1 / 6" on sheet 2 and "6 / 6" alone on a blank 7th sheet. The WebKit print engine printed 0.26.2 correctly, so it cannot stand in for Safari for this.
- For a browser without page margin boxes (Safari, Firefox) with page numbers on, the bottom margin of the `@page` rule is now at most 5 mm (`PRINT_NUMBER_BOTTOM_MARGIN_MM`, `printPageRules(…, numberInDocument)` in `src/core/styles.ts`; `editor.ts` passes `numberInDocument` when `CSSMarginRule` is missing). The number's box (10 mm above the bottom edge) then stands inside the text area of the sheet. The lines break where they broke before, because every page ends at a page break of the editor's own, not at the margin; a margin of 5 mm leaves more room, not less. Chrome and Edge keep the margin of the layout. With page numbers off the margin is the layout's too.
- Checked in the real Safari 27.0.1 app on macOS 27 (A4, 25.4 mm margins, the demo of 6 pages; PDF from the print dialog, "Print headers and footers" off) with the same margin set from a test page: 6 sheets, one "n / 6" on each sheet, 10 mm above the bottom edge (bottom of the glyphs at 27.3 pt), at the right edge of the text area; with a bottom margin of 0, 5 and 9 mm alike. The text of sheets 1 to 4 and 6 is where it was in 0.26.1 (within 0.6 pt).

### Changed

- Tests: `tests/browser/qa/print-numbers.spec.mjs` now checks the number on a real PDF at 10 mm above the bottom edge (the Chromium run that stands in for a browser without margin boxes can hold the box there now that the margin is lowered) and the `@page` rule; `tests/unit/print-numbers.test.ts` has a test for the lowered margin (also with a margin under 5 mm, with margin boxes and with the numbers off).
- Docs: USAGE (printing), FEATURES, ARCHITECTURE (printing step).
- Not changed: Safari's own header and footer ("Print headers and footers") are the user's setting; a page cannot switch them on or off.
- Not checked: Firefox (not run; it may behave like Chromium and Safari here), paper sizes and margins other than A4 with 25.4 mm in the real Safari, the Safari app with the final library build (the test page used the margin that the library now writes), several editors with different margins on one page.
- Known, from before: on sheet 5 of the demo in Safari one table row has extra blank space inside it (a row cut where the sheet changes in print); it was on row 27 in 0.26.1 and is on row 25 with the lowered margin. It is not caused by the number and is not fixed here.

## 0.26.2 - 2026-12-22

The printed page number in Safari and Firefox stands where the screen draws it.

### Fixed

- Safari and Firefox (no page margin boxes) printed the number at the foot of the text area, which with 25.4 mm margins is about 15 mm higher than the screen draws it (10 mm above the bottom edge of the sheet), and on a full page it printed over the last line or the bottom border of a table. `markPrintNumbers` now puts the number's box as far above the bottom edge of the sheet as the screen does (`PAGE_NUMBER_BOTTOM_MM`), from the top of the text area: `--ddt-pn-top = pageHeight - 10 mm - 16 px - marginTop`. The right edge was already the same.

### Changed

- Tests: `tests/browser/qa/print-numbers.spec.mjs` has two new checks (every browser engine) that the box ends 10 mm above the sheet's bottom edge, for A4 and for a landscape Letter sheet with other margins; `tests/unit/print-numbers.test.ts` has one more. The Chromium PDF checks stand in for a browser without margin boxes and keep the number at the foot of the text area in that run, because Chromium sends a box that ends below the text area to the next sheet (Safari does not, see below), so they check one number per sheet, not the height.
- Docs: USAGE (printing), FEATURES, ARCHITECTURE (printing step).
- Not changed: Safari's own header and footer ("print headers and footers") are the user's setting in the print dialog; a page cannot switch them on or off. Chrome and Edge are unchanged.
- Not checked: a real print from Safari and Firefox. The WebKit print engine (the macOS system web view, not the Safari app) printed the demo with the number in the margin on 6 sheets, one number per sheet, no extra sheet. Firefox has not been run (a real print is needed: it may send a box below the text area to the next sheet, as Chromium does).

## 0.26.1 - 2026-12-21

The printed page number in Chrome and Edge stands where the screen draws it.

### Fixed

- The page number printed through the page margin box (Chrome, Edge) stood about 20 mm above the bottom edge of the sheet (2 mm below the text area, `vertical-align:top;padding-top:2mm`), while the screen draws it 10 mm above the bottom edge (`PAGE_NUMBER_BOTTOM_MM`), so a number seemed to move when the page was printed. The margin box is now bottom-aligned and padded by the same distance (`vertical-align:bottom;padding-bottom:10mm`) with the same line height (16 px), so the printed number has the same height as on screen (with the margins of the demo: 10 mm instead of about 20 mm above the edge). The right edge was already the same.

### Changed

- The two constants of the number's place (`PAGE_NUMBER_BOTTOM_MM`, `PAGE_NUMBER_LINE_PX`) now live in `src/core/styles.ts` and are used by the screen and the print rule alike.
- Tests: `tests/browser/qa/print-numbers.spec.mjs` has a new check on a real PDF with margin boxes: the number is as far above the foot and from the right edge of the sheet as the screen number (it failed on the old rule: 46.2 pt against 34.4 pt).
- Docs: USAGE (printing), FEATURES, ARCHITECTURE (printing step).
- Not changed: Safari and Firefox still draw the number at the foot of the text area (a box in the margin would be pushed to the next sheet), so it is higher than on screen there; Safari's own header and footer ("print headers and footers") are the user's setting in the print dialog.

## 0.26.0 - 2026-12-21

Printed page numbers now also come out in Safari and Firefox.

### Fixed

- Printed page numbers (`showPageNumbers`) were missing from the printout of Safari and Firefox. They were printed into the bottom right corner of the paper margin (`@page { @bottom-right }`, the "page margin boxes"), which only Chrome and Edge support; the other browsers skipped the rule without a message, so their sheets had no number (apart from the browser's own "print headers and footers", which is not the library's).

### Added

- In a browser without page margin boxes (it has no `CSSMarginRule`: Firefox, Safari) the library draws the numbers into the document instead. Just before printing (`beforeprint`) it gives each page its number (`data-ddt-pn`): the editor for the first page, and for each later page the page break that opens it, which is moved to the top of its sheet (`data-ddt-pnb`). The number is the same text as on screen (`pageNumberFormat` applies). A rule in the built-in print styles draws it from the top of the sheet to the foot of the text area, at the right, in a box that takes no room, so it cannot move a page break. After printing (`afterprint`) the marks are removed. Chrome and Edge are not changed: they keep printing the number in the margin.
- With this, the numbers also start again at 1 for each editor in Safari and Firefox when several editors are on one web page, like on screen (and the total is that editor's page count).
- No new option: `showPageNumbers` / `show-page-numbers`, `pageNumberFormat` and the toolbar button work as before.

### Changed

- The number stands on the bottom edge of the text area, a little higher than the margin box number of Chrome. It is placed from the top of its own sheet, not from the end of the page's content, so it stays at the foot of the sheet even when the browser lays out a sheet differently from the screen (Safari's sheets can hold a line more or less; a first version placed it from the end of the content and, in Safari, missed one page and drew a stray number on a spare sheet). If a page spills onto an extra sheet, the number stands on the first sheet of that page.
- Tests: `tests/browser/qa/print-numbers.spec.mjs` (new, Chromium, margin boxes hidden so the library's own numbers are the only ones: sheets = pages, one "n / N" per sheet at the right foot, landscape, a table cut between rows, `pageNumberFormat`, numbers off, marks removed after printing, none drawn where margin boxes exist, and sheets taller than the screen pages: every page keeps one number; in WebKit and Firefox only the marking before printing is checked) and `tests/unit/print-numbers.test.ts` (new).
- Docs: USAGE (printing), README (known limits), FEATURES, ARCHITECTURE (printing step), and the demo tip.
- Not tried: a real print from Firefox and Safari (this version was checked in Chromium with margin boxes hidden and in the print engine of WebKit through the system WebKit, not in Safari's print dialog).

## 0.25.0 - 2026-12-21

A paragraph indent that is larger than the text area is drawn no further than the text area allows, so narrow paper no longer breaks the text (minor: the default changes).

### Fixed

- A paragraph with a large indent (for example `indentLeftMm: 100`) on paper that was then made narrow (a text area of 80 mm or 60 mm) lost its whole text width: the text broke into one character per line and ran past the right margin. The indent is now drawn no further than `maxIndentMm` (the text area minus 10 mm, the limit the ruler and the indent buttons already use), so at least 10 mm are left for the text. The first line keeps its distance to the other lines where it fits, and never starts left of the margin.

### Added

- Developer switch: the editor option `shrinkIndent` (default `true`), the element attribute / property `shrink-indent` / `shrinkIndent`, the React prop `shrinkIndent` and the Vue prop `shrinkIndent`. `false` draws the stored indent as it is, as before 0.25.0. Changing it rebuilds the editor from its content.
- `createExtensions({ shrinkIndent })` and the `shrinkIndent` option of the `ParagraphIndent` extension.

### Changed

- Only the drawing changes. The indent kept in the document (`indentLeftMm`, `indentFirstLineMm`), `getValue()`, `onChange` and the copied HTML keep the stored value (for example 100 mm), and the indent is drawn in full again when the paper is wide again. The inline `margin-left` and `text-indent` stay as stored; with the option on, the element also carries `--ddt-il` and `--ddt-if`, and the rule in the built-in styles (variable `--ddt-imax` on `.ProseMirror`) draws the shrunk indent.
- `getParagraphIndent()`, the indent markers of the ruler and the indent buttons start from the indent that is drawn, so on narrow paper the markers stand where the text starts and the buttons do not need several presses to take effect.
- Tests: `tests/browser/qa/indent-shrink.spec.mjs` (new), a ruler check in `tests/browser/ruler-indent.spec.mjs`, unit tests for the option on the extension and the element.
- Docs: USAGE (the limit note, the attribute table, props and options), FEATURES, ARCHITECTURE (paragraph indent limit) and the demo tip.

## 0.24.0 - 2026-12-18

The keys of the document JSON next to `version`, `layout` and `content` are no longer lost on the way through the editor (minor: the default changes).

### Fixed

- A document such as `{ "version": "doc@1", "layout": {...}, "content": {...}, "title": "Contract", "meta": { "id": 7 } }` came out of `getValue()` / `onChange` with only the three keys: the extra ones were dropped without a report, so a host that kept its own data in the same JSON lost it after the first edit. They now stay: `getValue()`, `onChange` and the `change` event give them back as they were loaded, with all their values. Nothing is reported for them.

### Added

- Developer switch: the editor option `keepExtraKeys` (default `true`), the element attribute / property `keep-extra-keys` / `keepExtraKeys`, the React prop `keepExtraKeys` and the Vue prop `keepExtraKeys`. `false` writes only `version`, `layout` and `content`, as before 0.24.0. Changing it rebuilds the editor from its content.
- `documentExtras(document)` and the `NormalizeDocumentOptions` type (`spec`); `normalizeDocument(input, report, { keepExtraKeys })` keeps the extra keys by default. `DocumentJson` now allows other keys (`[extra: string]: unknown`).

### Changed

- `setValue` replaces the extra keys with those of the new document (a document without any has none afterwards). `getValue()` gives a fresh copy each time, so changing what the host was given does not change the editor. The editor never reads the extra keys.
- A key called `__proto__` in parsed JSON is never copied to the wrapper, and `cloneJson` keeps such a key inside content as plain data instead of letting it set a prototype.
- Tests: unit (`document-io`, `own-extensions`, `element`) and a new browser spec `tests/browser/qa/extra-keys.spec.mjs` (load, real typing then `onChange`, `setValue`, `keepExtraKeys: false`).
- Docs: USAGE (the JSON note, the attribute table, React props, Options), FEATURES, ARCHITECTURE, the M5 journal limits table; the demo page has a tip for it; README unchanged (it never listed this limit).

## 0.23.0 - 2026-12-18

A mark the editor does not have (a `link` or `highlight` from another system) is no longer lost when a document is loaded and saved (minor: the default changes).

### Fixed

- A mark in the loaded JSON that the editor has no extension for was removed on load (the text stayed) and reported as `unknown-mark`, so a document that passed through the editor came back without its links, highlights and the like. Such a mark now stays on its text and is written back exactly as it came, with all its attributes. Nothing is reported for it.
- Marks added by a host's own `extensions` were already kept; a page that loads a document without those extensions now keeps their marks too.

### Added

- `UnknownMark` (exported from the extensions, `src/core/extensions/unknown.ts`): the holder of such a mark. Its `attrs.raw` is the mark's own JSON. It draws nothing (the text looks like plain text), it is not carried on to text typed at its end, several can sit on one text, and HTML copied inside the editor brings it along while HTML from another page does not (the same per-session token as `unknownBlock` / `unknownInline`).
- Developer switch: the editor option `keepUnknownMarks` (default `true`), the element attribute / property `keep-unknown-marks` / `keepUnknownMarks`, the React prop `keepUnknownMarks` and the Vue prop `keepUnknownMarks`. `false` leaves `UnknownMark` out: an unknown mark is then removed on load and reported as `unknown-mark`, as before 0.23.0. Changing it rebuilds the editor from its content. `createExtensions({ keepUnknownMarks })` and `UNKNOWN_MARK_TYPE` (`spec`) follow the same switch.

### Changed

- "Clear formatting" (`clearFormat`) removes every mark except an unknown one, like Word keeps a hyperlink; before, it ran `unsetAllMarks`.
- A mark called `unknownMark` in the input JSON is wrapped like any other unknown one, so it comes back as it went in.
- Tests: unit (`document-io`, `own-extensions`, `toolbar`, `element`) and a new browser spec `tests/browser/qa/unknown-marks.spec.mjs` (load, typing, Enter, undo/redo, copy and paste, Clear formatting, `keepUnknownMarks: false`).
- Docs: README unchanged (it never listed this limit); USAGE (the JSON note, the invalid-data table, the attribute table, React props, Options), FEATURES, ARCHITECTURE, the M5 journal limits table; the demo page has a tip for it.

## 0.22.2 - 2026-12-18

The paper size, orientation, margins and line spacing can now be undone and redone with Ctrl/Cmd+Z, like in Word (patch).

### Fixed

- Changing the paper size (and the orientation, the margins, the line spacing or the widow rule) from the toolbar, or dragging a margin handle on the ruler, could not be undone: the page layout is not part of the ProseMirror document, so the undo history never saw it. Ctrl+Z now puts the old layout back, in order with the typing around it (type, change the paper, type: three undo steps), and Ctrl+Shift+Z brings it again. A drag of a margin handle is one undo step, however many pixels it moved, and a drag that ends where it started records nothing. `onLayoutChange` and the `layoutchange` event follow undo and redo as they follow any change. `setValue()` still ends the history (a layout of the old document is never put on a new one).

### Added

- `setLayout(patch, { undoable?, preview? })` (also on the element, the React ref and the Vue ref): `undoable: true` records the change as one undo step; `preview: true` shows it without recording (a drag that is still going on: the next `undoable` call is recorded from the layout before the preview). A plain `setLayout(patch)` is as before: it is not recorded, so existing code keeps its behaviour. The toolbar and the rulers use `undoable`. The type `SetLayoutOptions` is exported from `docs-designer-template` and its core entry.
- Developer switch: the editor option `layoutHistory` (default `true`), the element attribute / property `layout-history` / `layoutHistory`, the React prop `layoutHistory` and the Vue prop `layoutHistory`. `false` keeps the layout out of the history, as before 0.22.2 (`undoable` is then ignored). Changing it rebuilds the editor from its content, like `repeatTableHeaders`.

### Changed

- How it is built: a no-op ProseMirror step (`LayoutStep`, `src/core/layout-step.ts`, registered with `Step.jsonID('ddtLayout', ...)`) carries the layout before and after; it changes no node and maps to itself. `prosemirror-history` records it like any step and inverts it on undo; the editor sets the layout from the steps of every transaction (typing, undo, redo), so undo and redo need no code of their own. The step carries an epoch that `setValue()` raises, so a step of an older document does nothing. It is dispatched with `closeHistory`, so it never joins the typing just before it. `onChange` is not fired for a transaction that holds only layout steps (setLayout never fired it).
- Docs: README, USAGE ("Paper size", the attribute table, React and Vue props), FEATURES, ARCHITECTURE; the demo page has a tip for it.
- Tests: `tests/unit/layout-undo.test.ts`, `tests/browser/qa/layout-undo.spec.mjs` (undo / redo of paper and margins, order with typing, drag as one step, the toolbar menus, `setValue`), a ruler drag followed by Ctrl+Z in `tests/browser/element-demo.spec.mjs`, `layout-history` of the element in `tests/unit/element.test.ts`.

## 0.22.1 - 2026-12-18

The header row that a table repeats is now also drawn over the next part of a row that is itself cut by a page break (patch).

### Fixed

- A table with "Repeat header row on every page" drew its header again only at a page break between two rows. A row that does not fit on the page and runs on over the next one (a long contract clause is a typical one: one row, one long cell) was cut cell by cell and had no header above its second and later parts, so such a table showed no repeated header at all. Now every part of a cut row on a later page has the header rows of its table above it, on screen and in print, and the row (and everything under it) is that much taller. It also works when only the cell far to the right goes on to the next page, when the break falls between the paragraphs of a cell or inside one paragraph, and with a header cell over several columns.
- Not copied (the row is cut as before): rows tied by a merged cell that spans rows, and a row with a table in one of its cells (the rows of that table can be cut by a page of their own, and a copy cannot be drawn between them).

### Changed

- How it is built: every unit of every cell of a cut row carries `repeat` (the height of the header rows) and `computePageBreaks` adds it to the shift of that cell after each cell break and returns it on the break. Each such break leaves a strip of that height under its spacer (`.ddt-rh-gap`, an empty box in every cell that goes on), and the first break of each page draws the copy in it: a table of its own (`div.ddt-rh-float`, made from the real header rows, with the column widths of the real table) as wide as the table and standing from the page top, so it does not depend on which cell has the break or on how the columns of the row and of the header match. In print the strip is the first thing in the cell on the new sheet, so the PDF repeats the header too. The arrow keys that jump over a page break inside a paragraph jump over the strip as well, both ArrowDown and ArrowUp (ArrowUp from the first line under the copy did not cross it in Safari until the last check of this version).
- Demo: the "A row longer than a page" table has the setting on, with one sentence above it.
- Tests: 4 more unit tests (612 in all: the page break algorithm with the units of a cut row) and 11 more checks in `tests/browser/qa/repeat-header.spec.mjs` (28 in all: a cut row with paragraphs in the cell and with one long paragraph, a font larger than the header, the row under a cut row, a header cell over two columns, only the cell on the right going on, no strip without the setting or with the option off, editing the header and typing in the cut row, a table in the cell and rows tied by a merged cell, and the page count of the PDF). The PDF of a cut row was also read page by page by hand: the header is the first line of every sheet.
- Docs: README, `docs/FEATURES.md`, `docs/USAGE.md`, `docs/ARCHITECTURE.md`, `demo/README.md` (the limit "no copy above a cut row" is gone; the new limits are written down).

## 0.22.0 - 2026-12-18

A table can draw its header row again at the top of every page it continues on, as in Word (minor, new setting and new options).

### Added

- A table setting `repeatHeader` (default false), kept in the saved document as the attribute `repeatHeader` of the table (a table that does not repeat is saved without it, exactly as before). With it on, the header rows of the table (the leading rows made only of header cells) are drawn again under the page break at the top of every page the table runs on, on screen and in print; a page break never comes between the header and the first row after it. The copy is not part of the document: it cannot be clicked or selected, it is not saved, and it follows every change of the real header (text and formatting). The pagination counts the room it takes, so the rows below start under it and no row runs over the page edge.
- Table menu entry "Repeat header row on every page" (`labels.toggleRepeatHeader`, 65 labels now) with a tick while it is on. It acts on the table at the caret, one undo step, and is greyed out outside a table, in a table without a header row and in a table inside a cell (Word does not repeat a header of a nested table either).
- Commands `toggleRepeatHeader()` and `setRepeatHeader(repeat)`; `repeatHeaderState(state)` and `hasHeaderRow(table)` for your own buttons (the core exports them); `RepeatHeaderTable` is the Tiptap table with the new attribute (`createExtensions()` uses it).
- For the developer: toolbar option `tableRepeatHeader: false` leaves the entry out of the menu; `tableSize.repeatHeader` / `insertTable(editor, { repeatHeader: true })` make new tables with the setting on; editor option `repeatTableHeaders: false` (attribute `repeat-table-headers="false"` of the web component, prop `repeatTableHeaders` of the React and Vue adapters; read when the editor is created) never draws a copy, whatever the tables say (their setting stays in the document); CSS `--ddt-repeat-header-tint` (a colour laid over the cells of the copy) and `--ddt-repeat-header-opacity`, and the class `ddt-repeat-head` on the copied rows for any other styling.
- Demo: a 44 row table with the setting on, and a "Try it" line for the entry and the options.
- Tests: 11 more unit tests (608 in all: the setting, the commands, where they do not apply, saving and loading, `insertTable`, the page break algorithm with a repeated header) and `tests/browser/qa/repeat-header.spec.mjs` (16 checks: the copy under every page break at the page top and followed at once by a row, two header rows, a table at the foot of a page, editing the header, a row taller than a page and merged cells in the table, nested table, a header that takes half a page, the editor option, the menu entry (tick, greyed out, hidden, label, undo), the look by CSS, and the PDF of the print has as many pages as the screen).
- Docs: README, `docs/FEATURES.md`, `docs/USAGE.md`, `docs/ARCHITECTURE.md`, `demo/README.md`.

### Changed

- Tests: the demo check of the size grid looks at the first real row of the new table (a page break can now stand at the top of a table, since the demo has a longer table).
- The README and `docs/FEATURES.md` no longer say that the header row is not repeated: it is repeated for a table that asks for it. Without the setting a table runs on as before.
- Limits (written in the README): the header is repeated at the page break between rows. A row that is itself cut by a page break (taller than the room that is left, so its cells run on over the next page) has no copy above its second part; the copy comes again under the next break between rows. Only a table at the top level of the document repeats (not one inside a cell, as in Word). A header that takes half a page or more is not repeated. A row that does not fit under the copy on a page of its own is cut like a row taller than a page.

## 0.21.0 - 2026-12-18

The table menu has a fixed 8 x 8 grid and an "Insert table..." form for bigger tables, and the font size is a box you can type in (minor, new options and changed defaults).

### Changed

- Table menu: the size grid is 8 x 8 and does not grow any more (it grew to 15 x 15 in 0.20.0; Word's grid is fixed too). `tablePicker` defaults are now `{ rows: 8, cols: 8, maxRows: 8, maxCols: 8 }`; a larger `maxRows` / `maxCols` still lets it grow, as before.
- Table menu: the entry "Insert table (3 x 3)" is now "Insert table..." (`labels.insertTable`; `{rows}` and `{cols}` in a label of yours are still replaced). It opens two fields in the menu, rows and columns, first showing the size of the option `tableSize` (3 x 3), and a button Insert (Enter in a field does the same). A size above the limit is cut to it when the table is made; an empty field inserts nothing. The entry is greyed out where the grid is (depth limit, selected cells, view mode).
- Font size: the control is a box with the size at the caret and an arrow button. Click the box, type a size (`12`, `10.5`, `10,5` and `12 pt` all work) and press Enter, or leave the box, to set it; typing the default size removes the size, as choosing it in the list does. Escape puts the old size back and returns to the text. Something that is not a size is ignored and the real size shows again; for several sizes the box is empty with a dash (the tooltip says "Mixed sizes"). ArrowDown in the box opens the list.
- Font size list: `DEFAULT_FONT_SIZES` is 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72 (it was 10 to 36). It is the same list as `FONT_SIZE_PRESETS_PT` of the core, which now starts at 5.
- Demo: the "Try it" lines for the table button and the new font size box.

### Added

- Toolbar option `tableMaxSize` (`{ rows, cols }`, default 20 x 20): the most that "Insert table..." makes. Rows can be raised to 100 and columns to 20 (`TABLE_SIZE_LIMITS`, the most that `insertTable` makes); the type `TableMaxSize` is exported.
- Toolbar option `fontSizeRange` (`{ min, max }`, default 1 to 72, `DEFAULT_FONT_SIZE_RANGE`): the range of a size typed into the box, kept inside 1 to 400 (`FONT_SIZE_MIN_PT`, `FONT_SIZE_MAX_PT`). It does not limit the sizes a document has or that code sets (up to 400).
- Labels `tableRows` (`Rows (1 - {max})`), `tableColumns` (`Columns (1 - {max})`) and `tableInsert` (`Insert`); there are 64 labels now.
- CSS: styles for the form and for the font size box (`.ddt-tb-form`, `.ddt-tb-submit`, `.ddt-tb-sizebox`, `.ddt-tb-size`); the colours follow the existing toolbar variables.
- Tests: 7 more unit tests (597 in all: the form, `tableMaxSize`, the labels, the size box: typed sizes, junk, Escape, leaving the box, range, disabled) and the old table tests moved to the form; new `tests/browser/qa/font-size-box.spec.mjs` (5 checks with a real keyboard and mouse: typing, Enter, Escape, leaving the box, the list, ArrowDown, range, read only; it caught a change of the document running inside another one in Safari, fixed before release); 3 new checks in `tests/browser/qa/table-create.spec.mjs` (the form by keyboard, the limits, Escape and the depth limit) and the grid checks for the fixed 8 x 8 and for the growth with `tablePicker`.
- Docs: README, `docs/FEATURES.md`, `docs/USAGE.md`, `docs/ARCHITECTURE.md`, `demo/README.md`.

## 0.20.1 - 2026-12-18

A table with many columns no longer runs out of the cell it stands in (patch, bug fix).

### Fixed

- Table: a table inside a cell (made by the table menu or loaded) was as wide as its columns' minimum widths added up, and ran over the cell beside it or out of the page. Cause: Tiptap gives every column a 25px `min-width` and the table the sum as an inline `min-width` (20 columns = 500px), which beat the 100% width of the table; with a 2-column outer table (cells of about 320px) a nested table of 13 or more columns reached into the next cell, across pages too. Now every table takes the width it is given and its columns share it, like Word and Google Docs do (a nested table is as wide as the cell, not wider); also a top-level table on a narrow paper stays on the paper. Fixed in `src/core/styles.ts`.
- Table menu: the size grid grows to the right while it is used, and when the Table button is near the right edge of the window the menu grew out of the window and the last columns could not be reached. The room for the largest grid is now kept when the menu opens (the menu moves left once, before the grid is used).

### Added

- CSS variable `--ddt-table-min-width` (default `0`), set on the editor or any parent: a length such as `500px` puts a floor under the width of every table again (the older behaviour for tables of many columns).

### Changed

- A table that carries its own column widths (`colwidth` in the JSON; the toolbar never sets them) keeps them: the widths are exact, so such a table can still be wider than its cell.
- Tests: 3 new checks in `tests/browser/qa/table-create.spec.mjs` (20 columns in a cell of a 2-column and of a 4-column table and 15 columns from the size grid stay inside the cell and out of the next one; a 20 x 45 nested table over pages; `--ddt-table-min-width` brings the floor back). The first check fails on the code of 0.20.0.
- Docs: README (Known limits), `docs/FEATURES.md`, `docs/USAGE.md` (CSS variable), `docs/ARCHITECTURE.md`, `demo/README.md`.

## 0.20.0 - 2026-12-18

The table menu has a Word-like grid for choosing the size of a table (minor, new feature).

### Added

- A grid at the top of the table menu: move the mouse over it and the cells from the top left corner to the cell under the pointer light up, with the size written above them (`3 × 5`); a click inserts a table of exactly that many rows and columns. On a touch screen press, drag and let go (the cell is worked out from the finger's position, not from the element it began on, so the drag works in Chromium and Safari); letting go more than one cell outside the grid cancels. The grid shows 8 rows x 10 columns at first and grows by a row or column while the pointer is on its last one, up to 15 x 15; it is 8 x 10 again at the next opening. It puts a table in a cell too (the same rules as "Insert table": one undo takes it back, a paragraph is left under it), and it is greyed out and does nothing where "Insert table" is (the depth limit, a group of selected cells, view mode). The header row of the new table follows `tableSize.headerRow`.
- Keyboard: Shift+Tab from the first entry of the menu reaches the grid, its arrow keys choose the size (the first one chooses 1 x 1) and Enter or Space inserts it; the arrow keys of the menu do not move out of the grid. The entry "Insert table (3 × 3)" stays under the grid and is still the first thing a keyboard user lands on.
- Toolbar option `tablePicker` (`{ rows, cols, maxRows, maxCols }`, default `8, 10, 15, 15`; `false` leaves the grid out and the menu is as in 0.19). Rows are cut to 1..100 and columns to 1..20 (`TABLE_SIZE_LIMITS`), a missing or invalid part keeps its default and a maximum below the first size is raised to it. Available as `toolbarOptions.tablePicker` of the web component and in the options of the React and Vue components. The type `TablePickerOptions` is exported.
- Labels `labels.tablePicker` (the name of the grid and the line over it while no cell is chosen, default "Choose the size of the table") and `labels.tablePickerSize` (`{rows}` and `{cols}` are replaced, default `{rows} × {cols}`; rows first, as in `insertTable`).
- CSS variables for the grid, set on the toolbar or any parent: `--ddt-tb-picker-cell` (width and height of a cell, default 18px, 22px on a touch screen), `--ddt-tb-picker-line` (the lines between the cells) and `--ddt-tb-picker-fill` (the chosen cells, default the accent colour at 30 %).

### Changed

- The table menu is no longer limited to 320 px in height (and scrolling) when it has the grid, so the pointer can drag over all of it.
- The demo's "Try it" line about the table button describes the grid.
- Tests: 9 new tests in `tests/unit/toolbar.test.ts`; 8 new checks in `tests/browser/qa/table-create.spec.mjs` (a real mouse hover, click, press-drag-release and release outside; growth to 15 x 15; a table in a cell; the keyboard; `tablePicker`, labels and CSS variables; the menu stays inside a 360 px window and does not scroll); one new check in `tests/browser/element-demo.spec.mjs` (the grid in the main demo); two in `tests/browser/mobile.spec.mjs` (a tap on a cell, and a finger drag sent through the DevTools protocol in Chromium).
- Docs: README, `docs/FEATURES.md` (Tables), `docs/USAGE.md` (toolbar options and CSS variables), `docs/ARCHITECTURE.md`, `demo/README.md`.

## 0.19.1 - 2026-12-18

The lines of a table no longer vanish while cells are selected (patch, bug fix).

### Fixed

- Table: when cells were selected by dragging across them (or Shift+click, Shift+arrow keys), the border lines of the selected cells disappeared in Chromium (Chrome, Edge), the lines of a nested table too; in Safari they were only tinted. Cause: the shade was an overlay (`::after`) inside a cell made `position: relative`. A positioned cell is painted above the collapsed borders of the table, and the cell's background reaches under half of each border, so the header grey (or the page white) covered the lines. The shade is now the cell's own `background-image` (one-colour gradient, layered over the cell's background colour), and the cell is no longer positioned, so the lines stay drawn at every screen scale. The shade is under the text now, so the text of selected cells keeps its colour (the overlay used to tint it too). Known small effect: a header row of a table nested in a selected cell keeps its own grey and is not tinted. `--ddt-cell-selection` works as before (any colour), and the shade is still not printed.
- Tests: new `tests/browser/qa/table-selection.spec.mjs` (drag across a table with a nested table, and across the nested table alone, at device pixel ratio 1 and 2: every border pixel stays dark and the selected cell is tinted; the old code fails it in Chromium). `tests/browser/_shared/harness.mjs` `newPage` accepts `deviceScaleFactor`. `tests/browser/element-demo.spec.mjs` reads the shade from the cell's `background-image` instead of the `::after` box.

## 0.19.0 - 2026-12-17

A table can be put in a cell of a table from the table menu, and the size of the table that the menu inserts can be set (minor, new feature).

### Added

- The table menu's "Insert table" works with the caret inside a cell: the new table stands in the cell, with the caret in its first cell. A paragraph is always left below it when the table would otherwise be the last thing of the cell, so there is room to type under it (Word does the same). If the caret is in the middle of a paragraph, the paragraph is split around the table; an empty paragraph is used up by the table; selected text is replaced. One undo step takes it all back. The other table entries (add row or column, merge, header row, delete table) act on the innermost table, as in Word, and Tab in the last cell of the nested table adds a row to the nested table.
- Toolbar option `tableSize` (`{ rows, cols, headerRow }`, default 3 x 3 with a header row, as before): the size of the table that "Insert table" makes. A missing or invalid part keeps its default; rows are cut to 1..100 and columns to 1..20 (`TABLE_SIZE_LIMITS`). It is also available as `toolbarOptions.tableSize` of the web component and through the options of the React and Vue components.
- Toolbar option `tableMaxDepth` (default 2): how many tables may stand inside each other where the caret is. 2 = a table in a cell of a table; 1 = no table in a cell; 3 or `Infinity` allow deeper nesting. The entry is greyed out at the limit. Pages are cut inside a table that stands in a cell of another one, but not one level deeper (see Known limits), so a third level may run over the margins of a page where the rows of the outer table are cut.
- `labels.insertTable` may use `{rows}` and `{cols}`; the default is now `Insert table ({rows} x {cols})` with the multiplication sign, which shows the same text as before (`Insert table (3 x 3)` with the sign).
- Exported for your own buttons: `insertTable(editor, size?)`, `canInsertTable(editor, maxDepth?)`, `tableDepth(resolvedPos)`, `normalizeTableSize`, `normalizeTableMaxDepth`, `TABLE_DEFAULT_SIZE`, `TABLE_SIZE_LIMITS`, `TABLE_DEFAULT_MAX_DEPTH` and the types `TableSize`, `ResolvedTableSize` (`src/core/table-insert.ts`).

### Changed

- "Insert table" is no longer greyed out while the caret is in a table. It is greyed out only at the depth limit, while a group of cells is selected (a group of cells cannot take a table) and in view mode.
- "Insert table" now also leaves an empty paragraph below the new table when the table would be the last block of the document (before, it ended the document and the caret could only get below it through the gap cursor).
- Tests: `tests/browser/qa/table-create.spec.mjs` (15 checks: the menu in a cell, typing, Tab, arrow keys, undo and redo, the depth limit, `tableSize`, a group of selected cells, view mode, the split of a paragraph, pages with a 45-row nested table made by the menu, adding rows at its end, the PDF of it, save and load), `tests/unit/table-insert.test.ts` (12) and two new tests in `tests/unit/toolbar.test.ts`; `tests/browser/element-demo.spec.mjs` no longer expects the entry to be greyed out inside a table.
- Docs: README (Known limits), `docs/FEATURES.md` (Tables), `docs/USAGE.md` (toolbar options), `docs/ARCHITECTURE.md`.

## 0.18.6 - 2026-12-17

Five browser checks of the tall-line work no longer depend on the fonts of the machine (patch, tests only; the library code is unchanged).

### Changed

- Tests: `tests/browser/qa/tall-line.spec.mjs` and `tests/browser/qa/click-side.spec.mjs` had been written and run only with the fonts of the Linux test machine. On a Mac (default font Tahoma: tall letters, a baseline that lies below the capped box) five checks failed, also with the code of 0.18.4, and they would have failed on the macOS and Windows jobs of the CI. What they assumed, and what they check now:
  - A 400 pt line is as tall as the content area, to within the rounding (A5 portrait). On A5 landscape and on a 100 mm square the paragraph's own small text sits on the baseline, which with a font like Tahoma lies below the capped box, so the line is taller by what sticks out (19 px and 72 px with Tahoma). The allowed excess is worked out from the font that is really used (`strutAllowance`: the paragraph's line height, plus how far the baseline lies below the capped box, plus 8 px for rounding), measured on the span of the big font, and the failure message of the first check prints the font's ascent, descent and the strut.
  - The paper of the sheet covers the capped line (the content area) and not the whole line box, which may stick out below the paper on a tiny page.
  - A paragraph with the letters `Hy Hy` at 400 pt has at least two tall lines on a page of its own (before, `Hy` was assumed to be too wide to share a line, which is true for Liberation and not for Tahoma), and the small text on the line of a tall glyph may end below the content area by the same allowance.
  - The click on the right half of a tall `H` is tested on a custom page 151 x 148 mm with 20 mm margins (text width 111 mm), which holds an `H` but never the `H` and the `y` beside it, so the `H` is the last letter of its line in any font (on A5 landscape the two letters fit side by side in Tahoma and the click was not at a page end).
  - Checked in the cloud with a font made to look like Tahoma (`@font-face` on Liberation Sans with `ascent-override` 100 %, `descent-override` 20.7 %, `size-adjust` 97 %): the old specs fail there as on the Mac (line 409 px against 397 px, `'Hy' !== 'H'`) and the new ones pass, also with the normal fonts of the cloud.

## 0.18.5 - 2026-12-17

The End key and the arrow keys at the end of a page keep the caret on the right side of the page break (patch, bug fix; also for ordinary text, not only for a tall line).

### Fixed

- At the end of the last line of a page the same position is also the start of the first line of the next page. End on that line, ArrowDown from it and ArrowUp from the first line of the next page showed the caret at the start of the next page (or on the second line of the next page) instead of at the end of the line the key had moved it to. The plugin now reads where the browser itself put the caret after the key (`nativeSide`) before the editor rewrites it, and remembers that side (`upstream`); ArrowDown and ArrowUp, which the library moves itself, now also mark the side, and at the end of an ordinary line that wraps the caret is put at the end of that line and not at the start of the next one.
- In Safari (WebKit), Cmd+Left at the start of the first line of a page jumped to the start of the last line of the page before (it treats the position after the page-break spacer as the end of the line above). Home / Cmd+Left at that position, and End / Cmd+Right at the end of the last line above it, now leave the caret where it is (`handleLineBoundaryKey` in `src/core/caret-nav.ts`); on a Mac the keys are Cmd+Left and Cmd+Right, elsewhere Home and End. This was found by running the new spec on a Mac, where Home and End only scroll the page. The same jump was in 0.18.4 and before.

### Changed

- Tests: `tests/browser/qa/page-end-keys.spec.mjs` (new, 14 checks) reads the caret that is really drawn (screenshot with the caret and without it, compared pixel by pixel; engines that do not paint the caret in a screenshot are checked through the selection) for End, Home, ArrowDown, ArrowUp, ArrowRight, ArrowLeft, a round trip, Shift+End and Thai text at a page end (on macOS it presses Cmd+Left and Cmd+Right where other systems press Home and End, and one check forces the Mac platform to run the same code path elsewhere). Five of its checks failed before the fix.
- Docs: ARCHITECTURE describes how the side is found for the keys.

## 0.18.4 - 2026-12-17

The caret of a very tall line stays on the page it belongs to (patch, bug fix of 0.18.1 and 0.18.2).

### Fixed

- A caret in a very tall line (a 400 pt font on a small page) still ran over the gap and onto the next sheet in a real browser. The browser draws a caret as tall as the font box (about 1.2 times the font size, 646 px for 400 pt, more than the 559 px of an A5 landscape page), and the clip made in 0.18.1 allows everything on the sheets the paragraph stands on, which includes the next sheet. The earlier checks measured the rectangle of a character, not the caret that is drawn, and the screenshot hid the caret. For such a line the browser's caret is now hidden (`caret-color: transparent`, set by the attribute `data-ddt-own-caret` on the editor only while it is needed) and the library draws its own: a thin line of the same height, cut at the paper edge of the sheet that holds the middle of the caret (`src/core/tall-caret.ts`). It follows the caret (clicks, arrow keys, typing), blinks, takes the colour of the text and its width from the CSS variable `--ddt-caret-width` (1px), is not drawn without focus, for a selected range, while a word is being composed (the browser's caret is used then) or in print, and is not used with `tallLineOverflow: 'visible'`.
- A click at the end of the last line of a page (0.18.2 keeps that side in the selection) still showed the caret at the start of the next line, because that is where the browser draws a caret at the end of text that is followed by a page-break spacer on a line of its own. The own caret is drawn at the end of the clicked line in that case, also for ordinary text.

### Changed

- Tests: `tests/browser/qa/own-caret.spec.mjs` (new) clicks, uses the arrow keys and types in a 400 pt line on a 210 x 110 mm page, reads the caret that is really drawn (the screenshot keeps the caret and the pixels at the start of the text lines of the other sheets are read back; it finds the browser's caret there, 73 and 18 dark pixels, and none with the own caret) and checks that the browser's caret is used for ordinary text, for a selected range, without focus and with `tallLineOverflow: 'visible'`. `tests/unit/tall-caret.test.ts` covers the cut at the paper edge.
- Docs: README and ARCHITECTURE say how the caret of a tall line is drawn.

## 0.18.3 - 2026-12-17

Ordinary text is laid out exactly as in 0.17.11 again, and a paragraph that mixes small text with a very large letter flows onto the right pages (patch, bug fixes of 0.18.0 and 0.18.2; found by an independent check of 0.18.2).

### Fixed

- 0.18.0 set a computed line height on every span that has a font size. In Chrome a length gives a line box about 1 px higher than the plain number the document uses, so text of 16 pt at line spacing 1.5 or 3 (the usual Thai document) grew by 1 px per line, and 40 paragraphs went from 19 to 20 pages. The limit of the line height now applies only to spans of more than 36 pt (they carry the new attribute `data-ddt-big`), so every size of the toolbar list is laid out exactly as before 0.18.0. Sizes above 36 pt can still differ from 0.17.11 by a fraction of a pixel per line.
- A paragraph with a very large letter and small text (for example `abc def` + a 400 pt `Hy` + `ghi jkl mno ...`): the small lines below the large letter were counted as part of its line, because the letter's glyph box (taller than the page) covers them. They were not moved to the next page and ran over the bottom margin and over the letter. A glyph box taller than the limit now stands for the line box (as high as the limit) when lines are told apart, and the line below a limited line starts where its box ends.
- 0.18.2: a mouse press between an edit and the next layout (the layout waits during Thai composition and in print preview) made the page-break spacers jump back to the positions they had before the edit, so the click landed on the wrong place. The positions of the spacers now follow every edit. A press is also ignored while a word is being composed and for Ctrl+click (the context menu on a Mac).
- 0.18.2: the remembered side of a click is dropped when a new layout has no page break at that position any more (the margins changed, a line was added above), so it can no longer come back later.

### Changed

- Tests: `tall-line.spec.mjs` checks the mixed paragraph on A5 landscape and A5 portrait and that 16 pt text at line spacing 1.5 and 3 is as high with and without the limit (fails when the old rule is put back); `click-side.spec.mjs` checks a click made while the layout is held back after an edit.
- Known and left as it was (pre-existing, to be decided): End, Home and ArrowDown on the last line of a page still put the caret at the start of the next page; Shift+Arrow does not cross a paragraph boundary that has a page-break spacer; with a tall letter the ink beyond the page box is not cut in the printed PDF and shows on the neighbouring PDF page.

## 0.18.2 - 2026-12-17

A click at the end of the last line of a page keeps the caret on that line (patch, bug fix).

### Fixed

- One document position is both the end of the last line of a page and the start of the first line of the next page (there is no space between the two). The page break is drawn between them, and the caret was always drawn on the next page, so a click just right of the last letter of a page (for example on the right half of a tall letter) showed the caret at the top of the next page. Now the side of the click is remembered: a click above the page break puts the caret at the end of that line, a click below it at the start of the next. The remembered side is dropped as soon as the caret moves (arrow keys, another click, a selection) and follows typing. The keyboard is unchanged: Home, End and the arrow keys behave as before. This also happened with ordinary text, not only with tall lines.

### Changed

- Tests: `tests/browser/qa/click-side.spec.mjs` (new) clicks at the end of a page, on the first line of the next page and on the halves of a tall letter, then moves with the arrow keys and types; the first, third and fifth checks fail without the fix.

## 0.18.1 - 2026-12-17

The caret of a very tall line no longer shows on the page before or after the line (patch, bug fix of 0.18.0).

### Fixed

- With `tallLineOverflow: 'clip'` the part of a tall line that is let through at the paper edge was made too wide: it covered the sheets before and after the one the line stands on. The caret of a 400 pt font is as tall as the font (not as tall as the capped line) and can be taller than a small page, so it showed as a thin line on the page before and the page after, while the letters stayed inside their page. Now only the sheet (or sheets) the paragraph really stands on lets things through, so the caret is cut at the edge of its own sheet. The caret is still as tall as that sheet: the browser draws a caret as tall as the font and a page cannot change that.

### Changed

- Tests: `tests/browser/qa/tall-line.spec.mjs` checks, on A5 landscape and on a 100 mm square, that a tall line lets one sheet through and that its caret is taller than the line box. A headless browser does not draw the caret, so the look of the caret itself was checked by its measured size and by the shape of the cut, not by pixels.

## 0.18.0 - 2026-12-17

A line of text taller than the content area of a page (a very large font size on a small page, such as 400 pt on A5) no longer runs over the page margin, the gap between two pages and the next page (minor: a bug fix with a new option, `tallLineOverflow`).

### Added

- Option `tallLineOverflow: 'clip' | 'visible'` (default `'clip'`) of `createDocumentEditor`, also the attribute `tall-line-overflow` and property `tallLineOverflow` of the element and the prop `tallLineOverflow` of the React and Vue components. `'clip'` is the new behaviour; `'visible'` keeps the full height of the line, as before. It is read when the editor is created (the element and the components rebuild the editor from its content when it changes). An unknown value is reported (`unknown-option-value`, path `options.tallLineOverflow`) and `'clip'` is used.

### Fixed

- With `tallLineOverflow: 'clip'` a line taller than the content area is limited to it (a CSS `line-height` of `min(1.3em, content height)` on the spans that carry a font size, so a line never takes more than one page). The text after it now starts at the top of the next page: on A5 landscape the paragraph after a 400 pt line used to start 97 px below the page top, and the paragraph after it in a document of several such lines was off in the same way. Lines of one paragraph that are all taller than a page (a long word at 400 pt that wraps) each take a page of their own. On A5 portrait the line no longer runs 50 px into the bottom margin.
- What the glyphs of such a line draw beyond the paper (the tail of a "y" below the sheet, the top of a tall letter above it) is cut off at the edge of the sheet instead of drawing over the gap and the next page: after the layout is final the paragraph gets a `clip-path` made of the sheets it is on (`data-ddt-clip`; not used in print, where the printer cuts at the page).
- Finding where a line starts inside such a paragraph (for the break before it) now compares the middle of the caret instead of its top, because the caret of a capped line sticks out of the line box.

### Changed

- The text of a line that is capped sits a little higher or lower inside its line box than before (the glyph box is centred in the capped box). It only concerns lines whose height would be more than the content area of the page; every other line is laid out exactly as before.
- Known limit: on a very small page (for example a 100 mm square) a 400 pt line can still be about 50 px taller than the space between the margins, because the paragraph's own small text sits below the large text and widens the line box; the paragraph after it still starts on a page top.
- Tests: new `tests/browser/qa/tall-line.spec.mjs` (A5 portrait and landscape and a 100 mm square; a tall line at the top and three in a row; a word at 400 pt that wraps into several lines; only the tall paragraph is clipped; `'visible'`; the default and an unknown value; no dark pixels in the gap between two pages with `'clip'` and some with `'visible'`; typing, undo and layout stay stable) and `tests/unit/tall-line-option.test.ts`, plus the option in the element, React and Vue unit tests. The known-defect check "a single line taller than the page stays inside the margins" in `tests/browser/qa/clipboard-print.spec.mjs` passed and is now a normal check. Run in Chromium; the new checks also run in Firefox 162 on Linux. WebKit and a real print to PDF of such a line were not run.
- Docs: README (Known limits), `docs/FEATURES.md` (capability table), `docs/ARCHITECTURE.md` (pagination steps), `docs/USAGE.md` (attribute, props, options) and the limits table in `docs/journal/M5-review-and-hardening.md` describe the option and the limit.

## 0.17.11 - 2026-12-16

A table inside a table cell is now cut between its own rows where a page ends, as Word does (patch, bug fix). Until now such a table was one box: when it was taller than the rest of the page it moved to the top of the next page, and when it was taller than a whole page its last rows ran through the bottom margin, the gap between the pages and the top margin of the next page.

### Fixed

- A table inside a cell of a row that crosses the end of a page is cut before the nested row that does not fit, and the rows after it go on at the top of the next page. The borders close and open at the page edge as they do for the outer row. A nested table of 45 rows (about one and a half pages) used to leave a large empty block on page 1 and push seven rows through the margins; it now fills page 1 and goes on at the top of page 2. A nested table that fits on a page is moved to the next page only when its first row does not fit.
- Typing, deleting rows, undo, the arrow keys (they walk the nested rows one by one across the cut), CSS zoom and print (the PDF has the pages of the screen) work with a cut nested table.

### Changed

- Known limits (the README and `docs/FEATURES.md` say so): only one level of nesting is cut, so a table inside a nested row stays one box with that row; a nested row taller than a page is not split (it runs over the page end, as a single line taller than a page does); the header row of a nested table is not repeated on the next page (Microsoft's support answers say Word cannot repeat it in a nested table either).
- Tests: `tests/browser/qa/table-split.spec.mjs` has 11 shapes of nested tables (between paragraphs, 20, 45 and 90 rows, in both cells, with a header row, in a merged cell, in a lower row of a merged group, with a merged cell inside, two levels deep, rows of several lines) over 4 page layouts; typing, deleting rows and undo; the arrow keys over a cut; zoom 1.5 and 0.7; a nested row taller than a page; the PDF page count. `tests/unit/pagination.test.ts` has three tests of a table inside a split row.
- Docs: README, `docs/FEATURES.md`, `docs/ARCHITECTURE.md` and the limits table in `docs/journal/M5-review-and-hardening.md` say that a table inside a cell is cut between its rows, and name what is still not cut.

## 0.17.10 - 2026-12-16

The Next.js demo now says what was wrong when you load a document the editor has to repair, as the main demo does (patch, demo, tests and docs only; nothing in `src/` changed).

### Fixed

- Demo: `demo/next-app` did not pass `onInvalidData`. Loading JSON that the editor repairs (for example a top margin of `-5`) printed "Loaded." and kept `-5` in the JSON box while the editor used `5`; the problem was only in the console. The page now shows "Loaded with problems: ... [out-of-range]" (or "Not loaded, the document is unchanged: ..." for a value that is no document) and the box shows what the editor really uses after a repair.

### Changed

- Tests: `npm run test:next-demo` loads a document with a top margin of `-5` and a value that is no document, and checks the message on the page and the box.
- Docs: the last lines of `demo/next-app/README.md` said the demo's own buttons call `handle.tiptap.chain()`; the toolbar has been the library's own for a long time. They now say that, and describe `onInvalidData`.

## 0.17.9 - 2026-12-16

The page-break correction now looks at its own result before it stops, and can say how it went (patch, bug fix and tests). In Firefox on the Linux runner of the CI the last two page breaks of a long table stayed 3.95 and 8.03 px off (runs 12, 13 and 14) and no reason could be found outside the CI.

### Fixed

- The correction of the page breaks in `src/core/pagination-plugin.ts` was applied once at the end without being measured again, and the marks that draw the cut rows came after it, also unmeasured. The layout now measures every break again after the marks are in place and, while one is more than half a pixel off its page top, runs the correction again (at most two more times, so a layout that never settles still ends). This is a safety net: it changes nothing when every break is already in place.

### Added

- A page can set the attribute `data-ddt-trace-on` on the editor element to get notes in `data-ddt-trace` (JSON) about the correction: how many passes each run used, why it stopped (settled, last pass applied, pass budget used, break count mismatch), the worst distance of a break per pass, and what the final looks found. It is off by default and meant for tests; it is not part of the public API.

### Changed

- Tests: "paste a very large HTML" in `tests/browser/qa/paste-delete.spec.mjs` turns the notes on, prints them in its failure message, and asserts that the final look found every break within half a pixel.

## 0.17.8 - 2026-12-16

The browser spec that fails only in Firefox on the Linux runner of the CI now says where the page breaks that are off sit (patch, tests only; nothing in `src/` changed).

### Changed

- Tests: `tests/browser/qa/_qa.mjs` (`invariantTol`) adds to every page break that is off its page top the kind of break (block or line), its height, page, inset, whether it sits in a table cell, the row and the row's position, and the text before and after it; nothing is added while all breaks are right.
- Tests: when "paste a very large HTML" in `tests/browser/qa/paste-delete.spec.mjs` fails, its message lists those details for up to six breaks and measures them again after one more layout, so the next CI run says whether the breaks were only late or are worked out wrong. The check still fails in Firefox on Ubuntu (run 12 and 13 of the CI: breaks 37 and 38 of 40 are 3.95 and 8.03 px off); the cause is not found yet and could not be reproduced outside the CI.

## 0.17.7 - 2026-12-15

The page breaks of a long table are now all put in place, also in Firefox on Linux, and the zoom check no longer expects the same page count from a font that wraps differently (patch, bug fix).

### Fixed

- A table with many cut rows (more than about a dozen pages of rows that cross a page end) could end with the last page breaks a few pixels off, so a page did not start exactly on its page top. The correction loop that nudges each break needs one pass for every cut row and, in Firefox on Linux, a second pass for some of them; it had a pass for each cut row and eight more. It now has two passes for each cut row and eight more (a layout without cut rows is not slower). Found by the first CI run of 0.17.6 (`paste-delete` in Firefox on ubuntu: breaks 37 and 38 of 40 were 4 and 8 px off).

### Changed

- Tests: `tests/browser/qa/table-split.spec.mjs` has a new check, a table of 120 rows with a cut row on almost every page (it fails when the correction loop is cut to ten passes). The zoom check of a merged group (CSS zoom 1.5 and 0.7) demands the same page count as without zoom only when the text has the same number of lines; a font that wraps differently at a fractional size can give one page more or less, and the Playwright Chromium of the CI does at 0.7 (7 pages against 8). The geometry of the cells is still checked at every zoom.

## 0.17.6 - 2026-12-15

A table row, also one tied by a merged cell, is now split where the page ends, not only when it is taller than a page (patch, bug fix).

### Fixed

- A table row (or a group of rows tied by a merged cell) that crossed the end of a page but was shorter than one page still moved whole to the top of the next page, so a user typing into a merged cell saw the whole block jump instead of running over to the new page. Since 0.17.5 only a block taller than one page was split. Now every row is cut where the page ends and carries on over the next page, cell by cell, like in Word and Google Docs. Checked by typing character by character into a merged cell and into a plain row (36 steps): the first row stays on its page at every step, the rest flows to the next pages.
- A row starts on a page only when the first piece of its cells fits there (a heading whole, a paragraph of up to three lines whole when "prevent single lines at page breaks" is on, otherwise one line). Before, a row could begin with an empty strip at the foot of a page.
- The bottom of the last cell of a split row now keeps the space the cell has below its last line, so the row is not taller or shorter than the browser makes it.

### Changed

- The cells of a row are measured only when the row reaches the page end (and always for a row taller than a page), so a long table without cut rows costs as much as before. The correction loop that nudges each page break has more passes when many rows are cut. Worst case measured: a table of 200 rows of 30 lines each (82 pages, almost every page has a cut row) takes about 110 ms to lay out after a keystroke (0.17.5: 8 ms; tables with few cut rows are not slower).
- The pins that hold the rows of a merged group at their height, and the closing lines at the page edge, are put only on rows that really have a cut.
- Docs: the README, `docs/FEATURES.md`, `docs/ARCHITECTURE.md` and `docs/journal/M5-review-and-hardening.md` say that every row is split where a page ends (before: only when taller than a page).
- Tests: `tests/browser/qa/table-split.spec.mjs` has two typing checks (merged cell and plain row, 36 keystrokes each, geometry checked at every step); `tests/browser/regressions.spec.mjs` (B15) now checks that a page break never becomes a table row inside a merged cell and that the rows it covers stay in their columns; `tests/browser/qa/paste-delete.spec.mjs` checks a very large table paste with the tolerant invariant after the layout settles; `tests/unit/pagination.test.ts` has two new unit tests (a group and a row shorter than a page are cut at the page end).

## 0.17.5 - 2026-12-15

Rows tied together by a merged cell are now split over pages when they are taller than one page (patch, bug fix).

### Fixed

- Rows tied by a merged cell that spans rows (`rowspan`) and are taller than one page are split over pages cell by cell, like a single tall row since 0.17.0. Before, such a block moved to the top of the next page and then ran through the bottom margin, the gap between pages and the top margin of the next page. The lines that close and open the cells are drawn at every page edge. A group that fits on one page still moves as one block (0.10.0).
- To keep the browser from sharing a tall merged cell's extra height over the rows it covers by its own rule, the rows of such a group are held at the heights the page breaks were worked out for (inline `height` on the row, marked with `data-ddt-pin`). The last row the merged cell covers takes the extra height. In print the pins are removed and the printer lays the rows out itself.
- The page break spacers inside a group of rows are hidden in print (the printer fragments the merged cell on its own); with them the PDF had up to two blank pages more than the screen.

### Changed

- Docs: the README, `docs/FEATURES.md` and `docs/journal/M5-review-and-hardening.md` no longer list "rows tied by a merged cell are not split" as a limit.
- Tests: `tests/browser/qa/table-split.spec.mjs` turns the known defect for merged rows into checks: 8 merged-cell shapes in 4 page layouts (default, margins and line height, A5, A5 with tight margins) must keep every line inside its cell and the margins, lose no text and end the merged cell with its last row; the PDF has the pages of the screen; deleting and undoing text; CSS zoom. `tests/unit/pagination.test.ts` has unit tests for groups of rows.

## 0.17.4 - 2026-12-15

Three documents no longer say things that stopped being true (patch, docs only).

### Changed

- Docs: `docs/FEATURES.md` now matches version 0.17.4. The page break row and the "Tables" section say that a table row taller than one page is split over pages since 0.17.0, and name what is still not split (rows tied by a merged cell, a table inside a cell) and that the header row is not repeated.
- Docs: in `docs/journal/M5-review-and-hardening.md`, the "Limits that remain" table no longer says that only Chromium was tested, that paper is A4 only, or that a hidden character appears in the printed PDF (these changed in 0.2.12, 0.15.0 and 0.2.19). Each row now says what is true today.

## 0.17.3 - 2026-12-15

CI run 9 of version 0.17.2 passed on every system and browser; the docs now say so (patch, docs only).

### Changed

- Docs: the README "Browser support" table and the paragraph under it show the ninth CI run (0.17.2): all 11 jobs passed, including Firefox on Linux, macOS and Windows. In the first attempt GitHub found no macOS machine for the Firefox job ("The job was not acquired by Runner of type hosted even after multiple attempts"), so it never started; it was run again and passed. The row for Firefox no longer says "Windows: not passing yet".

## 0.17.2 - 2026-12-15

Home and End work again in Firefox next to a page break, and a line that a page break pushes past its page moves to the next one (patch).

### Changed

- Tests: a layout check forces the line above a break onto an extra line, so the fix below is tested in Chromium and WebKit, which do not do this on their own.

### Fixed

- In Firefox, pressing Home or End next to a page break inside a paragraph could put the caret inside the page spacer. This came with the `<wbr>` that 0.17.1 added (CI run 8, Linux and Windows); the `<wbr>` is removed.
- A break inside a paragraph can push the end of the line above it onto a line of its own, which then ran past the bottom margin (Firefox on Windows, with Thai text). The editor now sees this after placing the breaks, treats that line as one that does not fit, and computes the breaks again. Verified with the forced case in Chromium and WebKit; Firefox on Windows itself is only verified once CI runs there.

## 0.17.1 - 2026-12-14

An attempt to stop a page break from re-wrapping the line before it in Firefox on Windows. It did not work, see 0.17.2 (patch).

### Changed

- Tests: the arrow key walk through a split table row waits until the editor has read the new caret position, instead of 30 ms, and reports the caret and break boxes when it really does not move. It failed once on macOS in CI (run 7, Chromium) and could not be made to fail on a developer Mac.

### Fixed

- In Firefox on Windows a break inside a paragraph could take the last two characters of the line before it to a line of their own, which on screen ran into the bottom margin. The spacer of a break now starts with a `<wbr>`, which allows the wrap right before it. Found with the diagnostics added in 0.17.0 (CI run 7). CI run 8 showed that this changed nothing on Windows and broke Home and End in Firefox; 0.17.2 takes it out.

## 0.17.0 - 2026-12-14

A table row taller than a page is split over pages (minor).

### Added

- A table row that is taller than the space between the page margins carries on over the next pages, cell by cell, as in Word, and ArrowUp and ArrowDown walk its cells line by line. On screen the borders close at the bottom of a page and open again at the top of the next, and Chromium prints them the same way. Until now the text ran into the gap between pages. Rows tied together by a merged cell that spans rows, and a table inside a cell, are not split. A row that fits on a page still moves to the next page as a whole.

### Changed

- The header rows at the top of a table are no longer left alone at the foot of a page: they move to the next page together with the row under them. They are not repeated on later pages.
- While a row is split, printing draws that table with separate borders, one line per side, so that each part of the row has its borders closed.
- Tests: the two known defects for a tall table row are now normal checks, there is a new spec for split rows, and the layout sweep that fails in Firefox on Windows now reports the lines, the page breaks and how the same text wraps without them.
- Docs: the README describes split rows and their limits and shows the sixth CI run.

## 0.16.5 - 2026-12-14

Fixes for very large text and for blocks taller than a page (patch).

### Fixed

- After a block taller than one page (a long table row, a very large line or picture), every later page break was placed as if no page had been passed without a break, so the following pages did not start on their page tops. The correction step now uses the page number of each break. The tall block itself still runs past its page.
- With font sizes of about 150 pt and above, a page break inside the large text could push the rest of the paragraph below its page top, so lines ran into the bottom margin and the gap between pages. The page spacer was drawn inside the large text, whose line height made that line taller than the spacer. The spacer is now drawn outside all text marks.

### Changed

- Tests: the known defect for large font sizes is now a normal check, with a second one for typing at a break inside large text.
- Tests: tests that type right after focusing the editor wait until it has the focus. Without the wait, the first keys could be lost on a slow machine.
- Tests: the layout sweep waits until the page spacers stop moving, and on a failure reports the line that went past its page.
- Docs: the README shows the results of the fifth CI run and describes the limit for a single line taller than the page.

## 0.16.4 - 2026-12-14

A fix for long documents (patch).

### Fixed

- Page positions drifted in long documents: the text moved up against its page card a little more on every page. An engine stores a height in steps of 1/64 px (1/60 in Firefox) and drops the rest, and the measure-and-correct step never fired because it looked at one page's step at a time. Page breaks are now written in quarter pixels, the rest is carried to the next break, and the correction looks at how far each page really is from its page top. On A5 the text was more than 1.5 px off from page 114 (about 2.7 px at page 200; A4 went about three times slower). It is now within 0.05 px at page 200. Printing was not affected.

### Changed

- Tests: a long A5 document checks that every page starts on its page top.
- Tests: the mouse click check clicks on whole pixels, which is what the editor receives, and types a Thai consonant instead of a symbol (the Thai input check refuses a symbol after a leading vowel). It failed on Windows.
- Tests: Playwright's Firefox drops a mouse-up outside the window, so the ruler specs no longer drag out of it where that is not what is tested, and releasing outside the window is now only tested in Chromium and WebKit.
- Tests: the layout sweep says how far a line went past its page when it fails.
- Docs: the browser support table in the README shows the results of the fourth CI run.

## 0.16.3 - 2026-12-14

Fixes for the test run on GitHub (patch). The library code is unchanged.

### Changed

- Tests: on Linux and Windows, Playwright's WebKit says it is a Mac in its user agent. Tiptap then treats the page as an iPad and Ctrl+A moves to the start of the line, so the select-all checks failed there. The test pages now use the system's own user agent.
- Tests: the check that presses Delete before Thai marks at a page break needed such a break to happen by chance, and with the fonts on Linux and Windows none did. The test document now ends every word in a Thai mark.
- Docs: the browser support table in the README shows the results of the third CI run.

## 0.16.2 - 2026-12-14

Fixes for the test run on GitHub (patch). The library code is unchanged.

### Changed

- Tests: the ruler spec always started Chromium, so it failed on every Firefox and WebKit job (those only install their own browser). It now uses the engine chosen by `DDT_BROWSER`, like the other specs.
- Tests: the page overflow check reported text in the bottom margin when a font's text box is taller than the line (some Thai fonts). It counted the first line of a page as part of the page before. It now takes the page from the middle of the text and measures the line, not the text box. The page breaks themselves did not change.
- Docs: the browser support table in the README shows the results from CI.

### Fixed

- CI and Release: the job that runs the browser specs on Linux Chromium did not install poppler, so every print check failed with `spawnSync pdftotext ENOENT`. Both workflows now install `poppler-utils`.

## 0.16.1 - 2026-12-13

Fixes (patch).

### Fixed

- Web Component: a form control inside the element (the number fields of the custom margins and paper size menus, or a control drawn by your own extension) no longer makes the element send a second `change` without a document. The browser's `change` now stops inside the element.
- CI: the first run failed at checkout on every job because this repository uses SHA-256 commit ids, which `actions/checkout` supports from 6.0.3. Both workflows now use `actions/checkout@v7`.

## 0.16.0 - 2026-12-13

A Vue component, and the Thai input check can be set in detail from React and the Web Component (minor: new entry point and API).

### Added

- Vue 3 component: `import { DocsDesigner } from 'docs-designer-template/vue'` (Vue >= 3.3, optional peer dependency). Same settings as the React component, `v-model:value`, events `change`, `layout-change`, `pages-change`, `ready`, `mode-change`, `invalid-data`, and the same methods on the component ref. It drives the Web Component, so both behave alike. Types `DocsDesignerProps`, `DocsDesignerHandle`.
- Web Component: property `extensions` (your own Tiptap extensions) and event `modechange` (the view / edit switch of the toolbar).
- React prop `thaiInputCheck` and the element property `thaiInputCheck` also take `true` or an object `{ mode, typing, paste }`. Reading the element property still gives the mode. An equal object written inline does not rebuild the editor.

### Changed

- CI: also runs on pushes to `feature/**` branches. The main job uses Node 22 and 24 (the development tools do not run on Node 20), and a new job loads the built library on Node 20.
- Tests: Vue unit and browser specs, Vue in the pack test (newest Vue 3 and 3.3).
- Docs: README, USAGE, FEATURES, ARCHITECTURE, THAI-INPUT. The README no longer says the browser tests run in CI: the workflow has not run yet. New known limit about the element's `change` event.

## 0.15.0 - 2026-12-13

Paper sizes other than A4, and landscape (minor: new layout keys, toolbar button and API).

### Added

- Paper sizes: `layout.size` takes `A4` (default), `A5`, `A3`, `Letter`, `Legal` or `custom` with `widthMm` and `heightMm` (100 to 600 mm). `layout.orientation` takes `portrait` or `landscape`. One size for the whole document. Screen, page breaks, rulers, page numbers and printing follow it. The saved JSON stays `doc@1`; the new keys are written only when used.
- Toolbar button `pageSize` (page with two arrows), before the margins button: orientation, the named sizes and a custom width and height. Options `pageSizes` and the labels `pageSize`, `orientation`, `portrait`, `landscape`, `paper`, `pageWidth`, `pageHeight`.
- API: `pageSizeMm(layout)`, `mergeLayoutPatch()`, `isPageSize()`, `CUSTOM_PAGE_MIN_MM`, `CUSTOM_PAGE_MAX_MM`, `DEFAULT_PAGE_SIZES`, types `PageSize`, `PageOrientation`, `PageSizeOption`.
- Invalid data codes `needs-custom-size` and `margin-too-large`. Opposite margins that leave less than 20 mm for text on the paper are made smaller.

### Changed

- `PageLayout.size` is now of type `PageSize` (it includes `custom`), so `PAGE_SIZES_MM[layout.size]` no longer type checks: use `pageSizeMm(layout)`.
- The print rule names the sheet by its two lengths (`size: 210mm 297mm` for A4) instead of `size: A4`.
- A library older than 0.15.0 opens a document with another paper on A4 portrait and reports it.
- Tests: paper sizes in unit tests, in the print parity spec (sheet size of the PDF), undo and layout spec, React and demo specs.
- Docs: README, USAGE (new "Paper size" part), FEATURES, ARCHITECTURE, demo README.

### Fixed

- The top ruler follows the pages when they are scrolled sideways (a paper wider than its room, also A4 in a narrow window), and it no longer makes the whole web page scroll sideways.
- The side ruler is no longer cut off when the paper is as wide as its room.
- The side ruler moves with the pages when the page height changes while it stands on a later page.
- A toolbar menu near the right edge of the window opens inside the window.

## 0.14.0 - 2026-12-11

No single line at page breaks is the default again, and three open limits are closed (minor: changed default, new API `issues` / `formatInvalidDataIssue`).

### Added

- Every problem in an invalid data report has a code: `InvalidDataReport.issues` (`code`, `path`, `params`, `message`), in the same order as `errors`. `formatInvalidDataIssue(issue, texts)` words it with your own texts; `INVALID_DATA_MESSAGES` is the English list. New types `InvalidDataIssue` and `InvalidDataIssueCode`. The English sentences did not change.
- Reports `unknown-mark` and `repeated-mark`: a mark the editor removes is now named instead of being dropped silently.

### Changed

- `layout.widowControl` ("Prevent single lines at page breaks") is **on** unless `false`, as in 0.12.0 and in word processors. 0.13.0 had it off by default. A document saved with 0.12.0 or earlier breaks pages as it did then. The toolbar switch starts ticked.
- The demo's line under "Load JSON" shows the code of each problem.

### Fixed

- Nodes and marks added with the `extensions` option are no longer lost: marks were removed on load and `setValue(getValue())` without any report, and nodes showed as locked boxes.
- Printing a web page with several editors in Chrome and Edge: each editor numbers its own pages from 1, instead of counting the whole print job.

## 0.13.0 - 2026-12-11

Typing past the end of a page no longer takes the line before along (minor: new layout setting `widowControl`, new default page breaking).

### Added

- Layout setting `widowControl` (`setLayout({ widowControl: true })`, the `layout` attribute / prop, saved with the document): never leave a single line of a paragraph alone at the bottom or top of a page, like a word processor. Off by default.
- Toolbar: "Prevent single lines at page breaks" in the line spacing menu (label `widowControl`).
- Tests: `tests/browser/typing-page-end.spec.mjs` types at the end of a page and checks which lines move (Chromium and WebKit).

### Changed

- **Page breaks:** the single-line rule was always on and could not be switched off; it is now off by default. A document with a paragraph across two pages can break one line later than in 0.12.0. Set `widowControl: true` for the old breaks.
- Demo: new "Try it" line for the switch.
- Docs: `docs/USAGE.md` and `docs/FEATURES.md` no longer say that every loss is reported: unknown marks and attributes are dropped without a report.
- Docs: removed the `README.md` known limit about Safari printing of long paragraphs. It came from a test program, not the Safari app, and the owner found no problem.

### Fixed

- Typing, wrapping or Shift+Enter on the last line of a page no longer moves the previous line to the next page.
- A heading is never cut in two by a page break.

## 0.12.0 - 2026-12-11

The last three open findings of the v0.8.0 test pass (minor: new option `onInvalidData`, new event `invaliddata`, changed `setValue` and print behaviour).

### Added

- Option `onInvalidData` (element event `invaliddata`, React prop `onInvalidData`): a report `{ code, errors }` whenever a value, a layout or an option cannot be used as given, naming the place and what was done. Without a handler (or without `preventDefault()` on the event) the same report goes to `console.warn`. Exports `warnInvalidData` and the type `InvalidDataReport`.
- `normalizeDocument()` and `normalizeLayout()` take an optional `report` function; `normalizeLayout()` also takes the layout to fall back to. New helper `unreadableReason()`.

### Changed

- `setValue()` with a value that holds no document (a string, a number, no `content`) now reports it, keeps the current document and throws `InvalidDataError`. Before, it silently replaced the document with an empty page.
- `setValue()` with blocks in places the editor does not allow (for example text outside a paragraph) no longer throws: the rest loads, those blocks are kept locked and saved unchanged, and they are reported.
- A bad `value` attribute no longer ends in an uncaught page error, and a bad React `value` prop no longer throws out of the component.
- Printing with `printOnly` (default): every editor starts on a new sheet. Undo with CSS `.ddt-root{page:auto!important;break-before:auto!important}`.
- Demo: "Load JSON" shows what the editor reports, and the "Try it" list says how to try it.
- Docs: `README.md`, `docs/USAGE.md`, `docs/FEATURES.md` and `docs/ARCHITECTURE.md` describe the reports and what printing does in each browser engine.
- Tests: `tests/unit/invalid-data.test.ts`, `tests/browser/invalid-data.spec.mjs` (Chromium and WebKit) and `tests/browser/print-editors.spec.mjs` (Chromium).

### Fixed

- Creating an editor with blocks in places the editor does not allow no longer gives an invalid editor document.
- Out-of-range or unreadable layout values and unknown `tabKey` / `thaiInputCheck` values are no longer accepted silently.
- A `setLayout()` value that is not a number keeps the current value instead of resetting it to the default.
- Several editors with different page margins on one web page now print each with its own margins in Chromium (CSS named pages). The WebKit engine of Safari does not apply them, see Known limits in `README.md`.

## 0.11.0 - 2026-12-10

The low-severity findings of the v0.8.0 test pass are fixed, together with the medium one about indents leaving the page (minor: new option `editorLabel`, new CSS properties for the heading sizes).

### Added

- Option `editorLabel` (element attribute `editor-label` / property `editorLabel`, React prop `editorLabel`): the accessible name of the page that screen readers announce. Default `Document editor`.
- CSS custom properties `--ddt-h1-size` to `--ddt-h6-size`: the size of each heading level. Set them on the editor or any parent.
- `createExtensions()` option `contentWidthMm` and the `ParagraphIndent` option of the same name: the width of the text area the indent commands keep paragraphs inside (`createDocumentEditor` passes it).

### Changed

- `increaseIndent()`, `decreaseIndent()` (the indent buttons), `setParagraphIndent()` and `setHangingIndent()` now keep every line between the left margin and 10 mm before the right margin, the same limit as the ruler's indent markers. A value outside it is adjusted: for example a first line of -50 mm on a paragraph without a left indent becomes 0. Indents already stored in a document are not rewritten when it is loaded.
- `layoutchange` / `onLayoutChange` fires only when the layout is different afterwards, not for a `setLayout()` with the values already in use.
- H4, H5 and H6 are 1.1, 1.05 and 1 times the body size (H1 to H3 are unchanged) and have no space above or below, like H1 to H3. A document with these headings can break into pages differently than before.
- The ruler's indent markers are hidden while the caret is in a list, a block quote or a table cell.
- Demo: the sample document shows headings 1 to 6, so every heading size can be seen.
- Docs: `README.md`, `docs/FEATURES.md` and `docs/USAGE.md` say that several editors on one web page should use the same page margins, because only one editor's margins apply when the page is printed.
- Docs: `docs/FEATURES.md` and `docs/USAGE.md` describe the heading size properties, the indent limit, where the indent markers are hidden, `editorLabel`, the menu keys and when `layoutchange` fires.
- Tests: new `tests/browser/audit-low.spec.mjs`; unit tests for the indent limit, `editorLabel` and the React rulers.

### Fixed

- H5 and H6 were smaller than body text and H4 the same size, because only H1 to H3 were styled.
- Increase indent could push a paragraph off the paper (up to 200 mm), and `setParagraphIndent()` accepted values that did the same.
- In lists, block quotes and tables the indent markers stood beside the real start of the text, because the markers do not count the block's own indent.
- Toolbar menus: ArrowUp with no entry focused went to the second to last entry; Enter or Space on a menu button now moves the focus into the menu; the menu now closes when Tab moves the focus out of it.
- Toolbar "Custom" margins and line spacing: after Enter or leaving the field it shows the value in use, not the out-of-range number typed.
- The editable area had no accessible name and no `aria-multiline`, and lost `role="textbox"` after switching to view mode and back (or changing spell checking).
- React: the rulers now show the margins of a document loaded later through the `value` prop or `ref.setValue()`.

## 0.10.0 - 2026-12-09

Selected table cells are now drawn highlighted (and the colour can be changed), and a merged cell no longer breaks the table at a page edge (minor: new CSS property).

### Added

- CSS custom property `--ddt-cell-selection`: the colour drawn over table cells that are selected (drag across cells, Shift+click, Shift+arrow keys). Default: the browser's own selection colour (`Highlight`) at 30 % opacity, so it looks like normal text selection. Set it on the editor or any parent, for example `--ddt-cell-selection: rgba(255, 200, 0, .35)`. The shading is not printed.

### Fixed

- Table: cells selected by dragging across them, by Shift+click or by Shift+arrow keys were not drawn at all, so a drag looked as if nothing was selected and "Merge cells" looked impossible to use. They are now shaded (see Added). Cause: Tiptap's table extension only marks the selected cells with the class `selectedCell` and ships no style for it.
- Table: merging cells that span a page break (a merged cell with `rowspan` over a row on the next page) put the page-break spacer inside the merged cell: the stored document was right, but on screen the rows below moved one column to the left and the merged cell stretched across the break. Rows that a merged cell ties together are now measured as one block, so the page break comes before the whole group (they move to the next page together). A group taller than one page cannot be split, like a row taller than one page.

### Changed

- Demo: the "Try it" list and the sample paragraph under the table tell how to select cells (drag across them like text, Shift+click, Shift+arrows) before "Merge cells", and that "Split cell" only undoes a merge.
- Docs: `docs/FEATURES.md` ("Tables") explains when Merge cells and Split cell can be pressed and how to select cells; `docs/USAGE.md` documents `--ddt-cell-selection`; the known limit about table rows in `README.md` and `docs/FEATURES.md` covers merged cells.
- Tests: a unit test of the table menu (merge needs a multi-cell selection, split only works on a merged cell); `tests/browser/element-demo.spec.mjs` drags and Shift+clicks cells in the demo, checks the highlight and its CSS property, merges and splits; `tests/browser/regressions.spec.mjs` sweeps a table with a merged cell across the page edge. Checked in Chromium and WebKit.

## 0.9.2 - 2026-12-09

After select-all, the list and block quote toggles switch off again (patch: bug fix).

### Fixed

- After select-all (Ctrl/Cmd+A), a second press of the bullet list, numbered list or block quote key or button now switches the block off, as it does with a mouse selection. Cause: select-all makes ProseMirror's whole-document selection, which sits at the top of the document where Tiptap's toggles cannot lift a block out. The three toggles now treat it as a text selection over the same content. The change is inside the editor's starter kit (`createExtensions()`), so the toolbar, the shortcuts and `toggleBulletList()` / `toggleOrderedList()` / `toggleBlockquote()` all get it.

### Changed

- Docs: `README.md` and `docs/FEATURES.md` no longer list this as a known limit.
- Tests: unit tests for the three toggles after select-all (with and without a table); the shortcut spec no longer marks it KNOWN-DEFECT and checks it in the native, Mac and Windows key passes.

## 0.9.1 - 2026-12-09

The main demo carries a standard description tag (patch: demo and docs only).

### Changed

- Demo: `demo/html/index.html` has `<meta name="description">`. The 0.9.0 demo had a `claude:search` meta tag, a convention of the hosting platform; it is no longer in the repository. The hosted copy gets it when it is built (see "The hosted demo" in `demo/README.md`).
- Docs: `demo/README.md` lists the three changes made when the hosted copy is built.

## 0.9.0 - 2026-12-09

The keyboard is no longer trapped in the editor, and the Tab key can be set to leave it (minor: new option `tabKey`).

### Added

- Press Escape, then Tab (or Shift+Tab), to leave the editor and move the focus to the next (or previous) element of the page. It works in plain text, in a list and in a table, in both `tabKey` modes. Escape arms only the next key: any other key, a click or leaving the editor cancels it, and an Escape during an IME composition is ignored. This meets WCAG 2.1.2 (No Keyboard Trap); until now a keyboard user could not leave the editor except with the mouse.
- Option `tabKey` (`'tab'` | `'focus'`, default `'tab'`) on `createDocumentEditor`, `createExtensions`, the element (attribute `tab-key`, property `tabKey`) and the React component (prop `tabKey`). `'tab'` keeps the Word-like behaviour (Tab inserts a tab stop, indents a list item, moves to the next table cell). `'focus'` makes Tab and Shift+Tab move the focus out like in any form field; the `insertTab()` command and the toolbar keep working. Changing it at run time rebuilds the editor from its content, like `thaiInputCheck`.
- Exports `TabKeyMode` and `TabStopOptions` (the `TabStop` extension takes the `tabKey` option).

### Changed

- Docs: `docs/USAGE.md` and `docs/FEATURES.md` describe the Escape then Tab way out and `tabKey`. The main demo's "Try it" list mentions it.
- Tests: unit tests for both modes, the arming rules and the element attribute; `tests/browser/shortcuts.spec.mjs` presses Escape then Tab / Shift+Tab (plain text, list, `tabKey: 'focus'`) in the native, Mac and Windows passes; `tests/browser/element-demo.spec.mjs` does it on the demo page.

## 0.8.0 - 2026-12-08

Margin handles on the ruler are now a thin grey line instead of a blue bar (minor: new CSS property; the default look changes).

### Added

- CSS custom property `--ddt-ruler-handle-width` (default 2px): the thickness of the margin handle line.

### Changed

- Ruler: the margin handles are drawn as a thin line across the ruler (2px, it was a 6px rounded bar), grey (`#8d95a3`) instead of blue, so they fit the grey margin zones. While hovered or dragged the line turns dark grey (`#4a5160`, it was dark blue). The grab area is unchanged (14px wide). `--ddt-ruler-handle` and `--ddt-ruler-handle-active` still set the colours, for example `--ddt-ruler-handle: #3b82f6` brings the blue back.
- Tests: the ruler stylesheet test checks the new property.

## 0.7.0 - 2026-12-08

A clearer indent ruler: two markers in two rows, a dashed guide line and a distance label while dragging, and a box to type an exact distance (minor; breaking for code that used the hanging marker).

### Added

- Ruler: while an indent marker is dragged, a dashed guide line runs from it down the page, so you see where the text will stand before you let go. It ends at the bottom of `guideArea` (the element and React pass the editor) or of the window. Colour: `--ddt-ruler-guide`. Off with `indentGuide: false`.
- Ruler: the label of an indent marker (while dragging and while focused) shows its name and its distance in the unit of the ruler, for example `First line indent 1.25 cm`, and the distance is also the marker's `aria-valuetext`. `formatIndentValue(mm, unit)` writes it and can be replaced with the `formatIndentValue` option (for your own unit names or language).
- Ruler: type an exact indent. Clicking a marker without dragging it, or pressing Enter on a focused marker, opens a small box with the current distance; a number (`1.25`, `1,25`) or a number with a unit (`12 mm`, `0.5"`, `36 pt`) plus Enter moves the marker, with the same limits as dragging, as one undo step. Escape or a click elsewhere closes it; text that is not a distance keeps it open and marks it `aria-invalid`; the keyboard focus returns to the text. Off with `indentValueInput: false`. `parseIndentValue(text, unit)` reads the text.
- Ruler options `indentGuide`, `indentValueInput`, `formatIndentValue` and `guideArea` on `createRuler`; `indentGuide`, `indentValueInput` and `formatIndentValue` in `rulerOptions` (element property and React prop, type `RulerTextOptions`).
- CSS custom properties `--ddt-ruler-indent-size` (height of one marker row, default 12px) and `--ddt-ruler-guide`.

### Changed

- Ruler: the indent markers are two, in two rows that never overlap: first line (top, pointing down) and whole paragraph (bottom, pointing up). Each hit area is 16 x 12 px (it was 8 x 8 px, in three rows). On a ruler with markers the margin handles are 10 px wider than a marker, so a margin handle can still be grabbed beside the markers while the indent is 0.
- Ruler: a hanging indent is made by dragging the first-line marker to the left of the paragraph marker. The stored data (`indentLeftMm`, `indentFirstLineMm`) and the limits are unchanged.
- Ruler: the default tooltip and accessible name of the bottom marker is `Whole paragraph indent` (it was `Left indent`). The label opens just under the ruler for both rows.
- Docs: `docs/USAGE.md`, `docs/FEATURES.md`, `demo/README.md` and the demo's "Try it" list describe the new markers.
- Tests: unit tests for the two-marker maths, `formatIndentValue` / `parseIndentValue`, the guide, the label and the value box (also through the element and React), and browser checks with the real mouse and keyboard for the two rows, the hanging indent, the guide, the label, the value box and switching each off.

### Removed

- Ruler: the hanging indent marker. `IndentMarker` is now `'firstLine' | 'left'`, `INDENT_MARKERS` has two items, `indentLabels.hanging` and the `ddt-ruler__indent--hanging` class are gone, and `indentMarkerPositionsMm()` returns `{ firstLine, left }`. Code that passed `indentLabels: { hanging: ... }` or named the marker `'hanging'` must drop it (TypeScript reports it).

## 0.6.0 - 2026-12-07

Hover tooltips on the ruler, with texts the host can replace (minor).

### Added

- Ruler: resting the pointer on a margin handle or indent marker shows its name, like Word's ScreenTips (`Left margin`, `First line indent`, `Hanging indent`, `Left indent` ...). It is hidden while dragging and while the keyboard focus ring shows the value. The element is `.ddt-ruler__hint` and uses `--ddt-ruler-tip-bg` / `--ddt-ruler-tip-text`.
- Element and React: the `rulerOptions` property / prop `{ labels, indentLabels }` (type `RulerTextOptions`) replaces the texts of both rulers, tooltips and accessible names alike. `createRuler` already had `labels` and `indentLabels`; they now set the tooltip too.
- Demo: a "Try it" line about the tooltips.

### Changed

- Tests: unit tests for the tooltip texts on `createRuler`, the element and React, and browser checks that hover every handle and marker and the demo.
- Docs: `docs/USAGE.md` and `docs/FEATURES.md` describe the tooltips and `rulerOptions`.

## 0.5.0 - 2026-12-07

The spell check button is removed until spell checking works for Thai documents (minor; breaking for code that used the button).

### Removed

- Toolbar: the spell check on / off button, the item name `spellcheck` and the label key `labels.spellcheck`. A `toolbar` items list that still names `spellcheck` shows nothing for it; TypeScript reports it as an error. The editor setting stays: the `spellcheck` option and prop, the `spell-check` attribute and `getSpellcheck()` / `setSpellcheck()`, off by default.
- Demo: the "Try it" line about the button.

### Changed

- Tests: the spell checking tests now cover the setting without a button.
- Docs: `README.md` lists the spell checking problem under known limits, `docs/FEATURES.md` and `docs/USAGE.md` no longer describe a button.

### Known defects

- With spell checking on, Chrome underlines no misspelled word in a paragraph that contains Thai text, English words included. This is the browser's own behaviour (it happens in a plain editable box too). To be looked at after 1.0.0.

## 0.4.0 - 2026-12-07

Paragraph indent on the ruler, and keyboard shortcuts written and tested for every system (minor).

### Added

- Ruler: Word's three paragraph indent markers on the horizontal ruler: first line (top triangle), hanging (middle triangle) and left indent (box). They show the indent of the paragraph the caret is in and change it when dragged (one undo step; keyboard: arrow keys, Shift = 5 mm; Escape cancels a drag). `<docs-designer-template>` and `<DocsDesigner>` have them on by default (the attribute `ruler-indent="false"` / property `rulerIndent` and the prop `rulerIndent={false}` leave them out); `createRuler` has the options `indent`, `onIndentChange(indent, final)` and `indentLabels` and the method `setIndent(indent | null)`. The vertical ruler has none. New CSS variables `--ddt-ruler-indent` and `--ddt-ruler-indent-active`.
- Editor: `getParagraphIndent()` and `setParagraphIndent({ leftMm, firstLineMm })` on `DocumentEditor`, the web component and the React ref, and the pure helpers `resolveIndentMove()`, `indentMarkerPositionsMm()`, `normalizeParagraphIndent()`, `paragraphIndentEqual()` with the types `ParagraphIndentMm` and `IndentMarker` (src/spec).
- Shortcuts: one exported list of every shortcut the editor binds, `DEFAULT_SHORTCUTS`, and the helpers `detectShortcutPlatform()`, `formatShortcut()`, `shortcutLabel()`, `shortcutKeys()` and `findShortcut()`. They write each key for the reader's system: the Cmd key and its symbols on a Mac (`⌘B`, `⇧⌘Z`), Ctrl on Windows and Linux (`Ctrl+B`, `Ctrl+Shift+Z`).
- Demo: the main demo detects the visitor's system and shows a "Keyboard shortcuts" table written for it (Cmd on a Mac, Ctrl on Windows and Linux), and its sample table shows the heading shortcut the same way. The "Try it" panel explains the indent markers.
- Tests: `tests/browser/shortcuts.spec.mjs` presses every shortcut with real key events three times (on the real system, as a Mac page and as a Windows page); `tests/browser/ruler-indent.spec.mjs` drags the markers with the real mouse and keyboard; unit tests for the indent math, the markers, the editor API, the React prop, the tooltips on both systems, the shortcut helpers and shortcuts added through `extensions`; `tests/browser/element-demo.spec.mjs` checks the demo's table and markers for a Mac, a Windows and a Linux visitor.
- Docs: `docs/FEATURES.md` has a Keyboard shortcuts section (table for both systems, how to add your own, known defect), `docs/USAGE.md` describes the indent markers and the shortcut helpers, `docs/journal/M7-indent-ruler-shortcuts.md` (milestone note).

### Changed

- Toolbar: the tooltips now show the shortcut for strikethrough, the four alignment buttons and the text style menu (Heading 1-6), not only for the buttons that had one. The keys are read from `DEFAULT_SHORTCUTS`; redo still shows `⇧⌘Z` on a Mac and `Ctrl+Y` elsewhere (both keys work on every system).
- The marker shapes stand on the left margin handle while the indent is 0: the margin handle can be grabbed just beside them (about 3 px each side) or with the keyboard.
- Docs: `README.md` lists two known limits (select-all and the list keys, keys the browser keeps for itself).

### Known defects

- After select-all (Ctrl/Cmd+A), the bullet list, numbered list and block quote keys and buttons switch the block on, but a second press does not switch it off (with any other selection they toggle both ways). Found by the new shortcut tests, shown as KNOWN-DEFECT there, not fixed in this version.

## 0.3.0 - 2026-12-07

Toolbar buttons for every block and a demo that shows them (minor).

### Added

- Toolbar: ten new built-in controls, all in the default toolbar and all usable in `items`: `heading` (text style menu: Paragraph, Heading 1-6), `textColor` (menu of colours with a bar under the "A" that shows the colour at the caret), `code` (inline code), `bulletList`, `orderedList`, `indentDecrease`, `indentIncrease`, `blockquote`, `horizontalRule` and `table` (menu: insert a 3 x 3 table with a header row, add a row below, add a column to the right, delete row, delete column, merge cells, split cell, header row on / off, delete table; entries that do not apply are greyed out). In a list the indent buttons move the list item one level, elsewhere they change the paragraph's left indent by one step.
- Toolbar: a page numbers on / off button (`pageNumbers`, label `pageNumbers`, new icon), in the default toolbar after the page margins button, with a pressed state. It stays usable in view mode because it does not edit the document.
- Toolbar: a spell check on / off button (`spellcheck`, label `spellcheck`, new icon) after the page numbers button, with a pressed state; off at the start. The checking is done by the browser, so how good it is depends on the browser and its language dictionaries, and Thai words may not be checked.
- Editor: `getSpellcheck()` and `setSpellcheck(on)` on `DocumentEditor`, the web component and the React ref, and the option `onSpellcheckChange`, to switch the browser's spell checking at run time (no rebuild). The web component has the attribute `spell-check` / property `spellCheck`, and `<DocsDesigner>` has the prop `spellcheck`; the button and the attribute follow each other.
- Editor: `getShowPageNumbers()` and `setShowPageNumbers(show)` on `DocumentEditor` (and on the React ref), and the option `onShowPageNumbersChange`, to switch the page numbers at run time; the screen numbers and the print rule follow, pagination is not affected.
- Toolbar: the `colors` option (the text colour menu; default `DEFAULT_TEXT_COLORS`, exported together with the `TextColorOption` type), nine new icons (`IconName`: `textColor`, `code`, `bulletList`, `orderedList`, `indentDecrease`, `indentIncrease`, `blockquote`, `horizontalRule`, `table`) and the matching `ToolbarLabels` (new keys for every new control and table menu entry; they can be translated like the others).
- Demo: the main demo (`demo/html/index.html`) now shows every feature of the editor: the sample document has headings, coloured text, inline code, a bullet list, a numbered list, a block quote, a horizontal line, an indented paragraph and a table (it fills two pages), page numbers are switched on and the "Try it" panel explains the new buttons.
- Tests: unit tests for every new toolbar control and for the page numbers and spell check buttons (editor, web component attribute sync, React ref); `tests/browser/element-demo.spec.mjs` checks the sample blocks and drives the new buttons (including page numbers and spell check) in a real browser; its "bold / italic" step now waits for the layout and checks that a word is really selected (it sometimes selected nothing).
- Docs: `docs/journal/M6-toolbar-blocks.md` (milestone note).

### Changed

- `<docs-designer-template>`: changing `showPageNumbers` / `show-page-numbers` no longer rebuilds the editor (the caret, the toolbar and the undo history stay); the attribute follows the toolbar button. In React, a rebuild caused by another prop keeps the page numbers choice made at run time.
- The default toolbar has more buttons, so on a narrow screen it wraps into more rows; code that passes its own `items` is not affected.
- Docs: `docs/FEATURES.md` (Button and Demo columns and the Tables section), `docs/USAGE.md` section 10, `demo/README.md` and the pointer in `README.md` describe the new buttons.
- Tests: the demo spec expects two pages for the sample document (it was one).

## 0.2.21 - 2026-12-07

Tests, CI and docs only, no library code changed (patch).

### Added

- Tests: `tests/browser/mobile.spec.mjs` runs the editor in a phone emulation (Pixel 7 in Chromium, iPhone 13 in WebKit; skipped in Firefox, which has no mobile emulation). It checks that several pages lay out, that the toolbar wraps inside the phone width without cutting off a button, that toolbar buttons are at least 44 px tall for a coarse pointer, that tapping the page and typing works, that the Bold button works by touch, and that the last page can be scrolled into view. The emulation covers screen size and touch only: it has no phone keyboard, no input method and it is not the real Safari.
- CI: a `browsers` job in `.github/workflows/ci.yml` runs the browser specs on Ubuntu, Windows and macOS with Chromium, Firefox and WebKit (Ubuntu with Chromium stays in the `check` job). Windows and macOS install poppler for the specs that read the PDF text.
- Docs: `README.md` has a "Browser support" section that lists what is tested automatically and what was tried by hand, and says plainly that Windows and real phones were not tried by hand yet.

### Changed

- Docs: the date of 0.2.20 is now 2026-12-07, the date of its commit in Asia/Bangkok (it was written as 2026-12-06).

## 0.2.20 - 2026-12-07

Docs only, no library code changed (patch).

### Added

- `docs/FEATURES.md`: a table of every feature of the editor (page and document, text, paragraphs and blocks, rulers), where it comes from (this library or Tiptap), whether the built-in toolbar has a button for it, how to reach it without a button
  (shortcut, typing rule, command), whether the main demo shows it and what is tested. It also shows how to add a table button of your own, and lists what is not included. The file is part of the npm package.

### Changed

- Docs: this changelog now follows Keep a Changelog: every version has a date, the changes are grouped under Added / Changed / Fixed / Removed, and there is an Unreleased section. No change was dropped: entries were regrouped and the old "Fix:" / "New:" labels became the section headings. One sentence of 0.2.11 that pointed to a document outside the repository was reworded.
- Docs: `README.md` known limits were out of date. The browser tests do run in Firefox and WebKit (not only Chromium), and a real print to PDF was compared with the page count on macOS. The README now links to `docs/FEATURES.md`.
- Tests: `scripts/pack-test.mjs` allows `docs/FEATURES.md` in the packed tarball.

## 0.2.19 - 2026-12-06

### Fixed

- The widget that marks a page break in the middle of a paragraph (`.ddt-pb-line`) no longer contains a zero-width space (U+200B). The character was only there to give the browser a place to break the line;
  the 100 %-wide inline-block next to it is already an atomic inline, so the browser breaks before it by itself. It leaked into `window.getSelection().toString()` (used by browser find, screen readers and
  other tools) and into the text layer of a printed PDF (copy/search in a PDF viewer showed U+200B). Copying through the editor was already clean and still is. Page counts on screen and in print are unchanged.

### Changed

- Tests: the two `knownDefect` checks in `qa/clipboard-print.spec.mjs` (DOM selection string, PDF text layer) are now normal checks, so a zero-width character coming back fails the run.
- Docs: removed the matching entry from the known limits in `README.md`.

## 0.2.18 - 2026-12-06

Repo only, no library code changed (patch).

### Changed

- `demo/next-app/next-env.d.ts` is now in `demo/next-app/.gitignore` and removed from git, as Next.js recommends: `next dev` and `next build` write different paths into it, which showed up as a
  change after every run. Next.js recreates the file automatically.
- Docs: updated the note in `demo/README.md`.

## 0.2.17 - 2026-12-06

Demo and docs only, no library code changed (patch).

### Added

- npm scripts `demo:php` and `demo:go` (`scripts/demo-backend.mjs`): build the bundle, copy it next to the demo, check that PHP 8+ / Go 1.21+ is installed (with an install hint if not) and start the server
  (http://localhost:8080 / http://localhost:8081, Ctrl+C to stop).
- Tests: `npm run test:next-demo` checks the library toolbar and ruler in the Next.js demo (Bold, margin preset, view/edit switch), Save and Load JSON.

### Changed

- Demo roles: the main demo (`html/index.html`) is the feature showcase; `html/bare.html` is the smallest page on purpose (now says so on the page); `next-app`, `php` and `go-template` are small
  integration examples for their language and now switch on the library's own `toolbar` and `ruler` (the Next.js demo had a hand-made toolbar and no ruler before, the PHP and Go pages had neither).
- Docs: `demo/README.md` explains what each demo is for and gives step-by-step run instructions (prerequisites, commands, URL, what you should see, how to stop, common problems); `demo/next-app/README.md`,
  the header comments of the PHP and Go demos, `README.md` and `docs/ARCHITECTURE.md` point to it.
- Repo hygiene: `demo/next-app/.gitignore` also ignores `AGENTS.md`, which `next dev` writes.

## 0.2.16 - 2026-12-06

### Changed

- Demo: `demo/html/index.html` is now the page that is also shown as the hosted demo on claude.ai (it was a plainer page before): side panel "Try it", live JSON box with Load JSON, page counter, version line,
  light/dark theme and a longer sample document (bold/italic/underline/strikethrough, centered and right aligned text in other fonts, Thai distributed text, the Thai input check hint).
  The hosted copy is this file with `<script src="./vendor/...">` replaced by the contents of that file, so a local `npm run demo:html` looks and behaves the same.
  `demo/html/serve.mjs` replaces the placeholder `__VERSION__` in the page with the version from `package.json`.
- Docs: `demo/README.md` now lists every demo page (including `bare.html`, which was missing), says what each one shows, how to run it and how the hosted copy is made;
  `README.md` and `docs/ARCHITECTURE.md` point to it. No library code changed.

## 0.2.15 - 2026-12-04

### Fixed

- A host inside CSS `zoom` or `transform: scale()` got page breaks that drifted away from the page tops by a fraction of a pixel per page. The scale was measured as `getBoundingClientRect().width / offsetWidth`,
  and `offsetWidth` is rounded to whole pixels (793.69 became 794; WebKit even gave 793 at zoom 0.75). That made the scale up to 0.09 % off, which added up to 1.5 px after 4 pages in Chromium and WebKit (4 px in WebKit at zoom 0.75, which failed the
  check in `qa/undo-layout`). The scale now uses the computed width, which keeps the fraction, and falls back to the old value when the two do not agree within 0.5 %.
  Measured in Chromium before/after (zoom 0.75, break 4): -1.52 px / -0.07 px.

### Changed

- Tests: the zoom check in `qa/undo-layout` now allows 0.5 px instead of 1.6 px, so a drift like the old one fails.

## 0.2.14 - 2026-12-04

### Fixed

- The editor no longer measures the document again while the page is in print media. In print media the paper is as wide as the viewport (not as the page) and the page-break spacers are collapsed,
  so a measurement then moved the breaks to the wrong places and the printed PDF could get one page more than the screen. Whether a real print dialog also triggers it was not tested (it needs a resize or font event while the print layout is active); in the test (`page.emulateMedia('print')` then `page.pdf()`) it showed up as a flake in `print.spec` (1 failure in 11 and 1 in 40 runs; with a 100 ms wait it failed in 40 of 40 runs before the fix and 0 of 40 after).
  The layout made on screen is kept, and a new measurement is made when the media changes back. The first layout of an editor that is created while the media is already print is still made.

### Changed

- Tests: `print.spec` now waits 100 ms after switching to print media, so the failure is reproduced on every run instead of one in twenty.

## 0.2.13 - 2026-12-04

### Fixed

- Firefox only: at the end of the last line before a page break that sits inside a paragraph, ArrowRight needed two presses. Firefox first parks the caret on an element-level position
  next to the non-editable break widget, which is the same document position as before, so the first press seemed to do nothing. `handleHorizontalKey` in `src/core/caret-nav.ts` now steps over
  the next character (a whole grapheme cluster, so a Thai consonant with its marks counts as one) when the caret is parked exactly there. Shift+ArrowRight extends the selection the same way.
  Chromium and WebKit never park the caret there, so the browser's own behavior is untouched for them. ArrowLeft and the vertical keys are not changed.

### Changed

- Tests: the check "ArrowRight/ArrowLeft across every in-paragraph break moves exactly one position per press" runs as a normal check in Firefox again (it was a known defect in 0.2.12).
- Tests: a new check, "Shift+ArrowRight across every in-paragraph break extends the selection by exactly one position per press" (it found that the first version of this fix only covered the first Shift press).
- Not changed on purpose: PageDown / PageUp on macOS only scroll the page and leave the caret where it is. That is how macOS browsers behave natively, so the library leaves it alone
  and the PageDown check stays skipped on macOS.

## 0.2.12 - 2026-12-04

Tests only, no change to the library code.

### Changed

- Tests: the five checks that failed in Firefox on macOS (11 of 14 specs passed) are now explained:
  - Four of them (the 2000-line paste and the Word-like HTML paste in `qa/paste-delete`, the paste check and the "check can be switched off" check in `thai-input`) were a test problem.
    Firefox ignores the `clipboardData` option of the `ClipboardEvent` constructor and gives the event an empty one, so the test paste did nothing.
    The tests now attach the data with `Object.defineProperty`, which works in every engine. The two other synthetic pastes in `qa/clipboard-print` got the same fix.
  - The fifth was real Firefox behavior and not a test problem (fixed in 0.2.13): ArrowRight needed one extra press at the end of the last line before an in-paragraph page break.

## 0.2.11 - 2026-12-04

Tests only, no change to the library code.

### Added

- Tests: a new browser spec `tests/browser/qa/scale.spec.mjs` with two checks that had been planned but nothing measured.
  - Dragging the left margin handle of the ruler across a document of 20 pages or more (24 steps right, 12 back, real mouse): the slowest step must stay under 3 s,
    the layout must end with a changed margin, every page break must still land on a page top and no text may run past a page bottom.
  - Creating and destroying the editor 100 times: no DOM nodes and no style tags may be left behind and the JavaScript heap (after garbage collection)
    may grow by less than 8 MB. Skipped in Firefox and WebKit because it reads the heap through the Chrome DevTools protocol.
  - Checked that the memory test really fails when `destroy()` is skipped (1328 nodes left instead of 128).

### Changed

- Tests: the browser specs now run on macOS. They wrote the Windows / Linux shortcuts (`Control+z`, `Control+End`, `Control+ArrowLeft`, `Control+a` ...), which do nothing on a Mac,
  so 13 checks failed there and `test:next-demo` typed into the middle of a paragraph. `platformKey()` in `tests/browser/_shared/harness.mjs` now translates them (`Meta+z`,
  `Meta+ArrowDown`, `Alt+ArrowLeft` ...) on macOS only; Linux and Windows are unchanged. Measured on macOS afterwards: Chromium 16 of 17 specs (was 9),
  `test:next-demo` passes, WebKit 12 of 14, Firefox 11 of 14 (the remaining failures were fixed in 0.2.12 and 0.2.13).
- Tests: the check "PageDown / PageUp walk a block-break document" is skipped on macOS, where the browser's own PageDown only scrolls and does not move the caret.
- Tests: the specs that need `page.pdf` or the Chrome DevTools protocol (`print`, `print-only`, `element-shadow-spike`, two checks in `qa/clipboard-print`, the IME check in `qa/navigation`)
  are now skipped, not failed, when `DDT_BROWSER` is `firefox` or `webkit`.

### Fixed

- Tests: `tests/browser/print.spec.mjs` read its fixtures with `new URL(...).pathname`, which breaks when a parent folder has a space in its name ("My Job" became "My%20Job");
  it now uses `fileURLToPath`.

## 0.2.10 - 2026-12-04

### Added

- Browser tests can run in another engine: `DDT_BROWSER=firefox npm run test:browser` (or `webkit`; first `npx playwright install firefox webkit`).
  Chromium stays the default and the reference. `tests/browser/ruler/ruler.spec.mjs` still runs in Chromium only.
- `.github/workflows/ci.yml` runs lint, typecheck, unit tests, `test:pack` and the browser tests on every push to `main` and every pull request (Node 20 and 22).
- `.github/workflows/release.yml` publishes to npm with trusted publishing (no token) when a tag like `v1.0.0` is pushed. It refuses any 0.x version and any tag that
  does not match `package.json`, so nothing can be released before 1.0.0. The package owner must set up the trusted publisher on npmjs.com first (steps are at the top of the file).
- Tests: a type test for `toolbarOptions` (`@ts-expect-error` on a misspelled key) in the unit tests and in `scripts/pack-test.mjs` (the packed types, all three module resolution modes).

### Changed

- `prepublishOnly` now also runs `npm run test:pack` (lint, typecheck, unit tests, build, then the packed-tarball check), so a package can no longer
  be published without it being installed into empty projects first.
- Types only: the element property `toolbarOptions` is now typed as the toolbar options (`Omit<ToolbarOptions, 'element' | 'editor' | 'onModeChange'>`)
  instead of `Record<string, unknown>`. A misspelled key (`item` instead of `items`) is now a compile error. The element layer does not import the toolbar layer:
  the toolbar adds its type through the global interface `DocsDesignerToolbarRegistry`, and the element reads it as `ElementToolbarOptions` (exported from
  `docs-designer-template/element`). If only `/element` is in your program, the type stays open (`Record<string, unknown>`). Code that passed only valid keys
  needs no change; code that passed unknown keys must remove them.

## 0.2.9 - 2026-12-04

### Added

- The React component has the props `ruler`, `rulerUnit` (`'cm' | 'mm' | 'in' | 'pt'`) and `rulerParts`. The ruler is hidden in view mode (the
  `editable` prop or the toolbar's view / edit switch) and comes back in edit mode. Dragging a handle or pressing an arrow key on it changes the margins and calls
  `onLayoutChange`. Off by default, so nothing changes for existing code.
- Choose which part of the ruler is drawn: `rulerParts="both" | "top" | "side"` (default `both`). On the Web Component it is the attribute `ruler-parts`
  and the property `rulerParts`; changing it while the ruler is on adds or removes only the part that changed.
- In `docs-designer-template` (spec): `RulerParts`, `RULER_PARTS` and `normalizeRulerParts()` (an unknown value means `both`).
- Tests: unit tests for the element and for React (StrictMode single instance, switching parts, view mode, margin keys, no leftovers on unmount)
  and a check in real Chromium (`tests/browser/react.spec.mjs`).

### Changed

- The `/react` entry now includes the ruler code (like it already includes the toolbar), so its bundle is a little larger.
- Docs: `docs/USAGE.md` lists the new attribute and props, and shows how to build your own view / edit button with `mode` / `editable`.

## 0.2.8 - 2026-12-04

### Fixed

- A document whose text carries two marks of the same type (for example two `bold` entries on one text node) made `setValue()` throw,
  and the initial value was loaded in an invalid state. The loader now keeps the first mark of each type, the same way it already drops unknown marks.
- `thaiInputCheck = null` or `undefined` on the element switched the check off, while removing the attribute turned it back to `strict`.
  Now only `false` switches it off; `null` and `undefined` mean the default (`strict`).

### Removed

- The unused dependency `@tiptap/extension-text-align` (the alignment extension is the library's own `ParagraphAlignment`), so
  installing the package no longer downloads it; `THIRD_PARTY_LICENSES.md` was regenerated without it.

### Changed

- Tests: a unit test for each fix; the browser test "undo/redo work across pagination..." waits until the editing surface owns the focus before typing
  (it failed now and then under CPU load).
- Docs: `docs/ARCHITECTURE.md` now describes the page cards (`.ddt-pagecard`) and the real printing rule (`@page` in `src/core/styles.ts`) instead of the old
  "paper strip" and `print.css`; the pin-the-version note in `docs/USAGE.md` no longer names an old version.

## 0.2.7 - 2026-12-04

### Added

- The switch `printOnly` (default `true`): editor option `printOnly`, element attribute `print-only="false"` (property `printOnly`),
  React prop `printOnly`. Turning it off prints the whole web page like before. Changing it at runtime rebuilds the editor from its
  content, like `showPageNumbers`. The CSS (`PRINT_ONLY_CSS`) is part of the base styles.
- With several editors on one page, all those with the switch on are printed, in page order.
- Tests: `tests/browser/print-only.spec.mjs` prints a page with a header, side panel, framed card and footer panel to PDF and checks the
  text; unit tests for the option, the attribute and the React prop.
- Docs: "Printing" in `docs/USAGE.md`, attribute table, React props, troubleshooting row, `docs/ARCHITECTURE.md`, README known limits.

### Fixed

- Printing a web page that contains the editor printed everything on that page (header, side panels, the Save JSON box, the
  toolbar and the ruler) mixed with the pages, so a document of one A4 page came out as a page of unrelated boxes. Now only the A4
  pages print. The editor root is marked `data-ddt-print-only`, and a new `@media print` block hides every element that neither contains nor
  belongs to the editor. The elements that contain the editor lose their padding, margin, border, size limits, clipping and
  position when printing, so the pages start at the corner of the paper and break where they do on screen (a framed card
  around the editor no longer pushes the first page down or clips the later ones).
- Needs `:has()` (Chrome 105, Safari 15.4, Firefox 121); an older browser ignores the rules and prints the whole page as before.

## 0.2.6 - 2026-12-04

Docs and wording only (patch).

### Changed

- Docs: `README.md` now lists the toolbar, the `docs-designer-template/full` entry, the layers including `toolbar`, and a "Known limits" section;
  `docs/USAGE.md` has a toolbar and ruler section, the `toolbar` attribute, the `full` entry, the React `toolbar` / `onModeChange` props and the
  correct page number default (off); the Vue example uses `full`; `docs/ARCHITECTURE.md` and `docs/FONTS.md` cover the toolbar and the opt-in Google Fonts loading.
- The README no longer claims every file is ASCII-only (the Thai input tests and `docs/THAI-INPUT.md` contain Thai example characters).
- The changelog of 0.2.2 / 0.2.3 and one test group name no longer refer to another editor.

### Fixed

- A comment in the published types pointed to a `docs-designer-template/toolbar` entry that does not exist; it now names the real export.

## 0.2.5 - 2026-12-04

### Fixed

- With Vite, webpack, Rollup or esbuild, `import 'docs-designer-template/element'` (the path advised for Vue, Svelte, Angular and Astro)
  bundled nothing, so the `<docs-designer-template>` tag was never defined and no editor appeared. The registration lives in a shared
  chunk that `sideEffects` in `package.json` did not list, so bundlers dropped it. `sideEffects` now covers `dist/element.*`, `dist/full.*`,
  `dist/chunk-*` and the standalone file. Importing only the core (`createDocumentEditor`) still does not pull the web component in.
  Named imports (`import { DocsDesignerTemplateElement } ...`), the standalone script and the React component were not affected.

### Changed

- Tests: `npm run test:pack` now bundles a bare `import 'docs-designer-template/element'` and `'.../full'` with esbuild from the installed tarball and
  checks that the tag registration is in the bundle, and that a core-only import is not.

### Removed

- `demo/next-app/package-lock.json` is removed from the repository: it pinned the checksum of one packed tarball, so `npm install` in the demo failed
  (EINTEGRITY) after every rebuild of the library. The file is already in that folder's `.gitignore`.

## 0.2.4 - 2026-12-03

### Fixed

- Pressing Delete with the caret right before Thai tone marks or vowels that end exactly at an in-paragraph page break removed
  nothing and only moved the caret (for example in a word like "\u0e04\u0e39\u0e48" ending a page). Delete now removes those marks, like
  anywhere else in the text. Delete in every other place is left to the browser.

### Removed

- The browser specs no longer write screenshots: the five images under `tests/browser/ruler/__screens__/` are deleted, and the specs
  and `.gitignore` do not mention a screenshot folder any more.

## 0.2.3 - 2026-12-03

### Added

Thai input sequence check (on by default)
- Typing and pasting now follow the WTT 2.0 input sequence rules: a second tone mark (or above / below vowel) on the same consonant, a
  mark with no consonant to sit on, and similar pairs are refused instead of piling up into a tall column. The same on every
  operating system and keyboard.
- Two modes: `strict` (default; also refuses the "strict reject" pairs such as a following vowel right after a leading vowel) and
  `basic` (only the "reject" pairs). It can be switched off.
- Documents loaded with `setValue` / `value`, undo / redo and edits made through code are never changed.
- Settings: element attribute `thai-input-check="strict|basic|off"` (property `thaiInputCheck`), React prop `thaiInputCheck`, editor
  option `thaiInputCheck`, and the Tiptap extension `ThaiInputCheck` (options `mode`, `typing`, `paste`) for your own setup.
  `createExtensions({ thaiInputCheck })` configures or leaves it out.
- The classes and the rules are plain functions without a DOM: `wttClass`, `wttOp`, `isThaiSequenceAllowed`, `filterThaiSequence`,
  `findThaiSequenceViolations` (types `WttClass`, `WttOp`, `ThaiInputMode`). The standard is written down in `docs/THAI-INPUT.md`,
  which is now part of the npm package.
- Not checked: text a keyboard composes inside the browser before handing it over (some mobile keyboards).

Ruler
- The number 0 now stands at the margin, as in Word. The margin zone counts up towards the paper edge (2 1 | 0 1 2 3 ...) and the
  ticks move with the margin. `buildRulerTicks(length, unit, originMm = 0)` takes the origin; the default 0 gives the old numbering.
- Units: `cm` (default, a tick every mm, a number every cm), `mm` (same ticks, numbers in mm), `in` and the new `pt` (a tick every 6 pt,
  a number every 36 pt). The element takes `ruler-unit="cm|mm|in|pt"` (property `rulerUnit`); the element asked for `mm` in 0.2.2
  and now follows this attribute (default `cm`). New exports `RULER_UNITS`, `normalizeRulerUnit`, `MM_PER_POINT`.
- The margin read-out reads `25.4 mm` on the mm scale and `25.4 mm (72.0 pt)` on the pt scale. An unknown unit becomes `cm`.

### Changed

Ruler
- Back to the 0.2.1 look: blue bar handles, 24 px thick top and side rulers, the 0.2.1 colours and ticks. The 0.2.2 look (green
  triangles, 32 px side ruler with a grey corner block, hairline mm scale) is gone; the value label while dragging, the 0.5 mm snap
  and the side ruler that stays on the page being worked on (0.2.2) stay.

Toolbar
- The bold icon is redrawn with strokes of one even weight and two bowls of almost the same size.
- The font size control shows only the number in pt (and its arrow). The "Aa" icon is gone, so `fontSize` is no longer an icon name
  (`IconName`, `ICON_NAMES`, the `icons` option); the toolbar item `fontSize` and its label are unchanged.

## 0.2.2 - 2026-12-03

Rulers, toolbar and pages were checked one by one against how a desktop word processor behaves. Application-specific features
(template variables, signatures, repeating rows, database-bound features) are out of scope for this library.

### Added

Rulers (`createRuler` and the element)
- New unit `mm`, used by the element: a hairline across the whole ruler every 5 mm, darker and numbered in mm every 10 mm.
  `createRuler` still defaults to `cm`; pass `unit: 'mm'` for the same scale.
- Hovering a margin handle shows its value (as dragging and keyboard focus already did); the value reads `25.4 mm (1.00")` on the mm scale.

Toolbar
- Partly bold / italic / underlined / struck text shows the button as "mixed" (`aria-pressed="mixed"`); a selection with different
  alignments presses no alignment button.
- New option `defaultFontSize` (default 16) and exports `DEFAULT_FONT_SIZES`, `DEFAULT_FONT_SIZE_PT`. The menu offers 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 36 pt.
- Margins menu: Normal, Narrow, Moderate, Wide and Office 2003 with their own top-bottom / left-right values, plus "Custom..." with
  four number fields (5-60 mm). `MarginPreset` takes `marginsMm` (a value for each side) besides `mm`. Line spacing menu: 1, 1.15, 1.5, 2
  and "Custom..." (0.8-3).
- Tooltips show the shortcut ("Bold - Ctrl+B"), the arrow keys, Home and End move between the buttons, buttons are 44 px on touch screens.
- Thai distribute marks the paragraph `lang="th"`; spell checking, auto-correct and auto-capitalise are off unless the new editor option
  `spellcheck: true` is set.

Pages
- New editor option `pageNumberFormat(page, total)` changes the text of the page number. Page numbers are printed too (Chromium: bottom
  right corner of the page margin; browsers without page margin boxes print without numbers).

### Changed

Side ruler
- The vertical ruler beside the paper no longer follows the scroll position. It stays next to the page being worked on: the page you
  last clicked (the position of the click decides, not where the caret lands), or the caret's page after typing or arrow keys.
  Page 1 after a document is loaded; the page is remembered when the ruler is switched off and on, and it never points past the
  last page. (0.2.1 also moved it to the page in view while scrolling.)
- It is 32 px wide (the top ruler stays 24 px) and the top ruler has a grey corner block above it (`--ddt-ruler-thickness-v`).

Rulers
- Margin handles are small green triangles (10 px) instead of blue bars.
- Dragging snaps to 0.5 mm (was 1 mm). Colours of the ruler, margin zones and border were tuned to those of a word processor.

Toolbar
- Bold, italic, underline, strikethrough, clear formatting, alignment, font and font size stay disabled until the person has put the
  caret in the text or selected something (undo, redo, line spacing, margins and the mode switch work from the start).
- Font size: text without a size counts as 16 pt, the control always shows a number ("Mixed sizes" when the selection holds several);
  choosing 16 pt removes the size again instead of storing it, so the separate "Default" entry is gone.

Pages
- Gap between pages is 1 cm (was 24 px); every page is a white sheet with a soft shadow on a light blue-grey workspace (`#f3f6fb`).
- Text stops 3 mm above the bottom margin (like a word processor), so the last line of a page may move to the next page earlier than before.
- Page numbers are off by default (`showPageNumbers` / the `show-page-numbers` attribute turn them on), sit at the bottom right in
  10 pt and read `n / N`.

## 0.2.1 - 2026-12-03

### Added

- Toolbar item `clearFormat` (label "Clear formatting", icon `clearFormat`): removes bold, italic, underline, strikethrough,
  font family, font size and colour from the selection. It is part of the default toolbar, right after strikethrough, and can be
  moved, removed or relabelled like any other item. The icon is a solid T with a bold cross.
- The ruler of `<docs-designer-template ruler>` now has the vertical part too: a ruler as tall as one page stands left of the paper
  and scrolls with it. It sits beside the page in focus (the page of the caret after a click or typing, the page that fills most
  of the window after scrolling; page 1 when a document is loaded; the scrolling part was removed in 0.2.2) and its top and bottom handles change the page margins.
  It is hidden in view mode and in print, like the horizontal ruler.

### Changed

- Demo: uses the standard `clearFormat` button (the custom button of 0.2.0 is gone) and still adds one font group of its own.
- Versioning rule from now on: every agreed change bumps the version (semver) and gets an entry here.

## 0.2.0 - 2026-12-03

### Added

- A `toolbar` layer (`src/toolbar/`): bold, italic, underline, strikethrough, align left / center / right / Thai distribute,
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
- Entry `docs-designer-template/full` (element with toolbar and ruler registered). The standalone browser bundle now includes the toolbar.

### Changed

- Non-breaking: without the `toolbar` attribute nothing changes.

## 0.1.0 - 2026-12-03

First feature-complete build.

### Added

- License: MIT (see `docs/LICENSE-EXPLAINED.md`). Third-party notices in `THIRD_PARTY_LICENSES.md`.
- M1: Word-like extensions (alignment, font size, tab stops, indents), document JSON `doc@1` with pass-through of unknown nodes.
- M2: A4 pagination in one editor (widow/orphan, keep-with-next, tables by row, lists), print parity with the screen.
- M3: horizontal/vertical ruler with draggable margins (mouse, touch, keyboard).
- M4: `<docs-designer-template>` Web Component, React adapter, single-file browser bundle, demos (HTML, Next.js, PHP, Go).

### Fixed

- M5: independent review fixes: empty text nodes no longer wipe a document, `setValue` is not undoable and a rejected
  document leaves the current one untouched, pagination re-runs when a hidden editor becomes visible, a ruler registered
  after the element still appears, `layout` before `value` attribute keeps document margins, pasted HTML can no longer smuggle
  raw JSON, `size` validation no longer accepts prototype keys, typed event `detail`, ArrowUp/ArrowDown/PageUp/PageDown
  work across in-paragraph page breaks, pagination is correct under CSS `zoom` / `transform: scale`.
  Known limits: see `docs/journal/M5-review-and-hardening.md`.

## 0.0.0 - 2026-12-03

M0 skeleton.

### Added

- TypeScript project: tsup (ESM + CJS + `.d.ts`), Vitest, ESLint with layer-boundary and no-cycle rules.
- `spec/units`: `mmToPx`, `pxToMm`, `PAGE_SIZES_MM`, `PX_PER_MM`.
- `npm run test:pack` consumer check (ESM, CJS, types) and a Next.js demo that installs from the tarball.

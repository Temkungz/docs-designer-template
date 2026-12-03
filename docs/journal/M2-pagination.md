# M2 - A4 pagination like Word (a beginner's notebook)

## Goal
Type a long text on an A4 page and have it flow onto the next page by itself, like Word, and when printing, the page breaks must be exactly where they are on screen.

## The big decision: ONE editor instead of one editor per page
A common design splits the document into pieces and keeps a mirrored editor per page. It is very complex (thousands of lines), and typing across pages or selecting text across pages is hard.
We chose a simpler way: **one long continuous editor, with "empty spacer boxes" inserted where a page is full.**

Advantage: typing, selecting, undo, copy/paste and IME input (for example Thai) all stay native browser behavior, so nothing gets in the way.
Trade-off: line positions must be measured in a real browser, so pagination only works in the frontend (which matches the scope of the library).

## How it works (5 steps)
1. The paper background is CSS that repeats "a white sheet of A4 height + a grey gap".
2. On every change the plugin **first removes the old spacer boxes**, then measures the natural position of every line (`measureDocument`).
3. The pure function `computePageBreaks` (in `src/spec/pagination.ts`, which never touches the DOM, so it is testable in Node) walks line by line: a line that does not fit in the page moves to the next page.
   - **widow/orphan**: a single line is never left alone at the top or bottom of a page.
   - **keep with next**: a heading is never left alone at the bottom of a page.
   - A table may only break between rows; a list may break between items or inside an item's text.
4. A "spacer" (a ProseMirror widget decoration) is inserted before the first line of the next page, tall enough that the line lands exactly at the top of the next page's content area. The spacer is **not part of the document**, so it is never saved in the JSON.
5. **Measure again and adjust (closed loop)**: the estimated line positions drift by about 1 px per page (it accumulates), so the real position of each spacer is measured and its height is corrected to be exact. This bug was found by a real test and fixed.

## Printing
`print.css` turns the spacer into `break-after: page` and the editor padding into the `@page` margin. The test `tests/browser/print.spec.mjs` generates a PDF and compares **the page count and the first 10 characters of every page** (extracted with `pdftotext`) with what is on screen.

## Known limits
- (Fixed) At first the spacer was a block, so the last line before a mid-paragraph page break in a `text-align: justify` paragraph was not stretched. It became an inline box 100% wide (with a zero-width space in front so the line can break), so the paragraph stays one block; when printing it is turned into a zero-height block + `break-after: page`. A test confirms this (it uses text with spaces, because browsers only stretch spaces; Thai text without spaces is not stretched anyway).
- An image or object taller than one page overflows across the page (it is not cut in the middle).
- Glyph widths depend on the font. If machines have different fonts, the page breaks differ (see `docs/FONTS.md`).
- While the user is typing with an IME (a composition in progress), pagination waits until the composition ends, so typing is not disturbed.

## How to check it yourself
```bash
npm test                                   # tests of the page-break function (Node)
node tests/browser/paginate.spec.mjs       # pagination in a real browser
node tests/browser/editing.spec.mjs        # real Thai typing, undo, tables, lists, headings
node tests/browser/print.spec.mjs          # the PDF matches the screen
node tests/browser/fixtures.spec.mjs       # all 10 fixtures + golden page counts (depend on the machine's fonts)
```

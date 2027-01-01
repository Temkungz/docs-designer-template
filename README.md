# docs-designer-template

Word-like page layout (A4 and other sizes), pagination and ruler for browser-based document editors.
Frontend only, framework agnostic (a Tiptap-core engine with thin adapters).

> Status: the editor, pagination, the margin ruler (top and side), a formatting toolbar, the Thai input check, the
> `<docs-designer-template>` Web Component, the React and Vue adapters and a single-file browser bundle are in place.
> See `CHANGELOG.md` and [docs/journal/](https://github.com/Temkungz/docs-designer-template/blob/main/docs/journal).

## Scope

In: paper/page layout, pagination, ruler, Word-like typing and document formatting.

Out (belongs to the host application, never to this library): template variables and data binding,
anything tied to a database, an API or a backend, and application specific content or business rules.

## Features

What the editor can do, where each feature comes from (this library or Tiptap), which ones have a toolbar button and how to use the others (shortcut, typing rule, command):
**[docs/FEATURES.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/FEATURES.md)**.

## Install

```bash
npm install docs-designer-template
```

Entry points (all but `standalone` have ESM, CJS and TypeScript types; `standalone` is a plain script file):

| Import | What |
| --- | --- |
| `docs-designer-template` | `createDocumentEditor`, page/units helpers, `createRuler`, `createToolbar`, Thai input check, document JSON helpers |
| `docs-designer-template/element` | the `<docs-designer-template>` Web Component (registers itself on import). The `ruler` and `toolbar` attributes need `registerRuler` / `registerToolbar` (see docs/USAGE.md) |
| `docs-designer-template/full` | the same Web Component with the ruler and the toolbar already registered: `import 'docs-designer-template/full'` and both attributes work |
| `docs-designer-template/react` | `<DocsDesigner />` with an optional `toolbar` prop (React >= 18, optional peer dependency) |
| `docs-designer-template/vue` | the same for Vue: `<DocsDesigner />` with `v-model:value` (Vue >= 3.3, optional peer dependency) |
| `docs-designer-template/standalone` | one `<script>` file (element + ruler + toolbar) for plain HTML / PHP / Go templates (also on unpkg / jsDelivr) |

## Use

Plain HTML, no bundler:

```html
<docs-designer-template id="editor" toolbar ruler></docs-designer-template>
<!-- the file is node_modules/docs-designer-template/dist/standalone/docs-designer-template.global.js
     (copy it next to your page), or use the unpkg / jsDelivr URL of that path -->
<script src="./docs-designer-template.global.js"></script>
<script>
  const editor = document.getElementById('editor')
  editor.value = savedJson // an object (or a JSON string in the `value` attribute); null = empty document
  editor.addEventListener('change', (e) => save(e.detail)) // detail = the whole document JSON
</script>
```

React / Next.js (load it with `next/dynamic` and `ssr: false` in a client component, see [docs/USAGE.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/USAGE.md)):

```tsx
import { DocsDesigner } from 'docs-designer-template/react'

<DocsDesigner value={doc} onChange={setDoc} onPagesChange={setPages} />
```

Everything in the toolbar can be changed or replaced (items, fonts, icons, labels, sizes, margin presets), see the toolbar section of [docs/USAGE.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/USAGE.md).

The text on the paper does not take the styles of your web page (since 0.32.7): a `text-align` on `body` or a rule for plain `p` or `h1` changes neither the screen nor the PDF. To style the paper, name the editor in the rule, for example `.ddt-host .ProseMirror h1 { letter-spacing: 1px }`.

Thai typing: repeated or stacked tone marks and vowels are refused by default (WTT 2.0 input sequence check, switchable): **[docs/THAI-INPUT.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/THAI-INPUT.md)**.

Vue (also Nuxt, in the browser only):

```vue
<script setup lang="ts">
import { DocsDesigner } from 'docs-designer-template/vue'
</script>

<template>
  <DocsDesigner v-model:value="doc" toolbar ruler @pages-change="setPages" />
</template>
```

Vue, PHP, Go templates, saving to a backend (it only stores a JSON string): **[docs/USAGE.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/USAGE.md)** (copy-paste snippets; also shipped inside the npm package).
Runnable demos are in [demo/](https://github.com/Temkungz/docs-designer-template/blob/main/demo) (`npm run demo:html` for the main page and `/bare.html`, `npm run demo:php`, `npm run demo:go`, and `demo/next-app`); the list of what each one shows is in [demo/README.md](https://github.com/Temkungz/docs-designer-template/blob/main/demo/README.md).

## Layers

`spec` < `core` < `ruler` < `toolbar` < `element` < `react`, `vue`. A layer may import only from layers below it (`react` and `vue` not from each other)
(enforced by ESLint, together with `import-x/no-cycle`).

| Folder | Purpose |
| --- | --- |
| `src/spec` | No DOM: units, page sizes, margins, ruler math, pagination algorithm, schema |
| `src/core` | Editor factory, extensions, measure + paginate, paper rendering |
| `src/ruler` | Vanilla ruler |
| `src/toolbar` | Vanilla formatting toolbar (items, fonts, icons and labels are options) |
| `src/element` | Web Component |
| `src/react` | Thin React adapter |
| `src/vue` | Thin Vue adapter over the Web Component |

## Develop

```bash
npm install
npm run lint && npm run typecheck && npm test
npm run build            # dist/ (ESM, CJS, d.ts) + dist/standalone/docs-designer-template.global.js
npm run test:pack        # pack, install the tarball in empty projects: ESM/CJS/types/React 18+19/Vue 3.3 and latest/standalone in Chromium
npm run test:browser     # every tests/browser/*.spec.mjs in headless Chromium (DDT_BROWSER=firefox|webkit for another engine)
npm run test:all         # all of the above (CI runs the same on every pull request and on pushes to `main` and `feature/**`; `prepublishOnly` runs everything except the browser tests)
npm run test:next-demo   # pack, install into demo/next-app, `next build`, drive it in Chromium (slow, needs network)
npm run demo:html        # http://localhost:5173 (main demo, /bare.html)
npm run demo:php         # http://localhost:8080 (needs PHP 8+)
npm run demo:go          # http://localhost:8081 (needs Go 1.21+)
```

Rules: tests before "done"; keep the public API small; the Next.js demo consumes only the packed tarball.

## Browser support

| Platform | Automated tests passed | Tried by hand |
| --- | --- | --- |
| Chrome and Edge (Chromium) on Linux, macOS, Windows | Playwright Chromium on macOS and, in CI, on Linux and Windows, printing included. Microsoft Edge itself: version 159 on Linux only (all browser tests with 0.32.1; the print tests with 0.32.3), not yet on macOS or Windows | Chrome on macOS: no problems found, printing with a header and footer included (Chrome 159, 0.32.2); Edge: not yet |
| Safari on macOS | Playwright WebKit (not the Safari app itself) on macOS (also in CI) | Safari app with the Thai keyboard: no problems found. Printing with a header and footer on macOS 27.0.1 (0.32.2): every sheet and all the text, with one spacing flaw in a merged table cell (see Known limits) |
| Firefox on Linux, macOS, Windows | Playwright Firefox in CI on Linux, macOS and Windows (printing is not part of these tests). Printing was checked outside the CI with Firefox 162 on Linux (0.32.2; page ends between two rows of a table again for 0.32.6; tables with a row or a merged cell cut between two pages again for 0.32.7) | not yet |
| Safari on iPhone and iPad, Chrome on Android | phone emulation only (screen size and touch, no phone keyboard) | not yet |

The CI workflow (`.github/workflows/ci.yml`) covers these three engines on all three systems. The results above are from its ninth run (version 0.17.2, 15 December 2026): all 11 jobs passed. In its first attempt GitHub found no macOS machine for the Firefox job (the job never started, which is not a test result), so that job was run again and passed. Runs five to eight, with versions 0.16.4 to 0.17.1, had failed on Firefox and the Windows page layout; the fixes are listed in the [changelog](CHANGELOG.md).

The target is the latest stable version of each browser. Internet Explorer and older browsers are not supported. A real Windows machine and real phones have not been tried by hand yet, so treat them as untested until that is written here.

## Known limits

- The caret is kept clear of the toolbar that stays at the top (since 0.33.7) by the Web Component and the Vue component. Not covered: a toolbar taller than the visible part of the screen (a small phone with its keyboard open); the key End on a wrapped line under the toolbar (the next line is brought out); a sticky toolbar of your own with the React component or `createToolbar()`. On a phone, a double tap on a header or footer just below the toolbar can open it without the keyboard focus (seen in Chrome's phone emulation).
- One paper size for the whole document (A4 by default; A5, A3, Letter, Legal or a custom size of 100 to 600 mm, portrait or landscape). Which paper a print comes out on is decided by the browser and the printer, see the next point. In Safari, with A4 landscape set in the dialog it printed an A4 landscape document with one sheet for each page on screen. On a larger paper (an A5 document left on A4) the document keeps its own width since 0.32.4: the lines break as on screen and each page stands on its own sheet at the top left, which Safari draws about 7 % larger. On a paper much narrower than the document (A4 landscape on A5) Safari cuts off the right side. A5 and custom sizes on a paper of the same size are checked in Chromium only, and the print dialog of Firefox has not been tried. A change of paper, orientation, margins or line spacing from the toolbar or the ruler can be undone with Ctrl/Cmd+Z (since 0.22.2; the option `layoutHistory: false` / `layout-history="false"` turns that off).
- **Choosing the paper when printing.** No web page can set the paper of a real printer, in any browser.
  - Save as PDF: Chrome and Firefox make the PDF in the document's size and orientation (Chrome tried on macOS with an A5 document, Firefox on Linux). Safari does not: set Paper Size and Orientation in the print dialog to match the document (Safari 27.0.1 sets neither from the document).
  - A real printer: the dialog starts on the paper the printer is set to by default, whatever the document says, and Chrome also remembers the paper chosen last. Choose the document's size in the dialog, or add a second printer entry in the operating system with that size as its default paper and print to that one (the second entry was tried with simulated printers on Linux only).
  - Chrome on macOS: "Open PDF in Preview" and "Print using system dialog" did not use the document's size when tried, while "Save as PDF" made a true A5 file.
- A table row that crosses the end of a page is split over pages, as Word and Google Docs do (since 0.17.6; before, only a row taller than one page was); a table can repeat its header row at the top of every page it continues on (since 0.22.0: switch "Repeat header row on every page" on in the table menu, per table; off by default; the option `tableRepeatHeader: false` hides the entry, `tableSize.repeatHeader` starts new tables with it on, `repeatTableHeaders: false` / `repeat-table-headers="false"` never draws a copy, and `--ddt-repeat-header-tint` and `--ddt-repeat-header-opacity` style it; the copy is also drawn over the part of a row that is itself cut by a page break (since 0.22.1; not for rows tied by a merged cell that spans rows, nor for a row with a table in one of its cells), a table inside a cell does not repeat its header as in Word, and a header of half a page or more is not repeated). Rows tied together by a merged cell that spans rows are split too: the merged cell and the cells beside it run over the pages together, and the rows are held at their height on screen. A table can be made in a cell from the table menu (since 0.19.0; the option `tableMaxDepth` sets how many tables may stand in each other, 2 by default), and since 0.20.0 the menu has a grid to choose its rows and columns by hovering or dragging (a fixed 8 × 8 grid since 0.21.0, option `tablePicker`); "Insert table..." under it opens fields for a bigger table, up to 20 × 20 by default (option `tableMaxSize`). Since 0.21.0 the font size is a box you can type a size into (1 to 72 by default, option `fontSizeRange`) next to the list of sizes (5 to 72, option `fontSizes`). A table inside a cell is cut between its own rows where a page ends (since 0.17.11, as Word does). A row of such a table that is too tall for any page is split over the pages like a row of the outer table, at any depth (since 0.33.2; before, it ran through the page margins and the line at the page end was cut in half); the header row of a nested table is not repeated, as in Word. Tables take the width they are given and their columns share it, so a table of many columns in a narrow cell shrinks to the cell as in Word (since 0.20.1; before, 13 or more columns in a cell of a two-column table ran into the next cell). The tests check the borders of a split row in print in Chromium only; real prints from Safari (macOS 27.0.1) and Chrome 159 on macOS were also looked at (0.32.2).
- Several editors with **different paper sizes or page margins** on one web page: Chrome and Edge print each with its own. The WebKit engine of Safari prints all of them with the page margins of the last editor and on the paper chosen in the print dialog, so give them the same if your users print from Safari (only the top and bottom margins are each editor's own there while one of them prints a header or footer, since 0.32.1). Firefox 162 on Linux starts a new sheet for each editor but gives all of them the same paper size (tried with A4 and A5), so give them the same there too.
- Printed page numbers: Chrome and Edge print them into the margin and number each editor's pages on their own (with `printOnly: false` they count the whole print job). Safari and Firefox have no page margin boxes, so since 0.26.0 the library draws the number into the document just before printing, 15 mm above the bottom edge like on screen (the same in Chrome and Edge; 10 mm before 0.27.0; change it with the CSS variable `--ddt-page-number-bottom`), and lowers the bottom margin of the page to 5 mm there so the number stays on its sheet (since 0.26.3; checked in Safari 27 on macOS with A4 and, since 0.32.2, in Firefox 162 on Linux; before 0.32.2 Firefox printed blank sheets around the document and put the number, the header and the footer in the wrong place from the second sheet on). With the numbers on, the text leaves room for the number at the foot of every page (since 0.27.0): a bottom margin too small for it makes the pages break a little earlier, on screen and in print, and the margins you set are kept (`pageNumberReserve: false` turns this off); a distance lower than 14 mm is printed at 14 mm in Safari and Firefox. In the several-editor case the total is the page count on screen, so a block that runs past its page and prints on an extra sheet can show a number above the total.
- Header and footer (since 0.29.0) are shown on screen and (since 0.30.0) edited on the page like in Word: double click in the header or footer area of a page, or use the toolbar menu "Header & footer"; the text of every page keeps clear of them, and the footer stands at least 24 mm above the bottom edge. A document can also hold them in the JSON (`headerFooter`, `setHeaderFooter()`). Opening one opens both (the caret goes to the side you clicked, one click in the other moves it), every page shows the line and the tab of both, the lines run from one paper edge to the other (`--ddt-hf-rule`, `--ddt-hf-rule-style`, `--ddt-hf-rule-width` set their look), and everything typed is one undo step. They are **printed** (since 0.32.0): every sheet gets its own header and footer where the screen draws them, with the right page number and page count; the dashed lines, the tabs and the dimming of the open mode never reach the paper. Safari 27.0.1 printed every page 6.7 % too large when nothing on it was as wide as the text area (it lays pages out at 90 px per inch); since 0.32.0 the printed page is always at least as wide as the text area, so the size is right. No lists, tables, tab stops or images in them. A footer with content replaces the page number of the old kind; the page number switch is an entry of the "Header & footer" menu (it puts the page number field into the footer when there is one), and the separate button is back with the item `pageNumbers`. Images, odd and even pages and sections are not part of the first version.
- The print preview of Safari 27.0.1 (Cmd+P) does not match the PDF it saves. Seen on macOS with the demo page: the PDF is right (A4, the first line of text at 25.4 mm, the page numbers at the same height on every sheet, the lines of a table whole), but the preview, on first open, draws the text about 0.84 times its size and starts the first line at about 63 mm instead of 25.4 mm, and the content moves again when "Print headers and footers" is ticked. A plain test page without this library, with the same `@page` margins, is drawn in the wrong place too. Measured with a test tool on the same WebKit, the cause is a bug of Safari 27.0.1: the preview places the pages with the top and bottom margins of the printer instead of the `@page` margins. Apple has fixed it: in Safari Technology Preview 259 the preview matches the PDF (checked with the demo, with "Print headers and footers" ticked and unticked; the page numbers stand on the right sheets and clear of Safari's own footer). When the fix reaches regular Safari is not known. The library does not work around it: leaving the bottom margin out of `@page` would put the preview right, but it makes the sheets of Safari shorter by the foot of the printer, and a document with a small bottom margin then prints extra sheets, which is worse than a wrong preview. Why the text is drawn smaller on first open is only partly explained. Printing a real sheet from Safari has not been compared with the PDF yet, so what comes out on paper is not known. Until then, save a PDF to check what will be printed.
- In a real print from Safari on macOS 27.0.1 (0.32.2), the first line of one vertically merged table cell stood about 3 mm further from its second line than in the same print from Chrome. No text or line of the table was lost. 0.32.3 fixed this for a document with a header or footer; whether a document without them shows it has not been checked.
- A line of text taller than the space between the page margins (for example 400 pt text on A5) is limited to that space (since 0.18.0, `tallLineOverflow: 'clip'`, the default): the text after it starts on the next page, and what its glyphs and its caret draw beyond the edge of the paper is cut off (the caret of such a font is as tall as the font, taller than a small page, so the library hides the browser's caret and draws its own, cut at the paper edge of its page, since 0.18.4; the CSS variable `--ddt-caret-width` sets its width). `tallLineOverflow: 'visible'` (attribute `tall-line-overflow="visible"`) keeps the full height of the line and lets it run over the margin, the gap between two pages and the next page. On a very small page (for example a 100 mm square with 400 pt text) the line can still be a few tens of pixels taller than the space between the margins, because the small text of the paragraph sits below the large text; the next paragraph still starts on a page top. Printing a limited line is checked by the screen-versus-PDF page count test only for ordinary text, not for this case.
- Printing outputs only the editor's pages (`printOnly`, on by default); this needs the CSS selector `:has()` (Chrome 105, Safari 15.4, Firefox 121+), older browsers print the whole web page.
- Long documents: typing stays quick (since 0.33.0), but opening a document, a new value, a change of paper, margins, line spacing or width, and a very large paste still measure every page and take longer the longer the document is. While the pages further down are brought up to date in the background, the page count can lag for a moment. See "Long documents" in [docs/USAGE.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/USAGE.md).
- Printed page counts match the screen in the automated test (headless Chromium) and in one real Print to PDF on macOS. Check a print of your own documents in your target browsers;
  page breaks also depend on the fonts of the machine, see [docs/FONTS.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/FONTS.md).
- The browser tests can run in Chromium, Firefox and WebKit (`DDT_BROWSER`), see Browser support above. Not tested by hand: a real Thai input method on a phone or on Windows.
- Text composed by an input method inside the browser is not checked by the Thai input check.
- Spell checking is the browser's own and has no toolbar button (`spellcheck` option, off by default). Chrome underlines no misspelled word, English ones included, in a paragraph that contains Thai text (seen in Chrome-based browsers on macOS, also in a plain editable box without this library). To be looked at after 1.0.0.
- Keyboard shortcuts are tested with real key presses in Chromium (as a Windows page and as a Mac page), on macOS and, in CI, on Linux and Windows. A browser can keep a few combinations for itself (Ctrl+Shift+J opens the developer tools in Chrome on Windows), which a page cannot take.

## Fonts and test data

The library does not bundle any font, see [docs/FONTS.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/FONTS.md).
The test fixtures contain Thai-script sample text (a complex script without spaces between words) to exercise
line breaking, justification and combining marks. The fixtures store it as `\uXXXX` escapes; the Thai input tests and
[docs/THAI-INPUT.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/THAI-INPUT.md) write Thai characters directly as examples.
All other text in the repository is English.

## License

[MIT](https://github.com/Temkungz/docs-designer-template/blob/main/LICENSE). Notices for the bundled third-party packages are in `THIRD_PARTY_LICENSES.md`.
See also [docs/LICENSE-EXPLAINED.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/LICENSE-EXPLAINED.md).

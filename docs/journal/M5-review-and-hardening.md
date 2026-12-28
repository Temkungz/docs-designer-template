# M5 - Independent review and polishing (review & hardening)

> Status when M5 was written (version 0.1.0; later versions have more tests and specs): done. `npm run test:all` passes (lint, typecheck, 223 unit tests, build, package check, 14 scripts in a real browser)
> and `npm run test:next-demo` passes (install from the tarball into a Next.js app, build, and open it in Chromium).

## 1. Why M5 exists

M0-M4 were written by one group, who "cannot see their own blind spots". So M5 used **3 reviewers who had never seen the code**, each working from a different angle.
The defects they could prove were fixed, together with tests so they cannot come back.

| Reviewer | What they did | Outcome |
| --- | --- | --- |
| A: code review | read all of `src/`, looked for real bugs, wrote scripts to prove them | found 10 issues (below) |
| B: install like a new user | `npm pack`, installed into 3 empty projects, followed README/USAGE literally, checked licenses | the docs and the package had several holes |
| C: try to break it (QA) | paste / delete / move the caret / undo / zoom / print a PDF in a real browser, 5 scripts | found the caret jumping across pages + wrong zoom behavior |

## 2. Found and fixed (by severity)

| # | Symptom | Cause | Fixed in | Test that prevents a repeat |
| --- | --- | --- | --- | --- |
| 1 | Pressing Down/Up/PageDown at a page break **in the middle of a paragraph** sent the caret to the end/start of the document | The line of the "page spacer" has no caret position, so the browser fell back to the document edge | `src/core/caret-nav.ts` intercepts the keys only while the caret is next to a spacer and computes the next position itself; other cases are left to the browser | `tests/browser/qa/navigation.spec.mjs` |
| 2 | An empty text node (`{"type":"text","text":""}`) made **the whole document become a blank page**, and autosave overwrote the original | ProseMirror does not accept empty text nodes and threw the whole document away | `src/spec/document-io.ts` drops empty text when normalizing; a `setValue` with an invalid document **leaves the current document untouched** and throws with the reason | `tests/unit/m5-regressions.test.ts` |
| 3 | A document created inside a hidden tab/modal never paginated, even after it was shown | Heights cannot be measured while `display:none`, and nobody asked for a new measurement | A `ResizeObserver` in `pagination-plugin.ts` measures again when the width changes from 0 | `tests/browser/regressions.spec.mjs` (switching the fix off makes the test fail, so the test really catches it) |
| 4 | `setValue(doc)` followed by Ctrl+Z turned the loaded document into a blank page | Loading a document was counted as an undoable "edit" | `src/core/editor.ts` loads with `addToHistory:false` | unit + browser |
| 5 | With the `ruler` attribute and the standalone file loaded by a `<script>` placed after the tag, the ruler did not show | `registerRuler` ran after the element was created and nobody told the element | `registerRuler` notifies living elements to check again (`src/element/ruler-hook.ts`) | unit + browser |
| 6 | Zoom / `transform: scale` produced a wrong page count and spacer positions (5 pages became 7) | Browser coordinates are scaled but the paper size is not | Divide by the measured scale (`measure.ts`, `pagination-plugin.ts`) and ignore the rounding error of `offsetWidth` | `qa/undo-layout.spec.mjs` |
| 7 | `<docs-designer-template layout='..' value='..'>`: when `layout` came before `value`, the document's page margins were overwritten by defaults | A fully defaulted layout was stored first | Only what the user set is stored (`element.ts`) | unit |
| 8 | Pasting HTML from an external site could embed arbitrary JSON into the document through `data-raw` | The source was not checked | `data-raw` is only accepted from HTML that this editor created itself in the same page (a per-session token) | unit |
| 9 | `size:"toString"` passed validation and broke the editor; a margin of `null` was counted as 0 | `in` was used to check the key (which matches the prototype) and `Number(null)=0` | `Object.hasOwn`; null/'' fall back to the defaults (`layout.ts`) | unit |
| 10 | Toggling `showPageNumbers` in React lost typed text if the `value` prop was not updated | The old prop was used before the current copy | The order was swapped (`react/docs-designer.ts`) | - |

Package and docs: added `THIRD_PARTY_LICENSES.md` (the standalone file bundles Tiptap/ProseMirror, so their license notices must ship) and a banner in the bundle,
added `docs/USAGE.md` and `docs/FONTS.md` to the package (the README refers to them), set the version to 0.1.0, added a typed `addEventListener` with `detail`,
renamed test names that used vocabulary of another application, added a note about pnpm for `toggleBold`,
and fixed a statement that overpromised "unknown data is never lost" (in fact unknown nodes are kept, while unknown marks/attributes are dropped).

## 3. Limits that remain (honest with users)

| Limit | Effect | Note |
| --- | --- | --- |
| A table row that crosses the end of a page | Split over pages wherever the page ends since 0.17.6 (0.17.0 to 0.17.5: only when taller than a page); rows tied by a merged cell are split too; a table inside a cell is cut between its rows since 0.17.11, and a nested row too tall for any page is split at any depth since 0.33.2. Still not split: one picture taller than the page (a line of text is limited to the page since 0.18.0) | Word splits merged rows and nested tables too (checked by hand in Word on a Mac, 16 Dec); Google Docs behaviour was not checked |
| A mark the editor does not have (a `link` from another system) | Removed and reported when M5 was written; kept on its text and saved again unchanged since 0.23.0 (`keepUnknownMarks`) | `false` brings the removal back. Unknown attributes on known nodes and unknown keys next to `version`/`layout`/`content` are still not kept |
| Keys next to `version` / `layout` / `content` in the document JSON | Not kept when M5 was written; kept and given back since 0.24.0 (`keepExtraKeys`) | `false` brings the old behaviour back. Unknown attributes on known nodes are still not kept |
| Very large text (>= 150pt; the API allows up to 400pt) | The spacer position can be wrong | Fixed in 0.16.5. A single line taller than the space between the margins is limited to that space and the part beyond the paper is cut off since 0.18.0 (`tallLineOverflow`); on a very small page it can still be a few tens of pixels taller (README, Known limits) |
| The hidden character U+200B | Removed in 0.2.19: the page break no longer holds a hidden character | The printed PDF, the `getSelection()` string and copy/paste are clean |
| Browsers | When M5 was written only Chromium was tested. Since 0.2.12 the browser specs also run in Firefox and WebKit on a Mac, and since 0.2.21 CI runs them on Linux, Windows and macOS (run 9, version 0.17.2: all 11 jobs passed) | A real Windows machine and real phones have not been tried by hand |
| Paper size | A4 only when M5 was written. A5, A3, Letter, Legal and a custom size, portrait or landscape, since 0.15.0 | One size for the whole document; printing other sizes is checked in Chromium only |
| Performance of a 300-page document | Typing one character takes about 250 ms | Documents of 12-90 pages take 10-80 ms, measured with `npm run test:perf` |
| Fonts | No font is shipped with the library | The page count depends on the fonts of the machine, see `docs/FONTS.md` |
| IME (input methods with a candidate box) | Simulated with CDP and passing, but not tried with a real IME on a real person's machine | Try on macOS/Windows before relying on it |

## 4. How to run everything yourself

```bash
npm install
npm run test:all        # lint + types + unit + build + package check + all browser specs (about 5-8 minutes)
npm run test:next-demo  # install from the tarball into a Next.js app and build it (needs network)
npm run test:perf       # measure the speed of a 300-page document (about 2 minutes)
```

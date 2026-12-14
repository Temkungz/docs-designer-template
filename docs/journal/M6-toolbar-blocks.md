# M6 - Toolbar buttons for every block, and a demo that shows them (version 0.3.0)

> Status: done. `npm run lint`, `npm run typecheck`, `npm test`, the package check and the browser specs pass.

## 1. Goal

By 0.2.x the editor could already do much more than the toolbar showed: headings, lists, block quote, horizontal line, text colour, paragraph indent, inline code and tables all worked
(they come from Tiptap's StarterKit and from our own extensions), but a developer had to build every button by hand, and the main demo did not show any of them.
A person who downloaded the demo could not see that these features exist. The rule that came out of it: **everything the library can do must be visible in the main demo.**

## 2. What was added

| Part | What | Where |
| --- | --- | --- |
| Toolbar items | `heading` (menu: Paragraph, Heading 1-6), `textColor` (menu of colours, `colors` option), `code`, `bulletList`, `orderedList`, `indentDecrease`, `indentIncrease`, `blockquote`, `horizontalRule`, `pageNumbers` (on / off switch for the page numbers, see below), `spellcheck` (on / off switch for the browser's spell checking, see below), `table` (menu: insert 3 x 3, add / delete row and column, merge, split, header row, delete table) | `src/toolbar/create-toolbar.ts`, `types.ts` |
| Icons | nine new built-in icons; the colour icon draws a bar in the colour at the caret (`--ddt-tb-color`) | `src/toolbar/icons.ts`, `css.ts` |
| Defaults | all of them are in `DEFAULT_TOOLBAR_ITEMS`; `items` still picks and orders them | `src/toolbar/types.ts` |
| Demo | the sample document has headings, coloured text, inline code, both lists, a quote, a line, an indented paragraph and a table (two pages at the time; 0.17.0 added a table row longer than a page); page numbers are on; the "Try it" panel explains the new buttons | `demo/html/index.html` |
| Tests | unit tests for every new control; the demo spec clicks them in a real browser | `tests/unit/toolbar.test.ts`, `tests/browser/element-demo.spec.mjs` |
| Docs | `docs/FEATURES.md` (Button and Demo columns, Tables), `docs/USAGE.md` section 10, `demo/README.md` | |

## 3. Decisions

- In a list, the two indent buttons sink / lift the list item (the same as Tab / Shift+Tab); outside a list they change the paragraph's left indent by one step (12.7 mm).
- The table menu greys out what does not apply (for example "Delete table" outside a table).
- Colours are plain CSS colours that `normalizeColor` accepts; "Default" removes the colour instead of storing black.
- Page numbers button: the numbers were fixed when the editor was created (the element rebuilt the whole editor to change them). The editor now has `getShowPageNumbers()` / `setShowPageNumbers()` and the option `onShowPageNumbersChange`, so the toolbar button flips the numbers without a rebuild (pagination and the print rule are updated; the page count does not change). The element keeps its `show-page-numbers` attribute and `showPageNumbers` property in step both ways and no longer rebuilds the editor for it; the React ref has the same two methods, and a rebuild caused by another prop keeps the choice made at run time. The button is not disabled in view mode, because it does not edit the document.
- Spell check button: built the same way. The editor has `getSpellcheck()` / `setSpellcheck()` and the option `onSpellcheckChange`; switching writes the `spellcheck` (and `autocorrect` / `autocapitalize`) attributes of the editable area through Tiptap's `setOptions`, no rebuild. The element has the attribute `spell-check` and the property `spellCheck` (not `spellcheck`, which is a native HTML attribute) and keeps them in step with the button; the React component has the prop `spellcheck` (applied at run time) and the same two ref methods. Default stays off. **The checking itself is done by the browser**, not by this library: how accurate it is depends on the browser and its language dictionaries, and Thai words may not be checked (many browsers have no Thai dictionary). The button does not make the editor check spelling by itself.
- Not added: a custom colour picker, a choice of table size, image / link buttons (those features do not exist in the editor).

## 4. Known limit

Tiptap's own list toggle does not switch a list off when the whole document is selected with Ctrl/Cmd+A (a select-all selection); select the text with the mouse or the arrow keys, or press the button once per list. This is how Tiptap 2 behaves and was not changed here.

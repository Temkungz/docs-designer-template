# Features

_Last edited: 2026-12-07 02:50 (Asia/Bangkok) - matches version 0.3.0_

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
| A4 page, margins, line height (`layout`) | ours | margins and line spacing menus | `setLayout()`, `layout` attribute | yes | unit + browser |
| Automatic page breaks (widow/orphan control, keep headings with the next line, table rows move as a unit, breaks inside long paragraphs) | ours | - | automatic | yes | unit + browser |
| Page numbers `n / N` (off by default; on / off at run time) | ours | yes (page with a number; follows the `show-page-numbers` attribute both ways) | `showPageNumbers` option / `show-page-numbers` attribute, `setShowPageNumbers()` | yes (switched on, with the button) | unit + browser |
| Print only the A4 pages (Ctrl/Cmd+P) | ours | - | `printOnly` (on by default); the browser print dialog | no (use the browser print) | browser |
| View mode and edit mode | ours | eye / pencil switch | `setEditable()`, `mode` / `editable` attribute | yes | unit + browser |
| Document JSON `doc@1`, unknown nodes kept unchanged | ours | - | `getValue()` / `setValue()`, `value` | yes (live JSON box) | unit |
| Thai input sequence check (WTT 2.0) | ours | - | `thaiInputCheck` option (`strict` default, `basic`, `false`) | yes | unit + browser |
| Spell checking in the page (off by default; on / off at run time). The checking is done by the browser, not by this library: how good it is depends on the browser and its language dictionaries, and Thai words may not be checked | ours (the switch) / browser (the checking) | yes ("abc" with a check mark; follows the `spell-check` attribute both ways) | `spellcheck: true` option, `spell-check` attribute, `setSpellcheck()` | yes (button, off at the start) | unit + browser (the attribute of the editable area) |

## Text

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Bold, italic, underline, strikethrough | Tiptap (underline: Tiptap extension) | yes | Ctrl/Cmd+B, I, U (Ctrl/Cmd+Shift+S for strikethrough); typing `**text**`, `*text*`, `~~text~~` | yes | unit + browser |
| Inline code | Tiptap | yes (`<>`) | Ctrl/Cmd+E, typing `` `text` ``, `toggleCode()` | yes | unit + browser |
| Font family | ours | yes (font menu) | `setFontFamily()` | yes | commands |
| Font size (1-400 pt) | ours | yes | `setFontSize()` | yes | unit + browser (fixtures) |
| Text colour | ours | yes (A with a colour bar; menu of colours, `colors` option) | `setColor('#ff0000')`, `unsetColor()` | yes | commands + unit + browser |
| Clear formatting | ours | yes | `unsetAllMarks()` through the editor | yes | unit |

## Paragraphs and blocks

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Align left, centre, right, Thai distribute (justify) | ours | yes | Ctrl/Cmd+Shift+L, E, R, J; `setTextAlign()` | yes | unit |
| Line spacing | ours | yes (menu, custom value) | `setLayout({ lineHeight })` | yes | unit |
| Tab character and paragraph indent (left, first line, hanging) | ours | indent buttons (left indent; in a list they move the item one level). Tab character: no | Tab / Shift+Tab, `insertTab()`, `increaseIndent()`, `setParagraphIndent()` | yes (an indented paragraph) | commands + fixtures + unit + browser |
| Headings H1-H6 | Tiptap | yes (text style menu: Paragraph, Heading 1-6) | Ctrl/Cmd+Alt+1..6, typing `# ` ... `###### `, `toggleHeading()` | yes (H1 and H2) | fixtures + unit + browser |
| Bullet list and numbered list | Tiptap | yes (two buttons) | Ctrl/Cmd+Shift+8 and 7, typing `- ` or `1. `, Tab / Shift+Tab to change the level, `toggleBulletList()` | yes | fixtures + unit + browser |
| Block quote | Tiptap | yes | Ctrl/Cmd+Shift+B, typing `> `, `toggleBlockquote()` | yes | fixtures + unit + browser |
| Horizontal line | Tiptap | yes | typing `---`, `setHorizontalRule()` | yes | fixtures + unit + browser |
| Line break inside a paragraph | Tiptap | no | Shift+Enter | no | document loading only |
| Table (rows, columns, header row, merge cells) | Tiptap | yes (table menu), see "Tables" below | Tab / Shift+Tab between cells, the Tiptap table commands | yes | fixtures + commands + unit + browser |
| Undo and redo | Tiptap | yes | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y | yes | unit + browser |

## Rulers

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Horizontal and vertical ruler, drag the margin handles (mouse, touch, keyboard), units cm / mm / in / pt | ours | - | `ruler`, `ruler-unit`, `ruler-parts` attributes, `createRuler()` | yes | unit + browser |

## Tables

The table button opens a menu: **Insert table (3 x 3)** (with a header row), then, while the caret is in a table, **Add row below**, **Add column to the right**, **Delete row**, **Delete column**,
**Merge cells**, **Split cell**, **Header row on / off** and **Delete table**. An entry that does not apply is greyed out (for example everything but "Insert" outside a table).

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

Known limit: a table row taller than one page cannot be split (see "Known limits" in the README).

## Not included

These are not part of the editor today: images, links, code blocks, headers and footers, footnotes, columns, text highlight, subscript and superscript, paper sizes other than A4, landscape pages.
Template variables, signatures and anything tied to a database are out of scope for this library (see "Scope" in the README).

## Making it your own

- Toolbar: choose, order and replace buttons (`items`, your own buttons with `CustomToolbarItem`), fonts, icons, labels, sizes, margin presets. See "Toolbar and ruler" in [USAGE.md](USAGE.md).
- Editor: add your own Tiptap extensions with the `extensions` option (they are appended to the built-in ones).
- Use only what you need: the core editor, the ruler, the toolbar, the Web Component and the React adapter are separate imports.

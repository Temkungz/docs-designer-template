# Features

_Last edited: 2026-12-06 23:20 (Asia/Bangkok) - matches version 0.2.20_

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
| Page numbers `n / N` (off by default) | ours | - | `showPageNumbers` option / `show-page-numbers` attribute | no | unit + browser |
| Print only the A4 pages (Ctrl/Cmd+P) | ours | - | `printOnly` (on by default); the browser print dialog | no (use the browser print) | browser |
| View mode and edit mode | ours | eye / pencil switch | `setEditable()`, `mode` / `editable` attribute | yes | unit + browser |
| Document JSON `doc@1`, unknown nodes kept unchanged | ours | - | `getValue()` / `setValue()`, `value` | yes (live JSON box) | unit |
| Thai input sequence check (WTT 2.0) | ours | - | `thaiInputCheck` option (`strict` default, `basic`, `false`) | yes | unit + browser |
| Spell checking in the page (off by default) | ours | - | `spellcheck: true` | no | none |

## Text

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Bold, italic, underline, strikethrough | Tiptap (underline: Tiptap extension) | yes | Ctrl/Cmd+B, I, U (Ctrl/Cmd+Shift+S for strikethrough); typing `**text**`, `*text*`, `~~text~~` | yes | unit + browser |
| Inline code | Tiptap | no | Ctrl/Cmd+E, typing `` `text` ``, `toggleCode()` | no | document loading only |
| Font family | ours | yes (font menu) | `setFontFamily()` | yes | commands |
| Font size (1-400 pt) | ours | yes | `setFontSize()` | yes | unit + browser (fixtures) |
| Text colour | ours | no | `setColor('#ff0000')`, `unsetColor()` | no | commands |
| Clear formatting | ours | yes | `unsetAllMarks()` through the editor | yes | unit |

## Paragraphs and blocks

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Align left, centre, right, Thai distribute (justify) | ours | yes | Ctrl/Cmd+Shift+L, E, R, J; `setTextAlign()` | yes | unit |
| Line spacing | ours | yes (menu, custom value) | `setLayout({ lineHeight })` | yes | unit |
| Tab character and paragraph indent (left, first line, hanging) | ours | no | Tab / Shift+Tab, `insertTab()`, `increaseIndent()`, `setParagraphIndent()` | no | commands + fixtures |
| Headings H1-H6 | Tiptap | no | Ctrl/Cmd+Alt+1..6, typing `# ` ... `###### `, `toggleHeading()` | one H1 in the sample text | fixtures |
| Bullet list and numbered list | Tiptap | no | Ctrl/Cmd+Shift+8 and 7, typing `- ` or `1. `, Tab / Shift+Tab to change the level, `toggleBulletList()` | no | fixtures |
| Block quote | Tiptap | no | Ctrl/Cmd+Shift+B, typing `> `, `toggleBlockquote()` | no | fixtures |
| Horizontal line | Tiptap | no | typing `---`, `setHorizontalRule()` | no | fixtures |
| Line break inside a paragraph | Tiptap | no | Shift+Enter | no | document loading only |
| Table (rows, columns, header row, merge cells) | Tiptap | **no** | see "Tables" below | no | fixtures + commands (insert) |
| Undo and redo | Tiptap | yes | Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y | yes | unit + browser |

## Rulers

| Feature | Source | Button | Without a button | Demo | Tests |
| --- | --- | --- | --- | --- | --- |
| Horizontal and vertical ruler, drag the margin handles (mouse, touch, keyboard), units cm / mm / in / pt | ours | - | `ruler`, `ruler-unit`, `ruler-parts` attributes, `createRuler()` | yes | unit + browser |

## Tables

There is no table button yet. The editor already handles tables (loading, editing, page breaks between rows), so you can add your own button today:

```js
el.toolbarOptions = {
  items: [
    'bold', 'italic', 'separator',
    {
      id: 'table',
      label: 'Insert table',
      icon: 'Table', // a whole <svg>...</svg> string or a short text
      onClick: (editor) => editor.tiptap.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
  ],
}
```

Inside a table: Tab moves to the next cell (and adds a row after the last cell), Shift+Tab goes back. The Tiptap commands `addRowAfter`, `addColumnAfter`, `deleteRow`, `deleteColumn`,
`mergeCells`, `deleteTable` and the others are available through `editor.tiptap.commands` or `editor.tiptap.chain()`.
Known limit: a table row taller than one page cannot be split (see "Known limits" in the README).

## Not included

These are not part of the editor today: images, links, code blocks, headers and footers, footnotes, columns, text highlight, subscript and superscript, paper sizes other than A4, landscape pages.
Template variables, signatures and anything tied to a database are out of scope for this library (see "Scope" in the README).

## Making it your own

- Toolbar: choose, order and replace buttons (`items`, your own buttons with `CustomToolbarItem`), fonts, icons, labels, sizes, margin presets. See "Toolbar and ruler" in [USAGE.md](USAGE.md).
- Editor: add your own Tiptap extensions with the `extensions` option (they are appended to the built-in ones).
- Use only what you need: the core editor, the ruler, the toolbar, the Web Component and the React adapter are separate imports.

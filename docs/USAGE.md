# How to use docs-designer-template (beginner friendly)

This document shows how to put a Word-like page editor (A4 by default) into your website **without knowing anything about Tiptap or ProseMirror**.
Every example below can be copied and pasted as it is.

> The one rule to remember: **your backend only stores one JSON string.** There is no need to run any of this library's code on the server.
> Rendering and editing happen entirely in the browser.

## Contents

1. [Pick the way that fits your website](#1-pick-the-way-that-fits-your-website)
2. [Plain HTML (script tag)](#2-plain-html-script-tag)
3. [PHP](#3-php)
4. [Go template](#4-go-template)
5. [Next.js (App Router)](#5-nextjs-app-router)
6. [React (Vite)](#6-react-vite)
7. [Vue 3](#7-vue-3)
8. [Saving and loading the JSON with any backend](#8-saving-and-loading-the-json-with-any-backend)
9. [Short API reference](#9-short-api-reference)
10. [Toolbar and ruler](#10-toolbar-and-ruler)
11. [Common problems](#11-common-problems)

---

## 1. Pick the way that fits your website

| Your website is | Use | Needs a bundler (Vite/webpack)? |
| --- | --- | --- |
| HTML / PHP / Go template / Laravel Blade / Django template | the single file `docs-designer-template.global.js` + the `<docs-designer-template>` tag | **No** |
| Vue 3 / Nuxt | `import { DocsDesigner } from 'docs-designer-template/vue'` | the one your project already has |
| Svelte, Angular, Astro | `import 'docs-designer-template/full'` (tag + toolbar + ruler) or `import 'docs-designer-template/element'` (tag only), then use the `<docs-designer-template>` tag | the one your project already has |
| React / Next.js | `import { DocsDesigner } from 'docs-designer-template/react'` | the one your project already has |
| Plain JavaScript, no component | `import { createDocumentEditor } from 'docs-designer-template'` | the one your project already has |

Install from npm (not needed if you use the script tag):

```bash
npm install docs-designer-template
# With React or Vue: your project must already have react >= 18 or vue >= 3.3 (the library does not install them, they are peer dependencies)
```

The file for the script tag is `node_modules/docs-designer-template/dist/standalone/docs-designer-template.global.js`.
After the package is published you can also load it from a CDN:

```html
<script src="https://cdn.jsdelivr.net/npm/docs-designer-template/dist/standalone/docs-designer-template.global.js"></script>
```

> In production pin the version, for example `docs-designer-template@<exact version>`, instead of "always the latest".

---

## 2. Plain HTML (script tag)

Save it as `index.html` and open it through any web server (or see the full demo in `demo/html/index.html`, started with `npm run demo:html`).

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Example</title>
  </head>
  <body>
    <button id="bold">Bold</button>
    <span id="pages"></span>

    <!-- You can put the stored JSON in the value attribute (or leave it empty = an empty document) -->
    <docs-designer-template id="editor"></docs-designer-template>

    <script src="./docs-designer-template.global.js"></script>
    <script>
      const editor = document.getElementById('editor')

      // Set the document through the property
      editor.value = {
        version: 'doc@1',
        layout: { size: 'A4', marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 }, lineHeight: 1.3 },
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] },
      }

      // Fires every time the user types or edits: e.detail is the whole document JSON (same as editor.getValue())
      editor.addEventListener('change', (e) => console.log('document changed', e.detail))
      editor.addEventListener('pageschange', (e) => (document.getElementById('pages').textContent = 'Pages: ' + e.detail))

      // Formatting buttons: use the Tiptap commands through editor.editor.tiptap
      document.getElementById('bold').addEventListener('click', () => {
        editor.editor.tiptap.chain().focus().toggleBold().run()
      })
    </script>
  </body>
</html>
```

Read-only (no editing): `<docs-designer-template mode="view">` or `editor.mode = 'view'`.

The standalone file also contains the toolbar and the ruler: add the `toolbar` and `ruler` attributes, `<docs-designer-template toolbar ruler>`
(see [section 10](#10-toolbar-and-ruler)).

---

## 3. PHP

Full example: `demo/php/index.php` (a copy-paste example, not part of CI).

Two things matter: put the JSON into the attribute safely with `htmlspecialchars`, and send it back with `fetch`.

```php
<?php
// Load the stored JSON (from a database, for example). An empty string = an empty document.
$json = $row['body_json'] ?? '';
?>
<docs-designer-template id="editor" value="<?= htmlspecialchars($json, ENT_QUOTES, 'UTF-8') ?>"></docs-designer-template>

<button id="save">Save</button>

<script src="/assets/docs-designer-template.global.js"></script>
<script>
  document.getElementById('save').addEventListener('click', async () => {
    const res = await fetch('/save.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document.getElementById('editor').getValue()),
    })
    alert(res.ok ? 'Saved' : 'Saving failed')
  })
</script>
```

`save.php` (the server only checks that it is JSON and stores it as a string):

```php
<?php
$body = file_get_contents('php://input');
json_decode($body);
if (json_last_error() !== JSON_ERROR_NONE) { http_response_code(400); exit('invalid json'); }
// Any TEXT / JSON / JSONB column works
$stmt = $pdo->prepare('UPDATE documents SET body_json = ? WHERE id = ?');
$stmt->execute([$body, $id]);
echo '{"ok":true}';
```

> Do not forget `htmlspecialchars(..., ENT_QUOTES)`. Without it the `"` characters inside the JSON cut the attribute short (and open an XSS hole).

---

## 4. Go template

Full example: `demo/go-template/main.go` (a copy-paste example, not part of CI).

Go's `html/template` escapes values inside attributes for you, so the JSON string can be passed in directly:

```go
package main

import (
	"html/template"
	"io"
	"net/http"
)

var page = template.Must(template.New("p").Parse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"></head><body>
  <docs-designer-template id="editor" value="{{.DocJSON}}"></docs-designer-template>
  <button id="save">Save</button>
  <script src="/static/docs-designer-template.global.js"></script>
  <script>
    document.getElementById('save').onclick = () =>
      fetch('/save', { method: 'POST', body: JSON.stringify(document.getElementById('editor').getValue()) })
  </script>
</body></html>`))

func main() {
	stored := "" // replace with a read from your database
	http.Handle("/static/", http.StripPrefix("/static/", http.FileServer(http.Dir("static"))))
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		page.Execute(w, map[string]string{"DocJSON": stored})
	})
	http.HandleFunc("/save", func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		stored = string(b) // store the string exactly as received
	})
	http.ListenAndServe(":8081", nil)
}
```

---

## 5. Next.js (App Router)

The editor needs a browser (it measures the real height of the text on screen to split pages), so it **must not be rendered on the server**.
The right way: make a client component and load the editor with `next/dynamic` and `ssr: false`.
A demo that builds for real is in `demo/next-app` (installed from the packed tarball, like a real user would).

`app/page.tsx` (a normal server component):

```tsx
import Editor from './Editor'

export default function Page() {
  return <Editor />
}
```

`app/Editor.tsx`:

```tsx
'use client'

import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import type { DocsDesignerHandle, DocumentJson } from 'docs-designer-template/react'

// next/dynamic does not forward a ref, so the handle is passed through a normal prop (handleRef)
const Designer = dynamic(() => import('./DesignerClient'), { ssr: false, loading: () => <p>Loading...</p> })

export default function Editor({ initial }: { initial?: DocumentJson }) {
  const handle = useRef<DocsDesignerHandle | null>(null)
  const [value, setValue] = useState<DocumentJson | undefined>(initial)

  return (
    <>
      <button onClick={() => handle.current?.tiptap?.chain().focus().toggleBold().run()}>Bold</button>
      <Designer handleRef={handle} value={value} onChange={setValue} />
      <button onClick={() => fetch('/api/save', { method: 'POST', body: JSON.stringify(handle.current?.getValue()) })}>
        Save
      </button>
    </>
  )
}
```

`app/DesignerClient.tsx`:

```tsx
'use client'

import { DocsDesigner, type DocsDesignerHandle, type DocsDesignerProps } from 'docs-designer-template/react'
import type { MutableRefObject } from 'react'

export default function DesignerClient({ handleRef, ...props }: DocsDesignerProps & { handleRef: MutableRefObject<DocsDesignerHandle | null> }) {
  return <DocsDesigner ref={handleRef} {...props} />
}
```

Notes:

- Importing `{ DocsDesigner } from 'docs-designer-template/react'` straight into a client component also builds (the file already has `'use client'`),
  but the page is first rendered on the server and then "hydrated", which leaves the container empty for a moment. `dynamic` with `ssr: false` is more explicit.
- If TypeScript complains that a command such as `toggleBold()` does not exist, add `import '@tiptap/starter-kit'` anywhere in your project (it loads the command types).
  With pnpm you also have to install `@tiptap/starter-kit` as a dependency of your own app, because pnpm does not let you reach packages of a dependency's dependency.
  Another option is to cast to `any` at that one spot (the demo uses a loosely typed helper).

---

## 6. React (Vite)

```bash
npm create vite@latest my-app -- --template react-ts
cd my-app && npm install && npm install docs-designer-template
```

`src/App.tsx`:

```tsx
import { useRef, useState } from 'react'
import { DocsDesigner, type DocsDesignerHandle, type DocumentJson } from 'docs-designer-template/react'

export default function App() {
  const ref = useRef<DocsDesignerHandle>(null)
  const [value, setValue] = useState<DocumentJson | null>(null) // null = an empty document
  const [pages, setPages] = useState(1)
  const [editable, setEditable] = useState(true)

  return (
    <div>
      <button onClick={() => ref.current?.tiptap?.chain().focus().toggleBold().run()}>Bold</button>
      <button onClick={() => ref.current?.setLayout({ marginsMm: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 } })}>Narrow margins</button>
      <button onClick={() => setEditable((v) => !v)}>{editable ? 'Edit mode' : 'Read mode'}</button>
      <span>Pages: {pages}</span>

      <DocsDesigner
        ref={ref}
        value={value}
        editable={editable}
        onChange={setValue}
        onLayoutChange={(layout) => setValue((v) => (v ? { ...v, layout } : v))}
        onPagesChange={setPages}
        style={{ height: '80vh', overflow: 'auto' }}
      />

      <button onClick={() => fetch('/api/doc', { method: 'PUT', body: JSON.stringify(ref.current?.getValue()) })}>Save</button>
    </div>
  )
}
```

A fixed height needs `overflow: 'auto'` with it: the pages then scroll inside that box. With a height alone they run past the box and cover
whatever comes after it. To let the whole web page scroll instead, leave both out.

`style` and `className` go on the box that holds the pages; the toolbar and the top ruler stand above it. The ruler follows the box's width
and place (since 0.33.3), the toolbar keeps the full width of the parent. To scale the component (CSS `zoom` or `transform`) or to pin it
(`position: fixed`), put that on an element around the component, not in its `style`.

What the component takes care of for you:

- **StrictMode** (React 18/19 mounts twice in development) does not create two editors: the editor is created in an effect and destroyed in the cleanup.
- **A controlled value does not make the caret jump**: if you pass back the value that `onChange` just gave you, the component compares it with what the editor holds (deep equal) and skips `setValue` when they are the same.
- `ref` exposes the same API as `DocumentEditor`: `getValue() setValue() getLayout() setLayout() getPageCount() getShowPageNumbers() setShowPageNumbers() getSpellcheck() setSpellcheck() getParagraphIndent() setParagraphIndent() setEditable() focus()` plus `tiptap` / `editor` (both `null` before mount).
- `showPageNumbers` is the starting value; `ref.current.setShowPageNumbers(true)` and the "Page numbers" entry of the toolbar menu "Header & footer" change it while running. Changing the prop re-creates the editor from the current content.

> Changing the page margins or line spacing fires `onLayoutChange`, not `onChange`. If you keep `value` in state, update the layout too, as in the example.
> Or do not bind `value` at all (uncontrolled) and call `ref.current.getValue()` when the user presses save, which is the simplest option.

---

## 7. Vue 3

```bash
npm create vite@latest my-app -- --template vue-ts
cd my-app && npm install && npm install docs-designer-template
```

`src/App.vue`:

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { DocsDesigner, type DocsDesignerHandle, type DocumentJson } from 'docs-designer-template/vue'

const designer = ref<DocsDesignerHandle>()
const doc = ref<DocumentJson | null>(null) // null = an empty document
const pages = ref(1)
const save = () => fetch('/api/doc', { method: 'PUT', body: JSON.stringify(designer.value?.getValue()) })
</script>

<template>
  <span>Pages: {{ pages }}</span>
  <button @click="save">Save</button>
  <DocsDesigner ref="designer" v-model:value="doc" toolbar ruler style="height: 80vh; overflow: auto" @pages-change="pages = $event" />
</template>
```

- A fixed height needs `overflow: auto` with it: the pages then scroll inside that box, with the toolbar and the ruler staying at its top. With a height alone they run past the box and cover whatever comes after it.
- Props are the same as in React (section 9). Events: `@change`, `@layout-change`, `@header-footer-change`, `@pages-change`, `@ready`, `@mode-change`, `@invalid-data`.
- `v-model:value` writes back every change of the text. Margins and line spacing fire `@layout-change`, not `@change`: keep them with `@layout-change="doc && (doc = { ...doc, layout: $event })"`.
- Replace the document to load another one (`doc.value = next`); changing it in place is not watched.
- The component works in server rendering (Nuxt): the server renders an empty box and the editor is created in the browser. No Vite or compiler option is needed.
- The component ref has the methods listed in section 9; use it once the component is mounted.

The automated tests run the component with real Vue in a browser (`tests/browser/vue.spec.mjs`), written with render functions. The component was also tried in a new Vite + Vue app, with the mouse and the keyboard driven by a program. It has not been tried by a person, or in a Nuxt app.

You can also use the tag itself in a template (`<docs-designer-template :value.prop="doc" @change="...">`, with `isCustomElement` set in the Vue compiler options and `import 'docs-designer-template/full'`).

---

## 8. Saving and loading the JSON with any backend

The JSON shape (format version `doc@1`):

```json
{
  "version": "doc@1",
  "layout": { "size": "A4", "marginsMm": { "top": 25.4, "right": 25.4, "bottom": 25.4, "left": 25.4 }, "lineHeight": 1.3 },
  "content": { "type": "doc", "content": [ { "type": "paragraph", "content": [ { "type": "text", "text": "Hello" } ] } ] }
}
```

No single line of a paragraph is left alone at the bottom or top of a page, like in a word processor (**on by default**). That is why a line typed past
the end of a page takes the line before it along. To keep lines where they are, switch it off: untick "Prevent single lines at page breaks" in the line spacing
menu of the toolbar, or call `setLayout({ widowControl: false })`. The document then holds `"widowControl": false` in its `layout`; without the key the rule is on.

### Paper size

The paper is A4 portrait unless the document says otherwise. One size holds for the whole document. The person changes it with the page size button of the
toolbar (the page with two arrows); your code with `setLayout()`, the `layout` attribute or the `layout` prop:

```js
editor.setLayout({ size: 'Letter' })                          // 'A4', 'A5', 'A3', 'Letter', 'Legal'
editor.setLayout({ orientation: 'landscape' })                // or 'portrait'
editor.setLayout({ size: 'custom', widthMm: 176, heightMm: 250 }) // your own paper, each side 100 to 600 mm
```

- `widthMm` and `heightMm` are only used with `size: 'custom'`. `landscape` swaps width and height of whatever the size says, a custom one included.
- `size: 'custom'` without them starts from the paper in use.
- `orientation`, `widthMm` and `heightMm` are only in the saved JSON when they were used, so documents from before 0.15.0 do not change.
- A change of size keeps the margins. Only when two opposite margins leave less than 20 mm for text (possible on a custom paper narrower or shorter than 140 mm) are both made smaller, and you get a report (`margin-too-large`). Going back to a larger paper does not bring the old values back.
- The paper is a setting of the document like the margins. Changed from the toolbar (or the margins from the ruler), it is one undo step: Ctrl/Cmd+Z puts the old paper back and Ctrl/Cmd+Shift+Z brings the new one (since 0.22.2), in order with the typing. Your own code decides: `editor.setLayout({ size: 'Letter' })` is not recorded (as before), `editor.setLayout({ size: 'Letter' }, { undoable: true })` is one undo step, and `{ preview: true }` shows a change that is still going on (a drag) without recording it. The editor option `layoutHistory: false` (attribute `layout-history="false"`, React and Vue prop `layoutHistory`) keeps the layout out of the history altogether, so Ctrl+Z only reaches the text.
- A paragraph indent keeps its distance in mm. On much narrower paper a large indent is drawn no further than the text area allows (at least 10 mm are left for the text, the same limit as the ruler); the value in the document does not change and is drawn in full again on wide paper (since 0.25.0). `shrinkIndent: false` (attribute `shrink-indent="false"`) draws the stored value as it is.
- Printing asks the browser for a sheet of the same size, but no web page can set the paper of a real printer. What the person gets depends on where they print:

  | Printing to | The paper that is selected |
  | --- | --- |
  | Save as PDF in Chrome or Firefox | the document's size and orientation |
  | Save as PDF in Safari | the paper chosen in the print dialog: set Paper Size and Orientation to match the document |
  | A real printer, any browser | the printer's default paper (Chrome also remembers the paper chosen last): choose the document's size in the dialog |

  Someone who often prints another size can add a second printer entry in the operating system with that size as its default paper (tried with simulated printers on Linux only). In Chrome on macOS, "Open PDF in Preview" and "Print using system dialog" did not use the document's size when tried; "Save as PDF" did. If your app is not a plain web page (a print service of your own, a managed browser policy) it can read the size with `pageSizeMm(editor.getLayout())`.
- `pageSizeMm(layout)` from `docs-designer-template` gives the width and height in mm as the page is shown; `PAGE_SIZES_MM` lists the named sizes in portrait.
- A library older than 0.15.0 opens such a document on A4 portrait and reports it (`unknown-size` for a size other than A4).

The toolbar menu can list your own papers (its "Custom" entry is always there):

```js
el.toolbarOptions = {
  pageSizes: [...DocsDesignerTemplate.DEFAULT_PAGE_SIZES, { label: 'B5', size: 'custom', widthMm: 176, heightMm: 250 }],
  labels: { pageSize: 'ขนาดกระดาษ', orientation: 'การวางหน้า', portrait: 'แนวตั้ง', landscape: 'แนวนอน', paper: 'กระดาษ', pageWidth: 'กว้าง (มม.)', pageHeight: 'สูง (มม.)' },
}
```

The simple rules for the backend:

1. **Store it as a string. Do not edit it or interpret it** (a `TEXT`, `JSON` or `JSONB` column all work, and no field inside `content` needs to be understood).
2. When receiving: only check that it parses as JSON, and limit the size (for example to 5-10 MB).
3. When sending it back: return the same string.
4. If you want detailed validation, do it in the frontend (`validateDocument` from `docs-designer-template`), not in the backend.

### Header and footer

Since 0.29.0 a document can have a header and a footer: text at the top and at the foot of every page, like Word. They are stored next to `layout` and `content`, and shown on every page. Since 0.30.0 they are edited on the page (see "Editing them" below); they are printed on every sheet since 0.32.0 (see "Printing"):

```json
{
  "version": "doc@1",
  "layout": { "size": "A4", "marginsMm": { "top": 25.4, "right": 25.4, "bottom": 25.4, "left": 25.4 }, "lineHeight": 1.3, "differentFirstPage": true, "footerDistanceMm": 30 },
  "content": { "type": "doc", "content": [ ... ] },
  "headerFooter": {
    "header": {
      "default": { "type": "doc", "content": [ { "type": "paragraph", "attrs": { "textAlign": "right" }, "content": [ { "type": "text", "text": "Annual report" } ] } ] },
      "first":   { "type": "doc", "content": [ { "type": "paragraph" } ] }
    },
    "footer": {
      "default": { "type": "doc", "content": [ { "type": "paragraph", "attrs": { "textAlign": "center" }, "content": [ { "type": "text", "text": "Page " }, { "type": "pageNumber" }, { "type": "text", "text": " of " }, { "type": "pageCount" } ] } ] }
    }
  }
}
```

- `header` and `footer` each have up to three sets: `default` (every page), `first` (page 1, used when `layout.differentFirstPage` is `true`; a page without a set draws nothing there) and `even` (kept in the document, not drawn yet).
  A set is a `doc` of paragraphs. Text may be bold, italic, underlined, struck through, coloured, sized (`textStyle` mark) and aligned (`textAlign`). `pageNumber` and `pageCount` are fields that show the number of the page and the number of pages.
- The heights are never stored: a header grows with its content. The text of a page starts below the header and ends above the footer. The margins are least distances (like Word): a small header does not move the text.
  A header or footer with nothing in it takes no room, and a document without them is laid out exactly as before.
- `layout.headerDistanceMm` (default 12.7) is the distance of the header from the top edge, `layout.footerDistanceMm` (default 12.7) the distance of the footer from the bottom edge, but the footer never stands closer than
  `headerFooterOptions.footerMinDistanceMm` (default **24 mm**, on screen and in print, in every browser: Safari keeps 14 to 23 mm at the foot of the sheet for its own footer and a footer there would be moved to the next sheet).
  Set `footerMinDistanceMm: 0` to let the footer stand at `footerDistanceMm`. `gapMm` (default 3) is the clear space to the text. If a header and a footer together would leave less than 20 mm for the text, they are drawn smaller (the content is kept).
- Change them at run time with `setHeaderFooter(value, options?)` (`null` removes them) and read them with `getHeaderFooter()`. Since 0.30.0 `setHeaderFooter` is an edit like any other: `onChange` (the `change` event) and `onHeaderFooterChange` (the `headerfooterchange` event) are called, and `{ undoable: true }` makes it one step of the undo history (before 0.30.0 it did not call `onChange`).
- While a footer has content the page number of the old kind (`show-page-numbers`) is not drawn: the menu entry then reads "Page number in footer" and puts the `pageNumber` field in the footer (not twice; a footer that is open already is scrolled to, and the number goes where the caret is in it, since 0.33.7); the separate button, when a developer lists the item `pageNumbers`, is switched off. When the footer is empty again the old number comes back.
- Look: the CSS variables `--ddt-hf-font-size` (10pt), `--ddt-hf-color`, `--ddt-hf-font-family`, `--ddt-hf-line-height` on the editor or an element around it. `header-footer="false"` (`headerFooter: false`) switches all of it off and the `headerFooter` key of the document passes through unchanged.
- A node that a header or footer does not draw (an image from a later version, say) is kept as it came and reported once as `header-footer-unsupported`.

**Editing them (since 0.30.0, one mode for both since 0.31.0).** Like in Word: double click (or double tap on a touch screen) in the header or footer area of any page, or open the toolbar menu **Header & footer** and choose "Edit header" or "Edit footer" (the menu and `editHeaderFooter()` also scroll to the header or footer, to the middle of the window or, where the toolbar reaches past the middle, to its bottom, since 0.33.6). Whichever you ask for, the **header and the footer of that page open together**, as one mode: the caret goes to the side you asked for, and one click in the other one moves it there (the toolbar follows the caret). A click in the header or footer area of another page opens that page's pair. Nothing opens while the editor is read only (`editable: false` or the view mode) or the feature is off.
While they are open:

- the text of the pages is dimmed (`--ddt-hf-body-dim`, default 0.4) and cannot be reached; **every page** shows a line at the edge of its header area and of its footer area, each with a tab that names it ("Header", "Footer"; the words are `headerFooterOptions.labels`). The lines run from the left edge of the paper to the right edge, on every paper size and in landscape, while the text inside the boxes keeps its margins. The look is set with CSS variables on the editor or an element around it: `--ddt-hf-rule` (colour, `#94a3b8`), `--ddt-hf-rule-style` (`dashed`; `solid`, `dotted` or `none` also work) and `--ddt-hf-rule-width` (`1px`);
- each box is a small editor of its own on the page you opened: what you type shows at once on every other page, the footer grows upwards and a taller header pushes the text down;
- the toolbar works on it: bold, italic, underline, strike, colour, font, size, alignment, clear formatting; three new buttons put in the **page number**, the **number of pages** (both are fields that show the real number on each page) and switch **Different first page** (page 1 then has its own header and footer; the box moves to the right set); a **close** button leaves it. Headings, lists, quote, line, indent and table are switched off, because a header and a footer hold paragraphs of text and fields only. The indent markers of the ruler rest; the margin handles still work;
- Esc (in either box), the close button, or a double click in the text leaves both. A header or footer that is left empty is removed, so a document without text there has no header. Ctrl/Cmd+Z in the text takes back everything that was typed in the header and the footer since they were opened, as one step; inside an open box Ctrl/Cmd+Z undoes its own typing. Opening and closing without typing changes nothing: no `onChange`, no `onHeaderFooterChange`, no undo step;
- `onChange` and `onHeaderFooterChange` hear the typing as it happens.

From your code: `editHeaderFooter('header' | 'footer', { page })` (opens both sides; `kind` is the side that gets the caret; page counts from 1; default: the page of the caret), `closeHeaderFooter()`, `getHeaderFooterEditing()` (`{ kind, slot, page }` or `null`; `kind` is the side that has the caret), `insertHeaderFooterField('pageNumber' | 'pageCount')`, `getActiveEditor()` (the small editor that has the caret while the boxes are open, else the text) and `onActiveEditorChange(listener)` (returns a function that stops listening). To change what the toolbar does with them, leave out or replace the items `headerFooter`, `differentFirstPage`, `pageNumberField`, `pageCountField`, `headerFooterClose` (section 10), `headerFooterOptions.doubleClickToEdit: false` turns the double click off, and `header-footer="false"` switches the whole feature off. The words of the menu are the labels `headerFooter`, `editHeader`, `editFooter`, `differentFirstPage`, `removeHeader`, `removeFooter`, `pageNumberField`, `pageCountField`, `headerFooterClose`.
A custom toolbar item's `onClick(editor)` still receives the editor of the text; call `editor.getActiveEditor()` inside it to work on the box that is open.
Not in a header or footer: lists, tables, headings, tab stops and indents, images. They are printed (since 0.32.0). There is no keyboard shortcut that opens a header; the menu entry and `editHeaderFooter()` do it, and so does a double click.

### When the data is wrong

If a value, a layout or an option cannot be used as given, you get a report (one exception: unknown attributes are dropped without one, and an unknown mark is kept without one unless `keepUnknownMarks` is `false`, see below):

```js
editor.addEventListener('invaliddata', (event) => {
  event.preventDefault() // only if you show your own message; without it the report is also written to the console
  const { code, errors, issues } = event.detail
  // errors: ["layout.marginsMm.top: -5 is outside 5 to 60, used 5", ...]
  // issues: [{ code: 'out-of-range', path: 'layout.marginsMm.top', params: { value: -5, min: 5, max: 60, used: 5 }, message: '...' }, ...]
})
```

React: the prop `onInvalidData`. `createDocumentEditor`: the option `onInvalidData`. (These two replace the console warning.)

| `code` | Meaning | What you see |
| --- | --- | --- |
| `repaired` | The data was used, with the listed parts changed, left out or locked | The document, with a grey locked box where a block sits in a place the editor does not allow. `getValue()` returns that block exactly as it came |
| `rejected` | There is no document in it: not an object, or no `content` | When creating: an empty page. Later: the current document stays |
| `invalid-json` | An attribute did not hold JSON | The attribute is ignored |

| How the data comes in | `repaired` | `rejected` |
| --- | --- | --- |
| Creation (`createDocumentEditor`, element before it is in the page, React at mount) | report | report, empty page |
| `setValue()`, `element.value =`, `ref.setValue()` | report | report, then throws `InvalidDataError` |
| `value` attribute, React `value` prop | report | report, nothing is thrown |
| `setLayout()`, `layout` | report (a value that is not a number keeps the current one) | - |

`null` / `undefined`, plain Tiptap JSON (`{ type: 'doc' }`) and a layout with only some values are all normal and are not reported.

#### Showing the problems in your own language

`errors` holds English sentences. `issues` holds the same problems in the same order as data: a `code` that stays the same between releases, the `path` (where it
is), and `params` (the values in the sentence). Give your own texts to `formatInvalidDataIssue`; a code you leave out stays English.

```js
import { formatInvalidDataIssue } from 'docs-designer-template' // script tag: DocsDesignerTemplate.formatInvalidDataIssue

const thai = { 'out-of-range': 'ค่า {value} อยู่นอกช่วง {min} ถึง {max} จึงใช้ {used}', 'unknown-mark': 'ไม่รู้จักรูปแบบ "{mark}" จึงเอาออก' }
const lines = event.detail.issues.map((issue) => formatInvalidDataIssue(issue, thai))
```

| `issue.code` | `params` | English text |
| --- | --- | --- |
| `document-not-an-object` | - | `must be an object` |
| `document-is-a-string` | - | `must be an object (parse a JSON string first)` |
| `content-missing` | - | `is missing` |
| `content-not-a-node` | - | `must be a document node (it needs a "type")` |
| `content-unreadable` | - | `could not be read, an empty page is used` |
| `wrong-version` | `expected` | `expected "{expected}", read as that` |
| `not-a-node` | - | `not a node (it needs a "type"), left out` |
| `too-deep` | `max` | `nested deeper than {max} levels, left out` |
| `not-an-array` | - | `must be an array, left out` |
| `attrs-not-an-object` | - | `must be an object, left out` |
| `mark-without-type` | - | `a mark without a "type", left out` |
| `text-not-a-string` | - | `a text node needs a string, left out` |
| `unknown-mark` | `mark` | `the editor has no "{mark}" mark, removed` (only with `keepUnknownMarks: false`; otherwise the mark is kept and nothing is reported) |
| `repeated-mark` | `mark` | `a second "{mark}" mark on the same text, removed` |
| `misplaced-block` | - | `does not fit the document structure, kept as a locked block` |
| `load-failed` | - | `the editor could not load it` |
| `not-an-object` | - | `must be an object, ignored` |
| `not-a-number` | - | `not a number, ignored` |
| `out-of-range` | `value`, `min`, `max`, `used` | `{value} is outside {min} to {max}, used {used}` |
| `unknown-size` | `allowed` | `must be one of {allowed}, ignored` |
| `needs-custom-size` | - | `only used with size "custom", ignored` |
| `margin-too-large` | `value`, `used` | `{value} mm does not fit this paper, used {used}` |
| `not-a-boolean` | - | `must be true or false, ignored` |
| `unknown-option-value` | `allowed`, `used` | `must be {allowed}, used {used}` |
| `attribute-not-an-object` | - | `must be a JSON object, ignored` |
| `invalid-json` | `detail` | `not valid JSON, ignored ({detail})` |

`{name}` in a text is filled from `params`. The values in `params.allowed`, `params.used` of `unknown-option-value`, and `params.detail` of `invalid-json` (the browser's own message) are not translated.

> If you save automatically: after a `rejected` report at creation the page is empty. Do not save that over your stored document.

A framework-independent frontend example:

```js
const editor = document.querySelector('docs-designer-template')

// Save
async function save() {
  const res = await fetch('/api/documents/42', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(editor.getValue()),
  })
  if (!res.ok) throw new Error('save failed ' + res.status)
}

// Load
async function load() {
  const res = await fetch('/api/documents/42')
  editor.value = await res.json() // if there is no document yet, use editor.value = null (an empty document)
}
```

Debounced autosave:

```js
let timer
editor.addEventListener('change', () => {
  clearTimeout(timer)
  timer = setTimeout(save, 1500)
})
editor.addEventListener('layoutchange', () => { clearTimeout(timer); timer = setTimeout(save, 1500) })
```

> `version: "doc@1"` is the version of the **JSON format**, not the npm version. If the format changes later, the library will still read old `doc@1` documents, and
> **node types** the editor does not know are written back unchanged, so they are not lost on the way. Since 0.23.0 the same is true for a **mark** the editor does not
> have (for example `link`, `highlight` from another system): it stays on its text (the text can be edited, copied and pasted inside the editor; the mark draws nothing, is not
> carried on to text typed at its end, and the "Clear formatting" button keeps it) and is saved again exactly as it came. Set `keepUnknownMarks: false` (attribute
> `keep-unknown-marks="false"`) for the old behaviour: such a mark is removed (the text stays) and reported as `unknown-mark`. Since 0.24.0 the other **keys next to `version`/`layout`/`content`** (a title, an id, your own data) are kept too: they come back in `getValue()`, `onChange` and the `change` event as they were loaded,
> and `setValue` replaces them with those of the new document (the editor itself never reads them; set `keepExtraKeys: false`, attribute `keep-extra-keys="false"`, to write only the three keys).
> Limit you must know: unknown **attributes** on nodes the editor does know are dropped without a report.
> Nodes and marks added by your own `extensions` option count as known: they load as themselves and are saved again. Load such a document with the same extensions;
> an editor without them keeps their marks as unknown ones (or removes them with `keepUnknownMarks: false`). Your own data may sit next to `content` in the same JSON (keep it small and plain JSON: numbers, text, lists, objects), or be stored separately outside this library's JSON.

---

## 9. Short API reference

### The `<docs-designer-template>` tag

| Attribute | Property | Meaning |
| --- | --- | --- |
| `value` (JSON string) | `value` (`DocumentJson \| null`) | The document. It may be set before the element is connected to the DOM (it is kept until the editor is created). |
| `layout` (JSON string) | `layout` (set: `Partial<PageLayout>`, get: `PageLayout`) | Paper size, margins (mm), line height and `widowControl` (see below). When set, it wins over the layout stored in the document at creation time. |
| `mode="edit\|view"` | `mode` | `view` = read only. |
| `editable="false"` | `editable` (boolean) | Shortcut for `mode`. |
| `show-page-numbers` | `showPageNumbers` | Show `n / N` at the foot of every page (off by default). The "Page numbers" entry of the toolbar's "Header & footer" menu flips it and the attribute follows. |
| `spell-check` | `spellCheck` | The browser's own spell checking (and auto-correct) in the page, off by default; `setSpellcheck()` changes it and the attribute follows. There is no toolbar button. The checking is done by the browser: its accuracy depends on the browser and its language dictionaries, and Chrome checks no word of a paragraph that contains Thai text. The attribute is not called `spellcheck` because that name is a native HTML attribute. |
| `print-only="false"` | `printOnly` (default `true`) | Printing (Ctrl+P) outputs only the pages of this editor, not the rest of your page. `print-only="false"` prints the whole page instead. See "Printing" in section 10. |
| `ruler` | `ruler` | The margin ruler, top and beside the page (included in the standalone file and in `docs-designer-template/full`; otherwise see below). |
| `toolbar` | `toolbar` | The formatting toolbar (same availability as `ruler`). Its options go into the property `toolbarOptions` (section 10). |
| `ruler-unit="cm\|mm\|in\|pt"` | `rulerUnit` | The scale of the ruler. Default `cm`. The numbers count from the margin, like in a word processor. |
| `ruler-parts="both\|top\|side"` | `rulerParts` | Which part of the ruler is drawn: the one above the paper (`top`), the one beside the page (`side`) or both (default). Can be changed while the ruler is on. |
| (none) | `rulerOptions` | Your own texts for the ruler tooltips and accessible names, and the indent marker behaviour: `{ labels, indentLabels, indentGuide, indentValueInput, formatIndentValue }` (section 10). |
| `ruler-indent="false"` | `rulerIndent` (default `true`) | The two paragraph indent markers (first line, whole paragraph) on the ruler above the page. On by default; `ruler-indent="false"` leaves them out. |
| `tab-key="tab\|focus"` | `tabKey` (`'tab' \| 'focus'`) | What the Tab key does in the page. `tab` (default, like Word): Tab inserts a tab stop (in a list it indents the item, in a table it moves to the next cell). `focus`: Tab and Shift+Tab move the focus out of the editor like in any form field. In both modes, **Escape then Tab** (or Shift+Tab) leaves the editor, so a keyboard user is never trapped (WCAG 2.1.2). Changing it rebuilds the editor from its content. |
| `repeat-table-headers="false"` | `repeatTableHeaders` (default `true`) | `false` never draws the copy of a table's header row at the top of the next pages, whatever the tables say (section 10, "Repeating the header row"). Changing it rebuilds the editor from its content. |
| `page-number-reserve="false"` | `pageNumberReserve` (default `true`) | `false` lets the text run down to the bottom margin as set even when the page number (15 mm above the bottom edge, `--ddt-page-number-bottom`) would lie over it. On by default: with the page numbers on and a bottom margin that is too small for the number, the pages break a little earlier (screen and print alike); the margins and the saved layout do not change, and usual margins change nothing. Changing it rebuilds the editor from its content. |
| `incremental-layout="false"` | `incrementalLayout` (default `true`) | `false` measures and draws every page after every edit, as before 0.33.0, which takes longer the longer the document is. On by default: only what an edit changed is measured again (see "Long documents" in section 9). Changing it rebuilds the editor from its content. |
| `header-footer="false"` | `headerFooter` (default `true`) | `false` switches the header and footer of the pages off: nothing is drawn, no room is kept, and the `headerFooter` key of the document passes through unchanged. On by default (see "Header and footer" in section 8). Changing it rebuilds the editor from its content. |
| (none) | `headerFooterOptions` | `{ footerMinDistanceMm, gapMm, doubleClickToEdit, labels }`: how close to the bottom edge the footer may stand (default 24 mm), the clear space between a header or footer and the text (default 3 mm), whether a double click opens a header or footer (default `true`) and the words of the tab (`labels`: `header`, `footer`, `firstPageHeader`, `firstPageFooter`, `editorLabel`). Changing it rebuilds the editor. |
| `shrink-indent="false"` | `shrinkIndent` (default `true`) | `false` draws a paragraph indent as stored even when it is larger than the text area of the page (on narrow paper the text then breaks into one character per line). On by default: the indent is drawn no further than the text area allows, at least 10 mm are left for the text; the value in the document does not change. Changing it rebuilds the editor from its content. |
| `keep-extra-keys="false"` | `keepExtraKeys` (default `true`) | `false` writes only `version`, `layout` and `content`: other keys of the document JSON (a title, an id) are not kept. On by default: they are kept and given back by `getValue()`, `onChange` and the `change` event. Changing it rebuilds the editor from its content. |
| `keep-unknown-marks="false"` | `keepUnknownMarks` (default `true`) | `false` removes a mark the editor does not have (a `link` or `highlight` from another system) on load and reports it as `unknown-mark`. On by default: such a mark stays on its text and is saved again unchanged. Changing it rebuilds the editor from its content. |
| `layout-history="false"` | `layoutHistory` (default `true`) | `false` keeps the page layout (paper size, margins, line spacing) out of the undo history, so Ctrl+Z reaches only the text. On by default: a change from the toolbar or the ruler is one undo step. Changing it rebuilds the editor from its content. |
| `tall-line-overflow="clip\|visible"` | `tallLineOverflow` (`'clip' \| 'visible'`) | A line taller than the content area of a page (a very large font on a small page, such as 400 pt on A5). `clip` (default): the line is limited to the content area, the text after it starts on the next page, and what its glyphs draw beyond the edge of the paper is cut off. `visible`: the line keeps its full height and may run over the margin, the gap between two pages and the next page. Changing it rebuilds the editor from its content. |
| `editor-label="..."` | `editorLabel` | The accessible name of the page, announced by screen readers. Default `Document editor`. Changing it rebuilds the editor from its content. |
| `thai-input-check="strict\|basic\|off"` | `thaiInputCheck` (`'strict' \| 'basic' \| false`; also takes `true` or `{ mode, typing, paste }`, reading gives the mode) | Refuses repeated or stacked Thai tone marks and vowels while typing and pasting. On (`strict`) by default. See [THAI-INPUT.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/THAI-INPUT.md). |
| (none) | `extensions` | Your own Tiptap extensions. Set it before the tag is in the page; setting it later rebuilds the editor. |

Methods: `getValue()`, `setValue(doc)`, `getLayout()`, `setLayout(patch, options?)`, `getPageCount()`, `relayout()`, `getHeaderFooter()`, `setHeaderFooter(value | null, options?)`, `editHeaderFooter(kind, { page }?)`, `closeHeaderFooter()`, `getHeaderFooterEditing()`, `getShowPageNumbers()`, `setShowPageNumbers(show)`, `getSpellcheck()`, `setSpellcheck(on)`, `getParagraphIndent()`, `setParagraphIndent({ leftMm, firstLineMm })`, `focus()`, and the getter `editor` (the `DocumentEditor`; `null` while the element is not in the DOM).

Events (`CustomEvent`, bubbles + composed): `change` (`detail` = the whole document JSON), `layoutchange` (`detail` = the layout; only when the layout really changes), `headerfooterchange` (`detail` = the header and footer, or `null`; from `setHeaderFooter`, a new value and the typing in a header or footer), `pageschange` (`detail` = the page count), `modechange` (`detail` = `'view'` or `'edit'`; the view / edit switch of the toolbar), `ready`, `invaliddata` (`detail` = `{ code, errors }`, see "When the data is wrong" in section 8).
The `change` of the element is only its own: the browser's `change` of a form control inside it (a toolbar number field, a control drawn by one of your extensions) stops inside the element and reaches listeners on that control, not on the element or above it.

Lifecycle: removing the element from the DOM destroys the editor (no leaked listeners or `<style>`); putting it back creates a new editor from the latest content.

Enable the ruler and the toolbar when you use npm: the easy way is `import 'docs-designer-template/full'`. To pick only what you want, import from
`docs-designer-template/element` and register just those parts:

```js
import { createRuler, createToolbar } from 'docs-designer-template'
import { registerRuler, registerToolbar } from 'docs-designer-template/element'
registerRuler(createRuler)     // then add the `ruler` attribute to the tag
registerToolbar(createToolbar) // then add the `toolbar` attribute to the tag
```

### `<DocsDesigner>` (React)

Props: `value`, `layout`, `editable`, `showPageNumbers`, `spellcheck`, `printOnly`, `thaiInputCheck`, `tabKey`, `tallLineOverflow`, `repeatTableHeaders`, `layoutHistory`, `keepUnknownMarks`, `keepExtraKeys`, `shrinkIndent`, `pageNumberReserve`, `incrementalLayout`, `headerFooter`, `headerFooterOptions`, `editorLabel`, `extensions`, `toolbar`, `ruler`, `rulerUnit`, `rulerParts`, `rulerIndent`, `rulerOptions`, `onModeChange`, `onChange`, `onLayoutChange`, `onHeaderFooterChange`, `onPagesChange`, `onReady`, `onInvalidData`, `className`, `style`
(`toolbar` is `true` or the toolbar options of section 10. `ruler` switches the margin ruler on, `rulerUnit` is `'cm' | 'mm' | 'in' | 'pt'` and `rulerParts` is `'both' | 'top' | 'side'`; those three are off or default unless you set them. `rulerIndent` is on unless you pass `false`.)
Ref: `getValue setValue getLayout setLayout getPageCount relayout getHeaderFooter setHeaderFooter editHeaderFooter closeHeaderFooter getHeaderFooterEditing getShowPageNumbers setShowPageNumbers getSpellcheck setSpellcheck getParagraphIndent setParagraphIndent setEditable focus tiptap editor`

### `<DocsDesigner>` (Vue)

Props: the React ones without the `on...` callbacks, `className` and `style` (Vue passes `class` and `style` to the box). `value` works with `v-model:value`. Events: `change`, `update:value`, `layout-change`, `header-footer-change`, `pages-change`, `ready`, `mode-change`, `invalid-data`.
Ref: the same methods as the React ref.

### `createDocumentEditor(options)` (no component)

```js
import { createDocumentEditor } from 'docs-designer-template'
const ed = createDocumentEditor({ element: document.getElementById('app'), value: null, onChange: (v) => console.log(v) })
// ed.getValue() / ed.setValue() / ed.setLayout() / ed.destroy() ...
```

Options include `editable`, `layout`, `printOnly`, `thaiInputCheck`, `tabKey`, `tallLineOverflow`, `repeatTableHeaders`, `layoutHistory`, `keepUnknownMarks`, `keepExtraKeys`, `shrinkIndent`, `pageNumberReserve`, `incrementalLayout`, `headerFooter`, `headerFooterOptions`, `onHeaderFooterChange`, `editorLabel` (the accessible name of the page) and `onInvalidData`; the full list is the type `DocumentEditorOptions`.

---

### Long documents

What the library does (since 0.33.0, `incrementalLayout`, on by default): after an edit it measures only what changed, works out the pages in view and at the caret at once, and brings the pages further down up to date in short steps in the background. The pages break where they would if everything were measured again.

- While pages further down are waiting, the editable area has the attribute `data-ddt-pending`, and `getPageCount()` / `onPagesChange` can still give the earlier count for a moment. Printing finishes them first. In a document of more than 48 pages the background work waits until typing pauses for half a second.
- An editor that is hidden (another tab of your page, a closed dialog) keeps its pages, and lays them out again when it is shown.
- Some changes measure every page at once, and that takes longer the longer the document is: the first load and every new value, a change of paper, margins, line spacing or the width of the editor, a font or an image that arrives, and a very large paste or delete.
- If your page changes what the text on the paper looks like while the editor is open (you add a CSS rule, you switch a theme that changes sizes), the next edit notices it and measures everything again (since 0.33.1). Call `editor.relayout()` to have the pages right at once.

What stays your part:

- `onChange` and the `change` event run on every edit and get the whole document. Writing it out as text, sending it or drawing it on your page each time grows with the document: wait until typing pauses (a 300 to 1000 ms delay), as the demo does for its JSON box.
- Re-rendering a large part of your own page from `onChange` or `onPagesChange` also costs time on every key.
- Every page has a soft shadow. On a very long document a browser can spend noticeable time drawing them; `.ddt-host .ddt-pagecard { box-shadow: none }` removes them.

## 10. Toolbar and ruler

Both are optional and separate from the editor: use the `toolbar` / `ruler` attributes, or leave them out and build your own controls on the editor API.

**Toolbar.** Default buttons: text style (paragraph, heading 1-6), font, font size, bold, italic, underline, strikethrough, clear formatting, text color, inline code,
align left / center / right / Thai distribute, bullet list, numbered list, decrease / increase indent, block quote, horizontal line, table (menu), line spacing, page size and orientation, page margins, the menu "Header & footer" (since 0.30.0; it also holds the page numbers on / off entry, which was a separate button before 0.30.0: list the item `pageNumbers` to get that button back; the buttons page number, number of pages, different first page and close appear in the toolbar only while a header or footer is open),
undo, redo, and a view / edit switch. The item names are `heading`, `fontFamily`, `fontSize`, `bold`, `italic`, `underline`, `strike`, `clearFormat`, `textColor`, `code`,
`alignLeft`, `alignCenter`, `alignRight`, `alignDistribute`, `bulletList`, `orderedList`, `indentDecrease`, `indentIncrease`, `blockquote`, `horizontalRule`, `table`,
`lineSpacing`, `pageSize`, `margins`, `pageNumbers`, `headerFooter`, `differentFirstPage`, `pageNumberField`, `pageCountField`, `headerFooterClose`, `undo`, `redo`, `mode` and `separator`. Everything is an option, nothing is hard-coded:

```js
const el = document.querySelector('docs-designer-template')
el.toolbarOptions = {
  items: ['bold', 'italic', 'separator', 'alignLeft', 'alignCenter', 'alignRight', 'separator', 'undo', 'redo'], // pick and order the buttons
  fonts: [...DocsDesignerTemplate.DEFAULT_FONTS, { label: 'My Font', family: '"My Font", sans-serif', source: 'custom', group: 'Brand' }],
  fontSizes: [10, 12, 14, 18, 24], // the list of the font size menu (default 5 to 72)
  fontSizeRange: { min: 1, max: 72 }, // the range of a size typed into the font size box (kept inside 1 to 400)
  tableSize: { rows: 3, cols: 3, headerRow: true, repeatHeader: false }, // what the fields of "Insert table..." show first, the header row, and whether new tables repeat it on every page (default 3 x 3, header row, no repeat)
  tableMaxSize: { rows: 20, cols: 20 }, // the most that "Insert table..." makes (default 20 x 20; rows up to 100, columns up to 20)
  tablePicker: { rows: 8, cols: 8, maxRows: 8, maxCols: 8 }, // the size grid of the table menu (default 8 x 8, fixed; a larger maxRows / maxCols lets it grow; false = no grid)
  tableRepeatHeader: true, // false = no "Repeat header row on every page" entry in the table menu (default true)
  tableMaxDepth: 2, // how many tables may stand in each other (2 = a table in a cell of a table; 1 = none; Infinity = no limit)
  colors: [{ label: 'Brand', value: '#123456' }], // the text color menu (default: seven colors, plus "Default" which removes the color)
  labels: { bold: 'Bold' }, // every tooltip and menu text can be translated
  icons: { bold: '<svg viewBox="0 0 24 24">...</svg>' }, // replace any icon with your own `<svg>`
}
```

With npm, the same options are the type `ToolbarOptions` (exported from `docs-designer-template`; it also lists `colors`, `lineSpacings`, `marginPresets`, `pageSizes`, `defaultFontSize`, `fontSizeRange`, `tableSize`, `tableMaxSize`, `tablePicker`, `tableMaxDepth`, custom
buttons through `CustomToolbarItem`, and `webFonts`). In React: `<DocsDesigner toolbar={{ items: [...] }} />` or `toolbar` for the default one, and `onModeChange` for the view / edit switch.
Without the standalone file you can also build it yourself: `createToolbar({ element, editor, ...options })`. In TypeScript, `el.toolbarOptions` is typed as these options, so a misspelled key is a compile error.

No font file is shipped. The font menu only lists names; fonts that are not installed on the machine fall back to another font. Open fonts
(Prompt, Kanit, Roboto ...) are fetched from Google Fonts only when you opt in with `webFonts: true` or `loadGoogleFonts(document, DEFAULT_FONTS)`, see [FONTS.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/FONTS.md).

**The caret stays in view.** The toolbar and the ruler of `<docs-designer-template>` stay at the top while the pages scroll. Since 0.33.7 the caret that typing, the arrow keys, Enter, Backspace or undo move is not left under them: the page moves down by what was hidden. The same goes for a block selected as a whole, and for the table cell a selection of cells has reached with the keys (of a tall cell, its lower 150 px). Clicking and selecting with the mouse do not move it. On a touch screen it moves once the page has come to rest, about 0.3 seconds after a key. The Vue component is built on the element and does the same. The React component and `createToolbar()` do not: a bar of your own that stays over the editor is your page's to allow for. Nothing is moved when the toolbar is taller than the visible part of the screen (a small phone with its keyboard open).

**Ruler.** A ruler above the paper and a vertical one beside the page you are working on (hidden in view mode and in print). The numbers start at 0 on the margin, like a word
processor; drag the handles (or focus one and use the arrow keys) to change the page margins. `ruler-unit="cm|mm|in|pt"` chooses the scale (default `cm`),
and `ruler-parts="top"` or `ruler-parts="side"` draws only one of the two (default `both`). In React: `<DocsDesigner ruler rulerUnit="in" rulerParts="side" />`.
With plain JavaScript use `createRuler(options)` from `docs-designer-template`.
A paper wider than the room for it (A3, landscape) scrolls sideways inside the editor, and the rulers follow.

**Ruler tooltips.** Rest the pointer on a margin handle or an indent marker and its name appears. The same text is the accessible name for screen readers. Replace any of them (the rest stay English):

```js
element.rulerOptions = {                       // React: <DocsDesigner ruler rulerOptions={...} />
  labels: { left: 'ขอบซ้าย', right: 'ขอบขวา', top: 'ขอบบน', bottom: 'ขอบล่าง' },      // margin handles
  indentLabels: { firstLine: 'เยื้องบรรทัดแรก', left: 'เยื้องทั้งย่อหน้า' },                // indent markers (top row, bottom row)
  // indentGuide: false,        // no dashed line while dragging a marker
  // indentValueInput: false,   // clicking a marker does not open the box to type a distance
  // formatIndentValue: (mm, unit) => `${(mm / 10).toFixed(2)} ซม.`, // the distance in the label
}
```

`createRuler` takes `labels` and `indentLabels` directly. The colours are `--ddt-ruler-tip-bg` and `--ddt-ruler-tip-text`; the tooltip is the element `.ddt-ruler__hint` if you want to restyle or hide it.

**Margin handle colours.** The margin handles are thin lines (2px) in grey. Change them with CSS on the ruler or any parent: `--ddt-ruler-handle` (colour), `--ddt-ruler-handle-active` (while hovered or dragged) and `--ddt-ruler-handle-width` (thickness). For example `--ddt-ruler-handle: #3b82f6; --ddt-ruler-handle-width: 4px;` gives a thicker blue handle.

**Table size grid.** The table menu starts with a grid (since 0.20.0): move over it, click, and a table of that many rows and columns is inserted (on a touch screen press, drag and let go). Since 0.21.0 it is a fixed 8 x 8 grid, as in Word; `tablePicker: { rows, cols, maxRows, maxCols }` changes the cells shown and lets it grow by a row or column at its edge up to `maxRows` x `maxCols` (rows up to 100, columns up to 20), and `tablePicker: false` removes it. For a bigger table the entry under the grid, **Insert table...**, opens two fields in the menu, rows and columns, and a button Insert; they first show `tableSize` (3 x 3) and cut a larger number to `tableMaxSize` (default 20 x 20; rows can be allowed up to 100, columns up to 20, which is the most `insertTable` makes). Their texts are `labels.insertTable` (the entry; `{rows}` and `{cols}` are replaced if you use them), `labels.tableRows` and `labels.tableColumns` (`{max}` is replaced) and `labels.tableInsert`. Texts: `labels.tablePicker` (name of the grid, and the line over it while nothing is chosen) and `labels.tablePickerSize` (`{rows} × {cols}`). Change the look with CSS on the toolbar or any parent: `--ddt-tb-picker-cell` (cell width and height, default 18px), `--ddt-tb-picker-line` (lines between cells) and `--ddt-tb-picker-fill` (chosen cells), for example `--ddt-tb-picker-fill: rgba(255, 140, 0, .35);`. The header row of the new table follows `tableSize.headerRow`.

**Repeating the header row.** The table menu has "Repeat header row on every page" (since 0.22.0): a per-table switch, off by default, that draws the header rows of the table again at the top of each page it continues on (screen and print), also over the next part of a row that is itself cut by a page break (since 0.22.1; not over rows tied by a merged cell that spans rows or a row with a table in one of its cells). In print the copy over a split row stands against the table itself (its left edge and width) and the part of the row on that sheet starts with the strip, so every line of the copy lies on the lines of the table and inside the printable area (since 0.27.1; before, a Safari print cut off its top and left lines). It acts on the table at the caret, one undo step, and is greyed out outside a table, in a table without a header row and in a table inside a cell. What you can change: `tableRepeatHeader: false` leaves the entry out; `tableSize.repeatHeader: true` (or `insertTable(editor, { repeatHeader: true })`) starts new tables with it on; `labels.toggleRepeatHeader` is the text; the editor option `repeatTableHeaders: false` (web component attribute `repeat-table-headers="false"`, property `repeatTableHeaders`, React and Vue prop `repeatTableHeaders`; read when the editor is made, changing the property rebuilds the editor) never draws a copy whatever the tables say, and the saved documents keep their setting. Look: `--ddt-repeat-header-tint` (a colour laid over the cells of the copy, for example `rgba(0, 0, 0, .04)`) and `--ddt-repeat-header-opacity` (default 1), or style the rows with the class `ddt-repeat-head` (the copy is a real table row with `contenteditable="false"`, so the table's own CSS applies; over a cut row the copy stands in a `div.ddt-rh-float` over a strip of the cell, `.ddt-rh-gap`, and its rows have the same class). In the saved JSON the setting is the attribute `repeatHeader: true` on the `table` node (a table without it has no attribute). For your own button: `editor.commands.toggleRepeatHeader()`, `setRepeatHeader(true | false)` and `repeatHeaderState(editor.state)` (`true`, `false` or `null` where it does not apply). A table with a row cut between two pages is printed from a copy that the library makes just before printing (since 0.28.0), so the print has the pages of the screen: a merged cell cut at a page end no longer has the next row printed over its last lines, and a row cut over many sheets keeps its lines on the last sheet. You do nothing for it; the document is not changed, and a very long table (over a thousand rows) takes a few seconds longer to print. The tests check it in Chromium. Safari and Firefox print the copy too: a table with merged cells over seven sheets was also looked at in a Safari print (macOS 27.0.1), a Chrome 159 print (macOS) and a Firefox 162 print (Linux), all with 0.32.2 (the Safari print had one spacing flaw in a merged cell, see Known limits in the README).

**Font size.** The font size control (since 0.21.0) is a box with the size at the caret and an arrow button. Click the box, type a size (`12`, `10.5`, `10,5` or `12 pt`) and press Enter or leave the box; Escape puts the old size back. A size outside `fontSizeRange` (default 1 to 72, always inside 1 to 400) is cut to it, something that is not a size is ignored, and typing the default size (`defaultFontSize`, 16) removes the size. The arrow opens the list `fontSizes` (default 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72). A document can still hold any size from 1 to 400 pt that code or JSON sets (`fontSizeRange` is only for what is typed). The box has the class `ddt-tb-size`; its width and look follow the toolbar variables.

**Selected table cells.** Cells selected by dragging across them, by Shift+click or with Shift+arrow keys are shaded with the browser's own selection colour at 30 % opacity (not printed); the shade lies under the text and the lines of the table stay drawn (since 0.19.1; before, the lines between selected cells vanished in Chromium). Change the colour with CSS on the editor or any parent: `--ddt-cell-selection`, for example `--ddt-cell-selection: rgba(255, 200, 0, .35);`. Merge cells in the table menu needs two or more selected cells.

**Table width.** A table is as wide as the paper area or the cell that holds it, and its columns share the width equally, as in Word (since 0.20.1; before, a table asked for at least 25px for each column, so a nested table of 13 or more columns ran out of a cell of about 320px). A floor can be put back with CSS on the editor or any parent: `--ddt-table-min-width: 500px;` (default `0`). Column widths that come with the JSON (`colwidth` on cells) are kept as they are.

**Heading sizes.** H1 to H6 are 1.6, 1.35, 1.15, 1.1, 1.05 and 1 times the body size. Change any of them with CSS on the editor or any parent: `--ddt-h1-size` ... `--ddt-h6-size`, for example `--ddt-h4-size: 1.2em;`.

**Your page's CSS and the text on the paper** (since 0.32.7). The paper is a document, so it does not take the text styles of the web page around it: `text-align`, `letter-spacing`, `line-height`, `text-transform` and the like set on `body` or another wrapper, and rules for plain elements (`p`, `h1`, `td`, `ul`, `strong`, `span`, `div`, `*`), change nothing on screen or in a PDF. To style the paper on purpose, write a rule that names the editor. It must contain a class of the editor, such as `.ddt-host .ProseMirror`:

```css
.ddt-host .ProseMirror { font-family: 'Sarabun', sans-serif; font-size: 14pt; }
.ddt-host .ProseMirror h1 { letter-spacing: 1px; text-transform: uppercase; }
```

Header and footer text has its own CSS variables, `--ddt-hf-font-family`, `--ddt-hf-font-size`, `--ddt-hf-line-height` and `--ddt-hf-color`. A style you pick in the toolbar (font, size, colour, alignment) always wins.

**Indent markers.** The ruler above the page has two paragraph indent markers, one in each row so they never overlap and each is easy to grab: the **top** marker (pointing down) moves only the first line, the **bottom** marker (pointing up) moves the whole paragraph, every line together. To make a hanging indent (a number or a dash that sticks out, with the lines under it lined up), drag the top marker to the left of the bottom one: there is no separate marker for it. They stand at the indent of the paragraph the caret is in (of the first paragraph, when several are selected) and follow the caret. Drag a marker, or focus it (Tab) and press the arrow keys (1 mm; Shift: 5 mm; while dragging, Alt snaps to 0.1 mm instead of 0.5 mm). Escape cancels a drag. The paragraph changes when you let go, as one undo step; a selection of several paragraphs gets the same indent on all of them. The two indent buttons of the toolbar change the same numbers, so the markers follow them. The markers are hidden while the caret is in a list, a block quote or a table cell, because those blocks have an indent of their own.
The markers, the indent buttons and `setParagraphIndent()` share one limit: no line starts left of the left margin or closer than 10 mm to the right margin. A value outside it is adjusted. An indent already stored in a document (or left over from wider paper) is drawn within the same limit, so the markers and `getParagraphIndent()` give the indent that is drawn, while the document keeps the stored value (since 0.25.0; `shrinkIndent: false` turns it off).
They are on by default; `ruler-indent="false"` (React: `rulerIndent={false}`) leaves them out. Read or set the indent in code with `getParagraphIndent()` and `setParagraphIndent({ leftMm, firstLineMm })` (negative `firstLineMm` = hanging indent). With `createRuler` on its own they are off; switch them on with `indent: true`, tell the ruler what to show with `ruler.setIndent({ leftMm, firstLineMm })` (`null` hides them) and listen with `onIndentChange(indent, final)` (many calls with `final === false` while dragging, one with `final === true` at the end; keyboard steps and typed distances are final at once). The vertical ruler has no markers. While the indent is 0 the markers stand on the left margin handle: grab the margin handle just beside them (about 5 px each side), or focus it and use the arrow keys.

While you drag a marker you see where the text will go before you let go:

- **Dashed guide line.** A dashed line runs from the marker down the page. It ends at the bottom of the editor (`guideArea`, set by the element and by React) or of the window. Colour: `--ddt-ruler-guide`. Switch it off with `rulerOptions.indentGuide = false` (`createRuler({ indentGuide: false })`).
- **Distance label.** A small label under the ruler shows the name and the distance of the marker, in the unit of the ruler: `First line indent 1.25 cm`, `12.5 mm`, `0.49"` or `35.4 pt`. The distance is measured from the left margin, the same zero as the ruler. The name comes from `indentLabels`; to change how the distance is written (your own unit names or language) give `rulerOptions.formatIndentValue = (mm, unit) => string`. The same text is the marker's `aria-valuetext`.
- **Type an exact distance.** Click a marker without dragging it (or focus it and press Enter) and a box opens under the ruler with the current distance. Type a number in the unit of the ruler, or with a unit (`1.25`, `1,25`, `12 mm`, `0.5"`, `36 pt`), and press Enter: the marker moves there, with the same limits as dragging, as one undo step. Escape or a click elsewhere closes the box without a change; text that is not a distance keeps it open and marks it `aria-invalid`. After Enter or Escape the keyboard focus goes back to the text. On a phone, whose number keyboard may have no Enter, putting the keyboard away (✓ / Done) applies the value too, in a box opened by a finger or a pen (since 0.33.6); text that is not a distance is then dropped. Switch it off with `rulerOptions.indentValueInput = false` (`createRuler({ indentValueInput: false })`). The helpers `formatIndentValue(mm, unit)` and `parseIndentValue(text, unit)` are exported if you build your own box.
- **Size.** Each marker's hit area is `--ddt-ruler-indent-size` tall (default 12px, two rows fit the 24px ruler) and 4px wider. For bigger markers raise it together with `--ddt-ruler-thickness`.

**Keyboard shortcuts.** The editor binds the usual word processor keys (Ctrl/Cmd+B, I, U, Z, Ctrl/Cmd+Shift+L, E, R, J for the alignment, Ctrl/Cmd+Alt+1..6 for headings ...). The full table, for Windows / Linux and for Mac, is in [FEATURES.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/FEATURES.md#keyboard-shortcuts).
`Mod` means Cmd on a Mac and Ctrl elsewhere, and the toolbar tooltips write the keys for the visitor's system. The same list is exported so your own help text, menus and tests can use it:

```js
import { DEFAULT_SHORTCUTS, detectShortcutPlatform, formatShortcut, shortcutLabel } from 'docs-designer-template'

detectShortcutPlatform()             // 'mac' or 'other' (read from navigator.platform, like ProseMirror does)
shortcutLabel('bold')                // '⌘B' on a Mac, 'Ctrl+B' elsewhere
formatShortcut('Mod-Shift-z', 'mac') // '⇧⌘Z'
DEFAULT_SHORTCUTS                    // [{ id: 'bold', label: 'Bold', group: 'text', keys: 'Mod-b', source: 'tiptap' }, ...]
```

To add a shortcut of your own, or take over a built-in one, give the `extensions` option a Tiptap extension with `addKeyboardShortcuts()`; it is appended after the built-in ones and wins when the keys are the same. There is no option yet to switch one built-in shortcut off.

**Your own view / edit button.** The toolbar's view / edit switch is only one way to do it. If you leave the toolbar (or its `mode` item) out, any button of yours can switch the mode;
in the Web Component and in React the ruler and the toolbar buttons follow it by themselves (the ruler disappears in view mode).

```js
// Web Component
const el = document.querySelector('docs-designer-template')
myButton.onclick = () => { el.mode = el.mode === 'view' ? 'edit' : 'view' } // or: el.editable = false
```

```jsx
// React
const [editable, setEditable] = useState(true)
<button onClick={() => setEditable((v) => !v)}>{editable ? 'View' : 'Edit'}</button>
<DocsDesigner editable={editable} ruler />
```

With `createDocumentEditor` call `ed.setEditable(false)` / `ed.setEditable(true)`; `DocsDesigner`'s ref has `setEditable` too.

**Printing a header and a footer** (since 0.32.0). Every sheet gets its own header and footer, where the screen draws them (the first page's own header and footer with `differentFirstPage`), with the right page number and page count in the fields. Nothing is switched on or off: a document that has one prints them. The dashed lines, the "Header" and "Footer" tabs and the dimmed text of the open editing mode are never printed, and what is typed in an open header is printed as it is. While a footer has content the old page number (`showPageNumbers`) is not printed next to it; with a header only, the old number is printed as before. A document without a header and a footer prints exactly as it did in 0.31.0. Chrome, Edge and Firefox print their own header and footer (the option "Headers and footers" of the print dialog) into the margin of the sheet; that margin is only 5 mm while a header or footer is printed. With the option on (0.32.2), Chrome 159 on macOS drew only its own page number in the bottom corner, and Firefox 162 on Linux drew its title, address, page and date along the top and bottom edges; neither touched the header or footer of the document at the default distance (12.7 mm). Edge has not been tried with it. Leave the option off for a sheet that holds only the document's own header and footer. Safari 27.0.1: its own "Print headers and footers" option is harmless (the text falls outside the paper); the printed page was 6.7 % too large when nothing on it was as wide as the text area, and 0.32.0 makes the text area print at its real size.

**Quotes over pages.** A quote that goes on to the next page keeps the line at its side beside the text only, on screen and on paper (since 0.32.3). The line is the left border of `blockquote`, so your CSS sets its width, style and colour. If your CSS gives a quote more borders than the left one, the screen cuts all of them at the page end, but a print with a header or footer redraws the left one only.

**Printing.** When the person presses Ctrl+P (or your code calls `window.print()`), only the editor's pages come out. Save as PDF in Chrome and Firefox uses the document's paper size; in Safari, and on a real printer in any browser, the person chooses it in the print dialog (see "Paper size" above). On a larger paper, such as A4 for an A5 document, the text keeps the width of the document (since 0.32.4); a paper that is narrower or shorter can cut it off or add sheets. Your header, side panels, buttons, the toolbar and
the ruler are left out, even though they are on the same web page. Behind the scenes the library hides everything that is not the editor (or a box that contains it) and removes
the padding, border, size limit and clipping of the boxes around it, so the pages start at the corner of the paper and break exactly where they break on screen.
It is on by default. To switch it off and print the whole web page (the pages still break like on screen), set `print-only="false"` on the tag, `printOnly: false` in
`createDocumentEditor`, or `printOnly={false}` on `<DocsDesigner>`. Then style the rest of the page yourself with `@media print { ... }`.
If a page has several editors with this switch on, they all print, one after the other, and nothing else does.
Each of them starts on a new sheet (undo with CSS: `.ddt-root{page:auto!important;break-before:auto!important}`).
In Chrome and Edge each also prints with its own paper size and page margins. The WebKit engine of Safari uses the page margins of the last editor for all of them, and the paper chosen in the print dialog, so give them the same
if your users print from Safari; Firefox 162 on Linux does the same (it starts a new sheet for each editor, since 0.32.2 without blank sheets). You can mix editors with and without a header or footer (since 0.32.1): while one of them prints a header or
footer, Safari and Firefox get small `@page` top and bottom margins for every editor, and each makes its own top margin inside the page. Left and right margins still come from the last editor in Safari, and the paper
size from the print dialog.
Printed page numbers also start again at 1 for each editor, like on screen. Chrome and Edge print them into the bottom right corner of the paper margin, 15 mm above the bottom edge of the sheet like on screen (since 0.26.1; 10 mm before 0.27.0); with `printOnly: false`
they count the whole print job there. Safari and Firefox cannot print into the margin, so since 0.26.0 the library draws the number into the document just before printing, at
the right edge of the text area of each page, 15 mm above the bottom edge of the sheet like on screen (since 0.26.2; 10 mm before 0.27.0; the same text as on screen, so `pageNumberFormat` applies). Each number is placed from the top of its own sheet, so it stays at that height even
if Safari fits more or fewer lines on a sheet than the screen does (a page that spills onto an extra sheet has its number on the first of its sheets). In Safari and Firefox the bottom margin of the page is lowered to 5 mm while page numbers are on (since 0.26.3; never more than the distance of the number) so that the number's box stands inside the printable area; Safari moves a box that stands below it to the next sheet. The text breaks where it does on screen. A print from Safari 27 on macOS (A4) and one from Firefox 162 on Linux (since 0.32.2) have been checked; Firefox on macOS and Windows has not been tried.

Where the number stands (since 0.27.0): 15 mm above the bottom edge of the sheet by default, the same on screen, in Chrome and Edge, and in Safari and Firefox. Set the CSS variable `--ddt-page-number-bottom` on the editor or on any element around it to change it (for example `style="--ddt-page-number-bottom: 12mm"`); it takes a plain length in mm, cm, in, pt, px or pc (`calc()`, `em` and the like are ignored and 15 mm is used) and is read again at every layout and before printing, so the screen, the margin box and the number drawn for Safari and Firefox always agree. Two things protect the number (both since 0.27.0). (1) Room for the number: with the page numbers on, the text of a page stops at least as far above the bottom edge as the number needs (its distance, and not less than 14 mm, plus its line of about 4 mm: 19.2 mm at the default). With the usual bottom margins (20 mm and more, since the text already stops 3 mm above the margin) nothing changes; with a smaller one (down to 5 mm) the pages break a little earlier, on screen and in print the same, so the text never lies under the number. The margins you set, the ruler and the saved layout stay as they are, and a Chrome or Edge print raises the page's bottom margin to that room (the text does not move). It only happens while the numbers are on; `pageNumberReserve: false` / `page-number-reserve="false"` / the prop `pageNumberReserve={false}` lets the text run to the bottom margin as set, and the number can then lie over it. (2) In Safari and Firefox a distance lower than 14 mm is printed at 14 mm (the number is raised, the screen keeps the distance you set) and the console says so once: Safari Technology Preview 259 with "Print headers and footers" on keeps about 13 mm at the foot of the printable area for its own footer (measured in a PDF of the demo), and a number below that line is pushed to the next sheet (the 7 sheets of 0.26.3). Safari 27.0.1 keeps no such space, but the number is raised there too so that every Safari prints it in the same place. A distance above 14 mm is printed as set (at most a third of the sheet). When a table row is cut at the end of a page, Safari stretches the part on that sheet to the end of the printable area, so on that sheet the number can stand inside the table, against its right line; the room kept for the number makes this less likely, nothing more can be done about it.
A table that is as wide as the page is printed one pixel narrower than on screen (since 0.26.4), so its right line is drawn whole and not thinned at the edge of the paper's printable area; the lines and pages of the text do not change.
It needs the CSS selector `:has()` (Chrome 105, Safari 15.4, Firefox 121 or newer); an older browser prints the whole web page.

---

## 11. Common problems

| Symptom | Cause / fix |
| --- | --- |
| `editor.editor` is `null` | The element is not in the DOM yet or the script has not run. Wait for the `ready` event (if it may already have fired, check `if (el.editor)` first). |
| Next.js says `window is not defined` | Do not import it in a server component. Use `dynamic(..., { ssr: false })` in a client component as in section 5. |
| The text on the paper ignores your CSS (`p { ... }`, `body { text-align: ... }`) | On purpose since 0.32.7, so that the page around the editor cannot change a document. Name the editor in the rule, for example `.ddt-host .ProseMirror p { ... }`, see "Your page's CSS" in section 10. |
| Page breaks differ from another person's machine | Different fonts have different glyph widths, see `docs/FONTS.md` (load the font with `@font-face` in the **normal** page, not in a Shadow DOM; this is why our element uses the light DOM). |
| Printing or saving to PDF gives different pages | Use `window.print()` on the page that contains the editor. The library ships print CSS (margins = `@page`, page breaks = real page breaks). |
| Printing also prints my header, side panel or buttons | Update to 0.2.7 or newer: only the pages are printed by default now (see "Printing" in section 10). If you set `print-only="false"` / `printOnly: false`, the whole page is printed on purpose. A browser older than Chrome 105 / Safari 15.4 / Firefox 121 cannot hide the rest of the page. |
| The caret jumps while typing (React) | Do not call `ref.setValue()` every time `onChange` fires. Let the `value` prop handle it, or do not bind `value` at all. |
| You use a CSP (Content-Security-Policy) | The library injects `<style>` elements into the page. Allow `style-src 'unsafe-inline'` or use a nonce (there is no nonce option yet in v0). |
| TypeScript says `toggleBold` does not exist | Add `import '@tiptap/starter-kit'` to your project to load the command types, or cast at that one spot. |

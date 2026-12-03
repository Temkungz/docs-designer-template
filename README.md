# docs-designer-template

Word-like A4 page layout, pagination and ruler for browser-based document editors.
Frontend only, framework agnostic (a Tiptap-core engine with thin adapters).

> Status: the editor, A4 pagination, ruler, the `<docs-designer-template>` Web Component, the React adapter and a
> single-file browser bundle are in place. See `CHANGELOG.md` and [docs/journal/](https://github.com/Temkungz/docs-designer-template/blob/main/docs/journal).

## Scope

In: paper/page layout, pagination, ruler, Word-like typing and document formatting.

Out (belongs to the host application, never to this library): template variables and data binding,
anything tied to a database, an API or a backend, and application specific content or business rules.

## Install

```bash
npm install docs-designer-template
```

Entry points (the first three have ESM, CJS and TypeScript types; `standalone` is a plain script file):

| Import | What |
| --- | --- |
| `docs-designer-template` | `createDocumentEditor`, page/units helpers, ruler, document JSON helpers |
| `docs-designer-template/element` | the `<docs-designer-template>` Web Component (registers itself on import) |
| `docs-designer-template/react` | `<DocsDesigner />` (React >= 18, optional peer dependency) |
| `docs-designer-template/standalone` | one `<script>` file for plain HTML / PHP / Go templates (also on unpkg / jsDelivr) |

## Use

Plain HTML, no bundler:

```html
<docs-designer-template id="editor"></docs-designer-template>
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

Thai typing: repeated or stacked tone marks and vowels are refused by default (WTT 2.0 input sequence check, switchable): **[docs/THAI-INPUT.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/THAI-INPUT.md)**.

Vue, PHP, Go templates, saving to a backend (it only stores a JSON string): **[docs/USAGE.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/USAGE.md)** (copy-paste snippets; also shipped inside the npm package).
Runnable demos are in [demo/](https://github.com/Temkungz/docs-designer-template/blob/main/demo) (`npm run demo:html`, `demo/next-app`, `demo/php`, `demo/go-template`).

## Layers

`spec` < `core` < `ruler` < `element` < `react`. A layer may import only from layers below it
(enforced by ESLint, together with `import-x/no-cycle`).

| Folder | Purpose |
| --- | --- |
| `src/spec` | No DOM: units, page sizes, margins, ruler math, pagination algorithm, schema |
| `src/core` | Editor factory, extensions, measure + paginate, paper rendering |
| `src/ruler` | Vanilla ruler |
| `src/element` | Web Component |
| `src/react` | Thin React adapter |

## Develop

```bash
npm install
npm run lint && npm run typecheck && npm test
npm run build            # dist/ (ESM, CJS, d.ts) + dist/standalone/docs-designer-template.global.js
npm run test:pack        # pack, install the tarball in empty projects: ESM/CJS/types/React 18+19/standalone in Chromium
npm run test:browser     # every tests/browser/*.spec.mjs in headless Chromium
npm run test:all         # all of the above
npm run test:next-demo   # pack, install into demo/next-app, `next build`, drive it in Chromium (slow, needs network)
npm run demo:html        # http://localhost:5173
```

Rules: tests before "done"; keep the public API small; the Next.js demo consumes only the packed tarball.

## Fonts and test data

The library does not bundle any font, see [docs/FONTS.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/FONTS.md).
The test fixtures contain Thai-script sample text (a complex script without spaces between words) to exercise
line breaking, justification and combining marks. It is stored as `\uXXXX` escapes, so every file in the repository is ASCII-only.

## License

[MIT](https://github.com/Temkungz/docs-designer-template/blob/main/LICENSE). Notices for the bundled third-party packages are in `THIRD_PARTY_LICENSES.md`.
See also [docs/LICENSE-EXPLAINED.md](https://github.com/Temkungz/docs-designer-template/blob/main/docs/LICENSE-EXPLAINED.md).

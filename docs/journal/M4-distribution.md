# M4 - Distribution (usable everywhere: Web Component, React, one script file)

> Status: done and tested for real (unit tests + a real browser + installing from the tarball + `next build`).
> You do not need to know Web Components or to have published to npm before.

## 1. Goal

M0-M3 produced the "engine" (editor, A4 pagination, ruler), but users still had to write JavaScript to assemble it.
M4 makes it possible for **people using PHP, Go templates, plain HTML, Vue, React and Next.js to use it in a few lines**.

| User | Gets |
| --- | --- |
| HTML / PHP / Go | One tag `<docs-designer-template>` + the single file `docs-designer-template.global.js` (no bundler) |
| Vue / Svelte / Angular | `import 'docs-designer-template/element'`, then use the same tag |
| React / Next.js | `<DocsDesigner />` from `docs-designer-template/react` |

## 2. Steps taken, in order

| # | What | How | How it was verified |
| --- | --- | --- | --- |
| 1 | The Web Component `<docs-designer-template>` | `src/element/element.ts` is a `class extends HTMLElement` wrapping `createDocumentEditor` | `tests/unit/element.test.ts` (jsdom) + `tests/browser/element.spec.mjs` (real Chromium, typing with the keyboard) |
| 2 | An experiment on Shadow DOM before deciding | `tests/browser/element-shadow-spike.spec.mjs` prints a real PDF in both modes | The result is in section 3.2 |
| 3 | A hook for the ruler | `src/element/ruler-hook.ts` (`registerRuler`), because the element layer may not import `src/ruler` | unit test + a browser test that the `ruler` attribute shows the ruler |
| 4 | The React adapter | `src/react/docs-designer.ts` (`forwardRef`, created in an effect, destroyed in the cleanup) | `tests/unit/react-component.test.ts` + `tests/browser/react.spec.mjs` (StrictMode, typing in the middle of a sentence without the caret jumping) |
| 5 | Build 3 entry points + the standalone file | `tsup.config.ts` has two configurations (package / IIFE) | `npm run build` |
| 6 | Edit `package.json` (`exports`, `files`, `sideEffects`, peer dependencies, `unpkg`) | by hand | `npm run test:pack` |
| 7 | `test:pack` checks the real tarball | installs it in empty projects: ESM, CJS, TypeScript in 3 modes, React 18/19, loads the standalone file in Chromium | `npm run test:pack` |
| 8 | Demos | `demo/html` (automated), `demo/next-app` (`npm run test:next-demo`), `demo/php`, `demo/go-template` (copy-paste examples) | see `demo/README.md` |
| 9 | Documentation | `docs/USAGE.md` (copy-paste ready) | follow it from start to end |

## 3. Ideas you need to know

### 3.1 What a Web Component is

Every browser has a built-in way to "create your own HTML tags" (custom elements). You write a class that `extends HTMLElement`
and register a tag name (it must contain a hyphen) with `customElements.define('docs-designer-template', ...)`. After that, wherever someone writes
`<docs-designer-template>` the browser creates our object. It works in every framework, because every framework already understands "HTML tags".

Data flows in two directions, following HTML tradition:

- **In**: attributes (strings, for example `mode="view"`, `value='{...json...}'`) and properties (objects, for example `el.value = doc`).
- **Out**: events (`change`, `layoutchange`, `pageschange`, `ready`), as `CustomEvent`s that `bubble` and are `composed`, so they can be heard from outside even when nested in another component's shadow tree.

Important details that were handled:

- `el.value = ...` can be set **before** the element is in the DOM; it is queued and used when the editor is created.
- Removing the element from the DOM destroys the editor (no leaked `<style data-ddt-print>` in `<head>`); putting it back creates a new one from the latest content.
- A property set before the script registers the element (when the script loads later) is not lost (`_upgradeProperty`).
- Importing the file in Node (SSR) does not fail: `window`/`HTMLElement` are not touched at import time (it checks `typeof HTMLElement`).
- `defineDocsDesignerTemplate()` is safe to call repeatedly, and can register a second tag name (using a subclass).

### 3.2 Light DOM vs Shadow DOM, and the real experiment

- **Shadow DOM** = wraps a component in a closed box: CSS from outside cannot get in and inside CSS does not leak out (good for buttons and cards).
- **Light DOM** = children are placed in the normal DOM and can use the page's CSS directly.

We are an editor that must **print to paper exactly like the screen** and must use fonts that the app loads itself, so a real spike was written in Chromium
(`tests/browser/element-shadow-spike.spec.mjs`: the same content built in light mode and in shadow mode with `adoptedStyleSheets`, then `page.pdf()`):

| What is needed | Light DOM | Shadow DOM (`adoptedStyleSheets`) |
| --- | --- | --- |
| Page break `break-after: page` | works (4 pages as expected) | works (the same 4 pages) |
| `@page { size; margin }` (paper size / print margins) | works (the PDF is 100x100 mm as set) | **does not work**: the PDF is Letter 216x279 mm, the default |
| `@font-face` declared together with the component | works (the font is used) | **does not work** (`document.fonts` is empty, the text falls back) |

Reason: `@page` and `@font-face` are "document level" rules; inside a shadow root the browser does not apply them.
(We could put `@page` into `<head>` ourselves, but fonts declared by the user in the page would still have to live on the document side, and the user's theme CSS could not reach the document.)

**Decision: use Light DOM** (no `attachShadow`). The price: the library's CSS uses the `.ddt-` prefix and page CSS may interfere; users can override with their own CSS, which is what they want anyway.
(If Shadow DOM is ever really needed, `@page` and the fonts must be moved to `document.head` by hand.)

### 3.3 Why React needs `'use client'`

The Next.js App Router renders components on the server by default, where **there is no `window`/DOM** and `useState`/`useEffect` cannot be used.
The line `'use client'` at the top of a file tells Next.js "this file (and what it calls) runs in the browser".
We add it **only to `dist/react.js` / `dist/react.cjs`** (added after the build, because esbuild drops the line when bundling), and not to `dist/index.js`, so the calculation helpers (`mmToPx` and others) can still be imported in server components.
`test:pack` checks that the line really is at the top.

The Next.js demo also wraps it in `next/dynamic(..., { ssr: false })`, because the editor measures text on a real screen and rendering on the server has no meaning (`test:next-demo` verifies that the HTML sent by the server contains no `ProseMirror`).

### 3.4 Why a standalone IIFE file

PHP / Go templates / plain HTML have no bundler. If you wrote `import ... from 'docs-designer-template'`, the browser would not know where `@tiptap/core` is.
**IIFE** (Immediately Invoked Function Expression) = a single JavaScript file that wraps everything in a function that runs at once. It needs no module loader and works with a bare `<script src>`.

- The file is `dist/standalone/docs-designer-template.global.js` (minified ~390 KB, gzip ~120 KB, includes Tiptap and the ruler).
- Loading it does two things on its own: registers `<docs-designer-template>` and creates `window.DocsDesignerTemplate = { createDocumentEditor, ... }`.
- The entry file is `src/standalone.ts` (outside the layers, so it is the only place that can connect the element to the ruler with `registerRuler(createRuler)`).
- It is reachable as `docs-designer-template/standalone` and through CDNs thanks to the `unpkg` / `jsdelivr` fields.

### 3.5 Why the `exports` map (and `typesVersions`)

`exports` in `package.json` is the "front door": users can import only the 5 ways we open

```
"."            -> the editor / spec functions   (ESM .js, CJS .cjs, types .d.ts/.d.cts)
"./element"    -> the Web Component (registers the tag as soon as it is imported)
"./react"      -> <DocsDesigner />
"./standalone" -> the IIFE file
"./package.json"
```

- Each entry has separate `import` / `require` conditions, so ESM and CJS projects both get the right file and **the types come from the matching file** (`.d.ts` for ESM, `.d.cts` for CJS); otherwise TypeScript in `NodeNext` mode complains.
- `typesVersions` is an extra for old TypeScript modes (`moduleResolution: node10`) that do not understand `exports`. `test:pack` checks all 3 modes: `NodeNext`, `Bundler`, `Node10`.
- `sideEffects` tells a bundler "which files must not be removed even if no export is used": importing `./element` registers the tag (a side effect), so only `dist/element.*` and the standalone file are listed and everything else is `false` so it can be tree-shaken.
- The element class uses TypeScript `private` instead of `#field`, because `#` shows up in `.d.ts` and breaks projects whose target is below ES2015 (found for real while writing `test:pack`).

### 3.6 What a peer dependency is

- `dependencies` = "I need this, and npm should install it for me" (for example `@tiptap/core`).
- `peerDependencies` = "I need this, but **the user's project must provide it**, and I will use the same copy as the app".

React has to be a peer, because if the library and the app had two different copies of React, hooks would break ("Invalid hook call").
`react` and `react-dom` are set to `>=18` with `peerDependenciesMeta: { optional: true }`, so someone using only HTML/Vue is not forced to install React.
(During development `react` is a devDependency so the tests can run; that is not for users.)

## 4. React adapter: points designed correctly from the start

| Problem | Solution | Checked by |
| --- | --- | --- |
| StrictMode mounts twice -> two editors | created in `useEffect`, destroyed in the cleanup | browser test: exactly one `.ProseMirror` and one `<style data-ddt-print>` |
| A controlled `value` makes the caret jump on every character | call `setValue` only when the incoming value differs from what the editor holds (deep-equal), and skip the value just emitted through `onChange` | browser test types in the middle of `01234\|56789` and expects `01234abc56789` with the caret after `c` (removing the guard makes the test fail for real) |
| Callbacks change on every render | the latest props are kept in a ref and the editor is not re-created | unit test |
| SSR | `window` is not touched while rendering | `renderToString` in Node (React 18 and 19) in `test:pack` |
| Changing `showPageNumbers` | re-create the editor from the current content | unit test |
| layout change -> callback -> layout change loops | `setLayout` only when the patch really differs from the current layout (`isSubsetOf`) | unit test |

## 5. Limits and risks that remain (stated plainly)

- The ruler sits outside the scroll box of the paper. If the screen is narrower than A4 the paper can scroll sideways but the ruler does not follow.
- A `layout` change (margins / line spacing) fires `layoutchange`, not `change`. Users who autosave must listen to both (documented in USAGE.md).
- Each CJS entry (`index.cjs`, `element.cjs`, `react.cjs`) contains its own copy of the core code (tsup does not split chunks for CJS). If a user `require`s several entries at once there are several copies of the core. Nothing breaks (the only shared state is an id counter and a flag for the injected `<style>`, which is checked in the DOM anyway), but it is bigger. ESM users are not affected.
- The PHP / Go demos were run by hand once (PHP 8 built-in server and Go 1.24 + Chromium: save, reload, the text is still there), but they are not in CI.
- The Vue example has not been run in a real Vue app, only checked at the DOM level (see USAGE.md section 7).
- `demo/next-app` deliberately has no `package-lock.json` (the tarball hash changes on every pack).

## 6. How to check it yourself

```bash
npm install
npm run lint && npm run typecheck && npm test     # unit tests (jsdom + node SSR)
npm run build                                     # dist/*.js, *.cjs, *.d.ts and dist/standalone/*.global.js
npm run test:pack                                 # install the tarball in empty projects: ESM/CJS/types/React 18+19/standalone in Chromium
npm run test:browser                              # every tests/browser/*.spec.mjs in real Chromium
npm run test:all                                  # everything above in a row

npm run test:next-demo                            # pack + install into demo/next-app + next build + drive the real page (~30 seconds, needs network)
npm run demo:html                                 # open the demo by eye: http://localhost:5173
node tests/browser/element-shadow-spike.spec.mjs  # repeat the Shadow DOM experiment (see the `info -` lines)
```

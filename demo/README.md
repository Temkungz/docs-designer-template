# Demos

_Last edited: 2026-12-18 15:32 (Asia/Bangkok)_

There are 4 demo folders (5 pages) and one hosted copy of the main page. Each one has a different job, so you do not need to read all of them:

| Demo | What it is for | Open it when you want to... |
| --- | --- | --- |
| **`html/index.html`** (main demo) | **Show every feature** of the library in one page: toolbar with every button (text style, colour, lists, indent, quote, line, table ...), both rulers (the top one has two paragraph indent markers, with a dashed guide line, a distance label and a box to type an exact distance; hovering a marker or margin handle shows its name), page counter, page numbers (an on / off entry in the "Header & footer" menu), a keyboard shortcut table that detects the visitor's system (Cmd on a Mac, Ctrl on Windows and Linux), live JSON box, Thai sample text, light/dark theme | see what the library can do, or copy the way a plain HTML page uses it |
| **`html/bare.html`** | **The smallest possible page**: one `<docs-designer-template ruler>` tag, no toolbar, no JSON box. On purpose. | see the minimum you need (one script tag + one element) |
| **`next-app/`** | **Integration example for Next.js / React**: the React component loaded in the app router (client only), with the toolbar and ruler, a Save button that reads the JSON, and a Load JSON box | build a React or Next.js site |
| **`php/`** | **Integration example for a PHP backend**: the page is rendered by PHP, the saved JSON goes into the element, a Save button posts it back and PHP stores it in a file | use the library from a classic server-rendered site |
| **`go-template/`** | **The same idea for Go**: `html/template` renders the page, Save posts the JSON, the server keeps it in memory | use the library from a Go server |

The editor itself always runs in the browser. PHP and Go never run it: they only hand a JSON string to the page and store the JSON that comes back. That is why the PHP and Go demos are tiny.

The main demo is the only one that shows every feature. Next, PHP and Go show **how to plug the library into that language**, with the same toolbar and ruler switched on so you can see the result at once.

## Before you start (once)

1. **Node.js 22 or newer** (`node -v`). macOS: `brew install node`, or https://nodejs.org.
2. In the repository root, install the dependencies:

   ```bash
   npm install
   ```

All commands below are typed **in the repository root** (the folder that contains `package.json`) unless a step says otherwise. Every demo needs the built library; the `npm run demo:*` commands build it for you (it takes a few seconds).

## 1. Main demo and bare page (Node only)

```bash
npm run demo:html
```

- Open **http://localhost:5173** (main demo) and **http://localhost:5173/bare.html** (bare page).
- You should see: a few A4 pages with a toolbar (the page size button changes the paper) and rulers, a sample with a heading, coloured text, lists, a quote, a line, an indented paragraph and three tables (one with a row longer than a page, which carries on over the next one with the header row above it, and one of 44 rows whose header row is drawn again at the top of each page), a "Try it" panel, a "Keyboard shortcuts" table for your system, two indent markers on the top ruler when the caret is in a paragraph, a page counter and a JSON box that changes while you type. `bare.html` shows only the paper and a ruler.
- Stop with **Ctrl+C** in the terminal.
- Checked by `tests/browser/element-demo.spec.mjs` (main demo). `bare.html` has no test of its own: it is the element with the `ruler` switch only.

## 2. Next.js demo

Needs Node.js 22 or newer. The demo installs the library from a packed tarball, like a real project would.

```bash
npm run demo:next:pack        # builds the library and packs it into demo/next-app/vendor/
cd demo/next-app
npm install
npm run dev
```

- Open **http://localhost:3000**.
- You should see: a heading, the toolbar and ruler of the library, a page counter, a **Save** button (it shows how many characters of JSON it read) and a JSON box with **Load JSON**. Typing updates the JSON box.
- Stop with **Ctrl+C**. Go back to the root with `cd ../..`.
- After you change the library (`src/`), run `npm run demo:next:pack` again and restart `npm run dev`.
- Note: Next.js generates `demo/next-app/next-env.d.ts` (on `next dev` and `next build`) and may create `demo/next-app/AGENTS.md`. Neither is part of the demo; both are ignored by git, so there is nothing to undo.
- Checked end to end by `npm run test:next-demo` (about 30 s, needs network for `npm install`).

How the demo is built is described in [next-app/README.md](./next-app/README.md).

## 3. PHP demo

Needs **PHP 8 or newer** (`php -v`). macOS: `brew install php`. Nothing else (no Composer).

```bash
npm run demo:php
```

- Open **http://localhost:8080**.
- You should see: the same editor with toolbar and ruler, a short note, and a **Save** button. Type something, press Save, then reload the page: your text is still there, because PHP wrote the JSON to `demo/php/storage/document.json` (ignored by git).
- Stop with **Ctrl+C**.
- What the command does: builds the library, copies the bundle to `demo/php/vendor/`, and runs `php -S localhost:8080 -t demo/php`.
- Read `demo/php/index.php`: the comments at the top explain the three steps (one script tag, JSON into the `value` attribute, POST it back).
- If you see `"php" was not found`, install PHP first and run the command again.

## 4. Go demo

Needs **Go 1.21 or newer** (`go version`). macOS: `brew install go`.

```bash
npm run demo:go
```

- Open **http://localhost:8081**.
- You should see: the same editor with toolbar and ruler, a short note and a **Save** button. Type, press Save, reload: the text stays, because the Go server keeps the JSON in memory (it is lost when you stop the server; use a database in a real app).
- Stop with **Ctrl+C**.
- What the command does: builds the library, copies the bundle to `demo/go-template/static/`, and runs `go run .` in `demo/go-template`.
- Read `demo/go-template/main.go`: the comments at the top explain the same three steps.
- If you see `"go" was not found`, install Go first and run the command again.

## Common problems

| You see | Why | Fix |
| --- | --- | --- |
| `dist/standalone is missing` | The library is not built yet | use the `npm run demo:*` command (it builds), or run `npm run build` |
| `EADDRINUSE` / "port already in use" | The port is taken (often by the same demo started twice) | stop the other server with Ctrl+C, or close that terminal |
| Blank page, console says the element is not defined | The bundle was not copied next to the page | start the demo with its `npm run demo:*` command, not by opening the file directly |
| Next.js: `EINTEGRITY` while `npm install` | An old `demo/next-app/package-lock.json` from an earlier pack | delete `demo/next-app/package-lock.json` and run `npm install` again |

`npm run dev` is **not** a demo: it is `tsup --watch` (rebuilds `dist/` when you edit `src/`) and starts no web server.

## The hosted demo (claude.ai)

The hosted demo is the main demo, not a separate page: `demo/html/index.html` with three changes made by hand when it is published, so the one file can run on its own:

1. `<script src="./vendor/docs-designer-template.global.js"></script>` is replaced by `<script>` + the contents of `dist/standalone/docs-designer-template.global.js` + `</script>`.
2. `__VERSION__` is replaced by the version from `package.json` (`serve.mjs` does the same when you run it locally).
3. A `<meta name="claude:search" content="...">` tag is added right after `<title>`: two to four plain sentences about the page (under 600 characters). The hosting platform asks for it on every page it publishes. It is only for the hosted copy, so it is not in `demo/html/index.html`; reuse the text of the description tag there.

Anything you see in the hosted demo therefore also runs from a clone of this repository with `npm run demo:html`. Change the demo here first, then publish it again.

The main demo's code is the guide for your own page: the toolbar is configured through `el.toolbarOptions` (here: one extra font group), the document is set through `el.value`, and the page reads `getValue()`, `getPageCount()` and the `change` / `layoutchange` / `pageschange` events.

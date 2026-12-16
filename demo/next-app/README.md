# Next.js demo (app router)

**What it is for:** a small example of using the library in a Next.js (app router) site: the React component with the toolbar and ruler switched on, a Save button that reads the document JSON, and a Load JSON box.
It is not a feature showcase (that is the main demo, `demo/html/index.html`). See [../README.md](../README.md) for all demos.

Consumes the library **only from an `npm pack` tarball** (never from `src/`), the way a real project would. Needs Node.js 20 or newer.

```bash
# from the repo root: build + pack into demo/next-app/vendor/, then install and run
npm run demo:next:pack
cd demo/next-app
npm install
npm run dev        # http://localhost:3000 (stop with Ctrl+C)
npm run build      # must pass: type-check + production build
```

How it is wired:

- `app/page.tsx` is a **server** component and only renders `<Editor />`.
- `app/Editor.tsx` is a **client** component (`'use client'`). It loads the editor with
  `next/dynamic(..., { ssr: false })` because the editor needs the browser (DOM, layout measuring).
- `app/DesignerClient.tsx` imports `DocsDesigner` from `docs-designer-template/react`.
  `next/dynamic` does not forward `ref`, so the handle is passed as the normal prop `handleRef`.
- The toolbar and the ruler are the library's own (`toolbar` and `ruler` props); the demo has no buttons of its own for formatting.
- `onInvalidData` shows what the editor could not use when you press Load JSON (for example a top margin of `-5`, which the editor repairs to `5`). Without it the report only goes to `console.warn`.

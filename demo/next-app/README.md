# Next.js demo (app router)

Consumes the library **only from an `npm pack` tarball** (never from `src/`), the way a real project would.

```bash
# from the repo root: build + pack into demo/next-app/vendor/, then install and run
npm run demo:next:pack
cd demo/next-app
npm install
npm run dev        # http://localhost:3000
npm run build      # must pass: type-check + production build
```

How it is wired:

- `app/page.tsx` is a **server** component and only renders `<Editor />`.
- `app/Editor.tsx` is a **client** component (`'use client'`). It loads the editor with
  `next/dynamic(..., { ssr: false })` because the editor needs the browser (DOM, layout measuring).
- `app/DesignerClient.tsx` imports `DocsDesigner` from `docs-designer-template/react`.
  `next/dynamic` does not forward `ref`, so the handle is passed as the normal prop `handleRef`.
- The toolbar calls `handle.tiptap.chain().focus().toggleBold().run()` and friends (commands that do not
  exist, e.g. `setTextAlign` without the extension, are skipped).

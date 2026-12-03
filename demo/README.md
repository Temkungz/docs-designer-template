# Demos

| Folder | What | Verified by |
| --- | --- | --- |
| `html/` | Plain HTML + the standalone `<script>`; toolbar, page counter, JSON box, mode toggle | `tests/browser/element-demo.spec.mjs` (automated) |
| `next-app/` | Next.js app router, `docs-designer-template/react` through `next/dynamic` (`ssr:false`), installed from the packed tarball | `npm run test:next-demo` (automated, ~30 s) |
| `php/` | PHP page that puts stored JSON into the element and posts it back | copy-paste example, **not in CI** (smoke-tested by hand) |
| `go-template/` | Go `html/template` doing the same | copy-paste example, **not in CI** (smoke-tested by hand) |

All of them need the built bundle first (`npm run build`).

```bash
npm run demo:html          # http://localhost:5173
npm run demo:next:pack     # then: cd demo/next-app && npm install && npm run dev
```
PHP and Go: see the header comment of `php/index.php` and `go-template/main.go`.

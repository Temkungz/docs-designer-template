# M0 - Project skeleton (a beginner's notebook)

## What was done
An empty npm library skeleton that can **build, test, lint and be installed from an `npm pack` file** before any feature was written.

## How and why
| What | Why |
| --- | --- |
| `package.json` with `exports`, `main`, `module`, `types`, `files` | `exports` is the "front door" of the package: it says which file someone gets when they write `import 'docs-designer-template'` (ESM) or `require(...)` (CJS). Without it, users may import internal files that were never meant to be public. |
| `tsup` builds `dist/` as ESM (`.js`), CJS (`.cjs`) and types (`.d.ts`) | Many projects still mix `require` and `import`. Shipping only one format would lock some users out. |
| TypeScript in `strict` mode | The editor of whoever uses the library warns them when they pass a value of the wrong type. |
| Vitest | Very fast unit tests that run in Node (no browser needed). |
| ESLint + `import-x/no-cycle` + a rule that forbids imports across layers | Layer order is spec < core < ruler < element < react: a lower layer must never import a higher one. If layers get mixed, they can no longer be separated later (for example `spec` must run in Node without a DOM). |
| `scripts/pack-test.mjs` | **The most important part of M0**: it packs a tarball, installs it in an empty project, uses it as ESM and as CJS and compiles real TypeScript against it. This proves that what a user receives works, not only that it works inside our own folder. |
| A Next.js demo that installs only from the tarball | It imitates a real user who has no way to reach our `src/`. |

## Terms worth knowing
- **tarball (`.tgz`)** = the zip file of the package that `npm pack` creates. It is exactly what gets uploaded to npm.
- **ESM / CJS** = the two import systems of JavaScript (`import` and `require`). A good library supports both.
- **peerDependencies vs dependencies** = for a normal dependency npm installs it for us; a peer dependency means "the user installs it", used when the library must share one copy with the app (for example React).

## How to check it yourself
```bash
npm install
npm run lint && npm run typecheck && npm test
npm run build
npm run test:pack
```

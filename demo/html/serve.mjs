// Tiny static server for demo/html (Node only, no dependencies).
//   npm run demo:html            -> http://localhost:5173
// It copies dist/standalone/docs-designer-template.global.js to demo/html/vendor/ first, so the page can use
// a plain relative <script src="./vendor/...">. In your own site you would copy that file next to your pages
// (or load it from a CDN: https://cdn.jsdelivr.net/npm/docs-designer-template/dist/standalone/docs-designer-template.global.js).
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'

const here = import.meta.dirname
const repo = resolve(here, '../..')
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css' }

export function copyBundle() {
  const from = join(repo, 'dist/standalone/docs-designer-template.global.js')
  if (!existsSync(from)) throw new Error('dist/standalone is missing. Run `npm run build` first (or use `npm run demo:html`).')
  mkdirSync(join(here, 'vendor'), { recursive: true })
  copyFileSync(from, join(here, 'vendor/docs-designer-template.global.js'))
}

// The pages may contain the placeholder __VERSION__; it becomes the version from package.json (the hosted demo gets the same replacement).
export function servedBody(file) {
  const body = readFileSync(file)
  if (extname(file) !== '.html') return body
  const { version } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'))
  return body.toString('utf8').replaceAll('__VERSION__', version)
}

export function startServer(port = 5173, { copy = true } = {}) {
  if (copy) copyBundle()
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const rel = normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)).replace(/^(\.\.[/\\])+/, '')
    const file = join(here, rel)
    if (!file.startsWith(here) || !existsSync(file)) {
      res.writeHead(404).end('not found')
      return
    }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(servedBody(file))
  })
  return new Promise((ok) => server.listen(port, () => ok(server)))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const server = await startServer(Number(process.env.PORT) || 5173)
  console.log(`demo: http://localhost:${server.address().port}`)
}

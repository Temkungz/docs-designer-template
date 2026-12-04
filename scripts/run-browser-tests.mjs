// Runs every tests/browser/**/*.spec.mjs one after another (headless Chromium, see tests/browser/_shared).
// Exit code is non-zero when any spec fails. Usage: npm run test:browser [-- <substring filter>]
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dir = join(root, 'tests/browser')
const filter = process.argv[2]

function find(d) {
  return readdirSync(d)
    .sort()
    .flatMap((name) => {
      const p = join(d, name)
      if (statSync(p).isDirectory()) return name.startsWith('_') || name === '__screens__' ? [] : find(p)
      return name.endsWith('.spec.mjs') ? [p] : []
    })
}

// perf-*.spec.mjs takes minutes (300-page documents): only with `npm run test:perf` or when named explicitly.
const specs = find(dir).filter((p) => (!filter || p.includes(filter)) && (filter || !p.includes('perf-')))
const failed = []
const skipped = []
const engine = process.env.DDT_BROWSER || 'chromium'
for (const spec of specs) {
  const rel = relative(root, spec)
  if (engine !== 'chromium' && readFileSync(spec, 'utf8').slice(0, 400).includes('// @chromium-only')) {
    console.log(`\n=== ${rel}\n  skip - needs Chromium (running ${engine})`)
    skipped.push(rel)
    continue
  }
  console.log(`\n=== ${rel}`)
  const r = spawnSync(process.execPath, [spec], { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) failed.push(rel)
}
console.log(`\n${specs.length - failed.length - skipped.length}/${specs.length - skipped.length} browser specs passed` + (skipped.length ? ` (${skipped.length} skipped: ${skipped.join(', ')})` : ''))
if (failed.length) {
  console.log('failed:', failed.join(', '))
  process.exit(1)
}

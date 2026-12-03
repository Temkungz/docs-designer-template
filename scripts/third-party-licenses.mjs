// Writes THIRD_PARTY_LICENSES.md: the license text of every production dependency (they are bundled into
// dist/standalone/*.global.js, so their notices must travel with it). Run: node scripts/third-party-licenses.mjs
import { execSync } from 'node:child_process'
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dirs = execSync('npm ls --omit=dev --all --parseable --long=false', { encoding: 'utf8' })
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && l.includes('node_modules'))
const seen = new Map()
for (const dir of dirs) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const key = `${pkg.name}@${pkg.version}`
  if (seen.has(key)) continue
  const file = readdirSync(dir).find((f) => /^licen[sc]e(\.md|\.txt)?$/i.test(f))
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : '(no license file shipped; see package.json)'
  seen.set(key, { license: typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license), text })
}
let out = '# Third-party licenses\n\nThe standalone browser bundle and the npm package depend on the following open-source packages.\n\n'
for (const [key, { license, text }] of [...seen].sort(([a], [b]) => a.localeCompare(b))) {
  out += `## ${key} (${license})\n\n\`\`\`\n${text}\n\`\`\`\n\n`
}
writeFileSync('THIRD_PARTY_LICENSES.md', out)
console.log(`wrote THIRD_PARTY_LICENSES.md for ${seen.size} packages`)

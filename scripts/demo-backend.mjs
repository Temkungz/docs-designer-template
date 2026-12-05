// Starts the PHP or the Go demo in one command:  npm run demo:php   /   npm run demo:go
// It copies the built bundle next to the demo (the demo pages load it as a plain <script>), checks that PHP / Go is
// installed (with a friendly message if not) and starts the server. Stop it with Ctrl+C.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const bundle = join(root, 'dist/standalone/docs-designer-template.global.js')

const demos = {
  php: {
    tool: 'php',
    versionArgs: ['-v'],
    install: 'macOS: brew install php   |   other systems: https://www.php.net/downloads',
    needs: 'PHP 8 or newer',
    copyTo: join(root, 'demo/php/vendor'),
    cmd: ['php', ['-S', 'localhost:8080', '-t', 'demo/php'], root],
    url: 'http://localhost:8080',
  },
  go: {
    tool: 'go',
    versionArgs: ['version'],
    install: 'macOS: brew install go   |   other systems: https://go.dev/dl/',
    needs: 'Go 1.21 or newer',
    copyTo: join(root, 'demo/go-template/static'),
    cmd: ['go', ['run', '.'], join(root, 'demo/go-template')],
    url: 'http://localhost:8081',
  },
}

const which = process.argv[2]
const demo = demos[which]
if (!demo) {
  console.error(`Usage: node scripts/demo-backend.mjs php|go`)
  process.exit(1)
}
if (!existsSync(bundle)) {
  console.error('dist/standalone is missing. Run `npm run build` first (the npm scripts demo:php and demo:go do it for you).')
  process.exit(1)
}
if (spawnSync(demo.tool, demo.versionArgs, { stdio: 'ignore' }).status !== 0) {
  console.error(`\n"${demo.tool}" was not found on this computer. This demo needs ${demo.needs}.\nInstall it first (${demo.install}), then run this command again.`)
  process.exit(1)
}
mkdirSync(demo.copyTo, { recursive: true })
copyFileSync(bundle, join(demo.copyTo, 'docs-designer-template.global.js'))
console.log(`\nOpen ${demo.url}  (stop the server with Ctrl+C)\n`)
const [bin, args, cwd] = demo.cmd
const child = spawn(bin, args, { cwd, stdio: 'inherit' })
child.on('exit', (code) => process.exit(code ?? 0))
process.on('SIGINT', () => child.kill('SIGINT'))

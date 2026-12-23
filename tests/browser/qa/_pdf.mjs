// Shared by the QA specs that read a PDF of the page as the browser prints it (Chromium: page.pdf; needs pdftoppm and pdftotext). Not a spec itself.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const PT = 72 / 25.4
export const DPI = 288
export const K = DPI / 72

/** Pixels of the ink of every sheet: [{ w, h, ink(x, y) }], from a PDF of the page as the browser prints it. */
export function sheetsOf(pdf) {
  const dir = mkdtempSync(join(tmpdir(), 'ddt-rhp-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    execFileSync('pdftoppm', ['-r', String(DPI), '-gray', join(dir, 'o.pdf'), join(dir, 'p')])
    const bbox = execFileSync('pdftotext', ['-bbox', join(dir, 'o.pdf'), '-'], {
      encoding: 'utf8',
    })
    const words = bbox
      .split('<page ')
      .slice(1)
      .map((s) =>
        [...s.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({
          x0: +m[1],
          y0: +m[2],
          x1: +m[3],
          y1: +m[4],
          t: m[5],
        })),
      )
    return readdirSync(dir)
      .filter((f) => f.endsWith('.pgm'))
      .sort()
      .map((f, i) => {
        const buf = readFileSync(join(dir, f))
        // P5 <w> <h> 255 \n then the bytes
        const head = buf
          .subarray(0, 40)
          .toString('latin1')
          .match(/^P5\s+(\d+)\s+(\d+)\s+255\s/)
        const w = +head[1]
        const h = +head[2]
        const data = buf.subarray(head[0].length)
        return {
          w,
          h,
          words: words[i] ?? [],
          ink: (x, y) => data[y * w + x] < 160,
        }
      })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

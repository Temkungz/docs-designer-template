import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { rulerCss } from '../../src/ruler/css.js'

describe('ruler css', () => {
  it('the TS string constant equals src/styles/ruler.css (keep them in sync)', () => {
    const file = readFileSync(new URL('../../src/styles/ruler.css', import.meta.url), 'utf8')
    expect(rulerCss).toBe(file)
  })

  it('uses only custom properties with fallbacks and no external resources', () => {
    expect(rulerCss).not.toMatch(/@import|url\(/)
    expect(rulerCss).toContain('var(--ddt-ruler-handle,')
    expect(rulerCss).toContain('var(--ddt-ruler-handle-width, 2px)')
    expect(rulerCss).not.toContain('#3b82f6')
  })
})

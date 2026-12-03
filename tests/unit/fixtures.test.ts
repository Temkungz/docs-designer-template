import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateDocument, type JsonNode } from '../../src/spec/index.js'
import { FIXTURE_NAMES, fixtures, loadFixture } from '../fixtures/index.js'

const root = join(import.meta.dirname, '..', '..')

const textLength = (node: JsonNode): number => (typeof node.text === 'string' ? node.text.length : (node.content ?? []).reduce((n, c) => n + textLength(c), 0))
const countTypes = (node: JsonNode, type: string): number => (node.type === type ? 1 : 0) + (node.content ?? []).reduce((n, c) => n + countTypes(c, type), 0)

describe('fixtures', () => {
  it('has the expected set of files', () => {
    expect(FIXTURE_NAMES).toHaveLength(10)
    expect(Object.keys(fixtures).sort()).toEqual([...FIXTURE_NAMES].sort())
  })

  it('are all valid doc@1 documents', () => {
    for (const name of FIXTURE_NAMES) expect(validateDocument(loadFixture(name)), name).toEqual({ ok: true, errors: [] })
  })

  it('on disk are exactly what scripts/make-fixtures.mjs generates (deterministic)', () => {
    const out = execFileSync(process.execPath, [join(root, 'scripts', 'make-fixtures.mjs'), '--check'], { encoding: 'utf8' })
    expect(out).toContain('up to date')
  })

  it('cover what they promise', () => {
    // ~1500 Thai characters fit on one A4 page at 16pt, so these sizes mean "several pages" / "more than a page".
    expect(textLength(fixtures['long-thai'].content)).toBeGreaterThan(9000)
    expect(fixtures['long-paragraph'].content.content?.[0] && textLength(fixtures['long-paragraph'].content.content[0])).toBeGreaterThan(3000)
    expect(textLength(fixtures.short.content)).toBeLessThan(800)
    expect(countTypes(fixtures.table.content, 'tableCell')).toBeGreaterThan(5)
    expect(countTypes(fixtures.lists.content, 'bulletList')).toBeGreaterThanOrEqual(2)
    expect(countTypes(fixtures.lists.content, 'orderedList')).toBe(1)
    expect(countTypes(fixtures.headings.content, 'heading')).toBeGreaterThanOrEqual(4)
    expect(countTypes(fixtures['tabs-indents'].content, 'tabStop')).toBeGreaterThanOrEqual(3)
    expect(JSON.stringify(fixtures['mixed-font-sizes'])).toContain('"fontSize":28')
    expect(JSON.stringify(fixtures['unknown-nodes'])).toContain('widgetBadge')
    expect(fixtures.empty.content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] })
  })
})

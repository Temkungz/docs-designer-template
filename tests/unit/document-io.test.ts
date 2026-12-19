import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LAYOUT,
  KNOWN_MARK_TYPES,
  KNOWN_NODE_TYPES,
  fromEditorContent,
  normalizeDocument,
  toEditorContent,
  validateDocument,
  type JsonNode,
} from '../../src/spec/index.js'
import { FIXTURE_NAMES, loadFixture } from '../fixtures/index.js'

const doc = (...content: JsonNode[]): JsonNode => ({ type: 'doc', content })
const p = (text: string): JsonNode => ({ type: 'paragraph', content: [{ type: 'text', text }] })

describe('toEditorContent / fromEditorContent', () => {
  it('replaces unknown blocks and inline nodes by opaque nodes carrying the raw JSON', () => {
    const block = { type: 'customWidget', attrs: { a: [1, { b: null }] }, content: [p('inner')] }
    const inline = { type: 'widgetBadge', attrs: { badgeKey: 'k' } }
    const input = doc(block, { type: 'paragraph', content: [{ type: 'text', text: 'x' }, inline] })
    const out = toEditorContent(input)
    expect(out.content?.[0]).toEqual({ type: 'unknownBlock', attrs: { raw: block } })
    expect(out.content?.[1]?.content?.[1]).toEqual({ type: 'unknownInline', attrs: { raw: inline } })
    expect(fromEditorContent(out)).toEqual(input)
  })

  it('does not mutate the input and does not share references with it', () => {
    const input = doc({ type: 'customWidget', attrs: { list: [1, 2] } })
    const snapshot = JSON.parse(JSON.stringify(input))
    const out = toEditorContent(input)
    expect(input).toEqual(snapshot)
    const raw = out.content?.[0]?.attrs?.raw as JsonNode
    expect(raw).not.toBe(input.content?.[0])
    ;(raw.attrs?.list as number[]).push(3)
    expect(input).toEqual(snapshot)
  })

  it('makes the whole container opaque when an unknown child would break the schema', () => {
    const list = { type: 'bulletList', content: [{ type: 'listItem', content: [p('a')] }, { type: 'noteItem' }] }
    const table = { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'weirdCell' }] }] }
    const item = { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'customWidget' }, p('x')] }] }
    const input = doc(list, table, item)
    const out = toEditorContent(input)
    expect(out.content?.map((n) => n.type)).toEqual(['unknownBlock', 'unknownBlock', 'unknownBlock'])
    expect(fromEditorContent(out)).toEqual(input)
  })

  it('keeps unknown nodes that are allowed where they are (inside a blockquote, a table cell, after the first list paragraph)', () => {
    const input = doc(
      { type: 'blockquote', content: [p('q'), { type: 'customWidget' }] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('c'), { type: 'customWidget' }] }] }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('a'), { type: 'customWidget' }] }] },
    )
    const out = toEditorContent(input)
    expect(out.content?.map((n) => n.type)).toEqual(['blockquote', 'table', 'bulletList'])
    expect(out.content?.[0]?.content?.[1]?.type).toBe('unknownBlock')
    expect(fromEditorContent(out)).toEqual(input)
  })

  it('carries unknown marks on their text as unknownMark and gives them back as they came', () => {
    const input = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'hi', marks: [{ type: 'bold' }, { type: 'mysteryMark', attrs: { x: 1 } }] }, { type: 'text', text: 'only unknown', marks: [{ type: 'mysteryMark' }] }],
    })
    const reports: string[] = []
    const out = toEditorContent(input, undefined, (message) => reports.push(message))
    expect(out.content?.[0]?.content).toEqual([
      { type: 'text', text: 'hi', marks: [{ type: 'bold' }, { type: 'unknownMark', attrs: { raw: { type: 'mysteryMark', attrs: { x: 1 } } } }] },
      { type: 'text', text: 'only unknown', marks: [{ type: 'unknownMark', attrs: { raw: { type: 'mysteryMark' } } }] },
    ])
    expect(reports).toEqual([])
    expect(fromEditorContent(out)).toEqual(input)
  })

  it('drops unknown marks, keeping the text and the known marks, when the editor has no unknownMark', () => {
    const input = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'hi', marks: [{ type: 'bold' }, { type: 'mysteryMark', attrs: { x: 1 } }] }, { type: 'text', text: 'only unknown', marks: [{ type: 'mysteryMark' }] }],
    })
    const known = { nodes: KNOWN_NODE_TYPES, marks: new Set([...KNOWN_MARK_TYPES].filter((name) => name !== 'unknownMark')), textblocks: new Set(['paragraph', 'heading']), repeatableMarks: new Set<string>() }
    const out = toEditorContent(input, known)
    expect(out.content?.[0]?.content).toEqual([
      { type: 'text', text: 'hi', marks: [{ type: 'bold' }] },
      { type: 'text', text: 'only unknown' },
    ])
  })

  it('wraps a mark that is itself called unknownMark in the input, so it comes back as it went in', () => {
    const input = doc({ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'unknownMark', attrs: { raw: { type: 'link' } } }] }] })
    expect(fromEditorContent(toEditorContent(input))).toEqual(input)
  })

  it('gives back nothing for an unknownMark that carries nothing usable', () => {
    const marks = [{ type: 'unknownMark', attrs: { raw: 5 } }, { type: 'unknownMark' }, { type: 'bold' }]
    const out = fromEditorContent(doc({ type: 'paragraph', content: [{ type: 'text', text: 'x', marks }] }))
    expect(out.content?.[0]?.content?.[0]?.marks).toEqual([{ type: 'bold' }])
  })

  it('keeps only the first mark of each type so the editor schema accepts the text', () => {
    const input = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'dup', marks: [{ type: 'bold' }, { type: 'italic' }, { type: 'bold' }] }],
    })
    const out = toEditorContent(input)
    expect(out.content?.[0]?.content?.[0]?.marks).toEqual([{ type: 'bold' }, { type: 'italic' }])
  })

  it('treats a node without a string type as unknown', () => {
    const input = doc({ attrs: { weird: true } }, { type: 'paragraph', content: [{ text: 'no type' }] })
    const out = toEditorContent(input)
    expect(out.content?.[0]?.type).toBe('unknownBlock')
    expect(out.content?.[1]?.content?.[0]?.type).toBe('unknownInline')
    expect(fromEditorContent(out)).toEqual(input)
  })

  it('removes an opaque node whose raw is missing instead of crashing', () => {
    const out = fromEditorContent(doc({ type: 'unknownBlock', attrs: { raw: null } }, p('kept')))
    expect(out.content).toEqual([p('kept')])
  })

  it('is the identity for documents that only contain known content', () => {
    for (const name of FIXTURE_NAMES) {
      if (name === 'unknown-nodes') continue
      const { content } = loadFixture(name)
      expect(toEditorContent(content)).toEqual(content)
    }
  })

  it('round-trips every fixture exactly', () => {
    for (const name of FIXTURE_NAMES) {
      const { content } = loadFixture(name)
      expect(fromEditorContent(toEditorContent(content)), name).toEqual(content)
    }
  })

  it('round-trips deeply nested unknown content (property style check)', () => {
    let nested: JsonNode = { type: 'deepUnknown', attrs: { leaf: 'ok' } }
    for (let i = 0; i < 40; i += 1) nested = { type: i % 2 ? 'wrapA' : 'wrapB', attrs: { i, s: '\u0e01'.repeat(i) }, content: [nested] }
    const input = doc(nested, p('after'))
    expect(fromEditorContent(toEditorContent(input))).toEqual(input)
  })

  it('exports the known type sets', () => {
    expect(KNOWN_NODE_TYPES.has('paragraph')).toBe(true)
    expect(KNOWN_NODE_TYPES.has('customWidget')).toBe(false)
    expect(KNOWN_MARK_TYPES.has('bold')).toBe(true)
  })
})

describe('normalizeDocument', () => {
  const empty = { version: 'doc@1', layout: DEFAULT_LAYOUT, content: { type: 'doc', content: [{ type: 'paragraph' }] } }

  it.each([[null], [undefined], [42], ['text'], [true], [[]], [[1, 2]]])('turns %j into an empty valid document', (input) => {
    const out = normalizeDocument(input)
    expect(out).toEqual(empty)
    expect(validateDocument(out).ok).toBe(true)
  })

  it('wraps plain editor JSON into a doc@1 document with the default layout', () => {
    const plain = doc(p('\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35'))
    const out = normalizeDocument(plain)
    expect(out).toEqual({ version: 'doc@1', layout: DEFAULT_LAYOUT, content: plain })
  })

  it('wraps plain editor JSON that has no content at all', () => {
    expect(normalizeDocument({ type: 'doc' }).content).toEqual(empty.content)
  })

  it('fills in a missing version and layout, and clamps layout values', () => {
    const out = normalizeDocument({ content: doc(p('x')), layout: { marginsMm: { top: 9999, left: -5 }, lineHeight: 'abc' } })
    expect(out.version).toBe('doc@1')
    expect(out.layout.marginsMm.top).toBe(60)
    expect(out.layout.marginsMm.left).toBe(5)
    expect(out.layout.marginsMm.right).toBe(DEFAULT_LAYOUT.marginsMm.right)
    expect(out.layout.lineHeight).toBe(DEFAULT_LAYOUT.lineHeight)
    expect(out.layout.size).toBe('A4')
  })

  it('replaces non-object content safely', () => {
    for (const content of [null, 5, 'string', true]) {
      expect(normalizeDocument({ version: 'doc@1', content }).content).toEqual(empty.content)
    }
  })

  it('accepts an array of nodes as content and a single non-doc node', () => {
    expect(normalizeDocument({ content: [p('a'), 3, p('b')] }).content).toEqual(doc(p('a'), p('b')))
    expect(normalizeDocument({ content: p('solo') }).content).toEqual(doc(p('solo')))
  })

  it('drops structurally invalid nodes inside content but keeps the rest (including unknown types)', () => {
    const out = normalizeDocument({
      content: doc(
        p('keep'),
        // @ts-expect-error deliberately broken
        'junk',
        { type: 42 },
        { type: 'text' },
        { type: 'customWidget', attrs: 'bad', content: 'bad', extra: { n: 1 } },
        { type: 'paragraph', content: [{ type: 'text', text: 5 }, { type: 'text', text: 'ok', marks: [{ type: 'bold' }, { nope: 1 }, 'x'] }] },
      ),
    })
    expect(out.content.content).toEqual([
      p('keep'),
      { type: 'customWidget', extra: { n: 1 } },
      { type: 'paragraph', content: [{ type: 'text', text: 'ok', marks: [{ type: 'bold' }] }] },
    ])
  })

  it('does not mutate the input and returns a copy', () => {
    const input = { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 }, content: doc(p('x')) }
    const snapshot = JSON.parse(JSON.stringify(input))
    const out = normalizeDocument(input)
    expect(input).toEqual(snapshot)
    expect(out.content).not.toBe(input.content)
    expect(out).toEqual(input)
  })

  it('survives cyclic and extremely deep input', () => {
    const cyclic: Record<string, unknown> = { type: 'doc', content: [] }
    ;(cyclic.content as unknown[]).push(cyclic)
    expect(() => normalizeDocument({ content: cyclic })).not.toThrow()
    let deep: JsonNode = { type: 'paragraph' }
    for (let i = 0; i < 5000; i += 1) deep = { type: 'blockquote', content: [deep] }
    expect(() => normalizeDocument({ content: doc(deep) })).not.toThrow()
    expect(validateDocument(normalizeDocument({ content: doc(deep) })).ok).toBe(true)
  })

  it('is idempotent on every fixture', () => {
    for (const name of FIXTURE_NAMES) {
      const fixture = loadFixture(name)
      const once = normalizeDocument(fixture)
      expect(once, name).toEqual(fixture)
      expect(normalizeDocument(once), name).toEqual(once)
    }
  })
})

describe('validateDocument', () => {
  const valid = () => loadFixture('short')

  it('accepts every fixture, including the one with unknown nodes', () => {
    for (const name of FIXTURE_NAMES) expect(validateDocument(loadFixture(name)), name).toEqual({ ok: true, errors: [] })
  })

  it('rejects non-objects', () => {
    for (const input of [null, undefined, 1, 'x', [], true]) {
      const r = validateDocument(input)
      expect(r.ok).toBe(false)
      expect(r.errors.length).toBeGreaterThan(0)
    }
  })

  it('reports a wrong or missing version', () => {
    expect(validateDocument({ ...valid(), version: 'doc@9' }).errors[0]).toMatch(/^version/)
    const { version: _omit, ...rest } = valid()
    void _omit
    expect(validateDocument(rest).errors[0]).toMatch(/^version/)
  })

  it('reports layout problems one by one', () => {
    const r = validateDocument({ ...valid(), layout: { size: 'A0', marginsMm: { top: 1, right: 'x', bottom: 20 }, lineHeight: 99 } })
    expect(r.ok).toBe(false)
    expect(r.errors.join('\n')).toMatch(/layout\.size/)
    expect(r.errors.join('\n')).toMatch(/layout\.lineHeight/)
    expect(r.errors.join('\n')).toMatch(/marginsMm\.top/)
    expect(r.errors.join('\n')).toMatch(/marginsMm\.right/)
    expect(r.errors.join('\n')).toMatch(/marginsMm\.left/)
    expect(validateDocument({ ...valid(), layout: 'nope' }).errors).toContain('layout: must be an object')
    expect(validateDocument({ version: 'doc@1', content: doc(p('x')) }).errors).toContain('layout: is required')
  })

  it('reports content problems with a path', () => {
    expect(validateDocument({ ...valid(), content: 'x' }).errors).toContain('content: must be an object')
    expect(validateDocument({ ...valid(), content: { type: 'paragraph' } }).errors).toContain('content.type: must be "doc"')
    expect(validateDocument({ ...valid(), content: { type: 'doc', content: [] } }).errors).toContain('content.content: must be a non-empty array')
    const bad = validateDocument({ ...valid(), content: doc(p('ok'), { type: 'paragraph', content: [{ type: 'text', text: 3 }, { type: 7 }] } as unknown as JsonNode) })
    expect(bad.errors).toContain('content.content[1].content[0].text: a text node needs a string')
    expect(bad.errors).toContain('content.content[1].content[1].type: must be a non-empty string')
  })

  it('caps the number of reported errors', () => {
    const many = Array.from({ length: 500 }, () => ({ type: 1 }))
    expect(validateDocument({ ...valid(), content: { type: 'doc', content: many } }).errors.length).toBeLessThanOrEqual(50)
  })
})

describe('keys next to version, layout and content', () => {
  const input = { version: 'doc@1', layout: { size: 'A4' }, content: doc(p('x')), title: 'Contract', meta: { id: 7, tags: ['a', { b: null }] } }

  it('are kept as they came by default, copied and not shared with the input', () => {
    const out = normalizeDocument(input)
    expect(out.title).toBe('Contract')
    expect(out.meta).toEqual(input.meta)
    expect(out.meta).not.toBe(input.meta)
    expect(Object.keys(out).slice(-3)).toEqual(['version', 'layout', 'content'])
  })

  it('are left out with keepExtraKeys: false', () => {
    const out = normalizeDocument(input, undefined, { keepExtraKeys: false })
    expect(Object.keys(out).sort()).toEqual(['content', 'layout', 'version'])
  })

  it('never replace version, layout or content, and an undefined one is not written', () => {
    const out = normalizeDocument({ ...input, nothing: undefined })
    expect(out.version).toBe('doc@1')
    expect('nothing' in out).toBe(false)
  })

  it('keep a key called __proto__ as data and never change a prototype', () => {
    const parsed = JSON.parse('{"version":"doc@1","content":{"type":"doc","content":[]},"__proto__":{"polluted":true},"meta":{"__proto__":{"deep":1}}}')
    const out = normalizeDocument(parsed)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
    expect(Object.keys(out)).not.toContain('__proto__')
    const meta = out.meta as Record<string, unknown>
    expect(Object.getPrototypeOf(meta)).toBe(Object.prototype)
    expect(Object.keys(meta)).toEqual(['__proto__'])
  })

  it('a bare doc has none', () => {
    expect(Object.keys(normalizeDocument(doc(p('x'))))).toEqual(['version', 'layout', 'content'])
  })
})

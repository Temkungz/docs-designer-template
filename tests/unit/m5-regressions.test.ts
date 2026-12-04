// @vitest-environment jsdom
// Regression tests for the problems found by the independent M5 review.
import { afterEach, describe, expect, it } from 'vitest'
import { createDocumentEditor } from '../../src/core/index.js'
import { DocsDesignerTemplateElement } from '../../src/element/index.js'
import { clampLineHeight, clampMarginMm, normalizeDocument, normalizeLayout, toEditorContent, validateDocument } from '../../src/spec/index.js'
import type { DocumentJson, JsonNode } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const p = (...content: JsonNode[]): JsonNode => ({ type: 'paragraph', content })
const t = (text: string): JsonNode => ({ type: 'text', text })
const mk = (content: JsonNode[], marginLeft = 20): DocumentJson => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: marginLeft }, lineHeight: 1.3 },
  content: { type: 'doc', content },
})

const mounted: Array<{ destroy(): void }> = []
afterEach(() => {
  mounted.splice(0).forEach((e) => e.destroy())
  document.body.replaceChildren()
})
const mount = (value?: DocumentJson) => {
  const element = document.createElement('div')
  document.body.append(element)
  const editor = createDocumentEditor({ element, value })
  mounted.push(editor)
  return editor
}

describe('print only the pages', () => {
  it('the editor root is marked by default and the print rules hide the rest of the host page only when a marked root exists', async () => {
    const element = document.createElement('div')
    document.body.append(element)
    const editor = createDocumentEditor({ element })
    mounted.push(editor)
    expect(element.querySelector('.ddt-root')?.hasAttribute('data-ddt-print-only')).toBe(true)
    const { BASE_CSS, PRINT_ONLY_CSS } = await import('../../src/core/styles.js')
    expect(BASE_CSS).toContain(PRINT_ONLY_CSS)
    // every rule that hides or resets something starts from a page that has a marked root: an editor with printOnly:false must leave the page alone
    const rules = PRINT_ONLY_CSS.split('\n').filter((l) => l.includes('{') && !l.startsWith('@media'))
    expect(rules.length).toBe(3)
    for (const rule of rules) expect(rule.startsWith('html:has([data-ddt-print-only])')).toBe(true)
  })

  it('printOnly: false leaves the root unmarked', () => {
    const element = document.createElement('div')
    document.body.append(element)
    const editor = createDocumentEditor({ element, printOnly: false })
    mounted.push(editor)
    expect(element.querySelector('.ddt-root')?.hasAttribute('data-ddt-print-only')).toBe(false)
  })
})

describe('empty text nodes', () => {
  it('are dropped instead of making the editor discard the whole document', () => {
    const doc = mk([p(t('\u0e01\u0e48\u0e2d\u0e19')), p(t(''), t('\u0e01\u0e25\u0e32\u0e07')), p(t('\u0e2b\u0e25\u0e31\u0e07'))])
    const editor = mount(doc)
    const text = JSON.stringify(editor.getValue().content)
    expect(text).toContain('\u0e01\u0e48\u0e2d\u0e19')
    expect(text).toContain('\u0e01\u0e25\u0e32\u0e07')
    expect(text).toContain('\u0e2b\u0e25\u0e31\u0e07')
    expect(JSON.stringify(toEditorContent(normalizeDocument(doc).content))).not.toContain('"text":""')
  })

  it('also in setValue', () => {
    const editor = mount()
    editor.setValue(mk([p(t('A')), p(t(''))]))
    expect(JSON.stringify(editor.getValue().content)).toContain('"A"')
  })
})

describe('setValue', () => {
  it('is not undoable (Ctrl+Z must not blank the loaded document)', () => {
    const editor = mount()
    editor.setValue(mk([p(t('loaded'))]))
    expect(editor.tiptap.can().undo()).toBe(false)
    editor.tiptap.commands.undo()
    expect(JSON.stringify(editor.getValue().content)).toContain('loaded')
  })
})

describe('layout validation', () => {
  it('rejects prototype keys as page size', () => {
    for (const size of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      expect(normalizeLayout({ size: size as never }).size).toBe('A4')
      expect(validateDocument({ ...mk([p(t('x'))]), layout: { ...mk([]).layout, size } }).ok).toBe(false)
    }
  })

  it('null / empty string / garbage fall back to the default instead of being treated as 0', () => {
    expect(clampMarginMm(null, 20)).toBe(20)
    expect(clampMarginMm('', 20)).toBe(20)
    expect(clampMarginMm('abc', 20)).toBe(20)
    expect(clampMarginMm('30', 20)).toBe(30)
    expect(clampLineHeight(null, 1.3)).toBe(1.3)
    expect(clampLineHeight('', 1.3)).toBe(1.3)
  })
})

describe('element: layout attribute before value attribute', () => {
  it("keeps the document's own margins that the layout attribute did not mention", () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.setAttribute('layout', '{"lineHeight":2}')
    el.setAttribute('value', JSON.stringify(mk([p(t('x'))], 30)))
    document.body.append(el)
    expect(el.getLayout().marginsMm.left).toBe(30)
    expect(el.getLayout().lineHeight).toBe(2)
  })
})

describe('pasted HTML cannot smuggle raw JSON', () => {
  it('data-raw without this session token is ignored', () => {
    const editor = mount()
    const evil = '<div data-unknown-block data-raw=\'{"type":"embed","attrs":{"src":"javascript:alert(1)"}}\'></div><p>after</p>'
    editor.tiptap.commands.insertContent(evil, { parseOptions: { preserveWhitespace: false } })
    expect(JSON.stringify(editor.getValue())).not.toContain('javascript:')
  })

  it('an unknown node the editor itself rendered survives a copy/paste round trip', () => {
    const raw = { type: 'widgetBadge', attrs: { badgeKey: 'k' } }
    const editor = mount(mk([{ type: 'widgetBadge', attrs: { badgeKey: 'k' } }]))
    const html = editor.tiptap.getHTML()
    expect(html).toContain('data-ddt-session')
    const other = mount()
    other.tiptap.commands.setContent(html)
    expect(JSON.stringify(other.getValue().content)).toContain(JSON.stringify(raw.attrs))
  })
})

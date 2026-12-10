// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { createRuler } from '../../src/ruler/index.js'
import { DocsDesignerTemplateElement, registerRuler } from '../../src/element/index.js'
import { createIndentRuler } from '../../src/element/indent-ruler.js'
import { PX_PER_MM, type DocumentJson } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const doc = (blocks: unknown[]): DocumentJson =>
  ({
    version: 'doc@1',
    layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
    content: { type: 'doc', content: blocks },
  }) as DocumentJson

const p = (text: string, attrs?: Record<string, unknown>): unknown => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: [{ type: 'text', text }] })
const heading = (text: string, attrs: Record<string, unknown>): unknown => ({ type: 'heading', attrs: { level: 1, ...attrs }, content: [{ type: 'text', text }] })

/** Start of the nth text block (0-based) + 1: a caret inside it. */
function caretIn(editor: DocumentEditor, nth: number): void {
  let seen = -1
  let at = 1
  editor.tiptap.state.doc.forEach((node, offset) => {
    seen++
    if (seen === nth) at = offset + 1
  })
  editor.tiptap.commands.setTextSelection(at)
}

function key(target: Element, k: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
}

afterEach(() => {
  registerRuler(null)
  document.body.replaceChildren()
})

describe('rulerOptions on the element', () => {
  it('replaces the texts of both rulers, also when set again later', () => {
    registerRuler(createRuler)
    if (!customElements.get('ddt-ruler-texts')) customElements.define('ddt-ruler-texts', class extends DocsDesignerTemplateElement {})
    const el = document.createElement('ddt-ruler-texts') as DocsDesignerTemplateElement
    el.rulerOptions = { labels: { left: 'ขอบซ้าย', top: 'ขอบบน' }, indentLabels: { left: 'เยื้องซ้าย' } }
    el.setAttribute('ruler', '')
    document.body.append(el)
    const hint = (selector: string): string | null | undefined => el.querySelector(`${selector} .ddt-ruler__hint`)?.textContent
    expect(hint('.ddt-ruler--horizontal [data-edge="left"]')).toBe('ขอบซ้าย')
    expect(hint('[data-marker="left"]')).toBe('เยื้องซ้าย')
    expect(hint('.ddt-element-vrail [data-edge="top"]')).toBe('ขอบบน')
    el.rulerOptions = null
    expect(hint('.ddt-ruler--horizontal [data-edge="left"]')).toBe('Left margin')
    expect(hint('.ddt-element-vrail [data-edge="top"]')).toBe('Top margin')
  })
})

describe('DocumentEditor.getParagraphIndent / setParagraphIndent', () => {
  it('reads the indent of the block the caret is in, as numbers', () => {
    const page = document.createElement('div')
    document.body.append(page)
    const editor = createDocumentEditor({ element: page, value: doc([p('a'), p('b', { indentLeftMm: 12.7, indentFirstLineMm: -5 }), heading('h', { indentLeftMm: 8 })]) })
    caretIn(editor, 0)
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 0, firstLineMm: 0 })
    caretIn(editor, 1)
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 12.7, firstLineMm: -5 })
    caretIn(editor, 2)
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 8, firstLineMm: 0 })
    editor.destroy()
  })

  it('writes both numbers to the paragraph, and clears them with zeros', () => {
    const page = document.createElement('div')
    document.body.append(page)
    const editor = createDocumentEditor({ element: page, value: doc([p('a')]) })
    caretIn(editor, 0)
    editor.setParagraphIndent({ leftMm: 20, firstLineMm: -10 })
    const para = editor.getValue().content.content?.[0]
    expect(para?.attrs).toMatchObject({ indentLeftMm: 20, indentFirstLineMm: -10 })
    editor.setParagraphIndent({ leftMm: 0, firstLineMm: 0 })
    expect(editor.getValue().content.content?.[0]?.attrs?.indentLeftMm ?? null).toBeNull()
    editor.destroy()
  })

  it('is one undo step', () => {
    const page = document.createElement('div')
    document.body.append(page)
    const editor = createDocumentEditor({ element: page, value: doc([p('a')]) })
    caretIn(editor, 0)
    editor.setParagraphIndent({ leftMm: 20, firstLineMm: 5 })
    editor.tiptap.commands.undo()
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 0, firstLineMm: 0 })
    editor.destroy()
  })
})

describe('indent commands keep the paragraph on the page (B3, B4)', () => {
  // A4 with 20 mm side margins: 170 mm of text, so an indent may reach 160 mm.
  function setup(attrs?: Record<string, unknown>): DocumentEditor {
    const page = document.createElement('div')
    document.body.append(page)
    const editor = createDocumentEditor({ element: page, value: doc([p('a', attrs)]) })
    caretIn(editor, 0)
    return editor
  }

  it('setParagraphIndent never starts a line left of the margin or past the text area', () => {
    const editor = setup()
    editor.setParagraphIndent({ leftMm: 0, firstLineMm: -50 })
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 0, firstLineMm: 0 })
    editor.setParagraphIndent({ leftMm: 500, firstLineMm: 20 })
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 160, firstLineMm: 0 })
    editor.tiptap.commands.setHangingIndent(500)
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 160, firstLineMm: -160 })
    editor.destroy()
  })

  it('the limit follows the margins in use', () => {
    const editor = setup()
    editor.setLayout({ marginsMm: { top: 20, right: 60, bottom: 20, left: 60 } })
    for (let i = 0; i < 20; i++) editor.tiptap.commands.increaseIndent()
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 80, firstLineMm: 0 })
    editor.destroy()
  })

  it('increase stops where the first line reaches the limit, decrease where a hanging first line reaches the margin', () => {
    const editor = setup({ indentFirstLineMm: 20 })
    for (let i = 0; i < 20; i++) editor.tiptap.commands.increaseIndent()
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 140, firstLineMm: 20 })
    editor.setParagraphIndent({ leftMm: 20, firstLineMm: -20 })
    editor.tiptap.commands.decreaseIndent()
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 20, firstLineMm: -20 })
    editor.destroy()
  })
})

describe('createIndentRuler', () => {
  function setup(indent = true): { editor: DocumentEditor; host: HTMLElement; ruler: ReturnType<typeof createIndentRuler> } {
    const page = document.createElement('div')
    const host = document.createElement('div')
    document.body.append(host, page)
    const editor = createDocumentEditor({ element: page, value: doc([p('one'), p('two', { indentLeftMm: 10, indentFirstLineMm: 5 })]) })
    const ruler = createIndentRuler(editor, createRuler, { element: host, orientation: 'horizontal', layout: editor.getLayout(), indent })
    return { editor, host, ruler }
  }
  const marker = (host: HTMLElement, name: string): HTMLElement => host.querySelector<HTMLElement>(`[data-marker="${name}"]`)!

  it('shows the indent of the paragraph the caret is in and follows the caret', () => {
    const { editor, host, ruler } = setup()
    caretIn(editor, 0)
    expect(marker(host, 'left').getAttribute('aria-valuenow')).toBe('0')
    caretIn(editor, 1)
    expect(marker(host, 'left').getAttribute('aria-valuenow')).toBe('10')
    expect(marker(host, 'firstLine').getAttribute('aria-valuenow')).toBe('15')
    ruler.destroy()
    editor.destroy()
  })

  it('writes a keyboard move to the paragraph, once, as one undo step', () => {
    const { editor, host, ruler } = setup()
    caretIn(editor, 0)
    key(marker(host, 'left'), 'ArrowRight', { shiftKey: true })
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 5, firstLineMm: 0 })
    expect(marker(host, 'left').getAttribute('aria-valuenow')).toBe('5')
    editor.tiptap.commands.undo()
    expect(editor.getParagraphIndent()).toEqual({ leftMm: 0, firstLineMm: 0 })
    expect(marker(host, 'left').getAttribute('aria-valuenow')).toBe('0')
    ruler.destroy()
    editor.destroy()
  })

  it('the toolbar-style commands (indent buttons) move the markers too', () => {
    const { editor, host, ruler } = setup()
    caretIn(editor, 0)
    editor.tiptap.commands.increaseIndent()
    expect(marker(host, 'left').getAttribute('aria-valuenow')).toBe('12.7')
    ruler.destroy()
    editor.destroy()
  })

  it('applies a marker to every paragraph of a selection', () => {
    const { editor, host, ruler } = setup()
    editor.tiptap.commands.selectAll()
    key(marker(host, 'left'), 'ArrowRight')
    const blocks = editor.getValue().content.content ?? []
    // The markers show the first paragraph (0 mm); moving one sets that same indent on every paragraph of the selection.
    expect(blocks.map((b) => b.attrs?.indentLeftMm)).toEqual([1, 1])
    ruler.destroy()
    editor.destroy()
  })

  it('without the indent option there are no markers', () => {
    const { editor, host, ruler } = setup(false)
    expect(host.querySelectorAll('.ddt-ruler__indent')).toHaveLength(0)
    ruler.destroy()
    editor.destroy()
  })

  it('stops following the editor once destroyed', () => {
    const { editor, host, ruler } = setup()
    ruler.destroy()
    expect(() => caretIn(editor, 1)).not.toThrow()
    expect(host.querySelector('.ddt-ruler')).toBeNull()
    editor.destroy()
  })
})

describe('<docs-designer-template ruler> indent markers', () => {
  const mount = (attrs: Record<string, string> = {}): DocsDesignerTemplateElement => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.ruler = true
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.append(el)
    return el
  }

  it('has the two markers on the top ruler by default, and none on the side ruler', () => {
    registerRuler(createRuler)
    const el = mount()
    expect(el.querySelectorAll('.ddt-ruler--horizontal .ddt-ruler__indent')).toHaveLength(2)
    expect(el.querySelectorAll('.ddt-ruler--vertical .ddt-ruler__indent')).toHaveLength(0)
    expect(el.rulerIndent).toBe(true)
  })

  it('ruler-indent="false" leaves them out, and the property turns them back on', () => {
    registerRuler(createRuler)
    const el = mount({ 'ruler-indent': 'false' })
    expect(el.querySelectorAll('.ddt-ruler__indent')).toHaveLength(0)
    expect(el.rulerIndent).toBe(false)
    el.rulerIndent = true
    expect(el.querySelectorAll('.ddt-ruler__indent')).toHaveLength(2)
    el.setAttribute('ruler-indent', 'false')
    expect(el.querySelectorAll('.ddt-ruler__indent')).toHaveLength(0)
    el.removeAttribute('ruler-indent')
    expect(el.querySelectorAll('.ddt-ruler__indent')).toHaveLength(2)
  })

  it('rulerOptions switches the dashed line and the value box off, and replaces the distance text', () => {
    registerRuler(createRuler)
    const el = mount()
    expect(el.querySelector('.ddt-ruler__guide')).not.toBeNull()
    expect(el.querySelector('.ddt-ruler__edit')).not.toBeNull()
    el.rulerOptions = { indentGuide: false, indentValueInput: false }
    expect(el.querySelector('.ddt-ruler__guide')).toBeNull()
    expect(el.querySelector('.ddt-ruler__edit')).toBeNull()
    el.rulerOptions = { formatIndentValue: (mm) => `${mm} mm!` }
    expect(el.querySelector('[data-marker="left"]')!.querySelector('.ddt-ruler__tip')!.textContent).toContain('mm!')
  })

  it('typing a distance into the value box changes the paragraph, and the box is one undo step', () => {
    registerRuler(createRuler)
    const el = mount()
    el.value = doc([p('hello')])
    const tiptap = (el as unknown as { _editor: DocumentEditor })._editor.tiptap
    tiptap.commands.setTextSelection(2)
    key(el.querySelector<HTMLElement>('[data-marker="left"]')!, 'Enter')
    const input = el.querySelector<HTMLInputElement>('.ddt-ruler__edit-input')!
    input.value = '2'
    key(input, 'Enter')
    expect(el.value?.content.content?.[0]?.attrs?.indentLeftMm).toBe(20)
    tiptap.commands.undo()
    expect(el.value?.content.content?.[0]?.attrs?.indentLeftMm ?? 0).toBe(0)
  })

  it('moving a marker changes the paragraph in the element value', () => {
    registerRuler(createRuler)
    const el = mount()
    el.value = doc([p('hello')])
    const tiptap = (el as unknown as { _editor: DocumentEditor })._editor.tiptap
    tiptap.commands.setTextSelection(2)
    const left = el.querySelector<HTMLElement>('[data-marker="left"]')!
    key(left, 'ArrowRight', { shiftKey: true })
    expect(el.value?.content.content?.[0]?.attrs?.indentLeftMm).toBe(5)
    expect(parseFloat(left.style.left)).toBeCloseTo((20 + 5) * PX_PER_MM, 1)
  })

  it('getParagraphIndent() / setParagraphIndent() work on the element and are safe before the element is connected', () => {
    registerRuler(createRuler)
    const loose = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    expect(loose.getParagraphIndent()).toBeNull()
    expect(() => loose.setParagraphIndent({ leftMm: 5, firstLineMm: 0 })).not.toThrow()
    const el = mount()
    el.value = doc([p('hello')])
    ;(el as unknown as { _editor: DocumentEditor })._editor.tiptap.commands.setTextSelection(2)
    el.setParagraphIndent({ leftMm: 7.5, firstLineMm: -2 })
    expect(el.getParagraphIndent()).toEqual({ leftMm: 7.5, firstLineMm: -2 })
  })

  it('there are no markers in view mode (the ruler is gone)', () => {
    registerRuler(createRuler)
    const el = mount()
    el.mode = 'view'
    expect(el.querySelector('.ddt-ruler__indent')).toBeNull()
  })
})

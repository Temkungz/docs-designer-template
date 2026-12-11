// @vitest-environment jsdom
// What happens to data the editor cannot use as it is, on every way in: createDocumentEditor, the element and the React component.
import { act, createElement, createRef, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { defineDocsDesignerTemplate, type DocsDesignerTemplateElement } from '../../src/element/element.js'
import { DocsDesigner, type DocsDesignerHandle } from '../../src/react/index.js'
import { normalizeDocument, unreadableReason, type DocumentJson, type InvalidDataReport, normalizeLayout, validateDocument } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const text = (t: string) => ({ type: 'text', text: t })
const p = (t: string) => ({ type: 'paragraph', content: [text(t)] })
const wrap = (...content: unknown[]) => ({ content: { type: 'doc', content } }) as unknown as DocumentJson
const good = wrap(p('keep me'))

/** Blocks of a known type in a place the editor does not allow. `survives` must still be in `getValue()`. */
const MISPLACED: Record<string, { value: DocumentJson; survives: unknown }> = {
  'text outside a paragraph': { value: wrap(p('ok'), text('loose')), survives: text('loose') },
  'list item outside a list': { value: wrap({ type: 'listItem', content: [p('item')] }), survives: { type: 'listItem', content: [p('item')] } },
  'paragraph inside a paragraph': { value: wrap({ type: 'paragraph', content: [p('inner')] }), survives: { type: 'paragraph', content: [p('inner')] } },
}
const UNREADABLE: Record<string, unknown> = {
  'a JSON string': JSON.stringify(good),
  'a number': 5,
  'content that is a string': { version: 'doc@1', content: 'oops' },
  'no content': { version: 'doc@1' },
}
const BAD_LAYOUT = { ...good, layout: { size: 'B9', marginsMm: { top: -5, left: 'abc' }, lineHeight: 99 } } as unknown as DocumentJson

const editors: DocumentEditor[] = []
const make = (options: Partial<Parameters<typeof createDocumentEditor>[0]> = {}) => {
  const reports: InvalidDataReport[] = []
  const element = document.body.appendChild(document.createElement('div'))
  const editor = createDocumentEditor({ element, onInvalidData: (r) => reports.push(r), ...options })
  editors.push(editor)
  return { editor, reports }
}
const contentOf = (editor: DocumentEditor) => JSON.stringify(editor.getValue().content)
const valid = (editor: DocumentEditor) => () => editor.tiptap.state.doc.check()

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy()
  document.body.textContent = ''
  vi.restoreAllMocks()
})

describe('loading rules', () => {
  it('says nothing about inputs that are documented as accepted', () => {
    for (const input of [null, undefined, good, { type: 'doc', content: [p('bare')] }, { content: [p('array')] }, { ...good, layout: { lineHeight: 2 } }]) {
      const problems: string[] = []
      expect(unreadableReason(input)).toBeNull()
      normalizeDocument(input, (m) => problems.push(m))
      expect(problems).toEqual([])
    }
  })

  it('names the place of everything it had to leave out', () => {
    const problems: string[] = []
    normalizeDocument({ version: 'doc@9', content: { type: 'doc', content: [p('a'), { text: 'no type' }, { type: 'paragraph', attrs: 5, content: 'x' }] } }, (m) => problems.push(m))
    expect(problems.join('\n')).toMatch(/version/)
    expect(problems.join('\n')).toMatch(/content\.content\[1\]/)
    expect(problems.join('\n')).toMatch(/content\.content\[2\]\.attrs/)
    expect(problems.join('\n')).toMatch(/content\.content\[2\]\.content/)
  })
})

describe('createDocumentEditor and setValue', () => {
  it.each(Object.entries(MISPLACED))('%s: the editor stays valid, nothing is lost, one report (at creation and in setValue)', (_name, { value, survives }) => {
    for (const load of ['create', 'setValue'] as const) {
      const { editor, reports } = make(load === 'create' ? { value } : { value: good })
      if (load === 'setValue') editor.setValue(value)
      expect(valid(editor)).not.toThrow()
      expect(contentOf(editor)).toContain(JSON.stringify(survives))
      expect(reports).toHaveLength(1)
      expect(reports[0]!.code).toBe('repaired')
      expect(reports[0]!.errors[0]).toMatch(/content\.content\[\d\]: does not fit/)
    }
  })

  it.each(Object.entries(UNREADABLE))('%s: creation gives an empty page and a report; setValue keeps the document and throws', (_name, value) => {
    const created = make({ value: value as DocumentJson })
    expect(created.reports.map((r) => r.code)).toEqual(['rejected'])
    expect(valid(created.editor)).not.toThrow()

    const { editor, reports } = make({ value: good })
    expect(() => editor.setValue(value as DocumentJson)).toThrow(/setValue\(\) was rejected/)
    expect(contentOf(editor)).toContain('keep me')
    expect(reports.map((r) => r.code)).toEqual(['rejected'])
  })

  it('null and undefined still mean an empty page, without a report', () => {
    const { editor, reports } = make({ value: good })
    editor.setValue(null as unknown as DocumentJson)
    expect(contentOf(editor)).not.toContain('keep me')
    expect(make({ value: null }).reports).toEqual([])
    expect(reports).toEqual([])
  })

  it('names every bad layout value and uses the nearest allowed one', () => {
    const { editor, reports } = make({ value: BAD_LAYOUT })
    expect(reports).toHaveLength(1)
    const lines = reports[0]!.errors.join('\n')
    for (const path of ['layout.size', 'layout.marginsMm.top', 'layout.marginsMm.left', 'layout.lineHeight']) expect(lines).toContain(path)
    expect(editor.getLayout().marginsMm.top).toBe(5)
  })

  it('checks the options given at creation', () => {
    const { editor, reports } = make({
      layout: { marginsMm: { top: -5 } } as never,
      tabKey: 'nope' as never,
      thaiInputCheck: 'sometimes' as never,
    })
    expect(reports).toHaveLength(1)
    expect(reports[0]!.errors.map((e) => e.split(':')[0])).toEqual(['options.tabKey', 'options.thaiInputCheck', 'options.layout.marginsMm.top'])
    expect(editor.getLayout().marginsMm.top).toBe(5)
  })

  it('setLayout reports a bad value, and a value that is not a number keeps the current one', () => {
    const { editor, reports } = make({ layout: { marginsMm: { top: 30 } } as never })
    editor.setLayout({ marginsMm: { top: 'abc' } } as never)
    expect(editor.getLayout().marginsMm.top).toBe(30)
    editor.setLayout({ lineHeight: 99 })
    expect(editor.getLayout().lineHeight).toBe(3)
    expect(reports.map((r) => r.errors[0]!.split(':')[0])).toEqual(['layout.marginsMm.top', 'layout.lineHeight'])
    editor.setLayout({ lineHeight: 1.5 })
    expect(reports).toHaveLength(2)
  })

  it('warns on the console when there is no handler', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const element = document.body.appendChild(document.createElement('div'))
    editors.push(createDocumentEditor({ element, value: 'oops' as unknown as DocumentJson }))
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toMatch(/invalid data \(rejected\)/)
  })
})

describe('the element', () => {
  beforeAll(() => {
    defineDocsDesignerTemplate()
  })

  const element = () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    const reports: InvalidDataReport[] = []
    el.addEventListener('invaliddata', (event) => {
      reports.push(event.detail)
      event.preventDefault()
    })
    return { el, reports }
  }
  const microtasks = () => new Promise<void>((resolve) => setTimeout(resolve))
  const WAYS = {
    'property before it is in the page': (el: DocsDesignerTemplateElement, value: DocumentJson) => {
      el.value = value
      document.body.append(el)
    },
    'attribute before it is in the page': (el: DocsDesignerTemplateElement, value: DocumentJson) => {
      el.setAttribute('value', JSON.stringify(value))
      document.body.append(el)
    },
    property: (el: DocsDesignerTemplateElement, value: DocumentJson) => {
      document.body.append(el)
      el.value = value
    },
    attribute: (el: DocsDesignerTemplateElement, value: DocumentJson) => {
      document.body.append(el)
      el.setAttribute('value', JSON.stringify(value))
    },
  }

  it.each(Object.entries(WAYS))('%s: misplaced blocks and bad layout values give one event, no console warning', async (_name, load) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const value of [MISPLACED['text outside a paragraph']!.value, BAD_LAYOUT]) {
      const { el, reports } = element()
      load(el, value)
      await microtasks()
      expect(reports.map((r) => r.code)).toEqual(['repaired'])
      expect(() => el.editor!.tiptap.state.doc.check()).not.toThrow()
    }
    expect(warn).not.toHaveBeenCalled()
  })

  it('an unreadable value: the property throws, the attribute does not, both send the same event and keep the document', async () => {
    const { el, reports } = element()
    document.body.append(el)
    el.value = good
    expect(() => (el.value = 'oops' as unknown as DocumentJson)).toThrow(/rejected/)
    const failures: unknown[] = []
    const onError = (event: ErrorEvent) => failures.push(event.error)
    window.addEventListener('error', onError)
    el.setAttribute('value', '"oops"')
    window.removeEventListener('error', onError)
    expect(failures).toEqual([])
    expect(reports.map((r) => r.code)).toEqual(['rejected', 'rejected'])
    expect(JSON.stringify(el.getValue().content)).toContain('keep me')
  })

  it('text that is not JSON, and a layout that is not an object, are reported too; without preventDefault the console is warned', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    const codes: string[] = []
    el.addEventListener('invaliddata', (event) => codes.push(event.detail.code))
    el.setAttribute('value', '{nope')
    document.body.append(el)
    await microtasks()
    el.setAttribute('layout', '5')
    el.setAttribute('layout', '{"marginsMm":{"top":-5}}')
    expect(codes).toEqual(['invalid-json', 'rejected', 'repaired'])
    expect(warn).toHaveBeenCalledTimes(3)
  })
})

describe('the React component', () => {
  let container: HTMLElement
  let root: Root
  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
  })
  afterEach(async () => {
    await act(async () => root.unmount())
  })
  const render = async (props: Record<string, unknown>, strict = false) => {
    const el = createElement(DocsDesigner, props as never)
    await act(async () => root.render(strict ? createElement(StrictMode, null, el) : el))
  }

  it('a bad value prop is reported once and never takes the React tree down, however often the parent renders', async () => {
    const onInvalidData = vi.fn()
    const ref = createRef<DocsDesignerHandle>()
    await render({ ref, value: good, onInvalidData })
    // A new object on every render, as a parent that builds the value inline would pass it.
    for (let i = 0; i < 3; i++) await render({ ref, value: { version: 'doc@1' }, onInvalidData })
    expect(onInvalidData.mock.calls.map(([r]) => r.code)).toEqual(['rejected'])
    expect(container.querySelector('.ProseMirror')!.textContent).toContain('keep me')

    for (let i = 0; i < 3; i++) await render({ ref, value: wrap(p('new'), text('loose')), onInvalidData })
    expect(onInvalidData).toHaveBeenCalledTimes(2)
    expect(container.querySelector('.ProseMirror')!.textContent).toContain('new')
  })

  it('a bad value or layout at mount is reported once', async () => {
    const onInvalidData = vi.fn()
    await render({ value: BAD_LAYOUT, onInvalidData })
    await render({ value: { ...BAD_LAYOUT }, onInvalidData })
    expect(onInvalidData).toHaveBeenCalledTimes(1)
    await act(async () => root.render(createElement('span')))
    onInvalidData.mockClear()
    for (let i = 0; i < 3; i++) await render({ value: good, layout: { marginsMm: { top: -5 } }, onInvalidData })
    expect(onInvalidData).toHaveBeenCalledTimes(1)
  })

  it('StrictMode (which creates the editor twice) still reports, and keeps the data', async () => {
    const onInvalidData = vi.fn()
    const ref = createRef<DocsDesignerHandle>()
    await render({ ref, value: MISPLACED['text outside a paragraph']!.value, onInvalidData }, true)
    expect(onInvalidData).toHaveBeenCalled()
    expect(JSON.stringify(ref.current!.getValue())).toContain('loose')
  })

  it('ref.setValue reports and throws like the editor itself', async () => {
    const onInvalidData = vi.fn()
    const ref = createRef<DocsDesignerHandle>()
    await render({ ref, value: good, onInvalidData })
    expect(() => ref.current!.setValue('oops' as unknown as DocumentJson)).toThrow(/rejected/)
    expect(onInvalidData.mock.calls.map(([r]) => r.code)).toEqual(['rejected'])
  })
})

describe('layout.widowControl', () => {
  it('stays out of a layout that never had it, keeps what was given and reports anything but true / false', () => {
    const errors: string[] = []
    expect('widowControl' in normalizeLayout({}, (e) => errors.push(e))).toBe(false)
    expect(normalizeLayout({ widowControl: true }).widowControl).toBe(true)
    expect(errors).toEqual([])
    expect(normalizeLayout({ widowControl: 'yes' as never }, (e) => errors.push(e)).widowControl).toBeUndefined()
    expect(errors).toEqual(['layout.widowControl: must be true or false, ignored'])
    const doc = { version: 'doc@1', layout: normalizeLayout({ widowControl: true }), content: { type: 'doc', content: [] } }
    expect(validateDocument(doc).errors).not.toContain('layout.widowControl: must be true or false')
    expect(validateDocument({ ...doc, layout: { ...doc.layout, widowControl: 1 } }).errors).toContain('layout.widowControl: must be true or false')
  })
})

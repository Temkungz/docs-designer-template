// @vitest-environment jsdom
// Editing the header and the footer on the page (0.30.0): the helpers, the undo step, the options, and the API of the editor.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor } from '../../src/core/index.js'
import { HeaderFooterStep } from '../../src/core/header-footer-step.js'
import { createHeaderFooterExtensions } from '../../src/core/extensions/index.js'
import {
  DEFAULT_HEADER_FOOTER_LABELS,
  headerFooterSlotForPage,
  replaceHeaderFooterSet,
  resolveHeaderFooterOptions,
  type DocumentJson,
  type HeaderFooterJson,
  type InvalidDataReport,
  type JsonNode,
  type PageLayout,
} from '../../src/index.js'
import { DEFAULT_LABELS, DEFAULT_TOOLBAR_ITEMS } from '../../src/toolbar/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const text = (t: string): JsonNode => ({ type: 'text', text: t })
const para = (...content: JsonNode[]): JsonNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) })
const doc = (...content: JsonNode[]): JsonNode => ({ type: 'doc', content })
const wrap = (extra: Record<string, unknown> = {}): DocumentJson => ({ version: 'doc@1', layout: {} as PageLayout, content: doc(para(text('Body'))), ...extra })

describe('replaceHeaderFooterSet', () => {
  it('puts a set in, and leaves the value it was given alone', () => {
    const before: HeaderFooterJson = { footer: { default: doc(para(text('F'))) } }
    const after = replaceHeaderFooterSet(before, 'header', 'default', doc(para(text('H'))))
    expect(after).toEqual({ header: { default: doc(para(text('H'))) }, footer: { default: doc(para(text('F'))) } })
    expect(before).toEqual({ footer: { default: doc(para(text('F'))) } })
  })

  it('takes an emptied set away, and the whole key when nothing is left', () => {
    const before: HeaderFooterJson = { header: { default: doc(para(text('H'))), first: doc(para(text('C'))) } }
    expect(replaceHeaderFooterSet(before, 'header', 'first', doc(para()))).toEqual({ header: { default: doc(para(text('H'))) } })
    expect(replaceHeaderFooterSet({ header: { default: doc(para(text('H'))) } }, 'header', 'default', undefined)).toBeUndefined()
  })
})

describe('headerFooterSlotForPage', () => {
  it('is the first-page set for page 1 only, and only when the layout asks for it', () => {
    expect(headerFooterSlotForPage(0, {})).toBe('default')
    expect(headerFooterSlotForPage(0, { differentFirstPage: true })).toBe('first')
    expect(headerFooterSlotForPage(1, { differentFirstPage: true })).toBe('default')
  })
})

describe('the options of the editing', () => {
  it('double click opens it by default, the labels are the defaults, and both can be changed', () => {
    const used = resolveHeaderFooterOptions(undefined)
    expect(used.doubleClickToEdit).toBe(true)
    expect(used.labels).toEqual(DEFAULT_HEADER_FOOTER_LABELS)
    const own = resolveHeaderFooterOptions({ doubleClickToEdit: false, labels: { header: 'Kopf' } })
    expect(own.doubleClickToEdit).toBe(false)
    expect(own.labels).toEqual({ ...DEFAULT_HEADER_FOOTER_LABELS, header: 'Kopf' })
  })

  it('reports what cannot be used', () => {
    const heard: string[] = []
    const used = resolveHeaderFooterOptions({ doubleClickToEdit: 'yes', labels: 5 } as never, (_m, i) => heard.push(i.code))
    expect(used.doubleClickToEdit).toBe(true)
    expect(used.labels).toEqual(DEFAULT_HEADER_FOOTER_LABELS)
    expect(heard).toEqual(['unknown-option-value', 'not-an-object'])
  })
})

describe('HeaderFooterStep', () => {
  it('changes no node, and its inverse swaps the two values and is not quiet', () => {
    const from: HeaderFooterJson = { header: { default: doc(para(text('A'))) } }
    const step = new HeaderFooterStep(from, undefined, 3, true)
    expect(step.quiet).toBe(true)
    const back = step.invert()
    expect(back.from).toBeUndefined()
    expect(back.to).toEqual(from)
    expect(back.quiet).toBe(false)
    expect(back.epoch).toBe(3)
  })

  it('keeps its own copy of the values', () => {
    const from: HeaderFooterJson = { header: { default: doc(para(text('A'))) } }
    const step = new HeaderFooterStep(from, from, 0)
    ;(from.header!.default as { content: unknown[] }).content.length = 0
    expect(JSON.stringify(step.from)).toContain('"A"')
  })
})

describe('the schema of a header or footer', () => {
  it('has the two fields and no lists, tables or headings', () => {
    const names = createHeaderFooterExtensions({ thaiInputCheck: false, keepUnknownMarks: false } as never).map((e) => e.name)
    expect(names).toContain('pageNumber')
    expect(names).toContain('pageCount')
    for (const name of ['bulletList', 'orderedList', 'table', 'heading', 'blockquote']) expect(names).not.toContain(name)
  })
})

describe('the toolbar items for it', () => {
  it('are in the default toolbar and have labels', () => {
    for (const item of ['headerFooter', 'differentFirstPage', 'pageNumberField', 'pageCountField', 'headerFooterClose'] as const) {
      expect(DEFAULT_TOOLBAR_ITEMS).toContain(item)
      expect(DEFAULT_LABELS[item]).toBeTruthy()
    }
    expect(DEFAULT_LABELS.editHeader).toBeTruthy()
    expect(DEFAULT_LABELS.removeFooter).toBeTruthy()
  })
})

describe('the editor', () => {
  const editors: ReturnType<typeof createDocumentEditor>[] = []
  afterEach(() => {
    editors.splice(0).forEach((e) => e.destroy())
    vi.restoreAllMocks()
  })
  const create = (opts: Record<string, unknown> = {}) => {
    const reports: InvalidDataReport[] = []
    const element = document.createElement('div')
    document.body.append(element)
    const editor = createDocumentEditor({ element, onInvalidData: (r) => reports.push(r), ...opts })
    editors.push(editor)
    return { editor, element }
  }

  it('edits the text until a header is opened, then the box; closing gives the text back', () => {
    const { editor } = create({ value: wrap() })
    expect(editor.isHeaderFooterEnabled()).toBe(true)
    expect(editor.getActiveEditor()).toBe(editor.tiptap)
    const seen: (string | null)[] = []
    const stop = editor.onActiveEditorChange((_e, editing) => seen.push(editing ? editing.kind : null))
    editor.editHeaderFooter('footer', { page: 1 })
    expect(editor.getHeaderFooterEditing()).toEqual({ kind: 'footer', slot: 'default', page: 0 })
    expect(editor.getActiveEditor()).not.toBe(editor.tiptap)
    editor.closeHeaderFooter()
    expect(editor.getHeaderFooterEditing()).toBeNull()
    expect(editor.getActiveEditor()).toBe(editor.tiptap)
    expect(seen).toEqual(['footer', null])
    stop()
    editor.editHeaderFooter('header')
    expect(seen).toEqual(['footer', null])
  })

  it('what is typed in the box is in the value, an emptied box leaves no header, and one undo of the text takes the typing back', () => {
    const onChange = vi.fn()
    const { editor } = create({ value: wrap(), onChange })
    editor.editHeaderFooter('header')
    editor.getActiveEditor().commands.insertContent('Report')
    expect(JSON.stringify(editor.getHeaderFooter())).toContain('Report')
    expect(onChange).toHaveBeenCalled()
    editor.closeHeaderFooter()
    expect(JSON.stringify(editor.getValue().headerFooter)).toContain('Report')
    editor.tiptap.commands.undo()
    expect(editor.getHeaderFooter()).toBeNull()
    editor.tiptap.commands.redo()
    expect(JSON.stringify(editor.getHeaderFooter())).toContain('Report')
    editor.editHeaderFooter('header')
    editor.getActiveEditor().commands.selectAll()
    editor.getActiveEditor().commands.deleteSelection()
    editor.closeHeaderFooter()
    expect(editor.getHeaderFooter()).toBeNull()
  })

  it('inserts the fields in the box that is open, and nowhere else', () => {
    const { editor } = create({ value: wrap() })
    editor.insertHeaderFooterField('pageNumber')
    expect(editor.getHeaderFooter()).toBeNull()
    editor.editHeaderFooter('footer')
    editor.insertHeaderFooterField('pageNumber')
    editor.insertHeaderFooterField('pageCount')
    const kinds = (editor.getHeaderFooter()?.footer?.default as { content: { content: { type: string }[] }[] }).content[0]!.content.map((n) => n.type)
    expect(kinds).toEqual(['pageNumber', 'pageCount'])
  })

  it('opens nothing when the feature is off or the editor is read-only, and a box open at that moment is closed', () => {
    const off = create({ value: wrap(), headerFooter: false }).editor
    expect(off.isHeaderFooterEnabled()).toBe(false)
    off.editHeaderFooter('header')
    expect(off.getHeaderFooterEditing()).toBeNull()
    const { editor } = create({ value: wrap(), editable: false })
    editor.editHeaderFooter('header')
    expect(editor.getHeaderFooterEditing()).toBeNull()
    const live = create({ value: wrap() }).editor
    live.editHeaderFooter('header')
    live.setEditable(false)
    expect(live.getHeaderFooterEditing()).toBeNull()
  })

  it('setHeaderFooter is an edit: onChange hears it, and { undoable } makes it one undo step', () => {
    const onChange = vi.fn()
    const { editor } = create({ value: wrap(), onChange })
    editor.setHeaderFooter({ header: { default: doc(para(text('A'))) } }, { undoable: true })
    expect(onChange).toHaveBeenCalledTimes(1)
    editor.tiptap.commands.undo()
    expect(editor.getHeaderFooter()).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(2)
  })
})

// @vitest-environment jsdom
// Nodes and marks added by a host's own extensions survive load and save; every reported problem has a code a host can translate;
// the print rules of one editor depend on whether another one shares the web page.
import { Mark, Node } from '@tiptap/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { defineDocsDesignerTemplate, type DocsDesignerTemplateElement } from '../../src/element/element.js'
import { unreadableIssue } from '../../src/spec/document-io.js'
import { invalidDataIssue } from '../../src/spec/invalid-data.js'
import {
  INVALID_DATA_MESSAGES,
  formatInvalidDataIssue,
  normalizeDocument,
  normalizeLayout,
  type DocumentJson,
  type InvalidDataIssue,
  type InvalidDataReport,
} from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const Redline = Mark.create({ name: 'redline', parseHTML: () => [{ tag: 'ins' }], renderHTML: () => ['ins', 0] })
const Comment = Mark.create({
  name: 'comment',
  excludes: '',
  addAttributes: () => ({ id: { default: null } }),
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: () => ['mark', 0],
})
const Signature = Node.create({ name: 'signature', group: 'block', atom: true, addAttributes: () => ({ who: { default: null } }), renderHTML: () => ['div', { class: 'sig' }, 'SIGN'] })
const Field = Node.create({ name: 'field', group: 'inline', inline: true, atom: true, renderHTML: () => ['span', { class: 'field' }, 'FIELD'] })
const Clause = Node.create({ name: 'clause', group: 'block', content: 'inline*', renderHTML: () => ['div', { class: 'clause' }, 0] })
const OWN = [Redline, Comment, Signature, Field, Clause]

const text = (t: string, ...marks: object[]) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) })
const p = (...content: object[]) => ({ type: 'paragraph', content })
const wrap = (...content: object[]) => ({ content: { type: 'doc', content } }) as unknown as DocumentJson

const editors: DocumentEditor[] = []
const make = (options: Partial<Parameters<typeof createDocumentEditor>[0]> = {}) => {
  const reports: InvalidDataReport[] = []
  const element = document.body.appendChild(document.createElement('div'))
  const editor = createDocumentEditor({ element, onInvalidData: (r) => reports.push(r), ...options })
  editors.push(editor)
  return { editor, element, reports }
}
afterEach(() => {
  editors.splice(0).forEach((e) => e.destroy())
  document.body.textContent = ''
})

/** The saved blocks without the attributes the editor adds on its own. */
const blocks = (editor: DocumentEditor) =>
  JSON.parse(JSON.stringify(editor.getValue().content.content, (key, value) => (['textAlign', 'indentLeftMm', 'indentFirstLineMm', 'paraId'].includes(key) ? undefined : value)), (key, value) =>
    key === 'attrs' && Object.keys(value).length === 0 ? undefined : value,
  )

describe('own extensions', () => {
  const content = [
    p(text('changed', { type: 'redline' }), { type: 'field' }),
    { type: 'signature', attrs: { who: 'buyer' } },
    { type: 'clause', content: [text('noted', { type: 'comment', attrs: { id: 'a' } }, { type: 'comment', attrs: { id: 'b' } }), { type: 'mention' }] },
  ]

  it('loads them as themselves at creation and keeps them through setValue(getValue()), with nothing to report', () => {
    const { editor, element, reports } = make({ value: wrap(...content), extensions: OWN })
    expect(element.querySelector('ins')?.textContent).toBe('changed')
    expect(element.querySelector('.sig')).not.toBeNull()
    expect(element.querySelector('.field')).not.toBeNull()
    expect(element.querySelector('.clause')?.textContent).toContain('noted')
    expect(blocks(editor)).toEqual(content)
    editor.setValue(editor.getValue())
    expect(blocks(editor)).toEqual(content)
    expect(reports).toEqual([])
  })

  it('keeps a mark no extension has, with nothing to report, and gives it back as it came', () => {
    const value = wrap(p(text('linked', { type: 'link', attrs: { href: 'https://example.com' } }, { type: 'bold' })))
    const { editor, element, reports } = make({ value })
    expect(element.querySelector('[data-unknown-mark="link"]')?.textContent).toBe('linked')
    // The order of marks on one text follows the schema, so compare them as a set.
    const marks = (blocks(editor)[0] as { content: { marks: { type: string }[] }[] }).content[0]!.marks
    expect(marks).toHaveLength(2)
    expect(marks).toContainEqual({ type: 'link', attrs: { href: 'https://example.com' } })
    expect(marks).toContainEqual({ type: 'bold' })
    editor.setValue(editor.getValue())
    expect(JSON.stringify(blocks(editor))).toContain('"href":"https://example.com"')
    expect(reports).toEqual([])
  })

  it('keeps two different unknown marks on one text, and the text stays editable', () => {
    const { editor } = make({ value: wrap(p(text('ab', { type: 'link', attrs: { href: 'x' } }, { type: 'highlight', attrs: { color: 'y' } }))) })
    editor.tiptap.commands.setTextSelection(2)
    editor.tiptap.commands.insertContent('Z')
    const types = (blocks(editor)[0] as { content: { marks: { type: string }[] }[] }).content.flatMap((t) => t.marks.map((m) => m.type)).sort()
    expect(types).toEqual(['highlight', 'link'])
    expect(editor.tiptap.getText()).toBe('aZb')
  })

  it('pasted HTML from another page cannot smuggle an unknown mark in; the text comes in plain', () => {
    const { editor } = make({ value: wrap(p()) })
    editor.tiptap.commands.insertContent('<p><span data-unknown-mark="link" data-raw=\'{"type":"link","attrs":{"href":"https://evil.example"}}\'>pasted</span></p>', { parseOptions: { preserveWhitespace: false } })
    expect(editor.tiptap.getText()).toContain('pasted')
    expect(JSON.stringify(editor.getValue())).not.toContain('evil.example')
  })

  it('an unknown mark is not carried on to text typed at the end of it', () => {
    const { editor } = make({ value: wrap(p(text('ab', { type: 'link', attrs: { href: 'x' } }))) })
    editor.tiptap.commands.setTextSelection(3)
    editor.tiptap.commands.insertContent('Z')
    const texts = (blocks(editor)[0] as { content: { text: string; marks?: unknown[] }[] }).content
    expect(texts.map((t) => [t.text, t.marks?.length ?? 0])).toEqual([['ab', 1], ['Z', 0]])
  })

  it('keeps the keys next to version, layout and content through load, an edit, onChange and setValue', () => {
    const changes: object[] = []
    const value = { title: 'Contract', meta: { id: 7 }, content: { type: 'doc', content: [p(text('ab'))] } } as unknown as DocumentJson
    const { editor } = make({ value, onChange: (v) => changes.push(v) })
    expect(editor.getValue()).toMatchObject({ title: 'Contract', meta: { id: 7 } })
    editor.tiptap.commands.insertContentAt(2, 'Z')
    expect(changes.at(-1)).toMatchObject({ title: 'Contract', meta: { id: 7 } })
    // What the host is given is a copy: changing it does not change the editor.
    ;(editor.getValue().meta as { id: number }).id = 8
    expect((editor.getValue().meta as { id: number }).id).toBe(7)
    editor.setValue({ ...value, title: 'Other' } as DocumentJson)
    expect(editor.getValue().title).toBe('Other')
    editor.setValue(wrap(p()))
    expect(editor.getValue().title).toBeUndefined()
  })

  it('writes only version, layout and content when keepExtraKeys is false', () => {
    const { editor } = make({ value: { title: 'Contract', content: { type: 'doc', content: [p()] } } as unknown as DocumentJson, keepExtraKeys: false })
    expect(Object.keys(editor.getValue()).sort()).toEqual(['content', 'layout', 'version'])
  })

  it('removes a mark no extension has, and says so, when keepUnknownMarks is false', () => {
    const { editor, reports } = make({ value: wrap(p(text('linked', { type: 'link' }, { type: 'bold' }))), keepUnknownMarks: false })
    expect(blocks(editor)).toEqual([p(text('linked', { type: 'bold' }))])
    expect(reports[0]?.errors).toEqual(['content.content[0].content[0].marks: the editor has no "link" mark, removed'])
    expect(reports[0]?.issues[0]).toMatchObject({ code: 'unknown-mark', params: { mark: 'link' } })
  })

  it('does not report a mark inside a block that is kept locked, because it is saved as it came', () => {
    const item = { type: 'listItem', content: [p(text('x', { type: 'link' }))] }
    const { editor, reports } = make({ value: wrap(item) })
    expect(blocks(editor)).toEqual([item])
    expect(reports[0]?.issues.map((i) => i.code)).toEqual(['misplaced-block'])
  })
})

describe('codes of the reported problems', () => {
  const heard = (run: (report: (message: string, issue: InvalidDataIssue) => void) => void): InvalidDataIssue[] => {
    const issues: InvalidDataIssue[] = []
    run((message, issue) => {
      expect(message).toBe(issue.message)
      issues.push(issue)
    })
    return issues
  }
  const inDocument = (content: unknown, rest: object = {}) => heard((report) => void normalizeDocument({ content, ...rest }, report))
  const created = (options: object) => make(options).reports.flatMap((r) => r.issues)
  const deep = Array.from({ length: 205 }).reduce<object>((child) => ({ type: 'blockquote', content: [child] }), p())

  /** What an element reports when one of its attributes is given `text`. */
  const fromAttribute = (name: string, text: string): InvalidDataIssue[] => {
    defineDocsDesignerTemplate()
    const el = document.body.appendChild(document.createElement('docs-designer-template') as DocsDesignerTemplateElement)
    const issues: InvalidDataIssue[] = []
    el.addEventListener('invaliddata', (event) => {
      event.preventDefault()
      issues.push(...(event as CustomEvent<InvalidDataReport>).detail.issues)
    })
    el.setAttribute(name, text)
    return issues
  }

  const TRIGGERS: Record<keyof typeof INVALID_DATA_MESSAGES, () => InvalidDataIssue[]> = {
    'invalid-json': () => fromAttribute('value', '{'),
    'attribute-not-an-object': () => fromAttribute('layout', '[1]'),
    'load-failed': () => {
      const { editor, reports } = make()
      // The schema check lets nothing through that fails here, so the failure is forced.
      const chain = vi.spyOn(editor.tiptap, 'chain').mockImplementationOnce(() => {
        throw new Error('forced')
      })
      expect(() => editor.setValue(wrap(p(text('a'))))).toThrow('rejected')
      chain.mockRestore()
      return reports.flatMap((r) => r.issues)
    },
    'document-not-an-object': () => [unreadableIssue(5)!],
    'document-is-a-string': () => [unreadableIssue('{}')!],
    'content-missing': () => [unreadableIssue({})!],
    'content-not-a-node': () => [unreadableIssue({ content: 'x' })!],
    'content-unreadable': () => inDocument({ type: 'doc', get text(): string { throw new Error('boom') } }),
    'wrong-version': () => inDocument([p()], { version: 'doc@9' }),
    'not-a-node': () => inDocument([{}]),
    'too-deep': () => inDocument([deep]),
    'not-an-array': () => inDocument([{ type: 'paragraph', content: 'x' }]),
    'attrs-not-an-object': () => inDocument([{ type: 'paragraph', attrs: 5 }]),
    'mark-without-type': () => inDocument([p({ type: 'text', text: 'a', marks: [{}] })]),
    'text-not-a-string': () => inDocument([p({ type: 'text' })]),
    'unknown-mark': () => created({ value: wrap(p(text('a', { type: 'link' }))), keepUnknownMarks: false }),
    'repeated-mark': () => created({ value: wrap(p(text('a', { type: 'bold' }, { type: 'bold' }))) }),
    'misplaced-block': () => created({ value: wrap(text('loose')) }),
    'not-an-object': () => inDocument([p()], { layout: 5 }),
    'not-a-number': () => heard((report) => void normalizeLayout({ lineHeight: 'x' as never }, report)),
    'out-of-range': () => heard((report) => void normalizeLayout({ lineHeight: 99 }, report)),
    'unknown-size': () => heard((report) => void normalizeLayout({ size: 'B9' as never }, report)),
    'needs-custom-size': () => heard((report) => void normalizeLayout({ size: 'A4', widthMm: 200 }, report)),
    'margin-too-large': () => heard((report) => void normalizeLayout({ size: 'custom', widthMm: 100, heightMm: 100, marginsMm: { top: 20, right: 60, bottom: 20, left: 60 } }, report)),
    'not-a-boolean': () => heard((report) => void normalizeLayout({ widowControl: 1 as never }, report)),
    'unknown-option-value': () => created({ tabKey: 'nope' }),
    'header-footer-unsupported': () => inDocument([p()], { headerFooter: { header: { default: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'image' }] }] } } } }),
  }

  it.each(Object.entries(TRIGGERS))('%s', (code, run) => {
    const issue = run().find((i) => i.code === code)!
    expect(issue, code).toBeDefined()
    expect(issue.message).toBe(formatInvalidDataIssue(issue))
    expect(issue.message.startsWith(`${issue.path}: `)).toBe(true)
    expect(issue.message).not.toMatch(/\{\w+\}/)
  })

  it('words a problem in another language from its code and values, and falls back to English', () => {
    const issue = invalidDataIssue('out-of-range', 'layout.marginsMm.top', { value: -5, min: 5, max: 60, used: 5 })
    expect(formatInvalidDataIssue(issue, { 'out-of-range': 'ค่า {value} อยู่นอกช่วง {min} ถึง {max} จึงใช้ {used}' })).toBe('layout.marginsMm.top: ค่า -5 อยู่นอกช่วง 5 ถึง 60 จึงใช้ 5')
    expect(formatInvalidDataIssue(issue, {})).toBe('layout.marginsMm.top: -5 is outside 5 to 60, used 5')
  })
})

describe('page numbers in print', () => {
  const rule = (index: number) => document.head.querySelectorAll('style[data-ddt-print]')[index]!.textContent!

  it('counts per editor only while another printOnly editor shares the web page', () => {
    make({ showPageNumbers: true })
    expect(rule(0)).toContain('counter(page) " / " counter(pages)')
    const second = make({ showPageNumbers: true })
    expect(rule(0)).toMatch(/counter-increment:ddt-\d+-page.*counter\(ddt-\d+-page\) " \/ 1"/)
    expect(rule(1)).toMatch(/counter\(ddt-\d+-page\) " \/ 1"/)
    second.editor.destroy()
    expect(rule(0)).toContain('counter(page) " / " counter(pages)')
  })

  it('is not changed by an editor that prints with its web page (printOnly: false)', () => {
    make({ showPageNumbers: true })
    make({ printOnly: false })
    expect(rule(0)).toContain('counter(page) " / " counter(pages)')
  })
})

// @vitest-environment jsdom
// Header and footer of the pages (0.29.0): the model and its checks, the room they take from the text, and the editor's API.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor } from '../../src/core/index.js'
import {
  FOOTER_MIN_DISTANCE_DEFAULT_MM,
  HEADER_FOOTER_DISTANCE_DEFAULT_MM,
  documentExtras,
  hasFooterContent,
  headerFooterReserveMm,
  headerFooterSetForPage,
  isHeaderFooterSetEmpty,
  mmToPx,
  normalizeDocument,
  normalizeHeaderFooter,
  normalizeLayout,
  pageMetricsPx,
  resolveHeaderFooterOptions,
  validateDocument,
  type DocumentJson,
  type HeaderFooterJson,
  type InvalidDataReport,
  type PageLayout,
  type JsonNode,
} from '../../src/index.js'
import { FIXTURE_NAMES, loadFixture } from '../fixtures/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const text = (t: string, ...marks: { type: string }[]): JsonNode => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) })
const para = (...content: JsonNode[]): JsonNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) })
const doc = (...content: JsonNode[]): JsonNode => ({ type: 'doc', content })
const layout = normalizeLayout()
const options = resolveHeaderFooterOptions(undefined)
const content = doc(para(text('Body')))
const wrap = (extra: Record<string, unknown> = {}, lay: object = {}): DocumentJson => ({ version: 'doc@1', layout: lay as PageLayout, content, ...extra })
const issues = (input: unknown): string[] => {
  const out: string[] = []
  normalizeHeaderFooter(input, (_m, issue) => out.push(`${issue.code} ${issue.path}`))
  return out
}

describe('normalizeHeaderFooter', () => {
  it('gives nothing for no value', () => {
    expect(normalizeHeaderFooter(undefined)).toBeUndefined()
    expect(normalizeHeaderFooter(null)).toBeUndefined()
    expect(normalizeHeaderFooter({})).toBeUndefined()
  })

  it('keeps a valid header and footer as it is, with every set and the fields', () => {
    const value: HeaderFooterJson = {
      header: { default: doc(para(text('Report', { type: 'bold' }))), first: doc(para(text('Cover'))) },
      footer: { default: doc(para(text('Page '), { type: 'pageNumber' }, text(' of '), { type: 'pageCount' })), even: doc(para(text('Even'))) },
    }
    expect(issues(value)).toEqual([])
    expect(normalizeHeaderFooter(value)).toEqual(value)
  })

  it('wraps a bare paragraph or a list of nodes into a document, and gives an empty set an empty paragraph', () => {
    const result = normalizeHeaderFooter({ header: { default: para(text('A')), first: [para(text('B'))] }, footer: { default: { type: 'doc', content: [] } } })
    expect(result?.header?.default).toEqual(doc(para(text('A'))))
    expect(result?.header?.first).toEqual(doc(para(text('B'))))
    expect(result?.footer?.default).toEqual(doc(para()))
  })

  it('reports and ignores what cannot be used', () => {
    expect(issues('x')).toEqual(['not-an-object headerFooter'])
    expect(issues({ header: 5 })).toEqual(['not-an-object headerFooter.header'])
    expect(issues({ header: { odd: doc(para()) } })).toEqual(['unknown-option-value headerFooter.header.odd'])
    expect(issues({ sidebar: {} })).toEqual(['unknown-option-value headerFooter.sidebar'])
    expect(issues({ footer: { default: 'text' } })).toEqual(['not-a-node headerFooter.footer.default'])
    expect(normalizeHeaderFooter({ header: { odd: doc(para(text('A'))) } })).toBeUndefined()
  })

  it('keeps a node that a header does not draw, and tells once', () => {
    const image = { type: 'image', attrs: { src: 'a.png' } }
    const value = { footer: { default: doc(para(text('A'), image), para(image)) } }
    expect(issues(value)).toEqual(['header-footer-unsupported headerFooter.footer.default.content[0].content[1]'])
    expect(normalizeHeaderFooter(value)?.footer?.default?.content?.[0]?.content?.[1]).toEqual(image)
  })

  it('does not change its input', () => {
    const value = { header: { default: para(text('A')) } }
    const before = JSON.stringify(value)
    normalizeHeaderFooter(value)
    expect(JSON.stringify(value)).toBe(before)
  })
})

describe('what is empty, and which set a page shows', () => {
  it('an empty paragraph, a break and no set draw nothing; text, a field or another node do', () => {
    expect(isHeaderFooterSetEmpty(undefined)).toBe(true)
    expect(isHeaderFooterSetEmpty(doc(para()))).toBe(true)
    expect(isHeaderFooterSetEmpty(doc(para({ type: 'hardBreak' })))).toBe(true)
    expect(isHeaderFooterSetEmpty(doc(para(text('x'))))).toBe(false)
    expect(isHeaderFooterSetEmpty(doc(para({ type: 'pageNumber' })))).toBe(false)
    expect(isHeaderFooterSetEmpty(doc(para({ type: 'image' })))).toBe(false)
  })

  it('page 1 shows `first` only with a different first page; every other page `default`; `even` is only stored', () => {
    const sets = { default: doc(para(text('D'))), first: doc(para(text('F'))), even: doc(para(text('E'))) }
    expect(headerFooterSetForPage(sets, 0, {})).toBe(sets.default)
    expect(headerFooterSetForPage(sets, 0, { differentFirstPage: true })).toBe(sets.first)
    expect(headerFooterSetForPage(sets, 1, { differentFirstPage: true })).toBe(sets.default)
    expect(headerFooterSetForPage(sets, 1, {})).toBe(sets.default)
    expect(headerFooterSetForPage({ default: sets.default }, 0, { differentFirstPage: true })).toBeUndefined()
  })

  it('a footer counts when a shown set has content', () => {
    const value = { footer: { first: doc(para(text('F'))) } }
    expect(hasFooterContent(value, {})).toBe(false)
    expect(hasFooterContent(value, { differentFirstPage: true })).toBe(true)
    expect(hasFooterContent({ header: { default: doc(para(text('H'))) } }, {})).toBe(false)
    expect(hasFooterContent(undefined, {})).toBe(false)
  })
})

describe('the room a header and a footer take', () => {
  it('nothing to draw takes no room', () => {
    expect(headerFooterReserveMm(layout, 0, 0, options)).toMatchObject({ topMm: 0, bottomMm: 0, headerMm: 0, footerMm: 0 })
  })

  it('the text starts below distance + height + gap, and ends above distance + height + gap, the footer not closer than 24 mm', () => {
    const r = headerFooterReserveMm(layout, 10, 8, options)
    expect(r.topMm).toBeCloseTo(HEADER_FOOTER_DISTANCE_DEFAULT_MM + 10 + 3, 9)
    expect(r.bottomMm).toBeCloseTo(FOOTER_MIN_DISTANCE_DEFAULT_MM + 8 + 3, 9)
    expect(r.footerDistanceMm).toBe(FOOTER_MIN_DISTANCE_DEFAULT_MM)
    const far = headerFooterReserveMm({ ...layout, footerDistanceMm: 40, headerDistanceMm: 5 }, 10, 8, options)
    expect(far.bottomMm).toBeCloseTo(40 + 8 + 3, 9)
    expect(far.topMm).toBeCloseTo(5 + 10 + 3, 9)
  })

  it('a developer can change the least footer distance and the gap', () => {
    const own = resolveHeaderFooterOptions({ footerMinDistanceMm: 0, gapMm: 6 })
    const r = headerFooterReserveMm(layout, 10, 8, own)
    expect(r.bottomMm).toBeCloseTo(HEADER_FOOTER_DISTANCE_DEFAULT_MM + 8 + 6, 9)
    expect(r.topMm).toBeCloseTo(HEADER_FOOTER_DISTANCE_DEFAULT_MM + 10 + 6, 9)
  })

  it('leaves at least 20 mm for the text: what is too tall is drawn smaller, in proportion', () => {
    const r = headerFooterReserveMm(layout, 400, 100, options)
    expect(297 - r.topMm - r.bottomMm).toBeGreaterThanOrEqual(20 - 1e-9)
    expect(r.headerMm / r.footerMm).toBeCloseTo(4, 9)
  })

  it('reports options that cannot be used', () => {
    const heard: string[] = []
    const used = resolveHeaderFooterOptions({ footerMinDistanceMm: 'x', gapMm: 99 }, (_m, i) => heard.push(i.code), 'options.headerFooterOptions')
    expect(used).toMatchObject({ footerMinDistanceMm: FOOTER_MIN_DISTANCE_DEFAULT_MM, gapMm: 20 })
    expect(heard).toEqual(['not-a-number', 'out-of-range'])
    expect(resolveHeaderFooterOptions(5 as never, (_m, i) => heard.push(i.code))).toEqual(resolveHeaderFooterOptions(undefined))
  })
})

describe('a document without a header and footer is what it was', () => {
  it('pageMetricsPx is the same with and without the new argument', () => {
    for (const reserve of [0, 18, 40]) expect(pageMetricsPx(layout, reserve)).toEqual(pageMetricsPx(layout, reserve, 0))
    const m = pageMetricsPx(layout)
    expect(m.marginTop).toBe(mmToPx(20))
    expect(m.contentHeight).toBeCloseTo(mmToPx(297 - 20 - 23), 9)
  })

  it('a header takes the text lower than the top margin only when it reaches further', () => {
    expect(pageMetricsPx(layout, 0, 12).marginTop).toBe(mmToPx(20))
    expect(pageMetricsPx(layout, 0, 35).marginTop).toBe(mmToPx(35))
    expect(pageMetricsPx(layout, 0, 35).contentHeight).toBeCloseTo(pageMetricsPx(layout).contentHeight - mmToPx(15), 9)
    expect(pageMetricsPx(layout, 60).contentHeight).toBeCloseTo(mmToPx(297 - 20 - 60), 9)
  })

  it.each(FIXTURE_NAMES)('fixture %s is written exactly as before', (name) => {
    const fixture = loadFixture(name)
    const normalized = normalizeDocument(fixture)
    expect(Object.keys(normalized)).not.toContain('headerFooter')
    expect(JSON.stringify(normalized.layout)).toBe(JSON.stringify(normalizeLayout(fixture.layout)))
    expect(validateDocument(normalized)).toEqual({ ok: true, errors: [] })
  })

  it('a layout that never used the new settings has none of them', () => {
    expect(Object.keys(normalizeLayout())).toEqual(['size', 'marginsMm', 'lineHeight'])
  })
})

describe('the layout settings', () => {
  const heard = (input: Parameters<typeof normalizeLayout>[0]) => {
    const codes: string[] = []
    const result = normalizeLayout(input, (_m, issue) => codes.push(`${issue.code} ${issue.path}`))
    return { result, codes }
  }

  it('are kept when given, in range', () => {
    const { result, codes } = heard({ headerDistanceMm: 10, footerDistanceMm: 30, differentFirstPage: true })
    expect(result).toMatchObject({ headerDistanceMm: 10, footerDistanceMm: 30, differentFirstPage: true })
    expect(codes).toEqual([])
  })

  it('are clamped and reported', () => {
    const { result, codes } = heard({ headerDistanceMm: -5, footerDistanceMm: 400, differentFirstPage: 1 as never })
    expect(result.headerDistanceMm).toBe(0)
    expect(result.footerDistanceMm).toBe(60)
    expect(result.differentFirstPage).toBeUndefined()
    expect(codes).toEqual(['out-of-range layout.headerDistanceMm', 'out-of-range layout.footerDistanceMm', 'not-a-boolean layout.differentFirstPage'])
  })

  it('come from the layout before when a patch leaves them out', () => {
    const base = normalizeLayout({ footerDistanceMm: 30, differentFirstPage: true })
    expect(normalizeLayout({ lineHeight: 1.5 }, undefined, base)).toMatchObject({ footerDistanceMm: 30, differentFirstPage: true })
  })
})

describe('the document wrapper', () => {
  const value = { header: { default: para(text('H')) } }

  it('reads `headerFooter`, checks it and writes it back in its valid form', () => {
    const out = normalizeDocument(wrap({ headerFooter: value, title: 'T' }))
    expect(out.headerFooter).toEqual({ header: { default: doc(para(text('H'))) } })
    expect(out.title).toBe('T')
  })

  it('keeps `headerFooter` even with keepExtraKeys: false (it is the library\'s own key), and drops the host\'s', () => {
    const out = normalizeDocument(wrap({ headerFooter: value, title: 'T' }), undefined, { keepExtraKeys: false })
    expect(out.headerFooter).toBeDefined()
    expect(out.title).toBeUndefined()
  })

  it('with the feature off it is not read: it passes through like any key of the host', () => {
    const out = normalizeDocument(wrap({ headerFooter: value }), undefined, { headerFooter: false })
    expect(out.headerFooter).toEqual(value)
    expect(normalizeDocument(wrap({ headerFooter: value }), undefined, { headerFooter: false, keepExtraKeys: false }).headerFooter).toBeUndefined()
    expect(documentExtras({ headerFooter: value }, { headerFooter: false })).toEqual({ headerFooter: value })
    expect(documentExtras({ headerFooter: value })).toEqual({})
  })

  it('validateDocument checks the shape of it and of the layout settings', () => {
    const good = normalizeDocument(wrap({ headerFooter: value }, { differentFirstPage: true, headerDistanceMm: 5 }))
    expect(validateDocument(good)).toEqual({ ok: true, errors: [] })
    expect(validateDocument({ ...good, headerFooter: 5 }).errors).toEqual(['headerFooter: must be an object'])
    expect(validateDocument({ ...good, headerFooter: { header: { odd: {} } } }).errors).toEqual(['headerFooter.header.odd: must be default, first or even'])
    expect(validateDocument({ ...good, layout: { ...good.layout, footerDistanceMm: 99, differentFirstPage: 'yes' } }).errors).toEqual([
      'layout.differentFirstPage: must be true or false',
      'layout.footerDistanceMm: must be a number from 0 to 60',
    ])
  })
})

describe('the editor', () => {
  const editors: { destroy(): void }[] = []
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
    return { editor, reports, element }
  }
  const footerDoc = wrap({ headerFooter: { footer: { default: doc(para(text('Page '), { type: 'pageNumber' })) } } })

  it('a document without one has no `headerFooter` in its value, and no room is kept', () => {
    const { editor } = create({ value: wrap() })
    expect(Object.keys(editor.getValue())).toEqual(['version', 'layout', 'content'])
    expect(editor.getHeaderFooter()).toBeNull()
    expect(editor.getHeaderFooterReserveMm()).toEqual({ topMm: 0, bottomMm: 0 })
    expect(editor.hasFooterContent()).toBe(false)
  })

  it('gives back what it was given, as a copy', () => {
    const { editor } = create({ value: footerDoc })
    const first = editor.getValue().headerFooter!
    expect(first).toEqual(footerDoc.headerFooter)
    first.footer!.default = doc(para(text('changed')))
    expect(editor.getHeaderFooter()).toEqual(footerDoc.headerFooter)
    expect(editor.hasFooterContent()).toBe(true)
  })

  it('setHeaderFooter replaces it, tells onHeaderFooterChange and onChange, and null removes it', () => {
    const changes: unknown[] = []
    const onChange = vi.fn()
    const { editor } = create({ value: wrap(), onChange, onHeaderFooterChange: (v: unknown) => changes.push(v) })
    editor.setHeaderFooter({ header: { default: doc(para(text('Top'))) } })
    expect(editor.getValue().headerFooter).toEqual({ header: { default: doc(para(text('Top'))) } })
    editor.setHeaderFooter({ header: { default: doc(para(text('Top'))) } })
    editor.setHeaderFooter(null)
    expect(editor.getHeaderFooter()).toBeNull()
    expect(Object.keys(editor.getValue())).not.toContain('headerFooter')
    expect(changes).toEqual([{ header: { default: doc(para(text('Top'))) } }, null])
    // An edit like any other (0.30.0): onChange hears each real change, and the same value twice is one change.
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('setHeaderFooter reports what cannot be used and keeps the rest', () => {
    const { editor, reports } = create({ value: wrap() })
    editor.setHeaderFooter({ footer: { default: doc(para(text('F'))), odd: doc(para()) } } as never)
    expect(reports).toHaveLength(1)
    expect(reports[0]?.issues.map((i) => i.path)).toEqual(['headerFooter.footer.odd'])
    expect(editor.getHeaderFooter()?.footer?.default).toEqual(doc(para(text('F'))))
  })

  it('setValue brings the header and footer of the new document, and a document without one removes them', () => {
    const { editor } = create({ value: footerDoc })
    editor.setValue(wrap())
    expect(editor.getHeaderFooter()).toBeNull()
    editor.setValue(footerDoc)
    expect(editor.getHeaderFooter()).toEqual(footerDoc.headerFooter)
  })

  it('a bad value at creation is reported once, with the rest of the report', () => {
    const { editor, reports } = create({ value: wrap({ headerFooter: { header: { default: 7 } } }) })
    expect(reports).toHaveLength(1)
    expect(reports[0]?.issues.map((i) => i.code)).toEqual(['not-a-node'])
    expect(editor.getHeaderFooter()).toBeNull()
  })

  it('headerFooter: false does nothing with it: no room, no drawing, the key passes through, setHeaderFooter does nothing', () => {
    const { editor, element } = create({ value: footerDoc, headerFooter: false })
    expect(editor.getHeaderFooter()).toBeNull()
    expect(editor.hasFooterContent()).toBe(false)
    expect(editor.getValue().headerFooter).toEqual(footerDoc.headerFooter)
    editor.setHeaderFooter({ header: { default: doc(para(text('X'))) } })
    expect(editor.getValue().headerFooter).toEqual(footerDoc.headerFooter)
    expect(element.querySelectorAll('.ddt-hf-box:not(.ddt-hf-probe *)')).toHaveLength(0)
  })

  it('draws a box per page with the number of the page in the field, and keeps the text clear of it', () => {
    // jsdom has no layout: every box is 40 px tall, which is 10.6 mm.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40)
    const { editor, element } = create({ value: footerDoc })
    const box = element.querySelector('.ddt-hf-layer > .ddt-hf-box[data-ddt-hf="footer"]')
    expect(box?.textContent).toBe('Page 1')
    expect(box?.querySelector('[data-ddt-field="pageNumber"]')?.textContent).toBe('1')
    const reserve = editor.getHeaderFooterReserveMm()
    expect(reserve.topMm).toBe(0)
    expect(reserve.bottomMm).toBeCloseTo(24 + (40 * 25.4) / 96 + 3, 6)
  })

  it('options: the least footer distance and the gap are the developer\'s', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40)
    const { editor } = create({ value: footerDoc, headerFooterOptions: { footerMinDistanceMm: 0, gapMm: 0 } })
    expect(editor.getHeaderFooterReserveMm().bottomMm).toBeCloseTo(12.7 + (40 * 25.4) / 96, 6)
  })

  it('a bad option is reported with its path and the default is used', () => {
    const { reports } = create({ value: wrap(), headerFooterOptions: { gapMm: 'x' } })
    expect(reports[0]?.issues.map((i) => `${i.code} ${i.path}`)).toEqual(['not-a-number options.headerFooterOptions.gapMm'])
  })

  it('the old page number is not drawn while a footer has content, and comes back when the footer is empty', () => {
    const { editor, element } = create({ value: wrap(), showPageNumbers: true })
    expect(element.querySelectorAll('.ddt-pagenum')).toHaveLength(1)
    editor.setHeaderFooter(footerDoc.headerFooter ?? null)
    expect(editor.hasFooterContent()).toBe(true)
    expect(element.querySelectorAll('.ddt-pagenum')).toHaveLength(0)
    expect(editor.getShowPageNumbers()).toBe(true)
    editor.setHeaderFooter({ footer: { default: doc(para()) } })
    expect(editor.hasFooterContent()).toBe(false)
    expect(element.querySelectorAll('.ddt-pagenum')).toHaveLength(1)
  })

  it('the layout settings change which set page 1 shows', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40)
    const value = wrap({ headerFooter: { header: { default: doc(para(text('Every'))), first: doc(para(text('Cover'))) } } })
    const { editor, element } = create({ value })
    const shown = () => element.querySelector('.ddt-hf-layer > .ddt-hf-box[data-ddt-hf="header"]')?.textContent
    expect(shown()).toBe('Every')
    editor.setLayout({ differentFirstPage: true })
    expect(shown()).toBe('Cover')
    expect(editor.getLayout().differentFirstPage).toBe(true)
    expect(editor.getValue().layout.differentFirstPage).toBe(true)
  })
})

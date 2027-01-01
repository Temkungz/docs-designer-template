import {
  HEADER_FOOTER_FIELD_TYPES,
  headerFooterReserveMm,
  headerFooterSetForPage,
  headerFooterSlotForPage,
  isHeaderFooterSetEmpty,
  mmToPx,
  pageMetricsPx,
  pxToMm,
  shownHeaderFooterSlots,
  type HeaderFooterJson,
  type HeaderFooterReserve,
  type HeaderFooterSets,
  type JsonNode,
  type PageLayout,
  type PageMetricsPx,
  type ResolvedHeaderFooterOptions,
} from '../spec/index.js'
import { normalizeColor, normalizeFontFamily, normalizeFontSizePt, normalizeTextAlign, textAlignStyle } from './extensions/index.js'

/** What the fields of a page show. */
export interface HeaderFooterFields {
  /** 1-based number of the page, and the number of pages. */
  page: number
  pages: number
}

type Mark = NonNullable<JsonNode['marks']>[number]

/** Wraps `inner` in the elements of the marks the header and footer draw (bold, italic, underline, strike, and the colour, size and font of `textStyle`). */
function withMarks(doc: Document, inner: Node, marks: Mark[] | undefined): Node {
  let node = inner
  for (const mark of marks ?? []) {
    let wrap: HTMLElement | null = null
    if (mark.type === 'bold') wrap = doc.createElement('strong')
    else if (mark.type === 'italic') wrap = doc.createElement('em')
    else if (mark.type === 'underline') wrap = doc.createElement('u')
    else if (mark.type === 'strike') wrap = doc.createElement('s')
    else if (mark.type === 'textStyle') {
      const color = normalizeColor(mark.attrs?.color)
      const size = normalizeFontSizePt(mark.attrs?.fontSize)
      const family = normalizeFontFamily(mark.attrs?.fontFamily)
      const css = [color ? `color:${color}` : '', size === null ? '' : `font-size:${size}pt`, family ? `font-family:${family}` : ''].filter(Boolean).join(';')
      if (css) {
        wrap = doc.createElement('span')
        wrap.style.cssText = css
      }
    }
    if (!wrap) continue
    wrap.appendChild(node)
    node = wrap
  }
  return node
}

/** One paragraph of a set as an element. Only what a header and a footer draw: text, line breaks and the fields; nothing else is drawn. */
function renderParagraph(doc: Document, paragraph: JsonNode, fields: HeaderFooterFields): HTMLElement {
  const p = doc.createElement('p')
  const align = textAlignStyle(normalizeTextAlign(paragraph.attrs?.textAlign))
  if (align) p.style.cssText = align
  for (const child of paragraph.content ?? []) {
    if (child.type === 'text' && typeof child.text === 'string') {
      p.appendChild(withMarks(doc, doc.createTextNode(child.text), child.marks))
    } else if (child.type === 'hardBreak') {
      p.appendChild(doc.createElement('br'))
    } else if (child.type && HEADER_FOOTER_FIELD_TYPES.has(child.type)) {
      const field = doc.createElement('span')
      field.className = 'ddt-hf-field'
      field.setAttribute('data-ddt-field', child.type)
      field.textContent = String(child.type === 'pageNumber' ? fields.page : fields.pages)
      p.appendChild(withMarks(doc, field, child.marks))
    }
  }
  return p
}

/** The paragraphs of a set (a `doc` node) as elements, for a page. A node of another kind is left out. */
export function renderHeaderFooterSet(doc: Document, set: JsonNode | undefined, fields: HeaderFooterFields): HTMLElement[] {
  if (!set) return []
  const paragraphs = set.type === 'doc' ? (set.content ?? []) : [set]
  return paragraphs.filter((node) => node.type === 'paragraph').map((node) => renderParagraph(doc, node, fields))
}

/** What the view knows about the height of what is drawn, in mm. */
interface Measured {
  key: string
  headerMm: number
  footerMm: number
}

export interface HeaderFooterView {
  /**
   * The room of the header and of the footer for `layout` (null when there is nothing to draw). It measures the tallest shown set of each, at the width of
   * the text area, so the result is the same on every page.
   */
  measure(layout: PageLayout, headerFooter: HeaderFooterJson | undefined): HeaderFooterReserve | null
  /**
   * Draws the header and the footer of every page into the layer. `reserve` is what `measure` gave. `skip` is the page whose header and footer are being edited
   * (they are open together): the editors stand there, so those copies are not drawn.
   */
  render(layout: PageLayout, headerFooter: HeaderFooterJson | undefined, metrics: PageMetricsPx, pageCount: number, reserve: HeaderFooterReserve | null, skip?: { page: number } | null): void
  /**
   * The header and the footer of one page (0-based `page`) for printing: elements without a place of their own on the sheet, and the distance of their top edge
   * from the top edge of the sheet (px). Made from the stored content, so a header or footer that is open for editing is printed as it is now.
   */
  printBoxes(layout: PageLayout, headerFooter: HeaderFooterJson | undefined, metrics: PageMetricsPx, pageCount: number, reserve: HeaderFooterReserve | null, page: number): HeaderFooterPrintBoxes
  destroy(): void
}

/** The header and the footer of a page for printing (see `HeaderFooterView.printBoxes`); `topPx` is measured from the top edge of the sheet. */
export interface HeaderFooterPrintBoxes {
  header?: { el: HTMLElement; topPx: number }
  footer?: { el: HTMLElement; topPx: number }
}

/**
 * The header and the footer of the pages, drawn read only into `layer` (a box as large as the paper, above the white sheets and below the text).
 * Heights are measured in a hidden copy at the width of the text area, so a header grows with its content like in Word; a size that changes later
 * (a web font that arrives) is told to `onResize`.
 */
export function createHeaderFooterView(options: { doc: Document; layer: HTMLElement; options: ResolvedHeaderFooterOptions; onResize: () => void }): HeaderFooterView {
  const { doc, layer } = options
  const probe = doc.createElement('div')
  probe.className = 'ddt-hf-probe'
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;overflow:hidden;height:0'
  layer.appendChild(probe)
  let measured: Measured | null = null
  // The boxes that were measured: when the browser tells that one of them has another height now (a web font arrived), the measure is made again.
  // The first call of a ResizeObserver only says that it started to look, so it is told apart by the heights.
  let boxes: HTMLElement[] = []
  const heights = (): string => boxes.map((box) => box.offsetHeight).join(',')
  let measuredHeights = ''
  const changed = (): boolean => !!measured && heights() !== measuredHeights
  let frame = 0
  const observer =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (!changed() || frame) return
          // Measured again in the next frame, not here: laying the pages out inside the observer's own turn changes sizes that are
          // being watched, and browsers report that to the web page as an error ("ResizeObserver loop ...", seen in WebKit).
          const view = doc.defaultView
          if (!view) return
          frame = view.requestAnimationFrame(() => {
            frame = 0
            if (!changed()) return
            measured = null
            options.onResize()
          })
        })
      : null

  const slotsOf = (sets: HeaderFooterSets | undefined, layout: PageLayout): JsonNode[] =>
    shownHeaderFooterSlots(layout)
      .map((slot) => sets?.[slot])
      .filter((set): set is JsonNode => !isHeaderFooterSetEmpty(set))

  const heightMm = (sets: JsonNode[], widthPx: number, fields: HeaderFooterFields): number => {
    let tallest = 0
    for (const set of sets) {
      const box = doc.createElement('div')
      box.className = 'ddt-hf-box'
      box.style.width = `${widthPx}px`
      box.style.position = 'relative'
      for (const p of renderHeaderFooterSet(doc, set, fields)) box.appendChild(p)
      probe.appendChild(box)
      boxes.push(box)
      tallest = Math.max(tallest, box.offsetHeight)
      observer?.observe(box)
    }
    return pxToMm(tallest)
  }

  return {
    measure(layout, headerFooter) {
      const headers = slotsOf(headerFooter?.header, layout)
      const footers = slotsOf(headerFooter?.footer, layout)
      if (headers.length === 0 && footers.length === 0) {
        observer?.disconnect()
        probe.textContent = ''
        boxes = []
        measured = null
        return null
      }
      const width = pageMetricsPx(layout).contentWidth
      // The widest field text counts: the page count is as wide as the last page number can be.
      const key = JSON.stringify([headers, footers, Math.round(width * 100)])
      if (!measured || measured.key !== key) {
        observer?.disconnect()
        probe.textContent = ''
        boxes = []
        probe.style.width = `${width}px`
        const fields = { page: 888, pages: 888 }
        measured = { key, headerMm: heightMm(headers, width, fields), footerMm: heightMm(footers, width, fields) }
        measuredHeights = heights()
      }
      return headerFooterReserveMm(layout, measured.headerMm, measured.footerMm, options.options)
    },
    render(layout, headerFooter, metrics, pageCount, reserve, skip) {
      layer.querySelectorAll(':scope > .ddt-hf-box').forEach((el) => el.remove())
      if (!reserve || !headerFooter) return
      const header = headerFooter.header
      const footer = headerFooter.footer
      // The other pages repeat a header or footer, so a screen reader is given one copy of each. The pair that is open is read from its editors.
      const read = new Set<string>()
      const keyOf = (kind: 'header' | 'footer', page: number): string => `${kind}:${headerFooterSlotForPage(page, layout)}`
      if (skip) read.add(keyOf('header', skip.page)).add(keyOf('footer', skip.page))
      for (let page = 0; page < pageCount; page++) {
        const fields = { page: page + 1, pages: pageCount }
        const top = page * metrics.pitch
        const place = (kind: 'header' | 'footer', set: JsonNode | undefined, heightMmValue: number, y: number): void => {
          if (heightMmValue <= 0 || isHeaderFooterSetEmpty(set)) return
          if (skip && skip.page === page) return
          const box = doc.createElement('div')
          box.className = `ddt-hf-box ddt-${kind}`
          box.setAttribute('data-ddt-hf', kind)
          box.setAttribute('data-ddt-page', String(page + 1))
          if (read.has(keyOf(kind, page))) box.setAttribute('aria-hidden', 'true')
          read.add(keyOf(kind, page))
          box.style.cssText = `position:absolute;left:${metrics.marginLeft}px;top:${y}px;width:${metrics.contentWidth}px;height:${mmToPx(heightMmValue)}px`
          for (const p of renderHeaderFooterSet(doc, set, fields)) box.appendChild(p)
          layer.appendChild(box)
        }
        place('header', headerFooterSetForPage(header, page, layout), reserve.headerMm, top + mmToPx(reserve.headerDistanceMm))
        place('footer', headerFooterSetForPage(footer, page, layout), reserve.footerMm, top + metrics.pageHeight - mmToPx(reserve.footerDistanceMm) - mmToPx(reserve.footerMm))
      }
    },
    printBoxes(layout, headerFooter, metrics, pageCount, reserve, page) {
      const result: HeaderFooterPrintBoxes = {}
      if (!reserve || !headerFooter) return result
      const fields = { page: page + 1, pages: pageCount }
      const make = (kind: 'header' | 'footer', set: JsonNode | undefined, heightMmValue: number, topPx: number): { el: HTMLElement; topPx: number } | undefined => {
        if (heightMmValue <= 0 || isHeaderFooterSetEmpty(set)) return undefined
        const el = doc.createElement('div')
        el.className = `ddt-hf-box ddt-${kind} ddt-hf-printed`
        el.setAttribute('data-ddt-hf-print', kind)
        el.style.cssText = `position:absolute;left:0;width:100%;height:${mmToPx(heightMmValue)}px;box-sizing:border-box;margin-right:0;margin-bottom:0`
        for (const p of renderHeaderFooterSet(doc, set, fields)) el.appendChild(p)
        return { el, topPx }
      }
      result.header = make('header', headerFooterSetForPage(headerFooter.header, page, layout), reserve.headerMm, mmToPx(reserve.headerDistanceMm))
      result.footer = make(
        'footer',
        headerFooterSetForPage(headerFooter.footer, page, layout),
        reserve.footerMm,
        metrics.pageHeight - mmToPx(reserve.footerDistanceMm) - mmToPx(reserve.footerMm),
      )
      return result
    },
    destroy() {
      observer?.disconnect()
      if (frame) doc.defaultView?.cancelAnimationFrame(frame)
      frame = 0
      layer.textContent = ''
    },
  }
}

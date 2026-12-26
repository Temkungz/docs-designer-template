/**
 * The print copy: the pages of a table with a row cut between pages, as the screen draws them.
 *
 * A browser that prints such a table cuts its rows by itself and does it differently from the editor and from every other browser: a cell that
 * ends early loses its lines on the last sheet, the next row is printed over the last lines of a merged cell, and Safari stretches a row until it
 * runs into the page number. Here the browser has nothing to cut. Just before printing (see `beforeprint` in editor.ts) the editor makes a copy of
 * its document next to the real one, and in the copy each table with a cut row is replaced by one box per page: a window of exactly the height of the
 * page, with the table laid out as on the screen behind it. The window shows the part of the table that the screen shows on that page, and the lines
 * that close and open the cut row (`.ddt-rowcuts`) are drawn on its edges. The copy is shown in print (the real document is not), and removed after it.
 * Nothing of the document changes: the copy lives outside the editable area, so the content, the selection and the undo history are not touched.
 *
 * The table in a window is laid out by the screen rules, not by the print rules, so the spacers of the page breaks (`.ddt-pagebreak`, `.ddt-pb-line`)
 * are frozen to the size they have on the screen, and the attributes that switch on the print rules of a split table are taken off the copy.
 */
import { quoteParts } from './quote-cut.js'

export const PRINT_COPY_CLASS = 'ddt-pcdoc'

/**
 * Firefox places an absolutely positioned box that has no `top` of its own wrongly once a sheet was forced before it: the header, the footer and the page
 * number that the opener of a sheet carries then stand higher on every sheet, over the text. So in Firefox each opener that carries one becomes the box they
 * are placed in (`[data-ddt-open]` in styles.ts). An opener inside a list item or an indented paragraph is narrower than the text area:
 * `--ddt-open-x` moves its boxes back to the left edge of the text area, `--ddt-open-w` makes them as wide as it again.
 */
export function anchorPrintBoxes(paper: HTMLElement): void {
  const copy = paper.querySelector<HTMLElement>(`:scope>.${PRINT_COPY_CLASS}`)
  const pm = (copy ?? paper.querySelector<HTMLElement>(':scope>.ddt-host'))?.querySelector<HTMLElement>('.ProseMirror')
  const view = paper.ownerDocument.defaultView
  if (!pm || !view) return
  // the copy is shown in print only: lay it out for a moment, out of the way and unseen, to measure where its openers start
  const hidden = copy?.style.cssText ?? ''
  if (copy) copy.style.cssText = `${hidden};display:block!important;position:absolute;left:0;top:0;width:100%;visibility:hidden`
  // CSS zoom around the editor scales the rectangles, not the computed lengths
  const scale = pm.offsetWidth ? pm.getBoundingClientRect().width / pm.offsetWidth : 1
  const [left, right] = contentEdges(view, pm)
  const found: Array<[HTMLElement, number, string]> = []
  for (const el of pm.querySelectorAll<HTMLElement>('.ddt-pagebreak')) {
    const row = el.tagName === 'TR'
    // not the first child: the line of a quote is put before the cell
    const carrier = row ? el.querySelector<HTMLElement>(':scope>td') : el
    if (!carrier || !(carrier.hasAttribute('data-ddt-pn') || carrier.querySelector(':scope>.ddt-hf-printed'))) continue
    const [from, to] = contentEdges(view, blockAround(view, el, pm))
    const before = (from - left) / (scale || 1)
    // the cell of a spacer row is drawn as a row of its own and has no width: its boxes get the width of the text area as a length
    const width = row ? `${(right - left) / (scale || 1)}px` : `calc(100% + ${before + (right - to) / (scale || 1)}px)`
    found.push([carrier, before, width])
  }
  if (copy) copy.style.cssText = hidden
  for (const [carrier, before, width] of found) {
    carrier.setAttribute('data-ddt-open', '')
    carrier.style.setProperty('--ddt-open-x', `${-before}px`)
    carrier.style.setProperty('--ddt-open-w', width)
  }
}

/** Where the content box of `el` starts and ends, sideways (client px). */
function contentEdges(view: Window, el: HTMLElement): [left: number, right: number] {
  const style = view.getComputedStyle(el)
  const rect = el.getBoundingClientRect()
  const px = (value: string): number => parseFloat(value) || 0
  return [rect.left + px(style.borderLeftWidth) + px(style.paddingLeft), rect.right - px(style.borderRightWidth) - px(style.paddingRight)]
}

/** In print the opener of a sheet is a block: it starts where the block around it starts its text. That block, for the spacer `el`. */
function blockAround(view: Window, el: HTMLElement, pm: HTMLElement): HTMLElement {
  let block = el.parentElement ?? pm
  while (block !== pm && /^(inline$|contents)/.test(view.getComputedStyle(block).display)) block = block.parentElement ?? pm
  return block
}

/**
 * The line at the side of a quote that goes over sheets, drawn sheet by sheet (see quote-cut.ts): the quote keeps the room of its line but not
 * its colour, and each part is a line of its own that hangs from the start of the quote or from the box that opens the sheet (`openers`, by the
 * 1-based number of the sheet). Where the parts stand is measured on the real document, which the screen lays out as the printer will.
 */
function drawQuoteLines(
  view: Window,
  pm: HTMLElement,
  real: HTMLElement,
  copied: HTMLElement,
  openers: ReadonlyMap<number, { el: HTMLElement }>,
  originY: number,
  scale: number,
  { pitch, contentHeight }: PrintCopyMetrics,
): void {
  const style = view.getComputedStyle(real)
  const px = (value: string): number => parseFloat(value) || 0
  const width = px(style.borderLeftWidth)
  if (!width || style.borderLeftStyle === 'none') return
  const line = `${style.borderLeftWidth} ${style.borderLeftStyle} ${style.borderLeftColor}`
  const doc = copied.ownerDocument
  const bar = (css: string): HTMLElement => {
    const el = doc.createElement('ddt-bar')
    el.style.cssText = `display:block;margin:0;padding:0;border:0;${css}`
    return el
  }
  copied.style.setProperty('border-left-color', 'transparent', 'important')
  const x = real.getBoundingClientRect().left
  quoteParts(real, originY, scale, pitch, contentHeight).forEach((part, i) => {
    const height = part.to - part.from
    if (height < 0.5) return
    let host = copied
    let left = -(px(style.paddingLeft) + width)
    let top = -(px(style.paddingTop) + px(style.borderTopWidth))
    if (i > 0) {
      const opener = openers.get(part.page + 1)?.el
      const spacer = real.querySelector<HTMLElement>(`.ddt-pagebreak[data-ddt-page="${part.page}"]`)
      if (!opener || !spacer || !copied.contains(opener)) return
      host = opener
      left = (x - contentEdges(view, blockAround(view, spacer, pm))[0]) / scale
      top = px(opener.style.height)
    }
    // a box without height, so the line takes no room
    const anchor = bar('position:relative;height:0')
    anchor.append(bar(`position:absolute;left:${left}px;top:${top}px;width:0;height:${height}px;border-left:${line}`))
    host.prepend(anchor)
  })
}

export interface PrintCopyMetrics {
  /** The distance from the top of a page to the top of the next one, and the top margin and the height of the text area of a page (px). */
  pitch: number
  marginTop: number
  contentHeight: number
}

/**
 * A header or footer is printed (0.32.0): the copy is made for every document, because the sheets are made in it. The margin of the page is not in `@page`
 * any more (that is small, so the header and the footer stand inside the page area), and each sheet opens with a gap as high as the top margin, which holds
 * the header and the footer of that sheet.
 */
export interface PrintSheet {
  /** Makes the first sheet: `pm` is the editable area of the copy. */
  first(pm: HTMLElement): void
  /** Makes `el`, the box that opens sheet `page` (2 and up, 1-based), the gap of the top margin and the carrier of the header and footer of that sheet. */
  open(el: HTMLElement, page: number): void
  /** How much of a sheet is left below the text area, up to the margin of `@page` (px): what a box that ends with the text area still has under it. */
  spareBelow: number
}

export interface PrintCopyOptions {
  /** The paper (it holds the editor): the copy is put in it, next to the editor. */
  paper: HTMLElement
  /** The editable area. */
  pm: HTMLElement
  /** The lines that close and open the rows cut between two pages (editor.ts keeps them as children, `top` from the top of the editable area, `border-top` as the line). */
  rowCuts: HTMLElement
  metrics: PrintCopyMetrics
  /** Browsers without page margin boxes draw the number of a page into the document: puts it on the box that opens page `page` (1-based). */
  putNumber?: (el: HTMLElement, page: number) => void
  /** The sheets of a document with a header or footer: the copy is then made for every document. */
  sheet?: PrintSheet
  /** Firefox: the rows of a table in a window keep the height they have on screen (see below). */
  freezeRows?: boolean
}

/**
 * The room a sheet needs below the text area before the first window of a table may be one piece too (px, 5 mm): with less, a window that comes out a
 * little lower in print than on the screen would not fit and would go to the next sheet as a whole.
 */
const FIRST_WINDOW_SPARE_PX = 19

/** What the screen draws for the page-break spacers, kept as plain inline styles on the copy (the print rules do not know the copy). */
const FROZEN_STYLE = ['display', 'width', 'height', 'vertical-align', 'white-space', 'position', 'margin'] as const

/*
 * What a window clips is still written into the PDF by WebKit (Safari): a search, a copy or a screen reader found every line of a split table once per
 * sheet. So in each window everything of the table that lies outside of it is made invisible. Nothing is removed, so lines and borders keep their places.
 * Only content is hidden (never a row or a cell, whose borders the next one shares).
 */

/** The elements that can be hidden as a whole: what stands directly in a cell (paragraphs, lists, tables in the table). */
const CELL_BLOCKS = 'td>*,th>*'

/** The element that wraps hidden text: not `span`, so no rule of the host page for spans meets it. */
const OFF_TAG = 'ddt-off'

type Band = [top: number, bottom: number]

interface TableBands {
  /** For each of `CELL_BLOCKS`: from the highest to the lowest point of the box and of all it draws (null: it draws nothing). */
  blocks: (Band | null)[]
  /** For each list item: its first line, where its marker is drawn. */
  items: (Band | null)[]
  /** For each text node: its line boxes. */
  texts: Band[][]
  images: (Band | null)[]
}

function textNodes(root: HTMLElement): Text[] {
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text)
  return nodes
}

/** Where the content of a table stands on the screen, in the measure of the windows (from the top of the editable area, without zoom). */
function measureBands(table: HTMLElement, origin: number, scale: number): TableBands | null {
  const range = table.ownerDocument.createRange()
  if (!range.getClientRects) return null // no layout (a DOM without one)
  const band = (rect: DOMRect): Band => [(rect.top - origin) / scale, (rect.bottom - origin) / scale]
  const rects = (node: Text): Band[] => {
    range.selectNodeContents(node)
    return Array.from(range.getClientRects(), band)
  }
  const boxOf = (el: Element): Band | null => {
    const rect = el.getBoundingClientRect()
    return rect.width || rect.height ? band(rect) : null
  }
  const union = (bands: (Band | null)[]): Band | null =>
    bands.reduce<Band | null>((all, one) => (!one ? all : !all ? one : [Math.min(all[0], one[0]), Math.max(all[1], one[1])]), null)
  const nodes = textNodes(table)
  const texts = nodes.map(rects)
  const byNode = new Map(nodes.map((node, i) => [node, texts[i] ?? []]))
  return {
    texts,
    blocks: Array.from(table.querySelectorAll<HTMLElement>(CELL_BLOCKS), (el) =>
      union([boxOf(el), ...textNodes(el).flatMap((node) => byNode.get(node) ?? []), ...Array.from(el.querySelectorAll('img'), boxOf)]),
    ),
    items: Array.from(table.querySelectorAll('li'), (li) => {
      const first = textNodes(li).flatMap((node) => byNode.get(node) ?? [])[0]
      return first ?? boxOf(li)
    }),
    images: Array.from(table.querySelectorAll('img'), boxOf),
  }
}

/** Whether a band shows in a window from `from` to `to` (a hair of overlap does not count: the next page is margins and a gap away). */
const shows = ([top, bottom]: Band, from: number, to: number): boolean => bottom > from + 1 && top < to - 1

function wrapOff(node: Text): void {
  const off = node.ownerDocument.createElement(OFF_TAG)
  off.style.visibility = 'hidden'
  node.replaceWith(off)
  off.append(node)
}

/**
 * Makes what a window from `from` to `to` does not show of `table` (a clone of the measured one) invisible. A text node is hidden only when none of its lines
 * shows: the layout puts a page break between the lines of two pages, so a text node does not go over the edge of a window.
 */
function hideOutside(table: HTMLElement, bands: TableBands, from: number, to: number): void {
  // Collected before anything is changed: the order is that of the measured table.
  const texts = textNodes(table)
  const blocks = table.querySelectorAll<HTMLElement>(CELL_BLOCKS)
  const items = table.querySelectorAll<HTMLElement>('li')
  const images = table.querySelectorAll<HTMLElement>('img')
  const off = new Set<Node>()
  const hidden = (node: Node): boolean => {
    for (let at: Node | null = node; at && at !== table; at = at.parentNode) if (off.has(at)) return true
    return false
  }
  blocks.forEach((block, i) => {
    const band = bands.blocks[i]
    if (!band || shows(band, from, to)) return
    block.style.visibility = 'hidden'
    off.add(block)
  })
  // The marker of a list item stands on its first line: an item that starts outside hides it, and shows its content again (hidden where it is outside).
  items.forEach((li, i) => {
    const line = bands.items[i]
    if (!line || shows(line, from, to) || hidden(li)) return
    li.style.visibility = 'hidden'
    for (const child of Array.from(li.children)) (child as HTMLElement).style.visibility = 'visible'
  })
  images.forEach((img, i) => {
    const band = bands.images[i]
    if (band && !shows(band, from, to)) img.style.visibility = 'hidden'
  })
  texts.forEach((node, i) => {
    const lines = bands.texts[i]
    if (lines?.length && !lines.some((line) => shows(line, from, to)) && !hidden(node)) wrapOff(node)
  })
}

/** Takes the copy away (it is not there when nothing was cut). */
export function removePrintCopy(paper: HTMLElement): void {
  for (const el of Array.from(paper.children)) if (el.classList.contains(PRINT_COPY_CLASS)) el.remove()
}

/**
 * Makes the print copy. Returns false (and makes nothing) when there is no table with a cut row, or when the page is already in print media:
 * the layout of the screen is gone then (the spacers are collapsed), so the printer lays the real document out as before.
 */
export function buildPrintCopy({ paper, pm, rowCuts, metrics, putNumber, sheet, freezeRows }: PrintCopyOptions): boolean {
  removePrintCopy(paper)
  const win = pm.ownerDocument.defaultView
  if (!win || win.matchMedia?.('print').matches) return false
  const tables = Array.from(pm.querySelectorAll<HTMLElement>(':scope > table[data-ddt-split]'))
  if (!tables.length && !sheet) return false

  const pmRect = pm.getBoundingClientRect()
  const style = win.getComputedStyle(pm)
  const padLeft = parseFloat(style.paddingLeft) || 0
  // CSS zoom / transform on an ancestor magnifies every client rect but not the page metrics (the same rule as the layout uses)
  const cssWidth = parseFloat(style.width)
  const rawScale = cssWidth > 0 && pmRect.width > 0 ? pmRect.width / cssWidth : 1
  const scale = Math.abs(rawScale - 1) < 0.003 ? 1 : rawScale
  const cuts = Array.from(rowCuts.children).map((el) => ({
    y: parseFloat((el as HTMLElement).style.top),
    border: (el as HTMLElement).style.borderTop,
  }))

  const holder = pm.ownerDocument.createElement('div')
  holder.className = `ddt-host ${PRINT_COPY_CLASS}`
  const copy = pm.cloneNode(true) as HTMLElement
  copy.removeAttribute('contenteditable')
  holder.append(copy)
  const copied = Array.from(copy.querySelectorAll<HTMLElement>(':scope > table[data-ddt-split]'))
  // Quotes that go over pages and do not stand in a window of a table: the clip that cuts their line on the screen is wrong for the printer's flow.
  const copiedQuotes = copy.querySelectorAll<HTMLElement>('blockquote')
  const quotes: [real: HTMLElement, copied: HTMLElement][] = []
  pm.querySelectorAll<HTMLElement>('blockquote').forEach((real, i) => {
    const quote = copiedQuotes[i]
    if (!quote || !real.hasAttribute('data-ddt-cut') || real.closest('table[data-ddt-split]')) return
    quote.removeAttribute('data-ddt-cut')
    quote.style.removeProperty('clip-path')
    quotes.push([real, quote])
  })

  tables.forEach((real, index) => {
    const table = copied[index]
    if (!table) return
    const rect = real.getBoundingClientRect()
    const bands = measureBands(real, pmRect.top, scale)
    const top = (rect.top - pmRect.top) / scale
    const bottom = (rect.bottom - pmRect.top) / scale
    const width = rect.width / scale
    const left = (rect.left - pmRect.left) / scale - padLeft

    // The spacers of the page breaks keep the size the screen gives them; the table then has the height it has on the screen.
    const spacers = Array.from(real.querySelectorAll<HTMLElement>('.ddt-pagebreak,.ddt-pb-line'))
    const spacerCopies = Array.from(table.querySelectorAll<HTMLElement>('.ddt-pagebreak,.ddt-pb-line'))
    spacers.forEach((spacer, i) => {
      const frozen = spacerCopies[i]
      if (!frozen) return
      if (spacer.tagName !== 'TR' && spacer.tagName !== 'TD') {
        const computed = win.getComputedStyle(spacer)
        for (const name of FROZEN_STYLE) frozen.style.setProperty(name, computed.getPropertyValue(name))
        frozen.style.setProperty('padding', '0')
        frozen.style.setProperty('border', '0')
      }
      // a spacer row: without its class the cell would be a table cell again and the row 1px lower than on the screen, a px more on every sheet
      if (spacer.tagName === 'TR') (frozen.firstElementChild as HTMLElement | null)?.style.setProperty('display', 'table-row')
      frozen.classList.remove('ddt-pagebreak', 'ddt-pb-fill', 'ddt-pb-line')
    })
    // The print rules of a split table, the pinned rows and the page numbers of the real document do not belong in a window of the copy.
    for (const el of [table, ...table.querySelectorAll<HTMLElement>('[data-ddt-split],[data-ddt-split-row],[data-ddt-pin],[data-ddt-pn],[data-ddt-pnb]')]) {
      for (const name of ['data-ddt-split', 'data-ddt-split-row', 'data-ddt-pin', 'data-ddt-pn', 'data-ddt-pnb']) el.removeAttribute(name)
    }
    table.style.removeProperty('mask-image')
    table.style.removeProperty('-webkit-mask-image')
    // Firefox prints the line of a cell thinner than it draws it on screen, so each row came out about a third of a pixel lower: after a few sheets
    // the first lines of a window stood above it and were lost. There every row (also of a table in a cell) keeps the height it has on screen.
    if (freezeRows) {
      const realRows = real.querySelectorAll('tr')
      table.querySelectorAll('tr').forEach((row, i) => {
        const height = realRows[i]?.getBoundingClientRect().height
        if (height) row.style.height = `${height / scale}px`
      })
    }
    // One window for each page the table stands on: from the top of the table or of the text area, to its bottom or the end of the text area.
    const windows: [number, number, number][] = []
    for (let page = Math.max(0, Math.floor((top - metrics.marginTop) / metrics.pitch)); ; page++) {
      const start = page * metrics.pitch + metrics.marginTop
      if (start >= bottom) break
      const from = Math.max(top, start)
      const to = Math.min(bottom, start + metrics.contentHeight)
      if (to - from >= 0.5) windows.push([from, to, page])
    }

    // A row that starts a sheet (not a cut one): collapsed borders stand half above their row, so the window would clip its top line to half or nothing.
    const rows = Array.from(real.querySelectorAll<HTMLElement>(':scope>tbody>tr:not(.ddt-pagebreak)'), (row) => ({
      top: (row.getBoundingClientRect().top - pmRect.top) / scale,
      cell: row.firstElementChild,
    }))
    const topLine = (at: number): string => {
      const cell = rows.find((row) => Math.abs(row.top - at) < 1)?.cell
      if (!cell) return ''
      const border = win.getComputedStyle(cell)
      return parseFloat(border.borderTopWidth) > 0 ? `${border.borderTopWidth} ${border.borderTopStyle} ${border.borderTopColor}` : ''
    }

    const boxes: HTMLElement[] = []
    const doc = pm.ownerDocument
    windows.forEach(([from, to, page], i) => {
      if (i > 0 && (putNumber || sheet)) {
        // the box that opens the sheet and carries its number, its header and its footer (the table cannot, it is cut in windows)
        const opener = doc.createElement('div')
        opener.className = 'ddt-pagebreak'
        opener.setAttribute('contenteditable', 'false')
        if (putNumber) {
          opener.setAttribute('data-ddt-pnb', '')
          putNumber(opener, page + 1)
        }
        sheet?.open(opener, page + 1)
        boxes.push(opener)
      }
      const frame = doc.createElement('div')
      frame.setAttribute('contenteditable', 'false')
      const onePiece = i > 0 || (!!sheet && sheet.spareBelow >= FIRST_WINDOW_SPARE_PX)
      // a window as high as its part of the table; the next one starts a new sheet (the opener above does it where there is one).
      // WebKit still cuts what lies behind a window into pages: a line in the hidden part that falls on a page end is pushed down, and all that the
      // window shows moves with it (seen in Safari Technology Preview; `overflow:hidden` does not stop it, size containment makes the box one piece).
      // The first window starts inside a sheet, and a box in one piece that misses the end of the sheet would jump to the next one: it is one piece only
      // where the sheets are made here and keep room below the text area (in Safari 27.0.1 it otherwise opened a gap after the first line of a merged cell).
      frame.style.cssText = `display:block;position:relative;overflow:hidden;width:${width}px;height:${to - from}px;margin-left:${left}px;${onePiece ? 'contain:size;' : ''}${i > 0 && !putNumber && !sheet ? 'break-before:page;' : ''}`
      const inner = doc.createElement('div')
      // The table's left and right lines are as far out as the box is wide, and a browser that clips at the edge of the printable area (Safari) or thins a line that stands on it (Chrome)
      // draws them thin. A transform moves them half a pixel in on both sides and leaves the layout alone, so the lines break exactly as on the screen (a narrower table would wrap differently).
      inner.style.cssText = `position:absolute;left:0;top:${top - from}px;width:${width}px;transform-origin:0 0;transform:translateX(0.5px) scaleX(${(width - 1) / width})`
      const part = table.cloneNode(true) as HTMLElement
      if (bands) hideOutside(part, bands, from, to)
      inner.append(part)
      frame.append(inner)
      const drawLine = (y: number, border: string): void => {
        const line = doc.createElement('div')
        line.style.cssText = `position:absolute;left:0;width:${width}px;top:${y}px;border-top:${border}`
        frame.append(line)
      }
      // (the first window starts where the table does, and a table holds its whole top line)
      let closedAtTop = i === 0
      for (const cut of cuts) {
        if (cut.y < top - 0.5 || cut.y >= bottom || cut.y < from - 0.5 || cut.y >= to - 0.5) continue
        drawLine(cut.y - from, cut.border)
        if (cut.y < from + 1) closedAtTop = true
      }
      const opening = closedAtTop ? '' : topLine(from)
      if (opening) drawLine(0, opening)
      boxes.push(frame)
    })
    table.replaceWith(...boxes)
  })

  if (sheet) {
    sheet.first(copy)
    // The break that opens each of the other sheets: at the top level, or (a row that is cut between pages is in windows already) in a cell. The windows have their own.
    const opening = new Map<number, { el: HTMLElement; inCell: boolean }>()
    for (const el of copy.querySelectorAll<HTMLElement>('.ddt-pagebreak[data-ddt-page]')) {
      const page = Number(el.getAttribute('data-ddt-page')) + 1
      const inCell = !!el.closest('td,th')
      const had = opening.get(page)
      if (!had || (had.inCell && !inCell)) opening.set(page, { el, inCell })
    }
    for (const [page, { el }] of opening) sheet.open(el, page)
    for (const [real, quote] of quotes) drawQuoteLines(win, pm, real, quote, opening, pmRect.top + metrics.marginTop * scale, scale, metrics)
  }
  paper.append(holder)
  return true
}

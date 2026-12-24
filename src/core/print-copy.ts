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
export const PRINT_COPY_CLASS = 'ddt-pcdoc'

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
}

/** What the screen draws for the page-break spacers, kept as plain inline styles on the copy (the print rules do not know the copy). */
const FROZEN_STYLE = ['display', 'width', 'height', 'vertical-align', 'white-space', 'position', 'margin'] as const

/** Takes the copy away (it is not there when nothing was cut). */
export function removePrintCopy(paper: HTMLElement): void {
  for (const el of Array.from(paper.children)) if (el.classList.contains(PRINT_COPY_CLASS)) el.remove()
}

/**
 * Makes the print copy. Returns false (and makes nothing) when there is no table with a cut row, or when the page is already in print media:
 * the layout of the screen is gone then (the spacers are collapsed), so the printer lays the real document out as before.
 */
export function buildPrintCopy({ paper, pm, rowCuts, metrics, putNumber, sheet }: PrintCopyOptions): boolean {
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

  tables.forEach((real, index) => {
    const table = copied[index]
    if (!table) return
    const rect = real.getBoundingClientRect()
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
      frozen.classList.remove('ddt-pagebreak', 'ddt-pb-fill', 'ddt-pb-line')
    })
    // The print rules of a split table, the pinned rows and the page numbers of the real document do not belong in a window of the copy.
    for (const el of [table, ...table.querySelectorAll<HTMLElement>('[data-ddt-split],[data-ddt-split-row],[data-ddt-pin],[data-ddt-pn],[data-ddt-pnb]')]) {
      for (const name of ['data-ddt-split', 'data-ddt-split-row', 'data-ddt-pin', 'data-ddt-pn', 'data-ddt-pnb']) el.removeAttribute(name)
    }
    table.style.removeProperty('mask-image')
    table.style.removeProperty('-webkit-mask-image')
    // One window for each page the table stands on: from the top of the table or of the text area, to its bottom or the end of the text area.
    const windows: [number, number, number][] = []
    for (let page = Math.max(0, Math.floor((top - metrics.marginTop) / metrics.pitch)); ; page++) {
      const start = page * metrics.pitch + metrics.marginTop
      if (start >= bottom) break
      const from = Math.max(top, start)
      const to = Math.min(bottom, start + metrics.contentHeight)
      if (to - from >= 0.5) windows.push([from, to, page])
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
      // a window as high as its part of the table; the next one starts a new sheet (the opener above does it where there is one).
      // WebKit still cuts what lies behind a window into pages: a line in the hidden part that falls on a page end is pushed down, and all that the
      // window shows moves with it (seen in Safari Technology Preview; `overflow:hidden` does not stop it, size containment makes the box one piece).
      // Not the first window: it starts inside a sheet, and a box in one piece that misses the end of the sheet by a hair would jump to the next one.
      frame.style.cssText = `display:block;position:relative;overflow:hidden;width:${width}px;height:${to - from}px;margin-left:${left}px;${i > 0 ? 'contain:size;' : ''}${i > 0 && !putNumber && !sheet ? 'break-before:page;' : ''}`
      const inner = doc.createElement('div')
      // The table's left and right lines are as far out as the box is wide, and a browser that clips at the edge of the printable area (Safari) or thins a line that stands on it (Chrome)
      // draws them thin. A transform moves them half a pixel in on both sides and leaves the layout alone, so the lines break exactly as on the screen (a narrower table would wrap differently).
      inner.style.cssText = `position:absolute;left:0;top:${top - from}px;width:${width}px;transform-origin:0 0;transform:translateX(0.5px) scaleX(${(width - 1) / width})`
      inner.append(table.cloneNode(true))
      frame.append(inner)
      for (const cut of cuts) {
        if (cut.y < top - 0.5 || cut.y >= bottom || cut.y < from - 0.5 || cut.y >= to - 0.5) continue
        const line = doc.createElement('div')
        line.style.cssText = `position:absolute;left:0;width:${width}px;top:${cut.y - from}px;border-top:${cut.border}`
        frame.append(line)
      }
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
  }
  paper.append(holder)
  return true
}

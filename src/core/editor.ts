import { Editor, Extension, getSchema } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import {
  PAGE_GAP_PX,
  clampParagraphIndent,
  maxIndentMm,
  mergeLayoutPatch,
  pageSizeMm,
  contentSizeMm,
  cloneHeaderFooter,
  documentExtras,
  hasFooterContent,
  mmToPx,
  normalizeHeaderFooter,
  normalizeLayout,
  normalizeParagraphIndent,
  resolveHeaderFooterOptions,
  pageMetricsPx,
  pxToMm,
  type DocumentJson,
  type HeaderFooterJson,
  type HeaderFooterReserve,
  type InvalidDataIssue,
  type InvalidDataReport,
  type PageLayout,
  type PageMarginsMm,
  type ReportProblem,
} from '../spec/index.js'
import { invalidDataIssue, invalidDataReport, prefixIssue, tell } from '../spec/invalid-data.js'
import { createExtensions } from './extensions/index.js'
import { LayoutStep } from './layout-step.js'
import { HeaderFooterStep } from './header-footer-step.js'
import { createHeaderFooterEditor, type HeaderFooterEditor, type HeaderFooterEditing } from './header-footer-edit.js'
import { TEXT_BLOCK_TYPES } from './extensions/blockAttrs.js'
import { contentFromEditor, loadDocument, warnInvalidData } from './content-io.js'
import { createHeaderFooterView } from './header-footer-view.js'
import { Pagination, getPaginationController, requestRelayout } from './pagination-plugin.js'
import { anchorPrintBoxes, buildPrintCopy, removePrintCopy, type PrintSheet } from './print-copy.js'
import {
  ensureBaseStyles,
  lengthToMm,
  PAGE_NUMBER_BOTTOM_MM,
  PAGE_NUMBER_BOTTOM_VAR,
  PAGE_NUMBER_LINE_PX,
  printPageRules,
  PRINT_NUMBER_MIN_BOTTOM_MM,
  PRINT_SHEET_MARGIN_MM,
  type PrintSheetMargins,
} from './styles.js'
import type { DocumentEditor, DocumentEditorOptions } from './types.js'
import { DOCUMENT_VERSION } from '../spec/index.js'

let instanceCounter = 0

/** The accessible name of the page when the `editorLabel` option is not given. */
const DEFAULT_EDITOR_LABEL = 'Document editor'

/**
 * All attributes of the editable area, as one object: Tiptap replaces them as a whole whenever an option changes (so `role`, which it
 * only adds at creation, is repeated here). The last ones switch the browser's own spell checking (and auto-correct) on or off.
 */
function editorAttributes(label: string, spellcheck: boolean): Record<string, string> {
  return {
    role: 'textbox',
    'aria-label': label,
    'aria-multiline': 'true',
    ...(spellcheck ? { spellcheck: 'true' } : { spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
  }
}

/**
 * `aria-readonly` while the text cannot be edited, so a screen reader does not announce it as a text box to type in. A plugin, because
 * it is asked on every update and so also follows `tiptap.setEditable`, which a host may call by itself.
 */
const ReadOnlyState = Extension.create({
  name: 'readOnlyState',
  addProseMirrorPlugins() {
    const { editor } = this
    return [new Plugin({ props: { attributes: (): Record<string, string> => (editor.options.editable ? {} : { 'aria-readonly': 'true' }) } })]
  },
})

/** The editors of each web page as far as printing is concerned, because each must know about the others (see `pageSheetMargins`). */
const printEditors = new WeakMap<Document, Set<PrintPeer>>()

interface PrintPeer {
  /** Only the editor's pages are printed (`printOnly`, the default). */
  printOnly: boolean
  /** A header or a footer is printed: the margins of `@page` must be the small ones. */
  headerFooter(): boolean
  /** The small margins of `@page` this editor can live with (mm). */
  sheetLimit(): PrintSheetMargins
  /** Writes the print rules again. */
  apply(): void
}

/** `base` with the values of `patch` on top. A value that cannot be used keeps the one of `base` and is reported. */
function mergeLayout(base: PageLayout, patch: Partial<PageLayout> & { marginsMm?: Partial<PageMarginsMm> }, report: ReportProblem): PageLayout {
  return normalizeLayout(mergeLayoutPatch(base, patch), report, base)
}

/** Options with a fixed set of values; plain JavaScript can pass anything. */
function checkedOptions(options: DocumentEditorOptions, report: ReportProblem): Pick<DocumentEditorOptions, 'tabKey' | 'thaiInputCheck' | 'tallLineOverflow'> {
  let { tabKey, thaiInputCheck, tallLineOverflow } = options
  if (tallLineOverflow !== undefined && tallLineOverflow !== 'clip' && tallLineOverflow !== 'visible') {
    tell(report, 'unknown-option-value', 'options.tallLineOverflow', { allowed: "'clip' or 'visible'", used: "'clip'" })
    tallLineOverflow = 'clip'
  }
  if (tabKey !== undefined && tabKey !== 'tab' && tabKey !== 'focus') {
    tell(report, 'unknown-option-value', 'options.tabKey', { allowed: "'tab' or 'focus'", used: "'tab'" })
    tabKey = 'tab'
  }
  if (thaiInputCheck !== undefined && thaiInputCheck !== false && thaiInputCheck !== 'strict' && thaiInputCheck !== 'basic' && typeof thaiInputCheck !== 'object') {
    tell(report, 'unknown-option-value', 'options.thaiInputCheck', { allowed: "'strict', 'basic' or false", used: "'strict'" })
    thaiInputCheck = 'strict'
  }
  return { tabKey, thaiInputCheck, tallLineOverflow }
}

export function createDocumentEditor(options: DocumentEditorOptions): DocumentEditor {
  const { element } = options
  const doc = element.ownerDocument
  ensureBaseStyles(doc)

  const reportInvalid = (report: InvalidDataReport): void => (options.onInvalidData ?? warnInvalidData)(report)
  const optionIssues: InvalidDataIssue[] = []
  const checked = checkedOptions(options, (_message, issue) => optionIssues.push(issue))
  let layout: PageLayout
  // Bumped by setValue(): layout steps of the document that was there before are not applied.
  let layoutEpoch = 0
  // The layout before a drag that is still going on (setLayout with `preview`); the step that ends the drag starts from it.
  let previewBase: PageLayout | null = null
  let pageCount = 1
  let destroyed = false
  let showPageNumbers = options.showPageNumbers ?? false
  let spellcheck = options.spellcheck ?? false
  const printOnly = options.printOnly ?? true
  const clipTallLines = (checked.tallLineOverflow ?? 'clip') === 'clip'
  const repeatTableHeaders = options.repeatTableHeaders !== false
  const layoutHistory = options.layoutHistory !== false
  const pageNumberReserve = options.pageNumberReserve !== false
  const incrementalLayout = options.incrementalLayout !== false
  // The header and footer of the pages (0.29.0). `headerFooter: false` switches the whole feature off: the key of the document passes through untouched.
  const headerFooterOn = options.headerFooter !== false
  const headerFooterSettings = resolveHeaderFooterOptions(options.headerFooterOptions, (_message, issue) => optionIssues.push(prefixIssue('options.', issue)))
  const editorLabel = options.editorLabel?.trim() || DEFAULT_EDITOR_LABEL
  const pageNumberFormat = options.pageNumberFormat ?? ((page: number, total: number) => `${page} / ${total}`)
  const id = `ddt-${++instanceCounter}`

  element.textContent = ''
  const root = doc.createElement('div')
  root.className = 'ddt-root'
  root.setAttribute('data-ddt-id', id)
  if (printOnly) root.setAttribute('data-ddt-print-only', '')
  root.setAttribute('data-ddt-tall-line', clipTallLines ? 'clip' : 'visible')
  const paper = doc.createElement('div')
  paper.className = 'ddt-paper'
  const host = doc.createElement('div')
  host.className = 'ddt-host'
  const cards = doc.createElement('div')
  cards.className = 'ddt-cards'
  cards.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  const overlay = doc.createElement('div')
  overlay.className = 'ddt-overlay'
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  // above the text: the lines that close and open a table row split between two pages
  const rowCuts = doc.createElement('div')
  rowCuts.className = 'ddt-rowcuts'
  rowCuts.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2'
  // the header and the footer of every page: above the white sheets, below the text (read only, so nothing in it takes a click)
  const headerFooterLayer = doc.createElement('div')
  headerFooterLayer.className = 'ddt-hf-layer'
  headerFooterLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  paper.append(cards, headerFooterLayer, host, overlay, rowCuts)
  root.append(paper)
  element.append(root)

  const printStyle = doc.createElement('style')
  printStyle.setAttribute('data-ddt-print', id)
  doc.head.appendChild(printStyle)
  // The unnamed rule goes in front of every editor's named rule (see printPageRules).
  const fallbackStyle = doc.createElement('style')
  fallbackStyle.setAttribute('data-ddt-print-fallback', id)
  doc.head.insertBefore(fallbackStyle, doc.head.querySelector('style[data-ddt-print]'))

  const getPm = (): HTMLElement | null => host.querySelector<HTMLElement>('.ProseMirror')

  const peers = printEditors.get(doc) ?? new Set<PrintPeer>()
  printEditors.set(doc, peers)
  // A browser with page margin boxes (Chrome, Edge) prints the page numbers by itself; the others get them drawn into the document (markPrintNumbers).
  const marginBoxes = !!doc.defaultView && 'CSSMarginRule' in doc.defaultView
  // Firefox places the boxes of a forced sheet wrongly (see anchorPrintBoxes). `-moz-orient` is a property that only its engine has.
  const firefox = !!doc.defaultView?.CSS?.supports?.('-moz-orient', 'inline')
  // How far above the bottom edge of the sheet the page number stands: the CSS variable `--ddt-page-number-bottom` (set on the editor or an
  // element around it), else the default. Read again at every layout and before printing.
  let numberBottomMm = PAGE_NUMBER_BOTTOM_MM
  const readNumberBottomMm = (): number => {
    const value = doc.defaultView?.getComputedStyle(root).getPropertyValue(PAGE_NUMBER_BOTTOM_VAR) ?? ''
    // never higher than a third of the sheet, so a wrong value cannot throw the number (and the room kept for it) out of the page
    return Math.min(lengthToMm(value) ?? PAGE_NUMBER_BOTTOM_MM, pageSizeMm(layout).height / 3)
  }
  /** Where the number is printed: a browser that has to draw it into the document keeps it above the foot that Safari keeps for its own footer. */
  const printedBottomMm = (): number => (marginBoxes ? numberBottomMm : Math.max(numberBottomMm, PRINT_NUMBER_MIN_BOTTOM_MM))
  /**
   * The room the text leaves for the page number at the foot of every page (mm from the bottom edge): the number's distance (not lower than
   * what Safari prints, so every browser breaks the pages in the same place) and its line. Only while the numbers are on and
   * `pageNumberReserve` is not false; with a bottom margin that is large enough (the usual case) the page breaks do not change.
   */
  const numberReserveMm = (): number =>
    showPageNumbers && pageNumberReserve ? Math.max(numberBottomMm, PRINT_NUMBER_MIN_BOTTOM_MM) + pxToMm(PAGE_NUMBER_LINE_PX) : 0
  // The room of the header and of the footer for the layout as it is now (null: nothing to draw). Measured in applyLayout() and in refreshHeaderFooter().
  let headerFooter: HeaderFooterJson | undefined
  let headerFooterReserve: HeaderFooterReserve | null = null
  // The small editor of the header or footer that is open (0.30.0), and who wants to know when the editor in use changes.
  let hfEditor: HeaderFooterEditor | null = null
  let syncingHeaderFooter = false
  const activeListeners = new Set<(editor: Editor, editing: HeaderFooterEditing | null) => void>()
  const headerFooterView = createHeaderFooterView({
    doc,
    layer: headerFooterLayer,
    options: headerFooterSettings,
    onResize: () => refreshHeaderFooter(),
  })
  /** Measures the header and the footer again; true when the room they take is another than before. */
  const measureHeaderFooter = (): boolean => {
    const next = headerFooterOn ? headerFooterView.measure(layout, headerFooter) : null
    const same = next === headerFooterReserve || (!!next && !!headerFooterReserve && JSON.stringify(next) === JSON.stringify(headerFooterReserve))
    headerFooterReserve = next
    return !same
  }
  /** A header or footer that is not drawn does not count: the old page number then stays what it was. */
  const footerShown = (): boolean => headerFooterOn && hasFooterContent(headerFooter, layout)
  const metrics = () => pageMetricsPx(layout, Math.max(numberReserveMm(), headerFooterReserve?.bottomMm ?? 0), headerFooterReserve?.topMm ?? 0)
  /** A header or a footer is printed (0.32.0): the page is then made sheet by sheet (see `printSheet`). A document without one prints as it did before. */
  const headerFooterPrinted = (): boolean => headerFooterOn && headerFooterReserve !== null
  /** The old page number is printed only while no footer holds the number as a field. */
  const printNumbers = (): boolean => showPageNumbers && !footerShown()
  /** The small margins of `@page` this editor uses for the sheets it makes itself. */
  const sheetLimit = (): PrintSheetMargins => ({
    topMm: Math.min(PRINT_SHEET_MARGIN_MM, pxToMm(metrics().marginTop)),
    bottomMm: Math.min(PRINT_SHEET_MARGIN_MM, layout.marginsMm.bottom),
  })
  /**
   * Safari (and Firefox, which is treated the same to be safe) does not give each editor its own `@page`: the unnamed rule of the last editor is used
   * for every sheet of the web page. So while one `printOnly` editor prints a header or a footer, all of them use the same small margins and make their
   * real top margin inside the page area. Without this, an editor that relies on `@page` for its margin and one that does not are printed with the same
   * `@page`: blank sheets, or text 5 mm from the top. A browser with page margin boxes (Chrome, Edge) has named pages too and needs none of this.
   */
  const pageSheetMargins = (): PrintSheetMargins | undefined => {
    if (marginBoxes) return undefined
    const printed = [...peers].filter((peer) => peer.printOnly)
    if (!printed.some((peer) => peer.headerFooter())) return undefined
    const limits = printed.map((peer) => peer.sheetLimit())
    return { topMm: Math.min(...limits.map((l) => l.topMm)), bottomMm: Math.min(...limits.map((l) => l.bottomMm)) }
  }
  /** The small margins of `@page` of the sheets this editor makes (undefined: it prints with the margins of the layout). */
  const sheetMargins = (): PrintSheetMargins | undefined =>
    (printOnly ? pageSheetMargins() : undefined) ?? (headerFooterPrinted() ? sheetLimit() : undefined)
  // What the other editors of the web page were last told about this one.
  let toldPeers = ''
  const applyPrintRules = (): void => {
    numberBottomMm = readNumberBottomMm()
    // An editor with `printOnly: false` is hidden while others are printed, but its unnamed `@page` still counts: it follows them.
    const sheet = sheetMargins() ?? pageSheetMargins()
    const printedEditors = [...peers].filter((peer) => peer.printOnly).length
    const rules = printPageRules(layout, printNumbers(), id, printOnly && printedEditors > 1 ? pageCount : undefined, !marginBoxes || !!sheet, printedBottomMm(), numberReserveMm(), sheet)
    fallbackStyle.textContent = rules.fallback
    printStyle.textContent = rules.named
    if (!peers.has(peer)) return
    const limit = sheetLimit()
    const state = `${headerFooterPrinted()} ${limit.topMm} ${limit.bottomMm}`
    if (state === toldPeers) return
    toldPeers = state
    peers.forEach((other) => {
      if (other !== peer) other.apply()
    })
  }
  const peer: PrintPeer = { printOnly, headerFooter: headerFooterPrinted, sheetLimit, apply: applyPrintRules }

  /** Makes this the page layout: draws it, lays the pages out again, and tells `onLayoutChange` if it is another layout than before. */
  function changeLayout(next: PageLayout): void {
    // Both sides come from normalizeLayout(), so equal layouts serialise equally.
    const changed = JSON.stringify(next) !== JSON.stringify(layout)
    layout = { ...next, marginsMm: { ...next.marginsMm } }
    applyLayout()
    requestRelayout(tiptap.view)
    if (changed) options.onLayoutChange?.({ ...layout, marginsMm: { ...layout.marginsMm } })
  }

  const applyLayout = (): void => {
    numberBottomMm = readNumberBottomMm()
    // The width of the text area may have changed, and with it the height of the header and footer, so they are measured before the metrics are read.
    measureHeaderFooter()
    const m = metrics()
    const paperHeight = pageCount * m.pitch - PAGE_GAP_PX
    paper.style.width = `${m.pageWidth}px`
    paper.style.height = `${paperHeight}px`
    const pm = getPm()
    if (pm) {
      pm.style.boxSizing = 'border-box'
      pm.style.padding = `${m.marginTop}px ${m.marginRight}px ${m.marginBottom}px ${m.marginLeft}px`
      pm.style.minHeight = `${paperHeight}px`
      pm.style.lineHeight = String(layout.lineHeight)
      // for the `line-height` limit of a large font size (`tallLineOverflow: 'clip'`): the line height of the document and the tallest a line may be
      pm.style.setProperty('--ddt-lh', String(layout.lineHeight))
      pm.style.setProperty('--ddt-line-max', `${m.contentHeight}px`)
      // for the indent limit of `shrinkIndent`: the furthest an indent is drawn (mm from the left margin), the rule is in BASE_CSS
      if (shrinkIndent) pm.style.setProperty('--ddt-imax', `${maxIndentMm(contentSizeMm(layout.marginsMm, pageSizeMm(layout)).width)}mm`)
    }
    applyPrintRules()
    renderCards()
    renderPageNumbers()
    const editing = hfEditor?.editing()
    headerFooterView.render(layout, headerFooter, m, pageCount, headerFooterReserve, editing ? { page: editing.page } : null)
    // The box that is being edited follows the pages (their number, their size, the room of the header). Not again while it is being put in place.
    if (hfEditor && !syncingHeaderFooter) {
      syncingHeaderFooter = true
      try {
        hfEditor.sync()
      } finally {
        syncingHeaderFooter = false
      }
    }
  }

  /** The header or footer changed its size (a font arrived) or its content: the text is laid out again if the room they take is another. */
  function refreshHeaderFooter(): void {
    if (destroyed) return
    const moved = measureHeaderFooter()
    applyLayout()
    if (moved) requestRelayout(tiptap.view)
  }

  /** One white sheet with a soft shadow per page, behind the text. */
  const renderCards = (): void => {
    const m = metrics()
    cards.textContent = ''
    for (let p = 0; p < pageCount; p++) {
      const card = doc.createElement('div')
      card.className = 'ddt-pagecard'
      card.style.top = `${p * m.pitch}px`
      card.style.height = `${m.pageHeight}px`
      cards.appendChild(card)
    }
  }

  const renderPageNumbers = (): void => {
    overlay.textContent = ''
    // A footer with content has the number as a field in it: the number of the old kind is not drawn next to it.
    if (!showPageNumbers || footerShown()) return
    const m = metrics()
    for (let p = 0; p < pageCount; p++) {
      const n = doc.createElement('div')
      n.className = 'ddt-pagenum'
      // These stand after the whole text, so a screen reader would read them all in one block at the end.
      n.setAttribute('aria-hidden', 'true')
      n.textContent = pageNumberFormat(p + 1, pageCount)
      n.style.top = `${p * m.pitch + m.pageHeight - mmToPx(numberBottomMm) - PAGE_NUMBER_LINE_PX}px`
      n.style.right = `${m.marginRight}px`
      overlay.appendChild(n)
    }
  }

  /**
   * Printed page numbers in a browser without page margin boxes (Firefox, Safari): they cannot print into `@page { @bottom-right }`, so
   * just before printing each page gets its number on the box that opens it: the editor itself for the first page, the page break
   * that closes the page before for the others (`data-ddt-pn`; the rule is in BASE_CSS). That box is the first thing on its sheet, because
   * the break is moved to the top of the next sheet (`data-ddt-pnb`), so the number is placed from the top of the sheet, at the height
   * the screen draws it (`numberBottomMm` above the bottom edge of the sheet), whatever the browser puts on the sheet (its lines are not always the lines of the screen). A browser with margin boxes
   * (`CSSMarginRule`) prints them by itself and none of this is done.
   */
  const clearPrintNumbers = (): void => {
    const pm = getPm()
    if (!pm) return
    for (const el of [pm, ...pm.querySelectorAll<HTMLElement>('[data-ddt-pn],[data-ddt-pnb],[data-ddt-open]')]) {
      el.removeAttribute('data-ddt-pn')
      el.removeAttribute('data-ddt-pnb')
      el.removeAttribute('data-ddt-open')
      el.style.removeProperty('--ddt-open-x')
      el.style.removeProperty('--ddt-open-w')
      el.style.removeProperty('--ddt-pn-top')
      el.style.removeProperty('--ddt-pn-w')
    }
  }
  let warnedLowNumber = false
  /** Marks the pages for their numbers (browsers without margin boxes); returns what puts a number on the box that opens a page, or nothing when no number is drawn. */
  const markPrintNumbers = (): ((el: HTMLElement, page: number) => void) | undefined => {
    clearPrintNumbers()
    // the variable may have changed since the last layout: the rules of the sheet follow it (the browser reads them for the print job after this)
    if (readNumberBottomMm() !== numberBottomMm) {
      applyPrintRules()
      renderPageNumbers()
    }
    const pm = getPm()
    // A browser with margin boxes prints the number by itself, except while a header or footer is printed: the margin of `@page` is small then, the number is drawn into the document
    if (!pm || !printNumbers() || (marginBoxes && !sheetMargins())) return undefined
    if (numberBottomMm < PRINT_NUMBER_MIN_BOTTOM_MM && !warnedLowNumber) {
      warnedLowNumber = true
      printWindow?.console.warn(
        `docs-designer: ${PAGE_NUMBER_BOTTOM_VAR} is ${numberBottomMm.toFixed(1)} mm; this browser prints the page number at ${PRINT_NUMBER_MIN_BOTTOM_MM} mm, ` +
          'because Safari moves a number that stands lower than the foot it keeps for its own footer to the next sheet.',
      )
    }
    const m = metrics()
    // from the top of the text area (where the box that opens the sheet stands, see the CSS) to where the number stands: as far above
    // the bottom edge of the sheet as on screen. That is below the text area that the margin of the layout leaves, so printPageRules lowers the
    // bottom margin of `@page` for this browser (PRINT_NUMBER_BOTTOM_MARGIN_MM): Safari sends a box that stands below the text area to the next sheet.
    const sheet = sheetMargins()
    const top = Math.max(0, Math.floor(m.pageHeight - mmToPx(printedBottomMm()) - PAGE_NUMBER_LINE_PX - (sheet ? mmToPx(sheet.topMm) : m.marginTop)))
    const put = (el: HTMLElement, number: number): void => {
      el.setAttribute('data-ddt-pn', pageNumberFormat(number, pageCount))
      el.style.setProperty('--ddt-pn-top', `${top}px`)
      // the box is as wide as the text area and is placed against the left edge of the editor, so its text ends at the right edge of the text area
      el.style.setProperty('--ddt-pn-w', `${Math.floor(m.pageWidth - m.marginLeft - m.marginRight)}px`)
    }
    put(pm, 1)
    // A break that opens a page: at the top level, or (a row split between pages) in a cell, where the cells all open the page.
    const opening = new Map<number, { el: HTMLElement; inCell: boolean }>()
    for (const el of pm.querySelectorAll<HTMLElement>('.ddt-pagebreak[data-ddt-page]')) {
      const page = Number(el.getAttribute('data-ddt-page')) + 1
      const inCell = !!el.closest('td,th')
      const had = opening.get(page)
      if (!had || (had.inCell && !inCell)) opening.set(page, { el, inCell })
    }
    for (const [page, { el }] of opening) {
      if (page > pageCount) continue
      el.setAttribute('data-ddt-pnb', '')
      // a table row that opens the page has one cell, drawn as a row of its own
      put(el.tagName === 'TR' ? (el.firstElementChild as HTMLElement) : el, page)
    }
    return put
  }
  /**
   * Just before printing: the numbers are marked, then a table with a row cut between pages gets a print copy (print-copy.ts), so the browser has no row to cut itself.
   * The page is in print media only when a script switched it: the layout of the screen is gone then, and nothing is copied.
   */
  const beforePrint = (): void => {
    // pages further down may still be waiting for their turn: print what the whole document looks like now
    getPaginationController(tiptap.view)?.settle()
    const putNumber = markPrintNumbers()
    const pm = getPm()
    if (!pm) return
    const m = metrics()
    buildPrintCopy({ paper, pm, rowCuts, metrics: m, putNumber, sheet: printSheet(), freezeRows: firefox })
    if (firefox) anchorPrintBoxes(paper)
  }
  /**
   * The sheets of a document with a header or footer (0.32.0), and of any editor that shares a web page with one in Safari and Firefox (`pageSheetMargins`). The margin of `@page` is small (`sheetMargins`), so the header and the footer stand inside the page
   * area; the text gets its margin from the copy: the first sheet from the padding of the editable area, every other sheet from the box that opens it, which is as high as
   * the margin takes and carries the header and the footer of that sheet (made from the stored content: a header that is open for editing is printed as it is now).
   */
  const printSheet = (): PrintSheet | undefined => {
    const margins = sheetMargins()
    if (!margins) return undefined
    const m = metrics()
    const areaTop = mmToPx(margins.topMm)
    const gap = Math.max(0, m.marginTop - areaTop)
    const boxes = (page: number) => headerFooterView.printBoxes(layout, headerFooter, m, pageCount, headerFooterReserve, page)
    const imp = (el: HTMLElement, name: string, value: string): void => el.style.setProperty(name, value, 'important')
    return {
      spareBelow: m.pageHeight - m.marginTop - m.contentHeight - mmToPx(margins.bottomMm),
      first(pm) {
        imp(pm, 'padding-top', `${gap}px`)
        imp(pm, 'position', 'relative')
        const { header, footer } = boxes(0)
        for (const box of [header, footer]) {
          if (!box) continue
          box.el.style.top = `${box.topPx - areaTop}px`
          pm.appendChild(box.el)
        }
      },
      open(el, page) {
        // the box that opens the sheet is now the first thing on it, as high as the margin, and the browser starts the sheet there
        imp(el, 'break-before', 'page')
        imp(el, 'page-break-before', 'always')
        imp(el, 'break-after', 'auto')
        imp(el, 'page-break-after', 'auto')
        imp(el, 'height', `${gap}px`)
        const carrier = el.tagName === 'TR' ? (el.firstElementChild as HTMLElement | null) : el
        if (!carrier) return
        if (carrier !== el) imp(carrier, 'height', `${gap}px`)
        // Chrome draws the line that the row above shares with a spacer row a second time, at the top of the sheet that the spacer row starts: a stray
        // line over the header. So there the sheet is ended by an empty row before it. (Safari and Firefox are left as they are.)
        if (el.tagName === 'TR' && marginBoxes && !firefox) {
          const end = el.ownerDocument.createElement('tr')
          end.className = 'ddt-pagebreak'
          end.setAttribute('contenteditable', 'false')
          end.setAttribute('data-ddt-end', '')
          end.appendChild(el.ownerDocument.createElement('td')).colSpan = (carrier as HTMLTableCellElement).colSpan
          el.before(end)
          imp(el, 'break-before', 'auto')
          imp(el, 'page-break-before', 'auto')
        }
        // The boxes keep their place from where they would stand in the flow (the top of the sheet's text area) and are moved down by `margin-top`
        const { header, footer } = boxes(page - 1)
        for (const box of [header, footer]) {
          if (!box) continue
          box.el.style.top = 'auto'
          box.el.style.marginTop = `${box.topPx - areaTop}px`
          carrier.appendChild(box.el)
        }
      },
    }
  }
  const afterPrint = (): void => {
    removePrintCopy(paper)
    clearPrintNumbers()
  }
  const printWindow = doc.defaultView
  printWindow?.addEventListener('beforeprint', beforePrint)
  printWindow?.addEventListener('afterprint', afterPrint)

  const shrinkIndent = options.shrinkIndent !== false
  const extensions = [
    ...createExtensions({
      extra: options.extensions ?? [],
      thaiInputCheck: checked.thaiInputCheck,
      tabKey: checked.tabKey,
      contentWidthMm: () => contentSizeMm(layout.marginsMm, pageSizeMm(layout)).width,
      keepUnknownMarks: options.keepUnknownMarks !== false,
      shrinkIndent,
    }),
    ReadOnlyState,
    Pagination.configure({
      getMetrics: metrics,
      onPages: (count) => {
        pageCount = count
        applyLayout()
        options.onPagesChange?.(count)
      },
      widowControl: () => layout.widowControl !== false,
      tallLines: () => clipTallLines,
      repeatHeaders: () => repeatTableHeaders,
      incremental: () => incrementalLayout,
      onRowCuts: (cuts) => {
        rowCuts.textContent = ''
        for (const cut of cuts) {
          const line = doc.createElement('div')
          line.style.cssText = `position:absolute;left:${cut.left}px;top:${cut.top}px;width:${cut.width}px;border-top:${cut.border}`
          rowCuts.appendChild(line)
        }
      },
    }),
  ]
  const keepExtraKeys = options.keepExtraKeys !== false
  const initial = loadDocument(options.value, getSchema(extensions), { keepExtraKeys, headerFooter: headerFooterOn })
  let extraKeys = documentExtras(initial.document, { headerFooter: headerFooterOn })
  layout = mergeLayout(initial.document.layout, options.layout ?? {}, (_message, issue) => optionIssues.push(prefixIssue('options.', issue)))
  headerFooter = headerFooterOn ? initial.document.headerFooter : undefined
  // Measured before the editor exists, so its first layout of the pages already leaves the room.
  measureHeaderFooter()

  const tiptap = new Editor({
    element: host,
    extensions,
    content: initial.content,
    editable: options.editable ?? true,
    editorProps: {
      attributes: editorAttributes(editorLabel, spellcheck),
    },
    onUpdate: ({ transaction }) => {
      // A layout step changes no text (it is told by onLayoutChange, as setLayout always was), so it is not a change of the content.
      // The typing in a header that is put into the history when it is closed was told to the host while it was typed (HeaderFooterStep `quiet`).
      if (!destroyed && !transaction.steps.every((step) => step instanceof LayoutStep || (step instanceof HeaderFooterStep && step.quiet))) options.onChange?.(getValue())
    },
    onTransaction: ({ transaction }) => {
      if (destroyed) return
      // Undo and redo (and setLayout itself) bring the page layout in as steps; the last one of the transaction is the layout now.
      let next: PageLayout | null = null
      for (const step of transaction.steps) if (step instanceof LayoutStep && step.epoch === layoutEpoch) next = step.to
      if (next) changeLayout(next)
      // The same for the header and the footer (undo, redo and `setHeaderFooter(…, { undoable: true })` bring them in as steps).
      let nextHeaderFooter: { value: HeaderFooterJson | undefined } | null = null
      for (const step of transaction.steps) if (step instanceof HeaderFooterStep && step.epoch === layoutEpoch) nextHeaderFooter = { value: step.to }
      if (nextHeaderFooter) setHeaderFooterState(nextHeaderFooter.value)
    },
  })

  const getValue = (): DocumentJson => ({
    // A fresh copy each time, so a host that changes what it was given cannot change the editor's.
    ...documentExtras(extraKeys, { headerFooter: headerFooterOn }),
    version: DOCUMENT_VERSION,
    layout: { ...layout, marginsMm: { ...layout.marginsMm } },
    content: contentFromEditor(tiptap.getJSON() as DocumentJson['content']),
    // Only there when the document has one, so a document without a header and footer is saved as it always was.
    ...(headerFooter ? { headerFooter: cloneHeaderFooter(headerFooter) } : {}),
  })

  /** Makes this the header and footer of the document: the pages are laid out again and `onHeaderFooterChange` hears it. False when nothing changed. */
  function setHeaderFooterState(next: HeaderFooterJson | undefined): boolean {
    if (!headerFooterOn || JSON.stringify(next ?? null) === JSON.stringify(headerFooter ?? null)) return false
    headerFooter = next
    refreshHeaderFooter()
    options.onHeaderFooterChange?.(cloneHeaderFooter(headerFooter) ?? null)
    return true
  }

  const activeEditor = (): Editor => hfEditor?.tiptap() ?? tiptap
  const activeChanged = (): void => {
    const editing = hfEditor?.editing() ?? null
    root.classList.toggle('ddt-hf-editing', editing !== null)
    // The copy of the box that was open is drawn again, the one that opens is not.
    headerFooterView.render(layout, headerFooter, metrics(), pageCount, headerFooterReserve, editing ? { page: editing.page } : null)
    for (const listener of [...activeListeners]) listener(activeEditor(), editing)
  }
  if (headerFooterOn) {
    hfEditor = createHeaderFooterEditor({
      doc,
      root,
      layer: headerFooterLayer,
      body: host,
      settings: headerFooterSettings,
      extensionOptions: { thaiInputCheck: checked.thaiInputCheck, keepUnknownMarks: options.keepUnknownMarks !== false },
      getLayout: () => layout,
      getMetrics: metrics,
      getPageCount: () => pageCount,
      getSets: () => headerFooter,
      canEdit: () => !destroyed && tiptap.isEditable,
      apply: (next) => {
        if (setHeaderFooterState(next)) options.onChange?.(getValue())
      },
      record: (from, to) => {
        // One step for everything that was typed while the box was open; `quiet`: the host was told as it was typed.
        tiptap.view.dispatch(closeHistory(tiptap.state.tr.step(new HeaderFooterStep(from, to, layoutEpoch, true))))
      },
      activeChanged,
      // The focus is taken at once (Tiptap's `focus` waits for the next frame, and a key pressed in between would be lost).
      focusBody: () => tiptap.view.focus(),
      placeBodyCaret: (x, y) => {
        const at = tiptap.view.posAtCoords({ left: x, top: y })
        if (at) tiptap.view.dispatch(tiptap.state.tr.setSelection(TextSelection.near(tiptap.state.doc.resolve(at.pos))))
        tiptap.view.focus()
      },
    })
  }

  applyLayout()
  peers.add(peer)
  peers.forEach((each) => each.apply())
  // One report for the whole creation: what was wrong with the value and with the options.
  if (initial.report || optionIssues.length > 0) {
    reportInvalid(invalidDataReport(initial.report?.code ?? 'repaired', [...(initial.report?.issues ?? []), ...optionIssues]))
  }
  queueMicrotask(() => {
    if (!destroyed) options.onReady?.()
  })

  const api: DocumentEditor = {
    getValue,
    setValue(value) {
      const next = loadDocument(value, tiptap.schema, { keepExtraKeys, headerFooter: headerFooterOn })
      const rejected = (cause?: unknown): Error =>
        Object.assign(new Error('docs-designer-template: setValue() was rejected, the document is unchanged', { cause }), { name: 'InvalidDataError' })
      // A value that holds no document must not replace the current one by an empty page.
      if (next.report?.code === 'rejected') {
        reportInvalid(next.report)
        throw rejected()
      }
      // A header or footer that is open belongs to the document that is going away.
      hfEditor?.close({ record: false, focusBody: false })
      const previousLayout = layout
      layout = next.document.layout
      const previousHeaderFooter = headerFooter
      headerFooter = headerFooterOn ? next.document.headerFooter : undefined
      const previousExtraKeys = extraKeys
      extraKeys = documentExtras(next.document, { headerFooter: headerFooterOn })
      const previousEpoch = layoutEpoch++
      previewBase = null
      // Loading a document is not an edit: it must not be undoable (Ctrl+Z would blank the page).
      let ok: boolean
      try {
        ok = tiptap.chain().setMeta('addToHistory', false).setContent(next.content, false, undefined, { errorOnInvalidContent: true }).run()
      } catch (error) {
        layout = previousLayout
        headerFooter = previousHeaderFooter
        extraKeys = previousExtraKeys
        layoutEpoch = previousEpoch
        reportInvalid(invalidDataReport('rejected', [invalidDataIssue('load-failed', 'content')]))
        throw rejected(error)
      }
      if (!ok) {
        layout = previousLayout
        headerFooter = previousHeaderFooter
        extraKeys = previousExtraKeys
        layoutEpoch = previousEpoch
      }
      applyLayout()
      requestRelayout(tiptap.view)
      getPaginationController(tiptap.view)?.flush()
      if (next.report) reportInvalid(next.report)
      options.onHeaderFooterChange?.(cloneHeaderFooter(headerFooter) ?? null)
    },
    getHeaderFooter: () => cloneHeaderFooter(headerFooter) ?? null,
    setHeaderFooter(value, hfOptions) {
      // Switched off: the stored key is not this editor's to change.
      if (!headerFooterOn) return
      const issues: InvalidDataIssue[] = []
      const next = normalizeHeaderFooter(value, (_message, issue) => issues.push(issue))
      if (JSON.stringify(next ?? null) !== JSON.stringify(headerFooter ?? null)) {
        // What the call says wins over what is being typed in an open header or footer.
        hfEditor?.close({ record: false, focusBody: false })
        if (hfOptions?.undoable && layoutHistory) {
          // The step carries the header and footer; the transaction handler of the editor sets them (as undo and redo do) and `onChange` hears the step.
          tiptap.view.dispatch(closeHistory(tiptap.state.tr.step(new HeaderFooterStep(headerFooter, next, layoutEpoch))))
        } else if (setHeaderFooterState(next)) {
          options.onChange?.(getValue())
        }
      }
      if (issues.length > 0) reportInvalid(invalidDataReport('repaired', issues))
    },
    isHeaderFooterEnabled: () => headerFooterOn,
    editHeaderFooter(kind, editOptions) {
      if (!hfEditor || (kind !== 'header' && kind !== 'footer')) return false
      const wanted = editOptions?.page
      let page: number
      if (typeof wanted === 'number' && Number.isFinite(wanted)) page = Math.floor(wanted) - 1
      else {
        // The page that holds the caret of the text (the first one when there is no way to tell).
        const head = tiptap.state.selection.head
        const coords = tiptap.view.coordsAtPos(Math.min(head, tiptap.state.doc.content.size))
        const rect = headerFooterLayer.getBoundingClientRect()
        const scale = headerFooterLayer.offsetWidth > 0 ? rect.width / headerFooterLayer.offsetWidth : 1
        const pitch = metrics().pitch
        page = scale > 0 && Number.isFinite(coords.top) ? Math.floor((coords.top - rect.top) / scale / pitch) : 0
      }
      return hfEditor.open(kind, Math.max(0, Math.min(page, pageCount - 1)))
    },
    closeHeaderFooter: () => hfEditor?.close(),
    getHeaderFooterEditing: () => hfEditor?.editing() ?? null,
    insertHeaderFooterField: (field) => hfEditor?.insertField(field) ?? false,
    getActiveEditor: activeEditor,
    onActiveEditorChange(listener) {
      activeListeners.add(listener)
      return () => void activeListeners.delete(listener)
    },
    hasFooterContent: () => footerShown(),
    getHeaderFooterReserveMm: () => ({ topMm: headerFooterReserve?.topMm ?? 0, bottomMm: headerFooterReserve?.bottomMm ?? 0 }),
    getLayout: () => ({ ...layout, marginsMm: { ...layout.marginsMm } }),
    setLayout(patch, layoutOptions) {
      const issues: InvalidDataIssue[] = []
      const next = mergeLayout(layout, patch, (_message, issue) => issues.push(issue))
      if (layoutOptions?.preview) {
        // A drag that is still going on: shown, not recorded. What it started from is kept for the step that ends it.
        previewBase ??= { ...layout, marginsMm: { ...layout.marginsMm } }
        changeLayout(next)
      } else if (layoutOptions?.undoable && layoutHistory) {
        const from = previewBase ?? layout
        previewBase = null
        if (JSON.stringify(from) === JSON.stringify(next)) {
          // Nothing changed against where it started (a drag that was put back): show it and record nothing.
          changeLayout(next)
        } else {
          // The step carries the layout; the transaction handler of the editor sets it, and undo and redo do the same.
          // closeHistory: a page setup never joins the typing just before it, however quick.
          tiptap.view.dispatch(closeHistory(tiptap.state.tr.step(new LayoutStep(from, next, layoutEpoch))))
        }
      } else {
        previewBase = null
        changeLayout(next)
      }
      getPaginationController(tiptap.view)?.flush()
      if (issues.length > 0) reportInvalid(invalidDataReport('repaired', issues))
    },
    getPageCount: () => pageCount,
    relayout() {
      requestRelayout(tiptap.view)
      getPaginationController(tiptap.view)?.flush()
    },
    getShowPageNumbers: () => showPageNumbers,
    setShowPageNumbers(show) {
      const next = Boolean(show)
      if (next === showPageNumbers) return
      showPageNumbers = next
      // The numbers are overlays and a print rule; only the room kept for them at the foot of a page can move the page breaks.
      applyLayout()
      if (pageNumberReserve) requestRelayout(tiptap.view)
      options.onShowPageNumbersChange?.(next)
    },
    getSpellcheck: () => spellcheck,
    setSpellcheck(on) {
      const next = Boolean(on)
      if (next === spellcheck) return
      spellcheck = next
      // ProseMirror writes the new attributes to the editable area; the browser starts or stops its checker by itself.
      tiptap.setOptions({ editorProps: { ...tiptap.options.editorProps, attributes: editorAttributes(editorLabel, next) } })
      options.onSpellcheckChange?.(next)
    },
    getParagraphIndent() {
      const { selection, doc: pmDoc } = tiptap.state
      // A caret: the block it is in. A selection: the first paragraph or heading in it.
      let block: PMNode | null = selection.empty ? selection.$from.parent : null
      if (!selection.empty) {
        pmDoc.nodesBetween(selection.from, selection.to, (node) => {
          if (block) return false
          if ((TEXT_BLOCK_TYPES as readonly string[]).includes(node.type.name)) {
            block = node
            return false
          }
          return true
        })
      }
      if (!block || !(TEXT_BLOCK_TYPES as readonly string[]).includes((block as PMNode).type.name)) return null
      const attrs = (block as PMNode).attrs
      const stored = normalizeParagraphIndent({ leftMm: Number(attrs.indentLeftMm ?? 0), firstLineMm: Number(attrs.indentFirstLineMm ?? 0) })
      return shrinkIndent ? clampParagraphIndent(stored, contentSizeMm(layout.marginsMm, pageSizeMm(layout)).width) : stored
    },
    setParagraphIndent(indent) {
      const next = normalizeParagraphIndent(indent)
      tiptap.commands.setParagraphIndent({ leftMm: next.leftMm, firstLineMm: next.firstLineMm })
    },
    setEditable(editable) {
      if (!editable) hfEditor?.close({ record: true, focusBody: false })
      tiptap.setEditable(editable)
    },
    focus() {
      activeEditor().commands.focus()
    },
    tiptap,
    destroy() {
      if (destroyed) return
      destroyed = true
      printWindow?.removeEventListener('beforeprint', beforePrint)
      printWindow?.removeEventListener('afterprint', afterPrint)
      hfEditor?.destroy()
      activeListeners.clear()
      tiptap.destroy()
      headerFooterView.destroy()
      peers.delete(peer)
      peers.forEach((each) => each.apply())
      printStyle.remove()
      fallbackStyle.remove()
      root.remove()
    },
  }
  // Expose a synchronous re-pagination for tests/tools.
  ;(api as DocumentEditor & { layoutNow?: () => void }).layoutNow = () => getPaginationController(tiptap.view)?.flush()
  return api
}

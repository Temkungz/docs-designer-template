import { Editor, getSchema } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import {
  PAGE_GAP_PX,
  clampParagraphIndent,
  maxIndentMm,
  mergeLayoutPatch,
  pageSizeMm,
  contentSizeMm,
  documentExtras,
  mmToPx,
  normalizeLayout,
  normalizeParagraphIndent,
  pageMetricsPx,
  type DocumentJson,
  type InvalidDataIssue,
  type InvalidDataReport,
  type PageLayout,
  type PageMarginsMm,
  type ReportProblem,
} from '../spec/index.js'
import { invalidDataIssue, invalidDataReport, prefixIssue, tell } from '../spec/invalid-data.js'
import { createExtensions } from './extensions/index.js'
import { LayoutStep } from './layout-step.js'
import { TEXT_BLOCK_TYPES } from './extensions/blockAttrs.js'
import { contentFromEditor, loadDocument, warnInvalidData } from './content-io.js'
import { Pagination, getPaginationController, requestRelayout } from './pagination-plugin.js'
import { ensureBaseStyles, printPageRules } from './styles.js'
import type { DocumentEditor, DocumentEditorOptions } from './types.js'
import { DOCUMENT_VERSION } from '../spec/index.js'

let instanceCounter = 0

/** A page number sits this far above the bottom edge of the sheet (mm) and is this tall (px). */
const PAGE_NUMBER_BOTTOM_MM = 10
const PAGE_NUMBER_LINE_PX = 16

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

/** The `printOnly` editors of each web page (their print rules), because each must know whether it is alone. */
const printEditors = new WeakMap<Document, Set<() => void>>()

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
  paper.append(cards, host, overlay, rowCuts)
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

  const peers = printEditors.get(doc) ?? new Set<() => void>()
  printEditors.set(doc, peers)
  const applyPrintRules = (): void => {
    const rules = printPageRules(layout, showPageNumbers, id, printOnly && peers.size > 1 ? pageCount : undefined)
    fallbackStyle.textContent = rules.fallback
    printStyle.textContent = rules.named
  }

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
    const m = pageMetricsPx(layout)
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
  }

  /** One white sheet with a soft shadow per page, behind the text. */
  const renderCards = (): void => {
    const m = pageMetricsPx(layout)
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
    if (!showPageNumbers) return
    const m = pageMetricsPx(layout)
    for (let p = 0; p < pageCount; p++) {
      const n = doc.createElement('div')
      n.className = 'ddt-pagenum'
      n.textContent = pageNumberFormat(p + 1, pageCount)
      n.style.top = `${p * m.pitch + m.pageHeight - mmToPx(PAGE_NUMBER_BOTTOM_MM) - PAGE_NUMBER_LINE_PX}px`
      n.style.right = `${m.marginRight}px`
      overlay.appendChild(n)
    }
  }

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
    Pagination.configure({
      getMetrics: () => pageMetricsPx(layout),
      onPages: (count) => {
        pageCount = count
        applyLayout()
        options.onPagesChange?.(count)
      },
      widowControl: () => layout.widowControl !== false,
      tallLines: () => clipTallLines,
      repeatHeaders: () => repeatTableHeaders,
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
  const initial = loadDocument(options.value, getSchema(extensions), { keepExtraKeys })
  let extraKeys = documentExtras(initial.document)
  layout = mergeLayout(initial.document.layout, options.layout ?? {}, (_message, issue) => optionIssues.push(prefixIssue('options.', issue)))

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
      if (!destroyed && !transaction.steps.every((step) => step instanceof LayoutStep)) options.onChange?.(getValue())
    },
    onTransaction: ({ transaction }) => {
      if (destroyed) return
      // Undo and redo (and setLayout itself) bring the page layout in as steps; the last one of the transaction is the layout now.
      let next: PageLayout | null = null
      for (const step of transaction.steps) if (step instanceof LayoutStep && step.epoch === layoutEpoch) next = step.to
      if (next) changeLayout(next)
    },
  })

  const getValue = (): DocumentJson => ({
    // A fresh copy each time, so a host that changes what it was given cannot change the editor's.
    ...documentExtras(extraKeys),
    version: DOCUMENT_VERSION,
    layout: { ...layout, marginsMm: { ...layout.marginsMm } },
    content: contentFromEditor(tiptap.getJSON() as DocumentJson['content']),
  })

  applyLayout()
  if (printOnly) {
    peers.add(applyPrintRules)
    peers.forEach((apply) => apply())
  }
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
      const next = loadDocument(value, tiptap.schema, { keepExtraKeys })
      const rejected = (cause?: unknown): Error =>
        Object.assign(new Error('docs-designer-template: setValue() was rejected, the document is unchanged', { cause }), { name: 'InvalidDataError' })
      // A value that holds no document must not replace the current one by an empty page.
      if (next.report?.code === 'rejected') {
        reportInvalid(next.report)
        throw rejected()
      }
      const previousLayout = layout
      layout = next.document.layout
      const previousExtraKeys = extraKeys
      extraKeys = documentExtras(next.document)
      const previousEpoch = layoutEpoch++
      previewBase = null
      // Loading a document is not an edit: it must not be undoable (Ctrl+Z would blank the page).
      let ok: boolean
      try {
        ok = tiptap.chain().setMeta('addToHistory', false).setContent(next.content, false, undefined, { errorOnInvalidContent: true }).run()
      } catch (error) {
        layout = previousLayout
        extraKeys = previousExtraKeys
        layoutEpoch = previousEpoch
        reportInvalid(invalidDataReport('rejected', [invalidDataIssue('load-failed', 'content')]))
        throw rejected(error)
      }
      if (!ok) {
        layout = previousLayout
        extraKeys = previousExtraKeys
        layoutEpoch = previousEpoch
      }
      applyLayout()
      requestRelayout(tiptap.view)
      getPaginationController(tiptap.view)?.flush()
      if (next.report) reportInvalid(next.report)
    },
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
    getShowPageNumbers: () => showPageNumbers,
    setShowPageNumbers(show) {
      const next = Boolean(show)
      if (next === showPageNumbers) return
      showPageNumbers = next
      // The numbers are overlays and a print rule: no re-pagination is needed.
      applyLayout()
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
      tiptap.setEditable(editable)
    },
    focus() {
      tiptap.commands.focus()
    },
    tiptap,
    destroy() {
      if (destroyed) return
      destroyed = true
      tiptap.destroy()
      peers.delete(applyPrintRules)
      peers.forEach((apply) => apply())
      printStyle.remove()
      fallbackStyle.remove()
      root.remove()
    },
  }
  // Expose a synchronous re-pagination for tests/tools.
  ;(api as DocumentEditor & { layoutNow?: () => void }).layoutNow = () => getPaginationController(tiptap.view)?.flush()
  return api
}

import { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import {
  PAGE_GAP_PX,
  PAGE_SIZES_MM,
  contentSizeMm,
  mmToPx,
  normalizeLayout,
  normalizeParagraphIndent,
  pageMetricsPx,
  type DocumentJson,
  type PageLayout,
  type PageMarginsMm,
} from '../spec/index.js'
import { createExtensions } from './extensions/index.js'
import { TEXT_BLOCK_TYPES } from './extensions/blockAttrs.js'
import { contentFromEditor, contentToEditor, emptyDocument, toDocument } from './content-io.js'
import { Pagination, getPaginationController, requestRelayout } from './pagination-plugin.js'
import { ensureBaseStyles, printPageRule } from './styles.js'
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

function mergeLayout(base: PageLayout, patch: Partial<PageLayout> & { marginsMm?: Partial<PageMarginsMm> }): PageLayout {
  return normalizeLayout({
    ...base,
    ...patch,
    marginsMm: { ...base.marginsMm, ...(patch.marginsMm ?? {}) },
  })
}

export function createDocumentEditor(options: DocumentEditorOptions): DocumentEditor {
  const { element } = options
  const doc = element.ownerDocument
  ensureBaseStyles(doc)

  const initial = options.value ? toDocument(options.value) : emptyDocument()
  let layout = mergeLayout(normalizeLayout(initial.layout), options.layout ?? {})
  let pageCount = 1
  let destroyed = false
  let showPageNumbers = options.showPageNumbers ?? false
  let spellcheck = options.spellcheck ?? false
  const printOnly = options.printOnly ?? true
  const editorLabel = options.editorLabel?.trim() || DEFAULT_EDITOR_LABEL
  const pageNumberFormat = options.pageNumberFormat ?? ((page: number, total: number) => `${page} / ${total}`)
  const id = `ddt-${++instanceCounter}`

  element.textContent = ''
  const root = doc.createElement('div')
  root.className = 'ddt-root'
  root.setAttribute('data-ddt-id', id)
  if (printOnly) root.setAttribute('data-ddt-print-only', '')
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
  paper.append(cards, host, overlay)
  root.append(paper)
  element.append(root)

  const printStyle = doc.createElement('style')
  printStyle.setAttribute('data-ddt-print', id)
  doc.head.appendChild(printStyle)

  const getPm = (): HTMLElement | null => host.querySelector<HTMLElement>('.ProseMirror')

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
    }
    printStyle.textContent = printPageRule(layout, showPageNumbers)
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

  const tiptap = new Editor({
    element: host,
    extensions: [
      ...createExtensions({
        extra: options.extensions ?? [],
        thaiInputCheck: options.thaiInputCheck,
        tabKey: options.tabKey,
        contentWidthMm: () => contentSizeMm(layout.marginsMm, PAGE_SIZES_MM[layout.size]).width,
      }),
      Pagination.configure({
        getMetrics: () => pageMetricsPx(layout),
        onPages: (count) => {
          pageCount = count
          applyLayout()
          options.onPagesChange?.(count)
        },
        widowControl: true,
      }),
    ],
    content: contentToEditor(initial.content),
    editable: options.editable ?? true,
    editorProps: {
      attributes: editorAttributes(editorLabel, spellcheck),
    },
    onUpdate: () => {
      if (!destroyed) options.onChange?.(getValue())
    },
  })

  const getValue = (): DocumentJson => ({
    version: DOCUMENT_VERSION,
    layout: { ...layout, marginsMm: { ...layout.marginsMm } },
    content: contentFromEditor(tiptap.getJSON() as DocumentJson['content']),
  })

  applyLayout()
  queueMicrotask(() => {
    if (!destroyed) options.onReady?.()
  })

  const api: DocumentEditor = {
    getValue,
    setValue(value) {
      const next = toDocument(value)
      const previousLayout = layout
      layout = mergeLayout(normalizeLayout(next.layout), {})
      // Loading a document is not an edit: it must not be undoable (Ctrl+Z would blank the page), and a document
      // the schema rejects must leave the current one untouched instead of replacing it by an empty page.
      let ok: boolean
      try {
        ok = tiptap.chain().setMeta('addToHistory', false).setContent(contentToEditor(next.content), false, undefined, { errorOnInvalidContent: true }).run()
      } catch (error) {
        layout = previousLayout
        throw new Error('docs-designer-template: setValue() was rejected, the document is unchanged', { cause: error })
      }
      if (!ok) layout = previousLayout
      applyLayout()
      requestRelayout(tiptap.view)
      getPaginationController(tiptap.view)?.flush()
    },
    getLayout: () => ({ ...layout, marginsMm: { ...layout.marginsMm } }),
    setLayout(patch) {
      // Both sides come from normalizeLayout(), so equal layouts serialise equally.
      const before = JSON.stringify(layout)
      layout = mergeLayout(layout, patch)
      applyLayout()
      requestRelayout(tiptap.view)
      getPaginationController(tiptap.view)?.flush()
      if (JSON.stringify(layout) !== before) options.onLayoutChange?.({ ...layout, marginsMm: { ...layout.marginsMm } })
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
      return normalizeParagraphIndent({ leftMm: Number(attrs.indentLeftMm ?? 0), firstLineMm: Number(attrs.indentFirstLineMm ?? 0) })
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
      printStyle.remove()
      root.remove()
    },
  }
  // Expose a synchronous re-pagination for tests/tools.
  ;(api as DocumentEditor & { layoutNow?: () => void }).layoutNow = () => getPaginationController(tiptap.view)?.flush()
  return api
}

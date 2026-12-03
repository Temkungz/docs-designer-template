import { Editor } from '@tiptap/core'
import {
  PAGE_GAP_PX,
  normalizeLayout,
  pageMetricsPx,
  type DocumentJson,
  type PageLayout,
  type PageMarginsMm,
} from '../spec/index.js'
import { createExtensions } from './extensions/index.js'
import { contentFromEditor, contentToEditor, emptyDocument, toDocument } from './content-io.js'
import { Pagination, getPaginationController, requestRelayout } from './pagination-plugin.js'
import { ensureBaseStyles, paperBackground, printPageRule } from './styles.js'
import type { DocumentEditor, DocumentEditorOptions } from './types.js'
import { DOCUMENT_VERSION } from '../spec/index.js'

let instanceCounter = 0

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
  const showPageNumbers = options.showPageNumbers ?? true
  const id = `ddt-${++instanceCounter}`

  element.textContent = ''
  const root = doc.createElement('div')
  root.className = 'ddt-root'
  root.setAttribute('data-ddt-id', id)
  const paper = doc.createElement('div')
  paper.className = 'ddt-paper'
  const host = doc.createElement('div')
  host.className = 'ddt-host'
  const overlay = doc.createElement('div')
  overlay.className = 'ddt-overlay'
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none'
  paper.append(host, overlay)
  root.append(paper)
  element.append(root)

  const printStyle = doc.createElement('style')
  printStyle.setAttribute('data-ddt-print', id)
  doc.head.appendChild(printStyle)

  const getPm = (): HTMLElement | null => host.querySelector<HTMLElement>('.ProseMirror')

  const applyLayout = (): void => {
    const m = pageMetricsPx(layout)
    const bg = paperBackground(layout)
    const paperHeight = pageCount * m.pitch - PAGE_GAP_PX
    paper.style.width = `${m.pageWidth}px`
    paper.style.height = `${paperHeight}px`
    paper.style.backgroundImage = bg.backgroundImage
    paper.style.backgroundSize = bg.backgroundSize
    const pm = getPm()
    if (pm) {
      pm.style.boxSizing = 'border-box'
      pm.style.padding = `${m.marginTop}px ${m.marginRight}px ${m.marginBottom}px ${m.marginLeft}px`
      pm.style.minHeight = `${paperHeight}px`
      pm.style.lineHeight = String(layout.lineHeight)
    }
    printStyle.textContent = printPageRule(layout)
    renderPageNumbers()
  }

  const renderPageNumbers = (): void => {
    overlay.textContent = ''
    if (!showPageNumbers) return
    const m = pageMetricsPx(layout)
    for (let p = 0; p < pageCount; p++) {
      const n = doc.createElement('div')
      n.className = 'ddt-pagenum'
      n.textContent = String(p + 1)
      n.style.top = `${p * m.pitch + m.pageHeight - m.marginBottom / 2 - 8}px`
      overlay.appendChild(n)
    }
  }

  const tiptap = new Editor({
    element: host,
    extensions: [
      ...createExtensions({ extra: options.extensions ?? [] }),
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
      layout = mergeLayout(layout, patch)
      applyLayout()
      requestRelayout(tiptap.view)
      getPaginationController(tiptap.view)?.flush()
      options.onLayoutChange?.({ ...layout, marginsMm: { ...layout.marginsMm } })
    },
    getPageCount: () => pageCount,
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

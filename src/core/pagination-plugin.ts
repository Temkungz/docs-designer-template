import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { computePageBreaks, type PageMetricsPx } from '../spec/index.js'
import { handleDeleteKey, handleHorizontalKey, handleVerticalKey } from './caret-nav.js'
import { measureDocument } from './measure.js'

interface ResolvedBreak {
  pos: number
  kind: 'block' | 'line' | 'row'
  columns: number
  spacer: number
  page: number
}

interface PaginationState {
  breaks: ResolvedBreak[]
  deco: DecorationSet
  version: number
}

export const paginationKey = new PluginKey<PaginationState>('ddtPagination')

export interface PaginationOptions {
  getMetrics: () => PageMetricsPx
  onPages: (pageCount: number) => void
  /** Read on every layout, it is part of the page layout. */
  widowControl: () => boolean
}

/**
 * Spacer heights go in quarter pixels. An engine stores a height in steps of 1/64 px (1/60 in Firefox) and drops the rest, which adds up
 * over hundreds of pages; a quarter pixel is exact in both, so what is written is what is laid out.
 */
const quarterPx = (px: number): number => Math.max(0, Math.round(px * 4) / 4)

function widgetFor(b: ResolvedBreak): Decoration {
  // The height is part of the key: ProseMirror keeps the old element for a key it has already drawn.
  const key = `ddt-${b.kind}-${b.page}-${b.spacer * 4}`
  return Decoration.widget(
    b.pos,
    (view) => {
      const doc = view.dom.ownerDocument
      if (b.kind === 'row') {
        const tr = doc.createElement('tr')
        tr.className = 'ddt-pagebreak'
        tr.setAttribute('contenteditable', 'false')
        tr.setAttribute('data-ddt-page', String(b.page))
        const td = doc.createElement('td')
        td.colSpan = b.columns
        td.style.height = `${b.spacer}px`
        td.style.padding = '0'
        td.style.border = '0'
        tr.appendChild(td)
        tr.style.height = `${b.spacer}px`
        return tr
      }
      if (b.kind === 'line') {
        // Inline wrapper: keeps the paragraph ONE block so the line before the break is still justified.
        // The 100%-wide inline-block is an atomic inline, so the browser may break the line before it by itself; it then takes its own line.
        // No invisible character is needed (and none leaks into selections, copy or the PDF text layer).
        const wrap = doc.createElement('span')
        wrap.className = 'ddt-pb-line'
        wrap.setAttribute('contenteditable', 'false')
        const fill = doc.createElement('span')
        fill.className = 'ddt-pagebreak ddt-pb-fill'
        fill.setAttribute('data-ddt-page', String(b.page))
        fill.style.height = `${b.spacer}px`
        wrap.appendChild(fill)
        return wrap
      }
      const el = doc.createElement('div')
      el.className = 'ddt-pagebreak'
      el.setAttribute('contenteditable', 'false')
      el.setAttribute('data-ddt-page', String(b.page))
      el.style.height = `${b.spacer}px`
      return el
    },
    // No marks around the widget: inside a large font-size span, the span's own line height would make the spacer's line taller than
    // the spacer and push the rest of the paragraph down.
    { side: -1, key, ignoreSelection: true, marks: [] },
  )
}

function buildDeco(doc: Parameters<typeof DecorationSet.create>[0], breaks: ResolvedBreak[]): DecorationSet {
  return breaks.length ? DecorationSet.create(doc, breaks.map(widgetFor)) : DecorationSet.empty
}

export interface PaginationController {
  /** Re-measure and re-paginate synchronously. */
  flush(): void
  /** Schedule a re-pagination on the next animation frame. */
  schedule(): void
}

const controllers = new WeakMap<EditorView, PaginationController>()
export function getPaginationController(view: EditorView): PaginationController | undefined {
  return controllers.get(view)
}

/** Ask the plugin to re-paginate (e.g. after a layout change). */
export function requestRelayout(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(paginationKey, { relayout: true }).setMeta('addToHistory', false))
}

export const Pagination = Extension.create<PaginationOptions>({
  name: 'ddtPagination',

  addOptions() {
    return {
      getMetrics: () => {
        throw new Error('Pagination: getMetrics not configured')
      },
      onPages: () => {},
      widowControl: () => true,
    }
  },

  addProseMirrorPlugins() {
    const options = this.options
    return [
      new Plugin<PaginationState>({
        key: paginationKey,
        state: {
          init: () => ({ breaks: [], deco: DecorationSet.empty, version: 0 }),
          apply(tr, value) {
            const meta = tr.getMeta(paginationKey) as
              | { breaks?: ResolvedBreak[]; relayout?: boolean }
              | undefined
            if (meta?.breaks) {
              return { breaks: meta.breaks, deco: buildDeco(tr.doc, meta.breaks), version: value.version }
            }
            const version = meta?.relayout ? value.version + 1 : value.version
            if (tr.docChanged) {
              return { breaks: value.breaks, deco: value.deco.map(tr.mapping, tr.doc), version }
            }
            return version === value.version ? value : { ...value, version }
          },
        },
        props: {
          decorations: (state) => paginationKey.getState(state)?.deco ?? DecorationSet.empty,
          handleKeyDown: (view, event) => handleDeleteKey(view, event) || handleHorizontalKey(view, event) || handleVerticalKey(view, event),
        },
        view(view) {
          let raf = 0
          let destroyed = false
          let lastPages = -1
          let lastVersion = -1
          let lastDoc = view.state.doc
          let deferredForPrint = false

          const run = (): void => {
            raf = 0
            if (destroyed) return
            const win = view.dom.ownerDocument.defaultView
            if (!win || !view.dom.isConnected) return
            if (view.composing) {
              // Never rewrite the DOM in the middle of IME composition (Thai input); retry right after.
              view.dom.addEventListener('compositionend', () => schedule(), { once: true })
              return
            }
            // While the page is in print media (print preview, or a script that switched the media), the layout belongs to
            // the printer: the paper is as wide as the viewport, not as the page, and the page-break spacers are collapsed.
            // Measuring then would move the breaks to the wrong places, so keep the layout made on screen and measure
            // again when the media changes back. The very first layout is still made, so a document created in print media
            // (server side PDF) gets its breaks.
            if (lastPages !== -1 && win.matchMedia?.('print').matches) {
              deferredForPrint = true
              return
            }
            deferredForPrint = false
            const st = paginationKey.getState(view.state)
            if (st && st.breaks.length) {
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: [] }).setMeta('addToHistory', false))
            }
            const metrics = options.getMetrics()
            const rect = view.dom.getBoundingClientRect()
            const style = win.getComputedStyle(view.dom)
            const padTop = parseFloat(style.paddingTop) || 0
            // CSS zoom / transform: scale on an ancestor magnifies every client rect but not the page metrics.
            const offsetWidth = view.dom.offsetWidth
            const roughScale = offsetWidth > 0 && rect.width > 0 ? rect.width / offsetWidth : 1
            // offsetWidth is rounded to whole pixels (793.69 becomes 794), which made the scale 0.04 % too small and moved every
            // page break 0.4 px further up. The computed width keeps the fraction; it is used when it agrees with the rough value
            // (an engine that reports it already zoomed would not agree, and then the rough value stays).
            const cssWidth = parseFloat(style.width)
            const exactScale = cssWidth > 0 && rect.width > 0 ? rect.width / cssWidth : 0
            const rawScale = exactScale > 0 && Math.abs(exactScale / roughScale - 1) < 0.005 ? exactScale : roughScale
            // values within 0.3 % of 1 are rounding noise, not a zoom
            const scale = Math.abs(rawScale - 1) < 0.003 ? 1 : rawScale
            const measured = measureDocument(view, rect.top + padTop * scale, scale)
            const result = computePageBreaks(
              measured.units,
              { contentHeight: metrics.contentHeight, pitch: metrics.pitch },
              { widowControl: options.widowControl() },
            )
            const resolved: ResolvedBreak[] = []
            // what the pages asked for and what was written so far: the rounding rest of one spacer goes into the next
            let wanted = 0
            let written = 0
            for (const b of result.breaks) {
              const t = measured.target(b.unitIndex)
              if (!t) continue
              wanted += b.spacer
              const spacer = quarterPx(wanted - written)
              written += spacer
              resolved.push({ pos: t.pos, kind: t.kind, columns: t.columns ?? 1, spacer, page: b.page })
            }
            if (resolved.length || (st && st.breaks.length)) {
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: resolved }).setMeta('addToHistory', false))
            }
            // Closed-loop correction: line positions are estimated from text rects, so measure where the
            // spacers really ended up and nudge each height so every page starts exactly on its page top.
            if (resolved.length) {
              const originNow = view.dom.getBoundingClientRect().top + padTop * scale
              const els = Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pagebreak'))
              if (els.length === resolved.length) {
                let cum = 0
                let changed = false
                const corrected = resolved.map((b, i) => {
                  const el = els[i] as HTMLElement
                  // how far this page starts from its page top now; `cum` is what the spacers above are about to gain
                  // by its page number, not its place in the list: a block taller than a page leaves pages without a break
                  const off = b.page * metrics.pitch - (el.getBoundingClientRect().bottom - originNow) / scale
                  if (Math.abs(off) > 0.2) changed = true
                  const spacer = quarterPx(b.spacer + off - cum)
                  cum += spacer - b.spacer
                  return { ...b, spacer }
                })
                if (changed) {
                  view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: corrected }).setMeta('addToHistory', false))
                }
              }
            }
            if (result.pageCount !== lastPages) {
              lastPages = result.pageCount
              options.onPages(result.pageCount)
            }
          }

          const schedule = (): void => {
            if (destroyed || raf) return
            const win = view.dom.ownerDocument.defaultView
            if (!win) return
            raf = win.requestAnimationFrame(run)
          }

          const controller: PaginationController = {
            flush() {
              const win = view.dom.ownerDocument.defaultView
              if (raf && win) win.cancelAnimationFrame(raf)
              raf = 0
              run()
            },
            schedule,
          }
          controllers.set(view, controller)

          const onLoad = (): void => schedule()
          view.dom.addEventListener('load', onLoad, true)
          const fonts = (view.dom.ownerDocument as Document & { fonts?: FontFaceSet }).fonts
          fonts?.addEventListener?.('loadingdone', onLoad)
          void fonts?.ready?.then(onLoad)
          // An editor created while hidden (display:none tab, closed modal) or detached cannot be measured. Watch the
          // width: it goes from 0 to the real value when the editor becomes visible, and then we paginate.
          let lastWidth = -1
          const win0 = view.dom.ownerDocument.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null
          const resizeObserver = win0?.ResizeObserver
            ? new win0.ResizeObserver((entries) => {
                const width = entries[entries.length - 1]?.contentRect.width ?? 0
                if (Math.abs(width - lastWidth) > 0.5) {
                  lastWidth = width
                  if (width > 0) schedule()
                }
              })
            : null
          resizeObserver?.observe(view.dom)
          const printQuery = win0?.matchMedia?.('print')
          const onPrintChange = (): void => {
            if (deferredForPrint && !printQuery?.matches) schedule()
          }
          printQuery?.addEventListener?.('change', onPrintChange)
          schedule()

          return {
            update(v) {
              const st = paginationKey.getState(v.state)
              if (v.state.doc !== lastDoc || (st && st.version !== lastVersion)) {
                lastDoc = v.state.doc
                lastVersion = st?.version ?? 0
                schedule()
              }
            },
            destroy() {
              destroyed = true
              const win = view.dom.ownerDocument.defaultView
              if (raf && win) win.cancelAnimationFrame(raf)
              view.dom.removeEventListener('load', onLoad, true)
              fonts?.removeEventListener?.('loadingdone', onLoad)
              resizeObserver?.disconnect()
              printQuery?.removeEventListener?.('change', onPrintChange)
              controllers.delete(view)
            },
          }
        },
      }),
    ]
  },
})

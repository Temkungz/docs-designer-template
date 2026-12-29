import { createElement, forwardRef, Fragment, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { CSSProperties, ForwardRefExoticComponent, RefAttributes } from 'react'
import type { AnyExtension } from '@tiptap/core'
import { createDocumentEditor, warnInvalidData, type DocumentEditor, type TabKeyMode, type ThaiInputCheckOptions } from '../core/index.js'
import { DOCUMENT_VERSION, mergeLayoutPatch, normalizeLayout, normalizeRulerParts, normalizeRulerUnit, type DocumentJson, type HeaderFooterJson, type HeaderFooterOptions, type InvalidDataReport, type PageLayout, type RulerParts, type RulerUnit, type ThaiInputMode } from '../spec/index.js'
import { deepEqual, isSubsetOf } from '../element/deep-equal.js'
import { createRuler } from '../ruler/index.js'
import { createIndentRuler } from '../element/indent-ruler.js'
import type { RulerTextOptions } from '../element/ruler-hook.js'
import type { DocsDesignerHandle } from '../element/handle.js'
import { createSideRuler, sideRulerCss, type SideRuler } from '../element/side-ruler.js'
import { createToolbar, type ToolbarMode, type ToolbarOptions } from '../toolbar/index.js'

export type { DocsDesignerHandle } from '../element/handle.js'

export interface DocsDesignerProps {
  /**
   * Controlled document. The editor only calls `setValue` when this differs (deep compare) from what the
   * editor already holds, so echoing `onChange` back into `value` never moves the caret.
   */
  value?: DocumentJson | null
  /** Layout overrides (size, margins, line height). Applied whenever they differ from the current layout. */
  layout?: Partial<PageLayout>
  /** Default true. */
  editable?: boolean
  /** Default false (like a word processor, numbers are opt-in). Changing it rebuilds the editor from its current content. */
  showPageNumbers?: boolean
  /** The browser's own spell checking in the page. Default false. Can be changed while running (no rebuild). */
  spellcheck?: boolean
  /**
   * Printing outputs only the pages of the editor, not the rest of the host page. Default true; `false` prints the whole page.
   * Changing it rebuilds the editor from its current content.
   */
  printOnly?: boolean
  /** Whether tables that ask for it draw their header row again on every page they continue on. Default true. Changing it rebuilds the editor. */
  repeatTableHeaders?: boolean
  /** Whether the page setup (paper size, margins, line spacing) from the toolbar and the ruler can be undone with Ctrl+Z. Default true. Changing it rebuilds the editor. */
  layoutHistory?: boolean
  /** Whether marks the editor does not have (a `link` from another system) stay on their text and are saved again unchanged. Default true. Changing it rebuilds the editor. */
  keepUnknownMarks?: boolean
  /** Whether the keys of the document JSON next to `version`, `layout` and `content` (a title, an id) are kept and given back by `getValue()` and `onChange`. Default true. Changing it rebuilds the editor. */
  keepExtraKeys?: boolean
  /** Whether a paragraph indent larger than the text area of the page is drawn no further than the text area allows (display only, the stored indent stays). Default true. Changing it rebuilds the editor. */
  shrinkIndent?: boolean
  /** The text leaves room for the page number at the foot of the page (default true; see `DocumentEditorOptions.pageNumberReserve`). */
  pageNumberReserve?: boolean
  /** Only what an edit changed is measured and drawn again (default true; see `DocumentEditorOptions.incrementalLayout`). */
  incrementalLayout?: boolean
  /**
   * The header and footer of the pages (the `headerFooter` of the document): drawn on every page, and the text of the page kept clear of them.
   * Default true; `false` switches the feature off (the stored key passes through). Changing it rebuilds the editor from its current content.
   */
  headerFooter?: boolean
  /** Where the header and footer are drawn (see `HeaderFooterOptions`). Compared by content, so an object written inline does not rebuild the editor on every render. */
  headerFooterOptions?: HeaderFooterOptions
  /** Called when `ref.setHeaderFooter` or a new `value` changes the header and footer (`null`: none). Not called for the first value. */
  onHeaderFooterChange?: (headerFooter: HeaderFooterJson | null) => void
  /**
   * Thai input sequence check (WTT 2.0): refuses repeated or stacked tone marks and vowels. Default `'strict'`; `'basic'` is milder,
   * `false` turns it off. An object (`{ mode, typing, paste }`) sets every option. Changing its content rebuilds the editor from its
   * current content.
   */
  thaiInputCheck?: boolean | ThaiInputMode | Partial<ThaiInputCheckOptions>
  /**
   * What the Tab key does: `'tab'` (default, like Word) inserts a tab stop, `'focus'` moves the focus out of the editor. Escape then Tab
   * always leaves it. Changing it rebuilds the editor from its current content.
   */
  tabKey?: TabKeyMode
  /**
   * A line taller than the content area of a page (400 pt on A5): `'clip'` (default, like Word) limits it to the content area and cuts off
   * what its glyphs draw beyond the paper, `'visible'` keeps its full height. Changing it rebuilds the editor from its current content.
   */
  tallLineOverflow?: 'clip' | 'visible'
  /** Accessible name of the page for screen readers. Default `'Document editor'`. Changing it rebuilds the editor from its current content. */
  editorLabel?: string
  /** Extra Tiptap extensions. Read when the editor is created only. */
  extensions?: AnyExtension[]
  /**
   * Show the formatting toolbar above the page: `true` for the default one, or an object to choose the items, fonts and
   * labels (see `ToolbarOptions`; `element`, `editor` and `onModeChange` are set by the component).
   */
  toolbar?: boolean | Omit<ToolbarOptions, 'element' | 'editor' | 'onModeChange'>
  /**
   * Show the margin rulers: one above the page and one beside it, both draggable to change the page margins. Default false.
   * They are shown while the document is editable and hidden in view mode. Turn the pieces on separately with `rulerParts`.
   */
  ruler?: boolean
  /** The scale of the rulers: `'cm'` (default), `'mm'`, `'in'` or `'pt'`. Zero stands at the margin. */
  rulerUnit?: RulerUnit
  /** Which rulers `ruler` shows: `'both'` (default), `'top'` (only the one above the page) or `'side'` (only the one beside the page). */
  rulerParts?: RulerParts
  /** Whether the ruler above the page has the two paragraph indent markers (first line on top, whole paragraph below). Default true. */
  rulerIndent?: boolean
  /**
   * Your own texts and indent behaviour for the rulers: `labels` (margin handles) and `indentLabels` (indent markers) are the hover tooltips and
   * accessible names; `indentGuide`, `indentValueInput` and `formatIndentValue` change the indent markers. Read when the ruler is built.
   */
  rulerOptions?: RulerTextOptions
  /** Called when the user presses the view / edit switch of the toolbar. The component also applies the mode to the editor. */
  onModeChange?: (mode: ToolbarMode) => void
  /**
   * Called when the `value` or `layout` you passed (or `ref.setValue` / `ref.setLayout`) could not be used as given. Without it the
   * report goes to `console.warn`. A bad `value` prop is reported and never throws into your React tree.
   */
  onInvalidData?: (report: InvalidDataReport) => void
  onChange?: (value: DocumentJson) => void
  onLayoutChange?: (layout: PageLayout) => void
  onPagesChange?: (pageCount: number) => void
  onReady?: () => void
  className?: string
  style?: CSSProperties
}

/**
 * The top ruler stands above the component's own box, not in it, so what `className` and `style` do to that box (width, max-width,
 * margin, padding, border, its place in a flex column, a scrollbar of its own) does not reach the ruler by itself. The ruler therefore
 * stands in an area of its own inside the ruler's host, and that area is laid over the box's content area, where the pages are centred.
 * The host keeps the full width (the ruler's background) and, with `contain: inline-size`, what the area measures never holds the width
 * of a parent. In the element the ruler is inside the box.
 */
function keepRulerOverBox(body: HTMLElement, host: HTMLElement, area: HTMLElement): () => void {
  const view = body.ownerDocument.defaultView
  if (!view?.ResizeObserver) return () => {}
  const reset = (): void => {
    area.style.marginLeft = ''
    area.style.width = '100%'
    area.style.direction = ''
  }
  const update = (): void => {
    // Only while the ruler stands above the box: in a parent that puts them side by side there is nothing to line up with.
    if (body.offsetParent !== host.offsetParent || host.offsetTop + host.offsetHeight > body.offsetTop + 1) return reset()
    const css = view.getComputedStyle(body)
    const paddingLeft = parseFloat(css.paddingLeft) || 0
    const paddingRight = parseFloat(css.paddingRight) || 0
    // `clientLeft` and `clientWidth` leave out the border and a scrollbar, on whichever side it is.
    area.style.marginLeft = `${body.offsetLeft + body.clientLeft + paddingLeft - host.offsetLeft}px`
    area.style.width = `${Math.max(0, body.clientWidth - paddingLeft - paddingRight)}px`
    // A paper wider than its room sticks out where the pages do: at the other end in a right-to-left box.
    area.style.direction = css.direction
  }
  // Sizes: the box, the room inside it (padding, a scrollbar that comes or goes) and the parent's width.
  const sizes = new view.ResizeObserver(update)
  sizes.observe(body, { box: 'border-box' })
  const pages = body.querySelector('.ddt-root')
  if (pages) sizes.observe(pages)
  if (body.parentElement) sizes.observe(body.parentElement)
  // A box that only moves (a margin, the parent's alignment) changes no size: its style or class does, or the window.
  const styles = new view.MutationObserver(update)
  for (const element of [body, body.parentElement]) if (element) styles.observe(element, { attributes: true, attributeFilter: ['style', 'class'] })
  view.addEventListener('resize', update)
  update()
  return () => {
    sizes.disconnect()
    styles.disconnect()
    view.removeEventListener('resize', update)
    reset()
  }
}

/** The element adds the same with the style of its own host (src/element). */
const RAIL_STYLE = sideRulerCss('[data-ddt-react-ruler]:has(+ [data-ddt-react] .ddt-element-vrail)>[data-ddt-react-ruler-area]')

function ensureRailStyle(doc: Document): void {
  if (doc.head.querySelector('style[data-ddt-react-rail]')) return
  const style = doc.createElement('style')
  style.setAttribute('data-ddt-react-rail', '')
  style.textContent = RAIL_STYLE
  doc.head.appendChild(style)
}

const emptyDocument = (layout?: Partial<PageLayout>): DocumentJson => ({
  version: DOCUMENT_VERSION,
  layout: normalizeLayout(layout),
  content: { type: 'doc', content: [{ type: 'paragraph' }] },
})

export const DocsDesigner: ForwardRefExoticComponent<DocsDesignerProps & RefAttributes<DocsDesignerHandle>> = forwardRef<
  DocsDesignerHandle,
  DocsDesignerProps
>(function DocsDesigner(props, ref) {
  const { className, style, showPageNumbers = false, printOnly = true, thaiInputCheck = 'strict', tabKey = 'tab', tallLineOverflow = 'clip', repeatTableHeaders = true, layoutHistory = true, keepUnknownMarks = true, keepExtraKeys = true, shrinkIndent = true, pageNumberReserve = true, incrementalLayout = true, headerFooter = true, headerFooterOptions, editorLabel } = props
  // By content: an object written inline is new on every render and must not rebuild the editor (that would lose the caret).
  const thaiKey = JSON.stringify(thaiInputCheck)
  const headerFooterKey = JSON.stringify(headerFooterOptions ?? null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const rulerHostRef = useRef<HTMLDivElement | null>(null)
  const rulerAreaRef = useRef<HTMLDivElement | null>(null)
  const rulerRef = useRef<{ setLayout(layout: PageLayout): void; destroy(): void } | null>(null)
  const sideRulerRef = useRef<SideRuler | null>(null)
  // The rulers belong to edit mode. The toolbar's view / edit switch changes the mode without touching the `editable` prop, so it is state.
  const [editableNow, setEditableNow] = useState(props.editable ?? true)
  const editorRef = useRef<DocumentEditor | null>(null)
  // Always the newest props, so callbacks changing identity never rebuilds the editor.
  const propsRef = useRef(props)
  propsRef.current = props
  // Content to restore when the editor is rebuilt (StrictMode remount, `showPageNumbers` / `printOnly` change).
  const snapshotRef = useRef<DocumentJson | null>(null)
  // The last value this component emitted through onChange (reference). Parents echo it back as `value`.
  const emittedRef = useRef<DocumentJson | null>(null)
  const lastPagesRef = useRef(-1)
  // A `value` / `layout` prop with problems never equals what the editor holds: remember it, so it is loaded and reported once.
  const reportsRef = useRef<InvalidDataReport[]>([])
  const badValueRef = useRef<unknown>(undefined)
  const badLayoutRef = useRef<unknown>(undefined)
  const quietRef = useRef(false)
  const applyLayoutProp = (editor: DocumentEditor, patch: Partial<PageLayout>): void => {
    const known = deepEqual(patch, badLayoutRef.current)
    quietRef.current = known
    reportsRef.current = []
    editor.setLayout(patch)
    quietRef.current = false
    if (!known) badLayoutRef.current = reportsRef.current.length > 0 ? patch : undefined
  }
  // The page numbers setting now (the toolbar button changes it at run time) and the prop it was last taken from.
  const pageNumbersRef = useRef(showPageNumbers)
  const pageNumbersPropRef = useRef(showPageNumbers)
  // The spell checking setting now (`setSpellcheck` changes it at run time); a rebuild of the editor keeps it.
  const spellcheckRef = useRef(props.spellcheck ?? false)
  const toolbarApiRef = useRef<{ update(): void } | null>(null)
  const syncRulers = (): void => {
    const editor = editorRef.current
    if (editor) rulerRef.current?.setLayout(editor.getLayout())
    sideRulerRef.current?.update()
  }

  useImperativeHandle(
    ref,
    (): DocsDesignerHandle => ({
      getValue: () => editorRef.current?.getValue() ?? snapshotRef.current ?? propsRef.current.value ?? emptyDocument(propsRef.current.layout),
      setValue: (value) => {
        editorRef.current?.setValue(value)
        syncRulers()
      },
      getLayout: () => editorRef.current?.getLayout() ?? normalizeLayout(mergeLayoutPatch(propsRef.current.value?.layout ?? {}, propsRef.current.layout ?? {})),
      setLayout: (patch, options) => editorRef.current?.setLayout(patch, options),
      getPageCount: () => editorRef.current?.getPageCount() ?? 1,
      relayout: () => editorRef.current?.relayout(),
      getHeaderFooter: () => editorRef.current?.getHeaderFooter() ?? null,
      setHeaderFooter: (value, options) => editorRef.current?.setHeaderFooter(value, options),
      editHeaderFooter: (kind, options) => editorRef.current?.editHeaderFooter(kind, options),
      closeHeaderFooter: () => editorRef.current?.closeHeaderFooter(),
      getHeaderFooterEditing: () => editorRef.current?.getHeaderFooterEditing() ?? null,
      getParagraphIndent: () => editorRef.current?.getParagraphIndent() ?? null,
      setParagraphIndent: (indent) => editorRef.current?.setParagraphIndent(indent),
      getSpellcheck: () => editorRef.current?.getSpellcheck() ?? spellcheckRef.current,
      setSpellcheck: (on) => {
        spellcheckRef.current = on
        editorRef.current?.setSpellcheck(on)
      },
      getShowPageNumbers: () => editorRef.current?.getShowPageNumbers() ?? pageNumbersRef.current,
      setShowPageNumbers: (show) => {
        pageNumbersRef.current = show
        editorRef.current?.setShowPageNumbers(show)
      },
      setEditable: (editable) => {
        editorRef.current?.setEditable(editable)
        setEditableNow(editable)
      },
      focus: () => editorRef.current?.focus(),
      get tiptap() {
        return editorRef.current?.tiptap ?? null
      },
      get editor() {
        return editorRef.current
      },
    }),
    [],
  )

  // Create in the effect, destroy in the cleanup: React 18/19 StrictMode mounts, unmounts and mounts again.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined
    const initial = propsRef.current
    lastPagesRef.current = -1
    // A new `showPageNumbers` prop wins; otherwise a rebuild (printOnly changed, StrictMode) keeps what the toolbar button chose.
    if (pageNumbersPropRef.current !== showPageNumbers) pageNumbersRef.current = showPageNumbers
    pageNumbersPropRef.current = showPageNumbers
    reportsRef.current = []
    const editor = createDocumentEditor({
      element: container,
      value: snapshotRef.current ?? initial.value,
      layout: initial.layout,
      editable: initial.editable ?? true,
      showPageNumbers: pageNumbersRef.current,
      spellcheck: spellcheckRef.current,
      onSpellcheckChange: (on) => {
        spellcheckRef.current = on
        toolbarApiRef.current?.update()
      },
      onShowPageNumbersChange: (show) => {
        pageNumbersRef.current = show
        toolbarApiRef.current?.update()
      },
      printOnly,
      thaiInputCheck: thaiInputCheck === true ? 'strict' : thaiInputCheck,
      tabKey,
      tallLineOverflow,
      repeatTableHeaders,
      layoutHistory,
      keepUnknownMarks,
      keepExtraKeys,
      shrinkIndent,
      pageNumberReserve,
      incrementalLayout,
      headerFooter,
      ...(headerFooterOptions ? { headerFooterOptions: JSON.parse(headerFooterKey) as HeaderFooterOptions } : {}),
      onHeaderFooterChange: (value) => {
        toolbarApiRef.current?.update()
        sideRulerRef.current?.update()
        propsRef.current.onHeaderFooterChange?.(value)
      },
      editorLabel,
      extensions: initial.extensions,
      onInvalidData: (report) => {
        if (quietRef.current) return
        reportsRef.current.push(report)
        ;(propsRef.current.onInvalidData ?? warnInvalidData)(report)
      },
      onChange: (value) => {
        emittedRef.current = value
        propsRef.current.onChange?.(value)
      },
      onLayoutChange: (layout) => {
        syncRulers()
        propsRef.current.onLayoutChange?.(layout)
      },
      onPagesChange: (count) => {
        sideRulerRef.current?.update()
        if (count === lastPagesRef.current) return
        lastPagesRef.current = count
        propsRef.current.onPagesChange?.(count)
      },
      onReady: () => propsRef.current.onReady?.(),
    })
    editorRef.current = editor
    const paths = reportsRef.current.flatMap((report) => report.issues.map((issue) => issue.path))
    if (paths.some((path) => !path.startsWith('options.'))) badValueRef.current = initial.value
    if (paths.some((path) => path.startsWith('options.layout'))) badLayoutRef.current = initial.layout
    return () => {
      snapshotRef.current = editor.getValue()
      editorRef.current = null
      editor.destroy()
    }
    // The editor is rebuilt only when something that cannot change at runtime does.
  }, [showPageNumbers, printOnly, thaiKey, tabKey, tallLineOverflow, repeatTableHeaders, layoutHistory, keepUnknownMarks, keepExtraKeys, shrinkIndent, pageNumberReserve, incrementalLayout, headerFooter, headerFooterKey, editorLabel])

  const { value, layout, editable } = props

  // Controlled value: write to the editor only when it really differs (keeps the caret where it is).
  useEffect(() => {
    const editor = editorRef.current
    if (!editor || value === undefined || value === null) return
    if (value === emittedRef.current) return
    if (deepEqual(value, editor.getValue()) || deepEqual(value, badValueRef.current)) return
    reportsRef.current = []
    try {
      editor.setValue(value)
    } catch (error) {
      // Reported through onInvalidData; thrown out of an effect it would take the whole React tree down.
      if ((error as Error).name !== 'InvalidDataError') throw error
      badValueRef.current = value
      return
    }
    badValueRef.current = reportsRef.current.length > 0 ? value : undefined
    if (layout) applyLayoutProp(editor, layout)
    // setValue() reports no layout change, so the rulers are told here.
    syncRulers()
    // Another document: the side ruler goes back to page 1.
    sideRulerRef.current?.reset()
  }, [value])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || !layout) return
    if (isSubsetOf(layout as Record<string, unknown>, editor.getLayout() as unknown as Record<string, unknown>)) return
    if (deepEqual(layout, badLayoutRef.current)) return
    applyLayoutProp(editor, layout)
  }, [layout])

  // The prop is applied at run time (no rebuild).
  const spellcheckProp = props.spellcheck
  useEffect(() => {
    if (spellcheckProp === undefined) return
    spellcheckRef.current = spellcheckProp
    editorRef.current?.setSpellcheck(spellcheckProp)
  }, [spellcheckProp])

  useEffect(() => {
    editorRef.current?.setEditable(editable ?? true)
    setEditableNow(editable ?? true)
  }, [editable])

  // The toolbar is rebuilt when it is switched on or off, and whenever the editor itself is rebuilt.
  const wantToolbar = Boolean(props.toolbar)
  useEffect(() => {
    const editor = editorRef.current
    const host = toolbarRef.current
    if (!wantToolbar || !editor || !host) return undefined
    const custom = typeof propsRef.current.toolbar === 'object' ? propsRef.current.toolbar : {}
    const toolbar = createToolbar({
      ...custom,
      element: host,
      editor,
      onModeChange: (mode) => {
        editor.setEditable(mode === 'edit')
        setEditableNow(mode === 'edit')
        toolbar.update()
        propsRef.current.onModeChange?.(mode)
      },
    })
    toolbarApiRef.current = toolbar
    return () => {
      toolbarApiRef.current = null
      toolbar.destroy()
    }
  }, [wantToolbar, showPageNumbers, printOnly, thaiKey, tabKey, tallLineOverflow, repeatTableHeaders, layoutHistory, keepUnknownMarks, keepExtraKeys, shrinkIndent, pageNumberReserve, incrementalLayout, headerFooter, headerFooterKey, editorLabel])

  // The rulers: built when switched on and the document is editable, rebuilt with the editor, the scale or the parts.
  const wantRuler = Boolean(props.ruler) && editableNow
  const unit = normalizeRulerUnit(props.rulerUnit)
  const parts = normalizeRulerParts(props.rulerParts)
  const indentMarkers = props.rulerIndent ?? true
  // By content: an options object written inline is new on every render and must not rebuild the rulers (that would end a drag).
  const rulerTexts = JSON.stringify(props.rulerOptions ?? {})
  useEffect(() => {
    const editor = editorRef.current
    const host = rulerHostRef.current
    const area = rulerAreaRef.current
    const body = containerRef.current
    if (!wantRuler || !editor || !host || !area || !body) return undefined
    const onMarginsChange = (marginsMm: PageLayout['marginsMm'], final: boolean): void => editor.setLayout({ marginsMm }, final ? { undoable: true } : { preview: true })
    const { labels, indentLabels, indentGuide, indentValueInput } = JSON.parse(rulerTexts) as RulerTextOptions
    let releaseArea: (() => void) | null = null
    if (parts !== 'side') {
      rulerRef.current = createIndentRuler(editor, createRuler, {
        element: area,
        orientation: 'horizontal',
        unit,
        indent: indentMarkers,
        labels,
        indentLabels,
        indentGuide,
        indentValueInput,
        formatIndentValue: propsRef.current.rulerOptions?.formatIndentValue,
        guideArea: body,
        layout: editor.getLayout(),
        onMarginsChange,
      })
      // Centred like the paper; a paper wider than the room starts at the left edge, as the pages do.
      const ruler = area.lastElementChild as HTMLElement | null
      if (ruler) Object.assign(ruler.style, { flex: 'none', margin: '0 auto' })
      // After the ruler is in: its height says where the box starts.
      releaseArea = keepRulerOverBox(body, host, area)
    }
    if (parts !== 'top') {
      ensureRailStyle(body.ownerDocument)
      sideRulerRef.current = createSideRuler({ editor, body, factory: createRuler, unit, labels, onMarginsChange })
    }
    return () => {
      releaseArea?.()
      sideRulerRef.current?.destroy()
      sideRulerRef.current = null
      rulerRef.current?.destroy()
      rulerRef.current = null
    }
  }, [wantRuler, unit, parts, indentMarkers, rulerTexts, showPageNumbers, printOnly, thaiKey, tabKey, tallLineOverflow, repeatTableHeaders, layoutHistory, keepUnknownMarks, keepExtraKeys, shrinkIndent, pageNumberReserve, incrementalLayout, headerFooter, headerFooterKey, editorLabel])

  return createElement(
    Fragment,
    null,
    wantToolbar ? createElement('div', { ref: toolbarRef, 'data-ddt-react-toolbar': '' }) : null,
    props.ruler
      ? createElement(
          'div',
          {
            ref: rulerHostRef,
            'data-ddt-react-ruler': '',
            // Left to right: the area is placed by its left margin.
            style: { display: wantRuler && parts !== 'side' ? 'flex' : 'none', width: '100%', contain: 'inline-size', direction: 'ltr', background: '#f3f6fb' },
          },
          createElement('div', { ref: rulerAreaRef, 'data-ddt-react-ruler-area': '', style: { display: 'flex', flex: 'none', width: '100%', boxSizing: 'border-box' } }),
        )
      : null,
    createElement('div', { ref: containerRef, className, style, 'data-ddt-react': '' }),
  )
})
DocsDesigner.displayName = 'DocsDesigner'

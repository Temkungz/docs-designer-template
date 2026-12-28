// The Vue adapter is a thin layer over `<docs-designer-template>`: props become element properties, element events become Vue events.
// The element already keeps the editor, the toolbar and the rulers in step, so nothing of that is repeated here.
import { defineComponent, getCurrentInstance, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch } from 'vue'
import type { DefineComponent, PropType } from 'vue'
import type { AnyExtension } from '@tiptap/core'
import type { TabKeyMode, ThaiInputCheckOptions } from '../core/index.js'
import type { DocumentJson, HeaderFooterJson, HeaderFooterOptions, InvalidDataReport, PageLayout, RulerParts, RulerUnit, ThaiInputMode } from '../spec/index.js'
import { isSubsetOf } from '../element/deep-equal.js'
import { DEFAULT_TAG_NAME, defineDocsDesignerTemplate, type DocsDesignerMode, type DocsDesignerTemplateElement } from '../element/element.js'
import type { DocsDesignerHandle } from '../element/handle.js'
import { createRulerImpl, registerRuler, type RulerTextOptions } from '../element/ruler-hook.js'
import { createToolbarImpl, registerToolbar } from '../element/toolbar-hook.js'
import { createRuler } from '../ruler/index.js'
import { createToolbar, type ToolbarOptions } from '../toolbar/index.js'

/** `toRaw` that keeps `undefined`: the library must get the plain objects, never Vue's reactive proxies. */
const raw = <T>(value: T): T => (typeof value === 'object' && value !== null ? toRaw(value) : value)

/**
 * The props and event listeners of the component. Written by hand: types generated from `defineComponent` only work with the Vue version
 * that built them, and this library supports every Vue from 3.3 on.
 */
export interface DocsDesignerProps {
  /** Controlled document (`v-model:value`). Echoing the `change` event back never moves the caret. */
  value?: DocumentJson | null
  /** Layout overrides (paper, margins, line height). Applied whenever their content changes. */
  layout?: Partial<PageLayout>
  /** Default true. */
  editable?: boolean
  /** Default false (like a word processor, numbers are opt-in). */
  showPageNumbers?: boolean
  /** The browser's own spell checking in the page. Default false. */
  spellcheck?: boolean
  /** Printing outputs only the pages of the editor. Default true. Changing it rebuilds the editor from its content. */
  printOnly?: boolean
  /** Whether tables that ask for it draw their header row again on every page they continue on. Default true. Changing it rebuilds the editor. */
  repeatTableHeaders?: boolean
  /** Whether the page setup (paper size, margins, line spacing) from the toolbar and the ruler can be undone with Ctrl+Z. Default true. Changing it rebuilds the editor. */
  layoutHistory?: boolean
  /** Whether marks the editor does not have (a `link` from another system) stay on their text and are saved again unchanged. Default true. Changing it rebuilds the editor. */
  keepUnknownMarks?: boolean
  /** Whether the keys of the document JSON next to `version`, `layout` and `content` (a title, an id) are kept and given back by `getValue()` and `onChange`. Default true. Changing it rebuilds the editor. */
  keepExtraKeys?: boolean
  shrinkIndent?: boolean
  /** The text leaves room for the page number at the foot of the page (default true; see `DocumentEditorOptions.pageNumberReserve`). */
  pageNumberReserve?: boolean
  /** Only what an edit changed is measured and drawn again (default true; see `DocumentEditorOptions.incrementalLayout`). */
  incrementalLayout?: boolean
  /** The header and footer of the pages (default true; `false` switches the feature off and the stored `headerFooter` passes through). Changing it rebuilds the editor. */
  headerFooter?: boolean
  /** Where the header and footer are drawn (see `HeaderFooterOptions`). Changing it rebuilds the editor. */
  headerFooterOptions?: HeaderFooterOptions
  /** Thai input sequence check: `'strict'` (default), `'basic'`, `false`, or `{ mode, typing, paste }`. Changing it rebuilds the editor. */
  thaiInputCheck?: boolean | ThaiInputMode | Partial<ThaiInputCheckOptions>
  /** `'tab'` (default, like Word) or `'focus'`. Changing it rebuilds the editor. */
  tabKey?: TabKeyMode
  /** A line taller than the content area of a page: `'clip'` (default) limits it and cuts off what lies beyond the paper, `'visible'` keeps its full height. Changing it rebuilds the editor. */
  tallLineOverflow?: 'clip' | 'visible'
  /** Accessible name of the page for screen readers. Changing it rebuilds the editor. */
  editorLabel?: string
  /** Extra Tiptap extensions. Read when the component is mounted only. */
  extensions?: AnyExtension[]
  /** `true` for the default toolbar, or an object of `ToolbarOptions`. The object is read when the toolbar is switched on. */
  toolbar?: boolean | Omit<ToolbarOptions, 'element' | 'editor' | 'onModeChange'>
  /** The margin rulers, shown while the document is editable. Default false. */
  ruler?: boolean
  /** `'cm'` (default), `'mm'`, `'in'` or `'pt'`. */
  rulerUnit?: RulerUnit
  /** `'both'` (default), `'top'` or `'side'`. */
  rulerParts?: RulerParts
  /** The paragraph indent markers of the top ruler. Default true. */
  rulerIndent?: boolean
  /** Your own texts and indent behaviour for the rulers. */
  rulerOptions?: RulerTextOptions
  onChange?: (value: DocumentJson) => void
  'onUpdate:value'?: (value: DocumentJson) => void
  onLayoutChange?: (layout: PageLayout) => void
  /** The header and footer changed with `ref.setHeaderFooter` or a new value (`null`: none). */
  onHeaderFooterChange?: (headerFooter: HeaderFooterJson | null) => void
  onPagesChange?: (pageCount: number) => void
  onReady?: () => void
  /** The user pressed the view / edit switch of the toolbar; the component has already applied the mode. */
  onModeChange?: (mode: DocsDesignerMode) => void
  /** A value or layout could not be used as given. Without a listener the report goes to `console.warn`. */
  onInvalidData?: (report: InvalidDataReport) => void
}

const component = defineComponent({
  name: 'DocsDesigner',
  props: {
    value: { type: Object as PropType<DocumentJson | null>, default: undefined },
    layout: { type: Object as PropType<Partial<PageLayout>>, default: undefined },
    editable: { type: Boolean, default: true },
    showPageNumbers: { type: Boolean, default: false },
    spellcheck: { type: Boolean, default: undefined },
    printOnly: { type: Boolean, default: true },
    repeatTableHeaders: { type: Boolean, default: true },
    layoutHistory: { type: Boolean, default: true },
    keepUnknownMarks: { type: Boolean, default: true },
    keepExtraKeys: { type: Boolean, default: true },
    shrinkIndent: { type: Boolean, default: true },
    pageNumberReserve: { type: Boolean, default: true },
    incrementalLayout: { type: Boolean, default: true },
    headerFooter: { type: Boolean, default: true },
    headerFooterOptions: { type: Object as PropType<HeaderFooterOptions>, default: undefined },
    thaiInputCheck: { type: [Boolean, String, Object] as PropType<boolean | ThaiInputMode | Partial<ThaiInputCheckOptions>>, default: 'strict' },
    tabKey: { type: String as PropType<TabKeyMode>, default: 'tab' },
    tallLineOverflow: { type: String as PropType<'clip' | 'visible'>, default: 'clip' },
    editorLabel: { type: String, default: undefined },
    extensions: { type: Array as PropType<AnyExtension[]>, default: undefined },
    toolbar: {
      type: [Boolean, Object] as PropType<boolean | Omit<ToolbarOptions, 'element' | 'editor' | 'onModeChange'>>,
      default: false,
    },
    ruler: { type: Boolean, default: false },
    rulerUnit: { type: String as PropType<RulerUnit>, default: 'cm' },
    rulerParts: { type: String as PropType<RulerParts>, default: 'both' },
    rulerIndent: { type: Boolean, default: true },
    rulerOptions: { type: Object as PropType<RulerTextOptions>, default: undefined },
  },
  emits: {
    change: (value: DocumentJson) => value !== undefined,
    'update:value': (value: DocumentJson) => value !== undefined,
    layoutChange: (layout: PageLayout) => layout !== undefined,
    headerFooterChange: (headerFooter: HeaderFooterJson | null) => headerFooter !== undefined,
    pagesChange: (pageCount: number) => pageCount !== undefined,
    ready: () => true,
    modeChange: (mode: DocsDesignerMode) => mode !== undefined,
    invalidData: (report: InvalidDataReport) => report !== undefined,
  },
  setup(props, { emit, expose }) {
    const host = shallowRef<HTMLElement | null>(null)
    const instance = getCurrentInstance()
    let element: DocsDesignerTemplateElement | null = null
    /** The last document this component emitted: a parent writes it straight back through `v-model:value`. */
    let emitted: DocumentJson | null = null

    const current = (): DocsDesignerTemplateElement => {
      if (!element) throw new Error('DocsDesigner: the component is not mounted yet')
      return element
    }

    /** Puts the `layout` prop on the editor, unless the editor already has every value of it. */
    const applyLayout = (): void => {
      const patch = raw(props.layout)
      if (!element || !patch) return
      if (isSubsetOf(patch as Record<string, unknown>, element.getLayout() as unknown as Record<string, unknown>)) return
      element.setLayout(patch)
    }

    const toolbarOptions = (): DocsDesignerTemplateElement['toolbarOptions'] =>
      typeof props.toolbar === 'object' ? { ...raw(props.toolbar) } : null

    onMounted(() => {
      // Only in the browser: the server renders the empty box, the editor is created here.
      defineDocsDesignerTemplate()
      if (!createRulerImpl) registerRuler(createRuler)
      if (!createToolbarImpl) registerToolbar(createToolbar)
      const el = document.createElement(DEFAULT_TAG_NAME)

      // The element's events bubble: take only the ones it dispatched itself.
      const on = <T>(type: string, handle: (detail: T, event: Event) => void): void => {
        el.addEventListener(type, (event: Event) => {
          if (event.target === el) handle((event as CustomEvent<T>).detail, event)
        })
      }
      on<DocumentJson>('change', (value) => {
        emitted = value
        emit('change', value)
        emit('update:value', value)
      })
      on<PageLayout>('layoutchange', (layout) => emit('layoutChange', layout))
      on<HeaderFooterJson | null>('headerfooterchange', (headerFooter) => emit('headerFooterChange', headerFooter))
      on<number>('pageschange', (count) => emit('pagesChange', count))
      on<undefined>('ready', () => emit('ready'))
      on<DocsDesignerMode>('modechange', (mode) => emit('modeChange', mode))
      on<InvalidDataReport>('invaliddata', (report, event) => {
        if (instance?.vnode.props?.onInvalidData) event.preventDefault()
        emit('invalidData', report)
      })

      // Everything is set before the element is connected, so the editor is created once, with all of it.
      el.editable = props.editable
      el.showPageNumbers = props.showPageNumbers
      el.spellCheck = props.spellcheck ?? false
      el.printOnly = props.printOnly
      el.repeatTableHeaders = props.repeatTableHeaders
      el.layoutHistory = props.layoutHistory
      el.keepUnknownMarks = props.keepUnknownMarks
      el.keepExtraKeys = props.keepExtraKeys
      el.shrinkIndent = props.shrinkIndent
      el.pageNumberReserve = props.pageNumberReserve
      el.incrementalLayout = props.incrementalLayout
      el.headerFooter = props.headerFooter
      el.headerFooterOptions = raw(props.headerFooterOptions)
      el.thaiInputCheck = raw(props.thaiInputCheck)
      el.tabKey = props.tabKey
      el.tallLineOverflow = props.tallLineOverflow
      el.editorLabel = props.editorLabel
      el.extensions = raw(props.extensions)
      el.rulerUnit = props.rulerUnit
      el.rulerParts = props.rulerParts
      el.rulerIndent = props.rulerIndent
      el.rulerOptions = raw(props.rulerOptions) ?? null
      el.ruler = props.ruler
      el.toolbarOptions = toolbarOptions()
      el.toolbar = Boolean(props.toolbar)
      if (props.value) el.value = raw(props.value)
      if (props.layout) el.layout = raw(props.layout)
      element = el
      host.value?.appendChild(el)
    })

    onBeforeUnmount(() => {
      // Disconnecting destroys the editor; the element keeps the document, so `getValue()` still answers.
      element?.remove()
    })

    watch(
      () => props.value,
      (value) => {
        if (!element || !value || raw(value) === emitted) return
        try {
          element.value = raw(value)
        } catch (error) {
          // Already reported through `invalidData`; a watcher must not take the host's app down.
          if ((error as Error).name !== 'InvalidDataError') throw error
          return
        }
        applyLayout()
      },
    )
    // Objects are watched by content: one written inline in a template is new on every render.
    watch(() => JSON.stringify(props.layout), applyLayout)
    watch(
      () => JSON.stringify(props.thaiInputCheck),
      () => element && (element.thaiInputCheck = raw(props.thaiInputCheck)),
    )
    watch(
      () => JSON.stringify(props.rulerOptions),
      () => element && (element.rulerOptions = raw(props.rulerOptions) ?? null),
    )
    watch(
      () => Boolean(props.toolbar),
      (on) => {
        if (!element) return
        element.toolbarOptions = toolbarOptions()
        element.toolbar = on
      },
    )
    watch(() => props.editable, (value) => element && (element.editable = value))
    watch(() => props.showPageNumbers, (value) => element && (element.showPageNumbers = value))
    watch(() => props.spellcheck, (value) => element && value !== undefined && (element.spellCheck = value))
    watch(() => props.printOnly, (value) => element && (element.printOnly = value))
    watch(() => props.repeatTableHeaders, (value) => element && (element.repeatTableHeaders = value))
    watch(() => props.layoutHistory, (value) => element && (element.layoutHistory = value))
    watch(() => props.keepUnknownMarks, (value) => element && (element.keepUnknownMarks = value))
    watch(() => props.keepExtraKeys, (value) => element && (element.keepExtraKeys = value))
    watch(() => props.shrinkIndent, (value) => element && (element.shrinkIndent = value))
    watch(() => props.pageNumberReserve, (value) => element && (element.pageNumberReserve = value))
    watch(() => props.incrementalLayout, (value) => element && (element.incrementalLayout = value))
    watch(() => props.headerFooter, (value) => element && (element.headerFooter = value))
    watch(() => props.headerFooterOptions, (value) => element && (element.headerFooterOptions = raw(value)), { deep: true })
    watch(() => props.tabKey, (value) => element && (element.tabKey = value))
    watch(() => props.tallLineOverflow, (value) => element && (element.tallLineOverflow = value))
    watch(() => props.editorLabel, (value) => element && (element.editorLabel = value))
    watch(() => props.ruler, (value) => element && (element.ruler = value))
    watch(() => props.rulerUnit, (value) => element && (element.rulerUnit = value))
    watch(() => props.rulerParts, (value) => element && (element.rulerParts = value))
    watch(() => props.rulerIndent, (value) => element && (element.rulerIndent = value))

    const handle: DocsDesignerHandle = {
      getValue: () => current().getValue(),
      setValue: (value) => current().setValue(value),
      getLayout: () => current().getLayout(),
      setLayout: (patch, options) => current().setLayout(patch, options),
      getPageCount: () => current().getPageCount(),
      relayout: () => current().relayout(),
      getHeaderFooter: () => current().getHeaderFooter(),
      setHeaderFooter: (value, options) => current().setHeaderFooter(value, options),
      editHeaderFooter: (kind, options) => current().editHeaderFooter(kind, options),
      closeHeaderFooter: () => current().closeHeaderFooter(),
      getHeaderFooterEditing: () => current().getHeaderFooterEditing(),
      getParagraphIndent: () => current().getParagraphIndent(),
      setParagraphIndent: (indent) => current().setParagraphIndent(indent),
      getSpellcheck: () => current().getSpellcheck(),
      setSpellcheck: (on) => current().setSpellcheck(on),
      getShowPageNumbers: () => current().getShowPageNumbers(),
      setShowPageNumbers: (show) => current().setShowPageNumbers(show),
      setEditable: (editable) => {
        current().editable = editable
      },
      focus: () => current().focus(),
      get tiptap() {
        return element?.editor?.tiptap ?? null
      },
      get editor() {
        return element?.editor ?? null
      },
    }
    // `expose` copies the values of an object; the getters must stay live.
    expose(handle as unknown as Record<string, unknown>)

    return () => h('div', { ref: host, 'data-ddt-vue': '' })
  },
})

export const DocsDesigner = component as unknown as DefineComponent<DocsDesignerProps>

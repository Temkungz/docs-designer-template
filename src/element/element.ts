import type { AnyExtension } from '@tiptap/core'
import { createDocumentEditor, warnInvalidData, type DocumentEditor, type HeaderFooterEditing, type SetHeaderFooterOptions, type SetLayoutOptions, type TabKeyMode, type ThaiInputCheckOptions } from '../core/index.js'
import { invalidDataIssue, invalidDataReport } from '../spec/invalid-data.js'
import { DOCUMENT_VERSION, mergeLayoutPatch, normalizeLayout, type HeaderFooterJson, type HeaderFooterOptions, normalizeRulerParts, normalizeRulerUnit, type DocumentJson, type InvalidDataReport, type PageLayout, type ParagraphIndentMm, type RulerParts, type RulerUnit, type ThaiInputMode } from '../spec/index.js'
import { keepCaretClear } from './caret-clear.js'
import { deepEqual } from './deep-equal.js'
import { createSideRuler, sideRulerCss, type SideRuler } from './side-ruler.js'
import { createIndentRuler } from './indent-ruler.js'
import { createRulerImpl, onRulerRegistered, type RulerHookInstance, type RulerTextOptions } from './ruler-hook.js'
import { createToolbarImpl, onToolbarRegistered, type ElementToolbarOptions, type ToolbarHookInstance } from './toolbar-hook.js'

export type DocsDesignerMode = 'edit' | 'view'

export interface DocsDesignerEventMap {
  /** `detail` is the whole document, the same object `getValue()` returns. */
  change: CustomEvent<DocumentJson>
  layoutchange: CustomEvent<PageLayout>
  /** The header and footer were changed with `setHeaderFooter` or by a new value. `detail` is the new header and footer (`null`: none). */
  headerfooterchange: CustomEvent<HeaderFooterJson | null>
  /** The user pressed the view / edit switch of the toolbar; the element has already applied the mode. */
  modechange: CustomEvent<DocsDesignerMode>
  pageschange: CustomEvent<number>
  ready: CustomEvent<undefined>
  /** A value, a layout or an attribute could not be used as given. `preventDefault()` stops the console warning. */
  invaliddata: CustomEvent<InvalidDataReport>
}

export const DEFAULT_TAG_NAME = 'docs-designer-template'

/**
 * Importing this module in Node (SSR) must not throw, so `HTMLElement` is only touched when it exists.
 * The fallback class is never instantiated: `customElements` does not exist where `HTMLElement` does not.
 */
const BaseElement: typeof HTMLElement = (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) as typeof HTMLElement

const emptyValue = (layout?: Partial<PageLayout>): DocumentJson => ({
  version: DOCUMENT_VERSION,
  layout: normalizeLayout(layout),
  content: { type: 'doc', content: [{ type: 'paragraph' }] },
})

const isFalse = (attr: string | null): boolean => attr !== null && attr.trim().toLowerCase() === 'false'

/**
 * `<docs-designer-template>`: a Word-like paged editor (A4 by default) as a Web Component.
 *
 * Light DOM on purpose (no Shadow DOM): print CSS, page breaks and web fonts must reach the editor.
 * Attributes: `value` (JSON string), `layout` (JSON string), `mode` (`edit` | `view`), `editable` (`"false"` = view),
 * `show-page-numbers` (boolean, off by default; shows `n / N` at the foot of every page),
 * `spell-check` (boolean, off by default; the browser's own spell checking and auto-correct in the page),
 * `print-only` (on by default; `print-only="false"` prints the whole host page instead of only the pages of the editor), `ruler` (boolean), `ruler-unit` (`cm` (default) | `mm` | `in` | `pt`), `ruler-parts` (`both` (default) | `top` | `side`: which rulers `ruler` shows), `ruler-indent` (on by default; `ruler-indent="false"` hides the paragraph indent markers of the top ruler), `toolbar` (boolean),
 * `thai-input-check` (`strict` (default) | `basic` | `off`: refuses repeated or stacked Thai tone marks and vowels, see docs/THAI-INPUT.md),
 * `tab-key` (`tab` (default, like Word) | `focus`: what the Tab key does; Escape then Tab always leaves the editor),
 * `tall-line-overflow` (`clip` (default, like Word) | `visible`: what happens to a line taller than the content area of a page, such as 400 pt on A5),
 * `header-footer` (on by default; `header-footer="false"` switches the header and footer of the pages off: nothing is drawn, no room is kept, and the `headerFooter` key of the document passes through),
 * `page-number-reserve` (on by default; `page-number-reserve="false"` lets the text run to the bottom margin as set even when the page number would lie over it),
 * `shrink-indent` (on by default; `shrink-indent="false"` draws a paragraph indent as stored even when it is larger than the text area of a narrow page),
 * `keep-extra-keys` (on by default; `keep-extra-keys="false"` writes only `version`, `layout` and `content` and drops the other keys of the document JSON),
 * `keep-unknown-marks` (on by default; `keep-unknown-marks="false"` removes marks the editor does not have on load and reports them),
 * `layout-history` (on by default; `layout-history="false"` keeps page setup out of the undo history),
 * `repeat-table-headers` (on by default; `repeat-table-headers="false"` never draws a table's header row again on the next page, whatever the table says),
 * `editor-label` (the accessible name of the page for screen readers, default `Document editor`).
 * `ruler` and `toolbar` need their implementation to be registered (`registerRuler`, `registerToolbar`); the standalone file does it.
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DocsDesignerTemplateElement {
  // Typed `detail` for the custom events (declaration merging: no runtime code).
  addEventListener<K extends keyof DocsDesignerEventMap>(
    type: K,
    listener: (this: DocsDesignerTemplateElement, ev: DocsDesignerEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void
  removeEventListener<K extends keyof DocsDesignerEventMap>(
    type: K,
    listener: (this: DocsDesignerTemplateElement, ev: DocsDesignerEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DocsDesignerTemplateElement extends BaseElement {
  static get observedAttributes(): string[] {
    return ['value', 'layout', 'mode', 'editable', 'show-page-numbers', 'spell-check', 'print-only', 'ruler', 'toolbar', 'thai-input-check', 'tab-key', 'tall-line-overflow', 'repeat-table-headers', 'layout-history', 'keep-unknown-marks', 'keep-extra-keys', 'shrink-indent', 'page-number-reserve', 'incremental-layout', 'header-footer', 'editor-label', 'ruler-unit', 'ruler-parts', 'ruler-indent']
  }

  private _editor: DocumentEditor | null = null
  private _rulerHost: HTMLElement | null = null
  private _stopRulerWatch: (() => void) | null = null
  private _ruler: RulerHookInstance | null = null
  private _sideRuler: SideRuler | null = null
  /** The page (0-based) the side ruler stood on; kept while the ruler is switched off so it returns there. */
  private _sidePage = 0
  private _body: HTMLElement | null = null
  private _toolbarHost: HTMLElement | null = null
  private _stopToolbarWatch: (() => void) | null = null
  private _toolbar: ToolbarHookInstance | null = null
  /** Value to start from when there is no editor (not connected yet, or disconnected). */
  private _pendingValue: DocumentJson | null = null
  private _pendingLayout: Partial<PageLayout> | undefined
  private _editable = true
  private _showPageNumbers = false
  private _spellcheck = false
  private _printOnly = true
  private _repeatTableHeaders = true
  private _layoutHistory = true
  private _keepUnknownMarks = true
  private _keepExtraKeys = true
  private _shrinkIndent = true
  private _pageNumberReserve = true
  private _incrementalLayout = true
  private _headerFooter = true
  private _headerFooterOptions: HeaderFooterOptions | null = null
  private _thaiInputCheck: false | ThaiInputMode | Partial<ThaiInputCheckOptions> = 'strict'
  private _extensions: AnyExtension[] | null = null
  private _tabKey: TabKeyMode = 'tab'
  private _tallLineOverflow: 'clip' | 'visible' = 'clip'
  private _editorLabel: string | null = null
  private _wantRuler = false
  private _rulerUnit: RulerUnit = 'cm'
  private _rulerParts: RulerParts = 'both'
  private _rulerIndent = true
  private _rulerOptions: RulerTextOptions | null = null
  private _wantToolbar = false
  private _toolbarOptions: ElementToolbarOptions | null = null
  private _pages = 1
  private _lastPagesEvent = -1
  private _connected = false

  // ---- properties -------------------------------------------------------------------------------------------

  get value(): DocumentJson | null {
    return this._editor ? this._editor.getValue() : this._pendingValue
  }
  set value(next: DocumentJson | null) {
    if (this._editor) {
      // Frameworks often write the value they just received from `change` straight back: ignore a no-op so the caret stays.
      if (next && deepEqual(next, this._editor.getValue())) return
      this._editor.setValue(next ?? emptyValue(this._editor.getLayout()))
      this._sidePage = 0
      this._sideRuler?.reset()
      this._syncRuler()
      this._toolbar?.update()
    } else {
      // An explicit layout (property or attribute) set before the editor exists still wins over the document's own.
      this._pendingValue = next ?? null
    }
  }

  get layout(): PageLayout {
    return this.getLayout()
  }
  set layout(patch: Partial<PageLayout> | null | undefined) {
    if (patch) this.setLayout(patch)
  }

  get mode(): DocsDesignerMode {
    return this._editable ? 'edit' : 'view'
  }
  set mode(next: DocsDesignerMode) {
    this._setEditable(next !== 'view')
  }

  get editable(): boolean {
    return this._editable
  }
  set editable(next: boolean) {
    this._setEditable(Boolean(next))
  }

  /** The browser's own spell checking in the page (attribute `spell-check`, off by default; the name avoids the native `spellcheck` attribute). */
  get spellCheck(): boolean {
    return this._spellcheck
  }
  set spellCheck(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._spellcheck) return
    this._syncSpellcheck(flag)
    this._editor?.setSpellcheck(flag)
  }

  get showPageNumbers(): boolean {
    return this._showPageNumbers
  }
  set showPageNumbers(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._showPageNumbers) return
    this._syncPageNumbers(flag)
    this._editor?.setShowPageNumbers(flag)
  }

  /** Print only the pages of this editor, not the rest of the host page. Default true. Changing it rebuilds the editor from its content. */
  get printOnly(): boolean {
    return this._printOnly
  }
  set printOnly(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._printOnly) return
    this._printOnly = flag
    this._rebuildEditor()
  }

  /**
   * Whether a table that has "repeat header row" on draws its header row again on every page it continues on (attribute
   * `repeat-table-headers`, default on; `repeat-table-headers="false"` lays every table out as one run). Changing it rebuilds the editor from its content.
   */
  get repeatTableHeaders(): boolean {
    return this._repeatTableHeaders
  }
  set repeatTableHeaders(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._repeatTableHeaders) return
    this._repeatTableHeaders = flag
    this._rebuildEditor()
  }

  /**
   * Whether the page setup (paper size, margins, line spacing) made from the toolbar or the ruler is one step of the undo history, so that
   * Ctrl+Z puts it back (attribute `layout-history`, default on; `layout-history="false"` keeps the layout out of the history).
   * Changing it rebuilds the editor from its content.
   */
  get layoutHistory(): boolean {
    return this._layoutHistory
  }
  set layoutHistory(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._layoutHistory) return
    this._layoutHistory = flag
    this._rebuildEditor()
  }

  /**
   * Whether a mark the editor does not have (a `link` from another system) stays on its text and is saved again unchanged (attribute
   * `keep-unknown-marks`, default on). `keep-unknown-marks="false"` removes such marks on load and reports them (`unknown-mark`).
   * Changing it rebuilds the editor from its content.
   */
  get keepUnknownMarks(): boolean {
    return this._keepUnknownMarks
  }
  set keepUnknownMarks(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._keepUnknownMarks) return
    this._keepUnknownMarks = flag
    this._rebuildEditor()
  }

  /**
   * Whether the keys of the document JSON next to `version`, `layout` and `content` (a title, an id, your own data) are kept and given
   * back by `getValue()` and the `change` event (attribute `keep-extra-keys`, default on). `keep-extra-keys="false"` writes only those
   * three. Changing it rebuilds the editor from its content.
   */
  get keepExtraKeys(): boolean {
    return this._keepExtraKeys
  }
  set keepExtraKeys(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._keepExtraKeys) return
    this._keepExtraKeys = flag
    this._rebuildEditor()
  }

  /**
   * Whether a paragraph indent larger than the text area of the page is drawn no further than the text area allows (attribute
   * `shrink-indent`, default on), so a 100 mm indent does not break the text when the paper is made narrow. Only the drawing changes,
   * the stored indent stays. `shrink-indent="false"` draws the stored value as it is. Changing it rebuilds the editor from its content.
   */
  get shrinkIndent(): boolean {
    return this._shrinkIndent
  }
  set shrinkIndent(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._shrinkIndent) return
    this._shrinkIndent = flag
    this._rebuildEditor()
  }

  /**
   * Whether the text leaves room for the page number at the foot of a page (attribute `page-number-reserve`, default on): with a bottom margin so
   * small that the number would lie over the last lines, the pages break a little earlier, on screen and in print. The margins as set and the
   * saved layout stay. `page-number-reserve="false"` lets the text run to the bottom margin. Changing it rebuilds the editor from its content.
   */
  get pageNumberReserve(): boolean {
    return this._pageNumberReserve
  }
  set pageNumberReserve(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._pageNumberReserve) return
    this._pageNumberReserve = flag
    this._rebuildEditor()
  }

  /**
   * Whether only what an edit changed is measured and drawn again (attribute `incremental-layout`, default on), so typing does not get slower as
   * the document gets longer. The pages break where they would if everything were measured again. `incremental-layout="false"` measures every
   * page after every edit. Changing it rebuilds the editor from its content.
   */
  get incrementalLayout(): boolean {
    return this._incrementalLayout
  }
  set incrementalLayout(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._incrementalLayout) return
    this._incrementalLayout = flag
    this._rebuildEditor()
  }

  /**
   * Whether the header and footer of the pages are drawn (attribute `header-footer`, default on): the text of a header and a footer on every page, and the
   * text of the page kept clear of them. `header-footer="false"` switches it off; the `headerFooter` key of the document then passes through unchanged.
   * Changing it rebuilds the editor from its content.
   */
  get headerFooter(): boolean {
    return this._headerFooter
  }
  set headerFooter(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._headerFooter) return
    this._headerFooter = flag
    this._rebuildEditor()
  }

  /** Where the header and footer are drawn (`HeaderFooterOptions`: the footer's least distance from the bottom edge, the gap to the text). Property only. Changing it rebuilds the editor from its content. */
  get headerFooterOptions(): HeaderFooterOptions | null {
    return this._headerFooterOptions
  }
  set headerFooterOptions(next: HeaderFooterOptions | null | undefined) {
    const value = next ?? null
    if (deepEqual(value, this._headerFooterOptions)) return
    this._headerFooterOptions = value
    this._rebuildEditor()
  }

  /** What the Tab key does: `'tab'` (default) inserts a tab stop, `'focus'` moves the focus out. Changing it rebuilds the editor from its content. */
  get tabKey(): TabKeyMode {
    return this._tabKey
  }
  set tabKey(next: TabKeyMode | null | undefined) {
    const mode: TabKeyMode = next === 'focus' ? 'focus' : 'tab'
    if (mode === this._tabKey) return
    this._tabKey = mode
    this._rebuildEditor()
  }

  /**
   * What happens to a line taller than the content area of a page (attribute `tall-line-overflow`): `'clip'` (default) limits it to the
   * content area, so the text after it starts on the next page, and cuts off what its glyphs draw beyond the paper; `'visible'` keeps
   * the full height of the line. Changing it rebuilds the editor from its content.
   */
  get tallLineOverflow(): 'clip' | 'visible' {
    return this._tallLineOverflow
  }
  set tallLineOverflow(next: 'clip' | 'visible' | null | undefined) {
    const mode = next === 'visible' ? 'visible' : 'clip'
    if (mode === this._tallLineOverflow) return
    this._tallLineOverflow = mode
    this._rebuildEditor()
  }

  /** Accessible name of the page (attribute `editor-label`); `null` = the default. Changing it rebuilds the editor from its content. */
  get editorLabel(): string | null {
    return this._editorLabel
  }
  set editorLabel(next: string | null | undefined) {
    const label = next ?? null
    if (label === this._editorLabel) return
    this._editorLabel = label
    this._rebuildEditor()
  }

  /**
   * The Thai input sequence check: `'strict'` (default), `'basic'` or `false` (off). It also takes `true` (the default) or an object
   * (`{ mode, typing, paste }`, JavaScript property only); reading it gives the mode. Changing it rebuilds the editor from its content.
   */
  get thaiInputCheck(): false | ThaiInputMode {
    const check = this._thaiInputCheck
    return typeof check === 'object' ? (check.mode ?? 'strict') : check
  }
  set thaiInputCheck(next: boolean | ThaiInputMode | Partial<ThaiInputCheckOptions> | null | undefined) {
    // `false` is the only value that switches the check off; true / null / undefined fall back to the default ('strict'),
    // the same as removing the attribute.
    const check =
      typeof next === 'object' && next !== null
        ? { ...next, mode: next.mode === 'basic' ? ('basic' as const) : ('strict' as const) }
        : next === false
          ? false
          : next === 'basic'
            ? 'basic'
            : 'strict'
    if (deepEqual(check, this._thaiInputCheck)) return
    this._thaiInputCheck = check
    this._rebuildEditor()
  }

  /**
   * Extra Tiptap extensions (JavaScript property only). They are read when the editor is created: set it before the element is connected,
   * or the editor is rebuilt from its content.
   */
  get extensions(): AnyExtension[] | null {
    return this._extensions
  }
  set extensions(next: AnyExtension[] | null | undefined) {
    const list = next ?? null
    if (list === this._extensions) return
    this._extensions = list
    this._rebuildEditor()
  }

  /** The scale of the ruler: `'cm'` (default), `'mm'`, `'in'` or `'pt'`. Zero stands at the margin. */
  get rulerUnit(): RulerUnit {
    return this._rulerUnit
  }
  set rulerUnit(next: RulerUnit | null | undefined) {
    const unit = normalizeRulerUnit(next)
    if (unit === this._rulerUnit) return
    this._rulerUnit = unit
    // The ruler is built for one unit: draw it again.
    this._sideRuler?.destroy()
    this._sideRuler = null
    this._ruler?.destroy()
    this._ruler = null
    this._syncRuler()
  }

  /** Which rulers `ruler` shows: `'both'` (default), `'top'` (only the one above the page) or `'side'` (only the one beside the page). */
  get rulerParts(): RulerParts {
    return this._rulerParts
  }
  set rulerParts(next: RulerParts | null | undefined) {
    const parts = normalizeRulerParts(next)
    if (parts === this._rulerParts) return
    this._rulerParts = parts
    this._syncRuler()
  }

  /**
   * Whether the ruler above the page has the two paragraph indent markers: the top one moves the first line, the bottom one moves the
   * whole paragraph (drag the top one left of the bottom one for a hanging indent). On by default.
   * They show the indent of the paragraph the caret is in; moving one changes that paragraph.
   */
  get rulerIndent(): boolean {
    return this._rulerIndent
  }
  set rulerIndent(next: boolean) {
    const flag = Boolean(next)
    if (flag === this._rulerIndent) return
    this._rulerIndent = flag
    // The markers are part of the ruler's DOM: draw the ruler again.
    this._ruler?.destroy()
    this._ruler = null
    this._syncRuler()
  }

  /**
   * Your own texts and indent behaviour for the rulers (JavaScript property only): `labels` (margin handles) and `indentLabels` (indent
   * markers) are the hover tooltips and the accessible names; `indentGuide` (dashed line while dragging), `indentValueInput` (click a
   * marker to type the distance) and `formatIndentValue` (the text of a distance) change the markers. Setting it draws the rulers again.
   */
  get rulerOptions(): RulerTextOptions | null {
    return this._rulerOptions
  }
  set rulerOptions(next: RulerTextOptions | null) {
    this._rulerOptions = next && typeof next === 'object' ? next : null
    this._sideRuler?.destroy()
    this._sideRuler = null
    this._ruler?.destroy()
    this._ruler = null
    this._syncRuler()
  }

  /** Reflects the boolean attribute `ruler`. Has an effect only when a ruler implementation was registered. */
  get ruler(): boolean {
    return this._wantRuler
  }
  set ruler(next: boolean) {
    this._wantRuler = Boolean(next)
    if (this.hasAttribute('ruler') !== this._wantRuler) this.toggleAttribute('ruler', this._wantRuler)
    this._syncRuler()
  }

  /** Reflects the boolean attribute `toolbar`. Has an effect only when a toolbar implementation was registered. */
  get toolbar(): boolean {
    return this._wantToolbar
  }
  set toolbar(next: boolean) {
    this._wantToolbar = Boolean(next)
    if (this.hasAttribute('toolbar') !== this._wantToolbar) this.toggleAttribute('toolbar', this._wantToolbar)
    this._syncToolbar()
  }

  /**
   * Options for the built-in toolbar (JavaScript property only, since fonts, icons and buttons are objects): `items`, `fonts`,
   * `icons`, `labels`, `fontSizes`, `marginPresets` ... See `ToolbarOptions` (exported from `docs-designer-template`). Setting it
   * rebuilds the toolbar.
   */
  get toolbarOptions(): ElementToolbarOptions | null {
    return this._toolbarOptions
  }
  set toolbarOptions(next: ElementToolbarOptions | null) {
    this._toolbarOptions = next && typeof next === 'object' ? next : null
    this._toolbar?.destroy()
    this._toolbar = null
    this._syncToolbar()
  }

  /** The underlying editor, or `null` while the element is not connected. */
  get editor(): DocumentEditor | null {
    return this._editor
  }

  // ---- methods ----------------------------------------------------------------------------------------------

  getValue(): DocumentJson {
    return this._editor ? this._editor.getValue() : (this._pendingValue ?? emptyValue(this._pendingLayout))
  }

  setValue(value: DocumentJson | null): void {
    this.value = value
  }

  getLayout(): PageLayout {
    if (this._editor) return this._editor.getLayout()
    return normalizeLayout(mergeLayoutPatch(this._pendingValue?.layout ?? {}, this._pendingLayout ?? {}))
  }

  setLayout(patch: Partial<PageLayout>, options?: SetLayoutOptions): void {
    if (this._editor) {
      this._editor.setLayout(patch, options)
      this._syncRuler()
      return
    }
    // Keep only what the caller set: filling in defaults here would later override the margins of a `value`
    // attribute that happens to be applied after the `layout` attribute.
    this._pendingLayout = mergeLayoutPatch(this._pendingLayout ?? {}, patch)
  }

  /** Measures every page again and draws the page breaks anew (see `DocumentEditor.relayout`). Does nothing before the editor exists. */
  relayout(): void {
    this._editor?.relayout()
  }

  getPageCount(): number {
    return this._editor ? this._editor.getPageCount() : this._pages
  }

  /** The indent (mm) of the paragraph the caret is in, or `null` (no editor yet, or the caret is not in a paragraph or heading). */
  getParagraphIndent(): ParagraphIndentMm | null {
    return this._editor?.getParagraphIndent() ?? null
  }

  /** Sets that indent on every paragraph and heading in the selection. Does nothing while there is no editor. */
  setParagraphIndent(indent: ParagraphIndentMm): void {
    this._editor?.setParagraphIndent(indent)
  }

  getSpellcheck(): boolean {
    return this._spellcheck
  }

  setSpellcheck(on: boolean): void {
    this.spellCheck = on
  }

  getShowPageNumbers(): boolean {
    return this._showPageNumbers
  }

  /** Opens the header or the footer for typing on a page (`page` counts from 1; default: the page of the caret). Nothing happens while the feature is off or the editor is read-only. */
  editHeaderFooter(kind: 'header' | 'footer', options?: { page?: number }): void {
    this._editor?.editHeaderFooter(kind, options)
  }

  /** Leaves the header or footer that is open (the Esc key does the same). */
  closeHeaderFooter(): void {
    this._editor?.closeHeaderFooter()
  }

  /** Which header or footer is open (`page` counts from 0), or `null`. */
  getHeaderFooterEditing(): HeaderFooterEditing | null {
    return this._editor?.getHeaderFooterEditing() ?? null
  }

  /** The header and footer of the document (a copy), or `null` when it has none or the feature is off. */
  getHeaderFooter(): HeaderFooterJson | null {
    return this._editor ? this._editor.getHeaderFooter() : ((this._pendingValue?.headerFooter as HeaderFooterJson | undefined) ?? null)
  }

  /** Replaces the header and the footer (`null` removes them); the pages are laid out again. Fires `headerfooterchange` and `change`; `{ undoable: true }` makes it one undo step. */
  setHeaderFooter(headerFooter: HeaderFooterJson | null, options?: SetHeaderFooterOptions): void {
    if (this._editor) this._editor.setHeaderFooter(headerFooter, options)
    else if (this._pendingValue) {
      const next = { ...this._pendingValue }
      if (headerFooter) next.headerFooter = headerFooter
      else delete next.headerFooter
      this._pendingValue = next
    }
  }

  setShowPageNumbers(show: boolean): void {
    this.showPageNumbers = show
  }

  override focus(): void {
    this._editor?.focus()
  }

  // ---- custom element lifecycle -----------------------------------------------------------------------------

  connectedCallback(): void {
    this._upgradeProperty('value')
    this._upgradeProperty('layout')
    this._upgradeProperty('mode')
    this._upgradeProperty('editable')
    this._upgradeProperty('showPageNumbers')
    this._upgradeProperty('spellCheck')
    this._upgradeProperty('printOnly')
    this._upgradeProperty('thaiInputCheck')
    this._upgradeProperty('extensions')
    this._upgradeProperty('tabKey')
    this._upgradeProperty('tallLineOverflow')
    this._upgradeProperty('repeatTableHeaders')
    this._upgradeProperty('layoutHistory')
    this._upgradeProperty('keepUnknownMarks')
    this._upgradeProperty('keepExtraKeys')
    this._upgradeProperty('shrinkIndent')
    this._upgradeProperty('pageNumberReserve')
    this._upgradeProperty('incrementalLayout')
    this._upgradeProperty('headerFooter')
    this._upgradeProperty('headerFooterOptions')
    this._upgradeProperty('editorLabel')
    this._upgradeProperty('rulerUnit')
    this._upgradeProperty('rulerParts')
    this._upgradeProperty('rulerIndent')
    this._upgradeProperty('rulerOptions')
    this._upgradeProperty('ruler')
    this._upgradeProperty('toolbarOptions')
    this._upgradeProperty('toolbar')
    this._connected = true
    this._ensureHostStyle()
    this._createEditor()
  }

  disconnectedCallback(): void {
    this._connected = false
    if (!this._editor) return
    this._pendingValue = this._editor.getValue()
    this._pendingLayout = undefined
    this._destroyEditor()
  }

  attributeChangedCallback(name: string, _old: string | null, next: string | null): void {
    switch (name) {
      case 'value': {
        const parsed = this._parseJsonAttr(name, next)
        if (parsed === undefined) break
        try {
          this.value = parsed as DocumentJson | null
        } catch (error) {
          // Already reported. An error thrown here could not be caught by whoever set the attribute.
          if ((error as Error).name !== 'InvalidDataError') throw error
        }
        break
      }
      case 'layout': {
        const parsed = this._parseJsonAttr(name, next)
        if (parsed === undefined || parsed === null) break
        if (typeof parsed === 'object' && !Array.isArray(parsed)) this.setLayout(parsed as Partial<PageLayout>)
        else this._invalidData(invalidDataReport('rejected', [invalidDataIssue('attribute-not-an-object', 'attribute "layout"')]))
        break
      }
      case 'mode':
        this._setEditable(next !== 'view', false)
        break
      case 'editable':
        this._setEditable(!isFalse(next), false)
        break
      case 'show-page-numbers':
        this.showPageNumbers = next !== null && !isFalse(next)
        break
      case 'spell-check':
        this.spellCheck = next !== null && !isFalse(next)
        break
      case 'print-only':
        this.printOnly = next === null || !isFalse(next)
        break
      case 'thai-input-check':
        this.thaiInputCheck = next === null ? 'strict' : isFalse(next) || next === 'off' ? false : next === 'basic' ? 'basic' : 'strict'
        break
      case 'tall-line-overflow':
        this.tallLineOverflow = next === 'visible' ? 'visible' : 'clip'
        break
      case 'repeat-table-headers':
        this.repeatTableHeaders = next === null || !isFalse(next)
        break
      case 'layout-history':
        this.layoutHistory = next === null || !isFalse(next)
        break
      case 'shrink-indent':
        this.shrinkIndent = next === null || !isFalse(next)
        break
      case 'page-number-reserve':
        this.pageNumberReserve = next === null || !isFalse(next)
        break
      case 'incremental-layout':
        this.incrementalLayout = next === null || !isFalse(next)
        break
      case 'header-footer':
        this.headerFooter = next === null || !isFalse(next)
        break
      case 'keep-extra-keys':
        this.keepExtraKeys = next === null || !isFalse(next)
        break
      case 'keep-unknown-marks':
        this.keepUnknownMarks = next === null || !isFalse(next)
        break
      case 'tab-key':
        this.tabKey = next === 'focus' ? 'focus' : 'tab'
        break
      case 'editor-label':
        this.editorLabel = next
        break
      case 'ruler-unit':
        this.rulerUnit = normalizeRulerUnit(next)
        break
      case 'ruler-parts':
        this.rulerParts = normalizeRulerParts(next)
        break
      case 'ruler-indent':
        this.rulerIndent = next === null || !isFalse(next)
        break
      case 'ruler':
        this._wantRuler = next !== null && !isFalse(next)
        this._syncRuler()
        break
      case 'toolbar':
        this._wantToolbar = next !== null && !isFalse(next)
        this._syncToolbar()
        break
    }
  }

  // ---- internals --------------------------------------------------------------------------------------------

  /** `null` for an empty attribute, `undefined` when it is not JSON (reported). */
  private _parseJsonAttr(name: string, text: string | null): unknown {
    if (text === null || text.trim() === '') return null
    try {
      return JSON.parse(text)
    } catch (error) {
      this._invalidData(invalidDataReport('invalid-json', [invalidDataIssue('invalid-json', `attribute "${name}"`, { detail: (error as Error).message })]))
      return undefined
    }
  }

  private _invalidData(report: InvalidDataReport): void {
    const send = (): void => {
      const event = new CustomEvent<InvalidDataReport>('invaliddata', { detail: report, bubbles: true, composed: true, cancelable: true })
      if (this.dispatchEvent(event)) warnInvalidData(report, `<${this.localName}>`)
    }
    // While the editor is being created (or does not exist yet) the page may still be adding its listener.
    if (this._editor) send()
    else queueMicrotask(send)
  }

  /** A property set on the element before the class was registered shadows the accessor; move it back. */
  private _upgradeProperty(prop: string): void {
    if (Object.prototype.hasOwnProperty.call(this, prop)) {
      const own = (this as unknown as Record<string, unknown>)[prop]
      delete (this as unknown as Record<string, unknown>)[prop]
      ;(this as unknown as Record<string, unknown>)[prop] = own
    }
  }

  /** Takes over the page numbers setting (from the property, the attribute or the toolbar button) and keeps the attribute and the toolbar in step. */
  private _syncPageNumbers(flag: boolean): void {
    this._showPageNumbers = flag
    const attr = this.getAttribute('show-page-numbers')
    const attrOn = attr !== null && !isFalse(attr)
    if (attrOn !== flag) {
      if (flag) this.setAttribute('show-page-numbers', '')
      else this.removeAttribute('show-page-numbers')
    }
    this._toolbar?.update()
  }

  /** Like `_syncPageNumbers`: takes over the spell checking setting and keeps the attribute and the toolbar in step. */
  private _syncSpellcheck(flag: boolean): void {
    this._spellcheck = flag
    const attr = this.getAttribute('spell-check')
    const attrOn = attr !== null && !isFalse(attr)
    if (attrOn !== flag) {
      if (flag) this.setAttribute('spell-check', '')
      else this.removeAttribute('spell-check')
    }
    this._toolbar?.update()
  }

  private _setEditable(next: boolean, reflect = true): void {
    this._editable = next
    if (reflect && this.getAttribute('mode') !== this.mode) this.setAttribute('mode', this.mode)
    this._editor?.setEditable(next)
    this._syncRuler()
    this._toolbar?.update()
  }

  private _ensureHostStyle(): void {
    const doc = this.ownerDocument
    const name = this.localName
    if (doc.head.querySelector(`style[data-ddt-element="${name}"]`)) return
    const style = doc.createElement('style')
    style.setAttribute('data-ddt-element', name)
    // :where() keeps specificity at zero so any author rule wins.
    // The toolbar and the ruler sit in one sticky strip, so they stay visible together while the pages scroll.
    style.textContent = `:where(${name}){display:block}:where(${name}) .ddt-element-chrome{position:sticky;top:0;z-index:5}:where(${name}) .ddt-element-ruler>*{flex:none;margin:0 auto}${sideRulerCss(`:where(${name}) .ddt-element-chrome:has(+ .ddt-element-body .ddt-element-vrail) .ddt-element-ruler`)}`
    doc.head.appendChild(style)
  }

  private _emit<T>(type: keyof DocsDesignerEventMap, detail: T): void {
    this.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true }))
  }

  /** For the settings an editor cannot change while running: a new editor with the same content. */
  private _rebuildEditor(): void {
    if (!this._editor) return
    this._pendingValue = this._editor.getValue()
    this._pendingLayout = undefined
    this._destroyEditor()
    this._createEditor()
  }

  private _createEditor(): void {
    if (this._editor || !this._connected) return
    const body = this.ownerDocument.createElement('div')
    body.className = 'ddt-element-body'
    const chrome = this.ownerDocument.createElement('div')
    chrome.className = 'ddt-element-chrome'
    const toolbarHost = this.ownerDocument.createElement('div')
    toolbarHost.className = 'ddt-element-toolbar'
    const rulerHost = this.ownerDocument.createElement('div')
    rulerHost.className = 'ddt-element-ruler'
    rulerHost.style.cssText = 'display:none;background:#f3f6fb'
    chrome.append(toolbarHost, rulerHost)
    // The element's `change` means "the document changed". Form controls inside it send a native `change` that bubbles under the same
    // name with no document: stop it below the element. Listeners on the controls themselves still get it.
    for (const part of [chrome, body]) part.addEventListener('change', (event) => event.stopPropagation())
    this.replaceChildren(chrome, body)
    this._rulerHost = rulerHost
    this._body = body
    this._toolbarHost = toolbarHost
    // registerRuler() / registerToolbar() may run after this element already exists (script placed after the tag): re-sync then.
    this._stopRulerWatch = onRulerRegistered(() => this._syncRuler())
    this._stopToolbarWatch = onToolbarRegistered(() => this._syncToolbar())
    this._lastPagesEvent = -1

    const editor = createDocumentEditor({
      element: body,
      value: this._pendingValue,
      layout: this._pendingLayout,
      editable: this._editable,
      showPageNumbers: this._showPageNumbers,
      spellcheck: this._spellcheck,
      onSpellcheckChange: (on) => {
        if (this._editor === editor) this._syncSpellcheck(on)
      },
      printOnly: this._printOnly,
      thaiInputCheck: this._thaiInputCheck,
      extensions: this._extensions ?? undefined,
      tabKey: this._tabKey,
      tallLineOverflow: this._tallLineOverflow,
      repeatTableHeaders: this._repeatTableHeaders,
      layoutHistory: this._layoutHistory,
      keepUnknownMarks: this._keepUnknownMarks,
      keepExtraKeys: this._keepExtraKeys,
      shrinkIndent: this._shrinkIndent,
      pageNumberReserve: this._pageNumberReserve,
      incrementalLayout: this._incrementalLayout,
      headerFooter: this._headerFooter,
      ...(this._headerFooterOptions ? { headerFooterOptions: this._headerFooterOptions } : {}),
      editorLabel: this._editorLabel ?? undefined,
      onInvalidData: (report) => this._invalidData(report),
      onChange: (value) => this._emit('change', value),
      onLayoutChange: (layout) => {
        this._syncRuler()
        this._emit('layoutchange', layout)
      },
      onHeaderFooterChange: (headerFooter) => {
        // The page number button follows the footer, and the side ruler shades as far as the header and footer keep the text from the edge.
        this._toolbar?.update()
        this._sideRuler?.update()
        this._emit('headerfooterchange', headerFooter)
      },
      onShowPageNumbersChange: (show) => {
        if (this._editor === editor) this._syncPageNumbers(show)
      },
      onPagesChange: (count) => {
        this._pages = count
        this._sideRuler?.update()
        if (count === this._lastPagesEvent) return
        this._lastPagesEvent = count
        this._emit('pageschange', count)
      },
      onReady: () => {
        if (this._editor === editor) this._emit('ready', undefined)
      },
    })
    this._editor = editor
    keepCaretClear(editor, chrome)
    this._pendingLayout = undefined
    this._syncRuler()
    this._syncToolbar()
  }

  private _destroyEditor(): void {
    this._toolbar?.destroy()
    this._toolbar = null
    this._stopToolbarWatch?.()
    this._stopToolbarWatch = null
    this._toolbarHost = null
    this._sideRuler?.destroy()
    this._sideRuler = null
    this._ruler?.destroy()
    this._ruler = null
    this._editor?.destroy()
    this._editor = null
    this._stopRulerWatch?.()
    this._stopRulerWatch = null
    this._rulerHost = null
    this._body = null
    this.replaceChildren()
  }

  /** Creates or removes the toolbar so it matches the `toolbar` attribute and the factory. */
  private _syncToolbar(): void {
    const editor = this._editor
    const host = this._toolbarHost
    if (!editor || !host) return
    const factory = createToolbarImpl
    if (!factory || !this._wantToolbar) {
      this._toolbar?.destroy()
      this._toolbar = null
      return
    }
    if (this._toolbar) {
      this._toolbar.update()
      return
    }
    this._toolbar = factory({
      ...this._toolbarOptions,
      element: host,
      editor,
      onModeChange: (mode) => {
        this.mode = mode
        this._emit('modechange', mode)
      },
    })
  }

  /** Creates, updates or removes the ruler so it matches the `ruler` attribute, the mode and the factory. */
  private _syncRuler(): void {
    const editor = this._editor
    const host = this._rulerHost
    if (!editor || !host) return
    const factory = createRulerImpl
    if (!factory || !this._wantRuler || !this._editable) {
      this._sideRuler?.destroy()
      this._sideRuler = null
      this._ruler?.destroy()
      this._ruler = null
      host.style.display = 'none'
      return
    }
    const wantTop = this._rulerParts !== 'side'
    const wantSide = this._rulerParts !== 'top'
    // The horizontal ruler, above the page.
    if (!wantTop) {
      this._ruler?.destroy()
      this._ruler = null
      host.style.display = 'none'
    } else if (this._ruler) {
      this._ruler.setLayout(editor.getLayout())
    } else {
      host.style.display = 'flex'
      this._ruler = createIndentRuler(editor, factory, {
        element: host,
        orientation: 'horizontal',
        unit: this._rulerUnit,
        indent: this._rulerIndent,
        labels: this._rulerOptions?.labels,
        indentLabels: this._rulerOptions?.indentLabels,
        indentGuide: this._rulerOptions?.indentGuide,
        indentValueInput: this._rulerOptions?.indentValueInput,
        formatIndentValue: this._rulerOptions?.formatIndentValue,
        guideArea: this,
        layout: editor.getLayout(),
        onMarginsChange: (marginsMm, final) => {
          this._editor?.setLayout({ marginsMm }, final ? { undoable: true } : { preview: true })
        },
      })
    }
    // The vertical ruler beside the page that holds the caret (top and bottom margins).
    if (!wantSide) {
      this._sideRuler?.destroy()
      this._sideRuler = null
    } else if (this._sideRuler) {
      this._sideRuler.update()
    } else if (this._body) {
      this._sideRuler = createSideRuler({
        editor,
        body: this._body,
        factory,
        unit: this._rulerUnit,
        labels: this._rulerOptions?.labels,
        initialPage: this._sidePage,
        onPageChange: (page) => {
          this._sidePage = page
        },
        onMarginsChange: (marginsMm, final) => {
          this._editor?.setLayout({ marginsMm }, final ? { undoable: true } : { preview: true })
        },
      })
    }
  }
}

let baseConstructorUsed = false

export function defineDocsDesignerTemplate(tagName: string = DEFAULT_TAG_NAME): typeof DocsDesignerTemplateElement | undefined {
  if (typeof customElements === 'undefined') return undefined
  const existing = customElements.get(tagName)
  if (existing) return existing as typeof DocsDesignerTemplateElement
  // One constructor can only be registered once; every further tag name gets its own subclass.
  const ctor = baseConstructorUsed ? class extends DocsDesignerTemplateElement {} : DocsDesignerTemplateElement
  baseConstructorUsed = true
  customElements.define(tagName, ctor)
  return ctor
}

declare global {
  interface HTMLElementTagNameMap {
    'docs-designer-template': DocsDesignerTemplateElement
  }
}

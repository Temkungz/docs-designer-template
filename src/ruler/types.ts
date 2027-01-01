import type { IndentMarker, MarginEdge, PageLayout, PageMarginsMm, ParagraphIndentMm, RulerUnit } from '../spec/index.js'

export type RulerOrientation = 'horizontal' | 'vertical' | 'both'

export interface RulerOptions {
  /** Container the ruler renders into. Its previous children are left alone; the ruler only adds its own node. */
  element: HTMLElement
  /** `both` stacks a horizontal ruler above a vertical one inside `element`. Default `horizontal`. */
  orientation?: RulerOrientation
  /** Page layout; only `size` and `marginsMm` are used. */
  layout: PageLayout
  /** 1 = 100 %. The ruler is drawn `zoom` times larger than the page at 96 dpi. Default 1. */
  zoom?: number
  /** Scale of the numbers and ticks: `cm` (default), `mm`, `in` or `pt`. Zero stands at the margin, as in a word processor. */
  unit?: RulerUnit
  /**
   * Called with the new margins while a handle is dragged (`final === false`, many times) and once when
   * the drag ends (`final === true`). A keyboard step reports `final === true` straight away.
   * If a drag is cancelled (Escape / pointercancel) after it had already reported changes, the original
   * margins are reported once more with `final === true`, so a host that previews live can restore.
   */
  onMarginsChange?: (margins: PageMarginsMm, final: boolean) => void
  /** Names of the four margin handles: the hover tooltip and the accessible name. Defaults to English. */
  labels?: Partial<Record<MarginEdge, string>>
  /**
   * Draws the two paragraph indent markers on the horizontal ruler: the top one moves the first line, the bottom one moves the whole
   * paragraph (drag the top one left of the bottom one for a hanging indent). They stay hidden until `setIndent` gives them a
   * paragraph to show. Default false (a ruler on its own has no paragraph to edit).
   */
  indent?: boolean
  /**
   * Called with the new indent while a marker is dragged (`final === false`, many times) and once when the drag ends (`final === true`).
   * A keyboard step, or a value typed into the value box, reports `final === true` straight away. A cancelled drag (Escape / pointercancel)
   * that had reported changes reports the original indent once more with `final === true`.
   */
  onIndentChange?: (indent: ParagraphIndentMm, final: boolean) => void
  /** Names of the two indent markers: the hover tooltip, the label while dragging and the accessible name. Defaults to English. */
  indentLabels?: Partial<Record<IndentMarker, string>>
  /** While an indent marker is dragged, a dashed line runs from it down the page. Default true. Needs `indent`. */
  indentGuide?: boolean
  /**
   * The dashed line ends at the bottom of this element (or at the bottom of the window, whichever comes first). Default: the bottom of
   * the window. Pass the element that holds your pages.
   */
  guideArea?: HTMLElement
  /**
   * Clicking an indent marker without dragging it (or pressing Enter on it) opens a small box to type the exact distance: Enter applies,
   * and so does putting away the keyboard of a phone (in a box opened by a finger or a pen); Escape or a click elsewhere cancels. Default true. Needs `indent`.
   */
  indentValueInput?: boolean
  /**
   * The text of the distance in the label of an indent marker (while dragging, while focused) and in its `aria-valuetext`. The default
   * writes `1.25 cm`, `12.5 mm`, `0.49"` or `35.4 pt` in the unit of the ruler; use this for your own unit names or language.
   */
  formatIndentValue?: (mm: number, unit: RulerUnit) => string
  /** Set false if you load `rulerCss` / `ruler.css` yourself. Default true. */
  injectStyles?: boolean
}

export interface Ruler {
  /** Shows new margins / page size. Safe to call from `onMarginsChange` (even mid-drag). */
  setLayout(layout: PageLayout): void
  /**
   * How far the text of a page is kept from the top and from the bottom edge by a header and a footer (mm; 0 = none). The grey zone at the ends of the
   * vertical ruler reaches that far when it is more than the margin; the margin handles stay where the margins are.
   */
  setBodyReserve(reserve: { topMm: number; bottomMm: number }): void
  setZoom(zoom: number): void
  setUnit(unit: RulerUnit): void
  /**
   * Shows the indent of the paragraph the caret is in on the indent markers (`indent` option), or hides the markers with `null`.
   * Ignored while a marker is being dragged. Does not call `onIndentChange`.
   */
  setIndent(indent: ParagraphIndentMm | null): void
  /** The margins the ruler currently shows (a copy). */
  getMargins(): PageMarginsMm
  /** Removes the DOM, listeners and (when last user) the injected <style>. Idempotent. */
  destroy(): void
  /** The rendered ruler nodes, e.g. to position them next to a page. */
  readonly elements: { horizontal: HTMLElement | null; vertical: HTMLElement | null }
}

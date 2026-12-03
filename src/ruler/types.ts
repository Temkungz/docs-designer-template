import type { MarginEdge, PageLayout, PageMarginsMm, RulerUnit } from '../spec/index.js'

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
  /** Accessible names of the four handles. Defaults to English. */
  labels?: Partial<Record<MarginEdge, string>>
  /** Set false if you load `rulerCss` / `ruler.css` yourself. Default true. */
  injectStyles?: boolean
}

export interface Ruler {
  /** Shows new margins / page size. Safe to call from `onMarginsChange` (even mid-drag). */
  setLayout(layout: PageLayout): void
  setZoom(zoom: number): void
  setUnit(unit: RulerUnit): void
  /** The margins the ruler currently shows (a copy). */
  getMargins(): PageMarginsMm
  /** Removes the DOM, listeners and (when last user) the injected <style>. Idempotent. */
  destroy(): void
  /** The rendered ruler nodes, e.g. to position them next to a page. */
  readonly elements: { horizontal: HTMLElement | null; vertical: HTMLElement | null }
}

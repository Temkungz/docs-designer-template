import type { IndentMarker, MarginEdge, PageLayout, PageMarginsMm, ParagraphIndentMm, RulerUnit } from '../spec/index.js'

/**
 * What a host may change on the rulers: the texts (hover tooltip, label while dragging, accessible name) and how the indent
 * markers behave. Anything left out keeps its default (English texts, every behaviour on).
 */
export interface RulerTextOptions {
  /** The four margin handles. */
  labels?: Partial<Record<MarginEdge, string>>
  /** The two indent markers of the top ruler: `firstLine` (top) and `left` (the whole paragraph, bottom). */
  indentLabels?: Partial<Record<IndentMarker, string>>
  /** Dashed line from the indent marker down the page while it is dragged. Default true. */
  indentGuide?: boolean
  /** Click an indent marker (or press Enter on it) to type the exact distance. Default true. */
  indentValueInput?: boolean
  /** The text of a distance in the label of an indent marker, e.g. `1.25 cm`. Replace it for your own unit names or language. */
  formatIndentValue?: (mm: number, unit: RulerUnit) => string
}

/**
 * Options the element hands to a registered ruler implementation. They are a subset of the options of
 * `createRuler` (src/ruler), so `registerRuler(createRuler)` type-checks without any adapter.
 */
export interface RulerHookOptions extends RulerTextOptions {
  element: HTMLElement
  orientation?: 'horizontal' | 'vertical' | 'both'
  layout: PageLayout
  /** The scale of the ruler (the element passes its `ruler-unit`, default `cm`). */
  unit?: 'cm' | 'mm' | 'in' | 'pt'
  onMarginsChange?: (margins: PageMarginsMm, final: boolean) => void
  /** Draw the paragraph indent markers (the element sets this on the horizontal ruler). */
  indent?: boolean
  /** The dashed line ends at the bottom of this element (or of the window). The element passes itself. */
  guideArea?: HTMLElement
  onIndentChange?: (indent: ParagraphIndentMm, final: boolean) => void
}

export interface RulerHookInstance {
  setLayout(layout: PageLayout): void
  /** Shades the ends of the ruler as far as a header and a footer keep the text from the edges (an older ruler implementation may not have this). */
  setBodyReserve?(reserve: { topMm: number; bottomMm: number }): void
  /** Only a ruler built with `indent: true` has indent markers; an older ruler implementation may not have this at all. */
  setIndent?(indent: ParagraphIndentMm | null): void
  destroy(): void
}

export type RulerFactory = (options: RulerHookOptions) => RulerHookInstance

/**
 * The element must not import `src/ruler` (layer rule: element may only use core + spec). Whoever bundles the
 * ruler (the standalone build, or a host app) calls `registerRuler(createRuler)`. Until then the boolean
 * attribute `ruler` is silently ignored.
 */
export let createRulerImpl: RulerFactory | null = null

const listeners = new Set<() => void>()

/** Lets live elements re-check their `ruler` attribute when a factory is registered after they were created. */
export function onRulerRegistered(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function registerRuler(factory: RulerFactory | null): void {
  createRulerImpl = factory
  for (const listener of [...listeners]) listener()
}

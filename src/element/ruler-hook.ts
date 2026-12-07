import type { IndentMarker, MarginEdge, PageLayout, PageMarginsMm, ParagraphIndentMm } from '../spec/index.js'

/** The texts of the rulers a host may replace: hover tooltip and accessible name. Anything left out stays English. */
export interface RulerTextOptions {
  /** The four margin handles. */
  labels?: Partial<Record<MarginEdge, string>>
  /** The three indent markers of the top ruler. */
  indentLabels?: Partial<Record<IndentMarker, string>>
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
  onIndentChange?: (indent: ParagraphIndentMm, final: boolean) => void
}

export interface RulerHookInstance {
  setLayout(layout: PageLayout): void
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

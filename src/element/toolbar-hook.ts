import type { DocumentEditor } from '../core/index.js'

/**
 * Options the element hands to a registered toolbar implementation. They are a subset of the options of
 * `createToolbar` (src/toolbar), so `registerToolbar(createToolbar)` type-checks without any adapter.
 */
export interface ToolbarHookOptions {
  element: HTMLElement
  editor: DocumentEditor
  onModeChange?: (mode: 'edit' | 'view') => void
  /** Anything else the element's `toolbarOptions` property carries (items, fonts, icons, labels ...). */
  [option: string]: unknown
}

/**
 * Type registry for the element's `toolbarOptions` property. The element may not import the toolbar layer, so the toolbar
 * layer adds its option type here (`src/toolbar/types.ts` augments this global interface with `options`). When the toolbar
 * types are part of the program, `element.toolbarOptions` is typed as the toolbar options and unknown keys are compile
 * errors; otherwise it stays an open `Record<string, unknown>`.
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface DocsDesignerToolbarRegistry {}
}

/** The type of `element.toolbarOptions` (everything of `ToolbarOptions` except what the element supplies itself). */
export type ElementToolbarOptions = DocsDesignerToolbarRegistry extends { options: infer O } ? O : Record<string, unknown>

export interface ToolbarHookInstance {
  update(): void
  destroy(): void
}

export type ToolbarFactory = (options: ToolbarHookOptions) => ToolbarHookInstance

/**
 * Like the ruler, the toolbar is optional: the element must not import `src/toolbar` (layer rule), so whoever bundles
 * it (the standalone build, `docs-designer-template/full`, or a host app) calls `registerToolbar(createToolbar)`.
 * Until then the boolean attribute `toolbar` is silently ignored.
 */
export let createToolbarImpl: ToolbarFactory | null = null

const listeners = new Set<() => void>()

/** Lets live elements re-check their `toolbar` attribute when a factory is registered after they were created. */
export function onToolbarRegistered(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function registerToolbar(factory: ToolbarFactory | null): void {
  createToolbarImpl = factory
  for (const listener of [...listeners]) listener()
}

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

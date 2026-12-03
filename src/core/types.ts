import type { AnyExtension, Editor } from '@tiptap/core'
import type { DocumentJson, PageLayout } from '../spec/index.js'

export interface DocumentEditorOptions {
  /** Element the editor and its paper are rendered into. Its contents are replaced. */
  element: HTMLElement
  /** Initial document. Omit for an empty document with the default layout. */
  value?: DocumentJson | null
  /** Initial layout overrides (used when `value` has no layout, or to override it). */
  layout?: Partial<PageLayout>
  editable?: boolean
  /** Extra Tiptap extensions appended to the built-in ones. */
  extensions?: AnyExtension[]
  /** Draw the page number at the foot of every page. Default true. */
  showPageNumbers?: boolean
  onChange?: (value: DocumentJson) => void
  onLayoutChange?: (layout: PageLayout) => void
  onPagesChange?: (pageCount: number) => void
  onReady?: () => void
}

export interface DocumentEditor {
  getValue(): DocumentJson
  /** Replaces the whole document (does NOT fire onChange). */
  setValue(value: DocumentJson): void
  getLayout(): PageLayout
  /** Merges into the layout, re-paginates and fires onLayoutChange. */
  setLayout(patch: Partial<PageLayout>): void
  getPageCount(): number
  setEditable(editable: boolean): void
  focus(): void
  /** Escape hatch to the underlying Tiptap editor (commands, state). */
  readonly tiptap: Editor
  destroy(): void
}

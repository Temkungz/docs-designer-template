import type { AnyExtension, Editor } from '@tiptap/core'
import type { DocumentJson, PageLayout, ThaiInputMode } from '../spec/index.js'
import type { ThaiInputCheckOptions } from './extensions/thaiInputCheck.js'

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
  /** Draw the page number at the foot of every page (bottom right, 10 pt). Default false. */
  showPageNumbers?: boolean
  /** The text of a page number. Default `n / N` (for example `2 / 5`). */
  pageNumberFormat?: (page: number, total: number) => string
  /** Browser spell checking, auto-correct and auto-capitalise inside the page. Default false (a form-like document editor, not a mail client). */
  spellcheck?: boolean
  /**
   * Thai input sequence check (WTT 2.0): refuses repeated or stacked tone marks and vowels while typing and pasting.
   * Default `'strict'` (on). `'basic'` is milder, `false` switches it off. See docs/THAI-INPUT.md.
   */
  thaiInputCheck?: false | ThaiInputMode | Partial<ThaiInputCheckOptions>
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

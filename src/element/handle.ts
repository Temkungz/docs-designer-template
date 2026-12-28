// The API a framework adapter (React, Vue) hands to the host through its component ref.
import type { Editor } from '@tiptap/core'
import type { DocumentEditor, HeaderFooterEditing, SetHeaderFooterOptions, SetLayoutOptions } from '../core/index.js'
import type { DocumentJson, HeaderFooterJson, PageLayout, ParagraphIndentMm } from '../spec/index.js'

/** What the component `ref` gives you: the `DocumentEditor` API, safe to call before the editor is mounted. */
export interface DocsDesignerHandle {
  getValue(): DocumentJson
  setValue(value: DocumentJson): void
  getLayout(): PageLayout
  /** Merges into the layout. `{ undoable: true }` makes it one undo step (the toolbar and the rulers do that). */
  setLayout(patch: Partial<PageLayout>, options?: SetLayoutOptions): void
  getPageCount(): number
  /** Measures every page again and draws the page breaks anew (see `DocumentEditor.relayout`). */
  relayout(): void
  /** The header and footer of the document (a copy), or `null` before mount / when the document has none / when the feature is off. */
  getHeaderFooter(): HeaderFooterJson | null
  /** Replaces the header and the footer (`null` removes them). It is an edit: `onChange` and `onHeaderFooterChange` are called; `{ undoable: true }` makes it one undo step. */
  setHeaderFooter(headerFooter: HeaderFooterJson | null, options?: SetHeaderFooterOptions): void
  /** Opens the header or the footer for typing on a page (`page` counts from 1; default: the page of the caret). Does nothing while the feature is off or the editor is read-only. */
  editHeaderFooter(kind: 'header' | 'footer', options?: { page?: number }): void
  /** Leaves the header or footer that is open (the Esc key does the same). */
  closeHeaderFooter(): void
  /** Which header or footer is open (`page` counts from 0), or `null`. */
  getHeaderFooterEditing(): HeaderFooterEditing | null
  /** The indent (mm) of the paragraph the caret is in, or `null` before mount / when the caret is not in a paragraph or heading. */
  getParagraphIndent(): ParagraphIndentMm | null
  /** Sets that indent on every paragraph and heading in the selection (the ruler's indent markers do the same). */
  setParagraphIndent(indent: ParagraphIndentMm): void
  getSpellcheck(): boolean
  /** Turns the browser's own spell checking on or off at run time. */
  setSpellcheck(on: boolean): void
  getShowPageNumbers(): boolean
  /** Turns the page numbers on or off at run time (the toolbar button does the same). The `showPageNumbers` prop is the starting value. */
  setShowPageNumbers(show: boolean): void
  setEditable(editable: boolean): void
  focus(): void
  /** The Tiptap editor, or `null` before mount / after unmount. */
  readonly tiptap: Editor | null
  /** The underlying `DocumentEditor`, or `null` before mount / after unmount. */
  readonly editor: DocumentEditor | null
}

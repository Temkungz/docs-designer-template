import type { AnyExtension, Editor } from '@tiptap/core'
import type { HeaderFooterEditing } from './header-footer-edit.js'
import type { HeaderFooterFieldName } from './extensions/headerFooterFields.js'
import type { DocumentJson, HeaderFooterJson, HeaderFooterOptions, InvalidDataReport, PageLayout, ParagraphIndentMm, ThaiInputMode } from '../spec/index.js'
import type { ThaiInputCheckOptions } from './extensions/thaiInputCheck.js'
import type { TabKeyMode } from './extensions/tabStops.js'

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
  /** Called when `setShowPageNumbers` really changes the setting (for example from the toolbar button), not for the initial value. */
  onShowPageNumbersChange?: (show: boolean) => void
  /** The text of a page number. Default `n / N` (for example `2 / 5`). */
  pageNumberFormat?: (page: number, total: number) => string
  /**
   * Printing (Ctrl+P, `window.print()`) outputs only the pages of this editor, even when the host page has a header, side panels or
   * other widgets around it. Default true. Set false to print the whole host page (the pages keep their breaks) and style it
   * yourself with `@media print`. Needs `:has()` support (Chrome 105+, Safari 15.4+, Firefox 121+); older browsers print the whole page.
   */
  printOnly?: boolean
  /**
   * What happens to a line that is taller than the content area of a page (a very large font size on a small page, such as 400 pt on A5).
   * `'clip'` (default, like Word): such a line is limited to the content area, so the text after it starts at the top of the next page,
   * and what its glyphs draw beyond the edge of the paper is cut off. `'visible'`: the line keeps its full height and may run over the
   * margin, the gap between two pages and the next page. Read when the editor is created.
   */
  tallLineOverflow?: 'clip' | 'visible'
  /**
   * Whether a table that asks for it (`repeatHeader` on the table, set with the table menu or `setRepeatHeader`) draws its header row
   * again at the top of every page it continues on, on screen and in print, as in Word. Default true. `false` lays every table out as
   * one run without copies, whatever its setting says (the setting stays in the document). Read when the editor is created.
   */
  repeatTableHeaders?: boolean
  /**
   * Whether a change of the page layout made with `setLayout(patch, { undoable: true })` (the page setup menus of the toolbar and the
   * margin handles of the rulers do that) is one step of the undo history, so that Ctrl+Z puts the old paper size, margins or line
   * spacing back, in order with the typing, as in Word. Default true. `false` keeps the layout out of the history: such a change can
   * not be undone and Ctrl+Z only reaches the text. Read when the editor is created.
   */
  layoutHistory?: boolean
  /**
   * Whether the text leaves room for the page number at the foot of every page while page numbers are on. Default true: the number stands
   * 15 mm above the bottom edge (CSS variable `--ddt-page-number-bottom`), and when the bottom margin is so small that the number would lie
   * over the last lines, the pages break a little earlier (on screen and in print alike) so that it does not. The margins you set and the
   * saved layout do not change, and a margin that is large enough (the usual case) does not change the page breaks at all. `false` lets the
   * text run to the bottom margin as set (the number can then lie over it). Read when the editor is created.
   */
  pageNumberReserve?: boolean
  /**
   * How the page breaks are worked out after an edit (since 0.33.0). Default true: only the paragraphs and tables that changed are measured
   * and only the page breaks that changed are drawn again; the pages on screen and with the caret follow at once, the pages further down in
   * the background a moment later. The pages break where they would if everything were measured again. `false` measures and draws every page
   * after every edit, as before 0.33.0, which takes longer the longer the document is. If your page changes what the text looks like while
   * the editor is open (a CSS rule of your own, for example), the next edit notices it and measures everything again (since 0.33.1); call
   * `relayout()` to have the pages right at once. Read when the editor is created.
   */
  incrementalLayout?: boolean
  /**
   * What happens to a mark in the loaded JSON that this editor does not have (a `link` or `highlight` from another system). Default
   * true: it stays on its text, draws nothing, and is saved again unchanged, so a document passes through without losing it. `false`
   * removes it on load (the text stays) and reports each one as `unknown-mark`, as before 0.22.3. Marks of your own `extensions` count as
   * known either way. Read when the editor is created.
   */
  keepUnknownMarks?: boolean
  /**
   * Keys of the document JSON next to `version`, `layout` and `content` (a title, an id, your own data). Default true: they are kept
   * as they came and `getValue()`, `onChange` and the `change` event give them back, so a document passes through without losing them.
   * `false` writes only the three keys, as before 0.24.0. The editor reads and writes them but never uses them. `setValue` replaces
   * them with those of the new document. Read when the editor is created.
   */
  keepExtraKeys?: boolean
  /**
   * What happens to a paragraph indent that is larger than the text area of the page, for example 100 mm on paper that was made narrow.
   * Default true: it is drawn no further than the text area allows (at least 10 mm are left for the text, the same limit as the ruler),
   * so the text does not break into one character per line or run past the right margin. Only the drawing changes: the indent kept in
   * the document stays 100 mm, comes back when the paper is wide again, and `getValue()` gives it unchanged. `getParagraphIndent()`, the
   * ruler and the indent buttons use the indent that is drawn. `false` draws the stored value as it is. Read when the editor is created.
   */
  shrinkIndent?: boolean
  /**
   * The header and footer of the pages (`headerFooter` of the document JSON, since 0.29.0). Default true: the text of a header and of a footer is drawn
   * on every page, read only for now, and the text of the page starts below the header and ends above the footer, like in Word. A document without a
   * header and footer is laid out exactly as before. `false` switches the feature off: nothing is drawn, no room is kept, and the `headerFooter` key of
   * the document passes through unchanged (or is dropped with `keepExtraKeys: false`). Read when the editor is created.
   */
  headerFooter?: boolean
  /** Where and how the header and footer are drawn: the footer's least distance from the bottom edge (default 24 mm) and the gap to the text (default 3 mm). Read when the editor is created. */
  headerFooterOptions?: HeaderFooterOptions
  /** Called when `setHeaderFooter` or `setValue` changes the header and footer (`null`: the document has none). Not called for the initial value. */
  onHeaderFooterChange?: (headerFooter: HeaderFooterJson | null) => void
  /** Browser spell checking, auto-correct and auto-capitalise inside the page. Default false (a form-like document editor, not a mail client). */
  spellcheck?: boolean
  /** Called when `setSpellcheck` really changes the setting, not for the initial value. */
  onSpellcheckChange?: (on: boolean) => void
  /**
   * Thai input sequence check (WTT 2.0): refuses repeated or stacked tone marks and vowels while typing and pasting.
   * Default `'strict'` (on). `'basic'` is milder, `false` switches it off. See docs/THAI-INPUT.md.
   */
  thaiInputCheck?: false | ThaiInputMode | Partial<ThaiInputCheckOptions>
  /**
   * What the Tab key does. `'tab'` (default, like Word): inserts a tab stop (in a list it indents the item, in a table it moves to the
   * next cell). `'focus'`: Tab and Shift+Tab move the focus out of the editor like in any form field. In both modes, pressing Escape
   * and then Tab (or Shift+Tab) leaves the editor, so the keyboard is never trapped.
   */
  tabKey?: TabKeyMode
  /** Accessible name of the page (`aria-label` of the editable area), read by screen readers. Default `'Document editor'`. */
  editorLabel?: string
  /**
   * Called when a value, a layout or an option could not be used as given: at creation, in `setValue` and in `setLayout`.
   * Without it the same report goes to `console.warn` (`warnInvalidData`).
   */
  onInvalidData?: (report: InvalidDataReport) => void
  onChange?: (value: DocumentJson) => void
  onLayoutChange?: (layout: PageLayout) => void
  onPagesChange?: (pageCount: number) => void
  onReady?: () => void
}

/** How `setHeaderFooter` treats the undo history. */
export interface SetHeaderFooterOptions {
  /** Record the change as one undo step (Ctrl+Z in the text puts the old header and footer back). Default false. */
  undoable?: boolean
}

/** How `setLayout` treats the undo history. */
export interface SetLayoutOptions {
  /** Record the change as one undo step (Ctrl+Z puts the old layout back, in order with the typing). Default false: the layout is just set. */
  undoable?: boolean
  /** A drag that is still going on: the layout is shown, not recorded. The next `undoable` call is recorded from the layout before the preview. */
  preview?: boolean
}

export interface DocumentEditor {
  getValue(): DocumentJson
  /**
   * Replaces the whole document (does NOT fire onChange). Parts that cannot be used are reported (`onInvalidData`); a value that holds
   * no document at all (not an object, no `content`) is reported, leaves the current document and throws `InvalidDataError`.
   */
  setValue(value: DocumentJson): void
  /** The header and footer of the document (a copy), or `null` when it has none or the feature is off (`headerFooter: false`). */
  getHeaderFooter(): HeaderFooterJson | null
  /**
   * Replaces the header and the footer (`null` removes them): the text of the pages moves to leave the room they need, and the pages are laid out
   * again. Parts that cannot be used are reported (`onInvalidData`). Since 0.30.0 this is an edit of the document: it fires `onChange` (the value that
   * `getValue()` gives changed) and `onHeaderFooterChange`, and with `options.undoable` it is one step of the undo history of the document (Ctrl+Z in the
   * text puts the old header and footer back; the toolbar asks for it, as it does for the page setup). A header or footer that is open for editing is closed
   * first. Does nothing when the feature is off.
   */
  setHeaderFooter(headerFooter: HeaderFooterJson | null, options?: SetHeaderFooterOptions): void
  /** Whether the feature is on (`headerFooter: false` switches it off): then there is nothing to edit and the toolbar leaves its controls out. */
  isHeaderFooterEnabled(): boolean
  /**
   * Opens the header or the footer of `options.page` (1-based, default the page that holds the caret) for editing, as a double click in that area does:
   * the text of the pages is dimmed, a small editor stands in the box of that page, and the toolbar and the rulers work on it. Which set is edited
   * follows from the page (`first` for page 1 while the layout has a different first page). Returns false when the editor is not editable, the feature is
   * off or the stored set cannot be loaded.
   */
  editHeaderFooter(kind: 'header' | 'footer', options?: { page?: number }): boolean
  /** Closes the header or footer that is open (Esc does the same). What was typed is already in the document and is one step of its undo history. */
  closeHeaderFooter(): void
  /** What is open for editing, or `null`. */
  getHeaderFooterEditing(): HeaderFooterEditing | null
  /** Puts a page number or a number of pages into the header or footer that is open, at the caret. Returns false when none is open. */
  insertHeaderFooterField(field: HeaderFooterFieldName): boolean
  /**
   * The Tiptap editor that the person is working in: the small editor of the header or footer while one is open, else `tiptap`. The toolbar and the
   * rulers use it; ask it, not `tiptap`, when your own button must act on what the caret is in.
   */
  getActiveEditor(): Editor
  /** Calls `listener` when the active editor changes (a header or footer opened or closed). Returns a function that stops it. */
  onActiveEditorChange(listener: (editor: Editor, editing: HeaderFooterEditing | null) => void): () => void
  /**
   * Whether a footer with content is drawn. The page number of the old kind (`setShowPageNumbers`, the toolbar button) is then not drawn,
   * because a footer shows the number with its own `pageNumber` field; the button is disabled while this is true.
   */
  hasFooterContent(): boolean
  /**
   * How far from the top and from the bottom edge of the sheet the header and the footer push the text (mm; 0 = no header or footer). The text starts
   * below the larger of the top margin and `topMm`, and ends above the larger of the bottom margin and `bottomMm`. The side ruler shades the page down
   * to where the text starts with it.
   */
  getHeaderFooterReserveMm(): { topMm: number; bottomMm: number }
  getLayout(): PageLayout
  /**
   * Merges into the layout and re-paginates; fires onLayoutChange when the layout is different afterwards. The change is not part of
   * the undo history unless `options.undoable` is true (the toolbar and the rulers ask for it, as Word's page setup does: Ctrl+Z puts
   * the old paper size back, in order with the typing). `options.preview` is for a drag that is still going on: the layout is shown
   * but not recorded, and the next undoable call is recorded from the layout before the preview, so a whole drag is one undo step.
   */
  setLayout(patch: Partial<PageLayout>, options?: SetLayoutOptions): void
  getPageCount(): number
  /**
   * Measures every page again and draws the page breaks anew, now (since 0.33.0). The editor does this by itself after a change of the page
   * layout or the value, when a font or an image arrives, when its width changes, and at the next edit after your own page changed what the
   * text looks like (a CSS rule you added or removed). Call it after such a change to have the pages right at once.
   */
  relayout(): void
  /** Whether the page numbers are drawn (on screen and in print). */
  getShowPageNumbers(): boolean
  /** Turns the page numbers on or off at run time. Pagination is not affected; fires `onShowPageNumbersChange`. */
  setShowPageNumbers(show: boolean): void
  /** Whether the browser's spell checking is on in the page. */
  getSpellcheck(): boolean
  /** Turns the browser's own spell checking (and auto-correct) on or off at run time; fires `onSpellcheckChange`. The editor does not check spelling itself. */
  setSpellcheck(on: boolean): void
  /**
   * The indent of the paragraph (or heading) the caret is in, in mm from the left margin: `leftMm` for every line, `firstLineMm` added
   * for the first line only (negative = hanging). `null` when the caret is not in a paragraph or heading (for example in a table
   * that is selected as a whole).
   */
  getParagraphIndent(): ParagraphIndentMm | null
  /** Sets that indent on every paragraph and heading in the selection (one undo step). The ruler's indent markers use this. */
  setParagraphIndent(indent: ParagraphIndentMm): void
  setEditable(editable: boolean): void
  focus(): void
  /** Escape hatch to the underlying Tiptap editor (commands, state). */
  readonly tiptap: Editor
  destroy(): void
}

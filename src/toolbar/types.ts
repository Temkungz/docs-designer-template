import { FONT_SIZE_PRESETS_PT, type DocumentEditor, type TableSize } from '../core/index.js'
import { PAGE_MARGIN_PRESETS, type PageSize } from '../spec/index.js'
import type { FontOption } from './fonts.js'
import type { IconName } from './icons.js'

export type ToolbarMode = 'edit' | 'view'

/** One control of the toolbar. `'separator'` draws a thin vertical line. */
export type ToolbarItem =
  | 'heading'
  | 'fontFamily'
  | 'fontSize'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'clearFormat'
  | 'textColor'
  | 'code'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'alignDistribute'
  | 'bulletList'
  | 'orderedList'
  | 'indentDecrease'
  | 'indentIncrease'
  | 'blockquote'
  | 'horizontalRule'
  | 'table'
  | 'lineSpacing'
  | 'pageSize'
  | 'margins'
  | 'pageNumbers'
  | 'headerFooter'
  | 'differentFirstPage'
  | 'pageNumberField'
  | 'pageCountField'
  | 'headerFooterClose'
  | 'undo'
  | 'redo'
  | 'mode'
  | 'separator'

/**
 * A button of your own. Put it into `items` next to the built-in names:
 * `items: ['bold', 'separator', { id: 'clear', label: 'Clear formatting', icon: '<svg>...</svg>', onClick: (e) => e.tiptap.chain().focus().unsetAllMarks().run() }]`
 */
export interface CustomToolbarItem {
  /** Any text; used for `data-ddt-item` on the button so you can style or test it. */
  id: string
  /** Tooltip and accessible name. */
  label: string
  /** A whole `<svg>…</svg>` string (24 x 24 grid, `currentColor` recommended) or a short text such as `H1`. */
  icon: string
  /** Runs when the button is pressed. The editor keeps its selection. */
  onClick(editor: DocumentEditor): void
  /** Pressed state, re-read after every editor change. */
  isActive?(editor: DocumentEditor): boolean
  /** Extra disabled state. The button is always disabled in view mode unless `enabledInViewMode` is true. */
  isDisabled?(editor: DocumentEditor): boolean
  enabledInViewMode?: boolean
}

/** What `items` accepts: a built-in control name or a button of your own. */
export type ToolbarEntry = ToolbarItem | CustomToolbarItem

/** The default order of the controls. */
export const DEFAULT_TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  'heading',
  'separator',
  'fontFamily',
  'fontSize',
  'separator',
  'bold',
  'italic',
  'underline',
  'strike',
  'clearFormat',
  'separator',
  'textColor',
  'code',
  'separator',
  'alignLeft',
  'alignCenter',
  'alignRight',
  'alignDistribute',
  'separator',
  'bulletList',
  'orderedList',
  'indentDecrease',
  'indentIncrease',
  'separator',
  'blockquote',
  'horizontalRule',
  'table',
  'separator',
  'lineSpacing',
  'pageSize',
  'margins',
  'headerFooter',
  'differentFirstPage',
  'pageNumberField',
  'pageCountField',
  'headerFooterClose',
  'separator',
  'undo',
  'redo',
  'separator',
  'mode',
]

/** Every visible text of the toolbar (tooltips and menu entries). English by default; pass `labels` to translate. */
export interface ToolbarLabels {
  toolbar: string
  bold: string
  italic: string
  underline: string
  strike: string
  /** Removes bold, italic, underline, strikethrough, font and size from the selection. */
  clearFormat: string
  alignLeft: string
  alignCenter: string
  alignRight: string
  alignDistribute: string
  /** Name of the paragraph / heading menu (tooltip and accessible name). */
  heading: string
  /** The menu entry and the read-out for a normal paragraph. */
  paragraph: string
  /** Menu entries of the heading menu read "Heading 1" ... "Heading 6": this is the word before the number. */
  headingLevel: string
  textColor: string
  code: string
  bulletList: string
  orderedList: string
  indentDecrease: string
  indentIncrease: string
  blockquote: string
  horizontalRule: string
  table: string
  /** The menu entry that opens the fields for the rows and columns of the table. `{rows}` and `{cols}` (if present) are replaced by the default size (option `tableSize`). */
  insertTable: string
  /** Caption of the rows field of that form; `{max}` is replaced by the most rows (option `tableMaxSize`). */
  tableRows: string
  /** Caption of the columns field of that form; `{max}` is replaced by the most columns (option `tableMaxSize`). */
  tableColumns: string
  /** The button of that form that inserts the table. */
  tableInsert: string
  /** The name of the size grid at the top of the table menu, and the line over it while no cell is chosen (option `tablePicker`). */
  tablePicker: string
  /** The line over the size grid while cells are chosen: `{rows}` and `{cols}` are the numbers of the chosen cells. */
  tablePickerSize: string
  addRowAfter: string
  addColumnAfter: string
  deleteRow: string
  deleteColumn: string
  mergeCells: string
  splitCell: string
  toggleHeaderRow: string
  toggleRepeatHeader: string
  deleteTable: string
  undo: string
  redo: string
  lineSpacing: string
  margins: string
  /** The page size button and the headings and fields of its menu. */
  pageSize: string
  orientation: string
  portrait: string
  landscape: string
  paper: string
  pageWidth: string
  pageHeight: string
  /**
   * Switch for the page numbers at the foot of every page. Since 0.30.0 it is an entry of the "Header & footer" menu (the separate button, item `pageNumbers`,
   * is no longer in the default bar but still works when it is listed in `items`).
   */
  pageNumbers: string
  /** The same entry of the menu while the document has a footer: it puts the page number field into the footer (and does not put a second one there). */
  pageNumberInFooter: string
  /** Tooltip of the page number button while the document has a footer (the number is then a field in the footer, see `DocumentEditor.hasFooterContent`). */
  pageNumbersInFooter: string
  /** The menu of the header and the footer (since 0.30.0), its entries, and the buttons that appear while one is open. */
  headerFooter: string
  editHeader: string
  editFooter: string
  /** The switch of page 1 having its own header and footer (`layout.differentFirstPage`): a menu entry, and a button while a header or footer is open. */
  differentFirstPage: string
  removeHeader: string
  removeFooter: string
  /** The buttons that put the number of the page, and the number of pages, into the header or footer at the caret. */
  pageNumberField: string
  pageCountField: string
  /** Leaves the header or footer that is open (the Esc key does the same). */
  headerFooterClose: string
  fontSize: string
  fontFamily: string
  /** The menu entry that removes the font again. */
  defaultValue: string
  /** Shown in the font size control when the selection holds more than one size. */
  mixedSizes: string
  /** Last entry of the margins and line spacing menus: opens fields for your own value. */
  custom: string
  marginTop: string
  marginRight: string
  marginBottom: string
  marginLeft: string
  customLineSpacing: string
  /** The switch under the line spacing values (`layout.widowControl`). */
  widowControl: string
  groupThai: string
  groupInternational: string
  view: string
  edit: string
  mode: string
}

export const DEFAULT_LABELS: ToolbarLabels = {
  toolbar: 'Formatting',
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strike: 'Strikethrough',
  clearFormat: 'Clear formatting',
  alignLeft: 'Align left',
  alignCenter: 'Center',
  alignRight: 'Align right',
  alignDistribute: 'Distribute (Thai justify)',
  heading: 'Text style',
  paragraph: 'Paragraph',
  headingLevel: 'Heading',
  textColor: 'Text color',
  code: 'Inline code',
  bulletList: 'Bullet list',
  orderedList: 'Numbered list',
  indentDecrease: 'Decrease indent',
  indentIncrease: 'Increase indent',
  blockquote: 'Block quote',
  horizontalRule: 'Horizontal line',
  table: 'Table',
  insertTable: 'Insert table\u2026',
  tableRows: 'Rows (1 \u2013 {max})',
  tableColumns: 'Columns (1 \u2013 {max})',
  tableInsert: 'Insert',
  tablePicker: 'Choose the size of the table',
  tablePickerSize: '{rows} \u00d7 {cols}',
  addRowAfter: 'Add row below',
  addColumnAfter: 'Add column to the right',
  deleteRow: 'Delete row',
  deleteColumn: 'Delete column',
  mergeCells: 'Merge cells',
  splitCell: 'Split cell',
  toggleHeaderRow: 'Header row on / off',
  toggleRepeatHeader: 'Repeat header row on every page',
  deleteTable: 'Delete table',
  undo: 'Undo',
  redo: 'Redo',
  lineSpacing: 'Line spacing',
  margins: 'Page margins',
  pageSize: 'Page size',
  orientation: 'Orientation',
  portrait: 'Portrait',
  landscape: 'Landscape',
  paper: 'Paper',
  pageWidth: 'Width (mm)',
  pageHeight: 'Height (mm)',
  pageNumbers: 'Page numbers',
  pageNumberInFooter: 'Page number in footer',
  pageNumbersInFooter: 'The page number is in the footer: put or remove the page number field there',
  headerFooter: 'Header & footer',
  editHeader: 'Edit header',
  editFooter: 'Edit footer',
  differentFirstPage: 'Different first page',
  removeHeader: 'Remove header',
  removeFooter: 'Remove footer',
  pageNumberField: 'Insert page number',
  pageCountField: 'Insert number of pages',
  headerFooterClose: 'Close header and footer (Esc)',
  fontSize: 'Font size',
  fontFamily: 'Font',
  defaultValue: 'Default',
  mixedSizes: 'Mixed sizes',
  custom: 'Custom\u2026',
  marginTop: 'Top (mm)',
  marginRight: 'Right (mm)',
  marginBottom: 'Bottom (mm)',
  marginLeft: 'Left (mm)',
  customLineSpacing: 'Line spacing (0.8 \u2013 3)',
  widowControl: 'Prevent single lines at page breaks',
  groupThai: 'Thai fonts',
  groupInternational: 'International fonts',
  view: 'View (read only)',
  edit: 'Edit',
  mode: 'Mode',
}

/** A paper choice in the page size menu. A paper of your own: `size: 'custom'` with `widthMm` and `heightMm` (portrait). */
export interface PageSizeOption {
  label: string
  size: PageSize
  widthMm?: number
  heightMm?: number
}

export const DEFAULT_PAGE_SIZES: readonly PageSizeOption[] = [
  { label: 'A4', size: 'A4' },
  { label: 'A5', size: 'A5' },
  { label: 'A3', size: 'A3' },
  { label: 'Letter', size: 'Letter' },
  { label: 'Legal', size: 'Legal' },
]

/** A margin choice in the margins menu: the same value (in mm) is used for all four sides. */
export interface MarginPreset {
  label: string
  /** The same margin on all four sides. */
  mm?: number
  /** Or a margin for each side (used instead of `mm` when given). */
  marginsMm?: { top: number; right: number; bottom: number; left: number }
}

/** The margin choices of a word processor (values from `PAGE_MARGIN_PRESETS`). */
export const DEFAULT_MARGIN_PRESETS: readonly MarginPreset[] = [
  { label: 'Normal', marginsMm: PAGE_MARGIN_PRESETS.normal },
  { label: 'Narrow', marginsMm: PAGE_MARGIN_PRESETS.narrow },
  { label: 'Moderate', marginsMm: PAGE_MARGIN_PRESETS.moderate },
  { label: 'Wide', marginsMm: PAGE_MARGIN_PRESETS.wide },
  { label: 'Office 2003', marginsMm: PAGE_MARGIN_PRESETS.office2003 },
]

/** A choice in the text colour menu. `value` is any plain CSS colour (`#d93025`, `rgb(...)`, `red`). */
export interface TextColorOption {
  label: string
  value: string
}

/** The text colours of the menu. The first entry of the menu, "Default", removes the colour again. */
export const DEFAULT_TEXT_COLORS: readonly TextColorOption[] = [
  { label: 'Black', value: '#000000' },
  { label: 'Dark gray', value: '#595959' },
  { label: 'Red', value: '#d93025' },
  { label: 'Orange', value: '#e8710a' },
  { label: 'Green', value: '#188038' },
  { label: 'Blue', value: '#1a73e8' },
  { label: 'Purple', value: '#8e24aa' },
]

export const DEFAULT_LINE_SPACINGS: readonly number[] = [1, 1.15, 1.5, 2]

/** The size (pt) of text that has no size of its own. Choosing it in the menu removes the size again. */
export const DEFAULT_FONT_SIZE_PT = 16

/** The sizes (pt) of the font size menu. */
export const DEFAULT_FONT_SIZES: readonly number[] = FONT_SIZE_PRESETS_PT

/** The range (pt) of a size typed into the font size box: 1 to 72. A document can hold sizes up to 400 pt (`FONT_SIZE_MAX_PT`), set by code. */
export const DEFAULT_FONT_SIZE_RANGE: Readonly<{ min: number; max: number }> = { min: 1, max: 72 }

export interface ToolbarOptions {
  /** Container the toolbar renders into. Its previous children are left alone; the toolbar only adds its own node. */
  element: HTMLElement
  /** The editor the toolbar controls. */
  editor: DocumentEditor
  /**
   * Which controls to show and in which order, built-in names and your own buttons mixed. Default: all of the built-in
   * ones (see `DEFAULT_TOOLBAR_ITEMS`).
   */
  items?: readonly ToolbarEntry[]
  /**
   * Font menu. Default: `DEFAULT_FONTS` (Thai and international fonts, names only). Replace it, filter it or extend it:
   * `fonts: [...DEFAULT_FONTS, { label: 'My Font', family: '"My Font", sans-serif', source: 'custom', group: 'Brand' }]`.
   */
  fonts?: readonly FontOption[]
  /** Menu headings of font groups. `thai` and `international` default to `labels.groupThai` / `labels.groupInternational`. */
  fontGroupLabels?: Readonly<Record<string, string>>
  /** Order of the font groups in the menu. Default: `['thai', 'international']`, then other groups as they appear in `fonts`. */
  fontGroupOrder?: readonly string[]
  /**
   * Replace any built-in icon with your own markup (a whole `<svg>…</svg>` string, 24 x 24 grid, `currentColor` recommended).
   * Icons you do not list keep the built-in drawing.
   */
  icons?: Partial<Record<IconName, string>>
  /** Sizes in pt for the font size menu. Default: `DEFAULT_FONT_SIZES` (5 to 72, as in a word processor). */
  fontSizes?: readonly number[]
  /**
   * The range in pt of a size typed into the font size box: `{ min, max }`, default 1 to 72 (`DEFAULT_FONT_SIZE_RANGE`). A typed size
   * outside it is cut to it. The range is kept inside 1 to 400 (`FONT_SIZE_MIN_PT`, `FONT_SIZE_MAX_PT`), the limits of the document.
   * It does not limit sizes that the document already has or that code sets.
   */
  fontSizeRange?: { min?: number; max?: number }
  /** The size (pt) of text without a size of its own, shown as such in the control; picking it removes the size. Default 16. */
  defaultFontSize?: number
  /** Colours of the text colour menu. Default: `DEFAULT_TEXT_COLORS`. */
  colors?: readonly TextColorOption[]
  /**
   * The size that the fields of "Insert table..." show first, whether the new table has a header row, and whether it repeats that row
   * on every page: `{ rows, cols, headerRow, repeatHeader }`. Default 3 rows, 3 columns, a header row that does not repeat (`TABLE_DEFAULT_SIZE`). A missing or invalid part keeps its default; rows are cut to 1..100
   * and columns to 1..20. `{rows}` and `{cols}` in `labels.insertTable` (if you use them) are replaced by the numbers.
   */
  tableSize?: TableSize
  /**
   * The most rows and columns that "Insert table..." accepts: `{ rows, cols }`, default 20 x 20. Bigger numbers typed into its fields are
   * cut to this. Rows can be set up to 100 (`TABLE_SIZE_LIMITS.rows`) and columns up to 20 (`TABLE_SIZE_LIMITS.cols`), which is the
   * most that a table made by code can have as well. The grid has its own size (`tablePicker`).
   */
  tableMaxSize?: TableMaxSize
  /**
   * The grid at the top of the table menu: move over it (or press and drag, on a touch screen) to choose the rows and columns, then
   * click (or let go) to insert a table of that size, as in Word. Its first `rows` x `cols` cells show at once (default 8 x 8) and
   * the grid grows by a row or column while the pointer is on its last one, up to `maxRows` x `maxCols` (default 8 x 8: it does not
   * grow; give a larger maximum to let it grow). Rows are cut to 1..100 and columns to 1..20, a missing or invalid part keeps its
   * default, and a maximum below the first size is raised to it. The header row of the new table follows `tableSize.headerRow`. `false` leaves the grid out (the entry "Insert table" stays).
   * Colours and size: CSS `--ddt-tb-picker-cell`, `--ddt-tb-picker-line`, `--ddt-tb-picker-fill`; texts: `labels.tablePicker` and
   * `labels.tablePickerSize`.
   */
  tablePicker?: TablePickerOptions | false
  /**
   * How many tables may stand inside each other where the caret is: 1 = no table inside a table, 2 (default) = a table
   * inside a cell of a table, `Infinity` = no limit. Pages are cut inside a table that stands in a cell of another one, but not
   * one level deeper, so a third level can run over the margins of a page where the outer rows are cut.
   */
  tableMaxDepth?: number
  /**
   * Whether the table menu has the entry "Repeat header row on every page" (`labels.toggleRepeatHeader`): it switches the setting for the
   * table the caret is in (a table at the top level that has a header row), and shows a tick while it is on. Default true; `false`
   * leaves the entry out (the setting can still be made by code with `setRepeatHeader`, and by `tableSize.repeatHeader` for new tables).
   * Tables never repeat their header unless this setting is on for them; the editor option `repeatTableHeaders: false` switches the
   * copies off for every table.
   */
  tableRepeatHeader?: boolean
  lineSpacings?: readonly number[]
  marginPresets?: readonly MarginPreset[]
  /** The papers of the page size menu (its "Custom" entry is always there). Default: `DEFAULT_PAGE_SIZES`. */
  pageSizes?: readonly PageSizeOption[]
  labels?: Partial<ToolbarLabels>
  /**
   * Called when the user presses the view / edit switch. Without it, the toolbar switches the editor itself
   * (`editor.setEditable`). Give it when something else owns the mode (a framework, the web component).
   */
  onModeChange?: (mode: ToolbarMode) => void
  /**
   * Load the open fonts of the font menu from Google Fonts. Default false, because that makes the visitor's browser
   * contact Google. Without it, a font that is not installed on the computer simply falls back to another font.
   */
  webFonts?: boolean
  /** Set false if you load `toolbarCss` yourself. Default true. */
  injectStyles?: boolean
}

/** The size of the grid of the table menu (option `tablePicker`). */
export interface TablePickerOptions {
  /** Rows shown at first. Default 8. */
  rows?: number
  /** Columns shown at first. Default 8. */
  cols?: number
  /** The most rows the grid can grow to. Default 8 (no growth). */
  maxRows?: number
  /** The most columns the grid can grow to. Default 8 (no growth). */
  maxCols?: number
}

/** The most rows and columns that the form "Insert table..." accepts (option `tableMaxSize`). */
export interface TableMaxSize {
  /** Default 20, at most 100. */
  rows?: number
  /** Default 20, at most 20. */
  cols?: number
}

export interface Toolbar {
  /**
   * Redraws the pressed / disabled states (also the view / edit switch, which follows `editor.setEditable`).
   * Called automatically after every editor change; call it yourself after `setEditable` if you need it at once.
   */
  update(): void
  /** The toolbar's own node (a child of `options.element`). */
  readonly element: HTMLElement
  /** Removes the DOM, the listeners and (when last user) the injected `<style>`. Idempotent. */
  destroy(): void
}

declare global {
  /** Tells `<docs-designer-template>`'s `toolbarOptions` property which keys are valid (see `ElementToolbarOptions`). */
  interface DocsDesignerToolbarRegistry {
    options: Omit<ToolbarOptions, 'element' | 'editor' | 'onModeChange'>
  }
}

import type { DocumentEditor } from '../core/index.js'
import type { FontOption } from './fonts.js'
import type { IconName } from './icons.js'

export type ToolbarMode = 'edit' | 'view'

/** One control of the toolbar. `'separator'` draws a thin vertical line. */
export type ToolbarItem =
  | 'fontFamily'
  | 'fontSize'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'clearFormat'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'alignDistribute'
  | 'lineSpacing'
  | 'margins'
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
  'fontFamily',
  'fontSize',
  'separator',
  'bold',
  'italic',
  'underline',
  'strike',
  'clearFormat',
  'separator',
  'alignLeft',
  'alignCenter',
  'alignRight',
  'alignDistribute',
  'separator',
  'lineSpacing',
  'margins',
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
  undo: string
  redo: string
  lineSpacing: string
  margins: string
  fontSize: string
  fontFamily: string
  /** The menu entry that removes the font / font size again. */
  defaultValue: string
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
  undo: 'Undo',
  redo: 'Redo',
  lineSpacing: 'Line spacing',
  margins: 'Page margins',
  fontSize: 'Font size',
  fontFamily: 'Font',
  defaultValue: 'Default',
  groupThai: 'Thai fonts',
  groupInternational: 'International fonts',
  view: 'View (read only)',
  edit: 'Edit',
  mode: 'Mode',
}

/** A margin choice in the margins menu: the same value (in mm) is used for all four sides. */
export interface MarginPreset {
  label: string
  mm: number
}

export const DEFAULT_MARGIN_PRESETS: readonly MarginPreset[] = [
  { label: 'Narrow', mm: 12.7 },
  { label: 'Normal', mm: 20 },
  { label: 'Moderate', mm: 25.4 },
  { label: 'Wide', mm: 38.1 },
]

export const DEFAULT_LINE_SPACINGS: readonly number[] = [1, 1.15, 1.3, 1.5, 2]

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
  /** Sizes in pt for the font size menu. Default: the presets of a word processor. */
  fontSizes?: readonly number[]
  lineSpacings?: readonly number[]
  marginPresets?: readonly MarginPreset[]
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

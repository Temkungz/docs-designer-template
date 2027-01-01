import type { ChainedCommands, Editor } from '@tiptap/core'
import { canInsertTable, FONT_SIZE_MAX_PT, FONT_SIZE_MIN_PT, insertTable, normalizeTableMaxDepth, normalizeTableSize, normalizeTextAlign, repeatHeaderState, TABLE_SIZE_LIMITS, type TextAlignment } from '../core/index.js'
import { CUSTOM_PAGE_MAX_MM, CUSTOM_PAGE_MIN_MM, PAGE_LINE_HEIGHT_MAX, PAGE_LINE_HEIGHT_MIN, PAGE_MARGIN_MAX_MM, PAGE_MARGIN_MIN_MM, pageSizeMm, shortcutLabel, type PageLayout, type PageMarginsMm } from '../spec/index.js'
import { DEFAULT_FONTS, findFontByFamily, loadGoogleFonts, type FontOption } from './fonts.js'
import { fitIconMarkup, iconSvg, type IconName } from './icons.js'
import { toolbarCss } from './css.js'
import {
  DEFAULT_FONT_SIZES,
  DEFAULT_FONT_SIZE_PT,
  DEFAULT_FONT_SIZE_RANGE,
  DEFAULT_LABELS,
  DEFAULT_LINE_SPACINGS,
  DEFAULT_MARGIN_PRESETS,
  DEFAULT_PAGE_SIZES,
  DEFAULT_TEXT_COLORS,
  DEFAULT_TOOLBAR_ITEMS,
  type CustomToolbarItem,
  type MarginPreset,
  type PageSizeOption,
  type TableMaxSize,
  type TablePickerOptions,
  type Toolbar,
  type ToolbarEntry,
  type ToolbarItem,
  type ToolbarMode,
  type ToolbarOptions,
} from './types.js'

// ---- styles: one <style> per document, removed when the last toolbar of that document is destroyed ------------------

const styleUsers = new WeakMap<Document, number>()

function mountToolbarStyles(doc: Document): () => void {
  const count = styleUsers.get(doc) ?? 0
  styleUsers.set(doc, count + 1)
  if (count === 0 && !doc.head.querySelector('style[data-ddt-toolbar]')) {
    const style = doc.createElement('style')
    style.setAttribute('data-ddt-toolbar', '')
    style.textContent = toolbarCss
    doc.head.appendChild(style)
  }
  let released = false
  return () => {
    if (released) return
    released = true
    const left = (styleUsers.get(doc) ?? 1) - 1
    styleUsers.set(doc, left)
    if (left <= 0) doc.head.querySelector('style[data-ddt-toolbar]')?.remove()
  }
}

// ---- a tiny drop-down menu -------------------------------------------------------------------------------------------

type Entry =
  | { kind: 'heading'; label: string }
  /** `toggle`: an on / off setting. `action`: a command, not a value that can be chosen (`checked` then only marks it as the current one). */
  | { kind: 'item'; value: string; label: string; checked: boolean; fontFamily?: string; disabled?: boolean; swatch?: string; toggle?: boolean; action?: boolean }
  /** A menu entry that, when chosen, fills the panel with fields of its own (`fill`) instead of closing it. */
  | { kind: 'form'; label: string; checked: boolean; disabled?: boolean; action?: boolean; fill: (panel: HTMLElement, close: () => void) => void }
  /** The grid of the table menu: `choose` gets the rows and columns of the cells the pointer let go on. */
  | ({ kind: 'picker' } & PickerSpec)

interface Dropdown {
  root: HTMLElement
  trigger: HTMLButtonElement
  close(): void
  destroy(): void
}

/** What the size grid needs: the cells it shows first, how far it may grow, its texts and what happens when a size is chosen. */
interface PickerSpec {
  rows: number
  cols: number
  maxRows: number
  maxCols: number
  disabled: boolean
  /** The accessible name of the grid, and the line over it while no cell is chosen. */
  hint: string
  /** The line over the grid while cells are chosen; `{rows}` and `{cols}` are replaced. */
  sizeLabel: string
  choose: (rows: number, cols: number) => void
}

/**
 * The grid of the table menu (a Word-like size chooser). The cell under the pointer is worked out from the pointer's position and not
 * from the event's target: a touch is captured by the element it began on, so the target never changes while a finger drags. The grid
 * grows by a row or column when the pointer is on its last one, up to the maximum; letting go more than one cell outside it cancels.
 * Keyboard: the arrow keys choose, Enter or Space inserts. `pick` runs after the size is chosen (the menu closes there).
 */
function createTablePicker(doc: Document, spec: PickerSpec, pick: (rows: number, cols: number) => void): HTMLElement {
  let rows = spec.rows
  let cols = spec.cols
  let selRows = 0
  let selCols = 0
  let dragging = false
  const box = doc.createElement('div')
  box.className = 'ddt-tb-picker'
  const readout = doc.createElement('div')
  readout.className = 'ddt-tb-picker-label'
  readout.setAttribute('aria-live', 'polite')
  const grid = doc.createElement('div')
  grid.className = 'ddt-tb-picker-grid'
  grid.setAttribute('role', 'group')
  grid.setAttribute('aria-label', spec.hint)
  grid.dataset.maxCols = String(spec.maxCols)
  box.append(readout, grid)
  const clamp = (value: number, max: number): number => Math.min(max, Math.max(1, value))

  const paint = (): void => {
    readout.textContent = selRows > 0 ? spec.sizeLabel.replace('{rows}', String(selRows)).replace('{cols}', String(selCols)) : spec.hint
    const cells = grid.children
    for (let i = 0; i < cells.length; i++) cells[i]?.classList.toggle('ddt-tb-picker-on', Math.floor(i / cols) < selRows && i % cols < selCols)
  }
  const build = (): void => {
    grid.textContent = ''
    grid.style.setProperty('--ddt-tb-picker-cols', String(cols))
    for (let i = 0; i < rows * cols; i++) {
      const cell = doc.createElement('span')
      cell.className = 'ddt-tb-picker-cell'
      grid.appendChild(cell)
    }
    paint()
  }
  build()

  if (spec.disabled) {
    box.classList.add('ddt-tb-picker-off')
    grid.setAttribute('aria-disabled', 'true')
    return box
  }
  grid.tabIndex = 0

  /** Chooses the cells from (1, 1) to this one; the grid grows by one row or column while the choice is on its last one. */
  const select = (row: number, col: number): void => {
    const grown = (row >= rows && rows < spec.maxRows) || (col >= cols && cols < spec.maxCols)
    selRows = row === 0 ? 0 : clamp(row, spec.maxRows)
    selCols = col === 0 ? 0 : clamp(col, spec.maxCols)
    if (grown) {
      rows = Math.min(spec.maxRows, Math.max(rows, selRows + 1))
      cols = Math.min(spec.maxCols, Math.max(cols, selCols + 1))
      build()
    } else paint()
  }
  /** The cell under the pointer as [row, col] (1-based), null when it is more than one cell outside the grid. */
  const cellAt = (event: MouseEvent): [number, number] | null => {
    const rect = grid.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const w = rect.width / cols
    const h = rect.height / rows
    const dx = event.clientX - rect.left
    const dy = event.clientY - rect.top
    if (dx < -w || dy < -h || dx > rect.width + w || dy > rect.height + h) return null
    return [clamp(Math.floor(dy / h) + 1, rows), clamp(Math.floor(dx / w) + 1, cols)]
  }
  const move = (event: MouseEvent): void => {
    const at = cellAt(event)
    if (at) select(at[0], at[1])
    else if (dragging) select(0, 0)
  }

  // Pressing on a grid must not take the focus (and the caret) from the editor, as for the buttons of the bar.
  grid.addEventListener('mousedown', (event) => event.preventDefault())
  grid.addEventListener('pointermove', move)
  grid.addEventListener('pointerleave', () => {
    if (!dragging) select(0, 0)
  })
  grid.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    dragging = true
    try {
      grid.setPointerCapture(event.pointerId)
    } catch {
      // no capture (the pointer is gone): the move events of the grid are enough
    }
    move(event)
  })
  grid.addEventListener('pointerup', (event) => {
    if (!dragging) return
    dragging = false
    const at = cellAt(event)
    if (!at) return select(0, 0)
    select(at[0], at[1])
    pick(selRows, selCols)
  })
  grid.addEventListener('pointercancel', () => {
    dragging = false
    select(0, 0)
  })
  grid.addEventListener('keydown', (event) => {
    const step: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    const delta = step[event.key]
    if (delta) {
      event.preventDefault()
      select(Math.max(1, selRows + delta[0]), Math.max(1, selCols + delta[1]))
    } else if ((event.key === 'Enter' || event.key === ' ') && selRows > 0) {
      event.preventDefault()
      pick(selRows, selCols)
    }
  })
  grid.addEventListener('blur', () => select(0, 0))
  return box
}

function createDropdown(
  doc: Document,
  trigger: HTMLButtonElement,
  panelLabel: string,
  entries: () => Entry[],
  onPick: (value: string) => void,
  checkIcon: string,
): Dropdown {
  const root = doc.createElement('div')
  root.className = 'ddt-tb-dd'
  const panel = doc.createElement('div')
  panel.className = 'ddt-tb-panel'
  panel.setAttribute('role', 'menu')
  panel.setAttribute('aria-label', panelLabel)
  panel.hidden = true
  trigger.setAttribute('aria-haspopup', 'menu')
  trigger.setAttribute('aria-expanded', 'false')
  root.append(trigger, panel)

  let isOpen = false
  const onOutside = (event: Event): void => {
    if (!root.contains(event.target as Node)) close()
  }
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      close()
      trigger.focus()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    // The size grid of the table menu uses the arrow keys itself.
    if ((event.target as Element).closest?.('.ddt-tb-picker')) return
    const items = [...panel.querySelectorAll<HTMLButtonElement>('.ddt-tb-item:not(:disabled)')]
    if (items.length === 0) return
    event.preventDefault()
    const at = items.indexOf(doc.activeElement as HTMLButtonElement)
    // With nothing focused yet (`at` = -1), ArrowDown starts at the first entry and ArrowUp at the last.
    const next = event.key === 'ArrowDown' ? (at + 1) % items.length : at <= 0 ? items.length - 1 : at - 1
    items[next]?.focus()
  }

  function render(): void {
    panel.textContent = ''
    const list = entries()
    // A menu with a size grid is taller than the usual 320 px and must not scroll (the pointer drags over the grid).
    panel.classList.toggle('ddt-tb-panel-tall', list.some((entry) => entry.kind === 'picker'))
    for (const entry of list) {
      if (entry.kind === 'picker') {
        panel.appendChild(
          createTablePicker(doc, entry, (rows, cols) => {
            close()
            entry.choose(rows, cols)
          }),
        )
        continue
      }
      if (entry.kind === 'heading') {
        const heading = doc.createElement('div')
        heading.className = 'ddt-tb-heading'
        heading.textContent = entry.label
        panel.appendChild(heading)
        continue
      }
      const item = doc.createElement('button')
      item.type = 'button'
      item.className = 'ddt-tb-item'
      // A screen reader reads a command as a command, one of a set of values as a choice and an on / off setting as a check box.
      item.setAttribute('role', entry.action ? 'menuitem' : entry.kind === 'item' && entry.toggle ? 'menuitemcheckbox' : 'menuitemradio')
      if (!entry.action) item.setAttribute('aria-checked', String(entry.checked))
      else if (entry.checked) item.setAttribute('aria-current', 'true')
      if (entry.kind === 'form') {
        const formTick = doc.createElement('span')
        formTick.className = 'ddt-tb-tick'
        if (entry.checked) formTick.innerHTML = checkIcon
        const formText = doc.createElement('span')
        formText.textContent = entry.label
        item.append(formTick, formText)
        if (entry.disabled) item.disabled = true
        item.addEventListener('click', () => {
          panel.textContent = ''
          entry.fill(panel, close)
          keepInWindow()
          panel.querySelector<HTMLElement>('input')?.focus()
        })
        panel.appendChild(item)
        continue
      }
      if (entry.disabled) item.disabled = true
      const tick = doc.createElement('span')
      tick.className = 'ddt-tb-tick'
      if (entry.checked) tick.innerHTML = checkIcon
      const text = doc.createElement('span')
      text.textContent = entry.label
      if (entry.fontFamily) text.style.fontFamily = entry.fontFamily
      item.append(tick)
      if (entry.swatch !== undefined) {
        const swatch = doc.createElement('span')
        swatch.className = 'ddt-tb-swatch'
        if (entry.swatch) swatch.style.background = entry.swatch
        item.append(swatch)
      }
      item.append(text)
      item.addEventListener('click', () => {
        close()
        onPick(entry.value)
      })
      panel.appendChild(item)
    }
  }

  /**
   * A menu of a button near the right edge of the window moves left so that all of it can be seen. A size grid grows to the right while it
   * is used, so the room it may need at its largest is kept free from the start (the menu must not move under the pointer later).
   * Called when the menu opens and again when a form has replaced its content (the form can be wider than the menu was).
   */
  function keepInWindow(): void {
    panel.style.left = ''
    const rect = panel.getBoundingClientRect()
    const grid = panel.querySelector<HTMLElement>('.ddt-tb-picker-grid')
    const gridRect = grid?.getBoundingClientRect()
    const cols = Number(grid?.style.getPropertyValue('--ddt-tb-picker-cols')) || 0
    const growth = gridRect && cols > 0 ? Math.max(0, Number(grid?.dataset.maxCols) - cols) * (gridRect.width / cols) : 0
    const right = rect.right + (Number.isFinite(growth) ? growth : 0)
    const room = doc.documentElement.clientWidth - 4
    if (room > 0 && right > room) panel.style.left = `${Math.max(room - right, 4 - rect.left)}px`
  }

  function open(): void {
    if (isOpen || trigger.disabled) return
    render()
    panel.hidden = false
    keepInWindow()
    isOpen = true
    trigger.setAttribute('aria-expanded', 'true')
    doc.addEventListener('pointerdown', onOutside, true)
    doc.addEventListener('keydown', onKey, true)
  }

  function close(): void {
    if (!isOpen) return
    panel.hidden = true
    isOpen = false
    trigger.setAttribute('aria-expanded', 'false')
    doc.removeEventListener('pointerdown', onOutside, true)
    doc.removeEventListener('keydown', onKey, true)
  }

  trigger.addEventListener('click', (event) => {
    if (isOpen) return close()
    open()
    // Opened with the keyboard (Enter or Space report no click count): the focus goes into the menu.
    if (event.detail === 0) panel.querySelector<HTMLButtonElement>('.ddt-tb-item:not(:disabled)')?.focus()
  })
  // Tabbing out closes the menu. Without a `relatedTarget` the focus did not go to another control (a click on the panel itself, or
  // the panel replacing its content), so the menu stays; clicks outside are handled by `onOutside`.
  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !root.contains(event.relatedTarget as Node)) close()
  })
  return { root, trigger, close, destroy: close }
}

/** The four margins of a preset (a single `mm` is the same on every side). */
function presetMargins(preset: MarginPreset): PageMarginsMm {
  if (preset.marginsMm) return preset.marginsMm
  const mm = preset.mm ?? 0
  return { top: mm, right: mm, bottom: mm, left: mm }
}

/** `12.7` when all sides are equal, `25.4 / 19.05` for top-bottom / left-right, else top / right / bottom / left. */
function describeMargins(m: PageMarginsMm): string {
  if (m.top === m.right && m.top === m.bottom && m.top === m.left) return String(m.top)
  if (m.top === m.bottom && m.left === m.right) return `${m.top} / ${m.left}`
  return `${m.top} / ${m.right} / ${m.bottom} / ${m.left}`
}

/**
 * A labelled number field for the "Custom" form of a menu. The editor is updated while typing, values are clamped to `min` / `max`;
 * `read` gives the value in use, which the field shows again after Enter or when it is left. With `on: 'change'` the value is only
 * used when it is finished (Enter, leaving the field, the arrows): half a typed paper width would already lay the document out again.
 */
function numberField(doc: Document, label: string, read: () => number, min: number, max: number, step: number, onValue: (value: number) => void, on: 'input' | 'change' = 'input'): HTMLElement {
  const row = doc.createElement('label')
  row.className = 'ddt-tb-field'
  const caption = doc.createElement('span')
  caption.textContent = label
  const input = doc.createElement('input')
  input.type = 'number'
  input.min = String(min)
  input.max = String(max)
  input.step = String(step)
  const showValueInUse = (): void => {
    input.value = String(read())
  }
  showValueInUse()
  input.addEventListener(on, () => {
    const next = Number(input.value)
    if (input.value !== '' && Number.isFinite(next)) onValue(Math.min(max, Math.max(min, next)))
  })
  input.addEventListener('change', showValueInUse)
  input.addEventListener('blur', showValueInUse)
  row.append(caption, input)
  return row
}

// ---- the toolbar ---------------------------------------------------------------------------------------------------------

interface Control {
  /** `editable`: the editor accepts changes. `available`: editable and the user has put the caret or a selection on the page. */
  update(tiptap: Editor, editable: boolean, available: boolean): void
}

/**
 * The shortcut shown in a tooltip, written for the reader's system (`⌘B` on a Mac, `Ctrl+B` elsewhere). The list of shortcuts is
 * `DEFAULT_SHORTCUTS` (src/spec); the editor binds the same keys.
 */
/** Whether a stored header or footer set (a document of paragraphs) holds a page number field anywhere in it. */
function footerSetHasNumber(set: unknown): boolean {
  if (!set || typeof set !== 'object') return false
  const node = set as { type?: unknown; content?: unknown }
  if (node.type === 'pageNumber') return true
  return Array.isArray(node.content) && node.content.some(footerSetHasNumber)
}

/** Whether the footer has a page number field in a set that is shown (the first page's or the shared one). */
function footerHasNumber(footer: { default?: unknown; first?: unknown } | undefined): boolean {
  return !!footer && (footerSetHasNumber(footer.default) || footerSetHasNumber(footer.first))
}

const shortcutHint = (id: string): string => shortcutLabel(id)

/** True when part, but not all, of the selected text carries the mark (the button then shows a "mixed" state). */
function markIsMixed(tiptap: Editor, name: string): boolean {
  const { from, to, empty } = tiptap.state.selection
  if (empty) return false
  const type = tiptap.state.schema.marks[name]
  if (!type) return false
  return tiptap.state.doc.rangeHasMark(from, to, type) && !tiptap.isActive(name)
}

/** The sizes (pt) of the selected text: a caret has one, a selection can have several. Text without a size counts as `defaultPt`. */
function selectionFontSizes(tiptap: Editor, defaultPt: number): Set<number> {
  const sizes = new Set<number>()
  const { from, to, empty, $from } = tiptap.state.selection
  const sizeOf = (marks: readonly { type: { name: string }; attrs: Record<string, unknown> }[]): number => {
    const style = marks.find((mark) => mark.type.name === 'textStyle')
    const value = style?.attrs.fontSize
    return typeof value === 'number' ? value : defaultPt
  }
  if (empty) {
    sizes.add(sizeOf(tiptap.state.storedMarks ?? $from.marks()))
    return sizes
  }
  tiptap.state.doc.nodesBetween(from, to, (node) => {
    if (node.isText) sizes.add(sizeOf(node.marks))
    return true
  })
  if (sizes.size === 0) sizes.add(defaultPt)
  return sizes
}

/** The alignment shared by every text block of the selection (left when nothing is set), or null when they differ. */
function currentAlignment(tiptap: Editor): TextAlignment | null {
  const { from, to } = tiptap.state.selection
  const found = new Set<TextAlignment>()
  tiptap.state.doc.nodesBetween(from, Math.max(from, to), (node) => {
    if (node.isTextblock) {
      found.add(normalizeTextAlign(node.attrs.textAlign) ?? 'left')
      return false
    }
    return true
  })
  if (found.size === 0) return 'left'
  return found.size === 1 ? ([...found][0] ?? 'left') : null
}

const MARK_COMMANDS: Record<'bold' | 'italic' | 'underline' | 'strike', (chain: ChainedCommands) => ChainedCommands> = {
  bold: (chain) => chain.toggleBold(),
  italic: (chain) => chain.toggleItalic(),
  underline: (chain) => chain.toggleUnderline(),
  strike: (chain) => chain.toggleStrike(),
}

/** The buttons that switch a block or mark on and off and show a pressed state: toolbar item, command, name for `isActive`. */
const TOGGLES = {
  code: { run: (chain: ChainedCommands) => chain.toggleCode(), active: 'code' },
  bulletList: { run: (chain: ChainedCommands) => chain.toggleBulletList(), active: 'bulletList' },
  orderedList: { run: (chain: ChainedCommands) => chain.toggleOrderedList(), active: 'orderedList' },
  blockquote: { run: (chain: ChainedCommands) => chain.toggleBlockquote(), active: 'blockquote' },
} as const

/** The table menu: entry, label key, command (run on the chain) and whether the caret has to be in a table. */
const TABLE_ACTIONS = [
  { value: 'addRowAfter', run: (c: ChainedCommands) => c.addRowAfter() },
  { value: 'addColumnAfter', run: (c: ChainedCommands) => c.addColumnAfter() },
  { value: 'deleteRow', run: (c: ChainedCommands) => c.deleteRow() },
  { value: 'deleteColumn', run: (c: ChainedCommands) => c.deleteColumn() },
  { value: 'mergeCells', run: (c: ChainedCommands) => c.mergeCells() },
  { value: 'splitCell', run: (c: ChainedCommands) => c.splitCell() },
  { value: 'toggleHeaderRow', run: (c: ChainedCommands) => c.toggleHeaderRow() },
  { value: 'toggleRepeatHeader', run: (c: ChainedCommands) => c.toggleRepeatHeader() },
  { value: 'deleteTable', run: (c: ChainedCommands) => c.deleteTable() },
] as const

/** The grid of the table menu: 8 x 8 cells, which does not grow (the form "Insert table..." is for bigger tables). `false` = no grid. */
const TABLE_PICKER_DEFAULTS = { rows: 8, cols: 8, maxRows: 8, maxCols: 8 } as const

/** The range of a typed font size: the option, or 1 to 72, always inside the limits of the document (1 to 400) and with max >= min. */
function normalizeFontSizeRange(option: { min?: number; max?: number } | undefined): { min: number; max: number } {
  const size = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(FONT_SIZE_MAX_PT, Math.max(FONT_SIZE_MIN_PT, value)) : fallback
  const min = size(option?.min, DEFAULT_FONT_SIZE_RANGE.min)
  return { min, max: Math.max(min, size(option?.max, DEFAULT_FONT_SIZE_RANGE.max)) }
}

/** The most rows and columns that the form "Insert table..." accepts, unless the option `tableMaxSize` says otherwise. */
const TABLE_MAX_SIZE_DEFAULTS = { rows: 20, cols: 20 } as const

function normalizeTableMaxSize(option: TableMaxSize | undefined): { rows: number; cols: number } {
  const whole = (value: unknown, fallback: number, max: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(1, Math.round(value))) : fallback
  return { rows: whole(option?.rows, TABLE_MAX_SIZE_DEFAULTS.rows, TABLE_SIZE_LIMITS.rows), cols: whole(option?.cols, TABLE_MAX_SIZE_DEFAULTS.cols, TABLE_SIZE_LIMITS.cols) }
}

/**
 * The fields of "Insert table...": rows and columns (cut to `max` when the table is made, not while typing, so half a typed number never
 * makes a table), the button, Enter in a field. `onInsert` gets the whole numbers.
 */
function fillTableForm(doc: Document, panel: HTMLElement, start: { rows: number; cols: number }, max: { rows: number; cols: number }, captions: { rows: string; cols: string; insert: string }, onInsert: (rows: number, cols: number) => void): void {
  const form = doc.createElement('div')
  form.className = 'ddt-tb-form'
  const field = (caption: string, value: number, limit: number): HTMLInputElement => {
    const row = doc.createElement('label')
    row.className = 'ddt-tb-field'
    const text = doc.createElement('span')
    text.textContent = caption
    const input = doc.createElement('input')
    input.type = 'number'
    input.min = '1'
    input.max = String(limit)
    input.step = '1'
    input.value = String(value)
    row.append(text, input)
    form.appendChild(row)
    return input
  }
  const rows = field(captions.rows.replace('{max}', String(max.rows)), Math.min(start.rows, max.rows), max.rows)
  const cols = field(captions.cols.replace('{max}', String(max.cols)), Math.min(start.cols, max.cols), max.cols)
  const submit = (): void => {
    const r = Number(rows.value)
    const c = Number(cols.value)
    if (rows.value === '' || cols.value === '' || !Number.isFinite(r) || !Number.isFinite(c)) return
    onInsert(Math.min(max.rows, Math.max(1, Math.round(r))), Math.min(max.cols, Math.max(1, Math.round(c))))
  }
  for (const input of [rows, cols]) {
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      submit()
    })
  }
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'ddt-tb-submit'
  button.textContent = captions.insert
  button.addEventListener('click', submit)
  form.appendChild(button)
  panel.appendChild(form)
}

function normalizeTablePicker(option: TablePickerOptions | false | undefined): Omit<PickerSpec, 'disabled' | 'hint' | 'sizeLabel' | 'choose'> | null {
  if (option === false) return null
  const whole = (value: unknown, fallback: number, max: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(1, Math.round(value))) : Math.min(fallback, max)
  const rows = whole(option?.rows, TABLE_PICKER_DEFAULTS.rows, TABLE_SIZE_LIMITS.rows)
  const cols = whole(option?.cols, TABLE_PICKER_DEFAULTS.cols, TABLE_SIZE_LIMITS.cols)
  return {
    rows,
    cols,
    maxRows: Math.max(rows, whole(option?.maxRows, TABLE_PICKER_DEFAULTS.maxRows, TABLE_SIZE_LIMITS.rows)),
    maxCols: Math.max(cols, whole(option?.maxCols, TABLE_PICKER_DEFAULTS.maxCols, TABLE_SIZE_LIMITS.cols)),
  }
}

const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const

const ALIGNMENTS = {
  alignLeft: 'left',
  alignCenter: 'center',
  alignRight: 'right',
  alignDistribute: 'justify',
} as const satisfies Record<string, TextAlignment>

/**
 * Builds the formatting toolbar for a document editor: font, size, bold / italic / underline / strike, alignment (with Thai
 * distribution), line spacing, page margins, undo / redo and the view / edit switch.
 */
export function createToolbar(options: ToolbarOptions): Toolbar {
  const host = options.element
  const doc = host.ownerDocument
  const editor = options.editor
  const labels = { ...DEFAULT_LABELS, ...options.labels }
  const fonts: readonly FontOption[] = options.fonts ?? DEFAULT_FONTS
  const fontSizes = options.fontSizes ?? DEFAULT_FONT_SIZES
  const defaultFontSize = options.defaultFontSize ?? DEFAULT_FONT_SIZE_PT
  const fontSizeRange = normalizeFontSizeRange(options.fontSizeRange)
  const lineSpacings = options.lineSpacings ?? DEFAULT_LINE_SPACINGS
  const marginPresets = options.marginPresets ?? DEFAULT_MARGIN_PRESETS
  const pageSizes = options.pageSizes ?? DEFAULT_PAGE_SIZES
  const tableSize = normalizeTableSize(options.tableSize)
  const tableMaxDepth = normalizeTableMaxDepth(options.tableMaxDepth)
  const tablePicker = normalizeTablePicker(options.tablePicker)
  const tableMaxSize = normalizeTableMaxSize(options.tableMaxSize)
  const colors = options.colors ?? DEFAULT_TEXT_COLORS
  // Since 0.30.0 the page number switch is an entry of the "Header & footer" menu. Where that menu is not there (`headerFooter: false`) the default bar keeps the
  // separate button, so a document without the feature switches its page numbers as before.
  const items: readonly ToolbarEntry[] =
    options.items ?? (editor.isHeaderFooterEnabled() ? DEFAULT_TOOLBAR_ITEMS : DEFAULT_TOOLBAR_ITEMS.map((item) => (item === 'headerFooter' ? 'pageNumbers' : item)))
  // The editor the person is working in: the small editor of a header or footer while one is open, else the text.
  const tiptap = (): Editor => editor.getActiveEditor()
  /** Page setup from the bar is one undo step, as in Word. */
  const pageSetup = (patch: Partial<PageLayout>): void => editor.setLayout(patch, { undoable: true })
  /** The built-in drawing of an icon, or the host's own markup from the `icons` option. */
  const iconHtml = (name: IconName, size = 22): string => {
    const custom = options.icons?.[name]
    return custom ? fitIconMarkup(custom, size) : iconSvg(name, size)
  }

  const releaseStyles = options.injectStyles === false ? () => undefined : mountToolbarStyles(doc)
  if (options.webFonts) loadGoogleFonts(doc, fonts)

  const root = doc.createElement('div')
  root.className = 'ddt-toolbar'
  root.setAttribute('role', 'toolbar')
  root.setAttribute('aria-label', labels.toolbar)
  // Keep the text selection in the editor while a button is pressed.
  root.addEventListener('mousedown', (event) => {
    if ((event.target as Element).closest('button')) event.preventDefault()
  })
  // Arrow keys, Home and End move between the buttons of the bar (menus handle their own arrows).
  root.addEventListener('keydown', (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const from = (event.target as Element).closest('button')
    if (!from || from.closest('.ddt-tb-panel')) return
    const stops = [...root.querySelectorAll<HTMLButtonElement>('.ddt-tb-btn')].filter((b) => !b.disabled && !b.closest('.ddt-tb-panel'))
    const at = stops.indexOf(from as HTMLButtonElement)
    if (at < 0) return
    event.preventDefault()
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? stops.length - 1 : event.key === 'ArrowRight' ? (at + 1) % stops.length : (at - 1 + stops.length) % stops.length
    stops[next]?.focus()
  })

  const controls: Control[] = []
  const dropdowns: Dropdown[] = []

  const makeButton = (icon: IconName | null, label: string, tooltip?: string): HTMLButtonElement => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'ddt-tb-btn'
    button.title = tooltip ?? label
    button.setAttribute('aria-label', label)
    if (icon) button.innerHTML = iconHtml(icon)
    return button
  }

  const addDropdownButton = (
    button: HTMLButtonElement,
    panelLabel: string,
    entries: () => Entry[],
    onPick: (value: string) => void,
    needsSelection = false,
  ): Dropdown => {
    button.insertAdjacentHTML('beforeend', iconHtml('chevronDown', 18))
    const dropdown = createDropdown(doc, button, panelLabel, entries, onPick, iconHtml('check', 16))
    dropdowns.push(dropdown)
    root.appendChild(dropdown.root)
    controls.push({
      update: (_t, editable, available) => {
        const on = needsSelection ? available : editable
        button.disabled = !on
        if (!on) dropdown.close()
      },
    })
    return dropdown
  }

  const addCustomItem = (item: CustomToolbarItem): void => {
    const button = makeButton(null, item.label)
    button.setAttribute('data-ddt-item', item.id)
    button.insertAdjacentHTML('afterbegin', fitIconMarkup(item.icon, 22))
    button.addEventListener('click', () => item.onClick(editor))
    root.appendChild(button)
    controls.push({
      update: (_t, editable) => {
        button.disabled = (!editable && !item.enabledInViewMode) || Boolean(item.isDisabled?.(editor))
        if (item.isActive) button.setAttribute('aria-pressed', String(item.isActive(editor)))
      },
    })
  }

  const addItem = (item: ToolbarEntry): void => {
    if (typeof item === 'object') {
      addCustomItem(item)
      return
    }
    switch (item) {
      case 'separator': {
        const sep = doc.createElement('span')
        sep.className = 'ddt-tb-sep'
        sep.setAttribute('role', 'separator')
        root.appendChild(sep)
        return
      }
      case 'bold':
      case 'italic':
      case 'underline':
      case 'strike': {
        const hint = ` \u00b7 ${shortcutHint(item)}`
        const button = makeButton(item, labels[item], `${labels[item]}${hint}`)
        button.addEventListener('click', () => {
          MARK_COMMANDS[item](tiptap().chain().focus()).run()
        })
        root.appendChild(button)
        controls.push({
          update: (t, _editable, available) => {
            button.disabled = !available
            button.setAttribute('aria-pressed', t.isActive(item) ? 'true' : markIsMixed(t, item) ? 'mixed' : 'false')
          },
        })
        return
      }
      case 'clearFormat': {
        const button = makeButton('clearFormat', labels.clearFormat)
        button.addEventListener('click', () => {
          // Like Word, which keeps a hyperlink: the marks this editor holds for data it does not know stay.
          tiptap()
            .chain()
            .focus()
            .command(({ tr, state }) => {
              for (const { $from, $to } of state.selection.ranges) {
                for (const type of Object.values(state.schema.marks)) if (type.name !== 'unknownMark') tr.removeMark($from.pos, $to.pos, type)
              }
              return true
            })
            .run()
        })
        root.appendChild(button)
        controls.push({
          update: (_t, _editable, available) => {
            button.disabled = !available
          },
        })
        return
      }
      case 'alignLeft':
      case 'alignCenter':
      case 'alignRight':
      case 'alignDistribute': {
        const alignment = ALIGNMENTS[item]
        const button = makeButton(item, labels[item], `${labels[item]} \u00b7 ${shortcutHint(item)}`)
        button.addEventListener('click', () => {
          tiptap().chain().focus().setTextAlign(alignment).run()
        })
        root.appendChild(button)
        controls.push({
          update: (t, _editable, available) => {
            button.disabled = !available
            // A selection that spans paragraphs with different alignments presses no button.
            button.setAttribute('aria-pressed', String(currentAlignment(t) === alignment))
          },
        })
        return
      }
      case 'code':
      case 'bulletList':
      case 'orderedList':
      case 'blockquote': {
        const { run, active } = TOGGLES[item]
        const button = makeButton(item, labels[item], `${labels[item]} \u00b7 ${shortcutHint(item)}`)
        button.addEventListener('click', () => {
          run(tiptap().chain().focus()).run()
        })
        root.appendChild(button)
        controls.push({
          update: (t, _editable, available) => {
            button.disabled = !available
            button.setAttribute('aria-pressed', String(t.isActive(active)))
          },
        })
        return
      }
      case 'horizontalRule': {
        const button = makeButton('horizontalRule', labels.horizontalRule)
        button.addEventListener('click', () => {
          tiptap().chain().focus().setHorizontalRule().run()
        })
        root.appendChild(button)
        controls.push({
          update: (_t, _editable, available) => {
            button.disabled = !available
          },
        })
        return
      }
      case 'indentDecrease':
      case 'indentIncrease': {
        const more = item === 'indentIncrease'
        const button = makeButton(item, labels[item])
        button.addEventListener('click', () => {
          const t = tiptap()
          const chain = t.chain().focus()
          // In a list the buttons move the item one level (Tab / Shift+Tab); elsewhere they move the paragraph by the indent step.
          if (t.isActive('listItem')) (more ? chain.sinkListItem('listItem') : chain.liftListItem('listItem')).run()
          else (more ? chain.increaseIndent() : chain.decreaseIndent()).run()
        })
        root.appendChild(button)
        controls.push({
          update: (_t, _editable, available) => {
            button.disabled = !available
          },
        })
        return
      }
      case 'textColor': {
        const button = makeButton('textColor', labels.textColor)
        const currentColor = (): string | null => {
          const color = tiptap().getAttributes('textStyle').color as unknown
          return typeof color === 'string' ? color : null
        }
        addDropdownButton(
          button,
          labels.textColor,
          () => {
            const current = currentColor()?.toLowerCase() ?? null
            const out: Entry[] = [{ kind: 'item', value: '', label: labels.defaultValue, checked: current === null, swatch: '' }]
            colors.forEach((color, index) =>
              out.push({ kind: 'item', value: String(index), label: color.label, checked: current === color.value.toLowerCase(), swatch: color.value }),
            )
            return out
          },
          (value) => {
            const chain = tiptap().chain().focus()
            const color = value === '' ? undefined : colors[Number(value)]
            if (color) chain.setColor(color.value).run()
            else chain.unsetColor().run()
          },
          true,
        )
        // The bar under the "A" shows the colour at the caret.
        controls.push({
          update: () => {
            const color = currentColor()
            if (color) button.style.setProperty('--ddt-tb-color', color)
            else button.style.removeProperty('--ddt-tb-color')
          },
        })
        return
      }
      case 'heading': {
        const button = makeButton(null, labels.heading, `${labels.heading} \u00b7 ${shortcutHint('heading1')}\u2013${HEADING_LEVELS[HEADING_LEVELS.length - 1]}`)
        button.classList.add('ddt-tb-style')
        const text = doc.createElement('span')
        text.className = 'ddt-tb-font-label'
        text.textContent = labels.paragraph
        button.appendChild(text)
        /** 0 = normal paragraph, 1-6 = heading level of the block at the caret. */
        const levelNow = (): number => {
          const parent = tiptap().state.selection.$from.parent
          return parent.type.name === 'heading' ? Number(parent.attrs.level) : 0
        }
        addDropdownButton(
          button,
          labels.heading,
          () => {
            const level = levelNow()
            const out: Entry[] = [{ kind: 'item', value: '0', label: labels.paragraph, checked: level === 0 }]
            for (const n of HEADING_LEVELS) out.push({ kind: 'item', value: String(n), label: `${labels.headingLevel} ${n}`, checked: level === n })
            return out
          },
          (value) => {
            const chain = tiptap().chain().focus()
            const level = Number(value)
            if (level === 0) chain.setParagraph().run()
            else chain.setHeading({ level: level as (typeof HEADING_LEVELS)[number] }).run()
          },
          true,
        )
        controls.push({
          update: () => {
            const level = levelNow()
            text.textContent = level === 0 ? labels.paragraph : `${labels.headingLevel} ${level}`
          },
        })
        return
      }
      case 'table': {
        const button = makeButton('table', labels.table)
        addDropdownButton(
          button,
          labels.table,
          () => {
            const t = tiptap()
            const insertLabel = labels.insertTable.replace('{rows}', String(tableSize.rows)).replace('{cols}', String(tableSize.cols))
            const canInsert = canInsertTable(t, tableMaxDepth)
            const out: Entry[] = []
            if (tablePicker) {
              out.push({
                kind: 'picker',
                ...tablePicker,
                disabled: !canInsert,
                hint: labels.tablePicker,
                sizeLabel: labels.tablePickerSize,
                choose: (rows, cols) => insertTable(tiptap(), { ...tableSize, rows, cols }),
              })
            }
            out.push({
              kind: 'form',
              label: insertLabel,
              checked: false,
              action: true,
              disabled: !canInsert,
              fill: (panel, close) =>
                fillTableForm(doc, panel, tableSize, tableMaxSize, { rows: labels.tableRows, cols: labels.tableColumns, insert: labels.tableInsert }, (rows, cols) => {
                  close()
                  insertTable(tiptap(), { ...tableSize, rows, cols })
                }),
            })
            for (const action of TABLE_ACTIONS) {
              // the option `tableRepeatHeader: false` leaves "Repeat header row" out of the menu
              if (action.value === 'toggleRepeatHeader' && options.tableRepeatHeader === false) continue
              const toggle = action.value === 'toggleRepeatHeader'
              const checked = toggle && repeatHeaderState(t.state) === true
              out.push({ kind: 'item', value: action.value, label: labels[action.value], checked, toggle, action: !toggle, disabled: !action.run(t.can().chain().focus()).run() })
            }
            return out
          },
          (value) => {
            TABLE_ACTIONS.find((action) => action.value === value)?.run(tiptap().chain().focus()).run()
          },
          true,
        )
        controls.push({
          update: (t, _editable, available) => {
            button.setAttribute('aria-pressed', String(available && t.isActive('table')))
          },
        })
        return
      }
      case 'undo':
      case 'redo': {
        const button = makeButton(item, labels[item], `${labels[item]} (${shortcutHint(item)})`)
        button.addEventListener('click', () => {
          const chain = tiptap().chain().focus()
          if (item === 'undo') chain.undo().run()
          else chain.redo().run()
        })
        root.appendChild(button)
        controls.push({
          update: (t, editable) => {
            button.disabled = !editable || !(item === 'undo' ? t.can().undo() : t.can().redo())
          },
        })
        return
      }
      case 'fontFamily': {
        const button = makeButton(null, labels.fontFamily)
        button.classList.add('ddt-tb-font')
        const text = doc.createElement('span')
        text.className = 'ddt-tb-font-label'
        text.textContent = labels.defaultValue
        button.appendChild(text)
        const currentFamily = (): string | null => {
          const family = tiptap().getAttributes('textStyle').fontFamily as unknown
          return typeof family === 'string' ? family : null
        }
        const entriesOf = (): Entry[] => {
          const current = findFontByFamily(fonts, currentFamily())
          const out: Entry[] = [{ kind: 'item', value: '', label: labels.defaultValue, checked: currentFamily() === null }]
          const groupTitles: Record<string, string> = { thai: labels.groupThai, international: labels.groupInternational, ...options.fontGroupLabels }
          const present = new Set(fonts.map((font) => font.group ?? ''))
          const order = [...(options.fontGroupOrder ?? ['thai', 'international']), ...fonts.map((font) => font.group ?? '')]
          const groups = [...new Set(['', ...order])].filter((group) => present.has(group))
          for (const group of groups) {
            const members = fonts.map((font, index) => ({ font, index })).filter(({ font }) => (font.group ?? '') === group)
            if (group !== '') out.push({ kind: 'heading', label: groupTitles[group] ?? group })
            for (const { font, index } of members) {
              out.push({ kind: 'item', value: String(index), label: font.label, checked: current === font, fontFamily: font.family })
            }
          }
          return out
        }
        addDropdownButton(
          button,
          labels.fontFamily,
          entriesOf,
          (value) => {
            const chain = tiptap().chain().focus()
            const font = value === '' ? undefined : fonts[Number(value)]
            if (font) chain.setFontFamily(font.family).run()
            else chain.unsetFontFamily().run()
          },
          true,
        )
        // The label shows the font at the caret; it is refreshed with the other states.
        controls.push({
          update: () => {
            const family = currentFamily()
            const font = findFontByFamily(fonts, family)
            text.textContent = font ? font.label : family ? family.split(',')[0]!.replace(/["']/g, '').trim() : labels.defaultValue
          },
        })
        return
      }
      case 'fontSize': {
        // A box with the size at the caret (in pt) that can be typed into, and a button that opens the list of sizes.
        const button = makeButton(null, labels.fontSize)
        const input = doc.createElement('input')
        input.type = 'text'
        input.className = 'ddt-tb-size'
        input.setAttribute('inputmode', 'decimal')
        input.setAttribute('autocomplete', 'off')
        input.spellcheck = false
        input.setAttribute('aria-label', labels.fontSize)
        input.title = labels.fontSize
        /** The sizes of the selected text (text without a size counts as the default size). */
        const sizesNow = (): Set<number> => selectionFontSizes(tiptap(), defaultFontSize)
        const dropdown = addDropdownButton(
          button,
          labels.fontSize,
          () => {
            const sizes = sizesNow()
            const only = sizes.size === 1 ? [...sizes][0]! : null
            const out: Entry[] = []
            if (sizes.size > 1) out.push({ kind: 'item', value: 'mixed', label: labels.mixedSizes, checked: false, disabled: true })
            for (const pt of fontSizes) out.push({ kind: 'item', value: String(pt), label: `${pt} pt`, checked: only === pt })
            return out
          },
          (value) => setSize(Number(value), true),
          true,
        )
        dropdown.root.classList.add('ddt-tb-sizebox')
        dropdown.root.insertBefore(input, button)

        /** Applies a size to the selection. The default size is the document's own size: choosing it removes the mark instead of storing it. */
        function setSize(pt: number, refocus: boolean): void {
          const chain = refocus ? tiptap().chain().focus() : tiptap().chain()
          if (pt === defaultFontSize) chain.unsetFontSize().run()
          else chain.setFontSize(pt).run()
        }
        /** What the box shows, so that leaving it without a change does nothing. */
        let shown = ''
        let committing = false
        const show = (): void => {
          const sizes = sizesNow()
          shown = sizes.size === 1 ? String([...sizes][0]!) : sizes.size === 0 ? String(defaultFontSize) : ''
          input.value = shown
          input.placeholder = sizes.size > 1 ? '\u2013' : ''
          input.title = sizes.size > 1 ? `${labels.fontSize} (${labels.mixedSizes})` : labels.fontSize
          dropdown.root.classList.toggle('ddt-tb-size-mixed', sizes.size > 1)
        }
        /** Reads a typed size ("12", "10,5", "12 pt"), cut to the range; null when it is not a size. */
        const typedSize = (typed: string): number | null => {
          const text = typed.trim().replace(',', '.').replace(/\s*pt$/i, '')
          if (text === '' || !/^\d*\.?\d+$/.test(text)) return null
          const value = Number(text)
          if (!Number.isFinite(value) || value <= 0) return null
          return Math.round(Math.min(fontSizeRange.max, Math.max(fontSizeRange.min, value)) * 100) / 100
        }
        /** Applies what was typed (`original` is what the box showed before): the size when it is one, else the real size is shown again. */
        const commit = (typed: string, original: string, refocus: boolean): void => {
          if (committing) return
          if (typed.trim() === original) {
            if (refocus) tiptap().commands.focus()
            return
          }
          const pt = typedSize(typed)
          committing = true
          try {
            if (pt !== null) setSize(pt, refocus)
            else if (refocus) tiptap().commands.focus()
          } finally {
            committing = false
          }
          show()
        }
        let justFocused = false
        input.addEventListener('focus', () => {
          justFocused = true
          input.select()
        })
        // The click that gives the box the focus must not undo the selection of its text.
        input.addEventListener('mouseup', (event) => {
          if (!justFocused) return
          justFocused = false
          event.preventDefault()
        })
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(input.value, shown, true)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            show()
            tiptap().commands.focus()
          } else if (event.key === 'ArrowDown' && button.getAttribute('aria-expanded') !== 'true') {
            event.preventDefault()
            button.click()
          }
        })
        // Leaving the box applies a typed size. It waits a moment: the click that leaves the box may be a button that is still working on
        // the editor (WebKit moves the focus inside that command), and two changes of the document must not run inside each other.
        input.addEventListener('blur', () => {
          if (committing) return
          const [typed, original] = [input.value, shown]
          setTimeout(() => {
            if (input.isConnected && !input.matches(':focus')) commit(typed, original, false)
          }, 0)
        })
        controls.push({
          update: (_t, _editable, available) => {
            input.disabled = !available
            // While the box is being typed in, the editor's changes must not overwrite what is typed.
            if (!input.matches(':focus')) show()
          },
        })
        return
      }
      case 'lineSpacing': {
        const button = makeButton('lineSpacing', labels.lineSpacing)
        addDropdownButton(
          button,
          labels.lineSpacing,
          () => {
            const current = editor.getLayout().lineHeight
            const isPreset = lineSpacings.some((value) => Math.abs(current - value) < 0.001)
            const out = lineSpacings.map((value): Entry => ({ kind: 'item', value: String(value), label: String(value), checked: Math.abs(current - value) < 0.001 }))
            out.push({
              kind: 'form',
              label: labels.custom,
              checked: !isPreset,
              fill: (panel) =>
                panel.appendChild(
                  numberField(doc, labels.customLineSpacing, () => editor.getLayout().lineHeight, PAGE_LINE_HEIGHT_MIN, PAGE_LINE_HEIGHT_MAX, 0.05, (value) => pageSetup({ lineHeight: value })),
                ),
            })
            out.push({ kind: 'item', value: 'widowControl', label: labels.widowControl, checked: editor.getLayout().widowControl !== false, toggle: true })
            return out
          },
          (value) => {
            if (value === 'widowControl') pageSetup({ widowControl: editor.getLayout().widowControl === false })
            else pageSetup({ lineHeight: Number(value) })
            editor.focus()
          },
        )
        return
      }
      case 'pageSize': {
        const button = makeButton('pageSize', labels.pageSize)
        addDropdownButton(
          button,
          labels.pageSize,
          () => {
            const layout = editor.getLayout()
            const shown = pageSizeMm(layout)
            const wide = shown.width > shown.height
            const isChosen = (option: PageSizeOption): boolean =>
              layout.size === option.size && (option.size !== 'custom' || (layout.widthMm === option.widthMm && layout.heightMm === option.heightMm))
            const out: Entry[] = [
              { kind: 'heading', label: labels.orientation },
              { kind: 'item', value: 'portrait', label: labels.portrait, checked: !wide },
              { kind: 'item', value: 'landscape', label: labels.landscape, checked: wide },
              { kind: 'heading', label: labels.paper },
              ...pageSizes.map((option, index): Entry => {
                const { width, height } = pageSizeMm({ size: option.size, widthMm: option.widthMm, heightMm: option.heightMm })
                return { kind: 'item', value: String(index), label: `${option.label} (${width} × ${height} mm)`, checked: isChosen(option) }
              }),
            ]
            out.push({
              kind: 'form',
              label: labels.custom,
              checked: !pageSizes.some(isChosen),
              fill: (panel) => {
                // The fields show the paper as it is seen; a wider than tall one is stored as that paper turned to landscape.
                const setPaper = (width: number, height: number): void =>
                  pageSetup(
                    width > height
                      ? { size: 'custom', widthMm: height, heightMm: width, orientation: 'landscape' }
                      : { size: 'custom', widthMm: width, heightMm: height, orientation: 'portrait' },
                  )
                const side = (label: string, name: 'width' | 'height'): HTMLElement =>
                  numberField(doc, label, () => pageSizeMm(editor.getLayout())[name], CUSTOM_PAGE_MIN_MM, CUSTOM_PAGE_MAX_MM, 0.1, (value) => {
                    const next = { ...pageSizeMm(editor.getLayout()), [name]: value }
                    setPaper(next.width, next.height)
                  }, 'change')
                panel.append(side(labels.pageWidth, 'width'), side(labels.pageHeight, 'height'))
              },
            })
            return out
          },
          (value) => {
            const layout = editor.getLayout()
            const option = pageSizes[Number(value)]
            if (value === 'portrait' || value === 'landscape') {
              const shown = pageSizeMm(layout)
              // A custom paper may be wide without being turned, so the choice is compared with what is seen.
              if ((value === 'landscape') !== shown.width > shown.height && shown.width !== shown.height) {
                pageSetup({ orientation: layout.orientation === 'landscape' ? 'portrait' : 'landscape' })
              }
            } else if (option) {
              pageSetup(option.size === 'custom' ? { size: 'custom', widthMm: option.widthMm, heightMm: option.heightMm } : { size: option.size })
            }
            editor.focus()
          },
        )
        return
      }
      case 'margins': {
        const button = makeButton('margins', labels.margins)
        addDropdownButton(
          button,
          labels.margins,
          () => {
            const m = editor.getLayout().marginsMm
            const out = marginPresets.map((preset, index): Entry => {
              const sides = presetMargins(preset)
              return {
                kind: 'item',
                value: String(index),
                label: `${preset.label} (${describeMargins(sides)} mm)`,
                checked: (['top', 'right', 'bottom', 'left'] as const).every((side) => Math.abs(m[side] - sides[side]) < 0.01),
              }
            })
            const matches = out.some((entry) => entry.kind === 'item' && entry.checked)
            out.push({
              kind: 'form',
              label: labels.custom,
              checked: !matches,
              fill: (panel) => {
                const sides: [keyof PageMarginsMm, string][] = [
                  ['top', labels.marginTop],
                  ['right', labels.marginRight],
                  ['bottom', labels.marginBottom],
                  ['left', labels.marginLeft],
                ]
                for (const [side, label] of sides) {
                  panel.appendChild(
                    numberField(doc, label, () => editor.getLayout().marginsMm[side], PAGE_MARGIN_MIN_MM, PAGE_MARGIN_MAX_MM, 0.5, (value) => pageSetup({ marginsMm: { ...editor.getLayout().marginsMm, [side]: value } })),
                  )
                }
              },
            })
            return out
          },
          (value) => {
            const preset = marginPresets[Number(value)]
            if (preset) pageSetup({ marginsMm: presetMargins(preset) })
            editor.focus()
          },
        )
        return
      }
      case 'pageNumbers': {
        const button = makeButton('pageNumbers', labels.pageNumbers)
        button.addEventListener('click', () => {
          editor.setShowPageNumbers(!editor.getShowPageNumbers())
          api.update()
        })
        root.appendChild(button)
        // Not an edit of the document, so it stays usable in view mode and before the person has clicked into the text.
        controls.push({
          update: () => {
            button.setAttribute('aria-pressed', String(editor.getShowPageNumbers()))
            // A footer with content shows the number with its own field, so this button has nothing to do until the footer is empty again.
            const inFooter = editor.hasFooterContent()
            button.disabled = inFooter
            button.title = inFooter ? labels.pageNumbersInFooter : labels.pageNumbers
          },
        })
        return
      }
      case 'headerFooter': {
        const button = makeButton('headerFooter', labels.headerFooter)
        const dropdown = addDropdownButton(
          button,
          labels.headerFooter,
          () => {
            const sets = editor.getHeaderFooter()
            const editing = editor.getHeaderFooterEditing()
            // With a footer (or while one is being written) the number is a field in it; without one it is the page number of the old kind.
            const footerShown = editor.hasFooterContent() || editing?.kind === 'footer'
            return [
              { kind: 'item', value: 'editHeader', label: labels.editHeader, checked: editing?.kind === 'header', action: true },
              { kind: 'item', value: 'editFooter', label: labels.editFooter, checked: editing?.kind === 'footer', action: true },
              footerShown
                ? { kind: 'item', value: 'pageNumber', label: labels.pageNumberInFooter, checked: footerHasNumber(sets?.footer), action: true }
                : { kind: 'item', value: 'pageNumber', label: labels.pageNumbers, checked: editor.getShowPageNumbers(), toggle: true },
              { kind: 'item', value: 'differentFirstPage', label: labels.differentFirstPage, checked: editor.getLayout().differentFirstPage === true, toggle: true },
              { kind: 'item', value: 'removeHeader', label: labels.removeHeader, checked: false, action: true, disabled: !sets?.header },
              { kind: 'item', value: 'removeFooter', label: labels.removeFooter, checked: false, action: true, disabled: !sets?.footer },
            ]
          },
          (value) => {
            const editing = editor.getHeaderFooterEditing()
            // Opened from the menu while a header is open: the same page, the other kind. Else the page that holds the caret.
            const at = editing ? { page: editing.page + 1 } : undefined
            if (value === 'editHeader') editor.editHeaderFooter('header', at)
            else if (value === 'editFooter') editor.editHeaderFooter('footer', at)
            else if (value === 'differentFirstPage') pageSetup({ differentFirstPage: editor.getLayout().differentFirstPage !== true })
            else if (value === 'pageNumber') {
              if (!(editor.hasFooterContent() || editing?.kind === 'footer')) editor.setShowPageNumbers(!editor.getShowPageNumbers())
              else {
                // The number is a field in the footer: open the footer of this page and put the field at the caret, unless this footer has one (never two on a page).
                if (editing?.kind !== 'footer') editor.editHeaderFooter('footer', at)
                const open = editor.getHeaderFooterEditing()
                if (open && !footerSetHasNumber(editor.getHeaderFooter()?.footer?.[open.slot])) editor.insertHeaderFooterField('pageNumber')
                if (open && editing?.kind === 'footer') {
                  // The footer that was open already can be off the screen: go to the caret in it, which stays where it is.
                  const footer = editor.getActiveEditor()
                  footer.view.focus()
                  footer.commands.scrollIntoView()
                }
              }
            } else if (value === 'removeHeader' || value === 'removeFooter') {
              const next = { ...(editor.getHeaderFooter() ?? {}) }
              delete next[value === 'removeHeader' ? 'header' : 'footer']
              editor.setHeaderFooter(Object.keys(next).length > 0 ? next : null, { undoable: true })
            }
            if (!editor.getHeaderFooterEditing()) editor.focus()
            api.update()
          },
        )
        // Gone while the feature is off (`headerFooter: false`): there is nothing to edit.
        controls.push({ update: () => void (dropdown.root.hidden = !editor.isHeaderFooterEnabled()) })
        return
      }
      case 'differentFirstPage':
      case 'pageNumberField':
      case 'pageCountField':
      case 'headerFooterClose': {
        // These belong to the header or footer that is open: they are not there while the text is edited.
        const button = makeButton(item, labels[item])
        button.addEventListener('click', () => {
          if (item === 'differentFirstPage') pageSetup({ differentFirstPage: editor.getLayout().differentFirstPage !== true })
          else if (item === 'pageNumberField') editor.insertHeaderFooterField('pageNumber')
          else if (item === 'pageCountField') editor.insertHeaderFooterField('pageCount')
          else editor.closeHeaderFooter()
          api.update()
        })
        button.hidden = true
        root.appendChild(button)
        controls.push({
          update: () => {
            button.hidden = editor.getHeaderFooterEditing() === null
            if (item === 'differentFirstPage') button.setAttribute('aria-pressed', String(editor.getLayout().differentFirstPage === true))
          },
        })
        return
      }
      case 'mode': {
        const group = doc.createElement('div')
        group.className = 'ddt-tb-group'
        group.setAttribute('role', 'group')
        group.setAttribute('aria-label', labels.mode)
        const modes: { mode: ToolbarMode; icon: IconName; label: string }[] = [
          { mode: 'view', icon: 'view', label: labels.view },
          { mode: 'edit', icon: 'edit', label: labels.edit },
        ]
        const buttons = modes.map(({ mode, icon, label }) => {
          const button = makeButton(icon, label)
          button.addEventListener('click', () => {
            if (options.onModeChange) options.onModeChange(mode)
            else editor.setEditable(mode === 'edit')
            api.update()
          })
          group.appendChild(button)
          return { mode, button }
        })
        root.appendChild(group)
        controls.push({
          update: (_t, editable) => {
            for (const { mode, button } of buttons) button.setAttribute('aria-pressed', String((mode === 'edit') === editable))
          },
        })
        return
      }
    }
  }

  // What only the text has (a header and a footer hold paragraphs, text and fields): switched off while one is open.
  const BODY_ONLY: ReadonlySet<ToolbarItem> = new Set(['heading', 'bulletList', 'orderedList', 'indentDecrease', 'indentIncrease', 'blockquote', 'horizontalRule', 'table'])
  const bodyOnly: Element[] = []
  for (const item of items) {
    const from = root.children.length
    addItem(item)
    if (typeof item === 'string' && BODY_ONLY.has(item)) bodyOnly.push(...[...root.children].slice(from))
  }
  host.appendChild(root)

  let destroyed = false
  let scheduled = false
  const refresh = (): void => {
    if (destroyed) return
    const t = tiptap()
    const editable = t.isEditable
    // Formatting controls wake up once the person has put the caret in the text or selected something.
    const available = editable && (hasFocusedOnce || !t.state.selection.empty || t.isFocused)
    for (const control of controls) control.update(t, editable, available)
    if (editor.getHeaderFooterEditing()) {
      for (const node of bodyOnly) {
        for (const button of node.matches('button') ? [node as HTMLButtonElement] : [...node.querySelectorAll('button')]) button.disabled = true
      }
    }
  }
  const schedule = (): void => {
    if (scheduled || destroyed) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      refresh()
    })
  }
  // The text is always listened to (the page setup and the undo history change through it); the small editor of a header or footer is listened to while it is open.
  const t0 = editor.tiptap
  let hasFocusedOnce = false
  const onFocus = (): void => {
    hasFocusedOnce = true
    schedule()
  }
  const listen = (t: Editor): void => {
    t.on('focus', onFocus)
    t.on('transaction', schedule)
    t.on('update', schedule)
    t.on('selectionUpdate', schedule)
  }
  const unlisten = (t: Editor): void => {
    t.off('focus', onFocus)
    t.off('transaction', schedule)
    t.off('update', schedule)
    t.off('selectionUpdate', schedule)
  }
  listen(t0)
  let listening: Editor | null = null
  const stopActive = editor.onActiveEditorChange((active) => {
    if (listening) unlisten(listening)
    listening = active !== t0 ? active : null
    if (listening) listen(listening)
    // Opening a header puts the caret in it: the formatting controls are ready at once.
    if (listening) hasFocusedOnce = true
    schedule()
  })
  refresh()

  const api: Toolbar = {
    update: refresh,
    element: root,
    destroy() {
      if (destroyed) return
      destroyed = true
      stopActive()
      if (listening) unlisten(listening)
      unlisten(t0)
      for (const dropdown of dropdowns) dropdown.destroy()
      root.remove()
      releaseStyles()
    },
  }
  return api
}

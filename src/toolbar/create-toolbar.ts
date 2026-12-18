import type { ChainedCommands, Editor } from '@tiptap/core'
import { canInsertTable, insertTable, normalizeTableMaxDepth, normalizeTableSize, normalizeTextAlign, type TextAlignment } from '../core/index.js'
import { CUSTOM_PAGE_MAX_MM, CUSTOM_PAGE_MIN_MM, PAGE_LINE_HEIGHT_MAX, PAGE_LINE_HEIGHT_MIN, PAGE_MARGIN_MAX_MM, PAGE_MARGIN_MIN_MM, pageSizeMm, shortcutLabel, type PageMarginsMm } from '../spec/index.js'
import { DEFAULT_FONTS, findFontByFamily, loadGoogleFonts, type FontOption } from './fonts.js'
import { fitIconMarkup, iconSvg, type IconName } from './icons.js'
import { toolbarCss } from './css.js'
import {
  DEFAULT_FONT_SIZES,
  DEFAULT_FONT_SIZE_PT,
  DEFAULT_LABELS,
  DEFAULT_LINE_SPACINGS,
  DEFAULT_MARGIN_PRESETS,
  DEFAULT_PAGE_SIZES,
  DEFAULT_TEXT_COLORS,
  DEFAULT_TOOLBAR_ITEMS,
  type CustomToolbarItem,
  type MarginPreset,
  type PageSizeOption,
  type Toolbar,
  type ToolbarEntry,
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
  | { kind: 'item'; value: string; label: string; checked: boolean; fontFamily?: string; disabled?: boolean; swatch?: string; toggle?: boolean }
  /** A menu entry that, when chosen, fills the panel with fields of its own (`fill`) instead of closing it. */
  | { kind: 'form'; label: string; checked: boolean; fill: (panel: HTMLElement) => void }

interface Dropdown {
  root: HTMLElement
  trigger: HTMLButtonElement
  close(): void
  destroy(): void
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
    for (const entry of entries()) {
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
      item.setAttribute('role', 'menuitemradio')
      if (entry.kind === 'form') {
        item.setAttribute('aria-checked', String(entry.checked))
        const formTick = doc.createElement('span')
        formTick.className = 'ddt-tb-tick'
        if (entry.checked) formTick.innerHTML = checkIcon
        const formText = doc.createElement('span')
        formText.textContent = entry.label
        item.append(formTick, formText)
        item.addEventListener('click', () => {
          panel.textContent = ''
          entry.fill(panel)
          panel.querySelector<HTMLElement>('input')?.focus()
        })
        panel.appendChild(item)
        continue
      }
      if (entry.toggle) item.setAttribute('role', 'menuitemcheckbox')
      item.setAttribute('aria-checked', String(entry.checked))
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

  function open(): void {
    if (isOpen || trigger.disabled) return
    render()
    panel.style.left = ''
    panel.hidden = false
    // A menu of a button near the right edge of the window moves left so that all of it can be seen.
    const rect = panel.getBoundingClientRect()
    const room = doc.documentElement.clientWidth - 4
    if (room > 0 && rect.right > room) panel.style.left = `${Math.max(room - rect.right, 4 - rect.left)}px`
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
  { value: 'deleteTable', run: (c: ChainedCommands) => c.deleteTable() },
] as const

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
  const lineSpacings = options.lineSpacings ?? DEFAULT_LINE_SPACINGS
  const marginPresets = options.marginPresets ?? DEFAULT_MARGIN_PRESETS
  const pageSizes = options.pageSizes ?? DEFAULT_PAGE_SIZES
  const tableSize = normalizeTableSize(options.tableSize)
  const tableMaxDepth = normalizeTableMaxDepth(options.tableMaxDepth)
  const colors = options.colors ?? DEFAULT_TEXT_COLORS
  const items: readonly ToolbarEntry[] = options.items ?? DEFAULT_TOOLBAR_ITEMS
  const tiptap = (): Editor => editor.tiptap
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
          tiptap().chain().focus().unsetAllMarks().run()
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
            const out: Entry[] = [{ kind: 'item', value: 'insert', label: insertLabel, checked: false, disabled: !canInsertTable(t, tableMaxDepth) }]
            for (const action of TABLE_ACTIONS) {
              out.push({ kind: 'item', value: action.value, label: labels[action.value], checked: false, disabled: !action.run(t.can().chain().focus()).run() })
            }
            return out
          },
          (value) => {
            if (value === 'insert') insertTable(tiptap(), tableSize)
            else TABLE_ACTIONS.find((action) => action.value === value)?.run(tiptap().chain().focus()).run()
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
        // No icon: the size at the caret (in pt) is the whole button, so the control is also a read-out.
        const button = makeButton(null, labels.fontSize)
        const sizeText = doc.createElement('span')
        sizeText.className = 'ddt-tb-size'
        button.appendChild(sizeText)
        /** The sizes of the selected text (text without a size counts as the default size). */
        const sizesNow = (): Set<number> => selectionFontSizes(tiptap(), defaultFontSize)
        addDropdownButton(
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
          (value) => {
            const chain = tiptap().chain().focus()
            // The default size is the document's own size: choosing it removes the mark instead of storing it.
            if (Number(value) === defaultFontSize) chain.unsetFontSize().run()
            else chain.setFontSize(Number(value)).run()
          },
          true,
        )
        controls.push({
          update: () => {
            const sizes = sizesNow()
            sizeText.textContent = sizes.size > 1 ? labels.mixedSizes : String(sizes.size === 1 ? [...sizes][0]! : defaultFontSize)
            button.classList.toggle('ddt-tb-size-mixed', sizes.size > 1)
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
                  numberField(doc, labels.customLineSpacing, () => editor.getLayout().lineHeight, PAGE_LINE_HEIGHT_MIN, PAGE_LINE_HEIGHT_MAX, 0.05, (value) => editor.setLayout({ lineHeight: value })),
                ),
            })
            out.push({ kind: 'item', value: 'widowControl', label: labels.widowControl, checked: editor.getLayout().widowControl !== false, toggle: true })
            return out
          },
          (value) => {
            if (value === 'widowControl') editor.setLayout({ widowControl: editor.getLayout().widowControl === false })
            else editor.setLayout({ lineHeight: Number(value) })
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
                  editor.setLayout(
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
                editor.setLayout({ orientation: layout.orientation === 'landscape' ? 'portrait' : 'landscape' })
              }
            } else if (option) {
              editor.setLayout(option.size === 'custom' ? { size: 'custom', widthMm: option.widthMm, heightMm: option.heightMm } : { size: option.size })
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
                    numberField(doc, label, () => editor.getLayout().marginsMm[side], PAGE_MARGIN_MIN_MM, PAGE_MARGIN_MAX_MM, 0.5, (value) => editor.setLayout({ marginsMm: { ...editor.getLayout().marginsMm, [side]: value } })),
                  )
                }
              },
            })
            return out
          },
          (value) => {
            const preset = marginPresets[Number(value)]
            if (preset) editor.setLayout({ marginsMm: presetMargins(preset) })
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

  for (const item of items) addItem(item)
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
  }
  const schedule = (): void => {
    if (scheduled || destroyed) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      refresh()
    })
  }
  const t0 = tiptap()
  let hasFocusedOnce = false
  const onFocus = (): void => {
    hasFocusedOnce = true
    schedule()
  }
  t0.on('focus', onFocus)
  t0.on('transaction', schedule)
  t0.on('update', schedule)
  t0.on('selectionUpdate', schedule)
  refresh()

  const api: Toolbar = {
    update: refresh,
    element: root,
    destroy() {
      if (destroyed) return
      destroyed = true
      t0.off('focus', onFocus)
      t0.off('transaction', schedule)
      t0.off('update', schedule)
      t0.off('selectionUpdate', schedule)
      for (const dropdown of dropdowns) dropdown.destroy()
      root.remove()
      releaseStyles()
    },
  }
  return api
}

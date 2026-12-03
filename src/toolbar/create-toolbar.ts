import type { ChainedCommands, Editor } from '@tiptap/core'
import { FONT_SIZE_PRESETS_PT, normalizeTextAlign, type TextAlignment } from '../core/index.js'
import { DEFAULT_FONTS, findFontByFamily, loadGoogleFonts, type FontOption } from './fonts.js'
import { fitIconMarkup, iconSvg, type IconName } from './icons.js'
import { toolbarCss } from './css.js'
import {
  DEFAULT_LABELS,
  DEFAULT_LINE_SPACINGS,
  DEFAULT_MARGIN_PRESETS,
  DEFAULT_TOOLBAR_ITEMS,
  type CustomToolbarItem,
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

type Entry = { kind: 'heading'; label: string } | { kind: 'item'; value: string; label: string; checked: boolean; fontFamily?: string }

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
    const items = [...panel.querySelectorAll<HTMLButtonElement>('.ddt-tb-item')]
    if (items.length === 0) return
    event.preventDefault()
    const at = items.indexOf(doc.activeElement as HTMLButtonElement)
    const next = event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length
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
      item.setAttribute('aria-checked', String(entry.checked))
      const tick = doc.createElement('span')
      tick.className = 'ddt-tb-tick'
      if (entry.checked) tick.innerHTML = checkIcon
      const text = doc.createElement('span')
      text.textContent = entry.label
      if (entry.fontFamily) text.style.fontFamily = entry.fontFamily
      item.append(tick, text)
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
    panel.hidden = false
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

  trigger.addEventListener('click', () => (isOpen ? close() : open()))
  return { root, trigger, close, destroy: close }
}

// ---- the toolbar ---------------------------------------------------------------------------------------------------------

interface Control {
  update(tiptap: Editor, editable: boolean): void
}

/** The alignment of the paragraph that holds the caret (left when nothing is set). */
function currentAlignment(tiptap: Editor): TextAlignment {
  const { from, to } = tiptap.state.selection
  let alignment: TextAlignment | null = null
  let found = false
  // The first text block of the selection decides (a caret has exactly one; "select all" starts at the first one).
  tiptap.state.doc.nodesBetween(from, Math.max(from, to), (node) => {
    if (found) return false
    if (node.isTextblock) {
      found = true
      alignment = normalizeTextAlign(node.attrs.textAlign)
      return false
    }
    return true
  })
  return alignment ?? 'left'
}

const MARK_COMMANDS: Record<'bold' | 'italic' | 'underline' | 'strike', (chain: ChainedCommands) => ChainedCommands> = {
  bold: (chain) => chain.toggleBold(),
  italic: (chain) => chain.toggleItalic(),
  underline: (chain) => chain.toggleUnderline(),
  strike: (chain) => chain.toggleStrike(),
}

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
  const fontSizes = options.fontSizes ?? FONT_SIZE_PRESETS_PT
  const lineSpacings = options.lineSpacings ?? DEFAULT_LINE_SPACINGS
  const marginPresets = options.marginPresets ?? DEFAULT_MARGIN_PRESETS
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

  const controls: Control[] = []
  const dropdowns: Dropdown[] = []

  const makeButton = (icon: IconName | null, label: string): HTMLButtonElement => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'ddt-tb-btn'
    button.title = label
    button.setAttribute('aria-label', label)
    if (icon) button.innerHTML = iconHtml(icon)
    return button
  }

  const addDropdownButton = (button: HTMLButtonElement, panelLabel: string, entries: () => Entry[], onPick: (value: string) => void): Dropdown => {
    button.insertAdjacentHTML('beforeend', iconHtml('chevronDown', 18))
    const dropdown = createDropdown(doc, button, panelLabel, entries, onPick, iconHtml('check', 16))
    dropdowns.push(dropdown)
    root.appendChild(dropdown.root)
    controls.push({
      update: (_t, editable) => {
        button.disabled = !editable
        if (!editable) dropdown.close()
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
        const button = makeButton(item, labels[item])
        button.addEventListener('click', () => {
          MARK_COMMANDS[item](tiptap().chain().focus()).run()
        })
        root.appendChild(button)
        controls.push({
          update: (t, editable) => {
            button.disabled = !editable
            button.setAttribute('aria-pressed', String(t.isActive(item)))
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
          update: (_t, editable) => {
            button.disabled = !editable
          },
        })
        return
      }
      case 'alignLeft':
      case 'alignCenter':
      case 'alignRight':
      case 'alignDistribute': {
        const alignment = ALIGNMENTS[item]
        const button = makeButton(item, labels[item])
        button.addEventListener('click', () => {
          tiptap().chain().focus().setTextAlign(alignment).run()
        })
        root.appendChild(button)
        controls.push({
          update: (t, editable) => {
            button.disabled = !editable
            button.setAttribute('aria-pressed', String(currentAlignment(t) === alignment))
          },
        })
        return
      }
      case 'undo':
      case 'redo': {
        const button = makeButton(item, labels[item])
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
        addDropdownButton(button, labels.fontFamily, entriesOf, (value) => {
          const chain = tiptap().chain().focus()
          const font = value === '' ? undefined : fonts[Number(value)]
          if (font) chain.setFontFamily(font.family).run()
          else chain.unsetFontFamily().run()
        })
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
        const button = makeButton('fontSize', labels.fontSize)
        // The size at the caret is written next to the icon, so the control also works as a read-out.
        const sizeText = doc.createElement('span')
        sizeText.className = 'ddt-tb-size'
        button.appendChild(sizeText)
        const currentSize = (): number | null => {
          const size = tiptap().getAttributes('textStyle').fontSize as unknown
          return typeof size === 'number' ? size : null
        }
        addDropdownButton(
          button,
          labels.fontSize,
          () => [
            { kind: 'item', value: '', label: labels.defaultValue, checked: currentSize() === null },
            ...fontSizes.map((pt): Entry => ({ kind: 'item', value: String(pt), label: `${pt} pt`, checked: currentSize() === pt })),
          ],
          (value) => {
            const chain = tiptap().chain().focus()
            if (value === '') chain.unsetFontSize().run()
            else chain.setFontSize(Number(value)).run()
          },
        )
        controls.push({
          update: () => {
            const size = currentSize()
            sizeText.textContent = size === null ? '' : String(size)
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
            return lineSpacings.map((value): Entry => ({ kind: 'item', value: String(value), label: String(value), checked: Math.abs(current - value) < 0.001 }))
          },
          (value) => {
            editor.setLayout({ lineHeight: Number(value) })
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
            return marginPresets.map((preset): Entry => ({
              kind: 'item',
              value: String(preset.mm),
              label: `${preset.label} (${preset.mm} mm)`,
              checked: [m.top, m.right, m.bottom, m.left].every((side) => Math.abs(side - preset.mm) < 0.01),
            }))
          },
          (value) => {
            const mm = Number(value)
            editor.setLayout({ marginsMm: { top: mm, right: mm, bottom: mm, left: mm } })
            editor.focus()
          },
        )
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
    for (const control of controls) control.update(t, editable)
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

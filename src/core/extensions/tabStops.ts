import { Extension, Node, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { TEXT_BLOCK_TYPES, updateTextBlocks } from './blockAttrs.js'
import { MAX_INDENT_MM } from '../../spec/index.js'
import { clamp, parseCssLengthMm, round2 } from './css.js'

/** Word's default tab / indent step is 0.5 inch. */
export const INDENT_STEP_MM = 12.7
/** The same limit the ruler's indent markers use (`MAX_INDENT_MM`, src/spec). */
export const INDENT_MAX_MM = MAX_INDENT_MM
export const TAB_WIDTH_EM = 2

/**
 * What the Tab key does in the editor. `'tab'` (default, like Word): Tab inserts a tab stop (in a list or table it indents or moves
 * between cells). `'focus'`: Tab and Shift+Tab always leave the editor like in any other form field. In both modes, Escape followed
 * by Tab (or Shift+Tab) leaves the editor, so a keyboard user is never trapped (WCAG 2.1.2).
 */
export type TabKeyMode = 'tab' | 'focus'

export interface TabStopOptions {
  tabKey: TabKeyMode
}

/** Escape arms the next Tab press to be left to the browser (move focus). Any other key, a click or a blur disarms it. */
const tabEscapeKey = new PluginKey('ddtTabEscape')

const normalizeIndent = (value: unknown, min: number): number | null => {
  const n = typeof value === 'number' ? value : Number.NaN
  return Number.isFinite(n) ? round2(clamp(n, min, INDENT_MAX_MM)) : null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tabStops: {
      /** Inserts a tab at the cursor (a real inline node, so whitespace collapsing cannot change layout). */
      insertTab: () => ReturnType
      /** Sets paragraph indents in millimetres. Omitted keys are left unchanged. */
      setParagraphIndent: (indent: { leftMm?: number; firstLineMm?: number }) => ReturnType
      /** Hanging indent: the first line starts at the margin, the following lines are indented by `mm`. */
      setHangingIndent: (mm: number) => ReturnType
      increaseIndent: () => ReturnType
      decreaseIndent: () => ReturnType
      unsetParagraphIndent: () => ReturnType
    }
  }
}

/** An inline tab character. Width is `TAB_WIDTH_EM` em, set inline so it works without any stylesheet. */
export const TabStop = Node.create<TabStopOptions>({
  name: 'tabStop',
  // Lower than the table and list extensions so their Tab handling runs first.
  priority: 50,
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  parseHTML() {
    // Higher than the text-style mark, which also claims every <span style="...">.
    return [{ tag: 'span[data-tab-stop]', priority: 60 }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-tab-stop': 'true',
        'aria-hidden': 'true',
        style: `display: inline-block; width: ${TAB_WIDTH_EM}em`,
      }),
    ]
  },

  renderText() {
    return '\t'
  },

  addOptions() {
    return { tabKey: 'tab' }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: tabEscapeKey,
        view: (view) => {
          let armed = false
          const dom = view.dom
          const disarm = (): void => {
            armed = false
          }
          // A capture listener runs before ProseMirror's own keydown handling, which would otherwise swallow the Tab.
          const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
              armed = !event.isComposing
              return
            }
            // Pressing Shift for Shift+Tab is part of the same gesture.
            if (event.key === 'Shift') return
            const leave = event.key === 'Tab' && armed && !event.ctrlKey && !event.metaKey && !event.altKey
            armed = false
            // Not prevented: the browser moves the focus (Shift+Tab backwards) as it does for any other page element.
            if (leave) event.stopImmediatePropagation()
          }
          dom.addEventListener('keydown', onKeyDown, true)
          dom.addEventListener('blur', disarm)
          dom.addEventListener('pointerdown', disarm)
          return {
            destroy: () => {
              dom.removeEventListener('keydown', onKeyDown, true)
              dom.removeEventListener('blur', disarm)
              dom.removeEventListener('pointerdown', disarm)
            },
          }
        },
      }),
    ]
  },

  addKeyboardShortcuts() {
    const focusMode = (): boolean => this.options.tabKey === 'focus'
    return {
      // Inside a list the Tab key belongs to the list (indent item), so only swallow it there.
      Tab: () => {
        if (focusMode()) return false
        return this.editor.isActive('listItem') ? true : this.editor.commands.insertTab()
      },
      'Shift-Tab': () => {
        if (focusMode()) return false
        if (this.editor.isActive('listItem')) return true
        const { selection } = this.editor.state
        const before = selection.empty ? selection.$from.nodeBefore : null
        if (before?.type.name !== this.name) return false
        return this.editor.commands.deleteRange({ from: selection.from - before.nodeSize, to: selection.from })
      },
    }
  },
})

/**
 * Left indent (`indentLeftMm`) and first-line indent (`indentFirstLineMm`, negative = hanging)
 * for paragraphs and headings, plus the commands the toolbar/ruler use to change them.
 */
export const ParagraphIndent = Extension.create({
  name: 'paragraphIndent',

  addGlobalAttributes() {
    return [
      {
        types: [...TEXT_BLOCK_TYPES],
        attributes: {
          indentLeftMm: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const mm = parseCssLengthMm(element.style.marginLeft)
              return mm !== null && mm > 0 ? normalizeIndent(mm, 0) : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const mm = normalizeIndent(attributes.indentLeftMm, 0)
              return mm ? { style: `margin-left: ${mm}mm` } : {}
            },
          },
          indentFirstLineMm: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const mm = parseCssLengthMm(element.style.textIndent)
              return mm !== null && mm !== 0 ? normalizeIndent(mm, -INDENT_MAX_MM) : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const mm = normalizeIndent(attributes.indentFirstLineMm, -INDENT_MAX_MM)
              return mm ? { style: `text-indent: ${mm}mm` } : {}
            },
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      insertTab:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: 'tabStop' }),

      setParagraphIndent:
        ({ leftMm, firstLineMm }) =>
        ({ tr, dispatch }) => {
          const patch: Record<string, unknown> = {}
          if (leftMm !== undefined) patch.indentLeftMm = normalizeIndent(leftMm, 0) || null
          if (firstLineMm !== undefined) patch.indentFirstLineMm = normalizeIndent(firstLineMm, -INDENT_MAX_MM) || null
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, () => (dispatch ? patch : null))
        },

      setHangingIndent:
        (mm) =>
        ({ commands }) => {
          const size = normalizeIndent(mm, 0)
          return size === null ? false : commands.setParagraphIndent({ leftMm: size, firstLineMm: -size })
        },

      increaseIndent:
        () =>
        ({ tr, dispatch }) => {
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, (node) =>
            dispatch ? { indentLeftMm: normalizeIndent(((node.attrs.indentLeftMm as number | null) ?? 0) + INDENT_STEP_MM, 0) } : null,
          )
        },

      decreaseIndent:
        () =>
        ({ tr, dispatch }) => {
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, (node) => {
            if (!dispatch) return null
            const next = normalizeIndent(((node.attrs.indentLeftMm as number | null) ?? 0) - INDENT_STEP_MM, 0)
            return { indentLeftMm: next || null }
          })
        },

      unsetParagraphIndent:
        () =>
        ({ tr, dispatch }) => {
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, () => (dispatch ? { indentLeftMm: null, indentFirstLineMm: null } : null))
        },
    }
  },
})

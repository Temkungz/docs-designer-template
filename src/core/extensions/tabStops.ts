import { Extension, Node, mergeAttributes } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { TEXT_BLOCK_TYPES, updateTextBlocks } from './blockAttrs.js'
import { MAX_INDENT_MM, clampParagraphIndent, resolveIndentMove, type ParagraphIndentMm } from '../../spec/index.js'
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

const indentOf = (node: PMNode): ParagraphIndentMm => ({
  leftMm: (node.attrs.indentLeftMm as number | null) ?? 0,
  firstLineMm: (node.attrs.indentFirstLineMm as number | null) ?? 0,
})

const indentAttrs = (indent: ParagraphIndentMm): Record<string, unknown> => ({
  indentLeftMm: indent.leftMm || null,
  indentFirstLineMm: indent.firstLineMm || null,
})

export interface ParagraphIndentOptions {
  /**
   * Width of the text area (page width minus the side margins) in mm. The indent commands keep paragraphs inside it, like the ruler's
   * indent markers do. `createDocumentEditor` passes the current page layout; on its own the only limit is `INDENT_MAX_MM`.
   */
  contentWidthMm: () => number
  /**
   * Draw a paragraph indent no further right than the text area allows (`maxIndentMm`, at least 10 mm left for the text), so a
   * large indent does not squeeze the text to nothing or push it past the right margin when the paper gets narrow. Display only:
   * the value kept in the document does not change. The indent buttons and the ruler start from the indent that is drawn.
   * Default true; `false` draws the stored value as it is.
   */
  shrinkIndent: boolean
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
export const ParagraphIndent = Extension.create<ParagraphIndentOptions>({
  name: 'paragraphIndent',

  addOptions() {
    return { contentWidthMm: () => Number.POSITIVE_INFINITY, shrinkIndent: true }
  },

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
              // `--ddt-il` / `--ddt-if` hand the stored values to the rule in BASE_CSS that shrinks them to the width of the page.
              return mm ? { style: this.options.shrinkIndent ? `margin-left: ${mm}mm; --ddt-il: ${mm}mm` : `margin-left: ${mm}mm` } : {}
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
              return mm ? { style: this.options.shrinkIndent ? `text-indent: ${mm}mm; --ddt-if: ${mm}mm` : `text-indent: ${mm}mm` } : {}
            },
          },
        },
      },
    ]
  },

  addCommands() {
    // What is drawn: the stored indent, shrunk to the text area when `shrinkIndent` is on (the same rule as the CSS in BASE_CSS).
    const shown = (node: PMNode): ParagraphIndentMm =>
      this.options.shrinkIndent ? clampParagraphIndent(indentOf(node), this.options.contentWidthMm()) : indentOf(node)
    // The indent buttons move the whole paragraph by the same rule as the ruler's "left" marker.
    const step = (node: PMNode, deltaMm: number): ParagraphIndentMm => {
      const contentWidthMm = this.options.contentWidthMm()
      const moved = resolveIndentMove({ marker: 'left', startMm: shown(node), deltaMm, contentWidthMm, stepMm: 0 })
      return clampParagraphIndent(moved, contentWidthMm)
    }
    return {
      insertTab:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: 'tabStop' }),

      setParagraphIndent:
        ({ leftMm, firstLineMm }) =>
        ({ tr, dispatch }) => {
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, (node) => {
            if (!dispatch) return null
            const current = shown(node)
            const wanted = {
              leftMm: leftMm === undefined ? current.leftMm : leftMm,
              firstLineMm: firstLineMm === undefined ? current.firstLineMm : firstLineMm,
            }
            return indentAttrs(clampParagraphIndent(wanted, this.options.contentWidthMm()))
          })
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
          return updateTextBlocks(tr, from, to, (node) => (dispatch ? indentAttrs(step(node, INDENT_STEP_MM)) : null))
        },

      decreaseIndent:
        () =>
        ({ tr, dispatch }) => {
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, (node) => (dispatch ? indentAttrs(step(node, -INDENT_STEP_MM)) : null))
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

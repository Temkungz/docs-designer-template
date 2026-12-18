import { findParentNodeClosestToPos, type CommandProps } from '@tiptap/core'
import Table from '@tiptap/extension-table'
import type { Node as ProseNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    repeatHeader: {
      /** Turns "repeat the header row on every page" on or off for the table the caret is in (a table at the top level of the document). */
      toggleRepeatHeader: () => ReturnType
      /** Sets it on or off for the table the caret is in. */
      setRepeatHeader: (repeat: boolean) => ReturnType
    }
  }
}

/** The table of the document level (not one inside a cell) around a position, with its position, and how many tables the position stands in. */
function tableAround(state: EditorState): { node: ProseNode; pos: number; depth: number } | null {
  const { $from } = state.selection
  const found = findParentNodeClosestToPos($from, (node) => node.type.name === 'table')
  if (!found) return null
  let depth = 0
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'table') depth++
  return { node: found.node, pos: found.pos, depth }
}

/** Whether every cell of the first row is a header cell: only such a table has a header row to repeat. */
export function hasHeaderRow(table: ProseNode): boolean {
  const row = table.firstChild
  if (!row || row.childCount === 0) return false
  let header = true
  row.forEach((cell) => {
    if (cell.type.name !== 'tableHeader') header = false
  })
  return header
}

/**
 * Where the caret stands in respect of "repeat header row": `null` when the command does not apply (no table, a table inside a cell of
 * another table, which Word does not repeat either, or no header row to repeat), otherwise whether the table repeats its header row.
 */
export function repeatHeaderState(state: EditorState): boolean | null {
  const at = tableAround(state)
  if (!at || at.depth !== 1 || !hasHeaderRow(at.node)) return null
  return at.node.attrs.repeatHeader === true
}

/**
 * The table of the editor with one more setting: `repeatHeader` (default false). With it on, the header row (the leading rows made of
 * header cells) is drawn again at the top of every page that the table continues on, on screen and in print. It is kept in the saved
 * document as the attribute `repeatHeader` of the table; a table without it does not repeat.
 */
export const RepeatHeaderTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      repeatHeader: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('data-repeat-header'),
        renderHTML: (attributes: Record<string, unknown>) => (attributes.repeatHeader === true ? { 'data-repeat-header': '' } : {}),
      },
    }
  },

  addCommands() {
    const set =
      (repeat: boolean | null) =>
      ({ state, tr, dispatch }: CommandProps): boolean => {
        const at = tableAround(state)
        if (!at || at.depth !== 1 || !hasHeaderRow(at.node)) return false
        const next = repeat ?? at.node.attrs.repeatHeader !== true
        if (dispatch) dispatch(tr.setNodeMarkup(at.pos, undefined, { ...at.node.attrs, repeatHeader: next }))
        return true
      }
    return {
      ...this.parent?.(),
      toggleRepeatHeader: () => set(null),
      setRepeatHeader: (repeat: boolean) => set(repeat),
    }
  },
})

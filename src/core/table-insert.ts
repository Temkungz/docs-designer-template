import type { Editor } from '@tiptap/core'
import { createTable } from '@tiptap/extension-table'
import type { Node as ProseNode, ResolvedPos } from '@tiptap/pm/model'
import { TextSelection, type EditorState } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'

/** The size of the table that the table menu inserts when the host app does not choose one: 3 rows, 3 columns, a header row. */
export const TABLE_DEFAULT_SIZE = { rows: 3, cols: 3, headerRow: true, repeatHeader: false } as const
/** The most rows and columns that `insertTable` makes (a bigger number is cut to this). */
export const TABLE_SIZE_LIMITS = { rows: 100, cols: 20 } as const
/** How many tables may stand inside each other by default: a table, and one table inside a cell of it. */
export const TABLE_DEFAULT_MAX_DEPTH = 2

export interface TableSize {
  rows?: number
  cols?: number
  /** Make the first row a header row. Default true. */
  headerRow?: boolean
  /** Repeat the header row at the top of every page the new table continues on (needs `headerRow`). Default false. */
  repeatHeader?: boolean
}

export interface ResolvedTableSize {
  rows: number
  cols: number
  headerRow: boolean
  repeatHeader: boolean
}

const whole = (value: unknown, fallback: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(1, Math.round(value))) : fallback

/** The size to insert: missing, not-a-number or out-of-range parts fall back to the default or are cut to 1..`TABLE_SIZE_LIMITS`. */
export function normalizeTableSize(size?: TableSize | null): ResolvedTableSize {
  return {
    rows: whole(size?.rows, TABLE_DEFAULT_SIZE.rows, TABLE_SIZE_LIMITS.rows),
    cols: whole(size?.cols, TABLE_DEFAULT_SIZE.cols, TABLE_SIZE_LIMITS.cols),
    headerRow: typeof size?.headerRow === 'boolean' ? size.headerRow : TABLE_DEFAULT_SIZE.headerRow,
    repeatHeader: typeof size?.repeatHeader === 'boolean' ? size.repeatHeader : TABLE_DEFAULT_SIZE.repeatHeader,
  }
}

/** The largest table depth that the toolbar allows: a whole number from 1, `Infinity` for no limit, anything else gives the default (2). */
export function normalizeTableMaxDepth(value: unknown): number {
  if (value === Infinity) return Infinity
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.floor(value)) : TABLE_DEFAULT_MAX_DEPTH
}

/** How many tables the position stands in: 0 outside every table, 1 in a table, 2 in a table inside a cell, and so on. */
export function tableDepth($pos: ResolvedPos): number {
  let depth = 0
  for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === 'table') depth++
  return depth
}

/**
 * Whether `insertTable` may run here: the editor is editable, no group of cells is selected, and the caret is in fewer than
 * `maxDepth` tables (default 2, so a table can be put in a cell of a table, but not in a cell of that one).
 */
export function canInsertTable(editor: Editor, maxDepth: number = TABLE_DEFAULT_MAX_DEPTH): boolean {
  const { selection } = editor.state
  return editor.isEditable && !(selection instanceof CellSelection) && tableDepth(selection.$from) < normalizeTableMaxDepth(maxDepth)
}

interface Plan {
  /** Delete the selected text first. */
  deleteFirst: boolean
  /** Split the paragraph here first (the caret was in the middle of it). */
  splitAt: number | null
  /** Where the table goes, and how much of the document it takes the place of (an empty paragraph). */
  pos: number
  replace: number
}

/** Works out where the table goes on a copy, so that a place that does not take a table changes nothing. `state` is the editor's own state (a command's `state.tr` is the live transaction, not a copy). */
function planInsert(state: EditorState, table: ProseNode): Plan | null {
  if (state.selection instanceof CellSelection) return null
  const sim = state.tr
  const deleteFirst = !sim.selection.empty
  if (deleteFirst) sim.deleteSelection()
  const $from = sim.selection.$from
  let pos: number
  let replace = 0
  let splitAt: number | null = null
  if (!$from.parent.isTextblock) pos = sim.selection.to
  else if ($from.parent.content.size === 0) {
    pos = $from.before()
    replace = $from.parent.nodeSize
  } else if ($from.parentOffset === 0) pos = $from.before()
  else if ($from.parentOffset === $from.parent.content.size) pos = $from.after()
  else {
    splitAt = $from.pos
    pos = $from.pos + 1
  }
  if (splitAt !== null) sim.split(splitAt)
  const $pos = sim.doc.resolve(pos)
  const index = $pos.index()
  return $pos.parent.canReplaceWith(index, index + (replace ? 1 : 0), table.type) ? { deleteFirst, splitAt, pos, replace } : null
}

/**
 * Puts a table at the caret, also inside a cell of another table. A selected text is replaced; in the middle of a paragraph the
 * paragraph is split around the table. A paragraph is always left below the table when the table would be the last thing of its
 * cell or of the document, so there is room to type under it. The caret goes into the first cell; one undo step takes it all back.
 * Returns false (and changes nothing) when a group of cells is selected or the place does not take a table.
 */
export function insertTable(editor: Editor, size?: TableSize | null): boolean {
  const { rows, cols, headerRow, repeatHeader } = normalizeTableSize(size)
  return editor
    .chain()
    .focus()
    .command(({ tr, state, dispatch }) => {
      const paragraph = state.schema.nodes.paragraph
      if (!paragraph) return false
      const plain = createTable(state.schema, rows, cols, headerRow)
      const table = headerRow && repeatHeader ? plain.type.create({ ...plain.attrs, repeatHeader: true }, plain.content) : plain
      const plan = planInsert(editor.state, table)
      if (!plan) return false
      if (!dispatch) return true
      if (plan.deleteFirst) tr.deleteSelection()
      if (plan.splitAt !== null) tr.split(plan.splitAt)
      if (plan.replace) tr.replaceWith(plan.pos, plan.pos + plan.replace, table)
      else tr.insert(plan.pos, table)
      const end = plan.pos + table.nodeSize
      if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, paragraph.create())
      tr.setSelection(TextSelection.near(tr.doc.resolve(plan.pos + 1))).scrollIntoView()
      return true
    })
    .run()
}

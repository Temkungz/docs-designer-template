// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { CellSelection } from '@tiptap/pm/tables'
import { TextSelection } from '@tiptap/pm/state'
import {
  TABLE_DEFAULT_MAX_DEPTH,
  TABLE_SIZE_LIMITS,
  canInsertTable,
  insertTable,
  normalizeTableMaxDepth,
  normalizeTableSize,
  tableDepth,
} from '../../src/core/index.js'
import type { JsonNode } from '../../src/spec/index.js'
import { docOf, makeEditor, para } from './helpers.js'

let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
})

const cell = (...content: JsonNode[]): JsonNode => ({ type: 'tableCell', content })
const row = (...cells: JsonNode[]): JsonNode => ({ type: 'tableRow', content: cells })
const table = (...rows: JsonNode[]): JsonNode => ({ type: 'table', content: rows })
/** The types of the children of a node, as one string: `paragraph table paragraph`. */
const kinds = (node: JsonNode | undefined): string => (node?.content ?? []).map((n) => n.type).join(' ')
const doc = (e: Editor): JsonNode => e.getJSON() as JsonNode
/** Puts the caret in the first text with this content, `at` characters from its start (default: the end). */
function caretIn(e: Editor, text: string, at?: number): void {
  let found = -1
  e.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === text) found = pos
  })
  if (found < 0) throw new Error('no text ' + text)
  e.commands.setTextSelection(found + (at ?? text.length))
}

describe('normalizeTableSize and normalizeTableMaxDepth', () => {
  it('keeps the default for what is missing or not a number, rounds, and cuts to the limits', () => {
    expect(normalizeTableSize()).toEqual({ rows: 3, cols: 3, headerRow: true, repeatHeader: false })
    expect(normalizeTableSize({ rows: 5, cols: 2, headerRow: false })).toEqual({ rows: 5, cols: 2, headerRow: false, repeatHeader: false })
    expect(normalizeTableSize({ rows: '8' as never, cols: NaN, headerRow: 'no' as never })).toEqual({ rows: 3, cols: 3, headerRow: true, repeatHeader: false })
    expect(normalizeTableSize({ rows: 2.6, cols: 0 })).toEqual({ rows: 3, cols: 1, headerRow: true, repeatHeader: false })
    expect(normalizeTableSize({ rows: -4, cols: Infinity })).toEqual({ rows: 1, cols: 3, headerRow: true, repeatHeader: false })
    expect(normalizeTableSize({ rows: 100000, cols: 100000 })).toEqual({ rows: TABLE_SIZE_LIMITS.rows, cols: TABLE_SIZE_LIMITS.cols, headerRow: true, repeatHeader: false })
  })

  it('takes a whole number from 1 or Infinity for the depth, anything else gives 2', () => {
    expect(TABLE_DEFAULT_MAX_DEPTH).toBe(2)
    expect(normalizeTableMaxDepth(undefined)).toBe(2)
    expect(normalizeTableMaxDepth('3')).toBe(2)
    expect(normalizeTableMaxDepth(NaN)).toBe(2)
    expect(normalizeTableMaxDepth(0)).toBe(1)
    expect(normalizeTableMaxDepth(3.9)).toBe(3)
    expect(normalizeTableMaxDepth(Infinity)).toBe(Infinity)
  })
})

describe('insertTable', () => {
  it('puts a table after a paragraph at its end and leaves a paragraph below it, the caret in the first cell', () => {
    editor = makeEditor(docOf(para('abc')))
    caretIn(editor, 'abc')
    expect(insertTable(editor, { rows: 2, cols: 3, headerRow: false })).toBe(true)
    expect(kinds(doc(editor))).toBe('paragraph table paragraph')
    const t = doc(editor).content![1]!
    expect(t.content!.length).toBe(2)
    expect(t.content![0]!.content!.map((c) => c.type)).toEqual(['tableCell', 'tableCell', 'tableCell'])
    expect(editor.isActive('table')).toBe(true)
    expect(tableDepth(editor.state.selection.$from)).toBe(1)
  })

  it('makes a header row by default, with the given size', () => {
    editor = makeEditor(docOf(para('abc')))
    caretIn(editor, 'abc')
    insertTable(editor)
    const t = doc(editor).content![1]!
    expect(t.content!.length).toBe(3)
    expect(t.content![0]!.content!.map((c) => c.type)).toEqual(['tableHeader', 'tableHeader', 'tableHeader'])
    expect(t.content![1]!.content![0]!.type).toBe('tableCell')
  })

  it('splits the paragraph when the caret is in the middle of it, and puts the table at the start of a paragraph before it', () => {
    editor = makeEditor(docOf(para('abcdef')))
    caretIn(editor, 'abcdef', 3)
    insertTable(editor, { rows: 1, cols: 1 })
    expect(kinds(doc(editor))).toBe('paragraph table paragraph')
    expect(editor.getText()).toContain('abc')
    expect(doc(editor).content![0]!.content![0]!.text).toBe('abc')
    expect(doc(editor).content![2]!.content![0]!.text).toBe('def')
    editor.destroy()
    editor = makeEditor(docOf(para('xyz')))
    caretIn(editor, 'xyz', 0)
    insertTable(editor, { rows: 1, cols: 1 })
    expect(kinds(doc(editor))).toBe('table paragraph')
  })

  it('takes the place of an empty paragraph and replaces a selected text', () => {
    editor = makeEditor(docOf({ type: 'paragraph' }))
    insertTable(editor, { rows: 1, cols: 1 })
    expect(kinds(doc(editor))).toBe('table paragraph')
    editor.destroy()
    editor = makeEditor(docOf(para('keep SELECTED keep')))
    editor.commands.setTextSelection({ from: 6, to: 14 })
    insertTable(editor, { rows: 1, cols: 1 })
    expect(JSON.stringify(doc(editor))).not.toContain('SELECTED')
    expect(kinds(doc(editor))).toBe('paragraph table paragraph')
  })

  it('works inside a cell: a table in the cell, a paragraph below it, and the paragraph above it kept', () => {
    editor = makeEditor(docOf(table(row(cell(para('A1')), cell(para('B1'))), row(cell(para('A2')), cell(para('B2'))))))
    caretIn(editor, 'B1')
    expect(tableDepth(editor.state.selection.$from)).toBe(1)
    expect(insertTable(editor, { rows: 2, cols: 2, headerRow: false })).toBe(true)
    const outer = doc(editor).content![0]!
    expect(outer.content!.length).toBe(2)
    const b1 = outer.content![0]!.content![1]!
    expect(kinds(b1)).toBe('paragraph table paragraph')
    expect(b1.content![1]!.content!.length).toBe(2)
    expect(tableDepth(editor.state.selection.$from)).toBe(2)
    // nothing else of the outer table changed
    expect(kinds(outer.content![0])).toBe('tableCell tableCell')
    expect(kinds(outer.content![1])).toBe('tableCell tableCell')
  })

  it('is one undo step, also with the paragraph that is added below the table', () => {
    editor = makeEditor(docOf(table(row(cell(para('A1'))))))
    const before = JSON.stringify(doc(editor))
    caretIn(editor, 'A1')
    insertTable(editor, { rows: 2, cols: 2 })
    expect(JSON.stringify(doc(editor))).not.toBe(before)
    editor.commands.undo()
    expect(JSON.stringify(doc(editor))).toBe(before)
    editor.commands.redo()
    expect(JSON.stringify(doc(editor))).toContain('"type":"table","attrs":{"repeatHeader":false},"content":[{"type":"tableRow","content":[{"type":"tableHeader"')
  })

  it('does nothing while a group of cells is selected, and the entry check says so', () => {
    editor = makeEditor(docOf(table(row(cell(para('A')), cell(para('B'))))))
    const cellPos: number[] = []
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === 'tableCell') cellPos.push(pos)
    })
    editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, cellPos[0]!, cellPos[1]!)))
    const before = JSON.stringify(doc(editor))
    expect(canInsertTable(editor)).toBe(false)
    expect(insertTable(editor)).toBe(false)
    expect(JSON.stringify(doc(editor))).toBe(before)
  })

  it('canInsertTable follows the depth: 2 by default, 1 and 3 and Infinity when asked, and never in view mode', () => {
    const inner = table(row(cell(para('deep'))))
    editor = makeEditor(docOf(para('top'), table(row(cell(para('mid'), inner)))))
    caretIn(editor, 'top')
    expect(canInsertTable(editor)).toBe(true)
    caretIn(editor, 'mid')
    expect(tableDepth(editor.state.selection.$from)).toBe(1)
    expect(canInsertTable(editor)).toBe(true)
    expect(canInsertTable(editor, 1)).toBe(false)
    caretIn(editor, 'deep')
    expect(tableDepth(editor.state.selection.$from)).toBe(2)
    expect(canInsertTable(editor)).toBe(false)
    expect(canInsertTable(editor, 3)).toBe(true)
    expect(canInsertTable(editor, Infinity)).toBe(true)
    editor.setEditable(false)
    expect(canInsertTable(editor, Infinity)).toBe(false)
  })

  it('goes into a cell of a nested table when the depth allows it, and keeps the document valid', () => {
    editor = makeEditor(docOf(table(row(cell(para('mid'), table(row(cell(para('deep')))))))))
    caretIn(editor, 'deep')
    expect(insertTable(editor, { rows: 1, cols: 1 })).toBe(true)
    expect(tableDepth(editor.state.selection.$from)).toBe(3)
    expect(() => editor!.state.doc.check()).not.toThrow()
  })

  it('leaves a text caret in the first cell, in its paragraph', () => {
    editor = makeEditor(docOf(para('one'), para('two')))
    caretIn(editor, 'two')
    insertTable(editor, { rows: 2, cols: 2 })
    const sel = editor.state.selection
    expect(sel instanceof TextSelection).toBe(true)
    expect(sel.$from.parent.type.name).toBe('paragraph')
    expect(sel.$from.node(-1).type.name).toBe('tableHeader')
  })
})

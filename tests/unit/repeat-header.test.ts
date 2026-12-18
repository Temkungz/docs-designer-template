// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { CellSelection } from '@tiptap/pm/tables'
import { insertTable, normalizeTableSize, repeatHeaderState } from '../../src/core/index.js'
import { computePageBreaks, fromEditorContent, toEditorContent, type JsonNode, type LayoutUnit } from '../../src/spec/index.js'
import { docOf, makeEditor, para } from './helpers.js'

let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
})

const th = (text: string): JsonNode => ({ type: 'tableHeader', content: [para(text)] })
const td = (text: string): JsonNode => ({ type: 'tableCell', content: [para(text)] })
const row = (...cells: JsonNode[]): JsonNode => ({ type: 'tableRow', content: cells })
const table = (rows: JsonNode[], attrs?: Record<string, unknown>): JsonNode => ({ type: 'table', ...(attrs ? { attrs } : {}), content: rows })
const tables = (e: Editor): JsonNode[] => ((e.getJSON() as JsonNode).content ?? []).filter((n) => n.type === 'table')

function caretIn(e: Editor, text: string): void {
  let found = -1
  e.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === text) found = pos
  })
  if (found < 0) throw new Error('no text ' + text)
  e.commands.setTextSelection(found + text.length)
}

describe('the repeatHeader setting of a table', () => {
  it('is off for a table that does not have it, and the command turns it on and off for the table at the caret', () => {
    editor = makeEditor(docOf(table([row(th('A'), th('B')), row(td('a'), td('b'))])))
    caretIn(editor, 'a')
    expect(repeatHeaderState(editor.state)).toBe(false)
    expect(editor.commands.toggleRepeatHeader()).toBe(true)
    expect(tables(editor)[0]?.attrs?.repeatHeader).toBe(true)
    expect(repeatHeaderState(editor.state)).toBe(true)
    expect(editor.commands.setRepeatHeader(false)).toBe(true)
    expect(repeatHeaderState(editor.state)).toBe(false)
  })

  it('is one step of the history', () => {
    editor = makeEditor(docOf(table([row(th('A')), row(td('a'))])))
    caretIn(editor, 'a')
    editor.commands.toggleRepeatHeader()
    expect(repeatHeaderState(editor.state)).toBe(true)
    editor.commands.undo()
    expect(repeatHeaderState(editor.state)).toBe(false)
  })

  it('does not apply to a table without a header row, outside a table, or in a table inside a cell (Word repeats none of those)', () => {
    editor = makeEditor(
      docOf(
        para('outside'),
        table([row(td('x'), td('y'))]),
        table([row(th('H'), th('I')), row(td('q'), { type: 'tableCell', content: [table([row(th('NH')), row(td('n'))]), { type: 'paragraph' }] })]),
      ),
    )
    caretIn(editor, 'outside')
    expect(editor.can().toggleRepeatHeader()).toBe(false)
    caretIn(editor, 'x')
    expect(repeatHeaderState(editor.state)).toBeNull()
    expect(editor.can().toggleRepeatHeader()).toBe(false)
    caretIn(editor, 'n')
    expect(repeatHeaderState(editor.state)).toBeNull()
    expect(editor.can().toggleRepeatHeader()).toBe(false)
    caretIn(editor, 'q')
    expect(editor.can().toggleRepeatHeader()).toBe(true)
  })

  it('does not apply to a selected group of cells that is not in a header table either', () => {
    editor = makeEditor(docOf(table([row(td('x'), td('y'))])))
    caretIn(editor, 'x')
    editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, 2)))
    expect(editor.can().toggleRepeatHeader()).toBe(false)
  })

  it('is read from a stored table and written back only when it is on', () => {
    const stored = docOf(table([row(th('A')), row(td('a'))], { repeatHeader: true }), table([row(th('B')), row(td('b'))]))
    editor = makeEditor(stored)
    const out = fromEditorContent(editor.getJSON() as JsonNode)
    const [first, second] = (out.content ?? []).filter((n) => n.type === 'table')
    expect(first?.attrs).toEqual({ repeatHeader: true })
    expect(second && 'attrs' in second).toBe(false)
  })

  it('a document made before the setting existed loads as it did', () => {
    const old = docOf(table([row(th('A')), row(td('a'))]))
    expect(toEditorContent(old).content?.[0]?.attrs).toBeUndefined()
    editor = makeEditor(old)
    expect(repeatHeaderState((caretIn(editor, 'a'), editor.state))).toBe(false)
  })

  it('is made by insertTable with repeatHeader, but only when the table has a header row', () => {
    editor = makeEditor(docOf(para('x')))
    expect(normalizeTableSize({ repeatHeader: true }).repeatHeader).toBe(true)
    expect(normalizeTableSize({ repeatHeader: 'yes' as never }).repeatHeader).toBe(false)
    caretIn(editor, 'x')
    expect(insertTable(editor, { rows: 2, cols: 2, repeatHeader: true })).toBe(true)
    expect(tables(editor)[0]?.attrs?.repeatHeader).toBe(true)
    editor.commands.undo()
    expect(insertTable(editor, { rows: 2, cols: 2, headerRow: false, repeatHeader: true })).toBe(true)
    expect(tables(editor)[0]?.attrs?.repeatHeader).toBe(false)
  })
})

describe('page breaks with a header row that repeats', () => {
  const geo = { contentHeight: 100, pitch: 130 }
  /** A table of a 20 px header row and `rows` rows of 20 px each, starting at y = 0. The body rows carry the height of the header. */
  function tableUnits(rows: number, repeat: number | undefined): LayoutUnit[] {
    const units: LayoutUnit[] = []
    for (let i = 0; i <= rows; i++) {
      const u: LayoutUnit = { top: i * 20, bottom: i * 20 + 20, blockId: i, lineIndex: 0, lineCount: 1 }
      if (i === 0) u.keepWithNext = true
      else if (repeat) u.repeat = repeat
      units.push(u)
    }
    return units
  }

  it('does nothing for a table that does not repeat', () => {
    const r = computePageBreaks(tableUnits(12, undefined), geo)
    expect(r.breaks.map((b) => [b.unitIndex, b.spacer, b.repeat])).toEqual([[5, 30, undefined], [10, 30, undefined]])
  })

  it('puts the header under the break: the row starts lower, and the next break comes sooner', () => {
    const r = computePageBreaks(tableUnits(12, 20), geo)
    // page 1 holds the header and 4 rows (y 0..100); page 2 starts with the copy (20 px) and holds 4 rows (rows 5..8), page 3 starts at row 9
    expect(r.breaks.map((b) => [b.unitIndex, b.spacer, b.repeat, b.page])).toEqual([
      [5, 30, 20, 1],
      [9, 30, 20, 2],
    ])
    expect(r.pageCount).toBe(3)
  })

  it('counts every page the document needs (what stands after the table moves down by the copies)', () => {
    const units = [...tableUnits(12, 20)]
    const last = units[units.length - 1] as LayoutUnit
    units.push({ top: last.bottom, bottom: last.bottom + 10, blockId: 99, lineIndex: 0, lineCount: 1 })
    const plain = computePageBreaks(units.map((u) => ({ ...u, repeat: undefined })), geo)
    const repeated = computePageBreaks(units, geo)
    expect(repeated.pageCount).toBeGreaterThanOrEqual(plain.pageCount)
    expect(repeated.breaks.some((b) => b.repeat === 20)).toBe(true)
  })

  it('never puts a copy under a break before the header row itself', () => {
    // a table that starts near the end of page 1: the header moves with the first row
    const lead: LayoutUnit = { top: 0, bottom: 70, blockId: 0, lineIndex: 0, lineCount: 1 }
    const rowsAt = (units: LayoutUnit[]): LayoutUnit[] => units.map((u) => ({ ...u, top: u.top + 70, bottom: u.bottom + 70, blockId: u.blockId + 1 }))
    const r = computePageBreaks([lead, ...rowsAt(tableUnits(3, 20))], geo)
    const first = r.breaks[0]
    expect(first?.unitIndex).toBe(1)
    expect(first?.repeat).toBeUndefined()
  })
})

describe('page breaks inside a row cut over pages, under a header row that repeats', () => {
  const geo = { contentHeight: 100, pitch: 130 }
  const header: LayoutUnit = { top: 0, bottom: 20, blockId: 0, lineIndex: 0, lineCount: 1, keepWithNext: true }
  /** A row below the header (y = 20) with one cell of `lines` lines of 20 px, and a short one beside it. `repeat` is the header's height, on the row and on every line. */
  function cutRow(lines: number, lineHeight: number, repeat: number | undefined): LayoutUnit[] {
    const cell = Array.from({ length: lines }, (_, i): LayoutUnit => ({
      top: 20 + i * lineHeight,
      bottom: 20 + (i + 1) * lineHeight,
      blockId: 10 + i,
      lineIndex: 0,
      lineCount: 1,
      ...(repeat ? { repeat } : {}),
    }))
    const short: LayoutUnit[] = [{ top: 20, bottom: 40, blockId: 50, lineIndex: 0, lineCount: 1, ...(repeat ? { repeat } : {}) }]
    const row: LayoutUnit = { top: 20, bottom: 20 + lines * lineHeight, blockId: 1, lineIndex: 0, lineCount: 1, cells: [cell, short], cellInset: 0, ...(repeat ? { repeat } : {}) }
    return [header, row]
  }

  it('lets the part of a cell on every later page start under the header, so each page holds fewer lines and the row grows', () => {
    const r = computePageBreaks(cutRow(12, 20, 20), geo)
    const cell = r.breaks.filter((b) => b.cell === 0)
    // page 1 holds 4 lines (y 20..100); pages 2 and 3 start with the copy (20 px) and hold 4 lines each
    expect(cell.map((b) => [b.cellUnit, b.spacer, b.repeat, b.page])).toEqual([
      [4, 30, 20, 1],
      [8, 30, 20, 2],
    ])
    expect(r.pageCount).toBe(3)
  })

  it('does not ask for a copy of the header when the table does not repeat it, and the same lines then fit more to a page', () => {
    const r = computePageBreaks(cutRow(12, 20, undefined), geo)
    const cell = r.breaks.filter((b) => b.cell === 0)
    expect(cell.map((b) => [b.cellUnit, b.spacer, b.repeat])).toEqual([[4, 30, undefined], [9, 30, undefined]])
  })

  it('a cell with no break on a page has none there; the strip is only for the cells that go on', () => {
    const r = computePageBreaks(cutRow(12, 20, 20), geo)
    expect(r.breaks.filter((b) => b.cell === 1)).toEqual([])
  })

  it('does not break again and again when one line is taller than the room under the copy', () => {
    // a 90 px line on a page of 100 px with a copy of 20 px: it cannot fit anywhere, so it is put at the top of the next page and left there
    const r = computePageBreaks(cutRow(2, 90, 20), geo)
    expect(r.breaks.length).toBeLessThanOrEqual(3)
    expect(r.pageCount).toBeLessThan(10)
  })
})

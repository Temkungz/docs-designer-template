// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { Editor } from '@tiptap/core'
import { assignParaIds, deriveParaId, planParaIds } from '../../src/core/extensions/index.js'
import { fromEditorContent, toEditorContent } from '../../src/spec/index.js'
import { loadFixture } from '../fixtures/index.js'
import { docOf, makeEditor, para, textBlocks } from './helpers.js'

let editors: Editor[] = []
const open = (content?: Parameters<typeof makeEditor>[0]): Editor => {
  const e = makeEditor(content)
  editors.push(e)
  return e
}
afterEach(() => {
  editors.forEach((e) => e.destroy())
  editors = []
})

const ids = (e: Editor): (string | null)[] => textBlocks(e.getJSON()).map((b) => (b.attrs?.paraId as string | null) ?? null)

describe('deriveParaId / planParaIds (pure)', () => {
  it('is deterministic and looks like an id', () => {
    expect(deriveParaId('0|abc')).toBe(deriveParaId('0|abc'))
    expect(deriveParaId('0|abc')).not.toBe(deriveParaId('1|abc'))
    expect(deriveParaId('x')).toMatch(/^p[0-9a-f]{16}$/)
  })

  it('keeps unique ids, replaces missing and duplicate ones, never collides', () => {
    const plan = planParaIds([
      { id: 'a', text: 'same' },
      { id: null, text: 'same' },
      { id: 'a', text: 'same' },
      { id: 'b', text: 'x' },
    ])
    expect(plan[0]).toBeNull()
    expect(plan[3]).toBeNull()
    expect(plan[1]).toMatch(/^p/)
    expect(plan[2]).toMatch(/^p/)
    expect(plan[1]).not.toBe(plan[2])
  })

  it('gives identical-text paragraphs different ids', () => {
    const plan = planParaIds([
      { id: null, text: '' },
      { id: null, text: '' },
      { id: null, text: '' },
    ])
    expect(new Set(plan).size).toBe(3)
  })
})

describe('assignParaIds (stored JSON)', () => {
  it('does not mutate its input and is idempotent', () => {
    const input = docOf(para('\u0e01'), para('\u0e02'))
    const copy = JSON.parse(JSON.stringify(input))
    const once = assignParaIds(input)
    expect(input).toEqual(copy)
    expect(assignParaIds(once)).toEqual(once)
  })
})

describe('ids in a live editor', () => {
  it('are given on load, deterministically, and equal the pure result', () => {
    const input = docOf(para('\u0e2b\u0e19\u0e36\u0e48\u0e07'), para('\u0e2a\u0e2d\u0e07'), para('\u0e2b\u0e19\u0e36\u0e48\u0e07'), { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '\u0e2b\u0e31\u0e27' }] })
    const a = ids(open(input))
    const b = ids(open(input))
    expect(a).toEqual(b)
    expect(a.every((id) => typeof id === 'string')).toBe(true)
    expect(new Set(a).size).toBe(4)
    const pure = textBlocks(assignParaIds(input)).map((n) => n.attrs?.paraId)
    expect(a).toEqual(pure)
  })

  it('are given when the content is HTML (after the create event)', async () => {
    const e = open('<p>\u0e2b\u0e19\u0e36\u0e48\u0e07</p><p>\u0e2a\u0e2d\u0e07</p>')
    await new Promise((r) => setTimeout(r, 5))
    const found = ids(e)
    expect(found.every((id) => typeof id === 'string')).toBe(true)
    expect(new Set(found).size).toBe(2)
  })

  it('keep the ids that already exist and fix duplicates on load', () => {
    const e = open(docOf(para('a', { paraId: 'keep-1' }), para('b', { paraId: 'keep-1' }), para('c', { paraId: 'keep-2' })))
    const found = ids(e)
    expect(found[0]).toBe('keep-1')
    expect(found[2]).toBe('keep-2')
    expect(found[1]).not.toBe('keep-1')
    expect(found[1]).toMatch(/^p/)
  })

  it('do not change while typing, and are stable across save and reload', () => {
    const e = open(docOf(para('abc'), para('def')))
    const before = ids(e)
    e.commands.setTextSelection(4)
    e.commands.insertContent('xyz')
    expect(ids(e)).toEqual(before)

    const saved = fromEditorContent(e.getJSON())
    const reloaded = open(toEditorContent(saved))
    expect(ids(reloaded)).toEqual(before)
  })

  it('are unique after splitting a paragraph in the middle and at the end', () => {
    const e = open(docOf(para('abcdef'), para('tail')))
    const [first] = ids(e)
    e.commands.setTextSelection(4)
    e.commands.splitBlock()
    let now = ids(e)
    expect(now).toHaveLength(3)
    expect(now[0]).toBe(first) // the first half keeps the id
    expect(new Set(now).size).toBe(3)
    expect(now.every((id) => typeof id === 'string')).toBe(true)

    e.commands.setTextSelection(e.state.doc.content.size - 1)
    e.commands.splitBlock()
    now = ids(e)
    expect(now).toHaveLength(4)
    expect(new Set(now).size).toBe(4)
  })

  it('are unique after pasting content that carries an existing id', () => {
    const e = open(docOf(para('original', { paraId: 'dup-1' }), para('other')))
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    e.commands.insertContent({ type: 'paragraph', attrs: { paraId: 'dup-1' }, content: [{ type: 'text', text: 'copy' }] })
    const found = ids(e)
    expect(found).toHaveLength(3)
    expect(new Set(found).size).toBe(3)
    expect(found[0]).toBe('dup-1')

    // pasting the HTML of a block (what the clipboard carries) behaves the same
    e.commands.insertContent(e.getHTML())
    const all = ids(e)
    expect(new Set(all).size).toBe(all.length)
  })

  it('setContent gives the new document deterministic ids', () => {
    const e = open(docOf(para('one')))
    const next = docOf(para('x'), para('y'))
    e.commands.setContent(next)
    expect(ids(e)).toEqual(textBlocks(assignParaIds(next)).map((n) => n.attrs?.paraId))
  })

  it('are unique across the biggest fixture, and undo does not break uniqueness', () => {
    const e = open(toEditorContent(loadFixture('long-thai').content))
    const found = ids(e)
    expect(found.length).toBeGreaterThan(30)
    expect(new Set(found).size).toBe(found.length)
    e.commands.setTextSelection(10)
    e.commands.splitBlock()
    e.commands.undo()
    const after = ids(e)
    expect(new Set(after).size).toBe(after.length)
  })
})

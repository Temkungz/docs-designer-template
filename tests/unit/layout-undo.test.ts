// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { StepMap } from '@tiptap/pm/transform'
import { createDocumentEditor } from '../../src/core/index.js'
import { LayoutStep } from '../../src/core/layout-step.js'
import type { PageLayout } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const create = (options: Record<string, unknown> = {}) => {
  const element = document.createElement('div')
  document.body.append(element)
  return createDocumentEditor({ element, ...options })
}

describe('layout changes in the undo history', () => {
  it('an undoable setLayout can be undone and redone, and onLayoutChange follows', () => {
    const seen: string[] = []
    const editor = create({ onLayoutChange: (l: PageLayout) => seen.push(l.size) })
    editor.setLayout({ size: 'A5' }, { undoable: true })
    expect(editor.getLayout().size).toBe('A5')
    editor.tiptap.commands.undo()
    expect(editor.getLayout().size).toBe('A4')
    editor.tiptap.commands.redo()
    expect(editor.getLayout().size).toBe('A5')
    expect(seen).toEqual(['A5', 'A4', 'A5'])
    editor.destroy()
  })

  it('a plain setLayout is not recorded', () => {
    const editor = create()
    editor.setLayout({ size: 'A5' })
    expect(editor.tiptap.can().undo()).toBe(false)
    editor.destroy()
  })

  it('does not change the document, and the layout is in the value', () => {
    const editor = create()
    const before = JSON.stringify(editor.getValue().content)
    editor.setLayout({ marginsMm: { top: 30, right: 20, bottom: 20, left: 20 } }, { undoable: true })
    expect(JSON.stringify(editor.getValue().content)).toBe(before)
    expect(editor.getValue().layout.marginsMm.top).toBe(30)
    editor.destroy()
  })

  it('a preview is shown but not recorded; the undoable call after it is one step from where the preview started', () => {
    const editor = create()
    const start = editor.getLayout().marginsMm
    for (const left of [22, 25, 30]) editor.setLayout({ marginsMm: { ...start, left } }, { preview: true })
    expect(editor.getLayout().marginsMm.left).toBe(30)
    expect(editor.tiptap.can().undo()).toBe(false)
    editor.setLayout({ marginsMm: { ...start, left: 30 } }, { undoable: true })
    editor.tiptap.commands.undo()
    expect(editor.getLayout().marginsMm.left).toBe(start.left)
    expect(editor.tiptap.can().undo()).toBe(false)
    editor.destroy()
  })

  it('a change that ends where it started adds nothing to the history', () => {
    const editor = create()
    const start = editor.getLayout().marginsMm
    editor.setLayout({ marginsMm: { ...start, left: 40 } }, { preview: true })
    editor.setLayout({ marginsMm: { ...start } }, { undoable: true })
    expect(editor.getLayout().marginsMm).toEqual(start)
    expect(editor.tiptap.can().undo()).toBe(false)
    editor.destroy()
  })

  it('setValue ends the old history: undo never puts an old layout on the new document', () => {
    const editor = create()
    editor.setLayout({ size: 'A5' }, { undoable: true })
    const value = editor.getValue()
    editor.setValue({ ...value, layout: { ...value.layout, size: 'A4' } })
    editor.tiptap.commands.undo()
    expect(editor.getLayout().size).toBe('A4')
    editor.destroy()
  })

  it('layoutHistory: false keeps the layout out of the history even when the call asks for it', () => {
    const editor = create({ layoutHistory: false })
    editor.setLayout({ size: 'A5' }, { undoable: true })
    expect(editor.getLayout().size).toBe('A5')
    expect(editor.tiptap.can().undo()).toBe(false)
    editor.destroy()
  })

  it('a layout step is in order with the typing: undo goes back through the text and the paper one by one', () => {
    const editor = create()
    editor.tiptap.commands.insertContent('one')
    editor.setLayout({ size: 'A5' }, { undoable: true })
    editor.tiptap.commands.insertContent('two')
    editor.tiptap.commands.undo()
    expect(editor.tiptap.getText()).toBe('one')
    expect(editor.getLayout().size).toBe('A5')
    editor.tiptap.commands.undo()
    expect(editor.getLayout().size).toBe('A4')
    expect(editor.tiptap.getText()).toBe('one')
    editor.destroy()
  })
})

describe('LayoutStep', () => {
  const a: PageLayout = { size: 'A4', orientation: 'portrait', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 } as PageLayout
  const b: PageLayout = { ...a, size: 'A5' }

  it('inverts to the other direction, changes no document and maps to itself', () => {
    const step = new LayoutStep(a, b, 3)
    const inverse = step.invert()
    expect(inverse.from.size).toBe('A5')
    expect(inverse.to.size).toBe('A4')
    expect(inverse.epoch).toBe(3)
    expect(step.getMap()).toBe(StepMap.empty)
    expect(step.map()).toBe(step)
  })

  it('survives JSON', () => {
    const step = new LayoutStep(a, b, 2)
    const back = LayoutStep.fromJSON(null as never, step.toJSON())
    expect(back.to.size).toBe('A5')
    expect(back.epoch).toBe(2)
  })
})

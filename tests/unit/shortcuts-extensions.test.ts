// @vitest-environment jsdom
import { Extension } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

let editor: DocumentEditor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
  document.body.replaceChildren()
})

/** A Ctrl+key press on the editable area (jsdom: `Mod` is Ctrl, the platform is empty). */
function press(key: string, keyCode: number, init: KeyboardEventInit = {}): void {
  editor!.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, ctrlKey: true, bubbles: true, cancelable: true, ...init } as KeyboardEventInit))
}

describe('shortcuts from the extensions option', () => {
  it('a developer can add a shortcut of their own', () => {
    let pressed = 0
    const page = document.createElement('div')
    document.body.append(page)
    editor = createDocumentEditor({
      element: page,
      extensions: [
        Extension.create({
          name: 'myShortcuts',
          addKeyboardShortcuts: () => ({
            'Mod-Shift-9': () => {
              pressed++
              return true
            },
          }),
        }),
      ],
    })
    press('9', 57, { shiftKey: true })
    expect(pressed).toBe(1)
  })

  it('a shortcut of theirs takes over a built-in one with the same keys', () => {
    let pressed = 0
    const page = document.createElement('div')
    document.body.append(page)
    editor = createDocumentEditor({
      element: page,
      value: {
        version: 'doc@1',
        layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello' }] }] },
      } as never,
      extensions: [
        Extension.create({
          name: 'myBold',
          addKeyboardShortcuts: () => ({
            'Mod-b': () => {
              pressed++
              return true
            },
          }),
        }),
      ],
    })
    editor.tiptap.commands.selectAll()
    press('b', 66)
    expect(pressed).toBe(1)
    expect(editor.tiptap.isActive('bold')).toBe(false)
  })

  it('without an extension the built-in key does its work', () => {
    const page = document.createElement('div')
    document.body.append(page)
    editor = createDocumentEditor({
      element: page,
      value: {
        version: 'doc@1',
        layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello' }] }] },
      } as never,
    })
    editor.tiptap.commands.selectAll()
    press('b', 66)
    expect(editor.tiptap.isActive('bold')).toBe(true)
  })
})

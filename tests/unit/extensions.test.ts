// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { Editor, Extension, type AnyExtension } from '@tiptap/core'
import { createExtensions } from '../../src/core/extensions/index.js'
import { canon, docOf, makeEditor, para, textBlocks } from './helpers.js'

let editor: Editor | undefined
afterEach(() => {
  editor?.destroy()
  editor = undefined
})

const firstBlockAttrs = (e: Editor) => textBlocks(e.getJSON())[0]?.attrs ?? {}
const firstMarks = (e: Editor) => e.getJSON().content?.[0]?.content?.[0]?.marks ?? []

describe('createExtensions', () => {
  it('loads in a real editor and keeps the document', () => {
    editor = makeEditor(docOf(para('\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35')))
    expect(editor.getText()).toBe('\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35')
  })

  it('appends options.extra at the end', () => {
    const Extra = Extension.create({ name: 'extraThing' })
    const list = createExtensions({ extra: [Extra] })
    expect(list[list.length - 1]).toBe(Extra)
    expect(createExtensions().includes(Extra as AnyExtension)).toBe(false)
  })

  it('has history, tables and underline', () => {
    editor = makeEditor(docOf(para('abc')))
    expect(editor.can().undo()).toBe(false)
    editor.commands.setTextSelection({ from: 1, to: 4 })
    editor.commands.toggleUnderline()
    expect(firstMarks(editor)).toEqual([{ type: 'underline' }])
    expect(editor.can().undo()).toBe(true)
    expect(editor.commands.insertTable({ rows: 2, cols: 2 })).toBe(true)
  })
})

describe('paragraph alignment', () => {
  it('sets and clears alignment on paragraphs and headings in the selection', () => {
    editor = makeEditor(
      docOf(para('\u0e2b\u0e19\u0e36\u0e48\u0e07'), { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '\u0e2a\u0e2d\u0e07' }] }, para('\u0e2a\u0e32\u0e21')),
    )
    editor.commands.selectAll()
    expect(editor.commands.setTextAlign('center')).toBe(true)
    const blocks = textBlocks(editor.getJSON())
    expect(blocks.map((b) => b.attrs?.textAlign)).toEqual(['center', 'center', 'center'])

    editor.commands.setTextSelection(2)
    editor.commands.setTextAlign('justify')
    expect(textBlocks(editor.getJSON()).map((b) => b.attrs?.textAlign)).toEqual(['justify', 'center', 'center'])

    editor.commands.setTextAlign('left')
    expect(textBlocks(editor.getJSON())[0]?.attrs?.textAlign).toBeNull()
  })

  it('rejects an unknown alignment', () => {
    editor = makeEditor(docOf(para('x')))
    // @ts-expect-error deliberately invalid
    expect(editor.commands.setTextAlign('diagonal')).toBe(false)
  })

  it('renders css (justify is Thai friendly) and round-trips through HTML', () => {
    editor = makeEditor(docOf(para('\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21', { textAlign: 'justify' }), para('\u0e01\u0e25\u0e32\u0e07', { textAlign: 'center' }), para('\u0e0b\u0e49\u0e32\u0e22')))
    const html = editor.getHTML()
    expect(html).toContain('text-align: justify; text-justify: inter-character')
    expect(html).toContain('text-align: center')
    const copy = makeEditor(html)
    expect(textBlocks(copy.getJSON()).map((b) => b.attrs?.textAlign)).toEqual(['justify', 'center', null])
    copy.destroy()
  })
})

describe('font size', () => {
  it('sets the size in pt on the selection as a textStyle attribute', () => {
    editor = makeEditor(docOf(para('\u0e02\u0e19\u0e32\u0e14\u0e15\u0e31\u0e27\u0e2d\u0e31\u0e01\u0e29\u0e23')))
    editor.commands.selectAll()
    expect(editor.commands.setFontSize(18)).toBe(true)
    expect(firstMarks(editor)).toEqual([{ type: 'textStyle', attrs: { fontSize: 18, color: null, fontFamily: null } }])
    expect(editor.getHTML()).toContain('font-size: 18pt')
  })

  it('accepts "14pt" and "16px" strings and clamps', () => {
    editor = makeEditor(docOf(para('abc')))
    editor.commands.selectAll()
    editor.commands.setFontSize('14pt')
    expect(firstMarks(editor)[0]?.attrs?.fontSize).toBe(14)
    editor.commands.setFontSize('16px')
    expect(firstMarks(editor)[0]?.attrs?.fontSize).toBe(12)
    editor.commands.setFontSize(9999)
    expect(firstMarks(editor)[0]?.attrs?.fontSize).toBe(400)
  })

  it('rejects invalid sizes and can unset', () => {
    editor = makeEditor(docOf(para('abc')))
    editor.commands.selectAll()
    expect(editor.commands.setFontSize(-3)).toBe(false)
    expect(editor.commands.setFontSize('big')).toBe(false)
    editor.commands.setFontSize(20)
    editor.commands.unsetFontSize()
    expect(firstMarks(editor)).toEqual([])
  })

  it('parses font-size from pasted HTML', () => {
    editor = makeEditor('<p><span style="font-size: 20px">x</span><span style="font-size: 11pt">y</span></p>')
    const marks = editor.getJSON().content?.[0]?.content?.map((n) => n.marks?.[0]?.attrs?.fontSize)
    expect(marks).toEqual([15, 11])
  })
})

describe('colour and font family', () => {
  it('sets valid values and refuses values that could escape a CSS declaration', () => {
    editor = makeEditor(docOf(para('abc')))
    editor.commands.selectAll()
    expect(editor.commands.setColor('#c0392b')).toBe(true)
    expect(editor.commands.setFontFamily('"TH Sarabun New", sans-serif')).toBe(true)
    const attrs = firstMarks(editor)[0]?.attrs
    expect(attrs).toMatchObject({ color: '#c0392b', fontFamily: '"TH Sarabun New", sans-serif' })
    expect(editor.commands.setColor('red; background: url(x)')).toBe(false)
    expect(editor.commands.setFontFamily('a;b{c}')).toBe(false)
    editor.commands.unsetColor()
    expect(firstMarks(editor)[0]?.attrs?.color).toBeNull()
  })
})

describe('tab stops and indents', () => {
  it('inserts a tab as an inline node and renders it as a fixed-width box', () => {
    editor = makeEditor(docOf(para('ab')))
    editor.commands.setTextSelection(2)
    expect(editor.commands.insertTab()).toBe(true)
    expect(editor.getJSON().content?.[0]?.content?.map((n) => n.type)).toEqual(['text', 'tabStop', 'text'])
    expect(editor.getHTML()).toContain('data-tab-stop')
    expect(editor.getText()).toContain('\t')
    // HTML round trip keeps the node
    const copy = makeEditor(editor.getHTML())
    expect(copy.getJSON().content?.[0]?.content?.map((n) => n.type)).toEqual(['text', 'tabStop', 'text'])
    copy.destroy()
  })

  it('increases and decreases the left indent by 12.7 mm and never goes below zero', () => {
    editor = makeEditor(docOf(para('abc')))
    editor.commands.setTextSelection(1)
    editor.commands.increaseIndent()
    editor.commands.increaseIndent()
    expect(firstBlockAttrs(editor).indentLeftMm).toBe(25.4)
    editor.commands.decreaseIndent()
    expect(firstBlockAttrs(editor).indentLeftMm).toBe(12.7)
    editor.commands.decreaseIndent()
    editor.commands.decreaseIndent()
    expect(firstBlockAttrs(editor).indentLeftMm).toBeNull()
  })

  it('sets first-line and hanging indents and renders them as css', () => {
    editor = makeEditor(docOf(para('abc')))
    editor.commands.setTextSelection(1)
    editor.commands.setParagraphIndent({ firstLineMm: 10 })
    expect(firstBlockAttrs(editor)).toMatchObject({ indentFirstLineMm: 10, indentLeftMm: null })
    editor.commands.setHangingIndent(15)
    expect(firstBlockAttrs(editor)).toMatchObject({ indentLeftMm: 15, indentFirstLineMm: -15 })
    const html = editor.getHTML()
    expect(html).toContain('margin-left: 15mm')
    expect(html).toContain('text-indent: -15mm')
    const copy = makeEditor(html)
    expect(firstBlockAttrs(copy)).toMatchObject({ indentLeftMm: 15, indentFirstLineMm: -15 })
    copy.destroy()
    editor.commands.unsetParagraphIndent()
    expect(firstBlockAttrs(editor)).toMatchObject({ indentLeftMm: null, indentFirstLineMm: null })
  })
})

describe('document survives an editor round trip', () => {
  it('keeps every formatting attribute', () => {
    const input = docOf(
      para('\u0e01', { textAlign: 'right', indentLeftMm: 12.7, indentFirstLineMm: -5 }),
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '\u0e02', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: 14, color: '#112233', fontFamily: 'Arial' } }] },
          { type: 'tabStop' },
        ],
      },
    )
    editor = makeEditor(input)
    expect(canon(editor.getJSON())).toEqual(canon(input))
  })
})

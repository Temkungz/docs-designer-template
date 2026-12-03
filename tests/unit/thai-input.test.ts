// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { createExtensions, type CreateExtensionsOptions } from '../../src/core/extensions/index.js'
import {
  filterThaiSequence,
  findThaiSequenceViolations,
  isThaiSequenceAllowed,
  wttClass,
  wttOp,
  WTT_CLASSES,
} from '../../src/spec/index.js'
import { docOf, para } from './helpers.js'

// ko kai, mai tho, mai ek, mai han-akat, sara i, sara u, sara e, sara aa, sara am, sara a, thanthakhat, sara ii
const KO = 'ก'
const THO = '้'
const EK = '่'
const HAN = 'ั'
const SARA_I = 'ิ'
const SARA_U = 'ุ'
const SARA_E = 'เ'
const SARA_AA = 'า'
const SARA_AM = 'ำ'
const SARA_A = 'ะ'
const KARAN = '์'

describe('WTT 2.0 character classes', () => {
  it('sorts Thai characters into the right class', () => {
    expect(wttClass(KO)).toBe('CONS')
    expect(wttClass('ฮ')).toBe('CONS') // ho nokhuk, the last consonant
    expect(wttClass('ฤ')).toBe('FV3') // ru
    expect(wttClass(SARA_E)).toBe('LV')
    expect(wttClass(SARA_A)).toBe('FV1')
    expect(wttClass(SARA_AM)).toBe('FV1')
    expect(wttClass('ๅ')).toBe('FV2')
    expect(wttClass(HAN)).toBe('AV2')
    expect(wttClass(SARA_I)).toBe('AV1')
    expect(wttClass('ี')).toBe('AV3')
    expect(wttClass(SARA_U)).toBe('BV1')
    expect(wttClass('ู')).toBe('BV2')
    expect(wttClass('ฺ')).toBe('BD')
    expect(wttClass(EK)).toBe('TONE')
    expect(wttClass(THO)).toBe('TONE')
    expect(wttClass('็')).toBe('AD2')
    expect(wttClass(KARAN)).toBe('AD1')
    expect(wttClass('๎')).toBe('AD3')
  })

  it('treats everything else as NON and control characters / nothing as CTRL', () => {
    expect(wttClass('a')).toBe('NON')
    expect(wttClass(' ')).toBe('NON')
    expect(wttClass('5')).toBe('NON')
    expect(wttClass('ๆ')).toBe('NON') // mai yamok
    expect(wttClass('ฯ')).toBe('NON') // paiyannoi
    expect(wttClass('๐')).toBe('NON') // Thai digit zero
    expect(wttClass('\u{1F600}')).toBe('NON')
    expect(wttClass('\n')).toBe('CTRL')
    expect(wttClass('')).toBe('CTRL')
  })

  it('has a 17 x 17 table: every class pair has an answer', () => {
    expect(WTT_CLASSES).toHaveLength(17)
    for (const a of WTT_CLASSES) for (const b of WTT_CLASSES) expect(['AC', 'CP', 'XC', 'RJ', 'SR']).toContain(wttOp(a, b))
  })
})

describe('WTT 2.0 sequence rules', () => {
  it('lets a mark compose on a consonant', () => {
    expect(wttOp('CONS', 'TONE')).toBe('CP')
    expect(isThaiSequenceAllowed(KO, THO)).toBe(true)
    expect(isThaiSequenceAllowed(KO, HAN)).toBe(true)
    expect(isThaiSequenceAllowed(HAN, THO)).toBe(true) // a tone mark on top of mai han-akat
    expect(isThaiSequenceAllowed(SARA_U, THO)).toBe(true)
    expect(isThaiSequenceAllowed(SARA_I, KARAN)).toBe(true)
  })

  it('rejects a repeated or stacked mark in both modes', () => {
    expect(isThaiSequenceAllowed(THO, THO, 'basic')).toBe(false)
    expect(isThaiSequenceAllowed(THO, EK, 'basic')).toBe(false)
    expect(isThaiSequenceAllowed(SARA_I, SARA_I, 'basic')).toBe(false)
    expect(isThaiSequenceAllowed(HAN, HAN)).toBe(false)
    expect(isThaiSequenceAllowed(THO, SARA_I)).toBe(false)
    expect(isThaiSequenceAllowed(SARA_U, SARA_U)).toBe(false)
  })

  it('rejects a mark that has no consonant to sit on', () => {
    expect(isThaiSequenceAllowed('', THO)).toBe(false) // start of a paragraph
    expect(isThaiSequenceAllowed(' ', THO)).toBe(false)
    expect(isThaiSequenceAllowed('a', HAN)).toBe(false)
    expect(isThaiSequenceAllowed(SARA_E, THO)).toBe(false)
  })

  it('strict mode also rejects the "strict reject" pairs; basic accepts them', () => {
    expect(wttOp('LV', 'FV1')).toBe('SR')
    expect(isThaiSequenceAllowed(SARA_E, SARA_AA, 'strict')).toBe(false)
    expect(isThaiSequenceAllowed(SARA_E, SARA_AA, 'basic')).toBe(true)
    expect(isThaiSequenceAllowed(' ', SARA_AA, 'strict')).toBe(false)
    expect(isThaiSequenceAllowed(' ', SARA_AA, 'basic')).toBe(true)
    expect(isThaiSequenceAllowed(SARA_E, SARA_E, 'strict')).toBe(false)
  })

  it('accepts ordinary Thai words', () => {
    // sa-wat-dee, kai, nam (water: nor nu, mai tho, sara am), kin (eat), kon (person), koh, sin-thi (sara i + thanthakhat)
    const words = [
      'สวัสดี',
      'ไก่',
      'น้ำ',
      'กิน',
      'เกาะ',
      'กั้น',
      'กุ้ง',
      'สิทธิ์',
      'เสีย',
      'เท่า',
    ]
    for (const word of words) expect(findThaiSequenceViolations(word, 'strict')).toEqual([])
  })

  it('finds and filters violations while moving on from the last kept character', () => {
    const typed = KO + THO + THO + THO + EK + 'x'
    expect(findThaiSequenceViolations(typed)).toEqual([2, 3, 4])
    expect(filterThaiSequence(typed)).toBe(KO + THO + 'x')
    expect(filterThaiSequence('abc')).toBe('abc')
    expect(filterThaiSequence(THO + KO + THO)).toBe(KO + THO) // a leading mark has nothing to sit on
    expect(filterThaiSequence(THO, 'strict', KO)).toBe(THO) // ...but it has when a consonant comes before the text
  })

  it('does not split surrogate pairs', () => {
    expect(filterThaiSequence('\u{1F600}' + KO + THO + THO)).toBe('\u{1F600}' + KO + THO)
  })
})

describe('ThaiInputCheck in the editor', () => {
  let editor: Editor | undefined
  afterEach(() => {
    editor?.destroy()
    editor = undefined
  })
  const make = (text: string, thaiInputCheck?: CreateExtensionsOptions['thaiInputCheck']) => {
    editor = new Editor({ extensions: createExtensions({ thaiInputCheck }), content: docOf(para(text)) })
    return editor
  }
  /** What the browser does for a key press: ask the plugins, and insert the text itself when none of them handled it. */
  const type = (e: Editor, text: string, at = e.state.selection.from) => {
    const { view } = e
    const handled = view.someProp('handleTextInput', (f) => f(view, at, at, text, () => view.state.tr))
    if (!handled) view.dispatch(view.state.tr.insertText(text, at, at))
  }
  const paste = (e: Editor, text: string, at = e.state.selection.from) => {
    e.view.dispatch(e.state.tr.insertText(text, at, at).setMeta('paste', true).setMeta('uiEvent', 'paste'))
  }

  it('ignores a second tone mark typed after the first', () => {
    const e = make(KO + THO)
    e.commands.setTextSelection(3)
    type(e, THO)
    type(e, EK)
    expect(e.getText()).toBe(KO + THO)
  })

  it('types a legal mark and keeps text typed after it', () => {
    const e = make(KO)
    e.commands.setTextSelection(2)
    type(e, THO)
    type(e, SARA_AA)
    expect(e.getText()).toBe(KO + THO + SARA_AA)
  })

  it('drops only the bad characters of a multi-character insertion', () => {
    const e = make(KO)
    e.commands.setTextSelection(2)
    type(e, THO + THO + 'a')
    expect(e.getText()).toBe(KO + THO + 'a')
  })

  it('refuses a mark at the start of a paragraph and after a space', () => {
    editor = new Editor({ extensions: createExtensions(), content: docOf({ type: 'paragraph' }) })
    const e = editor
    e.commands.setTextSelection(1)
    type(e, THO)
    expect(e.getText()).toBe('')
    type(e, ' ')
    type(e, THO)
    expect(e.getText()).toBe(' ')
  })

  it('removes the bad characters from pasted text, using the text before the caret as context', () => {
    const e = make(KO)
    e.commands.setTextSelection(2)
    paste(e, THO + THO + EK + 'ab')
    expect(e.getText()).toBe(KO + THO + 'ab')
  })

  it('checks pasted text inside its own paragraph only', () => {
    editor = new Editor({ extensions: createExtensions(), content: docOf(para(KO), { type: 'paragraph' }) })
    editor.commands.setTextSelection(editor.state.doc.content.size - 1) // the empty second paragraph
    paste(editor, THO + KO + THO)
    expect(editor.getText({ blockSeparator: '|' })).toBe(KO + '|' + KO + THO)
  })

  it('does not touch loaded content, undo or code edits', () => {
    const e = make(KO + THO + THO)
    expect(e.getText()).toBe(KO + THO + THO)
    e.commands.setTextSelection(4)
    e.commands.insertContent(THO)
    expect(e.getText()).toBe(KO + THO + THO + THO)
  })

  it('can be turned off, and set to basic', () => {
    const off = make(KO + THO, false)
    off.commands.setTextSelection(3)
    type(off, THO)
    expect(off.getText()).toBe(KO + THO + THO)
    off.destroy()

    const basic = make(KO, 'basic')
    basic.commands.deleteRange({ from: 1, to: 2 })
    basic.commands.setTextSelection(1)
    type(basic, SARA_E)
    type(basic, SARA_AA) // a "strict reject" pair: only strict mode refuses it
    expect(basic.getText()).toBe(SARA_E + SARA_AA)
    basic.destroy()

    const strict = make(KO)
    strict.commands.setTextSelection(1)
    strict.commands.deleteRange({ from: 1, to: 2 })
    strict.commands.setTextSelection(1)
    type(strict, SARA_E)
    type(strict, SARA_AA)
    expect(strict.getText()).toBe(SARA_E)
  })
})

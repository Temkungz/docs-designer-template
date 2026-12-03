import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { findThaiSequenceViolations, isThaiSequenceAllowed, type ThaiInputMode } from '../../spec/index.js'

export interface ThaiInputCheckOptions {
  /**
   * `strict` (default) rejects every pair WTT 2.0 marks as "reject" or "strict reject"; `basic` rejects only the "reject" pairs
   * (repeated or stacked tone marks and vowels). See docs/THAI-INPUT.md.
   */
  mode: ThaiInputMode
  /** Check what is typed. Default true. */
  typing: boolean
  /** Check what is pasted or dropped. Default true. */
  paste: boolean
}

/** The character before `pos` in its paragraph; `'\n'` (a control character) at the start of a paragraph or after a line break. */
function charBefore(doc: PMNode, pos: number): string {
  const $pos = doc.resolve(pos)
  if (!$pos.parent.isTextblock || $pos.parentOffset === 0) return '\n'
  const text = $pos.parent.textBetween($pos.parentOffset - 1, $pos.parentOffset, undefined, '\n')
  return text === '' ? '\n' : text
}

/** The new-document ranges that the given transactions wrote into, merged. */
function writtenRanges(transactions: readonly Transaction[]): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  for (const tr of transactions) {
    // Earlier ranges move along with every step that comes after them.
    for (const step of tr.mapping.maps) {
      for (const range of ranges) {
        range[0] = step.map(range[0], -1)
        range[1] = step.map(range[1], 1)
      }
      step.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
        ranges.push([newStart, newEnd])
      })
    }
  }
  return ranges
}

/**
 * Thai input sequence check (WTT 2.0): refuses a tone mark or vowel that may not follow the character before it, for example a
 * second tone mark on the same consonant. Works the same on every operating system and keyboard.
 *
 * - Typing: the key press is ignored (the text stays as it is). If several characters arrive at once, only the bad ones are dropped.
 * - Paste and drop: the bad characters are removed from the inserted text, right after it was inserted.
 * - Documents loaded with `setValue` / `content`, undo and redo, and edits made through code are never touched.
 *
 * Text entered through an input method that composes text in the browser (some mobile keyboards) is not checked while it is composed.
 */
export const ThaiInputCheck = Extension.create<ThaiInputCheckOptions>({
  name: 'thaiInputCheck',

  addOptions() {
    return { mode: 'strict', typing: true, paste: true }
  },

  addProseMirrorPlugins() {
    const { mode, typing, paste } = this.options
    return [
      new Plugin({
        key: new PluginKey('thaiInputCheck'),
        props: {
          handleTextInput: typing
            ? (view, from, to, text) => {
                const violations = findThaiSequenceViolations(text, mode, charBefore(view.state.doc, from))
                if (violations.length === 0) return false
                const bad = new Set(violations)
                let kept = ''
                let index = 0
                for (const char of Array.from(text)) {
                  if (!bad.has(index)) kept += char
                  index += char.length
                }
                // Nothing left to type: keep the text and the selection exactly as they are.
                if (kept === '') return true
                view.dispatch(view.state.tr.insertText(kept, from, to).scrollIntoView())
                return true
              }
            : undefined,
        },
        appendTransaction: paste
          ? (transactions, _oldState, newState) => {
              const pasted = transactions.filter((tr) => tr.docChanged && ['paste', 'drop'].includes(String(tr.getMeta('uiEvent'))))
              if (pasted.length === 0) return null
              const ranges = writtenRanges(transactions.slice(transactions.indexOf(pasted[0]!)))
              const doomed = new Set<number>()
              for (const [from, to] of ranges) {
                newState.doc.nodesBetween(from, to, (node, pos) => {
                  if (!node.isTextblock) return true
                  const start = pos + 1
                  // The characters of this block, one entry per UTF-16 unit: its document position and text ('\n' for a non-text inline node).
                  const chars: Array<{ pos: number; ch: string }> = []
                  node.forEach((child, offset) => {
                    if (child.isText && child.text) {
                      for (let i = 0; i < child.text.length; i++) chars.push({ pos: start + offset + i, ch: child.text[i]! })
                    } else {
                      chars.push({ pos: start + offset, ch: '\n' })
                    }
                  })
                  let prev = '\n'
                  for (let i = 0; i < chars.length; i++) {
                    const { pos: at, ch } = chars[i]!
                    if (at < from) {
                      prev = ch
                      continue
                    }
                    if (at >= to) break
                    // Surrogate halves are never Thai: only whole BMP characters are judged.
                    if (isThaiSequenceAllowed(prev, ch, mode)) prev = ch
                    else doomed.add(at)
                  }
                  return false
                })
              }
              if (doomed.size === 0) return null
              const tr = newState.tr
              for (const at of [...doomed].sort((a, b) => b - a)) tr.delete(at, at + 1)
              return tr
            }
          : undefined,
      }),
    ]
  },
})

/**
 * Thai input sequence check, following the "WTT 2.0" character classes and I/O sequence rules.
 *
 * Thai tone marks and many vowels are combining characters: they are drawn on top of (or below) the consonant before them. Unicode
 * allows any number of them in a row, so a repeated key press can pile marks up into a tall column. WTT 2.0 sorts every Thai character
 * into one of 17 classes and says, for each pair "previous character, next character", whether the pair may be typed.
 *
 * This file is plain data and pure functions (no DOM, no editor), so it can be used on its own, for example to validate a form field.
 * See docs/THAI-INPUT.md for the full description of the standard.
 */

/** The 17 WTT character classes. */
export type WttClass =
  | 'CTRL' // control characters, and "nothing before me" (start of a paragraph)
  | 'NON' // everything that does not combine: Latin letters, digits, spaces, punctuation, the Thai sign characters
  | 'CONS' // consonants
  | 'LV' // leading vowels (written before the consonant)
  | 'FV1' // following vowels 1
  | 'FV2' // following vowels 2
  | 'FV3' // following vowels 3
  | 'BV1' // below vowels 1
  | 'BV2' // below vowels 2
  | 'BD' // below diacritic
  | 'TONE' // tone marks
  | 'AD1' // above diacritics 1
  | 'AD2' // above diacritics 2
  | 'AD3' // above diacritics 3
  | 'AV1' // above vowels 1
  | 'AV2' // above vowels 2
  | 'AV3' // above vowels 3

/**
 * What happens when `next` follows `prev`:
 * - `AC` accept: the character is typed in its own cell.
 * - `CP` compose: the character is typed and sits on / under the previous one (it is accepted).
 * - `XC` no operation (a control character).
 * - `RJ` reject: never allowed.
 * - `SR` strict reject: not allowed in strict mode, allowed in basic mode.
 */
export type WttOp = 'AC' | 'CP' | 'XC' | 'RJ' | 'SR'

/**
 * `basic` rejects only the `RJ` pairs (repeated or stacked marks). `strict` also rejects the `SR` pairs (for example a following
 * vowel directly after a leading vowel or after a space).
 */
export type ThaiInputMode = 'basic' | 'strict'

export const WTT_CLASSES: readonly WttClass[] = [
  'CTRL',
  'NON',
  'CONS',
  'LV',
  'FV1',
  'FV2',
  'FV3',
  'BV1',
  'BV2',
  'BD',
  'TONE',
  'AD1',
  'AD2',
  'AD3',
  'AV1',
  'AV2',
  'AV3',
]

/** The classes of the Thai block, starting at U+0E01. Anything else in the block (and outside it) is `NON`. */
const THAI_BLOCK_START = 0x0e01
const THAI_BLOCK: readonly WttClass[] = (() => {
  const out: WttClass[] = []
  const fill = (from: number, to: number, cls: WttClass): void => {
    for (let cp = from; cp <= to; cp++) out[cp - THAI_BLOCK_START] = cls
  }
  fill(0x0e01, 0x0e5b, 'NON')
  fill(0x0e01, 0x0e2e, 'CONS') // ko kai .. ho nokhuk
  fill(0x0e24, 0x0e24, 'FV3') // ru
  fill(0x0e26, 0x0e26, 'FV3') // lu
  fill(0x0e2f, 0x0e2f, 'NON') // paiyannoi
  fill(0x0e30, 0x0e30, 'FV1') // sara a
  fill(0x0e31, 0x0e31, 'AV2') // mai han-akat
  fill(0x0e32, 0x0e33, 'FV1') // sara aa, sara am
  fill(0x0e34, 0x0e34, 'AV1') // sara i
  fill(0x0e35, 0x0e35, 'AV3') // sara ii
  fill(0x0e36, 0x0e36, 'AV2') // sara ue
  fill(0x0e37, 0x0e37, 'AV3') // sara uee
  fill(0x0e38, 0x0e38, 'BV1') // sara u
  fill(0x0e39, 0x0e39, 'BV2') // sara uu
  fill(0x0e3a, 0x0e3a, 'BD') // phinthu
  fill(0x0e40, 0x0e44, 'LV') // sara e, ae, o, ai maimuan, ai maimalai
  fill(0x0e45, 0x0e45, 'FV2') // lakkhangyao
  fill(0x0e47, 0x0e47, 'AD2') // maitaikhu
  fill(0x0e48, 0x0e4b, 'TONE') // mai ek, tho, tri, chattawa
  fill(0x0e4c, 0x0e4d, 'AD1') // thanthakhat, nikhahit
  fill(0x0e4e, 0x0e4e, 'AD3') // yamakkan
  return out
})()

/** The WTT class of a character (only the first character of `char` is looked at). An empty string is `CTRL`. */
export function wttClass(char: string): WttClass {
  const cp = char.codePointAt(0)
  if (cp === undefined || cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) return 'CTRL'
  if (cp >= THAI_BLOCK_START && cp - THAI_BLOCK_START < THAI_BLOCK.length) return THAI_BLOCK[cp - THAI_BLOCK_START] ?? 'NON'
  return 'NON'
}

/**
 * The I/O sequence table. One row per previous class, one letter per next class, both in `WTT_CLASSES` order:
 * A accept, C compose, X no-op, R reject, S strict reject.
 */
const TABLE: Record<WttClass, string> = {
  // columns, in this order: CTRL NON CONS LV FV1 FV2 FV3 BV1 BV2 BD TONE AD1 AD2 AD3 AV1 AV2 AV3
  CTRL: 'XAAAAAARRRRRRRRRR',
  NON: 'XAAASSARRRRRRRRRR',
  CONS: 'XAAAASACCCCCCCCCC',
  LV: 'XSASSSSRRRRRRRRRR',
  FV1: 'XAAAASARRRRRRRRRR',
  FV2: 'XAAAASARRRRRRRRRR',
  FV3: 'XAAASASRRRRRRRRRR',
  BV1: 'XAAAASARRRCCRRRRR',
  BV2: 'XAAASSARRRCRRRRRR',
  BD: 'XAAASSARRRRRRRRRR',
  TONE: 'XAAAAAARRRRRRRRRR',
  AD1: 'XAAASSARRRRRRRRRR',
  AD2: 'XAAASSARRRRRRRRRR',
  AD3: 'XAAASSARRRRRRRRRR',
  AV1: 'XAAASSARRRCCRRRRR',
  AV2: 'XAAASSARRRCRRRRRR',
  AV3: 'XAAASSARRRCRCRRRR',
}

const OP_OF_LETTER: Record<string, WttOp> = { A: 'AC', C: 'CP', X: 'XC', R: 'RJ', S: 'SR' }

/** What WTT 2.0 says about the pair (`prev` is the character before, `next` the one being typed). */
export function wttOp(prev: WttClass, next: WttClass): WttOp {
  const letter = TABLE[prev].charAt(WTT_CLASSES.indexOf(next))
  return OP_OF_LETTER[letter] ?? 'AC'
}

/** True when `next` may be typed right after `prev` (single characters; an empty `prev` means the start of a paragraph). */
export function isThaiSequenceAllowed(prev: string, next: string, mode: ThaiInputMode = 'strict'): boolean {
  const op = wttOp(wttClass(prev), wttClass(next))
  if (op === 'RJ') return false
  if (op === 'SR') return mode !== 'strict'
  return true
}

/** Splits into code points so a surrogate pair is never cut in half. */
function codePoints(text: string): string[] {
  return Array.from(text)
}

/**
 * The positions (UTF-16 indexes into `text`) of the characters that must not be typed, checked in order against the characters
 * before them: a rejected character is dropped, so the next one is checked against the last character that stayed.
 * `previous` is the character before `text` (an empty string: the start of a paragraph).
 */
export function findThaiSequenceViolations(text: string, mode: ThaiInputMode = 'strict', previous = ''): number[] {
  const out: number[] = []
  let prev = previous
  let index = 0
  for (const char of codePoints(text)) {
    if (isThaiSequenceAllowed(prev, char, mode)) prev = char
    else out.push(index)
    index += char.length
  }
  return out
}

/** `text` without the characters that break the rules (see `findThaiSequenceViolations`). */
export function filterThaiSequence(text: string, mode: ThaiInputMode = 'strict', previous = ''): string {
  const bad = new Set(findThaiSequenceViolations(text, mode, previous))
  if (bad.size === 0) return text
  let out = ''
  let index = 0
  for (const char of codePoints(text)) {
    if (!bad.has(index)) out += char
    index += char.length
  }
  return out
}

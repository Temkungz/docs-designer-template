# Thai input sequence check (WTT 2.0)

Since 0.2.3 the editor can refuse Thai characters that may not be typed after the character before them, for example a second tone
mark on the same consonant. It is on by default and can be switched off or made milder.

## Why it exists

In Thai, tone marks and many vowels are *combining* characters: they are drawn on top of, or under, the consonant before them.
Unicode lets you put as many of them in a row as you like, so pressing a key twice (or holding it) can pile marks up into a tall
column that pushes the line apart. Nothing in the text is "wrong" as far as the computer is concerned.

The real world stops this one level below the editor, in the keyboard of the operating system. Windows' Thai keyboard checks the
typing order and ignores a repeated tone mark; many Mac, Linux and phone keyboards do not. A page that has to look the same for
every user cannot rely on that, so this library does the same check itself, the same way on every device.

The rules come from **WTT 2.0**, the Thai character classes and "input / output sequence check" table that is also used by
libthai (the Thai library of Linux), X11, GTK and OpenOffice. The library contains its own copy of the table (data only, no code
from those projects). The whole standard fits on this page.

## What it does

| Where | What happens |
| --- | --- |
| Typing | A key press that would break the rules is ignored: the text and the caret stay as they are. |
| Typing several characters at once | Only the characters that break the rules are dropped. |
| Paste and drop | The bad characters are removed from the inserted text, right after it was inserted. One Ctrl+Z undoes the paste as a whole. |
| A document loaded with `setValue`, `value`, or `content` | Never touched. Old documents are not rewritten. |
| Undo, redo, edits made through code (`insertContent`, ...) | Never touched. |

Not checked: text that a keyboard composes inside the browser before it is handed over (some mobile keyboards do this for Thai).
Those characters arrive as one finished piece of text; if the keyboard sends them as a normal text input they are checked.

## Switching it on, off or to basic mode

| Where | How |
| --- | --- |
| `<docs-designer-template>` | attribute `thai-input-check="strict"` (default), `"basic"` or `"off"`; property `el.thaiInputCheck = 'basic'` (`false` = off, or an object `{ mode, typing, paste }`) |
| `<DocsDesigner>` (React) | prop `thaiInputCheck="basic"`, `thaiInputCheck={false}`, `thaiInputCheck={{ paste: false }}` |
| `<DocsDesigner>` (Vue) | prop `thai-input-check="basic"`, `:thai-input-check="false"`, `:thai-input-check="{ paste: false }"` |
| `createDocumentEditor` | option `thaiInputCheck: 'strict' \| 'basic' \| false`, or an object `{ mode, typing, paste }` |
| Your own Tiptap setup | `ThaiInputCheck.configure({ mode: 'basic', paste: false })` as an extension, or `createExtensions({ thaiInputCheck: false })` and add your own configured `ThaiInputCheck` through `extra` |

Changing the setting on a running element or component rebuilds the editor from its current content (the same as
`show-page-numbers`).

Options of `ThaiInputCheck`:

| Option | Default | Meaning |
| --- | --- | --- |
| `mode` | `'strict'` | `'strict'` or `'basic'`, see below |
| `typing` | `true` | check what is typed |
| `paste` | `true` | check what is pasted or dropped |

## Modes

WTT 2.0 gives every pair of characters one answer: accept, compose (accept, drawn on the previous character), reject, or
*strict reject*.

- **basic** refuses only "reject": a tone mark or vowel that has nothing to sit on, or a second one on the same consonant
  (`ก้้`, `กิิ`, `ก้่`, a tone mark right after a space or at the start of a paragraph).
- **strict** (default) also refuses "strict reject": pairs that are legal in Unicode but are never written, for example a
  following vowel directly after a leading vowel (`เา`), after a space, or two leading vowels in a row (`เเ`).

If strict mode ever refuses something your users really need, use `basic` or `off`.

## The standard

### 1. Character classes

Every character belongs to one of 17 classes. Everything that is not Thai (Latin letters, digits, spaces, punctuation, emoji)
is `NON`; a control character, or "nothing before me" (the start of a paragraph or a line break), is `CTRL`.

| Class | Meaning | Characters |
| --- | --- | --- |
| `CONS` | consonants | U+0E01 to U+0E2E, except U+0E24 and U+0E26 |
| `LV` | leading vowels | U+0E40 to U+0E44 (เ แ โ ใ ไ) |
| `FV1` | following vowels 1 | U+0E30 ะ, U+0E32 า, U+0E33 ำ |
| `FV2` | following vowel 2 | U+0E45 ๅ |
| `FV3` | following vowels 3 | U+0E24 ฤ, U+0E26 ฦ |
| `AV1` | above vowel 1 | U+0E34 ิ |
| `AV2` | above vowels 2 | U+0E31 ั, U+0E36 ึ |
| `AV3` | above vowels 3 | U+0E35 ี, U+0E37 ื |
| `BV1` | below vowel 1 | U+0E38 ุ |
| `BV2` | below vowel 2 | U+0E39 ู |
| `BD` | below diacritic | U+0E3A ฺ |
| `TONE` | tone marks | U+0E48 to U+0E4B (่ ้ ๊ ๋) |
| `AD1` | above diacritics 1 | U+0E4C ์, U+0E4D ํ |
| `AD2` | above diacritic 2 | U+0E47 ็ |
| `AD3` | above diacritic 3 | U+0E4E ๎ |
| `NON` | does not combine | everything else, including U+0E2F ฯ, U+0E46 ๆ, U+0E4F to U+0E5B (digits, ๏ ๚ ๛) and Latin text |
| `CTRL` | control / start of paragraph | U+0000 to U+001F, U+007F to U+009F, and "no character before" |

### 2. The sequence table

Read it as: the row is the character before, the column is the character being typed.

- `A` accept: typed in its own place.
- `C` compose: accepted, drawn on or under the previous character.
- `X` no operation (control characters).
- `R` reject: never allowed (basic and strict).
- `S` strict reject: allowed in basic mode, refused in strict mode.

|  | CTRL | NON | CONS | LV | FV1 | FV2 | FV3 | BV1 | BV2 | BD | TONE | AD1 | AD2 | AD3 | AV1 | AV2 | AV3 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **CTRL** | X | A | A | A | A | A | A | R | R | R | R | R | R | R | R | R | R |
| **NON** | X | A | A | A | S | S | A | R | R | R | R | R | R | R | R | R | R |
| **CONS** | X | A | A | A | A | S | A | C | C | C | C | C | C | C | C | C | C |
| **LV** | X | S | A | S | S | S | S | R | R | R | R | R | R | R | R | R | R |
| **FV1** | X | A | A | A | A | S | A | R | R | R | R | R | R | R | R | R | R |
| **FV2** | X | A | A | A | A | S | A | R | R | R | R | R | R | R | R | R | R |
| **FV3** | X | A | A | A | S | A | S | R | R | R | R | R | R | R | R | R | R |
| **BV1** | X | A | A | A | A | S | A | R | R | R | C | C | R | R | R | R | R |
| **BV2** | X | A | A | A | S | S | A | R | R | R | C | R | R | R | R | R | R |
| **BD** | X | A | A | A | S | S | A | R | R | R | R | R | R | R | R | R | R |
| **TONE** | X | A | A | A | A | A | A | R | R | R | R | R | R | R | R | R | R |
| **AD1** | X | A | A | A | S | S | A | R | R | R | R | R | R | R | R | R | R |
| **AD2** | X | A | A | A | S | S | A | R | R | R | R | R | R | R | R | R | R |
| **AD3** | X | A | A | A | S | S | A | R | R | R | R | R | R | R | R | R | R |
| **AV1** | X | A | A | A | S | S | A | R | R | R | C | C | R | R | R | R | R |
| **AV2** | X | A | A | A | S | S | A | R | R | R | C | R | R | R | R | R | R |
| **AV3** | X | A | A | A | S | S | A | R | R | R | C | R | C | R | R | R | R |

What this means in plain words:

- A consonant can carry every kind of mark (the `CONS` row is `C` all the way to the right). After a space, a digit, a leading
  vowel or at the start of a paragraph, a mark is rejected, because there is no consonant to put it on.
- A tone mark may sit on a consonant, on a below vowel (ุ ู) and on an above vowel (ั ิ ี ึ ื), but nothing may be put on a tone
  mark: the `TONE` row is `R` for every mark. This is the rule that stops `ก้้้้`.
- The second above vowel on the same consonant, a second below vowel, a second diacritic: all `R`.
- A thanthakhat (์) may follow ิ or ุ (`สิทธิ์`); a mai taikhu (็) may follow ี or ื.
- `ำ` and `า` after a tone mark are fine (`น้ำ`): the `TONE` row is `A` for the following vowels.

### 3. Things the standard does not do

- It does not know words. `กำ้` is refused because a tone mark may not follow `ำ`, but it never checks spelling.
- It does not reorder or replace characters: it only refuses. (Some word processors also *swap* a wrongly ordered tone mark and
  vowel for you; this library does not.)
- It looks only at the character right before: a tone mark after a consonant that already has a different tone mark is
  refused because of the pair (tone, tone).

## Use it without the editor

The classes and the table are plain functions without any DOM, exported from the main entry:

```ts
import { wttClass, isThaiSequenceAllowed, filterThaiSequence, findThaiSequenceViolations } from 'docs-designer-template'

wttClass('้')                              // 'TONE'
isThaiSequenceAllowed('ก', '้')       // true  (ก then ้)
isThaiSequenceAllowed('้', '้')       // false (้ then ้)
filterThaiSequence('ก้้่')  // 'ก้'
findThaiSequenceViolations('ก้้') // [2]  (positions of the refused characters)
```

`isThaiSequenceAllowed(prev, next, mode = 'strict')` takes single characters; an empty `prev` means the start of a paragraph.
`filterThaiSequence(text, mode, previous)` and `findThaiSequenceViolations(text, mode, previous)` check a whole text, moving on from
the last character that was kept.

## Reference

- libthai, `src/thctype/wtt.c` (the table above is the same data): <https://github.com/tlwg/libthai>
- Unicode, Thai block U+0E00 to U+0E7F

#!/usr/bin/env node
/**
 * Generates the golden fixture documents in tests/fixtures/*.json.
 *
 *   node scripts/make-fixtures.mjs          write the files
 *   node scripts/make-fixtures.mjs --check  exit 1 if a file on disk differs from what this script produces
 *
 * Everything here is deterministic (no Date, no Math.random), so running it twice gives identical files.
 * The text is invented sample content, mostly in Thai script (a complex script without spaces between words)
 * to exercise line breaking, justification and combining marks. It is stored as \uXXXX escapes so every file stays ASCII-only.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures')

const SENTENCES = [
  '\u0e2a\u0e27\u0e19\u0e1c\u0e31\u0e01\u0e0a\u0e38\u0e21\u0e0a\u0e19\u0e1a\u0e49\u0e32\u0e19\u0e23\u0e34\u0e21\u0e19\u0e49\u0e33\u0e40\u0e23\u0e34\u0e48\u0e21\u0e15\u0e49\u0e19\u0e08\u0e32\u0e01\u0e17\u0e35\u0e48\u0e14\u0e34\u0e19\u0e27\u0e48\u0e32\u0e07\u0e40\u0e1b\u0e25\u0e48\u0e32\u0e2b\u0e25\u0e31\u0e07\u0e42\u0e23\u0e07\u0e40\u0e23\u0e35\u0e22\u0e19 \u0e0b\u0e36\u0e48\u0e07\u0e0a\u0e32\u0e27\u0e1a\u0e49\u0e32\u0e19\u0e0a\u0e48\u0e27\u0e22\u0e01\u0e31\u0e19\u0e16\u0e32\u0e07\u0e2b\u0e0d\u0e49\u0e32\u0e41\u0e25\u0e30\u0e1b\u0e23\u0e31\u0e1a\u0e2b\u0e19\u0e49\u0e32\u0e14\u0e34\u0e19\u0e40\u0e21\u0e37\u0e48\u0e2d\u0e15\u0e49\u0e19\u0e24\u0e14\u0e39\u0e1d\u0e19',
  '\u0e17\u0e38\u0e01\u0e40\u0e0a\u0e49\u0e32\u0e27\u0e31\u0e19\u0e40\u0e2a\u0e32\u0e23\u0e4c\u0e2a\u0e21\u0e32\u0e0a\u0e34\u0e01\u0e08\u0e30\u0e21\u0e32\u0e23\u0e27\u0e21\u0e01\u0e31\u0e19\u0e17\u0e35\u0e48\u0e28\u0e32\u0e25\u0e32\u0e40\u0e25\u0e47\u0e01\u0e40\u0e1e\u0e37\u0e48\u0e2d\u0e41\u0e1a\u0e48\u0e07\u0e07\u0e32\u0e19\u0e23\u0e14\u0e19\u0e49\u0e33 \u0e1e\u0e23\u0e27\u0e19\u0e14\u0e34\u0e19 \u0e41\u0e25\u0e30\u0e40\u0e01\u0e47\u0e1a\u0e1c\u0e25\u0e1c\u0e25\u0e34\u0e15\u0e17\u0e35\u0e48\u0e2a\u0e38\u0e01\u0e41\u0e25\u0e49\u0e27\u0e43\u0e2a\u0e48\u0e15\u0e30\u0e01\u0e23\u0e49\u0e32',
  '\u0e40\u0e14\u0e47\u0e01 \u0e46 \u0e43\u0e19\u0e0a\u0e38\u0e21\u0e0a\u0e19\u0e44\u0e14\u0e49\u0e40\u0e23\u0e35\u0e22\u0e19\u0e23\u0e39\u0e49\u0e27\u0e34\u0e18\u0e35\u0e2b\u0e21\u0e31\u0e01\u0e1b\u0e38\u0e4b\u0e22\u0e08\u0e32\u0e01\u0e40\u0e28\u0e29\u0e43\u0e1a\u0e44\u0e21\u0e49\u0e41\u0e25\u0e30\u0e40\u0e1b\u0e25\u0e37\u0e2d\u0e01\u0e1c\u0e25\u0e44\u0e21\u0e49 \u0e42\u0e14\u0e22\u0e21\u0e35\u0e04\u0e38\u0e13\u0e04\u0e23\u0e39\u0e17\u0e48\u0e32\u0e19\u0e2b\u0e19\u0e36\u0e48\u0e07\u0e04\u0e2d\u0e22\u0e2a\u0e32\u0e18\u0e34\u0e15\u0e02\u0e31\u0e49\u0e19\u0e15\u0e2d\u0e19\u0e2d\u0e22\u0e48\u0e32\u0e07\u0e2d\u0e14\u0e17\u0e19',
  '\u0e1c\u0e31\u0e01\u0e17\u0e35\u0e48\u0e1b\u0e25\u0e39\u0e01\u0e44\u0e14\u0e49\u0e16\u0e39\u0e01\u0e19\u0e33\u0e44\u0e1b\u0e08\u0e33\u0e2b\u0e19\u0e48\u0e32\u0e22\u0e17\u0e35\u0e48\u0e15\u0e25\u0e32\u0e14\u0e19\u0e31\u0e14\u0e2b\u0e19\u0e49\u0e32\u0e2b\u0e21\u0e39\u0e48\u0e1a\u0e49\u0e32\u0e19\u0e43\u0e19\u0e23\u0e32\u0e04\u0e32\u0e22\u0e48\u0e2d\u0e21\u0e40\u0e22\u0e32 \u0e41\u0e25\u0e30\u0e23\u0e32\u0e22\u0e44\u0e14\u0e49\u0e2a\u0e48\u0e27\u0e19\u0e2b\u0e19\u0e36\u0e48\u0e07\u0e16\u0e39\u0e01\u0e40\u0e01\u0e47\u0e1a\u0e44\u0e27\u0e49\u0e40\u0e1b\u0e47\u0e19\u0e01\u0e2d\u0e07\u0e17\u0e38\u0e19\u0e0b\u0e37\u0e49\u0e2d\u0e40\u0e21\u0e25\u0e47\u0e14\u0e1e\u0e31\u0e19\u0e18\u0e38\u0e4c',
  '\u0e40\u0e21\u0e37\u0e48\u0e2d\u0e1d\u0e19\u0e15\u0e01\u0e2b\u0e19\u0e31\u0e01\u0e15\u0e34\u0e14\u0e15\u0e48\u0e2d\u0e01\u0e31\u0e19\u0e2b\u0e25\u0e32\u0e22\u0e27\u0e31\u0e19 \u0e41\u0e1b\u0e25\u0e07\u0e1c\u0e31\u0e01\u0e1a\u0e32\u0e07\u0e41\u0e1b\u0e25\u0e07\u0e21\u0e35\u0e19\u0e49\u0e33\u0e17\u0e48\u0e27\u0e21\u0e02\u0e31\u0e07 \u0e2a\u0e21\u0e32\u0e0a\u0e34\u0e01\u0e08\u0e36\u0e07\u0e0a\u0e48\u0e27\u0e22\u0e01\u0e31\u0e19\u0e02\u0e38\u0e14\u0e23\u0e48\u0e2d\u0e07\u0e23\u0e30\u0e1a\u0e32\u0e22\u0e19\u0e49\u0e33\u0e40\u0e1e\u0e34\u0e48\u0e21\u0e40\u0e15\u0e34\u0e21\u0e23\u0e2d\u0e1a\u0e41\u0e1b\u0e25\u0e07',
  '\u0e43\u0e19\u0e0a\u0e48\u0e27\u0e07\u0e1b\u0e25\u0e32\u0e22\u0e1b\u0e35\u0e21\u0e35\u0e01\u0e32\u0e23\u0e08\u0e31\u0e14\u0e07\u0e32\u0e19\u0e41\u0e25\u0e01\u0e40\u0e1b\u0e25\u0e35\u0e48\u0e22\u0e19\u0e40\u0e21\u0e25\u0e47\u0e14\u0e1e\u0e31\u0e19\u0e18\u0e38\u0e4c \u0e1c\u0e39\u0e49\u0e40\u0e02\u0e49\u0e32\u0e23\u0e48\u0e27\u0e21\u0e19\u0e33\u0e40\u0e21\u0e25\u0e47\u0e14\u0e1e\u0e31\u0e19\u0e18\u0e38\u0e4c\u0e1e\u0e37\u0e49\u0e19\u0e1a\u0e49\u0e32\u0e19\u0e21\u0e32\u0e41\u0e1a\u0e48\u0e07\u0e1b\u0e31\u0e19\u0e01\u0e31\u0e19\u0e1e\u0e23\u0e49\u0e2d\u0e21\u0e40\u0e25\u0e48\u0e32\u0e40\u0e23\u0e37\u0e48\u0e2d\u0e07\u0e23\u0e32\u0e27\u0e02\u0e2d\u0e07\u0e41\u0e15\u0e48\u0e25\u0e30\u0e2a\u0e32\u0e22\u0e1e\u0e31\u0e19\u0e18\u0e38\u0e4c',
  '\u0e01\u0e32\u0e23\u0e40\u0e01\u0e47\u0e1a\u0e1a\u0e31\u0e19\u0e17\u0e36\u0e01\u0e1b\u0e23\u0e34\u0e21\u0e32\u0e13\u0e19\u0e49\u0e33\u0e1d\u0e19 \u0e2d\u0e38\u0e13\u0e2b\u0e20\u0e39\u0e21\u0e34 \u0e41\u0e25\u0e30\u0e27\u0e31\u0e19\u0e17\u0e35\u0e48\u0e1b\u0e25\u0e39\u0e01\u0e0a\u0e48\u0e27\u0e22\u0e43\u0e2b\u0e49\u0e01\u0e25\u0e38\u0e48\u0e21\u0e27\u0e32\u0e07\u0e41\u0e1c\u0e19\u0e01\u0e32\u0e23\u0e40\u0e1e\u0e32\u0e30\u0e1b\u0e25\u0e39\u0e01\u0e43\u0e19\u0e23\u0e2d\u0e1a\u0e16\u0e31\u0e14\u0e44\u0e1b\u0e44\u0e14\u0e49\u0e41\u0e21\u0e48\u0e19\u0e22\u0e33\u0e22\u0e34\u0e48\u0e07\u0e02\u0e36\u0e49\u0e19',
  '\u0e1c\u0e39\u0e49\u0e2a\u0e39\u0e07\u0e2d\u0e32\u0e22\u0e38\u0e43\u0e19\u0e2b\u0e21\u0e39\u0e48\u0e1a\u0e49\u0e32\u0e19\u0e21\u0e31\u0e01\u0e21\u0e32\u0e19\u0e31\u0e48\u0e07\u0e1e\u0e31\u0e01\u0e43\u0e15\u0e49\u0e15\u0e49\u0e19\u0e21\u0e30\u0e02\u0e32\u0e21\u0e02\u0e49\u0e32\u0e07\u0e2a\u0e27\u0e19 \u0e41\u0e25\u0e30\u0e40\u0e25\u0e48\u0e32\u0e43\u0e2b\u0e49\u0e40\u0e14\u0e47\u0e01 \u0e46 \u0e1f\u0e31\u0e07\u0e27\u0e48\u0e32\u0e2a\u0e21\u0e31\u0e22\u0e01\u0e48\u0e2d\u0e19\u0e0a\u0e32\u0e27\u0e1a\u0e49\u0e32\u0e19\u0e40\u0e1e\u0e32\u0e30\u0e1b\u0e25\u0e39\u0e01\u0e01\u0e31\u0e19\u0e2d\u0e22\u0e48\u0e32\u0e07\u0e44\u0e23',
]

const sentence = (i) => SENTENCES[((i % SENTENCES.length) + SENTENCES.length) % SENTENCES.length]
/** `count` sentences starting at sentence number `start`, joined with a space. */
const prose = (start, count) => Array.from({ length: count }, (_, k) => sentence(start + k)).join(' ')

const text = (value, marks) => (marks ? { type: 'text', text: value, marks } : { type: 'text', text: value })
const p = (...content) => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' })
const para = (value, attrs) => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), content: [text(value)] })
const heading = (level, value, attrs) => ({ type: 'heading', attrs: { level, ...attrs }, content: [text(value)] })
const doc = (...content) => ({ type: 'doc', content })
const size = (pt) => [{ type: 'textStyle', attrs: { fontSize: pt } }]

const layout = (over = {}) => ({
  size: 'A4',
  marginsMm: { top: 20, right: 20, bottom: 20, left: 20 },
  lineHeight: 1.3,
  ...over,
})
const wrap = (content, layoutOver) => ({ version: 'doc@1', layout: layout(layoutOver), content })

const cell = (value, header = false) => ({
  type: header ? 'tableHeader' : 'tableCell',
  content: [para(value)],
})
const row = (...cells) => ({ type: 'tableRow', content: cells })
const li = (value, ...nested) => ({ type: 'listItem', content: [para(value), ...nested] })

const fixtures = {}

fixtures.short = wrap(
  doc(
    heading(1, '\u0e2a\u0e23\u0e38\u0e1b\u0e01\u0e34\u0e08\u0e01\u0e23\u0e23\u0e21\u0e2a\u0e27\u0e19\u0e1c\u0e31\u0e01\u0e0a\u0e38\u0e21\u0e0a\u0e19', { textAlign: 'center' }),
    para(prose(0, 2)),
    para(prose(2, 2), { textAlign: 'justify' }),
  ),
)

fixtures['long-thai'] = wrap(
  doc(
    heading(1, '\u0e23\u0e32\u0e22\u0e07\u0e32\u0e19\u0e1b\u0e23\u0e30\u0e08\u0e33\u0e1b\u0e35\u0e02\u0e2d\u0e07\u0e01\u0e25\u0e38\u0e48\u0e21\u0e2a\u0e27\u0e19\u0e1c\u0e31\u0e01\u0e0a\u0e38\u0e21\u0e0a\u0e19', { textAlign: 'center' }),
    ...Array.from({ length: 36 }, (_, i) => para(prose(i, 3 + (i % 3)), i % 2 === 0 ? { textAlign: 'justify' } : undefined)),
  ),
)

fixtures['mixed-font-sizes'] = wrap(
  doc(
    p(text('\u0e2b\u0e31\u0e27\u0e02\u0e49\u0e2d\u0e43\u0e2b\u0e0d\u0e48', size(28)), text(' \u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e1b\u0e01\u0e15\u0e34 ', undefined), text('\u0e15\u0e31\u0e27\u0e40\u0e25\u0e47\u0e01', size(10))),
    p(text(sentence(0), size(12)), text(' '), text(sentence(1), size(18)), text(' '), text(sentence(2), size(14.5))),
    p(
      text('\u0e15\u0e31\u0e27\u0e2b\u0e19\u0e32', [{ type: 'bold' }]),
      text(' '),
      text('\u0e15\u0e31\u0e27\u0e40\u0e2d\u0e35\u0e22\u0e07\u0e2a\u0e35\u0e41\u0e14\u0e07', [{ type: 'italic' }, { type: 'textStyle', attrs: { color: '#c0392b', fontSize: 16 } }]),
      text(' '),
      text('\u0e02\u0e35\u0e14\u0e40\u0e2a\u0e49\u0e19\u0e43\u0e15\u0e49', [{ type: 'underline' }]),
      text(' '),
      text('\u0e1f\u0e2d\u0e19\u0e15\u0e4c\u0e2d\u0e37\u0e48\u0e19', [{ type: 'textStyle', attrs: { fontFamily: 'Georgia, serif', fontSize: 20 } }]),
    ),
    p(text('Mixed English and \u0e20\u0e32\u0e29\u0e32\u0e44\u0e17\u0e22 in one line, sizes 9 / 24 / 12.', size(9))),
  ),
)

fixtures['tabs-indents'] = wrap(
  doc(
    p(text('\u0e0a\u0e37\u0e48\u0e2d'), { type: 'tabStop' }, text('\u0e1c\u0e31\u0e01\u0e01\u0e32\u0e14\u0e2b\u0e2d\u0e21'), { type: 'tabStop' }, text('50 \u0e1a\u0e32\u0e17')),
    p(text('\u0e0a\u0e37\u0e48\u0e2d'), { type: 'tabStop' }, { type: 'tabStop' }, text('\u0e04\u0e30\u0e19\u0e49\u0e32'), { type: 'tabStop' }, text('35 \u0e1a\u0e32\u0e17')),
    para(prose(0, 2), { indentFirstLineMm: 12.7 }),
    para(prose(2, 2), { indentLeftMm: 25.4 }),
    para('1. ' + prose(4, 2), { indentLeftMm: 12.7, indentFirstLineMm: -12.7 }),
    para('2. ' + prose(6, 2), { indentLeftMm: 12.7, indentFirstLineMm: -12.7 }),
  ),
)

fixtures.table = wrap(
  doc(
    heading(2, '\u0e15\u0e32\u0e23\u0e32\u0e07\u0e1c\u0e25\u0e1c\u0e25\u0e34\u0e15\u0e23\u0e32\u0e22\u0e40\u0e14\u0e37\u0e2d\u0e19'),
    {
      type: 'table',
      content: [
        row(cell('\u0e40\u0e14\u0e37\u0e2d\u0e19', true), cell('\u0e1c\u0e31\u0e01\u0e01\u0e32\u0e14\u0e2b\u0e2d\u0e21 (\u0e01\u0e01.)', true), cell('\u0e04\u0e30\u0e19\u0e49\u0e32 (\u0e01\u0e01.)', true)),
        row(cell('\u0e21\u0e01\u0e23\u0e32\u0e04\u0e21'), cell('42'), cell('37')),
        row(cell('\u0e01\u0e38\u0e21\u0e20\u0e32\u0e1e\u0e31\u0e19\u0e18\u0e4c'), cell('55'), cell('41')),
        row(cell('\u0e21\u0e35\u0e19\u0e32\u0e04\u0e21'), cell('61'), cell('48')),
      ],
    },
    para('\u0e2b\u0e21\u0e32\u0e22\u0e40\u0e2b\u0e15\u0e38: \u0e15\u0e31\u0e27\u0e40\u0e25\u0e02\u0e40\u0e1b\u0e47\u0e19\u0e04\u0e48\u0e32\u0e2a\u0e21\u0e21\u0e15\u0e34\u0e2a\u0e33\u0e2b\u0e23\u0e31\u0e1a\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e40\u0e17\u0e48\u0e32\u0e19\u0e31\u0e49\u0e19'),
  ),
)

fixtures.lists = wrap(
  doc(
    heading(2, '\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23\u0e17\u0e35\u0e48\u0e15\u0e49\u0e2d\u0e07\u0e40\u0e15\u0e23\u0e35\u0e22\u0e21'),
    {
      type: 'bulletList',
      content: [li('\u0e40\u0e21\u0e25\u0e47\u0e14\u0e1e\u0e31\u0e19\u0e18\u0e38\u0e4c\u0e1c\u0e31\u0e01\u0e01\u0e32\u0e14\u0e2b\u0e2d\u0e21'), li('\u0e1b\u0e38\u0e4b\u0e22\u0e2b\u0e21\u0e31\u0e01\u0e08\u0e32\u0e01\u0e40\u0e28\u0e29\u0e43\u0e1a\u0e44\u0e21\u0e49', { type: 'bulletList', content: [li('\u0e43\u0e1a\u0e44\u0e21\u0e49\u0e41\u0e2b\u0e49\u0e07'), li('\u0e40\u0e1b\u0e25\u0e37\u0e2d\u0e01\u0e1c\u0e25\u0e44\u0e21\u0e49')] }), li('\u0e16\u0e38\u0e07\u0e21\u0e37\u0e2d\u0e41\u0e25\u0e30\u0e1a\u0e31\u0e27\u0e23\u0e14\u0e19\u0e49\u0e33')],
    },
    heading(2, '\u0e02\u0e31\u0e49\u0e19\u0e15\u0e2d\u0e19\u0e01\u0e32\u0e23\u0e1b\u0e25\u0e39\u0e01'),
    {
      type: 'orderedList',
      attrs: { start: 1 },
      content: [li('\u0e40\u0e15\u0e23\u0e35\u0e22\u0e21\u0e14\u0e34\u0e19\u0e41\u0e25\u0e30\u0e1e\u0e23\u0e27\u0e19\u0e43\u0e2b\u0e49\u0e23\u0e48\u0e27\u0e19'), li('\u0e2b\u0e27\u0e48\u0e32\u0e19\u0e40\u0e21\u0e25\u0e47\u0e14\u0e1e\u0e31\u0e19\u0e18\u0e38\u0e4c\u0e1a\u0e32\u0e07 \u0e46'), li('\u0e23\u0e14\u0e19\u0e49\u0e33\u0e17\u0e38\u0e01\u0e40\u0e0a\u0e49\u0e32\u0e41\u0e25\u0e30\u0e40\u0e22\u0e47\u0e19'), li('\u0e16\u0e2d\u0e19\u0e15\u0e49\u0e19\u0e17\u0e35\u0e48\u0e41\u0e19\u0e48\u0e19\u0e40\u0e01\u0e34\u0e19\u0e44\u0e1b\u0e40\u0e21\u0e37\u0e48\u0e2d\u0e2a\u0e39\u0e07\u0e1b\u0e23\u0e30\u0e21\u0e32\u0e13\u0e2a\u0e32\u0e21\u0e19\u0e34\u0e49\u0e27')],
    },
  ),
)

fixtures.headings = wrap(
  doc(
    heading(1, '\u0e1a\u0e17\u0e17\u0e35\u0e48 1 \u0e17\u0e35\u0e48\u0e21\u0e32\u0e02\u0e2d\u0e07\u0e42\u0e04\u0e23\u0e07\u0e01\u0e32\u0e23'),
    para(prose(0, 2)),
    heading(2, '1.1 \u0e27\u0e31\u0e15\u0e16\u0e38\u0e1b\u0e23\u0e30\u0e2a\u0e07\u0e04\u0e4c'),
    para(prose(2, 1)),
    heading(3, '1.1.1 \u0e27\u0e31\u0e15\u0e16\u0e38\u0e1b\u0e23\u0e30\u0e2a\u0e07\u0e04\u0e4c\u0e22\u0e48\u0e2d\u0e22'),
    para(prose(3, 1)),
    heading(1, '\u0e1a\u0e17\u0e17\u0e35\u0e48 2 \u0e27\u0e34\u0e18\u0e35\u0e14\u0e33\u0e40\u0e19\u0e34\u0e19\u0e07\u0e32\u0e19', { textAlign: 'right' }),
    para(prose(4, 2)),
    { type: 'blockquote', content: [para(sentence(5))] },
    { type: 'horizontalRule' },
    para(prose(6, 2)),
  ),
)

// Content the editor does not know: must survive a load/save round trip unchanged.
// (The names below only exist inside this test fixture.)
fixtures['unknown-nodes'] = wrap(
  doc(
    heading(1, '\u0e40\u0e2d\u0e01\u0e2a\u0e32\u0e23\u0e17\u0e35\u0e48\u0e21\u0e35\u0e40\u0e19\u0e37\u0e49\u0e2d\u0e2b\u0e32\u0e44\u0e21\u0e48\u0e23\u0e39\u0e49\u0e08\u0e31\u0e01'),
    p(text('\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e01\u0e48\u0e2d\u0e19\u0e2b\u0e19\u0e49\u0e32 '), { type: 'widgetBadge', attrs: { badgeKey: 'customer.name', width: 120 } }, text(' \u0e41\u0e25\u0e30\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e15\u0e32\u0e21\u0e2b\u0e25\u0e31\u0e07')),
    { type: 'customWidget', attrs: { variant: 'chart', series: [1, 2, 3], nested: { a: [true, null, 'x'] } }, content: [{ type: 'paragraph', content: [text('\u0e40\u0e19\u0e37\u0e49\u0e2d\u0e2b\u0e32\u0e0b\u0e49\u0e2d\u0e19\u0e43\u0e19')] }] },
    para('\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e18\u0e23\u0e23\u0e21\u0e14\u0e32\u0e23\u0e30\u0e2b\u0e27\u0e48\u0e32\u0e07\u0e2a\u0e2d\u0e07\u0e1a\u0e25\u0e47\u0e2d\u0e01\u0e17\u0e35\u0e48\u0e44\u0e21\u0e48\u0e23\u0e39\u0e49\u0e08\u0e31\u0e01'),
    { type: 'blockquote', content: [para('\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e43\u0e19\u0e1a\u0e25\u0e47\u0e2d\u0e01\u0e2d\u0e49\u0e32\u0e07\u0e2d\u0e34\u0e07'), { type: 'pageBreakHint', attrs: { reason: 'keep-together' } }] },
    {
      type: 'table',
      content: [row(cell('\u0e0a\u0e48\u0e2d\u0e07\u0e1b\u0e01\u0e15\u0e34'), { type: 'tableCell', content: [para('\u0e0a\u0e48\u0e2d\u0e07\u0e17\u0e35\u0e48\u0e2a\u0e2d\u0e07'), { type: 'customGrid', attrs: { source: 'items' } }] })],
    },
    {
      type: 'bulletList',
      content: [li('\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23\u0e1b\u0e01\u0e15\u0e34'), { type: 'noteItem', attrs: { text: '\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23\u0e17\u0e35\u0e48\u0e44\u0e21\u0e48\u0e23\u0e39\u0e49\u0e08\u0e31\u0e01\u0e43\u0e19\u0e25\u0e34\u0e2a\u0e15\u0e4c' } }],
    },
    { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'customWidget', attrs: { first: true } }, para('\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e35\u0e48\u0e2a\u0e2d\u0e07')] }] },
    p({ type: 'widgetBadge', attrs: { badgeKey: 'only.token' } }),
  ),
)

fixtures['long-paragraph'] = wrap(
  doc(para('\u0e40\u0e23\u0e34\u0e48\u0e21\u0e15\u0e49\u0e19 ' + prose(0, 60) + ' \u0e08\u0e1a\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32'), para('\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19\u0e2b\u0e25\u0e31\u0e07\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e22\u0e32\u0e27')),
  { marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 }, lineHeight: 1.5 },
)

fixtures.empty = wrap(doc(p()))

// Non-ASCII characters are written as \uXXXX escapes so the fixture files (and this repository) stay ASCII-only.
// `JSON.parse` gives back exactly the same strings.
const json = (value) =>
  JSON.stringify(value, null, 2).replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '\n'
const check = process.argv.includes('--check')
let stale = 0

mkdirSync(outDir, { recursive: true })
for (const [name, value] of Object.entries(fixtures)) {
  const file = join(outDir, `${name}.json`)
  const next = json(value)
  if (check) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== next) {
      stale += 1
      console.error(`out of date: ${file}`)
    }
  } else {
    writeFileSync(file, next)
  }
}

if (check) {
  if (stale > 0) process.exit(1)
  console.log(`all ${Object.keys(fixtures).length} fixtures are up to date`)
} else {
  console.log(`wrote ${Object.keys(fixtures).length} fixtures to ${outDir}`)
}

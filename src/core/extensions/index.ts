import type { AnyExtension } from '@tiptap/core'
import { createDocumentStarterKit } from './selectAllToggle.js'
import Underline from '@tiptap/extension-underline'
import TextStyle from '@tiptap/extension-text-style'
import { RepeatHeaderTable } from './repeatHeaderTable.js'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import { ParagraphAlignment } from './paragraphAlignment.js'
import { FontSize } from './fontSize.js'
import { TextStyleExtras } from './textStyle.js'
import { TabStop, ParagraphIndent, type TabKeyMode } from './tabStops.js'
import { ParaId } from './paraId.js'
import { UnknownBlock, UnknownInline, UnknownMark } from './unknown.js'
import { ThaiInputCheck, type ThaiInputCheckOptions } from './thaiInputCheck.js'
import { HeaderFooterFieldNumbers, PageCountField, PageNumberField } from './headerFooterFields.js'
import type { ThaiInputMode } from '../../spec/index.js'

export { ParagraphAlignment, TEXT_ALIGNMENTS, normalizeTextAlign, textAlignStyle, type TextAlignment } from './paragraphAlignment.js'
export { FontSize, FONT_SIZE_MIN_PT, FONT_SIZE_MAX_PT, FONT_SIZE_PRESETS_PT, normalizeFontSizePt } from './fontSize.js'
export { TextStyleExtras, normalizeColor, normalizeFontFamily } from './textStyle.js'
export { TabStop, ParagraphIndent, INDENT_STEP_MM, INDENT_MAX_MM, TAB_WIDTH_EM, type TabKeyMode, type TabStopOptions, type ParagraphIndentOptions } from './tabStops.js'
export { ParaId, assignParaIds, planParaIds, deriveParaId, type ParaIdBlock } from './paraId.js'
export { UnknownBlock, UnknownInline, UnknownMark } from './unknown.js'
export { RepeatHeaderTable, hasHeaderRow, repeatHeaderState } from './repeatHeaderTable.js'
export { ThaiInputCheck, type ThaiInputCheckOptions } from './thaiInputCheck.js'
export { PageNumberField, PageCountField, HeaderFooterFieldNumbers, HEADER_FOOTER_FIELD_NAMES, type HeaderFooterFieldName } from './headerFooterFields.js'

export interface CreateExtensionsOptions {
  /** Appended after the built-in extensions (later extensions can override earlier ones). */
  extra?: AnyExtension[]
  /**
   * The Thai input sequence check (WTT 2.0). On by default in `strict` mode. `false` leaves it out (add your own configured
   * `ThaiInputCheck` through `extra` if you want other options); `'basic'` / `'strict'` choose the mode; an object sets every option.
   */
  thaiInputCheck?: false | ThaiInputMode | Partial<ThaiInputCheckOptions>
  /** What the Tab key does: `'tab'` (default) inserts a tab stop, `'focus'` moves the focus out. Escape then Tab always leaves. */
  tabKey?: TabKeyMode
  /** Width of the text area in mm, read each time an indent command runs. Without it the only indent limit is `INDENT_MAX_MM`. */
  contentWidthMm?: () => number
  /**
   * Draw a paragraph indent no further than the text area allows (text keeps at least 10 mm), so a large indent does not break the
   * text when the paper gets narrow. Display only, the stored value stays. Default true; `false` draws the stored value as it is.
   */
  shrinkIndent?: boolean
  /**
   * Keep marks the editor does not know (a `link` from another system) on their text and save them again unchanged. Default true.
   * `false` leaves the `UnknownMark` extension out: such a mark is then removed on load and reported as `unknown-mark`.
   */
  keepUnknownMarks?: boolean
}

/** The complete, ordered list of Tiptap extensions that define the document schema and behaviour. */
export function createExtensions(options: CreateExtensionsOptions = {}): AnyExtension[] {
  return [
    createDocumentStarterKit({ codeBlock: false }),
    Underline,
    TextStyle,
    RepeatHeaderTable.configure({ resizable: false }),
    TableRow,
    TableCell,
    TableHeader,
    ParagraphAlignment,
    FontSize,
    TextStyleExtras,
    TabStop.configure({ tabKey: options.tabKey ?? 'tab' }),
    ParagraphIndent.configure({
      ...(options.contentWidthMm ? { contentWidthMm: options.contentWidthMm } : {}),
      shrinkIndent: options.shrinkIndent !== false,
    }),
    ParaId,
    UnknownBlock,
    UnknownInline,
    ...(options.keepUnknownMarks === false ? [] : [UnknownMark]),
    ...thaiInputCheckExtension(options.thaiInputCheck),
    ...(options.extra ?? []),
  ]
}

/**
 * The extensions of the small editor of a header or a footer (since 0.30.0): the same text, marks and alignment as the body, without lists, quotes,
 * headings, rules, tables, indents and tab stops (a header draws text, line breaks and the two fields), and with the fields. Content of another kind
 * that a stored header holds stays in it as an opaque block, so it is saved again as it came.
 */
export function createHeaderFooterExtensions(options: Pick<CreateExtensionsOptions, 'thaiInputCheck' | 'keepUnknownMarks'> = {}): AnyExtension[] {
  return [
    createDocumentStarterKit({ codeBlock: false, bulletList: false, orderedList: false, listItem: false, blockquote: false, heading: false, horizontalRule: false }),
    Underline,
    TextStyle,
    ParagraphAlignment,
    FontSize,
    TextStyleExtras,
    UnknownBlock,
    UnknownInline,
    ...(options.keepUnknownMarks === false ? [] : [UnknownMark]),
    PageNumberField,
    PageCountField,
    HeaderFooterFieldNumbers,
    ...thaiInputCheckExtension(options.thaiInputCheck),
  ]
}

function thaiInputCheckExtension(option: CreateExtensionsOptions['thaiInputCheck']): AnyExtension[] {
  if (option === false) return []
  const configured = typeof option === 'string' ? { mode: option } : (option ?? {})
  return [ThaiInputCheck.configure(configured)]
}

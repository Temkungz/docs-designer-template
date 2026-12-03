import type { AnyExtension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TextStyle from '@tiptap/extension-text-style'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import { ParagraphAlignment } from './paragraphAlignment.js'
import { FontSize } from './fontSize.js'
import { TextStyleExtras } from './textStyle.js'
import { TabStop, ParagraphIndent } from './tabStops.js'
import { ParaId } from './paraId.js'
import { UnknownBlock, UnknownInline } from './unknown.js'

export { ParagraphAlignment, TEXT_ALIGNMENTS, normalizeTextAlign, textAlignStyle, type TextAlignment } from './paragraphAlignment.js'
export { FontSize, FONT_SIZE_MIN_PT, FONT_SIZE_MAX_PT, FONT_SIZE_PRESETS_PT, normalizeFontSizePt } from './fontSize.js'
export { TextStyleExtras, normalizeColor, normalizeFontFamily } from './textStyle.js'
export { TabStop, ParagraphIndent, INDENT_STEP_MM, INDENT_MAX_MM, TAB_WIDTH_EM } from './tabStops.js'
export { ParaId, assignParaIds, planParaIds, deriveParaId, type ParaIdBlock } from './paraId.js'
export { UnknownBlock, UnknownInline } from './unknown.js'

export interface CreateExtensionsOptions {
  /** Appended after the built-in extensions (later extensions can override earlier ones). */
  extra?: AnyExtension[]
}

/** The complete, ordered list of Tiptap extensions that define the document schema and behaviour. */
export function createExtensions(options: CreateExtensionsOptions = {}): AnyExtension[] {
  return [
    StarterKit.configure({ codeBlock: false }),
    Underline,
    TextStyle,
    Table.configure({ resizable: false }),
    TableRow,
    TableCell,
    TableHeader,
    ParagraphAlignment,
    FontSize,
    TextStyleExtras,
    TabStop,
    ParagraphIndent,
    ParaId,
    UnknownBlock,
    UnknownInline,
    ...(options.extra ?? []),
  ]
}

import { Extension } from '@tiptap/core'
import { TEXT_BLOCK_TYPES, updateTextBlocks } from './blockAttrs.js'

export const TEXT_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const
export type TextAlignment = (typeof TEXT_ALIGNMENTS)[number]

/** Returns a valid alignment, or null for anything else. */
export function normalizeTextAlign(value: unknown): TextAlignment | null {
  return typeof value === 'string' && (TEXT_ALIGNMENTS as readonly string[]).includes(value) ? (value as TextAlignment) : null
}

/**
 * Inline CSS for an alignment. `left` is the default so nothing is written for it.
 * Thai has no spaces between words, so plain `justify` only stretches the gaps between phrases;
 * `text-justify: inter-character` lets browsers that support it distribute the extra space between letters.
 */
export function textAlignStyle(alignment: TextAlignment | null): string | null {
  if (alignment === null || alignment === 'left') return null
  return alignment === 'justify' ? 'text-align: justify; text-justify: inter-character' : `text-align: ${alignment}`
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphAlignment: {
      /** Aligns every paragraph/heading in the selection. `left` clears the attribute (it is the default). */
      setTextAlign: (alignment: TextAlignment) => ReturnType
      unsetTextAlign: () => ReturnType
    }
  }
}

/**
 * Adds the `textAlign` attribute to paragraphs and headings.
 * Stored as `attrs.textAlign: 'center' | 'right' | 'justify'`; absent/null means left.
 */
export const ParagraphAlignment = Extension.create({
  name: 'paragraphAlignment',

  addGlobalAttributes() {
    return [
      {
        types: [...TEXT_BLOCK_TYPES],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element: HTMLElement) => normalizeTextAlign(element.getAttribute('data-text-align') || element.style.textAlign),
            renderHTML: (attributes: Record<string, unknown>) => {
              const alignment = normalizeTextAlign(attributes.textAlign)
              const style = textAlignStyle(alignment)
              if (!style || !alignment) return {}
              // Thai distribution: the language lets the browser break and spread Thai text by its own rules.
              return alignment === 'justify' ? { style, 'data-text-align': alignment, lang: 'th' } : { style, 'data-text-align': alignment }
            },
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setTextAlign:
        (alignment) =>
        ({ tr, dispatch }) => {
          const value = normalizeTextAlign(alignment)
          if (value === null && alignment !== 'left') return false
          const next = value === 'left' ? null : value
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, () => (dispatch ? { textAlign: next } : null))
        },
      unsetTextAlign:
        () =>
        ({ tr, dispatch }) => {
          const { from, to } = tr.selection
          return updateTextBlocks(tr, from, to, () => (dispatch ? { textAlign: null } : null))
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-l': () => this.editor.commands.setTextAlign('left'),
      'Mod-Shift-e': () => this.editor.commands.setTextAlign('center'),
      'Mod-Shift-r': () => this.editor.commands.setTextAlign('right'),
      'Mod-Shift-j': () => this.editor.commands.setTextAlign('justify'),
    }
  },
})

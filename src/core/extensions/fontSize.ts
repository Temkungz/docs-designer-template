import { Extension } from '@tiptap/core'
import { clamp, parseCssFontSizePt, round2 } from './css.js'

export const FONT_SIZE_MIN_PT = 1
export const FONT_SIZE_MAX_PT = 400
/**
 * Sizes above this get the attribute `data-ddt-big`, which is what the limit of the line height of a very large font hangs on
 * (`tallLineOverflow`). Smaller sizes keep the line height of the document as a plain number, so they are laid out exactly as before.
 */
export const FONT_SIZE_BIG_PT = 36
/** Sizes offered by a typical Word-like font size drop-down. */
export const FONT_SIZE_PRESETS_PT = [5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72] as const

/** Accepts `12`, `"12pt"`, `"16px"`; returns points clamped to the allowed range, or null. */
export function normalizeFontSizePt(value: unknown): number | null {
  const pt = parseCssFontSizePt(value)
  return pt !== null && pt > 0 ? round2(clamp(pt, FONT_SIZE_MIN_PT, FONT_SIZE_MAX_PT)) : null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      /** Sets the font size (in pt) of the selection. Invalid sizes are rejected (returns false). */
      setFontSize: (sizePt: number | string) => ReturnType
      unsetFontSize: () => ReturnType
    }
  }
}

/**
 * Font size stored as an attribute of the `textStyle` mark (`attrs.fontSize`, a number of points).
 * No size = inherit the document default.
 */
export const FontSize = Extension.create({
  name: 'fontSize',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element: HTMLElement) => normalizeFontSizePt(element.style.fontSize),
            renderHTML: (attributes: Record<string, unknown>) => {
              const size = normalizeFontSizePt(attributes.fontSize)
              return size === null ? {} : size > FONT_SIZE_BIG_PT ? { style: `font-size: ${size}pt`, 'data-ddt-big': '' } : { style: `font-size: ${size}pt` }
            },
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setFontSize:
        (sizePt) =>
        ({ chain }) => {
          const size = normalizeFontSizePt(sizePt)
          return size === null ? false : chain().setMark('textStyle', { fontSize: size }).run()
        },
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    }
  },
})

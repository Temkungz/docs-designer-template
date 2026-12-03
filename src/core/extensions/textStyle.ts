import { Extension } from '@tiptap/core'

/** Only plain colour notations are accepted so a stored value can never break out of a CSS declaration. */
const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\(\s*[\d.%\s,/-]+\)|[a-z]{3,30})$/i
/** Letters (any script), digits, spaces and a few separators: enough for `"TH Sarabun New", sans-serif`. */
const FONT_FAMILY_PATTERN = /^[\p{L}\p{N} _,'"-]{1,200}$/u

export function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return COLOR_PATTERN.test(v) ? v : null
}

export function normalizeFontFamily(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return FONT_FAMILY_PATTERN.test(v) ? v : null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textStyleExtras: {
      setColor: (color: string) => ReturnType
      unsetColor: () => ReturnType
      setFontFamily: (fontFamily: string) => ReturnType
      unsetFontFamily: () => ReturnType
    }
  }
}

/**
 * Text colour and font family as attributes of the `textStyle` mark.
 * (Bold / italic / strike come from StarterKit, underline from the Underline extension.)
 */
export const TextStyleExtras = Extension.create({
  name: 'textStyleExtras',

  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          color: {
            default: null,
            parseHTML: (element: HTMLElement) => normalizeColor(element.style.color),
            renderHTML: (attributes: Record<string, unknown>) => {
              const color = normalizeColor(attributes.color)
              return color ? { style: `color: ${color}` } : {}
            },
          },
          fontFamily: {
            default: null,
            parseHTML: (element: HTMLElement) => normalizeFontFamily(element.style.fontFamily),
            renderHTML: (attributes: Record<string, unknown>) => {
              const family = normalizeFontFamily(attributes.fontFamily)
              return family ? { style: `font-family: ${family}` } : {}
            },
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      setColor:
        (color) =>
        ({ chain }) => {
          const value = normalizeColor(color)
          return value === null ? false : chain().setMark('textStyle', { color: value }).run()
        },
      unsetColor:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { color: null }).removeEmptyTextStyle().run(),
      setFontFamily:
        (fontFamily) =>
        ({ chain }) => {
          const value = normalizeFontFamily(fontFamily)
          return value === null ? false : chain().setMark('textStyle', { fontFamily: value }).run()
        },
      unsetFontFamily:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontFamily: null }).removeEmptyTextStyle().run(),
    }
  },
})

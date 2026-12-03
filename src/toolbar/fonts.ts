/**
 * The font list of the toolbar.
 *
 * The library never ships font files. A font in this list is only a *name*: choosing it writes a CSS
 * `font-family` value into the document, and the browser shows that font if it can find it.
 * - `source: 'system'`: a font that comes with an operating system or an office suite (for example Times New Roman,
 *   Arial, Calibri, Helvetica, Angsana New, Cordia New). These are licensed by their owners and must not be bundled, so
 *   they are listed by name only, with a free look-alike behind it as fallback.
 * - `source: 'google'`: an open font (SIL Open Font License) that Google Fonts serves. The toolbar can load it for you,
 *   but only when you ask (`webFonts: true`), because that makes the visitor's browser contact Google.
 */

/** `'thai'` and `'international'` are the built-in groups; any other text makes a group of its own (see `fontGroupLabels`). */
export type FontGroup = 'thai' | 'international' | (string & {})

export interface FontOption {
  /** Text shown in the menu. */
  label: string
  /** CSS `font-family` value that is written into the document. */
  family: string
  /** Menu section. Leave it out to list the font at the top without a heading. */
  group?: FontGroup
  /**
   * `'system'` / `'google'` are described above. `'custom'` is a font your own page loads (an `@font-face` rule, a self-hosted
   * file): the toolbar lists it and writes its name, and never loads anything for it.
   */
  source: 'system' | 'google' | 'custom'
  /** Name of the family on Google Fonts, when `source` is `'google'`. */
  googleFamily?: string
}

const google = (label: string, group: FontGroup, generic: 'sans-serif' | 'serif' = 'sans-serif'): FontOption => ({
  label,
  family: `"${label}", ${generic}`,
  group,
  source: 'google',
  googleFamily: label,
})

export const DEFAULT_FONTS: readonly FontOption[] = [
  // International
  { label: 'Times New Roman', family: '"Times New Roman", Times, serif', group: 'international', source: 'system' },
  { label: 'Arial', family: 'Arial, Helvetica, sans-serif', group: 'international', source: 'system' },
  { label: 'Calibri', family: 'Calibri, Carlito, sans-serif', group: 'international', source: 'system' },
  { label: 'Helvetica', family: 'Helvetica, Arial, sans-serif', group: 'international', source: 'system' },
  google('Roboto', 'international'),
  google('Inter', 'international'),
  google('Open Sans', 'international'),
  google('Lato', 'international'),
  google('Quicksand', 'international'),
  // Thai
  { label: 'TH Sarabun New', family: '"TH Sarabun New", THSarabunNew, "TH SarabunPSK", Sarabun, sans-serif', group: 'thai', source: 'system' },
  { label: 'Angsana New', family: '"Angsana New", AngsanaUPC, serif', group: 'thai', source: 'system' },
  { label: 'Cordia New', family: '"Cordia New", CordiaUPC, sans-serif', group: 'thai', source: 'system' },
  google('Prompt', 'thai'),
  google('Kanit', 'thai'),
  google('IBM Plex Sans Thai', 'thai'),
  google('Noto Sans Thai', 'thai'),
  google('Sarabun', 'thai'),
  google('Bai Jamjuree', 'thai'),
  google('Taviraj', 'thai', 'serif'),
]

/** The first family name of a CSS font stack, without quotes and in lower case. `"Open Sans", sans-serif` -> `open sans`. */
export function firstFamilyName(stack: string): string {
  const first = stack.split(',')[0] ?? ''
  return first.trim().replace(/^["']|["']$/g, '').trim().toLowerCase()
}

/** Finds the option whose first family name equals the first family name of `stack`. */
export function findFontByFamily(fonts: readonly FontOption[], stack: string | null | undefined): FontOption | null {
  if (!stack) return null
  const name = firstFamilyName(stack)
  return fonts.find((font) => firstFamilyName(font.family) === name) ?? null
}

/**
 * The Google Fonts stylesheet address for the open fonts of a list (regular and bold; italic is synthesised by the browser).
 * Returns null when the list has no Google font. Exported so an app can load or self-host the fonts its own way.
 */
export function googleFontsUrl(fonts: readonly FontOption[]): string | null {
  const names = [...new Set(fonts.filter((f) => f.source === 'google' && f.googleFamily).map((f) => f.googleFamily as string))]
  if (names.length === 0) return null
  const families = names.map((name) => `family=${encodeURIComponent(name).replace(/%20/g, '+')}:wght@400;700`)
  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`
}

/** Adds the Google Fonts stylesheet to the document once. Returns the link, or null when nothing needs to be loaded. */
export function loadGoogleFonts(doc: Document, fonts: readonly FontOption[]): HTMLLinkElement | null {
  const href = googleFontsUrl(fonts)
  if (!href) return null
  const existing = doc.head.querySelector<HTMLLinkElement>('link[data-ddt-fonts]')
  if (existing?.href === href) return existing
  existing?.remove()
  const link = doc.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.setAttribute('data-ddt-fonts', '')
  doc.head.appendChild(link)
  return link
}

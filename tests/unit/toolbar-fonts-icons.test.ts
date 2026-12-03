import { describe, expect, it } from 'vitest'
import { DEFAULT_FONTS, findFontByFamily, firstFamilyName, fitIconMarkup, googleFontsUrl, ICON_NAMES, iconSvg } from '../../src/toolbar/index.js'
import { normalizeFontFamily } from '../../src/core/index.js'

describe('font list', () => {
  it('has the requested Thai and international fonts, grouped', () => {
    const by = (group: string): string[] => DEFAULT_FONTS.filter((f) => f.group === group).map((f) => f.label)
    expect(by('international')).toEqual(['Times New Roman', 'Arial', 'Calibri', 'Helvetica', 'Roboto', 'Inter', 'Open Sans', 'Lato', 'Quicksand'])
    expect(by('thai')).toEqual(['TH Sarabun New', 'Angsana New', 'Cordia New', 'Prompt', 'Kanit', 'IBM Plex Sans Thai', 'Noto Sans Thai', 'Sarabun', 'Bai Jamjuree', 'Taviraj'])
  })

  it('lists office / operating system fonts by name only and never asks Google for them', () => {
    const system = DEFAULT_FONTS.filter((f) => f.source === 'system').map((f) => f.label)
    expect(system).toEqual(['Times New Roman', 'Arial', 'Calibri', 'Helvetica', 'TH Sarabun New', 'Angsana New', 'Cordia New'])
    const url = googleFontsUrl(DEFAULT_FONTS)!
    for (const name of system) expect(url).not.toContain(encodeURIComponent(name).replace(/%20/g, '+'))
    expect(url).toContain('family=Prompt:wght@400;700')
    expect(url).toContain('family=IBM+Plex+Sans+Thai:wght@400;700')
    expect(url.endsWith('&display=swap')).toBe(true)
    expect(googleFontsUrl(DEFAULT_FONTS.filter((f) => f.source === 'system'))).toBeNull()
  })

  it('every font family value is accepted by the document schema (it can be stored)', () => {
    for (const font of DEFAULT_FONTS) expect(normalizeFontFamily(font.family), font.label).toBe(font.family)
  })

  it('finds a font from the first name of a stack, ignoring quotes and case', () => {
    expect(firstFamilyName(`"Open Sans", sans-serif`)).toBe('open sans')
    expect(findFontByFamily(DEFAULT_FONTS, `'open sans', Arial`)?.label).toBe('Open Sans')
    expect(findFontByFamily(DEFAULT_FONTS, 'Unknown Font')).toBeNull()
    expect(findFontByFamily(DEFAULT_FONTS, null)).toBeNull()
  })
})

describe('font list: extending it', () => {
  it('accepts fonts of your own with a free group name and the source `custom`', () => {
    const mine = { label: 'Brand Sans', family: '"Brand Sans", sans-serif', source: 'custom', group: 'Brand' } as const
    expect(findFontByFamily([...DEFAULT_FONTS, mine], '"Brand Sans", Arial')?.label).toBe('Brand Sans')
    // Nothing to fetch for a custom font.
    expect(googleFontsUrl([mine])).toBeNull()
  })
})

describe('icons', () => {
  it('draws every icon as a small self-contained SVG without scripts or images', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(17)
    for (const name of ICON_NAMES) {
      const svg = iconSvg(name)
      expect(svg, name).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/)
      expect(svg, name).not.toMatch(/<script|<image|<foreignObject|href=|on\w+=/i)
    }
    expect(iconSvg('bold', 32)).toContain('width="32"')
  })

  it('the two-colour icons take their second colour from --ddt-accent', () => {
    for (const name of ['lineSpacing', 'margins'] as const) expect(iconSvg(name)).toContain('var(--ddt-accent')
  })

  it('fits the markup of a custom icon to the toolbar and leaves other text alone', () => {
    const fitted = fitIconMarkup('<svg viewBox="0 0 10 10"><path d="M0 0h10"/></svg>', 18)
    expect(fitted).toMatch(/^<svg class="ddt-icon" width="18" height="18"/)
    expect(fitted).toContain('viewBox="0 0 10 10"')
    expect(fitIconMarkup('  H1 ', 18)).toBe('H1')
  })
})

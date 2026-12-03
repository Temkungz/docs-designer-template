/**
 * The toolbar icons: small hand-drawn SVGs that live inside the library, so the toolbar needs no icon font,
 * no icon package and no network request.
 *
 * Every icon is drawn on a 24 x 24 grid with round line ends. They use `currentColor` for the main strokes
 * (so they follow the button's text colour) and the CSS variable `--ddt-accent` for the second colour of the
 * two-colour icons (line spacing, margins, distributed alignment).
 */

export type IconName =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'alignDistribute'
  | 'undo'
  | 'redo'
  | 'lineSpacing'
  | 'margins'
  | 'fontSize'
  | 'view'
  | 'edit'
  | 'chevronDown'
  | 'check'

const ACCENT = 'var(--ddt-accent, #2f80ed)'

const BODY: Record<IconName, string> = {
  bold: '<g stroke-width="2.4"><path d="M7 4.5h5.2a3.6 3.6 0 0 1 0 7.2H7z"/><path d="M7 11.7h6a3.9 3.9 0 0 1 0 7.8H7z"/></g>',
  italic: '<path d="M10 4.5h7M7 19.5h7M14.6 4.5l-5.2 15"/>',
  underline: '<path d="M7 4v7.2a5 5 0 0 0 10 0V4M5 20.5h14"/>',
  strike:
    '<path d="M4.5 12h15"/><path d="M16.8 7.6C16.3 6 14.6 5 12.2 5 9.6 5 7.8 6.3 7.8 8.3c0 1.3.8 2.2 2.2 2.8"/><path d="M8 16.2c.7 1.7 2.2 2.8 4.5 2.8 2.6 0 4.3-1.3 4.3-3.2 0-1-.4-1.8-1.1-2.3"/>',
  alignLeft: '<path d="M4 5.5h16M4 10h10M4 14.5h16M4 19h10"/>',
  alignCenter: '<path d="M4 5.5h16M7 10h10M4 14.5h16M7 19h10"/>',
  alignRight: '<path d="M4 5.5h16M10 10h10M4 14.5h16M10 19h10"/>',
  alignDistribute: `<path d="M5 5.5h14M5 10h14M5 14.5h14M5 19h14"/><path d="M2.5 3.5v17M21.5 3.5v17" stroke="${ACCENT}" stroke-width="1.4"/>`,
  undo: '<path d="M8.5 5 4 9.5 8.5 14"/><path d="M4 9.5h10a5.5 5.5 0 0 1 0 11h-4"/>',
  redo: '<path d="M15.5 5 20 9.5 15.5 14"/><path d="M20 9.5H10a5.5 5.5 0 0 0 0 11h4"/>',
  lineSpacing: `<path d="M6 4.5v15M3 7.5l3-3 3 3M3 16.5l3 3 3-3" stroke="${ACCENT}"/><path d="M12.5 6.5H21M12.5 12H21M12.5 17.5H21"/>`,
  margins: `<rect x="5" y="3" width="14" height="18" rx="1.2"/><path d="M9 3v18M15 3v18M5 7.5h14M5 16.5h14" stroke="${ACCENT}" stroke-width="1.4"/>`,
  fontSize: '<path d="M2.5 19.5 8 5l5.5 14.5M4.4 14.5h7.2"/><circle cx="17.4" cy="15.9" r="2.7"/><path d="M20.1 13.2v6.3"/>',
  view: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  edit: '<path d="M4 20l1-4.2L16.3 4.5a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19z"/><path d="M14.5 6.3l3.2 3.2"/>',
  chevronDown: '<path d="m7 10 5 5 5-5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
}

export const ICON_NAMES = Object.keys(BODY) as IconName[]

/** The markup of one icon, ready to be used as `innerHTML`. */
export function iconSvg(name: IconName, size = 20): string {
  return (
    `<svg class="ddt-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
    `${BODY[name]}</svg>`
  )
}

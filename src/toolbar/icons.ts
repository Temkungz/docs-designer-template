/**
 * The toolbar icons: small hand-drawn SVGs that live inside the library, so the toolbar needs no icon font,
 * no icon package and no network request.
 *
 * They follow the look of a word processor toolbar: solid glyphs on a 24 x 24 grid, drawn with `currentColor` so they follow the
 * button's text colour (and turn blue when the button is pressed). Line spacing and margins use the CSS variable `--ddt-accent` for
 * their second colour. Every icon can be replaced through the `icons` option of the toolbar.
 */

export type IconName =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'clearFormat'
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
const STROKE = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"'

const BODY: Record<IconName, string> = {
  bold:
    '<path fill-rule="evenodd" d="M7 4h6.3a3.9 3.9 0 0 1 2.7 6.7A4.2 4.2 0 0 1 14.3 19H7zm2.6 2.4v3.1h3.2a1.55 1.55 0 0 0 0-3.1zm0 5.6v4.6h3.8a2.3 2.3 0 0 0 0-4.6z"/>',
  italic: '<path d="M10 4h8v2.6h-2.7l-2.7 10.8H15V20H6v-2.6h2.7l2.7-10.8H10z"/>',
  underline: '<path d="M6 3h2.6v8a3.4 3.4 0 0 0 6.8 0V3H18v8a6 6 0 0 1-12 0z"/><path d="M5 19h14v2H5z"/>',
  strike:
    '<text x="12" y="16" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="700">abc</text><rect x="3.5" y="11" width="17" height="2" rx=".6"/>',
  // A solid T with a bold cross: "remove the formatting".
  clearFormat:
    '<path d="M4.5 4h12.5v2.6h-5.1V18H9.6V6.6H4.5z"/><path d="M13.6 13.6l1.6-1.6 2.4 2.4 2.4-2.4 1.6 1.6-2.4 2.4 2.4 2.4-1.6 1.6-2.4-2.4-2.4 2.4-1.6-1.6 2.4-2.4z"/>',
  alignLeft: '<path d="M3 3h18v2H3zm0 4h12v2H3zm0 4h18v2H3zm0 4h12v2H3zm0 4h18v2H3z"/>',
  alignCenter: '<path d="M3 3h18v2H3zm4 4h10v2H7zm-4 4h18v2H3zm4 4h10v2H7zm-4 4h18v2H3z"/>',
  alignRight: '<path d="M3 3h18v2H3zm6 4h12v2H9zm-6 4h18v2H3zm6 4h12v2H9zm-6 4h18v2H3z"/>',
  // Left and right edges, uneven lines and two arrows that say "spread this over the full width".
  alignDistribute:
    '<rect x="2" y="3" width="2" height="18" rx=".5"/><rect x="20" y="3" width="2" height="18" rx=".5"/>' +
    '<rect x="5.25" y="4.6" width="6.5" height="1.7" rx=".35"/><path d="M18.9 5.45 14.2 3.7v3.5z"/>' +
    '<rect x="11" y="9" width="7" height="1.7" rx=".35"/><rect x="5.25" y="13.4" width="13.5" height="1.7" rx=".35"/>' +
    '<path d="M5.1 18.25 9.8 16.5V20z"/><rect x="11.5" y="17.4" width="6.5" height="1.7" rx=".35"/>',
  undo: `<path d="M2.8 10 9.3 4.3v11.4z"/><path d="M8 10h7a4.6 4.6 0 0 1 0 9.2H9" ${STROKE} stroke-width="2.2" stroke-linecap="butt"/>`,
  redo: `<path d="M21.2 10 14.7 4.3v11.4z"/><path d="M16 10H9a4.6 4.6 0 0 0 0 9.2h6" ${STROKE} stroke-width="2.2" stroke-linecap="butt"/>`,
  // Blue up / down arrows next to three dark text lines.
  lineSpacing: `<g fill="${ACCENT}"><path d="M6 2.5 9.8 7.5H2.2z"/><path d="M5 7h2v10H5z"/><path d="M6 21.5 2.2 16.5h7.6z"/></g><path d="M12 5h9v2h-9zm0 6h9v2h-9zm0 6h9v2h-9z"/>`,
  // A dark page with blue guide lines drawn inside it.
  margins: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.7 3.4v17.2M15.3 3.4v17.2M5.4 7h13.2M5.4 17h13.2" fill="none" stroke="${ACCENT}" stroke-width="1.4"/>`,
  // A big and a small solid "A": the usual picture for "text size".
  fontSize:
    '<path fill-rule="evenodd" d="M2 19 7.4 4.5h2.3L15.1 19h-2.4l-1.2-3.4H5.6L4.4 19zm4.2-5.4h4.6L8.5 7.1z"/>' +
    '<path fill-rule="evenodd" d="M14.6 19l3-7.8h1.9l3 7.8h-2l-.6-1.7h-2.7l-.6 1.7zm3.2-3.3h1.7l-.85-2.6z"/>',
  view: `<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" ${STROKE} stroke-width="1.9"/><circle cx="12" cy="12" r="3" ${STROKE} stroke-width="1.9"/>`,
  edit: `<path d="M4 20l1-4.2L16.3 4.5a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19z" ${STROKE} stroke-width="1.9"/><path d="M14.5 6.3l3.2 3.2" ${STROKE} stroke-width="1.9"/>`,
  chevronDown: '<path d="M6.6 9 12 14.4 17.4 9l1.3 1.3L12 17 5.3 10.3z"/>',
  check: `<path d="m5 12.5 4.5 4.5L19 7" ${STROKE} stroke-width="2.2"/>`,
}

export const ICON_NAMES = Object.keys(BODY) as IconName[]

/** The markup of one icon, ready to be used as `innerHTML`. */
export function iconSvg(name: IconName, size = 20): string {
  return (
    `<svg class="ddt-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `fill="currentColor" aria-hidden="true" focusable="false">${BODY[name]}</svg>`
  )
}

/**
 * Makes custom icon markup (a whole `<svg>…</svg>` string given by the host app) fit the toolbar: it gets the `ddt-icon` class
 * and the requested size. Anything that is not an `<svg>` string is returned as it is (for example a short text).
 */
export function fitIconMarkup(markup: string, size: number): string {
  const trimmed = markup.trim()
  if (!/^<svg[\s>]/i.test(trimmed)) return trimmed
  return trimmed.replace(/^<svg/i, `<svg class="ddt-icon" width="${size}" height="${size}" aria-hidden="true" focusable="false"`)
}

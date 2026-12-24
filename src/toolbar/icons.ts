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
  | 'textColor'
  | 'code'
  | 'bulletList'
  | 'orderedList'
  | 'indentDecrease'
  | 'indentIncrease'
  | 'blockquote'
  | 'horizontalRule'
  | 'table'
  | 'undo'
  | 'redo'
  | 'lineSpacing'
  | 'pageSize'
  | 'margins'
  | 'pageNumbers'
  | 'headerFooter'
  | 'differentFirstPage'
  | 'pageNumberField'
  | 'pageCountField'
  | 'headerFooterClose'
  | 'view'
  | 'edit'
  | 'chevronDown'
  | 'check'

const ACCENT = 'var(--ddt-accent, #2f80ed)'
const STROKE = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"'

const BODY: Record<IconName, string> = {
  // A "B" drawn with strokes of one even weight (2.4): a straight stem and two bowls of almost the same size, centred on the grid.
  bold:
    '<path d="M7.4 4.2v15.2M7.4 5.4h5.4a3.15 3.15 0 0 1 0 6.3H7.4m0 0h5.8a3.25 3.25 0 0 1 0 6.5H7.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="miter"/>',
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
  // A solid "A" with a bar under it; the bar takes the colour from --ddt-tb-color (set by the toolbar to the colour at the caret).
  textColor:
    '<path fill-rule="evenodd" d="M10.9 4h2.2l5.4 12.5h-2.4l-1.1-2.7H9l-1.1 2.7H5.5zM9.9 11.9h4.2L12 6.8z"/><rect x="4" y="18.6" width="16" height="2.6" rx=".6" fill="var(--ddt-tb-color, currentColor)"/>',
  code: `<path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5" ${STROKE} stroke-width="2.2"/>`,
  bulletList: '<circle cx="4.6" cy="6" r="1.7"/><circle cx="4.6" cy="12" r="1.7"/><circle cx="4.6" cy="18" r="1.7"/><path d="M9 5h12v2H9zm0 6h12v2H9zm0 6h12v2H9z"/>',
  orderedList:
    '<g font-family="Arial, Helvetica, sans-serif" font-size="7" font-weight="700"><text x="2" y="8">1</text><text x="2" y="14">2</text><text x="2" y="20">3</text></g><path d="M9 5h12v2H9zm0 6h12v2H9zm0 6h12v2H9z"/>',
  indentDecrease: '<path d="M3 3h18v2H3zm9 4h9v2h-9zm0 4h9v2h-9zM3 19h18v2H3z"/><path d="M8 8.2 3 12l5 3.8z"/>',
  indentIncrease: '<path d="M3 3h18v2H3zm9 4h9v2h-9zm0 4h9v2h-9zM3 19h18v2H3z"/><path d="M3 8.2 8 12l-5 3.8z"/>',
  blockquote: '<rect x="3" y="4" width="2.4" height="16" rx=".6"/><path d="M8 5h13v2H8zm0 4h10v2H8zm0 4h13v2H8zm0 4h8v2H8z"/>',
  horizontalRule: '<path d="M3 11h18v2H3z"/><path d="M5 5h14v2H5zm0 12h14v2H5z" opacity=".4"/>',
  table:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.4 5.4h15.2v3.2H4.4z"/><path d="M3.5 13.5h17M9.2 8.5v11M14.8 8.5v11" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  undo: `<path d="M2.8 10 9.3 4.3v11.4z"/><path d="M8 10h7a4.6 4.6 0 0 1 0 9.2H9" ${STROKE} stroke-width="2.2" stroke-linecap="butt"/>`,
  redo: `<path d="M21.2 10 14.7 4.3v11.4z"/><path d="M16 10H9a4.6 4.6 0 0 0 0 9.2h6" ${STROKE} stroke-width="2.2" stroke-linecap="butt"/>`,
  // Blue up / down arrows next to three dark text lines.
  lineSpacing: `<g fill="${ACCENT}"><path d="M6 2.5 9.8 7.5H2.2z"/><path d="M5 7h2v10H5z"/><path d="M6 21.5 2.2 16.5h7.6z"/></g><path d="M12 5h9v2h-9zm0 6h9v2h-9zm0 6h9v2h-9z"/>`,
  // A dark page with blue guide lines drawn inside it.
  pageSize: `<path d="M5.5 2.5h8.5l4.5 4.5v14.5h-13zM14 2.5V7h4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.4 15h7.2M10.2 13.2 8.4 15l1.8 1.8M13.8 13.2l1.8 1.8-1.8 1.8" fill="none" stroke="${ACCENT}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  margins: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.7 3.4v17.2M15.3 3.4v17.2M5.4 7h13.2M5.4 17h13.2" fill="none" stroke="${ACCENT}" stroke-width="1.4"/>`,
  // A page with two lines of text and a number at its foot.
  pageNumbers: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 7h8M8 10.5h8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><text x="12" y="18.6" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="6.5" font-weight="700" fill="${ACCENT}">1</text>`,
  // A page with a band at its top and at its foot.
  headerFooter: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 8h15M4.5 16h15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 5.3h8M8 18.7h8" fill="none" stroke="${ACCENT}" stroke-width="1.6" stroke-linecap="round"/>`,
  // The band at the top of a page that is filled in, the rest of the page empty: the first page is its own.
  differentFirstPage: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 9h15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M7.5 5.7h5" fill="none" stroke="${ACCENT}" stroke-width="1.6" stroke-linecap="round"/><path d="M8 13h8M8 16.5h8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".45"/>`,
  pageNumberField: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><text x="12" y="16.2" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11.5" font-weight="700" fill="${ACCENT}">1</text>`,
  pageCountField: `<rect x="4.5" y="2.5" width="15" height="19" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.8"/><text x="12" y="16" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="10.5" font-weight="700" fill="${ACCENT}">N</text>`,
  headerFooterClose: `<path d="M6 6l12 12M18 6L6 18" ${STROKE} stroke-width="2.2" stroke-linecap="round"/>`,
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

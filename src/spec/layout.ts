import { tell, type ReportProblem } from './invalid-data.js'
import { PAGE_SIZES_MM, mmToPx, type PageSizeName } from './units.js'

/** Allowed range for either side of a custom paper, in millimetres. */
export const CUSTOM_PAGE_MIN_MM = 100
export const CUSTOM_PAGE_MAX_MM = 600
/** The text area is never narrower or shorter than this, so margins can never cross. */
export const MIN_CONTENT_MM = 20
/** Allowed range for any single page margin, in millimetres. */
export const PAGE_MARGIN_MIN_MM = 5
export const PAGE_MARGIN_MAX_MM = 60
export const PAGE_LINE_HEIGHT_MIN = 0.8
export const PAGE_LINE_HEIGHT_MAX = 3
/**
 * Text stops this far above the bottom margin (mm), so that the last line of a page never touches the margin. Without it the last line of
 * a page can sit right at the margin edge and be clipped by a printer that rounds the page a little differently.
 */
export const PAGE_SAFE_BOTTOM_MM = 3
/** Allowed range of the distance of a header from the top edge and of a footer from the bottom edge of the sheet, in millimetres. */
export const HEADER_FOOTER_DISTANCE_RANGE_MM = { min: 0, max: 60 } as const
/** Gap drawn between two pages on screen, in CSS pixels (1 cm). */
export const PAGE_GAP_PX = 38

export interface PageMarginsMm {
  top: number
  right: number
  bottom: number
  left: number
}

/** A named paper size, or `custom` with its own `widthMm` and `heightMm`. */
export type PageSize = PageSizeName | 'custom'
export type PageOrientation = 'portrait' | 'landscape'

export interface PageLayout {
  size: PageSize
  /** `landscape` turns the paper (width and height swap). Left out means `portrait`. */
  orientation?: PageOrientation
  /** The paper of size `custom`, in millimetres, before `orientation` turns it. Only used with `custom`. */
  widthMm?: number
  heightMm?: number
  marginsMm: PageMarginsMm
  /** Unitless CSS line-height multiplier for the whole document. */
  lineHeight: number
  /**
   * Never leave a single line of a paragraph alone at the bottom or top of a page (widow / orphan control, like a word processor).
   * On unless `false`. While it is on, a line that wraps past the end of a page takes the line before it along.
   */
  widowControl?: boolean
  /**
   * How far the header stands below the top edge of the sheet (mm, default 12.7, 0 to 60). The text of the page starts below the header when the header
   * reaches further than the top margin. Only used when the document has a header; left out of the document unless it was given.
   */
  headerDistanceMm?: number
  /**
   * How far the footer stands above the bottom edge of the sheet (mm, default 12.7, 0 to 60), but not closer than the option
   * `headerFooterOptions.footerMinDistanceMm` (24 mm). Left out of the document unless it was given.
   */
  footerDistanceMm?: number
  /** Page 1 has a header and a footer of its own (the `first` sets of `headerFooter`) and the other pages the `default` ones. Off unless `true`. */
  differentFirstPage?: boolean
}

export const PAGE_MARGIN_PRESETS = {
  normal: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  narrow: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
  moderate: { top: 25.4, right: 19.05, bottom: 25.4, left: 19.05 },
  wide: { top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 },
  office2003: { top: 25.4, right: 31.75, bottom: 25.4, left: 31.75 },
} as const satisfies Record<string, PageMarginsMm>

export type PageMarginPresetName = keyof typeof PAGE_MARGIN_PRESETS

export const LINE_SPACING_PRESETS = {
  single: 1,
  word: 1.15,
  oneHalf: 1.5,
  double: 2,
} as const

export const DEFAULT_LAYOUT: PageLayout = {
  size: 'A4',
  marginsMm: { top: 20, right: 20, bottom: 20, left: 20 },
  lineHeight: 1.3,
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

/** A number, or a string that holds one; everything else is NaN. */
const toNumber = (value: unknown): number => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN)

export function clampMarginMm(value: unknown, fallback: number): number {
  const n = toNumber(value)
  return Number.isFinite(n) ? clamp(n, PAGE_MARGIN_MIN_MM, PAGE_MARGIN_MAX_MM) : fallback
}

export function clampLineHeight(value: unknown, fallback: number): number {
  const n = toNumber(value)
  return Number.isFinite(n) ? clamp(n, PAGE_LINE_HEIGHT_MIN, PAGE_LINE_HEIGHT_MAX) : fallback
}

/** A layout as a caller may give it: any part of it, margins side by side. */
type LayoutInput = Omit<Partial<PageLayout>, 'marginsMm'> & { marginsMm?: Partial<PageMarginsMm> }

export function isPageSize(value: unknown): value is PageSize {
  return value === 'custom' || (typeof value === 'string' && Object.hasOwn(PAGE_SIZES_MM, value))
}

/** The paper as portrait (or as typed, for a custom size), before `orientation`. */
function unturnedPageMm(layout: Pick<PageLayout, 'size' | 'widthMm' | 'heightMm'>): { width: number; height: number } {
  if (layout.size !== 'custom') return PAGE_SIZES_MM[layout.size] ?? PAGE_SIZES_MM.A4
  return { width: layout.widthMm ?? PAGE_SIZES_MM.A4.width, height: layout.heightMm ?? PAGE_SIZES_MM.A4.height }
}

/** The paper a layout describes, in millimetres, as it is shown and printed (already turned for landscape). */
export function pageSizeMm(layout: Pick<PageLayout, 'size' | 'orientation' | 'widthMm' | 'heightMm'>): { width: number; height: number } {
  const { width, height } = unturnedPageMm(layout)
  return layout.orientation === 'landscape' ? { width: height, height: width } : { width, height }
}

/**
 * A patch on top of a layout: margins are merged side by side, and the size of a custom paper does not follow
 * the layout to a named size. The result still has to go through `normalizeLayout`.
 */
export function mergeLayoutPatch(base: LayoutInput, patch: LayoutInput): Partial<PageLayout> {
  const merged: LayoutInput = { ...base, ...patch }
  const margins = patch.marginsMm
  if (margins === undefined || (typeof margins === 'object' && margins !== null)) {
    if (margins !== undefined || base.marginsMm !== undefined) merged.marginsMm = { ...base.marginsMm, ...margins }
  }
  if (patch.size !== undefined && patch.size !== 'custom' && isPageSize(patch.size)) {
    if (patch.widthMm === undefined) delete merged.widthMm
    if (patch.heightMm === undefined) delete merged.heightMm
  }
  return merged as Partial<PageLayout>
}

/** Shrinks a pair of opposite margins, in proportion, when the paper is too small to keep `MIN_CONTENT_MM` of text between them. */
function fitMargins(margins: PageMarginsMm, page: { width: number; height: number }, report?: ReportProblem): PageMarginsMm {
  const out = { ...margins }
  const pairs = [
    ['left', 'right', page.width],
    ['top', 'bottom', page.height],
  ] as const
  for (const [a, b, span] of pairs) {
    const room = span - MIN_CONTENT_MM
    const sum = out[a] + out[b]
    if (sum <= room + 1e-9) continue
    for (const side of [a, b]) {
      const used = Math.floor(((out[side] * room) / sum) * 100 + 1e-9) / 100
      tell(report, 'margin-too-large', `layout.marginsMm.${side}`, { value: out[side], used })
      out[side] = used
    }
  }
  return out
}

/**
 * Fills in what is missing from `fallback` (the default layout) and clamps every value. Never throws; always returns a valid layout.
 * `report` hears about every value that was given but could not be used as it is (a missing value is not a problem).
 */
export function normalizeLayout(
  input: Partial<PageLayout> & { marginsMm?: Partial<PageMarginsMm> } = {},
  report?: ReportProblem,
  fallback: PageLayout = DEFAULT_LAYOUT,
): PageLayout {
  const number = (path: string, value: unknown, min: number, max: number, otherwise: number): number => {
    if (value === undefined) return otherwise
    const n = toNumber(value)
    if (!Number.isFinite(n)) {
      tell(report, 'not-a-number', path)
      return otherwise
    }
    const used = clamp(n, min, max)
    if (used !== n) tell(report, 'out-of-range', path, { value: n, min, max, used })
    return used
  }
  let size = fallback.size
  if (input.size !== undefined) {
    if (isPageSize(input.size)) size = input.size
    else tell(report, 'unknown-size', 'layout.size', { allowed: [...Object.keys(PAGE_SIZES_MM), 'custom'].join(', ') })
  }
  let orientation = fallback.orientation
  if (input.orientation !== undefined) {
    if (input.orientation === 'portrait' || input.orientation === 'landscape') orientation = input.orientation
    else tell(report, 'unknown-option-value', 'layout.orientation', { allowed: "'portrait' or 'landscape'", used: `'${orientation ?? 'portrait'}'` })
  }
  // A custom paper always carries both sides; without them it starts from the paper there was before.
  let custom: { widthMm: number; heightMm: number } | undefined
  if (size === 'custom') {
    const from = unturnedPageMm(fallback)
    custom = {
      widthMm: number('layout.widthMm', input.widthMm, CUSTOM_PAGE_MIN_MM, CUSTOM_PAGE_MAX_MM, from.width),
      heightMm: number('layout.heightMm', input.heightMm, CUSTOM_PAGE_MIN_MM, CUSTOM_PAGE_MAX_MM, from.height),
    }
  } else {
    for (const name of ['widthMm', 'heightMm'] as const) if (input[name] !== undefined) tell(report, 'needs-custom-size', `layout.${name}`)
  }
  let margins: Partial<PageMarginsMm> = {}
  if (typeof input.marginsMm === 'object' && input.marginsMm !== null) margins = input.marginsMm
  else if (input.marginsMm !== undefined) tell(report, 'not-an-object', 'layout.marginsMm')
  const side = (name: keyof PageMarginsMm): number =>
    number(`layout.marginsMm.${name}`, margins[name], PAGE_MARGIN_MIN_MM, PAGE_MARGIN_MAX_MM, fallback.marginsMm[name])
  let widowControl = fallback.widowControl
  if (input.widowControl !== undefined) {
    if (typeof input.widowControl === 'boolean') widowControl = input.widowControl
    else tell(report, 'not-a-boolean', 'layout.widowControl')
  }
  // The header and footer settings: like widowControl they stay out of the document unless they were given (or came from the fallback).
  const distance = (name: 'headerDistanceMm' | 'footerDistanceMm'): number | undefined =>
    input[name] === undefined
      ? fallback[name]
      : number(`layout.${name}`, input[name], HEADER_FOOTER_DISTANCE_RANGE_MM.min, HEADER_FOOTER_DISTANCE_RANGE_MM.max, fallback[name] ?? HEADER_FOOTER_DISTANCE_RANGE_MM.min)
  const headerDistanceMm = distance('headerDistanceMm')
  const footerDistanceMm = distance('footerDistanceMm')
  let differentFirstPage = fallback.differentFirstPage
  if (input.differentFirstPage !== undefined) {
    if (typeof input.differentFirstPage === 'boolean') differentFirstPage = input.differentFirstPage
    else tell(report, 'not-a-boolean', 'layout.differentFirstPage')
  }
  const page = pageSizeMm({ size, orientation, ...custom })
  return {
    size,
    // Like widowControl below: only there when it was given or is needed.
    ...(orientation === undefined ? {} : { orientation }),
    ...custom,
    marginsMm: fitMargins({ top: side('top'), right: side('right'), bottom: side('bottom'), left: side('left') }, page, report),
    lineHeight: number('layout.lineHeight', input.lineHeight, PAGE_LINE_HEIGHT_MIN, PAGE_LINE_HEIGHT_MAX, fallback.lineHeight),
    // Left out of the document unless it was given, so saved documents that never used it stay as they are.
    ...(widowControl === undefined ? {} : { widowControl }),
    ...(headerDistanceMm === undefined ? {} : { headerDistanceMm }),
    ...(footerDistanceMm === undefined ? {} : { footerDistanceMm }),
    ...(differentFirstPage === undefined ? {} : { differentFirstPage }),
  }
}

export interface PageMetricsPx {
  pageWidth: number
  pageHeight: number
  contentWidth: number
  contentHeight: number
  marginTop: number
  marginRight: number
  marginBottom: number
  marginLeft: number
  /** Distance from the top of one page to the top of the next on screen (page + gap). */
  pitch: number
}

/**
 * `reserveBottomMm` (0 = none): the text of a page stops at least this far above the bottom edge of the sheet, whatever the bottom margin is.
 * The editor passes the room of the page number (its distance from the edge plus its line) while page numbers are on, so a small bottom margin
 * does not put the number over the last lines. Only the page breaks follow it: `marginBottom` and the saved layout are the margins as set, and a
 * margin that is large enough (the usual case) is not affected, because the margin plus the safe distance is already beyond the number.
 * `reserveTopMm` (0 = none) is the same for the top: the text starts below `max(top margin, reserveTopMm)`, and `marginTop` is that distance (the editor pads
 * the text area with it). The editor passes the room of the header and of the footer (`headerFooterReserveMm`) as `reserveTopMm` and as the larger of
 * `reserveBottomMm` and the footer's room, so a document without a header or footer gets exactly the metrics it had before 0.29.0.
 */
export function pageMetricsPx(layout: PageLayout, reserveBottomMm = 0, reserveTopMm = 0): PageMetricsPx {
  const { width, height } = pageSizeMm(layout)
  const m = layout.marginsMm
  const pageWidth = mmToPx(width)
  const pageHeight = mmToPx(height)
  // `reserveTopMm` (0 = none): the text starts at least this far below the top edge, like the margin of the page, so a header that is taller than
  // the top margin pushes the text down (0.29.0). It is the margin that the text is laid out with, `marginTop`, so every consumer of the metrics agrees.
  const marginTop = mmToPx(Math.max(m.top, reserveTopMm))
  const marginRight = mmToPx(m.right)
  const marginBottom = mmToPx(m.bottom)
  const marginLeft = mmToPx(m.left)
  return {
    pageWidth,
    pageHeight,
    contentWidth: Math.max(1, pageWidth - marginLeft - marginRight),
    contentHeight: Math.max(1, pageHeight - marginTop - Math.max(marginBottom + mmToPx(PAGE_SAFE_BOTTOM_MM), mmToPx(reserveBottomMm))),
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    pitch: pageHeight + PAGE_GAP_PX,
  }
}

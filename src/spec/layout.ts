import { tell, type ReportProblem } from './invalid-data.js'
import { PAGE_SIZES_MM, mmToPx, type PageSizeName } from './units.js'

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
/** Gap drawn between two pages on screen, in CSS pixels (1 cm). */
export const PAGE_GAP_PX = 38

export interface PageMarginsMm {
  top: number
  right: number
  bottom: number
  left: number
}

export interface PageLayout {
  size: PageSizeName
  marginsMm: PageMarginsMm
  /** Unitless CSS line-height multiplier for the whole document. */
  lineHeight: number
  /**
   * Never leave a single line of a paragraph alone at the bottom or top of a page (widow / orphan control, like a word processor).
   * On unless `false`. While it is on, a line that wraps past the end of a page takes the line before it along.
   */
  widowControl?: boolean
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
    if (typeof input.size === 'string' && Object.hasOwn(PAGE_SIZES_MM, input.size)) size = input.size
    else tell(report, 'unknown-size', 'layout.size', { allowed: Object.keys(PAGE_SIZES_MM).join(', ') })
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
  return {
    size,
    marginsMm: { top: side('top'), right: side('right'), bottom: side('bottom'), left: side('left') },
    lineHeight: number('layout.lineHeight', input.lineHeight, PAGE_LINE_HEIGHT_MIN, PAGE_LINE_HEIGHT_MAX, fallback.lineHeight),
    // Left out of the document unless it was given, so saved documents that never used it stay as they are.
    ...(widowControl === undefined ? {} : { widowControl }),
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

export function pageMetricsPx(layout: PageLayout): PageMetricsPx {
  const { width, height } = PAGE_SIZES_MM[layout.size]
  const m = layout.marginsMm
  const pageWidth = mmToPx(width)
  const pageHeight = mmToPx(height)
  const marginTop = mmToPx(m.top)
  const marginRight = mmToPx(m.right)
  const marginBottom = mmToPx(m.bottom)
  const marginLeft = mmToPx(m.left)
  return {
    pageWidth,
    pageHeight,
    contentWidth: Math.max(1, pageWidth - marginLeft - marginRight),
    contentHeight: Math.max(1, pageHeight - marginTop - marginBottom - mmToPx(PAGE_SAFE_BOTTOM_MM)),
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    pitch: pageHeight + PAGE_GAP_PX,
  }
}

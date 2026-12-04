/**
 * Pure ruler math: no DOM, no timers. Everything here is a plain function of numbers, so it can be
 * unit-tested in Node and reused by any UI layer (vanilla DOM, React, a Web Component, ...).
 *
 * Coordinate system: millimetres measured from the page's top-left corner. Pixels are CSS pixels at
 * 96 dpi multiplied by an optional `zoom` (1 = 100 %).
 */
import { PX_PER_MM } from './units.js'
import { PAGE_MARGIN_MAX_MM, PAGE_MARGIN_MIN_MM, type PageMarginsMm } from './layout.js'

export const MM_PER_INCH = 25.4

/** The text area is never allowed to become narrower/shorter than this, so margins can never cross. */
export const MIN_CONTENT_MM = 20

/** Drag snaps to half millimetres (like a word processor's margin marker). */
export const MARGIN_STEP_MM = 0.5
export const MARGIN_FINE_STEP_MM = 0.5

/** Keyboard: arrow = 1 mm, Shift + arrow = 5 mm. */
export const KEYBOARD_STEP_MM = 1
export const KEYBOARD_BIG_STEP_MM = 5

export const MIN_RULER_ZOOM = 0.1
export const MAX_RULER_ZOOM = 5

/**
 * The scale of a ruler. `cm`: a tick every mm, numbers in cm. `mm`: the same ticks, numbers in mm (every 10 mm).
 * `in`: 1/8 in ticks, numbers in inches. `pt`: a tick every 6 pt, numbers in points (every 36 pt).
 */
export type RulerUnit = 'cm' | 'mm' | 'in' | 'pt'
export const RULER_UNITS: readonly RulerUnit[] = ['cm', 'mm', 'in', 'pt']

export const MM_PER_POINT = MM_PER_INCH / 72

/** Anything that is not a known unit becomes `cm`. */
export function normalizeRulerUnit(value: unknown): RulerUnit {
  return RULER_UNITS.includes(value as RulerUnit) ? (value as RulerUnit) : 'cm'
}

/**
 * Which rulers a host shows: `both` (default) = the horizontal ruler above the page and the vertical ruler beside the
 * page, `top` = only the horizontal one, `side` = only the vertical one.
 */
export type RulerParts = 'both' | 'top' | 'side'
export const RULER_PARTS: readonly RulerParts[] = ['both', 'top', 'side']

/** Anything that is not a known value becomes `both`. */
export function normalizeRulerParts(value: unknown): RulerParts {
  return RULER_PARTS.includes(value as RulerParts) ? (value as RulerParts) : 'both'
}
export type RulerAxis = 'horizontal' | 'vertical'
export type MarginEdge = 'left' | 'right' | 'top' | 'bottom'

export interface PageDimensionsMm {
  width: number
  height: number
}

/** Removes float noise such as 0.30000000000000004 without changing real values. */
const tidy = (n: number): number => Math.round(n * 1e6) / 1e6

export function mmToInches(mm: number): number {
  return mm / MM_PER_INCH
}

export function inchesToMm(inches: number): number {
  return inches * MM_PER_INCH
}

/** Clamps a zoom factor to a sane range; non-finite input yields `fallback`. */
export function clampZoom(value: unknown, fallback = 1): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(MAX_RULER_ZOOM, Math.max(MIN_RULER_ZOOM, n))
}

/** Rounds `value` to the nearest multiple of `stepMm` (a step <= 0 or non-finite leaves it alone). */
export function snapMm(value: number, stepMm: number): number {
  if (!Number.isFinite(value)) return value
  if (!Number.isFinite(stepMm) || stepMm <= 0) return value
  return tidy(Math.round(value / stepMm + 1e-9) * stepMm)
}

export function marginAxis(edge: MarginEdge): RulerAxis {
  return edge === 'left' || edge === 'right' ? 'horizontal' : 'vertical'
}

export function oppositeEdge(edge: MarginEdge): MarginEdge {
  switch (edge) {
    case 'left':
      return 'right'
    case 'right':
      return 'left'
    case 'top':
      return 'bottom'
    default:
      return 'top'
  }
}

/** The size of the area between the margins, in mm. Never below 0. */
export function contentSizeMm(margins: PageMarginsMm, page: PageDimensionsMm): PageDimensionsMm {
  return {
    width: Math.max(0, page.width - margins.left - margins.right),
    height: Math.max(0, page.height - margins.top - margins.bottom),
  }
}

export function marginsEqual(a: PageMarginsMm, b: PageMarginsMm): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left
}

/** Smallest value one margin may take. */
export function minMarginMm(): number {
  return PAGE_MARGIN_MIN_MM
}

/**
 * Largest value `edge` may take now: the global maximum (60 mm), further reduced so that the opposite
 * margin plus {@link MIN_CONTENT_MM} still fits on the page. Never lower than the global minimum.
 */
export function maxMarginMm(edge: MarginEdge, margins: PageMarginsMm, page: PageDimensionsMm): number {
  const span = marginAxis(edge) === 'horizontal' ? page.width : page.height
  const room = span - margins[oppositeEdge(edge)] - MIN_CONTENT_MM
  return Math.max(PAGE_MARGIN_MIN_MM, Math.min(PAGE_MARGIN_MAX_MM, tidy(room)))
}

/**
 * Sets one margin: snaps to `stepMm`, then clamps into [5, maxMarginMm]. Clamping comes last so the
 * result can never break the limits, even when the limit itself is not a multiple of the step.
 * A non-finite `valueMm` keeps the current value. The other three margins are untouched.
 */
export function setMarginMm(
  margins: PageMarginsMm,
  edge: MarginEdge,
  valueMm: number,
  page: PageDimensionsMm,
  stepMm: number = MARGIN_STEP_MM,
): PageMarginsMm {
  const wanted = Number.isFinite(valueMm) ? valueMm : margins[edge]
  const snapped = snapMm(wanted, stepMm)
  const max = maxMarginMm(edge, margins, page)
  const next = Math.min(max, Math.max(PAGE_MARGIN_MIN_MM, snapped))
  return { ...margins, [edge]: tidy(next) }
}

/** Converts a pointer distance (CSS px on screen) to millimetres on the page at the given zoom. */
export function dragDeltaPxToMm(deltaPx: number, zoom = 1): number {
  const z = clampZoom(zoom)
  if (!Number.isFinite(deltaPx)) return 0
  return deltaPx / (PX_PER_MM * z)
}

export interface ResolveMarginDragInput {
  edge: MarginEdge
  /** Margins at the moment the drag started (NOT the current ones: avoids rounding drift). */
  startMarginsMm: PageMarginsMm
  /** Pointer travel since the drag started, along the ruler axis, in CSS px (positive = right/down). */
  deltaPx: number
  zoom?: number
  page: PageDimensionsMm
  /** Snap to 0.5 mm instead of 1 mm. */
  fine?: boolean
}

/**
 * New margins for a drag. Left/top handles grow the margin when moved right/down; right/bottom
 * handles shrink it (the handle sits `margin` away from the opposite page edge).
 */
export function resolveMarginDrag(input: ResolveMarginDragInput): PageMarginsMm {
  const { edge, startMarginsMm, deltaPx, zoom = 1, page, fine = false } = input
  const sign = edge === 'left' || edge === 'top' ? 1 : -1
  const value = startMarginsMm[edge] + sign * dragDeltaPxToMm(deltaPx, zoom)
  return setMarginMm(startMarginsMm, edge, value, page, fine ? MARGIN_FINE_STEP_MM : MARGIN_STEP_MM)
}

/**
 * Which way the margin VALUE changes when its handle moves visually one way
 * (+1 = right/down, -1 = left/up). For right/bottom the value shrinks when the handle moves right/down.
 */
export function marginDirectionForMove(edge: MarginEdge, move: 1 | -1): 1 | -1 {
  return edge === 'left' || edge === 'top' ? move : move === 1 ? -1 : 1
}

/** Keyboard step: exactly +/- 1 mm (or 5 mm when `big`), then clamped like any other change. */
export function nudgeMarginMm(
  margins: PageMarginsMm,
  edge: MarginEdge,
  direction: 1 | -1,
  page: PageDimensionsMm,
  big = false,
): PageMarginsMm {
  const step = big ? KEYBOARD_BIG_STEP_MM : KEYBOARD_STEP_MM
  return setMarginMm(margins, edge, margins[edge] + direction * step, page, 0)
}

// ---------------------------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------------------------

export function mmToRulerPx(mm: number, zoom = 1): number {
  return mm * PX_PER_MM * clampZoom(zoom)
}

/** Distance of a margin handle from the ruler's start (left edge / top edge), in px. */
export function marginHandlePositionPx(
  edge: MarginEdge,
  margins: PageMarginsMm,
  page: PageDimensionsMm,
  zoom = 1,
): number {
  switch (edge) {
    case 'left':
      return mmToRulerPx(margins.left, zoom)
    case 'right':
      return mmToRulerPx(page.width - margins.right, zoom)
    case 'top':
      return mmToRulerPx(margins.top, zoom)
    default:
      return mmToRulerPx(page.height - margins.bottom, zoom)
  }
}

export function horizontalMarginHandlesPx(
  margins: PageMarginsMm,
  page: PageDimensionsMm,
  zoom = 1,
): { left: number; right: number } {
  return {
    left: marginHandlePositionPx('left', margins, page, zoom),
    right: marginHandlePositionPx('right', margins, page, zoom),
  }
}

export function verticalMarginHandlesPx(
  margins: PageMarginsMm,
  page: PageDimensionsMm,
  zoom = 1,
): { top: number; bottom: number } {
  return {
    top: marginHandlePositionPx('top', margins, page, zoom),
    bottom: marginHandlePositionPx('bottom', margins, page, zoom),
  }
}

// ---------------------------------------------------------------------------------------------
// Ticks
// ---------------------------------------------------------------------------------------------

/** `label` = numbered tick, `major` = half-unit tick, `minor` = smallest subdivision. */
export type RulerTickKind = 'label' | 'major' | 'minor'

export interface RulerTick {
  /** Position from the start of the page, in mm. */
  mm: number
  kind: RulerTickKind
  /** Number to print (only for `label` ticks), e.g. "5" for 5 cm. */
  label: string | null
}

export interface RulerTickSteps {
  minorStepMm: number
  /** A tick is `major` (or `label`) every this many minor steps. */
  perMajor: number
  /** A tick is `label` every this many minor steps. */
  perLabel: number
}

/**
 * cm: 1 mm minor, 5 mm half-cm, numbered each 10 mm (1, 2, 3 ... cm). mm: the same ticks, numbered each 10 mm in mm (10, 20, 30 ...).
 * in: 1/8 in minor, 1/2 in major, numbered each inch. pt: 6 pt minor, 18 pt major, numbered each 36 pt.
 */
export function rulerTickSteps(unit: RulerUnit): RulerTickSteps {
  if (unit === 'in') return { minorStepMm: MM_PER_INCH / 8, perMajor: 4, perLabel: 8 }
  if (unit === 'pt') return { minorStepMm: MM_PER_POINT * 6, perMajor: 3, perLabel: 6 }
  return { minorStepMm: 1, perMajor: 5, perLabel: 10 }
}

/** The number written under tick number `n` (counted from zero) of the scale. */
function rulerTickLabel(unit: RulerUnit, n: number): string {
  const { perLabel } = rulerTickSteps(unit)
  if (unit === 'mm') return String(n)
  if (unit === 'pt') return String(n * 6)
  return String(n / perLabel)
}

/**
 * Ticks along a ruler of `lengthMm`. Works for both orientations.
 * The tick numbered 0 stands at `originMm` (default 0, the edge of the paper): pass the margin to count from the margin like a word
 * processor does. Ticks count up on both sides of the origin, so the margin zone shows 2 1 | 0 1 2 3 ...
 */
export function buildRulerTicks(lengthMm: number, unit: RulerUnit = 'cm', originMm = 0): RulerTick[] {
  if (!Number.isFinite(lengthMm) || lengthMm < 0) return []
  const origin = Number.isFinite(originMm) ? Math.min(Math.max(originMm, 0), lengthMm) : 0
  const { minorStepMm, perMajor, perLabel } = rulerTickSteps(unit)
  const before = Math.floor(origin / minorStepMm + 1e-9)
  const after = Math.floor((lengthMm - origin) / minorStepMm + 1e-9)
  const ticks: RulerTick[] = []
  for (let k = -before; k <= after; k++) {
    const n = Math.abs(k)
    const mm = tidy(origin + k * minorStepMm)
    if (n % perLabel === 0) ticks.push({ mm, kind: 'label', label: rulerTickLabel(unit, n) })
    else if (n % perMajor === 0) ticks.push({ mm, kind: 'major', label: null })
    else ticks.push({ mm, kind: 'minor', label: null })
  }
  return ticks
}

/** Ticks across the page width. */
export function buildHorizontalRulerTicks(pageWidthMm: number, unit: RulerUnit = 'cm', originMm = 0): RulerTick[] {
  return buildRulerTicks(pageWidthMm, unit, originMm)
}

/** Ticks down the page height. */
export function buildVerticalRulerTicks(pageHeightMm: number, unit: RulerUnit = 'cm', originMm = 0): RulerTick[] {
  return buildRulerTicks(pageHeightMm, unit, originMm)
}

/** Human readable margin, e.g. `25.4 mm (2.54 cm)`, `25.4 mm`, `25.4 mm (1.00")` or `25.4 mm (72.0 pt)`, for tooltips and aria-valuetext. */
export function formatMarginValue(mm: number, unit: RulerUnit = 'cm'): string {
  const rounded = Math.round(mm * 10) / 10
  if (unit === 'mm') return `${rounded} mm`
  if (unit === 'in') return `${rounded} mm (${mmToInches(mm).toFixed(2)}")`
  if (unit === 'pt') return `${rounded} mm (${(mm / MM_PER_POINT).toFixed(1)} pt)`
  return `${rounded} mm (${(mm / 10).toFixed(2)} cm)`
}

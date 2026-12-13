/** CSS pixels per millimetre at 96 dpi (1 in = 25.4 mm = 96 px). */
export const PX_PER_MM = 96 / 25.4

/** The named paper sizes in millimetres (portrait). For the paper of a layout use `pageSizeMm()`, which also knows custom and landscape. */
export const PAGE_SIZES_MM = {
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  A3: { width: 297, height: 420 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
} as const

export type PageSizeName = keyof typeof PAGE_SIZES_MM

export function mmToPx(mm: number): number {
  return mm * PX_PER_MM
}

export function pxToMm(px: number): number {
  return px / PX_PER_MM
}

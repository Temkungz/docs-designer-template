/** CSS pixels per millimetre at 96 dpi (1 in = 25.4 mm = 96 px). */
export const PX_PER_MM = 96 / 25.4

/** Paper sizes in millimetres (portrait). */
export const PAGE_SIZES_MM = {
  A4: { width: 210, height: 297 },
} as const

export type PageSizeName = keyof typeof PAGE_SIZES_MM

export function mmToPx(mm: number): number {
  return mm * PX_PER_MM
}

export function pxToMm(px: number): number {
  return px / PX_PER_MM
}

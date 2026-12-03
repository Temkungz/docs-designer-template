/** Small, DOM-free helpers for reading and writing the few CSS values the extensions persist. */

const LENGTH_PATTERN = /^\s*(-?\d+(?:\.\d+)?)\s*(mm|cm|in|pt|px)\s*$/i
const MM_PER_UNIT: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px: 25.4 / 96 }

/** Rounds to 2 decimals so `12.700000001` never ends up in a stored document. */
export const round2 = (n: number): number => Math.round(n * 100) / 100

/** `"12.7mm"`, `"0.5in"`, `"36pt"` ... -> millimetres, or null when it is not a plain length. */
export function parseCssLengthMm(value: string | null | undefined): number | null {
  if (!value) return null
  const match = LENGTH_PATTERN.exec(value)
  if (!match) return null
  const n = Number(match[1])
  const factor = MM_PER_UNIT[(match[2] ?? '').toLowerCase()]
  return Number.isFinite(n) && factor !== undefined ? round2(n * factor) : null
}

/** `"12pt"`, `"16px"` or a bare number (points) -> points, or null. */
export function parseCssFontSizePt(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const match = /^\s*(\d+(?:\.\d+)?)\s*(pt|px)?\s*$/i.exec(value)
  if (!match) return null
  const n = Number(match[1])
  return (match[2] ?? 'pt').toLowerCase() === 'px' ? round2(n * 0.75) : n
}

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

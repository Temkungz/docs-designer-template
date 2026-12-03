/** Structural equality for JSON-like data (objects, arrays, strings, numbers, booleans, null). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    return a.every((item, i) => deepEqual(item, b[i]))
  }
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  const aKeys = Object.keys(ao).filter((k) => ao[k] !== undefined)
  const bKeys = Object.keys(bo).filter((k) => bo[k] !== undefined)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((k) => Object.prototype.hasOwnProperty.call(bo, k) && deepEqual(ao[k], bo[k]))
}

/** True when every property set in `patch` already has the same (deep) value in `current`. */
export function isSubsetOf(patch: Record<string, unknown>, current: Record<string, unknown>): boolean {
  return Object.keys(patch).every((key) => {
    const p = patch[key]
    if (p === undefined) return true
    const c = current[key]
    if (typeof p === 'object' && p !== null && !Array.isArray(p) && typeof c === 'object' && c !== null) {
      return isSubsetOf(p as Record<string, unknown>, c as Record<string, unknown>)
    }
    return deepEqual(p, c)
  })
}

import { describe, expect, it } from 'vitest'
import { deepEqual, isSubsetOf } from '../../src/element/deep-equal.js'

describe('deepEqual', () => {
  it('compares nested JSON structurally', () => {
    expect(deepEqual({ a: [1, { b: 2 }], c: null }, { c: null, a: [1, { b: 2 }] })).toBe(true)
    expect(deepEqual({ a: [1, 2] }, { a: [1, 3] })).toBe(false)
    expect(deepEqual([1], { 0: 1 })).toBe(false)
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false)
  })
  it('treats undefined properties as absent', () => {
    expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true)
  })
})

describe('isSubsetOf', () => {
  it('is true when every set key already matches (deeply)', () => {
    const current = { size: 'A4', lineHeight: 1.3, marginsMm: { top: 20, left: 20 } }
    expect(isSubsetOf({ marginsMm: { top: 20 } }, current)).toBe(true)
    expect(isSubsetOf({ marginsMm: { top: 21 } }, current)).toBe(false)
    expect(isSubsetOf({ lineHeight: 1.3, size: undefined }, current)).toBe(true)
    expect(isSubsetOf({ lineHeight: 2 }, current)).toBe(false)
  })
})

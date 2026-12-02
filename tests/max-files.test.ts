import { describe, expect, it } from 'vitest'
import { MAX_FILES, clampMaxFiles } from '../shared/types'

describe('clampMaxFiles', () => {
  it('оставляет 5000, если значение не задано или вне диапазона', () => {
    expect(clampMaxFiles(undefined)).toBe(MAX_FILES)
    expect(clampMaxFiles(0)).toBe(MAX_FILES)
    expect(clampMaxFiles(1.5)).toBe(MAX_FILES)
    expect(clampMaxFiles(100_001)).toBe(MAX_FILES)
  })

  it('принимает целое от 1 до 100000', () => {
    expect(clampMaxFiles(1)).toBe(1)
    expect(clampMaxFiles(5000)).toBe(5000)
    expect(clampMaxFiles(100_000)).toBe(100_000)
  })
})

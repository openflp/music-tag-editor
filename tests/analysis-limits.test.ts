import { describe, expect, it } from 'vitest'
import { isDecodable } from '../shared/analysis'

describe('isDecodable', () => {
  it('rejects formats Chromium cannot decode', () => {
    for (const path of ['a.aif', 'a.AIFF', 'a.wma']) expect(isDecodable(path)).toBe(false)
    for (const path of ['a.mp3', 'a.flac', 'a.m4a', 'aiff.wav']) expect(isDecodable(path)).toBe(true)
  })
})

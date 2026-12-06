import { describe, expect, it } from 'vitest'
import { fileHeight, fileOffsets, fileRange, type SaveMetrics } from '../src/renderer/src/widgets/save-bar/save-layout'

const metrics: SaveMetrics = { row: 24, pad: 12, gap: 4 }

describe('save layout', () => {
  it('computes file height from the number of lines', () => {
    expect(fileHeight(0, metrics)).toBe(52)
    expect(fileHeight(3, metrics)).toBe(52 + 72)
  })

  it('builds cumulative offsets with the total height last', () => {
    const offsets = fileOffsets([1, 2, 3], metrics)
    expect([...offsets]).toEqual([0, 76, 76 + 100, 76 + 100 + 124])
  })

  it('returns an empty range for an empty list', () => {
    expect(fileRange(fileOffsets([], metrics), 0, 300, 100)).toEqual({ start: 0, end: 0 })
  })

  it('matches a brute-force scan for random scrolls', () => {
    const counts = Array.from({ length: 4787 }, (_, index) => 1 + ((index * 7) % 6))
    const offsets = fileOffsets(counts, metrics)
    const total = offsets[offsets.length - 1]!
    for (let step = 0; step < 300; step += 1) {
      const top = Math.floor(((step * 7919) % 1000) / 1000 * total)
      const view = 320
      const overscan = 240
      const { start, end } = fileRange(offsets, top, view, overscan)
      const from = Math.max(0, top - overscan)
      const to = top + view + overscan
      let first = -1
      let last = -1
      for (let index = 0; index < counts.length; index += 1) {
        const overlaps = offsets[index + 1]! > from && offsets[index]! < to
        if (overlaps) {
          if (first < 0) first = index
          last = index
        }
      }
      expect(start).toBe(first)
      expect(end).toBe(last + 1)
      expect(end - start).toBeLessThan(40)
    }
  })

  it('shows the last files at the very end of the list', () => {
    const offsets = fileOffsets(Array.from({ length: 100 }, () => 2), metrics)
    const total = offsets[offsets.length - 1]!
    const { start, end } = fileRange(offsets, total - 320, 320, 0)
    expect(end).toBe(100)
    expect(start).toBeGreaterThan(90)
  })
})

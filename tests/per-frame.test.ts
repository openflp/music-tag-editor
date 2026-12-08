import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { perFrame } from '../src/renderer/src/features/editor/lib/per-frame'

describe('perFrame', () => {
  let queue: Array<() => void> = []
  beforeEach(() => {
    queue = []
    ;(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (callback: () => void) => queue.push(callback)
    ;(globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = () => {
      queue = []
    }
  })
  afterEach(() => {
    delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame
    delete (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame
  })

  it('applies only the last value per frame', () => {
    const seen: number[] = []
    const frame = perFrame<number>((value) => seen.push(value))
    for (let index = 1; index <= 5000; index += 1) frame.push(index)
    expect(queue).toHaveLength(1)
    queue.shift()!()
    expect(seen).toEqual([5000])
    frame.push(5001)
    queue.shift()!()
    expect(seen).toEqual([5000, 5001])
  })

  it('does not apply more often than the interval', async () => {
    ;(globalThis as { window?: unknown }).window = globalThis
    ;(globalThis as { performance: Performance }).performance = { now: () => Date.now() } as Performance
    const seen: number[] = []
    const frame = perFrame<number>((value) => seen.push(value), 40)
    frame.push(1)
    queue.shift()!()
    expect(seen).toEqual([1])
    frame.push(2)
    frame.push(3)
    expect(queue).toHaveLength(0)
    await new Promise((resolve) => setTimeout(resolve, 70))
    queue.shift()!()
    expect(seen).toEqual([1, 3])
    delete (globalThis as { window?: unknown }).window
  })

  it('does not apply anything after cancel', () => {
    const seen: number[] = []
    const frame = perFrame<number>((value) => seen.push(value))
    frame.push(1)
    frame.cancel()
    queue.forEach((callback) => callback())
    expect(seen).toEqual([])
  })
})

import { describe, expect, it, vi } from 'vitest'
import { createEfficiency, efficiencyTargets, supportsEfficiency } from '../electron/services/efficiency'

describe('efficiency mode', () => {
  it('is offered on Windows 11 only', () => {
    expect(supportsEfficiency('win32', '10.0.22631')).toBe(true)
    expect(supportsEfficiency('win32', '10.0.19045')).toBe(false)
    expect(supportsEfficiency('linux', '6.8.0')).toBe(false)
  })

  it('skips the writer and audio processes', () => {
    expect(efficiencyTargets([{ pid: 1 }, { pid: 2, name: 'tag-writer' }, { pid: 3, name: 'Audio Service' }])).toEqual([1])
  })

  it('restores the previous priority', () => {
    const throttle = vi.fn(() => true)
    const priority = { get: vi.fn(() => -7), set: vi.fn() }
    const apply = createEfficiency(() => [{ pid: 5 }], () => throttle, priority)
    apply(true)
    apply(true)
    apply(false)
    expect(throttle.mock.calls).toEqual([[5, true], [5, false]])
    expect(priority.set).toHaveBeenLastCalledWith(5, -7)
  })
})

import { describe, expect, it } from 'vitest'
import { restoreWindow } from '../electron/services/window-state'

const main = { x: 0, y: 0, width: 1920, height: 1040 }
const second = { x: 1920, y: 0, width: 2560, height: 1400 }
const limits = { defaultWidth: 1120, defaultHeight: 700, minWidth: 960, minHeight: 560 }

describe('restoreWindow', () => {
  it('opens with defaults on first launch', () => {
    expect(restoreWindow(undefined, [main], limits)).toEqual({ width: 1120, height: 700, maximized: false })
  })

  it('keeps the normal bounds of a maximized window', () => {
    const saved = { x: 100, y: 80, width: 1200, height: 800, maximized: true }
    expect(restoreWindow(saved, [main], limits)).toEqual(saved)
  })

  it('drops screen-sized bounds written by older versions', () => {
    const saved = { x: -8, y: -8, width: 1936, height: 1056, maximized: true }
    expect(restoreWindow(saved, [main], limits)).toEqual({ x: 400, y: 170, width: 1120, height: 700, maximized: true })
  })

  it('uses the monitor the window was on', () => {
    const saved = { x: 2000, y: 50, width: 2200, height: 1200, maximized: false }
    expect(restoreWindow(saved, [main, second], limits)).toEqual(saved)
  })

  it('ignores the position when that monitor is gone', () => {
    const saved = { x: 2500, y: 50, width: 1200, height: 800, maximized: false }
    expect(restoreWindow(saved, [main], limits)).toEqual({ width: 1200, height: 800, maximized: false })
  })
  it('centres a window whose title bar is off screen', () => {
    for (const [x, y] of [[1915, 50], [100, 1030], [100, -500]]) {
      const saved = { x: x!, y: y!, width: 1200, height: 800, maximized: false }
      expect(restoreWindow(saved, [main], limits)).toEqual({ width: 1200, height: 800, maximized: false })
    }
  })

  it('ignores broken saved bounds', () => {
    const saved = { x: 'a', y: 0, width: 'b', height: 800, maximized: false } as never
    expect(restoreWindow(saved, [main], limits)).toEqual({ width: 1120, height: 700, maximized: false })
  })
})

import { nextScale } from '@/features/settings/zoom'

describe('ui zoom', () => {
  it('steps through the allowed scales and stops at the ends', () => {
    expect(nextScale(100, 1)).toBe(110)
    expect(nextScale(100, -1)).toBe(90)
    expect(nextScale(150, 1)).toBe(150)
    expect(nextScale(80, -1)).toBe(80)
  })
})

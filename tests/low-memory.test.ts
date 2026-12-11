import { describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS } from '../shared/types'
import { assertAppSettings } from '../electron/services/validate'

describe('режим экономии памяти', () => {
  it('по умолчанию выключен', () => {
    expect(DEFAULT_APP_SETTINGS.lowMemory).toBe(false)
  })

  it('принимает булево значение настройки', () => {
    expect(assertAppSettings({ lowMemory: true })).toEqual({ lowMemory: true })
    expect(assertAppSettings({ lowMemory: false })).toEqual({ lowMemory: false })
  })

  it('отклоняет небулевы значения', () => {
    expect(() => assertAppSettings({ lowMemory: 'yes' })).toThrow()
    expect(() => assertAppSettings({ lowMemory: 1 })).toThrow()
  })
})

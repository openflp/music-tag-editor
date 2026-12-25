import { describe, expect, it } from 'vitest'
import { EDITABLE_SHORTCUTS, isReservedChord, setShortcut, shortcutOf } from '../src/renderer/src/features/settings/prefs'

describe('стандартные сочетания', () => {
  it('не переназначаются', () => {
    setShortcut('save', 'Ctrl+J')
    expect(shortcutOf('save')).toBe('Ctrl+S')
    expect(EDITABLE_SHORTCUTS.some((item) => item.id === 'save')).toBe(false)
  })

  it('не отдаются другой команде', () => {
    setShortcut('palette', 'Ctrl+S')
    expect(shortcutOf('palette')).toBe('Ctrl+K')
    expect(shortcutOf('save')).toBe('Ctrl+S')
  })

  it('остальные команды настраиваются, их значения по умолчанию разрешены', () => {
    for (const item of EDITABLE_SHORTCUTS) expect(isReservedChord(item.def), item.id).toBe(false)
    setShortcut('palette', 'Ctrl+J')
    expect(shortcutOf('palette')).toBe('Ctrl+J')
  })
})

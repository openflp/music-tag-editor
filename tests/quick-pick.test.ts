import { describe, expect, it, vi } from 'vitest'
import { cancelQuickPick, commitQuickPick, openQuickPick, updateQuickPick } from '../src/renderer/src/widgets/chrome/quick-pick'

const items = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B', picked: true }
]

describe('quick pick', () => {
  it('выбор вызывает onPick и не вызывает onCancel', () => {
    const onPick = vi.fn()
    const onCancel = vi.fn()
    openQuickPick({ items, onPick, onCancel })
    commitQuickPick(items[0])
    expect(onPick).toHaveBeenCalledWith(items[0])
    expect(onCancel).not.toHaveBeenCalled()
    expect(cancelQuickPick()).toBe(false)
  })

  it('закрытие без выбора вызывает onCancel один раз', () => {
    const onPick = vi.fn()
    const onCancel = vi.fn()
    openQuickPick({ items, onPick, onCancel })
    expect(cancelQuickPick()).toBe(true)
    expect(cancelQuickPick()).toBe(false)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onPick).not.toHaveBeenCalled()
  })

  it('новый режим отменяет предыдущий', () => {
    const first = vi.fn()
    openQuickPick({ items, onPick: vi.fn(), onCancel: first })
    openQuickPick({ items, onPick: vi.fn() })
    expect(first).toHaveBeenCalledTimes(1)
    cancelQuickPick()
  })

  it('stay: выбор не закрывает режим, updateQuickPick меняет список', () => {
    const onPick = vi.fn()
    const onCancel = vi.fn()
    openQuickPick({ id: 'layout', items, stay: true, onPick, onCancel })
    commitQuickPick(items[0])
    expect(onPick).toHaveBeenCalledTimes(1)
    updateQuickPick('other', [])
    updateQuickPick('layout', [{ id: 'a', label: 'A', picked: true }])
    commitQuickPick(items[1])
    expect(onPick).toHaveBeenCalledTimes(2)
    expect(cancelQuickPick()).toBe(true)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})

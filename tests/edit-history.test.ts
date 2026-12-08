import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, canRedoHistory, canUndoHistory, newHistory, recordEdit, recordRedo, recordUndo, syncHistory } from '../src/renderer/src/shared/lib/edit-history'

describe('edit history', () => {
  it('has nothing to undo or redo in a fresh field', () => {
    const history = newHistory('abc')
    expect(canUndoHistory(history)).toBe(false)
    expect(canRedoHistory(history)).toBe(false)
  })

  it('enables undo after typing and redo after undo', () => {
    let history = newHistory('')
    for (const value of ['a', 'ab', 'abc']) history = recordEdit(history, value)
    expect(canUndoHistory(history)).toBe(true)
    expect(canRedoHistory(history)).toBe(false)
    // браузер сгруппировал набор: одна отмена возвращает пустое значение
    history = recordUndo(history, '')
    expect(canUndoHistory(history)).toBe(false)
    expect(canRedoHistory(history)).toBe(true)
    history = recordRedo(history, 'abc')
    expect(canUndoHistory(history)).toBe(true)
    expect(canRedoHistory(history)).toBe(false)
  })

  it('drops redo after a new edit', () => {
    let history = recordEdit(recordEdit(newHistory(''), 'a'), 'ab')
    history = recordUndo(history, 'a')
    expect(canRedoHistory(history)).toBe(true)
    history = recordEdit(history, 'ax')
    expect(canRedoHistory(history)).toBe(false)
    expect(canUndoHistory(history)).toBe(true)
  })

  it('resets when the value was changed by a script', () => {
    const typed = recordEdit(newHistory(''), 'hello')
    expect(canUndoHistory(typed)).toBe(true)
    const reset = syncHistory(typed, 'another track')
    expect(canUndoHistory(reset)).toBe(false)
    expect(canRedoHistory(reset)).toBe(false)
    expect(syncHistory(typed, 'hello')).toBe(typed)
  })

  it('ignores an edit that did not change the value', () => {
    const history = newHistory('same')
    expect(recordEdit(history, 'same')).toBe(history)
  })

  it('keeps the history bounded', () => {
    let history = newHistory('')
    for (let index = 1; index <= HISTORY_LIMIT + 50; index += 1) history = recordEdit(history, String(index))
    expect(history.states.length).toBe(HISTORY_LIMIT)
    expect(history.at).toBe(HISTORY_LIMIT - 1)
    expect(canUndoHistory(history)).toBe(true)
  })
})

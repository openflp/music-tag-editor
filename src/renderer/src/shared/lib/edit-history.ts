// Учёт отката у одного поля: список состояний значения и указатель на текущее.
// Стек отката Chromium общий на весь фрейм, поэтому document.queryCommandEnabled('undo') после перехода в другое поле
// врёт («вернуть» горит, хотя в этом поле ничего не менялось). Здесь история своя у каждого поля.
// Группировка набора текста в браузере (одна отмена на слово) не мешает: после undo/redo указатель ставится на то
// состояние, которое реально получилось, поэтому «есть ли что откатывать» остаётся точным.

export interface EditHistory {
  states: string[]
  at: number
}

export const HISTORY_LIMIT = 200

export function newHistory(value: string): EditHistory {
  return { states: [value], at: 0 }
}

/** Значение поля изменил не пользователь (скрипт, смена трека): история браузера для него сброшена, наша тоже. */
export function syncHistory(history: EditHistory, value: string): EditHistory {
  return history.states[history.at] === value ? history : newHistory(value)
}

/** Обычная правка (ввод, вставка, удаление): всё, что было «вперёд», уходит. */
export function recordEdit(history: EditHistory, value: string): EditHistory {
  if (history.states[history.at] === value) return history
  const states = [...history.states.slice(0, history.at + 1), value]
  const cut = Math.max(0, states.length - HISTORY_LIMIT)
  return { states: cut ? states.slice(cut) : states, at: states.length - cut - 1 }
}

/** Браузер откатил правку: указатель встаёт на ближайшее прежнее состояние с таким значением. */
export function recordUndo(history: EditHistory, value: string): EditHistory {
  for (let index = history.at - 1; index >= 0; index -= 1) {
    if (history.states[index] === value) return { states: history.states, at: index }
  }
  return { states: history.states, at: Math.max(0, history.at - 1) }
}

export function recordRedo(history: EditHistory, value: string): EditHistory {
  for (let index = history.at + 1; index < history.states.length; index += 1) {
    if (history.states[index] === value) return { states: history.states, at: index }
  }
  return { states: history.states, at: Math.min(history.states.length - 1, history.at + 1) }
}

export const canUndoHistory = (history: EditHistory): boolean => history.at > 0
export const canRedoHistory = (history: EditHistory): boolean => history.at < history.states.length - 1

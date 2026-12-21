import { useSyncExternalStore } from 'react'

// Вид списка файлов: дерево папок или плоский список. Переключатель стоит в titlebar, список читает то же значение.
// Выбор запоминается между запусками.
export type SideView = 'tree' | 'list'

const VIEW_KEY = 'sidebar.view'

function read(): SideView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tree'
  } catch {
    return 'tree'
  }
}

let current: SideView = read()
const listeners = new Set<() => void>()

export function setSideView(next: SideView): void {
  if (next === current) return
  current = next
  try {
    localStorage.setItem(VIEW_KEY, next)
  } catch {
    /* хранилище недоступно: вид живёт до перезапуска */
  }
  for (const listener of listeners) listener()
}

export function getSideView(): SideView {
  return current
}

export function subscribeSideView(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSideView(): SideView {
  return useSyncExternalStore(subscribeSideView, () => current)
}

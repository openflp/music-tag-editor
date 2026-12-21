import { useSyncExternalStore } from 'react'

let on = false
let started = false
const listeners = new Set<() => void>()

function set(next: boolean): void {
  if (next === on) return
  on = next
  listeners.forEach((listener) => listener())
}

/** Ленивая подписка на состояние полноэкранного режима окна (его меняет главный процесс). */
function start(): void {
  if (started) return
  started = true
  const api = window.musicTagEditor
  if (!api) return
  void api.isFullScreen().then(set).catch(() => undefined)
  api.onFullScreen(set)
}

/** Подписка вне React: слушатель вызывается после смены состояния (isFullScreen() уже новое). Возвращает отписку. */
export function subscribeFullScreen(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function isFullScreen(): boolean {
  return on
}

export function toggleFullScreen(): void {
  void window.musicTagEditor?.setFullScreen(!on).then(set).catch(() => undefined)
}

export function useFullScreen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      start()
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => on,
    () => false
  )
}

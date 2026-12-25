import type { WriteState } from '@shared/types'

export interface WriteControl {
  state(): WriteState
  set(next: WriteState): void
  subscribe(listener: (state: WriteState) => void): () => void
  /** Вызывается перед каждым файлом: ждёт, пока идёт пауза. false — запись отменена. */
  gate(onWait?: () => void): Promise<boolean>
}

export function createWriteControl(initial: WriteState = 'run'): WriteControl {
  let state = initial
  const listeners = new Set<(state: WriteState) => void>()
  const subscribe = (listener: (state: WriteState) => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  return {
    state: () => state,
    set(next) {
      // отмена окончательна
      if (state === 'stop' || state === next) return
      state = next
      for (const listener of [...listeners]) listener(next)
    },
    subscribe,
    async gate(onWait) {
      // ход циклу событий: иначе сообщение о паузе не дойдёт между файлами
      await new Promise((resolve) => setImmediate(resolve))
      if (state === 'pause') {
        onWait?.()
        await new Promise<void>((resolve) => {
          const stop = subscribe((next) => {
            if (next === 'pause') return
            stop()
            resolve()
          })
        })
      }
      return state !== 'stop'
    }
  }
}

import { useEffect, useState } from 'react'
import type { UpdateState } from '@shared/update'

/** Состояние скачивания обновления из главного процесса. */
export function useUpdateState(): UpdateState {
  const [state, setState] = useState<UpdateState>({ status: 'unsupported' })
  useEffect(() => {
    const api = window.musicTagEditor
    if (!api?.onUpdateState) return
    let live = false
    let alive = true
    const stop = api.onUpdateState((next) => {
      live = true
      setState(next)
    })
    // ответ на запрос не должен затереть более свежее событие
    void api.getUpdateState().then((now) => {
      if (alive && !live) setState(now)
    }).catch(() => undefined)
    return () => {
      alive = false
      stop()
    }
  }, [])
  return state
}

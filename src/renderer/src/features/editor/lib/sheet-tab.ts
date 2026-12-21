import { useCallback, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { SheetTab } from '@shared/types'

/**
 * Активная вкладка редактора. Вкладки стоят в шапке (TrackHeader), а их содержимое — в MetadataForm,
 * поэтому состояние живёт вне компонентов. Сеттер принимает значение или функцию, как setState.
 */
export const SHEET_TABS = ['main', 'detail', 'file'] as const satisfies readonly SheetTab[]

let current: SheetTab = 'main'
const listeners = new Set<() => void>()

function set(next: SheetTab): void {
  if (next === current) return
  current = next
  for (const listener of listeners) listener()
}

export function useSheetTab(): [SheetTab, Dispatch<SetStateAction<SheetTab>>] {
  const tab = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => current,
    () => 'main' as SheetTab
  )
  const setTab = useCallback<Dispatch<SetStateAction<SheetTab>>>((value) => {
    set(typeof value === 'function' ? value(current) : value)
  }, [])
  return [tab, setTab]
}

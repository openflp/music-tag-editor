// Состояние записи: хук useSaveState и «ожидание» окна записи (пока строится предпросмотр).
import { useCallback, useSyncExternalStore } from 'react'
import { dirtyCount, useEditor } from '@/features/editor/model/store'
import { spreadEdits } from '@/features/editor/model/scope'
import { getPrefs } from '@/features/settings/prefs'

export function useSaveState() {
  const saving = useEditor((state) => state.saving)
  const progress = useEditor((state) => state.progress)
  const writeErrors = useEditor((state) => state.writeErrors)
  return { saving, progress, writeErrors }
}

// Окно записи открывается сразу по клику, а превью строится уже после первой отрисовки:
// пока requestSave считает список кусками, в окне крутится спиннер, а готовые файлы уже показываются (как в сайдбаре). Диалог открывается и по прогрессу в сторе,
// поэтому вызов requestSave напрямую (горячая клавиша, меню) тоже показывает окно; useStartSave лишь открывает его раньше.
let pendingSave = false

let cancelledSave = false

/** Окно закрыли, пока строился предпросмотр: когда подсчёт закончится, окно заново открывать не нужно. */
export function cancelPendingSave(): void {
  cancelledSave = true
}

const pendingListeners = new Set<() => void>()

export function setPendingSave(value: boolean) {
  if (pendingSave === value) return
  pendingSave = value
  pendingListeners.forEach((listener) => listener())
}

export function usePendingSave() {
  return useSyncExternalStore(
    (listener) => {
      pendingListeners.add(listener)
      return () => pendingListeners.delete(listener)
    },
    () => pendingSave
  )
}

export function useStartSave() {
  const requestSave = useEditor((state) => state.requestSave)
  const dismissSave = useEditor((state) => state.dismissSave)
  return useCallback((scope?: unknown) => {
    // обработчик клика передаёт событие: областью считается только строка
    const only = scope === 'current' || scope === 'all' ? scope : undefined
    if (pendingSave) return
    // Превью показывается только когда изменено больше одного файла и включено подтверждение записи
    // (то же условие в requestSave). Иначе окно со спиннером открывалось бы и сразу закрывалось.
    const state = useEditor.getState()
    // «Для всех» считается по тому, что получится после переноса правок: с одним файлом окно не нужно.
    const single = only === 'current' ? state.selected.length <= 1 : dirtyCount(only === 'all' ? { ...state, ...spreadEdits(state) } : state) <= 1
    if (single || !getPrefs().confirmWrite) {
      requestSave(only)
      return
    }
    cancelledSave = false
    setPendingSave(true)
    // два кадра: окно и полоса успевают отрисоваться до подсчёта
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        void Promise.resolve()
          .then(() => requestSave(only))
          .catch(() => undefined)
          .finally(() => {
            setPendingSave(false)
            if (cancelledSave) dismissSave()
            cancelledSave = false
          })
      })
    )
  }, [requestSave, dismissSave])
}

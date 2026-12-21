import { useSyncExternalStore, type ReactNode } from 'react'

/**
 * Режим выбора в командной палитре (аналог Quick Pick в VS Code).
 * Любая часть интерфейса вызывает openQuickPick(...): палитра открывается (если закрыта) и показывает
 * список вариантов вместо файлов и команд. Предназначен и для настройки layout: onActive даёт
 * предпросмотр при перемещении по списку, onCancel возвращает прежнее состояние.
 */
export type QuickPickItem = {
  id: string
  label: string
  /** Серый пояснительный текст рядом с названием. */
  description?: string
  icon?: ReactNode
  /** Сочетание клавиш в формате ShortcutKeys, например «Ctrl+1». */
  shortcut?: string
  /** Текущее значение: ставится галочка, и на нём стоит курсор при открытии. */
  picked?: boolean
}

export type QuickPickConfig = {
  /** Заголовок над списком. Без него и без back строка заголовка не показывается. */
  title?: string
  /** Подсказка в строке поиска. */
  placeholder?: string
  items: readonly QuickPickItem[]
  /** Вариант выбран (Enter или клик). Палитра закрывается после вызова. */
  onPick: (item: QuickPickItem) => void
  /** Курсор встал на вариант (стрелки, наведение, открытие): для предпросмотра. */
  onActive?: (item: QuickPickItem) => void
  /** Режим закрыт без выбора (Esc, клик мимо, «Назад»): отменить предпросмотр. */
  onCancel?: () => void
  /** Показать «Назад» (Backspace в пустой строке): возврат к списку команд. */
  back?: boolean
  /** Метка режима: по ней updateQuickPick находит открытый список. */
  id?: string
  /** Выбор не закрывает палитру (переключатели, как «Customize Layout» в VS Code). Список обновляет updateQuickPick. */
  stay?: boolean
}

/** Открытый режим: serial меняется только при открытии, обновление списка его не трогает. */
export type QuickPickSession = QuickPickConfig & { readonly serial: number }

type Listener = () => void

let current: QuickPickSession | null = null
let serial = 0
const listeners = new Set<Listener>()

function emit(): void {
  for (const listener of listeners) listener()
}

export function openQuickPick(config: QuickPickConfig): void {
  const previous = current
  serial += 1
  current = { ...config, serial }
  previous?.onCancel?.()
  emit()
}

/** Закрывает режим без выбора. Возвращает true, если он был открыт. */
export function cancelQuickPick(): boolean {
  const session = current
  if (!session) return false
  current = null
  session.onCancel?.()
  emit()
  return true
}

/** Заменяет варианты у открытого режима с таким id (например, после переключения значения). */
export function updateQuickPick(id: string, items: readonly QuickPickItem[]): void {
  if (!current || current.id !== id) return
  current = { ...current, items }
  emit()
}

/** Завершает режим выбором: onCancel не вызывается. Режим с stay остаётся открытым. */
export function commitQuickPick(item: QuickPickItem): void {
  const session = current
  if (!session) return
  if (!session.stay) {
    current = null
    emit()
  }
  session.onPick(item)
}

export function useQuickPick(): QuickPickSession | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => current,
    () => null
  )
}

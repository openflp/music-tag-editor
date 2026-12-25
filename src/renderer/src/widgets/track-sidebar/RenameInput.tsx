// Переименование прямо в строке, как в VS Code: Enter или потеря фокуса применяют, Escape отменяет.
import { useEffect, useRef } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'

/** Меню строки при закрытии не должно забирать фокус у поля имени: пока меню было открыто, оно поле не пускало. */
export function focusRenameInput(event: Event): void {
  if (!useEditor.getState().renaming) return
  event.preventDefault()
  document.querySelector<HTMLInputElement>('.rename-input')?.focus()
}

export function RenameInput({ kind, path, name }: { kind: 'track' | 'folder'; path: string; name: string }) {
  const { pack } = useI18n()
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)

  useEffect(() => {
    const input = ref.current
    if (!input) return
    input.focus()
    const dot = name.lastIndexOf('.')
    // расширение файла не выделяется
    input.setSelectionRange(0, kind === 'track' && dot > 0 ? dot : name.length)
  }, [])

  const finish = (apply: boolean) => {
    if (done.current) return
    done.current = true
    const value = ref.current?.value ?? name
    const state = useEditor.getState()
    state.setRenaming(null)
    if (apply && value !== name) void state.renamePath(kind, path, value)
  }

  return (
    <input
      ref={ref}
      className="rename-input"
      defaultValue={name}
      aria-label={pack.rename}
      spellCheck={false}
      onBlur={() => finish(true)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') finish(true)
        else if (event.key === 'Escape') finish(false)
      }}
    />
  )
}

// Ошибки записи в toast: разворачиваются, копируются, текст переносится по строкам.
import { useEffect, useState } from 'react'
import { baseName } from '@/entities/track/lib'
import { useEditor } from '@/features/editor/model/store'
import { toast } from '@/components/ui/toast'
import { useCopied } from '@/shared/ui/copy-swap'
import { Button } from '@/components/ui/button'
import { tr, useI18n } from '@/shared/i18n'

const ID = 'write-errors'

function Body() {
  const { pack } = useI18n()
  const errors = useEditor((state) => state.writeErrors)
  const saving = useEditor((state) => state.saving)
  const saveCopy = useEditor((state) => state.saveCopy)
  const notify = useEditor((state) => state.notify)
  const [expanded, setExpanded] = useState(false)
  const [copied, flash] = useCopied()
  const title = errors.length === 1 ? pack.writeOneFail : pack.writeManyFail(errors.length)

  const copyErrors = () => {
    const text = errors.map((item) => `${baseName(item.path)} — ${tr(item.error)}`).join('\n')
    void navigator.clipboard.writeText(text).then(flash).catch(() => notify({ kind: 'err', text: 'Не удалось скопировать ошибку' }))
  }

  return (
    <div className="write-errors">
      <b className="write-errors-title">{title}</b>
      {expanded && (
        <ul>
          {errors.map((item) => (
            <li key={item.path}>
              <span>
                {baseName(item.path)} — {tr(item.error)}
              </span>
              {item.code === 'locked' || item.code === 'readonly' ? (
                <button type="button" className="btn" onClick={() => void saveCopy(item.path)} disabled={saving}>
                  {pack.copy}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <div className="toast-actions">
        <Button variant="outline" size="sm" onClick={copyErrors}>
          {copied ? pack.copied : pack.copyError}
        </Button>
        <Button variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? pack.collapseErrors : pack.showErrors}
        </Button>
      </div>
    </div>
  )
}

export function useWriteErrorsToast(): void {
  const errors = useEditor((state) => state.writeErrors)
  useEffect(() => {
    if (errors.length) toast.add({ id: ID, timeout: 0, priority: 'high', data: { render: () => <Body /> } })
    else toast.close(ID)
    // новый toast только для нового набора ошибок: закрытый пользователем не возвращается сам
  }, [errors.length > 0])
}

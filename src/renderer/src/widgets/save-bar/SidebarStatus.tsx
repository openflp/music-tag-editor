// Ошибки записи под списком файлов. Ход записи показывает WriteOverlay.
import { CopySwapIcons, useCopied } from '@/shared/ui/copy-swap'
import { useEffect, useRef, useState } from 'react'
import { baseName } from '@/entities/track/lib'
import { useEditor } from '@/features/editor/model/store'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { ChevronDownIcon, CloseIcon } from '@/shared/ui/icons'
import { tr, useI18n } from '@/shared/i18n'
import { ErrorScroll } from './ErrorScroll'
import { useSaveState } from './save-state'

export function SidebarStatus() {
  const { pack } = useI18n()
  const { writeErrors, saving } = useSaveState()
  const saveCopy = useEditor((state) => state.saveCopy)
  const notify = useEditor((state) => state.notify)
  const [expanded, setExpanded] = useState(false)
  const [closed, setClosed] = useState<string | null>(null)
  const [copied, flash] = useCopied()
  const session = writeErrors.map((item) => `${item.path}\0${item.code ?? ''}\0${item.error}`).join('\n')
  const open = writeErrors.length > 0 && closed !== session
  // пока панель уезжает, в ней остаются прежние ошибки
  const last = useRef(writeErrors)
  if (writeErrors.length) last.current = writeErrors
  const errors = last.current
  const title = errors.length === 1 ? pack.writeOneFail : pack.writeManyFail(errors.length)

  useEffect(() => {
    if (!writeErrors.length) {
      setClosed(null)
      setExpanded(false)
    }
  }, [writeErrors.length])

  const copyErrors = () => {
    const text = errors.map((item) => `${baseName(item.path)} — ${item.error}`).join('\n')
    if (!text) return
    void navigator.clipboard.writeText(text).then(() => {
      flash()
    }).catch(() => notify({ kind: 'err', text: 'Не удалось скопировать ошибку' }))
  }

  return (
    <div
      className={open ? `side-status on err${expanded ? ' expanded' : ''}` : 'side-status err'}
      role="status"
      aria-live="polite"
      aria-hidden={open ? undefined : true}
      inert={open ? undefined : true}
    >
      <div className="side-status-row">
        <FadeText>{title}</FadeText>
        <div className="side-status-actions">
          {errors.length ? (
            <button
              type="button"
              className={copied ? 'icon-btn copy-swap copied' : 'icon-btn copy-swap'}
              aria-label={copied ? pack.copied : pack.copyError}
              onClick={copyErrors}
            >
              <CopySwapIcons />
            </button>
          ) : null}
          {errors.length ? (
            <Hint label={expanded ? pack.collapseErrors : pack.showErrors}>
              <button
                type="button"
                className={expanded ? 'icon-btn side-status-toggle on' : 'icon-btn side-status-toggle'}
                aria-label={expanded ? pack.collapseErrors : pack.showErrors}
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                <ChevronDownIcon />
              </button>
            </Hint>
          ) : null}
          <Hint label={pack.close} align="end">
            <button type="button" className="icon-btn x-round" aria-label={pack.close} onClick={() => setClosed(session)}>
              <CloseIcon />
            </button>
          </Hint>
        </div>
      </div>
      {errors.length ? (
        <div className="side-status-panel">
          <div>
            <ErrorScroll watch={errors.length}>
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
            </ErrorScroll>
          </div>
        </div>
      ) : null}
    </div>
  )
}

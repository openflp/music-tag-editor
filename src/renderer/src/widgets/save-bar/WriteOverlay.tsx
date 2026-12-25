// Экран записи тегов: оверлей как при перетаскивании, в центре прогресс, счётчик, пауза и отмена.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEditor } from '@/features/editor/model/store'
import { DownloadIcon } from '@/shared/ui/icons'
import { tr, useI18n } from '@/shared/i18n'
import { baseName } from '@/entities/track/lib'
import { useSaveState } from './save-state'

// Быстрая запись не должна мигать на весь экран: окно появляется не сразу, а появившись, остаётся хотя бы на MIN_SHOWN_MS.
const SHOW_DELAY_MS = 500
const MIN_SHOWN_MS = 600

export function WriteOverlay() {
  const { pack } = useI18n()
  const { saving, progress } = useSaveState()
  const writeState = useEditor((state) => state.writeState)
  const setWriteState = useEditor((state) => state.setWriteState)
  const failures = useEditor((state) => state.liveFailures)
  // диалог «идёт запись, закрыть?» должен быть виден
  const closeAsk = useEditor((state) => state.closeAsk)
  const [open, setOpen] = useState(false)
  const openedAt = useRef(0)
  const toggleRef = useRef<HTMLButtonElement>(null)
  // пока оверлей гаснет, показываем последние значения
  const last = useRef({ current: 0, total: 0 })
  if (saving && progress) last.current = progress

  // для одного файла окно не показывается
  const many = saving && (progress?.total ?? 0) > 1

  useEffect(() => {
    if (many === open) return
    const wait = many ? SHOW_DELAY_MS : Math.max(0, openedAt.current + MIN_SHOWN_MS - Date.now())
    const timer = window.setTimeout(() => {
      if (many) openedAt.current = Date.now()
      setOpen(many)
    }, wait)
    return () => window.clearTimeout(timer)
  }, [many, open])

  const shown = open && !closeAsk

  useEffect(() => {
    const root = document.getElementById('root')
    if (!shown || !root) return
    root.inert = true
    toggleRef.current?.focus()
    return () => {
      root.inert = false
    }
  }, [shown])

  const { current, total } = last.current
  const paused = writeState === 'pause'
  const stopping = writeState === 'stop'
  // запись уже закончилась, а окно ещё досиживает минимальное время
  const finished = !saving
  // current — номер файла, который пишется сейчас
  const written = finished && !stopping ? total : Math.max(0, current - 1)
  const ratio = total > 0 ? written / total : 0

  return createPortal(
    <div className={shown ? 'drag-overlay write-overlay on' : 'drag-overlay write-overlay'} role="dialog" aria-modal="true" aria-label={pack.writeProgress} inert={!shown}>
      <div className="drag-card">
        <DownloadIcon />
        <strong aria-live="polite">{stopping ? pack.writeStopping : finished ? pack.done : paused ? pack.writePaused : pack.saving}</strong>
        <span>{current > 0 ? pack.writing(current, total) : `${total}`}</span>
        <div className="write-progress" role="progressbar" aria-label={pack.writeProgress} aria-valuemin={0} aria-valuemax={total} aria-valuenow={written}>
          <div style={{ width: `${ratio * 100}%` }} />
        </div>
        {failures.length > 0 && (
          <div className="write-failures" role="alert">
            <b>{failures.length === 1 ? pack.writeOneFail : pack.writeManyFail(failures.length)}</b>
            <ul>
              {failures.map((item) => (
                <li key={item.path}>
                  {baseName(item.path)} — {tr(item.error)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="write-actions">
          <button ref={toggleRef} type="button" className="btn primary" disabled={stopping || finished} onClick={() => setWriteState(paused ? 'run' : 'pause')}>
            {paused ? pack.writeResume : pack.writePause}
          </button>
          <button type="button" className="btn" disabled={stopping || finished} onClick={() => setWriteState('stop')}>
            {pack.writeCancel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

// Оверлей при перетаскивании файлов в окно.
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { UploadIcon } from '@/shared/ui/icons'
import { fileWord, useI18n } from '@/shared/i18n'
import type { DropMode } from '@/features/editor/lib/drop'

export function DragOverlay({ mode, count }: { mode: DropMode | null; count: number }) {
  const { pack } = useI18n()
  // Последний показанный режим держим, пока оверлей гаснет: иначе текст успевает смениться на «файлы».
  const last = useRef<{ mode: DropMode; count: number }>({ mode: 'library', count: 0 })
  if (mode) last.current = { mode, count }
  const shown = last.current
  const title =
    shown.mode === 'cover' ? pack.dropCover : shown.mode === 'comment' ? pack.dropComment : shown.mode === 'lyrics' ? pack.dropLyrics : pack.dropRelease
  const detail =
    shown.mode === 'cover' || shown.mode === 'comment' || shown.mode === 'lyrics'
      ? ''
      : shown.count > 0
        ? `${shown.count} ${fileWord(shown.count, pack)}`
        : pack.filesOrFolder
  // В body, а не внутри .shell: у .shell стоит container-type: size, и position: fixed внутри него
  // считается от самой оболочки. Из body оверлей накрывает всё окно, включая titlebar.
  const shownClass = mode ? 'on' : undefined
  return createPortal(
    <>
      <div className={shownClass ? 'drag-overlay on' : 'drag-overlay'} aria-hidden="true">
        <div className="drag-card">
          <UploadIcon />
          <strong>{title}</strong>
          {detail ? <span>{detail}</span> : null}
        </div>
      </div>
      <div className={shownClass ? 'drag-catch on' : 'drag-catch'} />
    </>,
    document.body
  )
}

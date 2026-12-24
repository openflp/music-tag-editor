// Оверлей при перетаскивании файлов в окно.
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { LyricsIcon, NotesIcon, UploadIcon } from '@/shared/ui/icons'
import { fileWord, useI18n } from '@/shared/i18n'
import type { DropMode } from '@/features/editor/lib/drop'

export function DragOverlay({ mode, count }: { mode: DropMode | null; count: number }) {
  const { pack } = useI18n()
  // Последний показанный режим держим, пока оверлей гаснет: иначе текст успевает смениться на «файлы».
  const last = useRef<{ mode: DropMode; count: number }>({ mode: 'library', count: 0 })
  if (mode) last.current = { mode, count }
  const shown = last.current
  const title =
    shown.mode === 'cover' ? pack.dropCover : shown.mode === 'pack' ? pack.dropPack : pack.dropRelease
  const detail =
    shown.mode === 'cover' || shown.mode === 'pack'
      ? ''
      : shown.count > 0
        ? `${shown.count} ${fileWord(shown.count, pack)}`
        : pack.filesOrFolder
  // Текстовый файл: две зоны, по половине окна. Подсвечена та, над которой курсор (textDropField).
  const split = shown.mode === 'comment' || shown.mode === 'lyrics'
  const zones = [
    { mode: 'comment', title: pack.dropComment, Icon: NotesIcon },
    { mode: 'lyrics', title: pack.dropLyrics, Icon: LyricsIcon }
  ] as const
  // Для JSON своя плитка: видно, что файл не попадёт в список треков.
  const Icon = shown.mode === 'pack' ? NotesIcon : UploadIcon
  // В body, а не внутри .shell: у .shell стоит container-type: size, и position: fixed внутри него
  // считается от самой оболочки. Из body оверлей накрывает всё окно, включая titlebar.
  const shownClass = mode ? 'on' : undefined
  return createPortal(
    <>
      <div className={['drag-overlay', split ? 'split' : '', shownClass ?? ''].filter(Boolean).join(' ')} aria-hidden="true">
        {split ? (
          zones.map((zone) => (
            <div key={zone.mode} className={shown.mode === zone.mode ? 'drag-zone active' : 'drag-zone'}>
              <div className="drag-card">
                <zone.Icon />
                <strong>{zone.title}</strong>
              </div>
            </div>
          ))
        ) : (
          <div className="drag-card">
            <Icon />
            <strong>{title}</strong>
            {detail ? <span>{detail}</span> : null}
          </div>
        )}
      </div>
      <div className={shownClass ? 'drag-catch on' : 'drag-catch'} />
    </>,
    document.body
  )
}

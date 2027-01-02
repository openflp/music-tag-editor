// Пустое состояние редактора (нет открытых файлов).
// Кнопок «Открыть файлы / папку» и подписи «Перетащите…» здесь нет: открытие — кнопка «Новый» в sidebar,
// перетаскивание работает на всём окне (DragOverlay). По центру — недавние папки; если их нет, только знак приложения.
// Пока читается выбранное, вместо них — только индикатор загрузки.
import { useI18n } from '@/shared/i18n'
import { useRecentFiles, useRecentFolders } from '@/features/editor/lib/recent-folders'
import { RecentFolders } from './recent-folders'

export function EmptyStage({
  loading = false,
  onOpenRecent
}: {
  /** читаются выбранные папки или файлы */
  loading?: boolean
  onOpenRecent: (path: string) => void
}) {
  const { pack } = useI18n()
  const hasFolders = useRecentFolders().length > 0
  const hasFiles = useRecentFiles().length > 0
  const hasRecent = hasFolders || hasFiles
  if (loading) {
    return (
      <div className="empty-stage">
        <span className="empty-spinner" role="status" aria-label={pack.reading} />
      </div>
    )
  }
  return (
    <div className="empty-stage">
      {/* Знак лежит поверх по центру и не влияет на раскладку: список недавних остаётся ровно по центру,
          а при удалении последней папки знак проявляется, пока список сворачивается. */}
      <div className="empty-mark" data-on={hasRecent ? undefined : ''} aria-hidden="true">
        <img className="mark-dark" alt="" draggable={false} src={`${import.meta.env.BASE_URL}icon-mono.png`} />
        <img className="mark-light" alt="" draggable={false} src={`${import.meta.env.BASE_URL}icon-mono-light.png`} />
      </div>
      <RecentFolders onOpen={onOpenRecent} />
    </div>
  )
}

// Пустое состояние редактора (нет открытых файлов).
// Кнопок «Открыть файлы / папку» и подписи «Перетащите…» здесь нет: открытие — кнопка «Новый» в sidebar,
// перетаскивание работает на всём окне (DragOverlay). По центру — недавние папки; если их нет, только знак приложения.
import { useRecentFolders } from '@/features/editor/lib/recent-folders'
import { RecentFolders } from './recent-folders'

export function EmptyStage({
  leaving = false,
  onOpenRecent
}: {
  /** идёт переход в редактор: окно гаснет и не принимает нажатий */
  leaving?: boolean
  onOpenRecent: (path: string) => void
}) {
  const hasRecent = useRecentFolders().length > 0
  return (
    <div className={leaving ? 'empty-stage is-leaving' : 'empty-stage'} aria-hidden={leaving || undefined}>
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

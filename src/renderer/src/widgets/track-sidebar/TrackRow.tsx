// Строка файла в списке и дереве.
import { memo, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react'
import { CoverImg } from '@/entities/track/cover-thumb'
import { baseName, formatBadge } from '@/entities/track/lib'
import { RenameInput } from './RenameInput'
import { editorPlan, type TrackVm } from '@/features/editor/model/store'
import { FadeText } from '@/shared/ui/fade-text'
import { CoverIcon } from '@/shared/ui/icons'
import { shownTrackArtist, shownTrackTitle } from '@shared/plan'
import { tr, useI18n } from '@/shared/i18n'
import { MAX_INDENT, indentOf, isDirty } from './list-model'
import { planOf } from '@/features/editor/model/helpers'

type RowProps = {
  track: TrackVm
  plan: ReturnType<typeof editorPlan>
  active: boolean
  leaving: boolean
  entering: boolean
  tabIndex: number
  pos: number
  size: number
  /** Уровень в дереве; в плоском списке не задан. */
  level?: number
  showFormat: boolean
  depth: number
  onPick: (path: string, event: ReactMouseEvent) => void
  editing: boolean
  // колонка активной направляющей, которую рисует эта строка, или -1
  lit: number
}

// Переменные направляющих строки: --depth — сколько линий вложенности она рисует, --lit — номер подсвеченной линии.
export function guideStyle(depth: number, lit: number): CSSProperties {
  const style: Record<string, number> = { '--depth': Math.min(depth, MAX_INDENT) }
  if (lit >= 0) style['--lit'] = Math.min(lit, MAX_INDENT - 1)
  return style as CSSProperties
}

// Строка списка вынесена в memo: при скролле окно сдвигается на одну строку, и раньше
// перерисовывались все ~50 видимых строк (с FadeText, shownTrackTitle, trackDirty).
// Теперь — только вошедшие в окно.
export const TrackRow = memo(function TrackRow({ track, plan, active, leaving, entering, tabIndex, pos, size, level, showFormat, depth, lit, onPick, editing }: RowProps) {
  const { pack } = useI18n()
  const view = planOf(track)
  const title = shownTrackTitle(view, plan)
  const artist = shownTrackArtist(view, plan)
  const dirty = isDirty(track, plan)
  const cover = track.draftCover
  const motionClass = leaving ? 'track-out' : entering ? 'track-in' : ''
  return (
    <li
      className={motionClass ? `track-item ${motionClass}` : 'track-item'}
      style={guideStyle(depth, lit)}
      data-lit={lit >= 0 ? '' : undefined}
      role="presentation"
      data-selected={active ? 'true' : 'false'}
      aria-hidden={leaving ? true : undefined}
      inert={leaving ? true : undefined}
    >
      <div className="track-clip" style={{ paddingLeft: indentOf(depth) }}>
        {editing ? (
          <div className="track-row selected" data-path={track.path}>
            {cover ? (
              <CoverImg cover={cover} className="thumb" iconSize={16} />
            ) : (
              <span className="thumb" aria-hidden="true">
                <CoverIcon size={16} />
              </span>
            )}
            <RenameInput kind="track" path={track.path} name={baseName(track.path)} />
          </div>
        ) : (
        <button
          type="button"
          role={level ? 'treeitem' : 'option'}
          aria-level={level}
          data-row-id={track.path}
          aria-selected={active}
          aria-setsize={size}
          aria-posinset={pos}
          tabIndex={tabIndex}
          data-selected={active ? 'true' : 'false'}
          draggable
          data-path={track.path}
          className={`track-row${active ? ' selected' : ''}${track.missing ? ' missing' : ''}`}
          onClick={(event) => onPick(track.path, event)}
        >
          {cover ? (
            <CoverImg cover={cover} className="thumb" iconSize={16} />
          ) : (
            <span className="thumb" aria-hidden="true">
              <CoverIcon size={16} />
            </span>
          )}
          <span className="track-copy">
            <span className="track-title">
              <span className={dirty ? 'head-dirty on' : 'head-dirty'}>
                <span>
                  <span
                    className="dirty"
                    role={dirty ? 'img' : undefined}
                    aria-label={dirty ? pack.dirty : undefined}
                    aria-hidden={dirty ? undefined : true}
                  />
                </span>
              </span>
              <FadeText>{title}</FadeText>
            </span>
            <span className={track.error ? 'track-sub error' : 'track-sub'}>
              <FadeText>{track.missing ? tr('Нет на диске') : (track.error ? tr(track.error) : '') || artist || pack.noArtist}</FadeText>
            </span>
          </span>
          <span className={showFormat ? 'track-badge on' : 'track-badge'}>
            <span>
              <span className="badge">{formatBadge(track.format)}</span>
            </span>
          </span>
        </button>
        )}
      </div>
    </li>
  )
})

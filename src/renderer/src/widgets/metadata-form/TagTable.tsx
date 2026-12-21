import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { useEditor } from '@/features/editor/model/store'
import { ToolbarActions } from './toolbar-actions'
import { Collapse } from '@/shared/ui/collapse'
import { ChevronDownIcon, ChevronRightIcon, CopyIcon, GripIcon, RestoreIcon } from '@/shared/ui/icons'
import { CompositeField, IndexRow, NumberField } from './fields'
import { EXTRA_TAGS } from '@shared/extra-tags'
import type { TagField } from '@shared/types'
import { getLocale, useI18n } from '@/shared/i18n'

// Что не сохраняется в контейнере (проверено записью и повторным чтением через node-taglib-sharp)
const UNSUPPORTED: Record<string, string> = {
  '.mp3': 'performersRole',
  '.wav': 'performersRole',
  '.aac': 'titleSort performersSort albumSort performersRole',
  '.aif': 'titleSort performersSort albumSort albumArtistsSort composersSort performersRole',
  '.aiff': 'titleSort performersSort albumSort albumArtistsSort composersSort performersRole',
  '.wma': 'remixedBy publisher isrc initialKey composersSort performersRole musicBrainzReleaseArtistId amazonId'
}

export type TagRow =
  | { kind: 'text' | 'long'; field: TagField; label: string; value: string; mixed: boolean; getOptions?: () => { value: string; count: number }[]; history?: string[] }
  | { kind: 'number'; field: TagField; label: string; value: number | null; mixed: boolean }
  | { kind: 'index'; field: TagField; total: TagField; label: string; left: { value: number | null; mixed: boolean }; right: { value: number | null; mixed: boolean } }

export function extraRows(read: (field: TagField) => { value: string; mixed: boolean }): TagRow[] {
  const at = getLocale().startsWith('ru') ? 2 : 3
  return EXTRA_TAGS.map((item) => ({ kind: 'text', field: item[0], label: item[at], ...read(item[0]) }))
}

interface Props {
  cover: ReactNode
  rows: TagRow[]
  formats: string[]
  disabled: boolean
  onChange: (field: TagField, value: string | number | null) => void
}

const SECTIONS = [
  ['main', 'Основное', 'Main'],
  ['text', 'Комментарий и текст', 'Comment and lyrics'],
  ['extra', 'Дополнительно', 'Additional'],
  ['ids', 'MusicBrainz и ReplayGain', 'MusicBrainz and ReplayGain']
] as const

type SectionId = (typeof SECTIONS)[number][0]
const IDS: SectionId[] = SECTIONS.map((item) => item[0])
const ORDER_KEY = 'mte.tags.order'
const CLOSED_KEY = 'mte.tags.closed'
const DRAG_MIME = 'application/x-mte-tag-section'

function readIds(key: string): SectionId[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(raw) ? raw.filter((id): id is SectionId => IDS.includes(id as SectionId)) : []
  } catch {
    return []
  }
}

function readOrder(): SectionId[] {
  const saved = readIds(ORDER_KEY)
  return [...saved, ...IDS.filter((id) => !saved.includes(id))]
}

function store(key: string, value: SectionId[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage can be unavailable */
  }
}

function sectionOf(row: TagRow): (typeof SECTIONS)[number][0] {
  if (row.field === 'comment' || row.field === 'lyrics') return 'text'
  if (/^(musicBrainz|musicIp|amazon|replayGain)/.test(row.field)) return 'ids'
  return EXTRA_TAGS.some((item) => item[0] === row.field) ? 'extra' : 'main'
}

export function TagTable({ cover, rows, formats, disabled, onChange }: Props) {
  const [closed, setClosed] = useState(() => readIds(CLOSED_KEY))
  const [order, setOrder] = useState(readOrder)
  const [dragId, setDragId] = useState<SectionId | null>(null)
  const [overId, setOverId] = useState<SectionId | null>(null)
  const [settle, setSettle] = useState(0)
  const refocus = useRef<SectionId | null>(null)
  useEffect(() => store(ORDER_KEY, order), [order])
  useEffect(() => store(CLOSED_KEY, closed), [closed])
  useLayoutEffect(() => {
    if (!refocus.current) return
    document.querySelector<HTMLElement>(`[data-tag-grip="${refocus.current}"]`)?.focus()
    refocus.current = null
  }, [order])
  const place = (from: SectionId, to: SectionId) => {
    setOrder((current) => {
      const next = current.filter((id) => id !== from)
      next.splice(current.indexOf(to), 0, from)
      return next
    })
  }
  const endDrag = () => {
    setDragId(null)
    setOverId(null)
  }
  const { pack } = useI18n()
  const ru = getLocale().startsWith('ru')
  const notify = useEditor((state) => state.notify)
  const copyTags = () => {
    const lines = rows.flatMap((row) => {
      const value = row.kind === 'index' ? [row.left.value, row.right.value].filter((item) => item !== null).join('/') : String(row.value ?? '')
      return value ? [`${row.label}: ${value}`] : []
    })
    return navigator.clipboard
      .writeText(lines.join('\n'))
      .then(() => true)
      .catch(() => {
        notify({ kind: 'err', text: pack.copyFail })
        return false
      })
  }
  return (
    <div className="info-pane tag-table">
      <ToolbarActions
        actions={[
          { label: pack.copyAll, Icon: CopyIcon, hot: true, run: copyTags },
          { label: ru ? 'Развернуть все' : 'Expand all', Icon: ChevronDownIcon, run: () => setClosed([]) },
          { label: ru ? 'Свернуть все' : 'Collapse all', Icon: ChevronRightIcon, run: () => setClosed([...IDS]) },
          { label: ru ? 'Сбросить порядок секций' : 'Reset section order', Icon: RestoreIcon, run: () => setOrder([...IDS]) }
        ]}
      />
      <AxisScroll className="info-scroll" watch={`${rows.length}:${order.join()}:${closed.join()}:${settle}`} shade>
        {(ref) => (
          <div ref={ref} className="prop-table tag-grid">
        {order.map((id) => {
          const [, ruTitle, enTitle] = SECTIONS[IDS.indexOf(id)]
          const list = rows.filter((row) => sectionOf(row) === id)
          const showCover = id === 'main'
          if (!list.length && !showCover) return null
          const open = !closed.includes(id)
          return (
            <section
              key={id}
              className={['info-section', dragId === id ? 'dragging' : '', dragId && overId === id && dragId !== id ? (order.indexOf(dragId) > order.indexOf(id) ? 'over-before' : 'over-after') : ''].filter(Boolean).join(' ')}
              onDragOver={(event) => {
                if (!dragId || !event.dataTransfer.types.includes(DRAG_MIME)) return
                event.preventDefault()
                event.stopPropagation()
                event.dataTransfer.dropEffect = 'move'
                if (overId !== id) setOverId(id)
              }}
              onDrop={(event) => {
                if (!dragId || !event.dataTransfer.types.includes(DRAG_MIME)) return
                event.preventDefault()
                event.stopPropagation()
                place(dragId, id)
                endDrag()
              }}
            >
              <div className="info-section-head">
                <button type="button" className="info-section-toggle" aria-expanded={open} onClick={() => setClosed((now) => (now.includes(id) ? now.filter((item) => item !== id) : [...now, id]))}>
                  <ChevronRightIcon className={open ? 'info-chevron open' : 'info-chevron'} />
                  <span>{ru ? ruTitle : enTitle}</span>
                </button>
                <button
                  type="button"
                  className="info-grip"
                  data-tag-grip={id}
                  draggable
                  aria-label={pack.infoMoveSection}
                  onDragStart={(event) => {
                    event.stopPropagation()
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData(DRAG_MIME, id)
                    const host = event.currentTarget.closest('.info-section')
                    if (host) event.dataTransfer.setDragImage(host, 20, 16)
                    window.setTimeout(() => setDragId(id), 0)
                  }}
                  onDragEnd={endDrag}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                    event.preventDefault()
                    const next = order[order.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)]
                    if (!next) return
                    refocus.current = id
                    place(id, next)
                  }}
                >
                  <GripIcon />
                </button>
              </div>
              <Collapse open={open} innerClassName="info-section-body" onSettled={() => setSettle((value) => value + 1)}>
                {showCover ? cover : null}
                {list.map((row) => {
                  if (row.kind === 'index') {
                    return <IndexRow key={row.field} label={row.label} left={row.left} right={row.right} disabled={disabled} onLeft={(value) => onChange(row.field, value)} onRight={(value) => onChange(row.total, value)} />
                  }
                  if (row.kind === 'number') {
                    return <NumberField key={row.field} stepper label={row.label} value={row.value} mixed={row.mixed} disabled={disabled} onChange={(value) => onChange(row.field, value)} />
                  }
          const bad = formats.filter((format) => UNSUPPORTED[format]?.split(' ').includes(row.field))
          const off = formats.length > 0 && bad.length === formats.length
          return (
            <CompositeField
              key={row.field}
              label={bad.length ? `${row.label} *` : row.label}
              note={bad.length ? `${ru ? 'Не сохраняется в' : 'Not saved in'} ${bad.join(', ')}` : undefined}
              value={row.value}
              mixed={row.mixed}
              disabled={disabled || off}
              multiline={row.kind === 'long'}
              combo={Boolean(row.getOptions)}
              getOptions={row.getOptions}
              history={row.history}
              onChange={(value) => onChange(row.field, value)}
            />
          )
                })}
              </Collapse>
            </section>
          )
        })}
          </div>
        )}
      </AxisScroll>
    </div>
  )
}

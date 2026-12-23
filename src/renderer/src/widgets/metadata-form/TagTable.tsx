import type { ReactNode } from 'react'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { useEditor } from '@/features/editor/model/store'
import { ToolbarActions } from './toolbar-actions'
import { Section, useSections } from './sections'
import { ChevronDownIcon, ChevronRightIcon, CopyIcon, RestoreIcon } from '@/shared/ui/icons'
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
function sectionOf(row: TagRow): (typeof SECTIONS)[number][0] {
  if (row.field === 'comment' || row.field === 'lyrics') return 'text'
  if (/^(musicBrainz|musicIp|amazon|replayGain)/.test(row.field)) return 'ids'
  return EXTRA_TAGS.some((item) => item[0] === row.field) ? 'extra' : 'main'
}

export function TagTable({ cover, rows, formats, disabled, onChange }: Props) {
  const sections = useSections({ ids: IDS, name: 'tags' })
  const { order, closed, settle } = sections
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
          { label: pack.expandAll, Icon: ChevronDownIcon, run: sections.expandAll },
          { label: pack.collapseAll, Icon: ChevronRightIcon, run: sections.collapseAll },
          { label: pack.resetSectionOrder, Icon: RestoreIcon, run: sections.resetOrder }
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
          return (
            <Section key={id} id={id} title={ru ? ruTitle : enTitle} sections={sections}>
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
            </Section>
          )
        })}
          </div>
        )}
      </AxisScroll>
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CoverImg } from '@/entities/track/cover-thumb'
import { baseName, formatBadge, formatBitrate, formatBytes, formatDuration, formatRate } from '@/entities/track/lib'
import { editorPlan, useEditor, type TrackVm } from '@/features/editor/model/store'
import { tr, useI18n } from '@/shared/i18n'
import { CoverIcon } from '@/shared/ui/icons'
import { shownTrackArtist, shownTrackTitle } from '@shared/plan'

// Предпросмотр файла при наведении на строку списка. Не появляется сразу, чтобы не мешать: сначала пауза
// SHOW_MS. Если карточка только что была открыта, соседняя строка показывается быстрее (SWITCH_MS).
const SHOW_MS = 1000
const SWITCH_MS = 250
const GRACE_MS = 500
const GAP = 8
const EDGE = 8

interface Anchor {
  path: string
  row: DOMRect
  side: DOMRect
}

function toView(track: TrackVm) {
  return {
    path: track.path,
    error: track.error,
    original: track.original,
    draft: track.draft,
    originalCover: track.originalCover,
    draftCover: track.draftCover
  }
}

/** Путь целиком: переносить строку разрешено после каждого разделителя, а не посреди имени папки. */
function PathText({ value }: { value: string }) {
  const parts = value.split(/([\\/])/)
  return (
    <>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {part === '/' || part === '\\' ? <wbr /> : null}
        </span>
      ))}
    </>
  )
}

function folderOf(filePath: string): string {
  const cut = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return cut > 0 ? filePath.slice(0, cut) : ''
}

function Card({ track, plan, anchor }: { track: TrackVm; plan: ReturnType<typeof editorPlan>; anchor: Anchor }) {
  const { pack } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  const view = toView(track)
  const title = shownTrackTitle(view, plan)
  const artist = shownTrackArtist(view, plan)
  const tags = track.draft
  const tech = track.tech
  const cover = track.draftCover

  // Размер карточки известен только после отрисовки: ставим её справа от списка, а если там нет места,
  // слева от него или под строкой.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    let left = anchor.side.right + GAP
    if (left + width > vw - EDGE) {
      const before = anchor.side.left - GAP - width
      left = before >= EDGE ? before : Math.min(Math.max(EDGE, anchor.row.left), vw - width - EDGE)
    }
    const centered = anchor.row.top + anchor.row.height / 2 - height / 2
    const top = Math.min(Math.max(EDGE, centered), Math.max(EDGE, vh - height - EDGE))
    setPlace({ left, top })
  }, [anchor, track.path])

  const albumLine = [tags.album, tags.year ? String(tags.year) : ''].filter(Boolean).join(' · ')
  const facts = [
    formatBadge(track.format),
    formatDuration(tech.durationMs),
    formatBitrate(tech.bitrate),
    formatRate(tech.sampleRate),
    tech.size ? formatBytes(tech.size) : ''
  ].filter(Boolean)
  const folder = folderOf(track.path)

  return (
    <div
      ref={ref}
      className="track-preview"
      role="tooltip"
      style={place ? { left: place.left, top: place.top } : { left: 0, top: 0, visibility: 'hidden' }}
    >
      <div className="track-preview-head">
        {cover ? (
          <CoverImg cover={cover} className="track-preview-cover" iconSize={22} />
        ) : (
          <span className="track-preview-cover" aria-hidden="true">
            <CoverIcon size={22} />
          </span>
        )}
        <div className="track-preview-copy">
          <strong>{title || baseName(track.path)}</strong>
          <span>{artist || pack.noArtist}</span>
          {albumLine ? <span className="track-preview-sub">{albumLine}</span> : null}
        </div>
      </div>
      {track.error ? (
        <p className="track-preview-error">{tr(track.error)}</p>
      ) : facts.length ? (
        <p className="track-preview-facts">{facts.join(' · ')}</p>
      ) : null}
      <p className="track-preview-file">{baseName(track.path)}</p>
      {folder ? (
        <p className="track-preview-path" title={track.path}>
          <PathText value={folder} />
        </p>
      ) : null}
    </div>
  )
}

export function TrackPreview({ listRef, plan }: { listRef: RefObject<HTMLElement | null>; plan: ReturnType<typeof editorPlan> }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const shown = useRef(false)
  shown.current = anchor !== null

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const side = () => (list.closest('.sidebar') ?? list).getBoundingClientRect()
    let timer = 0
    let current: Element | null = null
    let closedAt = 0

    const cancel = () => {
      window.clearTimeout(timer)
      timer = 0
    }
    const hide = () => {
      cancel()
      current = null
      if (shown.current) closedAt = performance.now()
      setAnchor((value) => (value === null ? value : null))
    }
    const over = (event: PointerEvent) => {
      // нажата кнопка (перетаскивание, выделение) или касание: подсказка не нужна
      if (event.buttons !== 0 || event.pointerType === 'touch') {
        hide()
        return
      }
      const target = event.target
      const row = target instanceof Element ? target.closest('.track-row') : null
      if (row === current) return
      const wasOpen = shown.current || performance.now() - closedAt < GRACE_MS
      hide()
      current = row
      if (!(row instanceof HTMLElement) || !row.dataset.path) return
      const path = row.dataset.path
      timer = window.setTimeout(() => {
        if (!row.isConnected) return
        setAnchor({ path, row: row.getBoundingClientRect(), side: side() })
      }, wasOpen ? SWITCH_MS : SHOW_MS)
    }

    list.addEventListener('pointerover', over)
    list.addEventListener('pointerleave', hide)
    list.addEventListener('pointerdown', hide)
    list.addEventListener('contextmenu', hide)
    list.addEventListener('dragstart', hide)
    list.addEventListener('scroll', hide, { passive: true })
    list.addEventListener('wheel', hide, { passive: true })
    window.addEventListener('keydown', hide)
    window.addEventListener('blur', hide)
    return () => {
      cancel()
      list.removeEventListener('pointerover', over)
      list.removeEventListener('pointerleave', hide)
      list.removeEventListener('pointerdown', hide)
      list.removeEventListener('contextmenu', hide)
      list.removeEventListener('dragstart', hide)
      list.removeEventListener('scroll', hide)
      list.removeEventListener('wheel', hide)
      window.removeEventListener('keydown', hide)
      window.removeEventListener('blur', hide)
    }
  }, [listRef])

  const track = useEditor((state) => (anchor ? state.tracks.find((item) => item.path === anchor.path) : undefined))
  if (!anchor || !track) return null
  return createPortal(<Card track={track} plan={plan} anchor={anchor} />, document.body)
}

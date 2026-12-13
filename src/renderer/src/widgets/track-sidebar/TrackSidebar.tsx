import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { flushSync } from 'react-dom'
import { CoverImg } from '@/entities/track/cover-thumb'
import { formatBadge } from '@/entities/track/lib'
import { copyAllPaths, copySourceDir, copyTracks } from '@/features/editor/lib/copy'
import { currentReadEpoch, editorPlan, useEditor, type TrackVm } from '@/features/editor/model/store'
import { ariaChord, formatChord, usePrefs, useShortcut, type ShortcutId } from '@/features/settings/prefs'
import { SidebarStatus } from '@/widgets/save-bar/SaveBar'
import { TrackPreview } from './TrackPreview'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuShortcut, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import {
  ArtistIcon,
  CopyIcon,
  CreatedIcon,
  DurationIcon,
  EyeOffIcon,
  FileIcon,
  FilePlusIcon,
  FilterIcon,
  FolderIcon,
  FolderOutIcon,
  ModifiedIcon,
  CoverIcon,
  MoreIcon,
  NoteIcon,
  OrderIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RefreshStopIcon,
  SortNameIcon,
  TrashIcon
} from '@/shared/ui/icons'
import { shownTrackArtist, shownTrackTitle, trackDirty } from '@shared/plan'
import { getLocale, tr, useI18n } from '@/shared/i18n'
import { contentSpan, thumbBox, virtualRange } from '@/shared/ui/scroll-metrics'

type SideSort = 'open' | 'name' | 'title' | 'artist' | 'created' | 'modified' | 'duration'

const ROW = 46
const OVERSCAN = 24
// окно строк двигается шагами по WINDOW_STEP, а не на каждую строку
const WINDOW_STEP = 4
// постоянная времени сглаживания ползунка (мс): за это время он проходит ~63% пути к новой высоте списка
const THUMB_EASE_MS = 110
// padding-bottom у .track-list по умолчанию. Входит в высоту прокрутки, но не в строки.
// Реальное значение читается в measure(): при открытом статус-баре оно 64 или 160px.
const LIST_TAIL = 10
const NO_PATHS: ReadonlySet<string> = new Set()
// больше стольких новых строк за раз — это «пачка», без анимации появления
const BULK_ROWS = 24
const TRACK_MS = 200
const HEAD_MS = 220

type ExitRow = { track: TrackVm; index: number }

type ListMotion = {
  ready: boolean
  generation: number
  paths: string[]
  entered: ReadonlySet<string>
  exits: ExitRow[]
  above: number
  defer: boolean
}

function samePaths(left: readonly string[], right: readonly string[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false
  return true
}

function sameFiles(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  const known = new Set(left)
  return right.every((path) => known.has(path))
}

function viewportRows(list: HTMLElement | null): { first: number; last: number } {
  if (!list || list.clientHeight <= 0) return { first: 0, last: 0 }
  return {
    first: Math.floor(list.scrollTop / ROW),
    last: Math.ceil((list.scrollTop + list.clientHeight) / ROW)
  }
}

function placeExits(visible: TrackVm[], exits: readonly ExitRow[], above: number): { track: TrackVm; leaving: boolean }[] {
  const rows = visible.map((track) => ({ track, leaving: false }))
  for (const exit of exits) {
    const at = Math.min(rows.length, Math.max(0, exit.index - above))
    rows.splice(at, 0, { track: exit.track, leaving: true })
  }
  return rows
}

const SORT_ICON: Record<SideSort, ReactNode> = {
  open: <OrderIcon />,
  name: <SortNameIcon />,
  title: <NoteIcon />,
  artist: <ArtistIcon />,
  created: <CreatedIcon />,
  modified: <ModifiedIcon />,
  duration: <DurationIcon />
}

function fileLabel(path: string): string {
  return path.split(/[/\\]/).pop() || path
}

// Ключ сортировки считается один раз на трек (O(n)), а не заново на каждое из ~n·log n сравнений:
// раньше каждое сравнение гоняло regex-split пути и localeCompare с новыми options.
function sortKey(track: TrackVm, sort: SideSort): string | number {
  if (sort === 'name') return fileLabel(track.path)
  if (sort === 'title') return track.draft.title || fileLabel(track.path)
  if (sort === 'artist') return track.draft.artist
  if (sort === 'created') return track.tech.createdMs ?? 0
  if (sort === 'modified') return track.tech.modifiedMs ?? 0
  if (sort === 'duration') return track.tech.durationMs ?? 0
  return 0
}

function compareKeys(left: string | number, right: string | number, sort: SideSort, text: (a: string, b: string) => number): number {
  // даты и длительность: новые/длинные первыми
  if (typeof left === 'number' || typeof right === 'number') return Number(right) - Number(left)
  if (sort === 'artist') return compareArtist(left, right, text)
  return text(left, right)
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

function isDirty(track: TrackVm, plan: ReturnType<typeof editorPlan>): boolean {
  return trackDirty(toView(track), plan)
}

// The Russian text is a key: notify() translates it through the dictionary in @/shared/i18n (refreshFailed).
const MSG = {
  refreshFailed: 'Не удалось обновить список'
} as const

function MenuChord({ id, menu }: { id: ShortcutId; menu: 'context' | 'drop' }) {
  const chord = useShortcut(id)
  if (!chord) return null
  const label = formatChord(chord)
  if (menu === 'context') return <ContextMenuShortcut>{label}</ContextMenuShortcut>
  return <DropdownMenuShortcut>{label}</DropdownMenuShortcut>
}

// Tracks without an artist go last instead of first.
function compareArtist(a: string, b: string, text: (a: string, b: string) => number): number {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  return text(a, b)
}

function ToolMenu({
  label,
  disabled,
  align,
  icon,
  pressed,
  children
}: {
  label: string
  disabled?: boolean
  align: 'start' | 'end'
  icon: ReactNode
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <DropdownMenu>
      <Hint label={label} align={align}>
        <DropdownMenuTrigger asChild>
          <button type="button" className={pressed ? 'icon-btn on' : 'icon-btn'} aria-label={label} aria-pressed={pressed} disabled={disabled}>
            {icon}
          </button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align={align} aria-label={label}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type RowProps = {
  track: TrackVm
  plan: ReturnType<typeof editorPlan>
  active: boolean
  leaving: boolean
  entering: boolean
  tabIndex: number
  pos: number
  size: number
  showFormat: boolean
  onPick: (path: string, event: ReactMouseEvent) => void
}

// Строка списка вынесена в memo: при скролле окно сдвигается на одну строку, и раньше
// перерисовывались все ~50 видимых строк (с FadeText, shownTrackTitle, trackDirty).
// Теперь — только вошедшие в окно.
const TrackRow = memo(function TrackRow({ track, plan, active, leaving, entering, tabIndex, pos, size, showFormat, onPick }: RowProps) {
  const { pack } = useI18n()
  const view = toView(track)
  const title = shownTrackTitle(view, plan)
  const artist = shownTrackArtist(view, plan)
  const dirty = isDirty(track, plan)
  const cover = track.draftCover
  const motionClass = leaving ? 'track-out' : entering ? 'track-in' : ''
  return (
    <li
      className={motionClass ? `track-item ${motionClass}` : 'track-item'}
      role="presentation"
      data-selected={active ? 'true' : 'false'}
      aria-hidden={leaving ? true : undefined}
      inert={leaving ? true : undefined}
    >
      <div className="track-clip">
        <button
          type="button"
          role="option"
          aria-selected={active}
          aria-setsize={size}
          aria-posinset={pos}
          tabIndex={tabIndex}
          data-selected={active ? 'true' : 'false'}
          draggable
          data-path={track.path}
          className={active ? 'track-row selected' : 'track-row'}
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
              <FadeText>{(track.error ? tr(track.error) : '') || artist || pack.noArtist}</FadeText>
            </span>
          </span>
          <span className={showFormat ? 'track-badge on' : 'track-badge'}>
            <span>
              <span className="badge">{formatBadge(track.format)}</span>
            </span>
          </span>
        </button>
      </div>
    </li>
  )
})

// Одно контекстное меню на весь список (аудит A1). ContextMenuContent всегда держит
// Portal + Presence; меню на каждой из 32+ строк давало 64 вложенных dispatch на первом
// коммите и «Maximum update depth exceeded». Здесь меню одно, а путь строки берётся в момент ПКМ.
function TrackMenuContent({ path, group, broken }: { path: string | null; group: boolean; broken: boolean }) {
  const remove = useEditor((state) => state.remove)
  const removeSelected = useEditor((state) => state.removeSelected)
  const revealFile = useEditor((state) => state.revealFile)
  const openFile = useEditor((state) => state.openFile)
  const requestPlay = useEditor((state) => state.requestPlay)
  const nowPlaying = useEditor((state) => state.nowPlaying)
  const { pack } = useI18n()
  if (!path) return null
  const playing = nowPlaying === path
  return (
    <ContextMenuContent>
      <ContextMenuItem disabled={broken} onSelect={() => requestPlay(path)}>
        {playing ? <PauseIcon /> : <PlayIcon />}
        {playing ? pack.pause : pack.play}
        <MenuChord id="play" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void revealFile(path)}>
        <FolderOutIcon />
        {pack.revealFile}
        <MenuChord id="reveal" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void openFile(path)}>
        <FileIcon />
        {pack.openFile}
        <MenuChord id="openFile" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void copyTracks('files', path)}>
        <CopyIcon />
        {group ? pack.copyFiles : pack.copyFile}
        <MenuChord id="copyFiles" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void copyTracks('paths', path)}>
        <CopyIcon />
        {group ? pack.copyPaths : pack.copyPath}
        <MenuChord id="copyPath" menu="context" />
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={() => (group ? removeSelected() : remove(path))}>
        <TrashIcon />
        {group ? pack.removeMany : pack.removeOne}
        <MenuChord id="remove" menu="context" />
      </ContextMenuItem>
    </ContextMenuContent>
  )
}

export function TrackSidebar({ loading, collapsed = false }: { loading: boolean; collapsed?: boolean }) {
  const tracks = useEditor((state) => state.tracks)
  const selected = useEditor((state) => state.selected)
  const plan = useEditor(editorPlan)
  const requestClear = useEditor((state) => state.requestClear)
  const cancelLoad = useEditor((state) => state.cancelLoad)
  const refresh = useEditor((state) => state.refresh)
  const refreshSource = useEditor((state) => state.refreshSource)
  const openSource = useEditor((state) => state.openSource)
  const sourceDir = useEditor((state) => state.sourceDir)
  const openDialog = useEditor((state) => state.openDialog)
  const openFolder = useEditor((state) => state.openFolder)
  const select = useEditor((state) => state.select)
  const setListOrder = useEditor((state) => state.setListOrder)
  const hideBroken = useEditor((state) => state.hideBroken)
  const setHideBroken = useEditor((state) => state.setHideBroken)
  const focus = useEditor((state) => state.focus)
  const saving = useEditor((state) => state.saving)
  const [refreshing, setRefreshing] = useState(false)
  const reloadToken = useRef(0)
  // путь строки, на которой открыто контекстное меню (ref — для обработчика, state — для рендера)
  const menuPathRef = useRef<string | null>(null)
  const [menuPath, setMenuPath] = useState<string | null>(null)
  const { pack } = useI18n()
  const refreshKey = useShortcut('refresh')
  const clearKey = useShortcut('clear')
  const showFormat = usePrefs().showFormatBadges
  const sorts: { id: SideSort; label: string; icon: ReactNode }[] = [
    { id: 'open', label: pack.sortOpen, icon: SORT_ICON.open },
    { id: 'name', label: pack.sortName, icon: SORT_ICON.name },
    { id: 'title', label: pack.sortTitle, icon: SORT_ICON.title },
    { id: 'artist', label: pack.sortArtist, icon: SORT_ICON.artist },
    { id: 'created', label: pack.sortCreated, icon: SORT_ICON.created },
    { id: 'modified', label: pack.sortModified, icon: SORT_ICON.modified },
    { id: 'duration', label: pack.sortDuration, icon: SORT_ICON.duration }
  ]
  const picked = useMemo(() => new Set(selected), [selected])
  const [sort, setSort] = useState<SideSort>('open')
  const [span, setSpan] = useState({ start: 0, end: 32 })
  const spanRef = useRef(span)
  const countRef = useRef(0)
  spanRef.current = span
  const [edges, setEdges] = useState({ top: false, bottom: false })
  const [overflow, setOverflow] = useState(false)
  const [barOn, setBarOn] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLUListElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef(0)
  const drag = useRef<{ y: number; top: number } | null>(null)
  const overThumb = useRef(false)
  const overList = useRef(false)
  const barOnRef = useRef(false)
  const scrollRef = useRef(0)
  const knownTracks = useRef<readonly TrackVm[]>([])
  const orderRef = useRef<readonly TrackVm[]>([])
  const metrics = useRef({ view: 0, rail: 0, tail: LIST_TAIL })
  const thumbDraw = useRef(0)
  const shownContent = useRef(0)
  const thumbTime = useRef(0)
  const thumbRaf = useRef(0)
  const scrollGen = useRef(0)
  const [motion, setMotion] = useState<ListMotion>({
    ready: false,
    generation: 0,
    paths: [],
    entered: new Set(),
    exits: [],
    above: 0,
    defer: false
  })

  const pick = useCallback(
    (path: string, event: ReactMouseEvent) => {
      if (event.shiftKey) select(path, 'range')
      else if (event.ctrlKey || event.metaKey) select(path, 'toggle')
      else select(path, 'single')
    },
    [select]
  )

  const menuBroken = useMemo(
    () => (menuPath ? Boolean(tracks.find((track) => track.path === menuPath)?.error) : false),
    [menuPath, tracks]
  )

  const ordered = useMemo(() => {
    if (sort === 'open') return tracks
    const collator = new Intl.Collator(getLocale(), { sensitivity: 'base' })
    return tracks
      .map((track, index) => ({ track, index, key: sortKey(track, sort) }))
      .sort((left, right) => compareKeys(left.key, right.key, sort, collator.compare) || left.index - right.index)
      .map((item) => item.track)
  }, [tracks, sort])
  const visible = useMemo(
    () => (hideBroken ? ordered.filter((track) => !track.error) : ordered),
    [ordered, hideBroken]
  )
  // Полный порядок (включая скрытые) остаётся в listOrder: копирование и плеер видят все файлы.
  const orderPathsRef = useRef<string[]>([])
  const orderPaths = useMemo(() => {
    const paths = ordered.map((track) => track.path)
    if (samePaths(orderPathsRef.current, paths)) return orderPathsRef.current
    orderPathsRef.current = paths
    return paths
  }, [ordered])
  // Массив путей: пока порядок не изменился, возвращается ТА ЖЕ ссылка. Не нужно join/split
  // огромной строки, а сравнения ниже (samePaths, deps эффектов) становятся O(1).
  const pathsRef = useRef<string[]>([])
  const nextPaths = useMemo(() => {
    const paths = visible.map((track) => track.path)
    if (samePaths(pathsRef.current, paths)) return pathsRef.current
    pathsRef.current = paths
    return paths
  }, [visible])
  orderRef.current = visible

  // Окно строк двигается transform'ом, а полная высота задаётся одному контейнеру.
  // Раньше отступы шли через CSS-переменные в adoptedStyleSheets: каждый сдвиг окна инвалидировал стили
  // всех строк (переменные наследуются) и пересчитывал раскладку flex-колонки. Transform не трогает ни то, ни другое.
  const paintWindow = (start: number, count: number) => {
    const canvas = canvasRef.current
    const win = windowRef.current
    if (canvas) {
      const height = `${count * ROW}px`
      if (canvas.style.height !== height) canvas.style.height = height
    }
    if (win) {
      const shift = `translate3d(0, ${start * ROW}px, 0)`
      if (win.style.transform !== shift) win.style.transform = shift
    }
  }

  const drawThumb = () => {
    const view = metrics.current.view
    const railH = metrics.current.rail
    const content = contentSpan(countRef.current, ROW, metrics.current.tail)
    const scroll = scrollRef.current
    const max = content - view
    const can = max > 1 && view > 0
    const top = can && scroll > 2
    const bottom = can && max - scroll > 16
    setEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }))
    setOverflow((prev) => (prev === can ? prev : can))
    const thumb = thumbRef.current
    if (!can) shownContent.current = 0
    if (!can || !thumb || railH <= 0) return
    // Раньше сглаживалась только высота ползунка, а позиция считалась от нового max сразу —
    // при догрузке пачки ползунок прыгал. Теперь «показываемая» высота списка догоняет реальную,
    // а и высота, и позиция ползунка выводятся из неё одновременно.
    const now = performance.now()
    const dt = Math.min(64, thumbTime.current ? now - thumbTime.current : 16)
    thumbTime.current = now
    let shown = shownContent.current
    if (drag.current || shown <= 0) shown = content
    else {
      const diff = content - shown
      if (Math.abs(diff) < 1) shown = content
      else {
        shown += diff * (1 - Math.exp(-dt / THUMB_EASE_MS))
        scheduleThumb()
      }
    }
    shown = Math.max(shown, view + 2)
    shownContent.current = shown
    const target = thumbBox(view, shown, railH, scroll)
    thumbDraw.current = target.height
    const y = Math.min(target.y, Math.max(0, railH - target.height))
    thumb.style.height = `${target.height}px`
    thumb.style.transform = `translate3d(0, ${y}px, 0)`
  }

  const scheduleThumb = () => {
    if (thumbRaf.current) return
    thumbRaf.current = requestAnimationFrame(() => {
      thumbRaf.current = 0
      drawThumb()
    })
  }

  const syncWindow = (flush = false) => {
    const el = listRef.current
    if (!el) return
    const count = countRef.current
    const view = metrics.current.view || el.clientHeight
    if (view && metrics.current.view !== view) metrics.current.view = view
    const raw = virtualRange(el.scrollTop, view, count, ROW, OVERSCAN)
    const next = {
      start: Math.floor(raw.start / WINDOW_STEP) * WINDOW_STEP,
      end: Math.min(count, Math.ceil(raw.end / WINDOW_STEP) * WINDOW_STEP)
    }
    const current = spanRef.current
    if (current.start === next.start && current.end === next.end) return
    if (!flush) {
      setSpan(next)
      return
    }
    // Все видимые строки уже отрисованы (запас OVERSCAN ещё не выбран): сдвиг окна не срочный.
    // Монтируем новые строки в transition: прокрутка не ждёт коммит и не «застревает» на пачке строк.
    // Пустое место на экране возможно только если окно не покрывает видимое — тогда синхронно, как раньше.
    const seen = virtualRange(el.scrollTop, view, count, ROW, 0)
    if (seen.start >= current.start && seen.end <= current.end) startTransition(() => setSpan(next))
    else flushSync(() => setSpan(next))
  }

  const reveal = () => {
    const max = contentSpan(countRef.current, ROW, metrics.current.tail) - metrics.current.view
    if (max <= 1) return
    if (!barOnRef.current) {
      barOnRef.current = true
      setBarOn(true)
    }
    window.clearTimeout(hideTimer.current)
    if (overList.current || overThumb.current || drag.current) return
    hideTimer.current = window.setTimeout(() => {
      if (overList.current || overThumb.current || drag.current) return
      barOnRef.current = false
      setBarOn(false)
    }, 800)
  }

  const measure = () => {
    const el = listRef.current
    if (el) {
      metrics.current.view = el.clientHeight
      // .list-pane:has(.side-status.on) увеличивает padding-bottom списка (64/160px). Меняется content-box,
      // ResizeObserver срабатывает и сюда приходит новое значение; в горячем пути (scroll) этого чтения нет.
      const tail = Number.parseFloat(getComputedStyle(el).paddingBottom)
      metrics.current.tail = Number.isFinite(tail) ? tail : LIST_TAIL
    }
    const rail = railRef.current
    if (rail) metrics.current.rail = rail.clientHeight
  }

  const latest = useRef({ syncWindow, scheduleThumb, reveal, measure })
  latest.current = { syncWindow, scheduleThumb, reveal, measure }

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const onScroll = () => {
      scrollRef.current = el.scrollTop
      // Окно строк — в том же кадре, что и scrollTop, иначе виден пустой промежуток.
      latest.current.syncWindow(true)
      latest.current.scheduleThumb()
      latest.current.reveal()
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(() => {
      latest.current.measure()
      latest.current.syncWindow(false)
      latest.current.scheduleThumb()
    })
    observer.observe(el)
    latest.current.measure()
    return () => {
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [])

  // transform окна ставится после КОММИТА и берётся из отрисованного span, а не из желаемого:
  // при отложенном (transition) обновлении строки и сдвиг всегда совпадают.
  useLayoutEffect(() => {
    paintWindow(span.start, countRef.current)
  })

  useLayoutEffect(() => {
    measure()
    syncWindow(false)
    scheduleThumb()
  }, [overflow])

  useLayoutEffect(() => {
    syncWindow(false)
    scheduleThumb()
  }, [tracks.length, sort, hideBroken, loading])

  useLayoutEffect(() => {
    if (scrollGen.current === motion.generation) return
    scrollGen.current = motion.generation
    const list = listRef.current
    if (!list || !motion.above) return
    // Rows removed above the viewport are not drawn; shift scroll so the visible files stay put.
    list.scrollTop = Math.max(0, list.scrollTop - motion.above * ROW)
    latest.current.syncWindow(false)
    latest.current.scheduleThumb()
  }, [motion.generation, motion.above])

  // К выбранному файлу едем только когда сменился focus (клик, клавиатура, история).
  // Пачки дописываются в конец и focus не трогают, поэтому прокрутка остаётся на месте.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list || !focus) return
    const index = orderRef.current.findIndex((track) => track.path === focus)
    if (index < 0) return
    const top = index * ROW
    const bottom = top + ROW
    const view = metrics.current.view || list.clientHeight
    if (top < list.scrollTop) list.scrollTop = top
    else if (bottom > list.scrollTop + view) list.scrollTop = bottom - view
    else return
    scrollRef.current = list.scrollTop
  }, [focus])

  useLayoutEffect(() => {
    knownTracks.current = visible
  }, [visible])

  useEffect(() => {
    return () => {
      window.clearTimeout(hideTimer.current)
      if (thumbRaf.current) cancelAnimationFrame(thumbRaf.current)
      // Иначе scheduleThumb() после ремаунта (StrictMode/HMR) навсегда выходит по раннему return.
      thumbRaf.current = 0
    }
  }, [])

  useEffect(() => {
    if (!motion.entered.size && !motion.exits.length) return
    const wait = motion.defer ? HEAD_MS + TRACK_MS : TRACK_MS
    const id = window.setTimeout(() => {
      setMotion((current) => {
        if (!current.entered.size && !current.exits.length) return current
        return { ...current, entered: new Set(), exits: [], above: 0, defer: false }
      })
    }, wait)
    return () => window.clearTimeout(id)
  }, [motion.generation, motion.defer])

  const onThumbDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = listRef.current
    if (!el) return
    drag.current = { y: event.clientY, top: el.scrollTop }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    thumbRef.current?.classList.add('dragging')
    reveal()
  }

  const onThumbMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    const el = listRef.current
    const rail = railRef.current
    const thumb = thumbRef.current
    if (!state || !el || !rail || !thumb) return
    const view = metrics.current.view || el.clientHeight
    const railH = metrics.current.rail || rail.clientHeight
    const max = contentSpan(countRef.current, ROW, metrics.current.tail) - view
    const travel = Math.max(1, railH - thumbDraw.current)
    el.scrollTop = state.top + ((event.clientY - state.y) / travel) * max
  }

  const onThumbUp = () => {
    drag.current = null
    thumbRef.current?.classList.remove('dragging')
    reveal()
  }

  if (!motion.ready) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const many = nextPaths.length > BULK_ROWS
    const entered = reduced || many ? NO_PATHS : new Set(nextPaths)
    setMotion({
      ready: true,
      generation: 1,
      paths: nextPaths,
      entered,
      exits: [],
      above: 0,
      defer: entered.size > 0
    })
  } else if (motion.paths !== nextPaths && (loading || nextPaths.length - motion.paths.length > BULK_ROWS)) {
    // Догрузка: не строим множества на все пути и не анимируем тысячи строк.
    // generation не растим — иначе эффект прокрутки срабатывает на каждую пачку.
    setMotion({
      ready: true,
      generation: motion.generation,
      paths: nextPaths,
      entered: NO_PATHS,
      exits: [],
      above: 0,
      defer: false
    })
  } else if (!samePaths(motion.paths, nextPaths)) {
    if (sameFiles(motion.paths, nextPaths)) {
      // тот же состав, другой порядок (сортировка): анимации входа/выхода тут не нужны,
      // иначе перемещённые узлы заново проигрывают track-in
      setMotion({ ...motion, paths: nextPaths, entered: new Set(), exits: [], above: 0, defer: false })
    } else {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const previous = new Set(motion.paths)
      const nextSet = new Set(nextPaths)
      const entered = new Set<string>()
      const exits: ExitRow[] = []
      let above = 0
      if (!reduced) {
        for (const path of nextPaths) {
          if (!previous.has(path)) entered.add(path)
        }
        const { first, last } = viewportRows(listRef.current)
        motion.paths.forEach((path, index) => {
          if (nextSet.has(path)) return
          const track = knownTracks.current[index]
          if (!track) return
          if (index < first) {
            above += 1
            return
          }
          if (index >= last) return
          exits.push({ track, index })
        })
        exits.sort((left, right) => left.index - right.index)
      }
      setMotion({
        ready: true,
        generation: motion.generation + 1,
        paths: nextPaths,
        entered,
        exits,
        above,
        defer: motion.paths.length === 0 && entered.size > 0
      })
    }
  }

  const spinning = loading || refreshing
  const placed = motion.exits.length ? placeExits(visible, motion.exits, motion.above) : null
  countRef.current = placed ? placed.length : visible.length
  const rows = placed
    ? placed.slice(span.start, span.end)
    : visible.slice(span.start, span.end).map((track) => ({ track, leaving: false }))
  const headOpen = tracks.length > 0 || motion.exits.length > 0 || loading
  const anchor = focus ?? selected.at(-1) ?? null
  const anchorShown = anchor !== null && rows.some((row) => row.track.path === anchor)

  const reload = () => {
    if (refreshing || saving) return
    setRefreshing(true)
    const token = ++reloadToken.current
    const epoch = currentReadEpoch()
    // «Стоп» меняет токен и эпоху чтения: цепочка refreshSource -> refresh дальше не идёт
    const cancelled = () => token !== reloadToken.current || epoch !== currentReadEpoch()
    const started = performance.now()
    // Список уже пуст: хватает перечитывания папки. Второй проход вставлял строку и сразу
    // перерисовывал её, из-за этого удалённый файл мигал в списке.
    const hadTracks = useEditor.getState().tracks.length > 0
    void (async () => {
      try {
        if (useEditor.getState().sourceDir) await refreshSource()
        if (!cancelled() && hadTracks && useEditor.getState().tracks.length) await refresh()
      } catch (error: unknown) {
        if (!cancelled()) useEditor.getState().notify({ kind: 'err', text: error instanceof Error && error.message ? error.message : MSG.refreshFailed })
      } finally {
        const wait = 500 - (performance.now() - started)
        if (wait > 0 && !cancelled()) await new Promise((resolve) => window.setTimeout(resolve, wait))
        if (token === reloadToken.current) setRefreshing(false)
      }
    })()
  }

  // Кнопка показывает «Стоп» всё время, пока идёт чтение, включая паузу между refreshSource и refresh,
  // иначе иконка мигала бы Стоп -> Обновить -> Стоп.
  const reading = loading || refreshing
  const stopReading = () => {
    reloadToken.current += 1
    setRefreshing(false)
    cancelLoad()
  }

  useEffect(() => {
    setListOrder(orderPaths)
  }, [orderPaths, setListOrder])

  const refreshLabel = reading ? pack.stopLoad : pack.refresh
  const refreshTip = !reading && refreshKey ? `${pack.refresh} · ${formatChord(refreshKey)}` : refreshLabel
  const clearTip = clearKey ? `${pack.clearList} · ${formatChord(clearKey)}` : pack.clearList
  const hasBroken = tracks.some((track) => track.error)

  return (
    <aside className="sidebar" aria-hidden={collapsed} inert={collapsed ? true : undefined}>
      <div className="toolbar">
        <ToolMenu label={pack.addFiles} align="start" icon={<PlusIcon />}>
          <DropdownMenuItem onSelect={() => void openDialog()}>
            <FilePlusIcon />
            {pack.files}
            <MenuChord id="open" menu="drop" />
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void openFolder()}>
            <FolderIcon />
            {pack.folder}
            <MenuChord id="folder" menu="drop" />
          </DropdownMenuItem>
        </ToolMenu>
        <Hint label={refreshTip} align="start">
          <button
            type="button"
            className="icon-btn"
            aria-label={refreshLabel}
            aria-keyshortcuts={!reading && refreshKey ? ariaChord(refreshKey) : undefined}
            disabled={!reading && ((!tracks.length && !sourceDir) || saving)}
            onClick={reading ? stopReading : reload}
          >
            <RefreshStopIcon stop={reading} />
          </button>
        </Hint>
        <ToolMenu label={pack.sort} disabled={!tracks.length} align="start" pressed={sort !== 'open'} icon={<FilterIcon />}>
          <DropdownMenuRadioGroup value={sort} onValueChange={(value) => setSort(value as SideSort)}>
            {sorts.map((item) => (
              <DropdownMenuRadioItem key={item.id} value={item.id}>
                {item.icon}
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </ToolMenu>
        <span className="toolbar-gap" />
        <ToolMenu label={pack.more} align="end" disabled={!sourceDir && !tracks.length} pressed={hideBroken} icon={<MoreIcon />}>
          <DropdownMenuCheckboxItem
            checked={hideBroken}
            disabled={!hasBroken && !hideBroken}
            onCheckedChange={(next) => setHideBroken(next)}
          >
            <EyeOffIcon />
            {pack.hideBroken}
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!sourceDir} onSelect={() => void openSource()}>
            <FolderIcon />
            {pack.folderInExplorer}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!sourceDir} onSelect={() => void copySourceDir()}>
            <CopyIcon />
            {pack.copyFolderPath}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!tracks.length} onSelect={() => void copyAllPaths()}>
            <FileIcon />
            {pack.copyFilePaths}
          </DropdownMenuItem>
        </ToolMenu>
      </div>
      <div className="list-pane">
      <div className={headOpen ? 'list-head on' : 'list-head'}>
        <div>
          <span className="list-head-label">
            <span>{pack.files} · <span className="list-count">{hideBroken ? visible.length : tracks.length}</span></span>
            {spinning ? <span className="list-spinner" role="status" aria-label={pack.refreshing} /> : null}
          </span>
          <Hint label={clearTip} align="end">
            <button type="button" className="list-clear" aria-keyshortcuts={clearKey ? ariaChord(clearKey) : undefined} onClick={requestClear}>{pack.clear}</button>
          </Hint>
        </div>
      </div>
      <div
        className="list-body"
        onPointerEnter={() => {
          overList.current = true
          reveal()
        }}
        onPointerLeave={() => {
          overList.current = false
          reveal()
        }}
        onPointerMove={reveal}
      >
      <div className="list-scroll">
      <div className={edges.top ? 'list-edge top on' : 'list-edge top'} />
      {!visible.length && !motion.exits.length ? <div className="list-empty">{loading ? pack.reading : tracks.length ? pack.brokenHidden : pack.emptyList}</div> : null}
      <ContextMenu
        onOpenChange={(open) => {
          const path = menuPathRef.current
          if (open && path && !useEditor.getState().selected.includes(path)) select(path, 'single')
        }}
      >
      <ContextMenuTrigger asChild>
      <div
        ref={listRef}
        className={`track-list${motion.defer && motion.entered.size ? ' defer-in' : ''}${loading || motion.entered.size > BULK_ROWS ? ' bulk' : ''}`}
        onContextMenu={(event) => {
          const target = event.target
          const row = target instanceof Element ? target.closest('.track-row') : null
          const path = row instanceof HTMLElement ? row.dataset.path : undefined
          if (!path) {
            // ПКМ мимо строки: меню не открываем (Radix пропускает свой обработчик при defaultPrevented)
            event.preventDefault()
            return
          }
          menuPathRef.current = path
          setMenuPath(path)
        }}
      >
      <div ref={canvasRef} className="track-canvas">
      <ul ref={windowRef} className="track-window" role="listbox" aria-multiselectable="true" aria-label={pack.tracks}>
        {rows.map(({ track, leaving }, i) => (
          <TrackRow
            key={track.path}
            track={track}
            plan={plan}
            active={picked.has(track.path)}
            leaving={leaving}
            entering={motion.entered.has(track.path)}
            tabIndex={anchorShown ? (track.path === anchor ? 0 : -1) : i === 0 ? 0 : -1}
            pos={span.start + i + 1}
            size={visible.length}
            showFormat={showFormat}
            onPick={pick}
          />
        ))}
      </ul>
      </div>
      </div>
      </ContextMenuTrigger>
      <TrackMenuContent path={menuPath} group={menuPath !== null && picked.has(menuPath) && selected.length > 1} broken={menuBroken} />
      </ContextMenu>
      <div className={edges.bottom ? 'list-edge bottom on' : 'list-edge bottom'} />
      {overflow ? (
        <div ref={railRef} className={barOn ? 'list-rail live' : 'list-rail'}>
          <div
            ref={thumbRef}
            className="list-thumb"
            onPointerEnter={() => {
              overThumb.current = true
              window.clearTimeout(hideTimer.current)
            }}
            onPointerLeave={() => {
              overThumb.current = false
              reveal()
            }}
            onPointerDown={onThumbDown}
            onPointerMove={onThumbMove}
            onPointerUp={onThumbUp}
          />
        </div>
      ) : null}
      </div>
      </div>
      <SidebarStatus />
      <TrackPreview listRef={listRef} plan={plan} />
      </div>
    </aside>
  )
}
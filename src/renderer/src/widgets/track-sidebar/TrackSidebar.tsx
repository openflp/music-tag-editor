import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, startTransition, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { copyAllPaths, copySourceDir } from '@/features/editor/lib/copy'
import { currentReadEpoch, dirtyFolders, editorPlan, isStartScreen, trackPlans, useEditor, type TrackVm } from '@/features/editor/model/store'
import { buildRows, hiddenBy, type TreeRow } from '@/features/editor/lib/folders'
import { useSideView } from '@/features/editor/lib/side-view'
import { recentKey } from '@/features/editor/lib/recent-folders'
import { ariaChord, formatChord, usePrefs, useShortcut } from '@/features/settings/prefs'
import { SidebarStatus } from '@/widgets/save-bar/SaveBar'
import { TrackPreview } from './TrackPreview'
import { openNewPicker } from '@/widgets/chrome/new-picker'
import { DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { ShortcutKeys } from '@/components/ui/kbd'
import { Hint } from '@/components/ui/tooltip'
import { ClearListIcon, CopyIcon, EyeOffIcon, FileIcon, FilterIcon, FolderIcon, PlusIcon, RefreshStopIcon, SearchIcon } from '@/shared/ui/icons'
import { getLocale, useI18n } from '@/shared/i18n'
import { contentSpan, thumbBox, virtualRange } from '@/shared/ui/scroll-metrics'
import { BULK_ROWS, ExitRow, FOLDER_CHROME, HEAD_MS, LIST_TAIL, ListMotion, NAME_CAP, NO_PATHS, OVERSCAN, ROW, Row, STICKY_SHARE, SideSort, THUMB_EASE_MS, TRACK_MIN, TRACK_MS, TREE_INDENT, WINDOW_STEP, compareKeys, placeExits, sameFiles, samePaths, sortKey, textWidth, viewportRows } from './list-model'
import { FolderMenuContent, FolderRow, FolderTarget } from './FolderRow'
import { SORT_ICON, ToolMenu } from './ToolMenu'
import { smoothWheel } from './smooth-wheel'
import { StickyFolders, StickyHandle } from './StickyFolders'
import { TrackMenuContent } from './TrackMenu'
import { TrackRow } from './TrackRow'

// The Russian text is a key: notify() translates it through the dictionary in @/shared/i18n (refreshFailed).
const MSG = {
  refreshFailed: 'Не удалось обновить список'
} as const

export function TrackSidebar({ loading, collapsed = false, onPalette }: { loading: boolean; collapsed?: boolean; onPalette: () => void }) {
  const tracks = useEditor((state) => state.tracks)
  const selected = useEditor((state) => state.selected)
  const plan = useEditor(editorPlan)
  const planFor = useEditor(trackPlans)
  const dirty = useEditor(dirtyFolders)
  const folders = useEditor((state) => state.folders)
  const closed = useEditor((state) => state.closed)
  const toggleFolder = useEditor((state) => state.toggleFolder)
  const cancelLoad = useEditor((state) => state.cancelLoad)
  const requestClear = useEditor((state) => state.requestClear)
  const loadingDirs = useEditor((state) => state.loadingDirs)
  const refresh = useEditor((state) => state.refresh)
  const refreshSource = useEditor((state) => state.refreshSource)
  const openSource = useEditor((state) => state.openSource)
  const sourceDir = useEditor((state) => state.sourceDir)
  const startScreen = useEditor(isStartScreen)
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
  const [menuFolder, setMenuFolder] = useState<FolderTarget | null>(null)
  // ПКМ мимо строк (пустое место списка): меню всего списка — папка-источник и пути файлов.
  const [menuList, setMenuList] = useState(false)
  const { pack } = useI18n()
  const refreshKey = useShortcut('refresh')
  const paletteKey = useShortcut('palette')
  const newKey = useShortcut('new')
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
  // Переключатель дерево/список живёт в titlebar (над сайдбаром), здесь только читаем вид.
  const view = useSideView()
  const [span, setSpan] = useState({ start: 0, end: 32 })
  const spanRef = useRef(span)
  const countRef = useRef(0)
  spanRef.current = span
  const [edges, setEdges] = useState({ top: false, bottom: false })
  const [overflow, setOverflow] = useState(false)
  const [overflowX, setOverflowX] = useState(false)
  const [barOn, setBarOn] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef<StickyHandle>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLUListElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLDivElement>(null)
  const railXRef = useRef<HTMLDivElement>(null)
  const thumbXRef = useRef<HTMLDivElement>(null)
  const dragX = useRef<{ x: number; left: number } | null>(null)
  const hideTimer = useRef(0)
  const drag = useRef<{ y: number; top: number } | null>(null)
  const overThumb = useRef(false)
  const overList = useRef(false)
  const barOnRef = useRef(false)
  const scrollRef = useRef(0)
  const knownRows = useRef<readonly Row[]>([])
  const orderRef = useRef<readonly Row[]>([])
  // head — отступ над первой строкой (padding-top .track-list), tail — под последней; строка i начинается на head + i × ROW.
  const metrics = useRef({ view: 0, rail: 0, head: LIST_TAIL, tail: LIST_TAIL })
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
  const shown = useMemo(
    () => (hideBroken ? ordered.filter((track) => !track.error) : ordered),
    [ordered, hideBroken]
  )
  const visible = useMemo(
    () =>
      view === 'list'
        ? shown.map((track): TreeRow<TrackVm> => ({ kind: 'track', id: track.path, depth: 0, track }))
        : buildRows(shown, folders, closed, recentKey, pack.workspace),
    [shown, folders, closed, pack.workspace, view]
  )
  // Полный порядок (включая скрытые) остаётся в listOrder: копирование и плеер видят все файлы.
  const orderPathsRef = useRef<string[]>([])
  const orderPaths = useMemo(() => {
    const paths =
      view === 'list'
        ? ordered.map((track) => track.path)
        : buildRows(ordered, folders, closed, recentKey, '', true).flatMap((row) => (row.kind === 'track' ? [row.track.path] : []))
    if (samePaths(orderPathsRef.current, paths)) return orderPathsRef.current
    orderPathsRef.current = paths
    return paths
  }, [ordered, folders, view])
  // Массив путей: пока порядок не изменился, возвращается ТА ЖЕ ссылка. Не нужно join/split
  // огромной строки, а сравнения ниже (samePaths, deps эффектов) становятся O(1).
  const pathsRef = useRef<string[]>([])
  const nextPaths = useMemo(() => {
    const paths = visible.map((row) => row.id)
    if (samePaths(pathsRef.current, paths)) return pathsRef.current
    pathsRef.current = paths
    return paths
  }, [visible])
  orderRef.current = visible

  // Переключение «дерево / список»: набор строк меняется целиком, поэтому холст коротко проявляется.
  // Только прозрачность: сдвиг и blur родителя .track-window (will-change: transform) оставляли слой
  // растеризованным в неверном масштабе, и текст списка после переключения выглядел размытым.
  const lastView = useRef(view)
  useLayoutEffect(() => {
    if (lastView.current === view) return
    lastView.current = view
    const canvas = canvasRef.current
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const run = canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
    run.onfinish = () => run.cancel()
    return () => run.cancel()
  }, [view])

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
    const content = contentSpan(countRef.current, ROW, metrics.current.head + metrics.current.tail)
    const scroll = scrollRef.current
    // Горизонтальный ползунок: ширина дерева задаётся --tree-min (см. эффект ниже), scrollWidth её учитывает.
    const box = listRef.current
    const viewX = box ? box.clientWidth : 0
    const contentX = box ? box.scrollWidth : 0
    const canX = viewX > 0 && contentX - viewX > 1
    setOverflowX((prev) => (prev === canX ? prev : canX))
    const thumbX = thumbXRef.current
    const railW = railXRef.current?.clientWidth ?? 0
    if (box && canX && thumbX && railW > 0) {
      const width = Math.max(48, Math.min(railW, (viewX / contentX) * railW))
      const left = (box.scrollLeft / Math.max(1, contentX - viewX)) * Math.max(0, railW - width)
      thumbX.style.width = `${width}px`
      thumbX.style.transform = `translate3d(${left}px, 0, 0)`
    }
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
    const raw = virtualRange(Math.max(0, el.scrollTop - metrics.current.head), view, count, ROW, OVERSCAN)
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
    const seen = virtualRange(Math.max(0, el.scrollTop - metrics.current.head), view, count, ROW, 0)
    if (seen.start >= current.start && seen.end <= current.end) startTransition(() => setSpan(next))
    else flushSync(() => setSpan(next))
  }

  const reveal = () => {
    const max = contentSpan(countRef.current, ROW, metrics.current.head + metrics.current.tail) - metrics.current.view
    const box = listRef.current
    const maxX = box ? box.scrollWidth - box.clientWidth : 0
    if (max <= 1 && maxX <= 1) return
    if (!barOnRef.current) {
      barOnRef.current = true
      setBarOn(true)
    }
    window.clearTimeout(hideTimer.current)
    if (overList.current || overThumb.current || drag.current || dragX.current) return
    hideTimer.current = window.setTimeout(() => {
      if (overList.current || overThumb.current || drag.current || dragX.current) return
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
      const style = getComputedStyle(el)
      const tail = Number.parseFloat(style.paddingBottom)
      metrics.current.tail = Number.isFinite(tail) ? tail : LIST_TAIL
      const head = Number.parseFloat(style.paddingTop)
      metrics.current.head = Number.isFinite(head) ? head : LIST_TAIL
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
      stickyRef.current?.update()
      latest.current.scheduleThumb()
      latest.current.reveal()
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const stopWheel = smoothWheel(el, ROW, onScroll)
    const observer = new ResizeObserver(() => {
      latest.current.measure()
      latest.current.syncWindow(false)
      latest.current.scheduleThumb()
      stickyRef.current?.update()
    })
    observer.observe(el)
    latest.current.measure()
    return () => {
      stopWheel()
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [])

  // transform окна ставится после КОММИТА и берётся из отрисованного span, а не из желаемого:
  // при отложенном (transition) обновлении строки и сдвиг всегда совпадают.
  useLayoutEffect(() => {
    paintWindow(span.start, countRef.current)
  })

  // Ширина содержимого дерева: самая широкая строка по глубине вложенности и (ограниченной) длине имени папки.
  // Если она больше видимой ширины, список получает горизонтальную прокрутку; прикреплённые папки лежат в том же
  // прокручиваемом контейнере и едут вместе с содержимым.
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    let width = 0
    if (view === 'tree') {
      const style = getComputedStyle(el)
      const font = `600 ${style.getPropertyValue('--fs-md').trim() || style.fontSize} ${style.fontFamily}`
      for (const row of visible) {
        const indent = row.depth * TREE_INDENT
        const need =
          row.kind === 'folder'
            ? indent + FOLDER_CHROME + row.segments.length * 8 + Math.min(NAME_CAP, textWidth(row.name, font))
            : indent + TRACK_MIN
        if (need > width) width = need
      }
    }
    if (width > 0) el.style.setProperty('--tree-min', `${Math.ceil(width)}px`)
    else el.style.removeProperty('--tree-min')
    latest.current.scheduleThumb()
  }, [visible, view])

  useLayoutEffect(() => {
    measure()
    syncWindow(false)
    scheduleThumb()
  }, [overflow, overflowX])

  useLayoutEffect(() => {
    syncWindow(false)
    scheduleThumb()
  }, [visible.length, sort, hideBroken, loading])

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
    const index = orderRef.current.findIndex((row) => row.id === focus)
    if (index < 0) return
    const top = metrics.current.head + index * ROW
    const bottom = top + ROW
    const view = metrics.current.view || list.clientHeight
    // Первая строка — до самого верха, вместе с отступом над ней.
    if (top < list.scrollTop) list.scrollTop = index === 0 ? 0 : top
    else if (bottom > list.scrollTop + view) list.scrollTop = bottom - view
    else return
    scrollRef.current = list.scrollTop
  }, [focus, closed])

  // Переход к файлу из свёрнутой папки (поиск, история) раскрывает путь до него.
  useEffect(() => {
    if (!focus) return
    const state = useEditor.getState()
    for (const dir of state.closed) if (hiddenBy(focus, [dir], state.folders, recentKey)) toggleFolder(dir)
  }, [focus, toggleFolder])

  useLayoutEffect(() => {
    knownRows.current = visible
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
    const max = contentSpan(countRef.current, ROW, metrics.current.head + metrics.current.tail) - view
    const travel = Math.max(1, railH - thumbDraw.current)
    el.scrollTop = state.top + ((event.clientY - state.y) / travel) * max
  }

  const onThumbXDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = listRef.current
    if (!el) return
    dragX.current = { x: event.clientX, left: el.scrollLeft }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    thumbXRef.current?.classList.add('dragging')
    reveal()
  }

  const onThumbXMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragX.current
    const el = listRef.current
    const rail = railXRef.current
    const thumb = thumbXRef.current
    if (!state || !el || !rail || !thumb) return
    const max = el.scrollWidth - el.clientWidth
    const travel = Math.max(1, rail.clientWidth - thumb.getBoundingClientRect().width)
    el.scrollLeft = state.left + ((event.clientX - state.x) / travel) * max
  }

  const onThumbXUp = () => {
    dragX.current = null
    thumbXRef.current?.classList.remove('dragging')
    reveal()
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
          const row = knownRows.current[index]
          if (!row) return
          if (index < first) {
            above += 1
            return
          }
          if (index >= last) return
          exits.push({ row, index })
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

  const placed = motion.exits.length ? placeExits(visible, motion.exits, motion.above) : null
  countRef.current = placed ? placed.length : visible.length
  const rows = placed
    ? placed.slice(span.start, span.end)
    : visible.slice(span.start, span.end).map((row) => ({ row, leaving: false }))
  const anchor = focus ?? selected.at(-1) ?? null
  const anchorShown = anchor !== null && rows.some((item) => item.row.id === anchor)

  // Активная направляющая: вертикальная линия под папкой, в которой лежит выбранный файл. Её рисуют все строки
  // этой папки, включая вложенные: у них номер колонки совпадает с глубиной папки.
  const lit = useMemo(() => {
    if (view !== 'tree' || anchor === null) return null
    const at = visible.findIndex((row) => row.id === anchor)
    const track = visible[at]
    if (!track || track.kind !== 'track') return null
    let from = at - 1
    while (from >= 0 && !(visible[from]!.kind === 'folder' && visible[from]!.depth < track.depth)) from -= 1
    const folder = visible[from]
    if (!folder) return null
    const ids = new Set<string>()
    for (let index = from + 1; index < visible.length && visible[index]!.depth > folder.depth; index += 1) ids.add(visible[index]!.id)
    return { ids, col: folder.depth }
  }, [visible, anchor, view])
  const litOf = (id: string): number => (lit?.ids.has(id) ? lit.col : -1)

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
        if (useEditor.getState().folders.length) await refreshSource()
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
  const hasBroken = tracks.some((track) => track.error)
  // Кнопки строки папки: обновить и «фильтры» (сортировка, скрытие битых файлов, действия с папкой).
  const folderTools = (
    <>
      <Hint label={refreshTip} align="end">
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
      <ToolMenu label={pack.sort} disabled={!tracks.length && !sourceDir} align="end" pressed={sort !== 'open' || hideBroken} icon={<FilterIcon />}>
        <DropdownMenuRadioGroup value={sort} onValueChange={(value) => setSort(value as SideSort)}>
          {sorts.map((item) => (
            <DropdownMenuRadioItem key={item.id} value={item.id}>
              {item.icon}
              {item.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={hideBroken} disabled={!hasBroken && !hideBroken} onCheckedChange={(next) => setHideBroken(next)}>
          <EyeOffIcon />
          {pack.hideBroken}
        </DropdownMenuCheckboxItem>
      </ToolMenu>
    </>
  )

  // Действия со списком целиком: в фильтре им не место, они в контекстном меню шапки списка и пустого места списка.
  // У папок свои «в проводнике» и «копировать путь» (FolderMenuContent), здесь они относятся к папке-источнику.
  const listMenu = (
    <ContextMenuContent>
      <ContextMenuItem disabled={!sourceDir} onSelect={() => void openSource()}>
        <FolderIcon />
        {pack.folderInExplorer}
      </ContextMenuItem>
      <ContextMenuItem disabled={!sourceDir} onSelect={() => void copySourceDir()}>
        <CopyIcon />
        {pack.copyFolderPath}
      </ContextMenuItem>
      <ContextMenuItem disabled={!tracks.length} onSelect={() => void copyAllPaths()}>
        <FileIcon />
        {pack.copyFilePaths}
      </ContextMenuItem>
    </ContextMenuContent>
  )

  // Шапка списка (счётчик, обновить, фильтр, очистить) только в виде «список» и не на стартовом экране.
  const barOpen = view === 'list' && !startScreen

  return (
    <aside className="sidebar" aria-hidden={collapsed} inert={collapsed ? true : undefined}>
      <button type="button" className="sidebar-search sidebar-new" aria-label={pack.addFiles} aria-keyshortcuts={ariaChord(newKey) || undefined} onClick={() => openNewPicker(pack)}>
        <PlusIcon />
        <span>{pack.newItem}</span>
        {newKey ? <ShortcutKeys className="sidebar-search-key" shortcut={formatChord(newKey)} /> : null}
      </button>
      <button type="button" className="sidebar-search" aria-label={pack.searchLong} aria-keyshortcuts={ariaChord(paletteKey) || undefined} onClick={onPalette}>
        <SearchIcon />
        <span>{pack.search}</span>
        {paletteKey ? <ShortcutKeys className="sidebar-search-key" shortcut={formatChord(paletteKey)} /> : null}
      </button>
      <div className="view-bar" data-open={barOpen ? 'true' : 'false'} aria-hidden={barOpen ? undefined : true} inert={barOpen ? undefined : true}>
        <ContextMenu>
        <ContextMenuTrigger asChild>
        <div className="view-tools">
          {folderTools}
          <Hint label={pack.clearList} align="end">
            <button type="button" className="icon-btn" aria-label={pack.clearList} disabled={!tracks.length && !loading} onClick={requestClear}>
              <ClearListIcon />
            </button>
          </Hint>
          <span className="list-head-label">
            <span className={reading ? 'head-spin on' : 'head-spin'}>
              <span>
                <span className="list-spinner" role={reading ? 'status' : undefined} aria-label={reading ? pack.reading : undefined} aria-hidden={reading ? undefined : true} />
              </span>
            </span>
          </span>
        </div>
        </ContextMenuTrigger>
        {listMenu}
        </ContextMenu>
      </div>
      <div className="list-pane">
      <div
        className="list-body"
        data-view={view}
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
            // ПКМ по папке или сегменту компактной цепочки: своё меню. Остальное — мимо строки, меню не открываем.
            const part = target instanceof Element ? target.closest('[data-folder-dir]') : null
            if (part instanceof HTMLElement) {
              menuPathRef.current = null
              setMenuPath(null)
              setMenuList(false)
              setMenuFolder({
                dir: part.dataset.folderDir ?? '',
                toggleDir: part.dataset.folderToggle ?? part.dataset.folderDir ?? '',
                path: part.dataset.folderPath ?? '',
                name: part.dataset.folderName ?? '',
                open: part.dataset.folderOpen === '1',
                closable: part.dataset.folderClosable === '1'
              })
              return
            }
            // Мимо строк: меню всего списка.
            menuPathRef.current = null
            setMenuPath(null)
            setMenuFolder(null)
            setMenuList(true)
            return
          }
          setMenuList(false)
          setMenuFolder(null)
          menuPathRef.current = path
          setMenuPath(path)
        }}
      >
      {view === 'tree' ? (
        <StickyFolders
          ref={stickyRef}
          rows={visible}
          scroll={() => scrollRef.current}
          head={() => metrics.current.head}
          limit={() => Math.max(1, Math.floor(metrics.current.view / ROW / STICKY_SHARE))}
          render={(row, level, index) => (
            <FolderRow
              row={row}
              dirty={dirty.has(row.dir)}
              tools={folderTools}
              toolCount={2}
              lit={litOf(row.id)}
              leaving={false}
              entering={false}
              loading={row.root && loadingDirs.includes(row.dir)}
              stuck={(toggleToo) => {
                const el = listRef.current
                if (!el) return
                const top = Math.max(0, (index - level) * ROW)
                // Пока папка стоит на своём месте, слот ведёт себя как обычная строка: клик раскрывает и сворачивает.
                if (el.scrollTop <= top) toggleFolder(row.dir)
                else if (toggleToo) {
                  el.scrollTop = top
                  toggleFolder(row.dir)
                } else el.scrollTo({ top, behavior: 'smooth' })
              }}
            />
          )}
        />
      ) : null}
      <div ref={canvasRef} className="track-canvas">
      <ul ref={windowRef} className="track-window" role="listbox" aria-multiselectable="true" aria-label={pack.tracks}>
        {rows.map(({ row, leaving }, i) =>
          row.kind === 'folder' ? (
            <FolderRow
              key={row.id}
              row={row}
              dirty={dirty.has(row.dir)}
              tools={folderTools}
              toolCount={2}
              lit={litOf(row.id)}
              leaving={leaving}
              entering={motion.entered.has(row.id)}
              loading={row.root && loadingDirs.includes(row.dir)}
            />
          ) : (
            <TrackRow
              key={row.id}
              track={row.track}
              plan={planFor(row.id)}
              active={picked.has(row.id)}
              leaving={leaving}
              entering={motion.entered.has(row.id)}
              tabIndex={anchorShown ? (row.id === anchor ? 0 : -1) : i === 0 ? 0 : -1}
              pos={span.start + i + 1}
              size={visible.length}
              showFormat={showFormat}
              depth={row.depth}
              lit={litOf(row.id)}
              onPick={pick}
            />
          )
        )}
      </ul>
      </div>
      </div>
      </ContextMenuTrigger>
      {menuFolder ? (
        <FolderMenuContent target={menuFolder} />
      ) : menuList ? (
        listMenu
      ) : (
        <TrackMenuContent path={menuPath} group={menuPath !== null && picked.has(menuPath) && selected.length > 1} broken={menuBroken} />
      )}
      </ContextMenu>
      <div className={edges.bottom ? 'list-edge bottom on' : 'list-edge bottom'} />
      {overflow ? (
        <div ref={railRef} className={`${barOn ? 'list-rail live' : 'list-rail'}${overflowX ? ' cross' : ''}`}>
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
      {overflowX ? (
        <div ref={railXRef} className={`${barOn ? 'list-rail-x live' : 'list-rail-x'}${overflow ? ' cross' : ''}`}>
          <div
            ref={thumbXRef}
            className="list-thumb-x"
            onPointerEnter={() => {
              overThumb.current = true
              window.clearTimeout(hideTimer.current)
            }}
            onPointerLeave={() => {
              overThumb.current = false
              reveal()
            }}
            onPointerDown={onThumbXDown}
            onPointerMove={onThumbXMove}
            onPointerUp={onThumbXUp}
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

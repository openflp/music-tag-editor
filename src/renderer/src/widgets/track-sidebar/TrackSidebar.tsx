import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, startTransition, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { dirsOf } from '@/features/editor/lib/folders'
import { flushSync } from 'react-dom'
import { copyAllPaths, copySourceDir } from '@/features/editor/lib/copy'
import { currentReadEpoch, dirtyTreeDirs, isStartScreen, trackPlans, useEditor, type TrackVm } from '@/features/editor/model/store'
import { buildRows, hiddenBy, type TreeRow } from '@/features/editor/lib/folders'
import { useSideView } from '@/features/editor/lib/side-view'
import { recentKey } from '@/features/editor/lib/recent-folders'
import { ariaChord, formatChord, usePrefs, useShortcut } from '@/features/settings/prefs'
import { TrackPreview } from './TrackPreview'
import { openNewPicker } from '@/widgets/chrome/new-picker'
import { DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu'
import { ShortcutKeys } from '@/components/ui/kbd'
import { Hint } from '@/components/ui/tooltip'
import { snapPx } from '@/shared/lib/snap'
import { ClearListIcon, CopyIcon, EyeOffIcon, FileIcon, FilterIcon, FolderIcon, PlusIcon, RefreshStopIcon, SearchIcon } from '@/shared/ui/icons'
import { useI18n, intlLocale } from '@/shared/i18n'
import { virtualRange } from '@/shared/ui/scroll-metrics'
import { BULK_ROWS, LIST_TAIL, OVERSCAN, ROW, Row, STICKY_SHARE, SideSort, WINDOW_STEP, compareKeys, holdOrder, placeExits, readSort, treePositions, writeSort, STICKY_MAX, samePaths, sortKey } from './list-model'
import { FolderMenuContent, FolderRow, FolderTarget } from './FolderRow'
import { SORT_ICON, ToolMenu } from './ToolMenu'
import { smoothWheel } from './smooth-wheel'
import { holdHover } from './hover-hold'
import { StickyFolders, StickyHandle } from './StickyFolders'
import { TrackMenuContent } from './TrackMenu'
import { TrackRow } from './TrackRow'
import { useListMotion, useMotionScroll } from './use-list-motion'
import { useScrollbars } from './use-scrollbars'
import { useViewMorph } from './use-view-morph'
import { useFolderMorph } from './use-folder-morph'
import { useTyping } from './use-typing'

// The Russian text is a key: notify() translates it through the dictionary in @/shared/i18n (refreshFailed).
const MSG = {
  refreshFailed: 'Не удалось обновить список'
} as const

export function TrackSidebar({ loading, collapsed = false, onPalette }: { loading: boolean; collapsed?: boolean; onPalette: () => void }) {
  const tracks = useEditor((state) => state.tracks)
  const selected = useEditor((state) => state.selected)
  const planFor = useEditor(trackPlans)
  const dirty = useEditor(dirtyTreeDirs)
  const folders = useEditor((state) => state.folders)
  const closed = useEditor((state) => state.closed)
  const toggleFolder = useEditor((state) => state.toggleFolder)
  const cancelLoad = useEditor((state) => state.cancelLoad)
  const requestClear = useEditor((state) => state.requestClear)
  const loadingDirs = useEditor((state) => state.loadingDirs)
  const rescan = useEditor((state) => state.rescan)
  const openSource = useEditor((state) => state.openSource)
  const sourceDir = useEditor((state) => state.sourceDir)
  const startScreen = useEditor(isStartScreen)
  const select = useEditor((state) => state.select)
  const setListOrder = useEditor((state) => state.setListOrder)
  const hideBroken = useEditor((state) => state.hideBroken)
  const setHideBroken = useEditor((state) => state.setHideBroken)
  const focus = useEditor((state) => state.focus)
  const saving = useEditor((state) => state.saving)
  const renaming = useEditor((state) => state.renaming)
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
  const showPreview = usePrefs().showPreview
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
  const [sort, setSort] = useState<SideSort>(readSort)
  // Переключатель дерево/список живёт в titlebar (над сайдбаром), здесь только читаем вид.
  const view = useSideView()
  const [span, setSpan] = useState({ start: 0, end: 32 })
  const spanRef = useRef(span)
  const countRef = useRef(0)
  spanRef.current = span
  const listRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef<StickyHandle>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLUListElement>(null)
  const scrollRef = useRef(0)
  const orderRef = useRef<readonly Row[]>([])
  // head — отступ над первой строкой (padding-top .track-list), tail — под последней; строка i начинается на head + i × ROW.
  const metrics = useRef({ view: 0, rail: 0, head: LIST_TAIL, tail: LIST_TAIL })
  const bars = useScrollbars({ listRef, metrics, countRef, scrollRef })
  const { edges, overflow, barOn, scheduleThumb, reveal } = bars

  const pick = useCallback(
    (path: string, event: ReactMouseEvent) => {
      if (event.shiftKey) select(path, 'range')
      else if (event.ctrlKey || event.metaKey) select(path, 'toggle')
      else select(path, 'single')
    },
    [select]
  )

  const [tabFolder, setTabFolder] = useState<string | null>(null)
  useEffect(() => setTabFolder(null), [focus])

  const menuBroken = useMemo(
    () => (menuPath ? Boolean(tracks.find((track) => track.path === menuPath)?.error) : false),
    [menuPath, tracks]
  )

  // Пока пользователь печатает, строки не переезжают: пересортировка после выхода из поля.
  const typing = useTyping()
  const hold = typing && (sort === 'title' || sort === 'artist')
  const lastOrder = useRef<{ sort: SideSort; paths: string[] }>({ sort, paths: [] })
  const ordered = useMemo(() => {
    if (sort === 'open') return tracks
    const collator = new Intl.Collator(intlLocale(), { sensitivity: 'base', numeric: true })
    const sorted = tracks
      .map((track, index) => ({ track, index, key: sortKey(track, sort) }))
      .sort((left, right) => compareKeys(left.key, right.key, sort, collator.compare) || left.index - right.index)
      .map((item) => item.track)
    const result = hold && lastOrder.current.sort === sort ? holdOrder(sorted, lastOrder.current.paths) : sorted
    lastOrder.current = { sort, paths: result.map((track) => track.path) }
    return result
  }, [tracks, sort, pack, hold])
  const shown = useMemo(
    () => (hideBroken ? ordered.filter((track) => !track.error) : ordered),
    [ordered, hideBroken]
  )
  const visible = useMemo(
    () =>
      view === 'list'
        ? shown.map((track): TreeRow<TrackVm> => ({ kind: 'track', id: track.path, depth: 0, track }))
        : buildRows(shown, folders, closed, recentKey, pack.workspace, false, intlLocale()),
    [shown, folders, closed, pack.workspace, view]
  )
  // Полный порядок (включая скрытые) остаётся в listOrder: копирование и плеер видят все файлы.
  const orderPathsRef = useRef<string[]>([])
  // Свёрнутые папки на полный порядок не влияют: при сворачивании он не пересчитывается по всем файлам.
  const orderPaths = useMemo(() => {
    const paths =
      view === 'list'
        ? ordered.map((track) => track.path)
        : buildRows(ordered, folders, [], recentKey, '', true, intlLocale()).flatMap((row) => (row.kind === 'track' ? [row.track.path] : []))
    if (samePaths(orderPathsRef.current, paths)) return orderPathsRef.current
    orderPathsRef.current = paths
    return paths
  }, [ordered, folders, view, pack])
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
  const motion = useListMotion({ view, closed, visible, paths: nextPaths, loading, listRef })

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
      const shift = `translateY(${snapPx(start * ROW)}px)`
      if (win.style.transform !== shift) win.style.transform = shift
    }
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

  const measure = () => {
    const el = listRef.current
    if (el) {
      metrics.current.view = el.clientHeight
      // padding списка может меняться: ResizeObserver срабатывает и сюда приходит новое значение;
      // в горячем пути (scroll) этого чтения нет.
      const style = getComputedStyle(el)
      const tail = Number.parseFloat(style.paddingBottom)
      metrics.current.tail = Number.isFinite(tail) ? tail : LIST_TAIL
      const head = Number.parseFloat(style.paddingTop)
      metrics.current.head = Number.isFinite(head) ? head : LIST_TAIL
    }
    bars.measureRail()
  }

  const latest = useRef({ syncWindow, scheduleThumb, reveal, measure })
  latest.current = { syncWindow, scheduleThumb, reveal, measure }

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const hover = holdHover(el)
    const onScroll = () => {
      scrollRef.current = el.scrollTop
      // Окно строк — в том же кадре, что и scrollTop, иначе виден пустой промежуток.
      latest.current.syncWindow(true)
      stickyRef.current?.update()
      // после sticky: под курсором уже те строки, что будут на экране в этом кадре
      hover.sync()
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
      hover.dispose()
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
  }, [visible.length, sort, hideBroken, loading])

  useMotionScroll(motion, listRef, () => {
    latest.current.syncWindow(false)
    latest.current.scheduleThumb()
  })

  useViewMorph({
    view,
    focus,
    listRef,
    windowRef,
    orderRef,
    head: () => metrics.current.head,
    sync: () => {
      scrollRef.current = listRef.current?.scrollTop ?? 0
      latest.current.syncWindow(false)
      latest.current.scheduleThumb()
      stickyRef.current?.update()
    }
  })

  // К выбранному файлу едем только когда сменился focus (клик, клавиатура, история).
  // Пачки дописываются в конец и focus не трогают, поэтому прокрутка остаётся на месте.
  const scrollToRow = (index: number): boolean => {
    const list = listRef.current
    const target = orderRef.current[index]
    if (!list || !target) return false
    const top = metrics.current.head + index * ROW
    const bottom = top + ROW
    const view = metrics.current.view || list.clientHeight
    // Сверху часть списка закрыта прикреплёнными папками: у строки глубины d их не больше d.
    const limit = Math.max(1, Math.floor(view / ROW / STICKY_SHARE))
    const pinned = Math.min(target.depth, STICKY_MAX, limit)
    const highest = pinned ? Math.max(0, index - pinned) * ROW : top
    // Первая строка — до самого верха, вместе с отступом над ней.
    if (highest < list.scrollTop) list.scrollTop = index === 0 ? 0 : highest
    else if (bottom > list.scrollTop + view) list.scrollTop = bottom - view
    else return false
    scrollRef.current = list.scrollTop
    return true
  }

  // closed в зависимостях нужен только для случая «выбранный файл только что стал видимым».
  const revealed = useRef<{ focus: string | null; shown: boolean }>({ focus: null, shown: false })
  // Путь строки, на которую надо перенести фокус клавиатуры после отрисовки.
  const pendingFocus = useRef<string | null>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    const index = orderRef.current.findIndex((row) => row.id === focus)
    const before = revealed.current
    revealed.current = { focus, shown: index >= 0 }
    if (!list || !focus || index < 0 || (before.focus === focus && before.shown)) return
    if (document.activeElement?.closest('.track-row') && list.contains(document.activeElement)) pendingFocus.current = focus
    if (scrollToRow(index)) latest.current.syncWindow(false)
  }, [focus, closed])

  useFolderMorph({
    view,
    listRef,
    windowRef,
    orderRef,
    sync: () => {
      scrollRef.current = listRef.current?.scrollTop ?? 0
      latest.current.syncWindow(false)
      latest.current.scheduleThumb()
      stickyRef.current?.update()
    }
  })

  useLayoutEffect(() => {
    const path = pendingFocus.current
    if (!path) return
    const row = listRef.current?.querySelector<HTMLElement>(`.track-row[data-path="${CSS.escape(path)}"]`)
    if (!row) return
    pendingFocus.current = null
    row.focus({ preventScroll: true })
  })

  // Переход к файлу из свёрнутой папки (поиск, история) раскрывает путь до него.
  useEffect(() => {
    if (!focus) return
    const state = useEditor.getState()
    for (const dir of state.closed) if (hiddenBy(focus, [dir], state.folders, recentKey)) toggleFolder(dir)
  }, [focus, toggleFolder])

  const placed = motion.exits.length ? placeExits(visible, motion.exits, motion.above) : null
  countRef.current = placed ? placed.length : visible.length
  // Прикреплённые папки считаются по тем же строкам, что и список, включая уходящие.
  const stickyRows = useMemo(
    () => (motion.exits.length ? placeExits(visible, motion.exits, motion.above).map((item) => item.row) : visible),
    [visible, motion.exits, motion.above]
  )
  const rows = placed
    ? placed.slice(span.start, span.end)
    : visible.slice(span.start, span.end).map((row) => ({ row, leaving: false }))
  const anchor = focus ?? selected.at(-1) ?? null
  const anchorShown = anchor !== null && rows.some((item) => item.row.id === anchor)
  // Точка входа по Tab: выбранный файл, а если он вне окна, то первая строка-файл.
  // Если фокус клавиатуры оставили на папке, Tab возвращает на неё.
  const fileTab = anchorShown ? anchor : (rows.find((item) => item.row.kind === 'track' && !item.leaving) ?? rows.find((item) => !item.leaving))?.row.id
  const tabRow = tabFolder !== null && rows.some((item) => item.row.id === tabFolder && !item.leaving) ? tabFolder : fileTab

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

  const positions = useMemo(() => (view === 'tree' ? treePositions(visible) : null), [visible, view])

  const moveTo = (index: number) => {
    const row = visible[index]
    if (!row) return
    if (scrollToRow(index)) syncWindow(true)
    listRef.current?.querySelector<HTMLElement>(`[role="treeitem"][data-row-id="${CSS.escape(row.id)}"]`)?.focus({ preventScroll: true })
    if (row.kind === 'track') select(row.id, 'single')
  }

  // Клавиатура дерева. Shift+стрелки и остальное уходят общему обработчику (use-bindings).
  const onTreeKey = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    if (view !== 'tree' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const item = event.target instanceof Element ? event.target.closest('[role="treeitem"]') : null
    if (!(item instanceof HTMLElement)) return
    const index = visible.findIndex((row) => row.id === item.dataset.rowId)
    const row = visible[index]
    if (!row) return
    if (event.key === 'ArrowUp') moveTo(index - 1)
    else if (event.key === 'ArrowDown') moveTo(index + 1)
    else if (event.key === 'ArrowLeft') {
      if (row.kind === 'folder' && row.open) toggleFolder(row.dir)
      else {
        let parent = index - 1
        while (parent >= 0 && visible[parent]!.depth >= row.depth) parent -= 1
        moveTo(parent)
      }
    } else if (event.key === 'ArrowRight') {
      if (row.kind === 'folder' && !row.open) toggleFolder(row.dir)
      else if (row.kind === 'folder' && (visible[index + 1]?.depth ?? 0) > row.depth) moveTo(index + 1)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  // Выбор сегмента снимается щелчком в другом месте и переходом с клавиатуры.
  useEffect(() => {
    const clear = () => useEditor.getState().setPickedFolder(null)
    const onPointer = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target?.closest('.folder-seg, [data-slot="context-menu-content"]')) clear()
    }
    const onMove = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Tab' || event.key === 'Escape' || event.key.startsWith('Arrow')) {
        if (!document.querySelector('[data-slot="context-menu-content"]')) clear()
      }
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onMove, true)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onMove, true)
    }
  }, [])

  // F2 переименовывает папку под фокусом клавиатуры, иначе выбранный файл.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'F2' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || collapsed) return
      if (document.querySelector('[role="dialog"][data-state="open"]')) return
      const state = useEditor.getState()
      // выбранный сегмент цепочки важнее фокуса строки (у строки это всегда самая глубокая папка)
      const folder = state.pickedFolder || document.activeElement?.closest('.folder-row')?.getAttribute('data-folder-path')
      const track = state.tracks.find((item) => item.path === state.focus)
      const path = folder || (track && !track.missing ? track.path : null)
      if (!path) return
      event.preventDefault()
      // Поле имени живёт в строке списка, а рисуются только видимые строки: сначала показываем файл.
      if (!folder) {
        const index = orderRef.current.findIndex((row) => row.id === path)
        if (index >= 0) {
          if (scrollToRow(index)) latest.current.syncWindow(false)
        } else {
          for (const dir of dirsOf(path, state.folders, recentKey)) {
            if (state.closed.includes(dir)) state.toggleFolder(dir)
          }
        }
      }
      state.setPickedFolder(null)
      state.setRenaming(path)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [collapsed])

  const reload = () => {
    if (refreshing || saving) return
    setRefreshing(true)
    const token = ++reloadToken.current
    const epoch = currentReadEpoch()
    // «Стоп» меняет токен и эпоху чтения: цепочка внутри rescan дальше не идёт
    const cancelled = () => token !== reloadToken.current || epoch !== currentReadEpoch()
    const started = performance.now()
    void (async () => {
      try {
        await rescan()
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
        <DropdownMenuRadioGroup value={sort} onValueChange={(value) => { setSort(value as SideSort); writeSort(value as SideSort) }}>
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
        onPointerEnter={() => bars.hoverList(true)}
        onPointerLeave={() => bars.hoverList(false)}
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
        className={`track-list${motion.defer && motion.entered.size ? ' defer-in' : ''}${loading || motion.entered.size > BULK_ROWS ? ' bulk' : ''}${motion.fill ? ' filling' : ''}`}
        onContextMenu={(event) => {
          const target = event.target
          const row = target instanceof Element ? target.closest('.track-row') : null
          const path = row instanceof HTMLElement ? row.dataset.path : undefined
          if (!path) {
            // ПКМ по папке или сегменту компактной цепочки: своё меню. Остальное — мимо строки, меню не открываем.
            const part = target instanceof Element ? target.closest('[data-folder-dir]') : null
            if (part instanceof HTMLElement) {
              if (part.classList.contains('folder-seg')) useEditor.getState().setPickedFolder(part.dataset.folderPath || null)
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
          rows={stickyRows}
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
                  // Событие scroll придёт позже: без этого useFolderMorph снимет старое окно строк,
                  // в нём может не быть содержимого папки, и сворачивание пройдёт без анимации.
                  scrollRef.current = el.scrollTop
                  syncWindow(true)
                  stickyRef.current?.update()
                  toggleFolder(row.dir)
                } else el.scrollTo({ top, behavior: 'smooth' })
              }}
            />
          )}
        />
      ) : null}
      <div ref={canvasRef} className="track-canvas">
      <ul ref={windowRef} className="track-window" role={view === 'tree' ? 'tree' : 'listbox'} onKeyDown={onTreeKey} onFocus={(event) => {
        const item = event.target.closest<HTMLElement>('[role="treeitem"]')
        if (item) setTabFolder(item.dataset.rowId?.startsWith('dir:') ? item.dataset.rowId : null)
      }} aria-multiselectable="true" aria-label={pack.tracks}>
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
              renaming={renaming}
              item={{ level: row.depth + 1, pos: positions?.get(row.id)?.pos ?? 1, size: positions?.get(row.id)?.size ?? 1, tabIndex: row.id === tabRow ? 0 : -1 }}
            />
          ) : (
            <TrackRow
              key={row.id}
              track={row.track}
              plan={planFor(row.id)}
              active={picked.has(row.id)}
              leaving={leaving}
              entering={motion.entered.has(row.id)}
              tabIndex={row.id === tabRow ? 0 : -1}
              pos={positions?.get(row.id)?.pos ?? span.start + i + 1}
              size={positions?.get(row.id)?.size ?? visible.length}
              level={positions ? row.depth + 1 : undefined}
              showFormat={showFormat}
              depth={row.depth}
              lit={litOf(row.id)}
              onPick={pick}
              editing={renaming === row.track.path}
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
        <div ref={bars.railRef} className={barOn ? 'list-rail live' : 'list-rail'}>
          <div ref={bars.thumbRef} className="list-thumb" {...bars.thumbProps} />
        </div>
      ) : null}
      </div>
      </div>
      {showPreview ? <TrackPreview listRef={listRef} planFor={planFor} /> : null}
      </div>
    </aside>
  )
}

// Палитра команд: команды, файлы и быстрый выбор.
import { planOf } from '@/features/editor/model/helpers'
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { trackPlans, useEditor, type TrackVm } from '@/features/editor/model/store'
import { CoverImg } from '@/entities/track/cover-thumb'
import { Command, CommandDialog, CommandInput, CommandList } from '@/components/ui/command'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { ShortcutKeys } from '@/components/ui/kbd'
import { snapPx } from '@/shared/lib/snap'
import { FadeText } from '@/shared/ui/fade-text'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, CoverIcon } from '@/shared/ui/icons'
import { shownTrackArtist, shownTrackTitle, trackDirty } from '@shared/plan'
import { useI18n } from '@/shared/i18n'
import { usePaletteCommands, type PaletteCommand } from './palette-commands'
import { cancelQuickPick, commitQuickPick, useQuickPick, type QuickPickItem } from './quick-pick'
import { rankBy, scoreHay } from './palette-rank'
import { virtualRange } from '@/shared/ui/scroll-metrics'

// сколько держим содержимое палитры живым после закрытия — чуть дольше анимации закрытия (.command-glass, 260–300мс)
const PALETTE_EXIT_MS = 320

const ROW = 44

const HEAD = 32

const OVERSCAN = 16

const EMPTY_TRACKS: TrackVm[] = []

// клавиши, после которых активную строку нужно довести до видимой области
const NAV_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'])

const TAB_IDS = ['all', 'files', 'dirty', 'commands'] as const

type PaletteTab = (typeof TAB_IDS)[number]

type FileRow = {
  track: TrackVm
  title: string
  artist: string
  number: string | undefined   // было: number | undefined
  text: string
}

function isDirty(track: TrackVm, plan: ReturnType<ReturnType<typeof trackPlans>>): boolean {
  return trackDirty(planOf(track), plan)
}

function labelOf(track: TrackVm, plan: ReturnType<ReturnType<typeof trackPlans>> | null) {
  if (!plan) return { title: track.draft.title, artist: track.draft.artist, number: undefined }
  const view = planOf(track)
  return {
    title: shownTrackTitle(view, plan),
    artist: shownTrackArtist(view, plan),
    number: plan.fileName?.numbers?.[track.path]
  }
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pack } = useI18n()
  const tabs = [
    { id: 'all' as const, label: pack.all },
    { id: 'files' as const, label: pack.allFiles },
    { id: 'dirty' as const, label: pack.changed },
    { id: 'commands' as const, label: pack.commands }
  ]
  // active = открыта ИЛИ ещё проигрывает анимацию закрытия: пока окно тает,
  // список, текст и вкладка остаются как были, а не очищаются раньше времени
  const [live, setLive] = useState(open)
  useEffect(() => {
    if (open) {
      setLive(true)
      return
    }
    const id = window.setTimeout(() => setLive(false), PALETTE_EXIT_MS)
    return () => window.clearTimeout(id)
  }, [open])
  const active = open || live
  const tracks = useEditor((state) => (active ? state.tracks : EMPTY_TRACKS))
  const plans = useEditor((state) => (active ? trackPlans(state) : null))
  const select = useEditor((state) => state.select)
  const loading = useEditor((state) => (active ? state.loading : false))
  const [tab, setTab] = useState<PaletteTab>('all')
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const q = deferred.trim().toLowerCase()
  const [cursor, setCursor] = useState(0)

  // Режим выбора (quick pick): список вариантов вместо файлов и команд, см. quick-pick.ts.
  // Пока окно тает после выбора, прежний список остаётся на экране, а не подменяется командами.
  const livePick = useQuickPick()
  const [heldPick, setHeldPick] = useState(livePick)
  useEffect(() => {
    if (livePick) setHeldPick(livePick)
  }, [livePick])
  const pick = livePick ?? (open ? null : heldPick)
  const [pickCursor, setPickCursor] = useState(0)
  const pickSerial = livePick?.serial
  // Строки поиска нет, поэтому клавиатуру принимает сам контейнер списка: фокус ставится на него при открытии режима.
  const commandRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open || !livePick) return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => commandRef.current?.focus({ preventScroll: true }))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [open, pickSerial])
  useEffect(() => {
    if (!livePick) return
    setPickCursor(Math.max(0, livePick.items.findIndex((item) => item.picked)))
    // обновление списка (updateQuickPick) не сбрасывает поиск и курсор: сброс только при новом открытии
  }, [pickSerial])
  // Поиска в режиме выбора нет: вариантов мало, показываются все.
  const pickRows = pick?.items ?? []
  const pickIndex = pickRows.length ? Math.min(pickCursor, pickRows.length - 1) : -1
  const pickActive = pickIndex >= 0 ? pickRows[pickIndex] : null
  // Предпросмотр: курсор встал на вариант (в том числе при открытии на текущем значении).
  useEffect(() => {
    if (livePick && pickActive) livePick.onActive?.(pickActive)
  }, [pickSerial, pickActive?.id])
  // Любое закрытие палитры (Esc, клик мимо, сочетание клавиш) отменяет режим выбора.
  useEffect(() => {
    if (!open) cancelQuickPick()
  }, [open])
  const [span, setSpan] = useState({ start: 0, end: 24 })
  const spanRef = useRef(span)
  spanRef.current = span
  const held = useRef<RefObject<HTMLDivElement | null> | null>(null)
  // Содержимое диалога монтируется через Portal уже ПОСЛЕ layout-эффектов родителя, поэтому
  // слушатель scroll нельзя вешать по held.current.current в эффекте [open]: там ещё null.
  // Узел приходит через ref-колбэк, эффект подписки зависит от него.
  const [listEl, setListEl] = useState<HTMLDivElement | null>(null)
  const bindList = useCallback((node: HTMLDivElement | null) => {
    const ref = held.current
    if (ref) (ref as { current: HTMLDivElement | null }).current = node
    setListEl(node)
  }, [])
  const revealRef = useRef(false)
  const sheetRef = useRef<CSSStyleSheet | null>(null)
  const cssRef = useRef('')
  const geomRef = useRef({ filesTop: 0, fileCount: 0, view: 360 })

  const commands = usePaletteCommands(active)

  // Строка поиска собирается вместе с пачкой, а не на каждый символ.
  // Хвост дописывается отдельно: на 5000 файлах полный проход на каждую пачку заметно тормозит ввод.
  const catalogCache = useRef<{ tracks: TrackVm[]; plans: ReturnType<typeof trackPlans> | null; rows: FileRow[] }>({
    tracks: EMPTY_TRACKS,
    plans: null,
    rows: []
  })
  const catalog = useMemo(() => {
    if (!active) {
      catalogCache.current = { tracks: EMPTY_TRACKS, plans: null, rows: [] }
      return catalogCache.current.rows
    }
    const prev = catalogCache.current
    const grown =
      prev.plans === plans &&
      prev.tracks.length <= tracks.length &&
      prev.tracks.every((track, index) => track === tracks[index])
    const rows = grown ? prev.rows.slice(0, prev.tracks.length) : []
    const from = grown ? prev.tracks.length : 0
    for (let index = from; index < tracks.length; index += 1) {
      const track = tracks[index]
      const label = labelOf(track, plans ? plans(track.path) : null)
      rows.push({
        track,
        title: label.title,
        artist: label.artist,
        number: label.number,
        text: `${label.title} ${label.artist} ${track.draft.title} ${track.draft.artist} ${label.number ?? ''}`.toLowerCase()
      })
    }
    catalogCache.current = { tracks, plans, rows }
    return rows
  }, [active, tracks, plans])
  const pool = useMemo(() => {
    if (tab === 'commands') return [] as FileRow[]
    if (tab === 'dirty') return catalog.filter((row) => (plans ? isDirty(row.track, plans(row.track.path)) : false))
    return catalog
  }, [catalog, tab, plans])
  const rankedFiles = useMemo(() => rankBy(pool, q, (row) => row.text), [pool, q])
  const rankedCommands = useMemo(() => rankBy(commands, q, (command) => command.label.toLowerCase()), [commands, q])
  const showCommands = tab === 'all' || tab === 'commands'
  const fileCount = rankedFiles.length
  const cmdCount = showCommands ? rankedCommands.length : 0
  const fileScore = rankedFiles[0] ? scoreHay(rankedFiles[0].text, q) : 0
  const commandScore = rankedCommands[0] ? scoreHay(rankedCommands[0].label.toLowerCase(), q) : 0
  const filesLead = !q || fileScore >= commandScore
  const fileBlock = fileCount ? HEAD + fileCount * ROW : 0
  const cmdBlock = cmdCount ? HEAD + cmdCount * ROW : 0
  const total = fileBlock + cmdBlock
  const filesTop = !filesLead && cmdBlock ? cmdBlock : 0
  const cmdsTop = filesLead ? fileBlock : 0
  const hits = fileCount + cmdCount
  const activeIndex = hits ? Math.min(cursor, hits - 1) : -1
  geomRef.current.filesTop = filesTop
  geomRef.current.fileCount = fileCount

  const filterKey = `${tab}:${q}`
  const [filterMark, setFilterMark] = useState(filterKey)
  if (filterMark !== filterKey) {
    setFilterMark(filterKey)
    setCursor(0)
  }

  // сброс — только когда окно уже полностью закрыто (после анимации)
  useEffect(() => {
    if (active) return
    setQuery('')
    setTab('all')
    setCursor(0)
    setHeldPick(null)
  }, [active])

  const paint = (rowsY: number, scrollTop: number) => {
    // у заголовка нет фона (иначе на стекле видна полоса), поэтому строки обрезаются по его нижнему краю
    const filesCut = Math.max(0, scrollTop - filesTop - rowsY)
    const cmdsCut = Math.max(0, scrollTop - cmdsTop)
    const css = [
      `.command-glass .cmd-virtual{height:${total}px}`,
      // секции ставятся через top, а не transform: sticky считает положение по раскладке
      `.command-glass .cmd-vsec-files{top:${filesTop}px;height:${fileBlock}px}`,
      `.command-glass .cmd-vrows{transform:translateY(${snapPx(rowsY)}px);clip-path:inset(${filesCut}px 0 0 0)}`,
      `.command-glass .cmd-vcmds{clip-path:inset(${cmdsCut}px 0 0 0)}`,
      `.command-glass .cmd-vsec-cmds{top:${cmdsTop}px;height:${cmdBlock}px}`
    ].join('')
    if (css === cssRef.current) return
    cssRef.current = css
    if (!sheetRef.current) {
      const sheet = new CSSStyleSheet()
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      sheetRef.current = sheet
    }
    sheetRef.current.replaceSync(css)
  }

  const syncWindow = (flush: boolean) => {
    const el = held.current?.current
    if (!el) return
    const view = el.clientHeight || geomRef.current.view
    geomRef.current.view = view
    const origin = geomRef.current.filesTop + (geomRef.current.fileCount ? HEAD : 0)
    const next = virtualRange(el.scrollTop, view, geomRef.current.fileCount, ROW, OVERSCAN, origin)
    paint(next.start * ROW, el.scrollTop)
    if (spanRef.current.start === next.start && spanRef.current.end === next.end) return
    if (flush) flushSync(() => setSpan(next))
    else setSpan(next)
  }

  const latest = useRef({ syncWindow })
  latest.current = { syncWindow }

  useLayoutEffect(() => {
    latest.current.syncWindow(false)
  }, [total, filesTop, cmdsTop, fileCount, open])

  useLayoutEffect(() => {
    const el = listEl
    if (!el || !open) return
    latest.current.syncWindow(false)
    const onScroll = () => latest.current.syncWindow(true)
    el.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(() => latest.current.syncWindow(false))
    observer.observe(el)
    return () => {
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [open, listEl])

  useLayoutEffect(() => {
    const el = held.current?.current
    if (!el) return
    el.scrollTop = 0
    latest.current.syncWindow(false)
  }, [q, tab])

  const fileCountRef = useRef(fileCount)
  useLayoutEffect(() => {
    const previous = fileCountRef.current
    fileCountRef.current = fileCount
    // Курсор на команде хранится абсолютным индексом. Рост списка файлов не должен переносить его на файл.
    if (!filesLead || fileCount === previous) return
    setCursor((current) => (current > 0 && current >= previous ? current + (fileCount - previous) : current))
  }, [fileCount, filesLead])

  useLayoutEffect(() => {
    // К активной строке едем только после клавиатуры. Наведение мыши тоже меняет activeIndex,
    // но список из-под курсора двигаться не должен.
    if (!revealRef.current) return
    revealRef.current = false
    const el = held.current?.current
    if (!el || activeIndex < 0) return
    const filesFirst = filesLead || cmdCount === 0
    const rowTop = filesFirst
      ? activeIndex < fileCount
        ? filesTop + HEAD + activeIndex * ROW
        : cmdsTop + HEAD + (activeIndex - fileCount) * ROW
      : activeIndex < cmdCount
        ? cmdsTop + HEAD + activeIndex * ROW
        : filesTop + HEAD + (activeIndex - cmdCount) * ROW
    // сверху оставляем место под прилипший заголовок, чтобы он не закрывал строку
    const top = rowTop - HEAD
    const bottom = rowTop + ROW
    const view = geomRef.current.view || el.clientHeight
    if (top < el.scrollTop) el.scrollTop = top
    else if (bottom > el.scrollTop + view) el.scrollTop = bottom - view
  }, [activeIndex])

  useEffect(() => {
    return () => {
      const sheet = sheetRef.current
      if (!sheet) return
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet)
      sheetRef.current = null
    }
  }, [])

  const stepTab = (dir: -1 | 1) => {
    setTab((current) => {
      const index = tabs.findIndex((item) => item.id === current)
      return tabs[(index + dir + tabs.length) % tabs.length].id
    })
  }

  // Команда, открывшая режим выбора, возвращает true: палитра остаётся открытой.
  const runCommand = (command: PaletteCommand | undefined) => {
    if (command?.run() !== true) onClose()
  }

  const choosePick = (item: QuickPickItem | undefined) => {
    if (!item) return
    const stay = pick?.stay === true
    commitQuickPick(item)
    if (!stay) onClose()
  }

  const onPickKey = (event: React.KeyboardEvent) => {
    const count = pickRows.length
    const at = pickIndex < 0 ? 0 : pickIndex
    if (event.key === 'ArrowDown' && count) setPickCursor(Math.min(count - 1, pickIndex < 0 ? 0 : at + 1))
    else if (event.key === 'ArrowUp' && count) setPickCursor(Math.max(0, at - 1))
    else if (event.key === 'Home' && count) setPickCursor(0)
    else if (event.key === 'End' && count) setPickCursor(count - 1)
    else if (event.key === 'Enter') choosePick(pickActive ?? undefined)
    // Как в VS Code: Backspace возвращает к списку команд.
    else if (event.key === 'Backspace' && pick?.back) cancelQuickPick()
    else return
    event.preventDefault()
  }

  const choose = (index: number) => {
    if (index < 0) return
    const filesFirst = filesLead || cmdCount === 0
    if (filesFirst) {
      if (index < fileCount) {
        select(rankedFiles[index].track.path, 'single')
        onClose()
        return
      }
      runCommand(rankedCommands[index - fileCount])
      return
    }
    if (index < cmdCount) {
      runCommand(rankedCommands[index])
      return
    }
    const file = rankedFiles[index - cmdCount]
    if (!file) return
    select(file.track.path, 'single')
    onClose()
  }

  const onCommandKey = (event: React.KeyboardEvent) => {
    // Tab переключает вкладки вперёд, Shift+Tab — назад; фокус остаётся в поиске.
    if (event.key === 'Tab') {
      event.preventDefault()
      stepTab(event.shiftKey ? -1 : 1)
      return
    }
    if (!hits && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (NAV_KEYS.has(event.key)) revealRef.current = true
    const page = Math.max(1, Math.floor((geomRef.current.view || 320) / ROW) - 1)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setCursor(Math.min(hits - 1, (activeIndex < 0 ? -1 : activeIndex) + 1))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setCursor(Math.max(0, (activeIndex < 0 ? 0 : activeIndex) - 1))
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setCursor(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      setCursor(hits - 1)
      return
    }
    if (event.key === 'PageDown') {
      event.preventDefault()
      setCursor(Math.min(hits - 1, (activeIndex < 0 ? 0 : activeIndex) + page))
      return
    }
    if (event.key === 'PageUp') {
      event.preventDefault()
      setCursor(Math.max(0, (activeIndex < 0 ? 0 : activeIndex) - page))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      choose(activeIndex)
    }
  }

  const fileCursor = (index: number) => (filesLead || cmdCount === 0 ? index : cmdCount + index)
  const commandCursor = (index: number) => (filesLead || cmdCount === 0 ? fileCount + index : index)
  const windowRows = rankedFiles.slice(span.start, span.end)
  const fileHeading = tab === 'dirty' ? pack.changed : pack.files

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={pack.palette}
      description={pack.searchLong}
      className="command-glass"
    >
      <Command ref={commandRef} tabIndex={-1} shouldFilter={false} onKeyDown={pick ? onPickKey : onCommandKey}>
        {pick ? null : (
        <div className="cmd-search">
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={pack.searchLong}
            aria-label={pack.searchLong}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
              const input = event.currentTarget
              const start = input.selectionStart ?? 0
              const end = input.selectionEnd ?? 0
              if (start !== end) return
              if (event.key === 'ArrowLeft' && start !== 0) return
              if (event.key === 'ArrowRight' && start !== input.value.length) return
              event.preventDefault()
              stepTab(event.key === 'ArrowLeft' ? -1 : 1)
            }}
          />
        </div>
        )}
        {pick ? (
          pick.title || pick.back ? (
            <div className="cmd-pick-head">
              {pick.back ? (
                <button type="button" className="cmd-tab-arrow" aria-label={pack.pickBack} onMouseDown={(event) => event.preventDefault()} onClick={() => cancelQuickPick()}>
                  <ArrowLeftIcon />
                </button>
              ) : null}
              {pick.title ? <span className="cmd-pick-title">{pick.title}</span> : null}
            </div>
          ) : null
        ) : null}
        {pick ? null : (
        <div className="cmd-tabs">
          <AxisScroll className="cmd-tabs-scroll" watch={tab}>
            {(ref) => (
              <div ref={ref} className="cmd-scroll-body cmd-tabs-body" role="tablist" aria-label={pack.sections}>
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`cmd-tab-${item.id}`}
                    className={item.id === tab ? 'cmd-tab on' : 'cmd-tab'}
                    aria-selected={item.id === tab}
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setTab(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </AxisScroll>
          <span className="cmd-tab-keys">
            <button type="button" className="cmd-tab-arrow" aria-label={pack.prevSection} onMouseDown={(event) => event.preventDefault()} onClick={() => stepTab(-1)}>
              <ArrowLeftIcon />
            </button>
            <button type="button" className="cmd-tab-arrow" aria-label={pack.nextSection} onMouseDown={(event) => event.preventDefault()} onClick={() => stepTab(1)}>
              <ArrowRightIcon />
            </button>
          </span>
        </div>
        )}
        {pick ? (
          <AxisScroll className="cmd-results" shade watch={`pick:${pickSerial}`}>
            {(ref) => (
              <CommandList ref={ref} className="cmd-scroll-body">
                {pickRows.length === 0 ? (
                  <div data-slot="command-empty">
                    <span className="cmd-empty-title">{pack.noResults}</span>
                    <span className="cmd-empty-hint">{pack.noResultsHint}</span>
                  </div>
                ) : (
                  <div className="cmd-pick" role="listbox" aria-label={pick.title ?? pick.placeholder}>
                    {pickRows.map((item, index) => {
                      const on = index === pickIndex
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="cmd-row"
                          role="option"
                          aria-selected={on}
                          data-selected={on ? 'true' : 'false'}
                          ref={on ? (node) => node?.scrollIntoView({ block: 'nearest' }) : undefined}
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseEnter={() => setPickCursor(index)}
                          onClick={() => choosePick(item)}
                        >
                          {item.icon ? (
                            <span className="cmd-glyph" aria-hidden="true">
                              {item.icon}
                            </span>
                          ) : null}
                          <FadeText className="cmd-label">{item.label}</FadeText>
                          {item.description ? <span className="cmd-desc">{item.description}</span> : null}
                          {item.shortcut ? (
                            <span className="cmd-keys">
                              <ShortcutKeys shortcut={item.shortcut} />
                            </span>
                          ) : null}
                          {item.picked ? (
                            <span className="cmd-mark" aria-label="✓">
                              <CheckIcon />
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                )}
              </CommandList>
            )}
          </AxisScroll>
        ) : (
        <AxisScroll className="cmd-results" shade watch={tab} extent={total} smooth={loading}>
          {(ref) => {
            held.current = ref
            return (
            <CommandList ref={bindList} className="cmd-scroll-body">
              {total === 0 ? (
                <div data-slot="command-empty">
                  <span className="cmd-empty-title">{loading ? pack.loadingList : pack.noResults}</span>
                  <span className="cmd-empty-hint">{pack.noResultsHint}</span>
                </div>
              ) : (
                <div className="cmd-virtual" role="listbox" aria-label={pack.files}>
                  {fileCount ? (
                    <div className="cmd-vsec cmd-vsec-files">
                    <div className="cmd-vhead">
                      <span className="cmd-heading-label">
                        {fileHeading}
                        {loading ? <span className="cmd-spinner" role="status" aria-label={pack.loadingList} /> : null}
                      </span>
                    </div>
                  <div className="cmd-vrows">
                    {windowRows.map((row, offset) => {
                      const index = span.start + offset
                      const cover = row.track.draftCover
                      const on = fileCursor(index) === activeIndex
                      return (
                        <button
                          key={row.track.path}
                          type="button"
                          className="cmd-row"
                          role="option"
                          aria-selected={on}
                          data-selected={on ? 'true' : 'false'}
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseEnter={() => {
                            revealRef.current = false
                            setCursor(fileCursor(index))
                          }}
                          onClick={() => choose(fileCursor(index))}
                        >
                          {cover ? (
                            <CoverImg cover={cover} className="cmd-glyph" iconSize={15} />
                          ) : (
                            <span className="cmd-glyph" aria-hidden="true">
                              <CoverIcon />
                            </span>
                          )}
                          <FadeText className="cmd-label">
                            {row.title}
                            {row.number ? ` %n% ${row.number}` : ''}
                            {row.artist ? ` — ${row.artist}` : ''}
                          </FadeText>
                        </button>
                      )
                    })}
                  </div>
                    </div>
                  ) : null}
                  {cmdCount ? (
                    <div className="cmd-vsec cmd-vsec-cmds">
                    <div className="cmd-vhead">{pack.commands}</div>
                    <div className="cmd-vcmds">
                      {rankedCommands.map((command, index) => {
                        const on = commandCursor(index) === activeIndex
                        return (
                          <button
                            key={command.id}
                            type="button"
                            className="cmd-row"
                            role="option"
                            aria-selected={on}
                            data-selected={on ? 'true' : 'false'}
                            onMouseDown={(event) => event.preventDefault()}
                            onMouseEnter={() => {
                              revealRef.current = false
                              setCursor(commandCursor(index))
                            }}
                            onClick={() => choose(commandCursor(index))}
                          >
                            <span className="cmd-glyph" aria-hidden="true">
                              {command.icon}
                            </span>
                            <FadeText className="cmd-label">{command.label}</FadeText>
                            {command.shortcut ? (
                              <span className="cmd-keys">
                                <ShortcutKeys shortcut={command.shortcut} />
                              </span>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                    </div>
                  ) : null}
                </div>
              )}
            </CommandList>
            )
          }}
        </AxisScroll>
        )}
        <div className="cmd-foot" aria-hidden="true">
          <span>
            <KbdGroup><Kbd>↑</Kbd><Kbd>↓</Kbd></KbdGroup>
            {pack.footSelect}
          </span>
          <span>
            <Kbd>Enter</Kbd>
            {pack.footOpen}
          </span>
          {pick ? null : (
            <span>
              <Kbd>Tab</Kbd>
              {pack.tabHint}
            </span>
          )}
          {pick?.back ? (
            <span>
              <Kbd>Backspace</Kbd>
              {pack.footBack}
            </span>
          ) : null}
          <span>
            <Kbd>Esc</Kbd>
            {pack.footClose}
          </span>
        </div>
      </Command>
    </CommandDialog>
  )
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Popover } from 'radix-ui'
import { baseName, formatBadge, formatBitrate, formatDuration, formatRate } from '@/entities/track/lib'
import { draftCount, dirtyCount, editorPlan, historyEntries, selectionTracks, useEditor } from '@/features/editor/model/store'
import { shownTrackTitle, trackDirty } from '@shared/plan'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { copyTracks } from '@/features/editor/lib/copy'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Hint } from '@/components/ui/tooltip'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { fileOffsets, fileRange, readSaveMetrics } from './save-layout'
import { FadeText } from '@/shared/ui/fade-text'
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, CloseIcon, CopyIcon, FileIcon, FolderOutIcon, MoreIcon, RedoIcon, RestoreIcon, SearchIcon, TrashIcon, UndoIcon } from '@/shared/ui/icons'
import { ariaChord, formatChord, getPrefs, useShortcut } from '@/features/settings/prefs'
import { fileWord, tr, useI18n } from '@/shared/i18n'

function ErrorScroll({ watch, children }: { watch: number; children: ReactNode }) {
  const { pack } = useI18n()
  const [overflow, setOverflow] = useState({ x: false, y: false })
  const [edges, setEdges] = useState({ top: false, right: false, bottom: false, left: false })
  const [barOn, setBarOn] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const railYRef = useRef<HTMLDivElement>(null)
  const railXRef = useRef<HTMLDivElement>(null)
  const thumbYRef = useRef<HTMLDivElement>(null)
  const thumbXRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<CSSStyleSheet | null>(null)
  const hideTimer = useRef(0)
  const drag = useRef<{ axis: 'x' | 'y'; pointer: number; start: number } | null>(null)
  const overThumb = useRef(false)
  const overList = useRef(false)
  const barOnRef = useRef(false)

  const placeThumb = () => {
    const el = listRef.current
    if (!el) return
    const maxY = el.scrollHeight - el.clientHeight
    const maxX = el.scrollWidth - el.clientWidth
    const next = { y: maxY > 1, x: maxX > 1 }
    const edge = {
      top: next.y && el.scrollTop > 2,
      bottom: next.y && maxY - el.scrollTop > 2,
      left: next.x && el.scrollLeft > 2,
      right: next.x && maxX - el.scrollLeft > 2
    }
    setOverflow((prev) => (prev.x === next.x && prev.y === next.y ? prev : next))
    setEdges((prev) => (prev.top === edge.top && prev.right === edge.right && prev.bottom === edge.bottom && prev.left === edge.left ? prev : edge))
    if (!sheetRef.current) {
      const sheet = new CSSStyleSheet()
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      sheetRef.current = sheet
    }
    let yRule = ''
    let xRule = ''
    const railY = railYRef.current
    const thumbY = thumbYRef.current
    if (next.y && railY && thumbY) {
      const track = railY.clientHeight
      const height = Math.max(48, Math.min(track, (el.clientHeight / el.scrollHeight) * track))
      const y = (el.scrollTop / Math.max(1, maxY)) * Math.max(0, track - height)
      yRule = `.status-thumb{height:${height}px;transform:translateY(${y}px)}`
    }
    const railX = railXRef.current
    const thumbX = thumbXRef.current
    if (next.x && railX && thumbX) {
      const track = railX.clientWidth
      const width = Math.max(48, Math.min(track, (el.clientWidth / el.scrollWidth) * track))
      const x = (el.scrollLeft / Math.max(1, maxX)) * Math.max(0, track - width)
      xRule = `.status-thumb-x{width:${width}px;transform:translateX(${x}px)}`
    }
    sheetRef.current.replaceSync(`${yRule}${xRule}`)
  }

  const reveal = () => {
    const el = listRef.current
    if (!el) return
    const can = el.scrollHeight - el.clientHeight > 1 || el.scrollWidth - el.clientWidth > 1
    if (!can) return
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

  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    placeThumb()
    const onScroll = () => {
      placeThumb()
      reveal()
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(() => placeThumb())
    observer.observe(el)
    return () => {
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [watch, overflow.x, overflow.y])

  useEffect(() => {
    return () => {
      window.clearTimeout(hideTimer.current)
      const sheet = sheetRef.current
      if (!sheet) return
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet)
      sheetRef.current = null
    }
  }, [])

  const onThumbDown = (axis: 'x' | 'y') => (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = listRef.current
    if (!el) return
    drag.current = { axis, pointer: axis === 'y' ? event.clientY : event.clientX, start: axis === 'y' ? el.scrollTop : el.scrollLeft }
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    event.currentTarget.classList.add('dragging')
    reveal()
  }

  const onThumbMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current
    const el = listRef.current
    if (!state || !el) return
    if (state.axis === 'y') {
      const rail = railYRef.current
      const thumb = thumbYRef.current
      if (!rail || !thumb) return
      const max = el.scrollHeight - el.clientHeight
      const travel = Math.max(1, rail.clientHeight - thumb.getBoundingClientRect().height)
      el.scrollTop = state.start + ((event.clientY - state.pointer) / travel) * max
      return
    }
    const rail = railXRef.current
    const thumb = thumbXRef.current
    if (!rail || !thumb) return
    const max = el.scrollWidth - el.clientWidth
    const travel = Math.max(1, rail.clientWidth - thumb.getBoundingClientRect().width)
    el.scrollLeft = state.start + ((event.clientX - state.pointer) / travel) * max
  }

  const onThumbUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null
    event.currentTarget.classList.remove('dragging')
    reveal()
  }

  const thumbHover = {
    onPointerEnter: () => {
      overThumb.current = true
      window.clearTimeout(hideTimer.current)
    },
    onPointerLeave: () => {
      overThumb.current = false
      reveal()
    },
    onPointerMove: onThumbMove,
    onPointerUp: onThumbUp
  }

  return (
    <div
      className="status-scroll"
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
      <ul ref={listRef} className="error-list" aria-label={pack.errors}>
        {children}
      </ul>
      <div className={edges.top ? 'status-edge top on' : 'status-edge top'} />
      <div className={edges.right ? 'status-edge right on' : 'status-edge right'} />
      <div className={edges.bottom ? 'status-edge bottom on' : 'status-edge bottom'} />
      <div className={edges.left ? 'status-edge left on' : 'status-edge left'} />
      {overflow.y ? (
        <div ref={railYRef} className={barOn ? `list-rail live${overflow.x ? ' cross' : ''}` : `list-rail${overflow.x ? ' cross' : ''}`}>
          <div ref={thumbYRef} className="status-thumb" onPointerDown={onThumbDown('y')} {...thumbHover} />
        </div>
      ) : null}
      {overflow.x ? (
        <div ref={railXRef} className={barOn ? `status-rail-x live${overflow.y ? ' cross' : ''}` : `status-rail-x${overflow.y ? ' cross' : ''}`}>
          <div ref={thumbXRef} className="status-thumb-x" onPointerDown={onThumbDown('x')} {...thumbHover} />
        </div>
      ) : null}
    </div>
  )
}

function useSaveState() {
  const saving = useEditor((state) => state.saving)
  const progress = useEditor((state) => state.progress)
  const writeErrors = useEditor((state) => state.writeErrors)
  return { saving, progress, writeErrors }
}

const NO_STEPS: string[] = []

function HistoryButton({
  label,
  disabled,
  icon,
  count,
  getSteps,
  onStep,
  onOnce
}: {
  label: string
  disabled: boolean
  icon: ReactNode
  /** сколько шагов в истории (дёшево, нужно для доступности кнопки) */
  count: number
  /** подписи шагов считаются только при открытом меню: на каждую букву в поле их пересчитывать нельзя */
  getSteps: () => string[]
  onStep: (index: number) => void
  onOnce: () => void
}) {
  const { pack } = useI18n()
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  // Portal/Content монтируем только после первого открытия (аудит G4), дальше он остаётся — ради анимации закрытия
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (open) setArmed(true)
  }, [open])
  const [query, setQuery] = useState('')
  const name = label.split(' · ')[0]
  const steps = useMemo(() => (open ? getSteps() : NO_STEPS), [open, count])
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setQuery('')
      }}
    >
      <Hint label={label} align="end">
        <Popover.Anchor asChild>
          <button
            type="button"
            className="icon-btn"
            aria-label={name}
            aria-expanded={open}
            disabled={disabled}
            onPointerUp={(event) => {
              if (event.button !== 0 || disabled) return
              setOpen(false)
              onOnce()
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onOnce()
            }}
            onContextMenu={(event) => {
              event.preventDefault()
              if (!disabled && count) setOpen(true)
            }}
          >
            {icon}
          </button>
        </Popover.Anchor>
      </Hint>
      {open || armed ? (
      <Popover.Portal>
        <Popover.Content
          className="hist-menu"
          align="end"
          sideOffset={6}
          aria-label={name}
          data-no-track-nav=""
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            searchRef.current?.focus()
          }}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <Command>
            <CommandInput ref={searchRef} onValueChange={setQuery} placeholder={pack.historySearch} aria-label={pack.historySearch} />
            <AxisScroll watch={`${query}:${steps.length}`} shade>
              {(ref) => (
                <CommandList ref={ref} className="cmd-scroll-body">
                  <CommandEmpty>{pack.nothingFound}</CommandEmpty>
                  <CommandGroup>
                    {steps.map((step, index) => (
                      <CommandItem
                        key={`${index}-${step}`}
                        value={`${index}\u0000${step}`}
                        keywords={[step]}
                        onSelect={() => {
                          onStep(index)
                          setOpen(false)
                        }}
                      >
                        <span className="hist-value">{step}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              )}
            </AxisScroll>
          </Command>
        </Popover.Content>
      </Popover.Portal>
      ) : null}
    </Popover.Root>
  )
}

export function TrackHeader() {
  const { locale, pack } = useI18n()
  const trackCount = useEditor((state) => state.tracks.length)
  const picked = useEditor(selectionTracks)
  const saving = useEditor((state) => state.saving)
  const reset = useEditor((state) => state.requestReset)
  const undoAllKey = useShortcut('undoAll')
  const undoAllTip = undoAllKey ? `${pack.undoAll} · ${formatChord(undoAllKey)}` : pack.undoAll
  const remove = useEditor((state) => state.remove)
  const removeSelected = useEditor((state) => state.removeSelected)
  const revealCurrent = useEditor((state) => state.revealCurrent)
  const openCurrent = useEditor((state) => state.openCurrent)
  const undoOnce = useEditor((state) => state.undoOnce)
  const redoOnce = useEditor((state) => state.redoOnce)
  const undoTo = useEditor((state) => state.undoTo)
  const redoTo = useEditor((state) => state.redoTo)
  const canUndo = useEditor((state) => state.undo.length > 0)
  const canRedo = useEditor((state) => state.redo.length > 0)
  const undoCount = useEditor((state) => state.undo.length)
  const redoCount = useEditor((state) => state.redo.length)
  const startSave = useStartSave()
  const liveDirty = useEditor((state) => dirtyCount(state))
  const drafts = useEditor((state) => draftCount(state))
  const plan = useEditor(editorPlan)
  const fileDirty = picked.some((track) =>
    trackDirty(
      {
        path: track.path,
        error: track.error,
        original: track.original,
        draft: track.draft,
        originalCover: track.originalCover,
        draftCover: track.draftCover
      },
      plan
    )
  )
  const first = picked[0]
  const number = first ? plan.fileName?.numbers?.[first.path] : undefined
  const title = picked.length === 0 ? pack.noTrack : picked.length === 1 ? shownTrackTitle({
    path: first.path,
    error: first.error,
    original: first.original,
    draft: first.draft,
    originalCover: first.originalCover,
    draftCover: first.draftCover
  }, plan) : pack.selectedN(picked.length)
  const meta = (() => {
    if (!first) return pack.pickTrack
    if (picked.length !== 1) return pack.selectedOf(picked.length, trackCount)
    const bits = [pack.selectedOne(trackCount), formatBadge(first.format)]
    if (number) bits.push(`%n% ${number}`)
    const duration = formatDuration(first.tech.durationMs)
    if (duration) bits.push(duration)
    const bitrate = formatBitrate(first.tech.bitrate)
    if (bitrate) bits.push(bitrate)
    const rate = formatRate(first.tech.sampleRate)
    if (rate) bits.push(rate)
    return bits.join(' · ')
  })()
  return (
    <header className="track-head">
      <div className="head-copy">
        <div className="head-title-row">
          <span className={fileDirty ? 'head-dirty on' : 'head-dirty'}>
            <span>
              <span className="dirty" aria-label={fileDirty ? pack.dirty : undefined} />
            </span>
          </span>
          <FadeText className="head-title">{title}</FadeText>
          <DropdownMenu>
            <Hint label={pack.fileOps}>
              <DropdownMenuTrigger asChild>
                <button type="button" className="icon-btn" aria-label={pack.fileOps} disabled={saving || !picked.length}>
                  <MoreIcon />
                </button>
              </DropdownMenuTrigger>
            </Hint>
            <DropdownMenuContent align="start" aria-label={pack.fileOps}>
              <DropdownMenuItem disabled={saving || !picked.length} onSelect={() => void revealCurrent()}>
                <FolderOutIcon />
                {pack.revealFile}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={saving || !picked.length} onSelect={() => void openCurrent()}>
                <FileIcon />
                {pack.openFile}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={saving || !picked.length} onSelect={() => void copyTracks('files')}>
                <CopyIcon />
                {picked.length > 1 ? pack.copyFiles : pack.copyFile}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={saving || !picked.length} onSelect={() => void copyTracks('paths')}>
                <CopyIcon />
                {picked.length > 1 ? pack.copyPaths : pack.copyPath}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={saving || !picked.length}
                onSelect={() => {
                  if (picked.length > 1) removeSelected()
                  else if (first) remove(first.path)
                }}
              >
                <TrashIcon />
                {picked.length > 1 ? pack.removeMany : pack.removeOne}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <span className="head-meta">{meta}</span>
      </div>
      <div className="head-actions">
        <HistoryButton
          label={pack.undoKey}
          disabled={saving || !canUndo}
          icon={<UndoIcon />}
          count={undoCount}
          getSteps={() => historyEntries(useEditor.getState(), locale).undo}
          onOnce={undoOnce}
          onStep={(index) => undoTo(undoCount - 1 - index)}
        />
        <HistoryButton
          label={pack.redoKey}
          disabled={saving || !canRedo}
          icon={<RedoIcon />}
          count={redoCount}
          getSteps={() => historyEntries(useEditor.getState(), locale).redo}
          onOnce={redoOnce}
          onStep={(index) => redoTo(redoCount - 1 - index)}
        />
        <Hint label={undoAllTip} align="end">
          <button type="button" className="icon-btn" aria-label={pack.undoAll} aria-keyshortcuts={ariaChord(undoAllKey) || undefined} onClick={reset} disabled={saving || drafts === 0}>
            <RestoreIcon />
          </button>
        </Hint>
        <Hint label={saving ? pack.saving : pack.writeTagsKey} align="end">
          <button type="button" className="icon-btn accent" aria-label={pack.writeTags} onClick={startSave} disabled={saving || liveDirty === 0}>
            <CheckIcon />
          </button>
        </Hint>
      </div>
    </header>
  )
}

const STATUS_HIDE_MS = 800
// Полоса одна на оба этапа и всегда идёт вперёд:
//  1) «Сохранение…» — подготовка (обложки и т. п.), событий записи ещё нет: плавно ползёт до PROGRESS_PREP;
//  2) «Запись N из M» — события по файлам: доля PROGRESS_PREP…100% делится поровну между файлами.
// Цель двигается скачками, а показываемое значение к ней догоняет и ползёт между событиями.
const PROGRESS_PREP = 0.1 // доля полосы на этап подготовки
const PROGRESS_PREP_CREEP_MS = 1400 // скорость ползания на этапе подготовки
const PROGRESS_CATCH_MS = 220 // постоянная времени догоняния цели
const PROGRESS_FINISH_MS = 170 // то же после окончания записи: дойти до 100%
const PROGRESS_CREEP_MS = 2600 // медленное «ползание» вперёд, пока файл ещё пишется
const PROGRESS_CREEP_SPAN = 0.6 // насколько далеко в сторону следующего шага можно ползти (доля шага)
const PROGRESS_CEILING = 0.97 // до конца записи полоса не доходит до 100%

type StatusError = { path: string; error: string; code?: string }

type StatusFrame = {
  tone: 'err' | 'busy'
  left: string
  failed: boolean
  done: boolean
  progress: { current: number; total: number } | null
  errors: StatusError[]
}

function statusSession(saving: boolean, total: number | null, errors: StatusError[]): string {
  if (errors.length) return `err:${errors.map((item) => `${item.path}\0${item.code ?? ''}\0${item.error}`).join('\n')}`
  if (total !== null) return `write:${total}`
  if (saving) return 'save'
  return ''
}

export function SidebarStatus() {
  const { pack } = useI18n()
  // pack меняется по ссылке между рендерами: в зависимости эффекта его класть нельзя (бесконечный цикл setShown)
  const packRef = useRef(pack)
  packRef.current = pack
  const { progress, writeErrors, saving } = useSaveState()
  const saveCopy = useEditor((state) => state.saveCopy)
  const notify = useEditor((state) => state.notify)
  const [expanded, setExpanded] = useState(false)
  const [closed, setClosed] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<StatusFrame | null>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const fillShown = useRef(0)
  const fillRun = useRef(0)
  const fillGoal = useRef({ ratio: 0, step: 0, saving: false, prepare: false })
  const liveRef = useRef(false)
  const [run, setRun] = useState(0)
  const copiedTimer = useRef(0)
  const hideTimer = useRef(0)
  const openRef = useRef(false)
  const session = statusSession(saving, progress ? progress.total : null, writeErrors)
  const live = Boolean(session) && closed !== session
  const failed = writeErrors.length > 0
  const counted = progress !== null && progress.current > 0
  const left = counted ? pack.writing(progress.current, progress.total) : failed ? (writeErrors.length === 1 ? pack.writeOneFail : pack.writeManyFail(writeErrors.length)) : pack.saving
  const view = shown
  const tone = view?.tone ?? 'busy'
  const frameProgress = view?.progress ?? null
  // writer шлёт progress ДО записи файла: current — номер файла, который пишется сейчас (готово current - 1).
  // current === 0 — этап подготовки («Сохранение…»), событий записи ещё не было.
  const done = Boolean(view?.done)
  const total = frameProgress?.total ?? 0
  const prepare = frameProgress !== null && frameProgress.current === 0 && !done
  const ratio = !frameProgress || total <= 0 ? 0 : done ? 1 : prepare ? 0 : PROGRESS_PREP + (1 - PROGRESS_PREP) * Math.min(1, Math.max(0, frameProgress.current - 1) / total)
  const step = prepare ? PROGRESS_PREP : total > 0 ? (1 - PROGRESS_PREP) / total : 0

  // «Закрыто» относится к одной записи. Иначе после закрытия панели следующая запись с тем же числом
  // файлов (тот же session) не показалась бы вовсе.
  useEffect(() => {
    if (!session && closed !== null) setClosed(null)
  }, [session, closed])

  useEffect(() => {
    window.clearTimeout(hideTimer.current)
    if (live) {
      setShown({
        tone: failed ? 'err' : 'busy',
        left,
        failed,
        done: false,
        progress: progress ? { current: progress.current, total: progress.total } : null,
        errors: writeErrors
      })
      // панель появляется сразу, даже если записывается один файл
      openRef.current = true
      setOpen(true)
      if (!liveRef.current) {
        liveRef.current = true
        setRun((value) => value + 1)
      }
      return
    }
    liveRef.current = false
    if (!openRef.current || closed === session) {
      openRef.current = false
      setOpen(false)
      return
    }
    // успех: дотягиваем полосу до 100% и только потом убираем панель
    setShown((prev) =>
      prev && prev.progress && !prev.done
        ? { ...prev, done: true, left: packRef.current.writing(prev.progress.total, prev.progress.total), progress: { current: prev.progress.total, total: prev.progress.total } }
        : prev
    )
    hideTimer.current = window.setTimeout(() => {
      openRef.current = false
      setOpen(false)
    }, STATUS_HIDE_MS)
    return () => window.clearTimeout(hideTimer.current)
  }, [live, session, closed, failed, left, progress, writeErrors])

  useEffect(() => {
    return () => window.clearTimeout(hideTimer.current)
  }, [])

  useEffect(() => {
    if (!view?.failed) setExpanded(false)
  }, [view?.failed])

  // Назад значение не идёт никогда; на новой записи (run) начинается с нуля.
  // transform пишется через CSSOM (el.style): это разрешено и при строгом CSP.
  fillGoal.current = { ratio, step, saving, prepare }
  const fillActive = open && frameProgress !== null
  useEffect(() => {
    const el = fillRef.current
    if (!el) return
    if (fillRun.current !== run) {
      fillRun.current = run
      fillShown.current = 0
      el.style.transform = 'scaleX(0)'
    }
    if (!fillActive) return
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      const dt = last ? Math.min(64, now - last) : 16
      last = now
      const goal = fillGoal.current
      const ceiling = goal.saving ? PROGRESS_CEILING : 1
      const target = Math.min(ceiling, goal.ratio)
      let value = fillShown.current
      if (value < target) {
        value += (target - value) * (1 - Math.exp(-dt / (goal.saving ? PROGRESS_CATCH_MS : PROGRESS_FINISH_MS)))
      } else if (goal.saving && goal.step > 0) {
        const limit = Math.min(ceiling, target + goal.step * (goal.prepare ? 0.9 : PROGRESS_CREEP_SPAN))
        if (value < limit) value += (limit - value) * (1 - Math.exp(-dt / (goal.prepare ? PROGRESS_PREP_CREEP_MS : PROGRESS_CREEP_MS)))
      }
      if (!goal.saving && target - value < 0.0005) value = target
      if (value > fillShown.current) {
        fillShown.current = value
        el.style.transform = `scaleX(${value})`
      }
      if (goal.saving || value < target) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [fillActive, run, saving])

  useEffect(() => {
    return () => window.clearTimeout(copiedTimer.current)
  }, [])

  const copyErrors = () => {
    const text = (view?.errors ?? []).map((item) => `${baseName(item.path)} — ${item.error}`).join('\n')
    if (!text) return
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1600)
    }).catch(() => notify({ kind: 'err', text: 'Не удалось скопировать ошибку' }))
  }

  return (
    <div
      className={open ? `side-status on ${tone}${expanded ? ' expanded' : ''}` : `side-status ${tone}`}
      role="status"
      aria-live="polite"
      aria-hidden={open ? undefined : true}
      inert={open ? undefined : true}
    >
      <div className="side-status-row">
        <span className="status-dot" aria-hidden="true" />
        <FadeText>{view?.left ?? ''}</FadeText>
        <div className="side-status-actions">
          {view?.failed ? (
            <button
              type="button"
              className={copied ? 'icon-btn copy-swap copied' : 'icon-btn copy-swap'}
              aria-label={copied ? pack.copied : pack.copyError}
              onClick={copyErrors}
            >
              <span className="copy-swap-icon copy">
                <CopyIcon />
              </span>
              <span className="copy-swap-icon check">
                <CheckIcon />
              </span>
            </button>
          ) : null}
          {view?.failed ? (
            <Hint label={expanded ? pack.collapseErrors : pack.showErrors}>
              <button
                type="button"
                className={expanded ? 'icon-btn side-status-toggle on' : 'icon-btn side-status-toggle'}
                aria-label={expanded ? pack.collapseErrors : pack.showErrors}
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                <ChevronDownIcon />
              </button>
            </Hint>
          ) : null}
          <Hint label={pack.close} align="end">
            <button type="button" className="icon-btn" aria-label={pack.close} onClick={() => setClosed(session)}>
              <CloseIcon size={14} />
            </button>
          </Hint>
        </div>
      </div>
      <div className={view?.progress ? 'side-progress-slot on' : 'side-progress-slot'}>
        <div>
          <div
            className="side-progress"
            role="progressbar"
            aria-valuenow={frameProgress ? Math.min(frameProgress.current, frameProgress.total) : 0}
            aria-valuemin={0}
            aria-valuemax={frameProgress?.total ?? 0}
            aria-label={pack.writeProgress}
          >
            <span ref={fillRef} className="side-progress-fill" />
          </div>
        </div>
      </div>
      {view?.failed ? (
        <div className="side-status-panel">
          <div>
            <ErrorScroll watch={view.errors.length}>
              {view.errors.map((item) => (
                <li key={item.path}>
                  <span>
                    {baseName(item.path)} — {tr(item.error)}
                  </span>
                  {item.code === 'locked' || item.code === 'readonly' ? (
                    <button type="button" className="btn" onClick={() => void saveCopy(item.path)} disabled={saving}>
                      {pack.copy}
                    </button>
                  ) : null}
                </li>
              ))}
            </ErrorScroll>
          </div>
        </div>
      ) : null}
    </div>
  )
}

// Строка изменения вида «Поле: было → стало». Пустое значение (—, ∅, «пусто») = поля не было / его убрали.
const DIFF_ARROW = /\s*(?:→|⟶|=>|->)\s*/
const DIFF_EMPTY = new Set(['', '—', '–', '-', '∅', 'пусто', '(пусто)', 'empty', '(empty)'])

type DiffLine = { label: string; from: string; to: string }

function parseDiffLine(line: string): DiffLine | null {
  const parts = line.split(DIFF_ARROW)
  if (parts.length !== 2) return null
  const head = parts[0]
  // подпись — только если до двоеточия идёт текст, а не время вроде «3:45»
  const match = head.match(/^(\D[^:→]{0,39}):\s*(.*)$/)
  const label = match ? match[1].trim() : ''
  const from = (match ? match[2] : head).trim()
  const to = parts[1].trim()
  const clean = (value: string) => (DIFF_EMPTY.has(value.toLowerCase()) ? '' : value)
  const result = { label, from: clean(from), to: clean(to) }
  return result.from || result.to ? result : null
}

function SaveLine({ line, needle }: { line: string; needle: string }) {
  const diff = parseDiffLine(line)
  if (!diff) {
    const sign = /^\+\s/.test(line) ? ' add' : /^[-−–]\s/.test(line) ? ' del' : ''
    return (
      <li className={`save-line${sign}`}>
        <Marked text={line} needle={needle} />
      </li>
    )
  }
  return (
    <li className={diff.label ? 'save-line diff' : 'save-line diff solo'}>
      {diff.label ? (
        <span className="diff-label" title={diff.label}>
          <Marked text={diff.label} needle={needle} />
        </span>
      ) : null}
      <span className="diff-values">
        {diff.from ? (
          <del className="diff-old">
            <Marked text={diff.from} needle={needle} />
          </del>
        ) : null}
        {diff.from && diff.to ? (
          <span className="diff-arrow" aria-hidden="true">
            →
          </span>
        ) : null}
        {diff.to ? (
          <ins className="diff-new">
            <Marked text={diff.to} needle={needle} />
          </ins>
        ) : null}
      </span>
    </li>
  )
}

// Текст с подсветкой совпадений поиска (тот же .settings-mark, что в поиске окна настроек).
// soft: точки переноса <wbr> после _ - . и пробела: длинные имена файлов не рвутся посреди слова.
function Marked({ text, needle, soft = false }: { text: string; needle: string; soft?: boolean }) {
  const lower = text.toLowerCase()
  const parts: { value: string; hit: boolean }[] = []
  if (needle && lower.length === text.length) {
    let from = 0
    for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
      if (at > from) parts.push({ value: text.slice(from, at), hit: false })
      parts.push({ value: text.slice(at, at + needle.length), hit: true })
      from = at + needle.length
    }
    if (from < text.length) parts.push({ value: text.slice(from), hit: false })
  }
  if (!parts.length) parts.push({ value: text, hit: false })
  const body = (value: string) =>
    soft
      ? value.split(/(?<=[_\-. ])/).map((piece, index) => (
          <span key={index}>
            {piece}
            <wbr />
          </span>
        ))
      : value
  return (
    <>
      {parts.map((part, index) =>
        part.hit ? (
          <mark key={index} className="settings-mark">
            {body(part.value)}
          </mark>
        ) : (
          <span key={index}>{body(part.value)}</span>
        )
      )}
    </>
  )
}

// Окно записи открывается сразу по клику, а превью строится уже после первой отрисовки:
// пока requestSave считает список кусками, в окне крутится спиннер, а готовые файлы уже показываются (как в сайдбаре). Диалог открывается и по прогрессу в сторе,
// поэтому вызов requestSave напрямую (горячая клавиша, меню) тоже показывает окно; useStartSave лишь открывает его раньше.
let pendingSave = false
let cancelledSave = false
const pendingListeners = new Set<() => void>()

function setPendingSave(value: boolean) {
  if (pendingSave === value) return
  pendingSave = value
  pendingListeners.forEach((listener) => listener())
}

function usePendingSave() {
  return useSyncExternalStore(
    (listener) => {
      pendingListeners.add(listener)
      return () => pendingListeners.delete(listener)
    },
    () => pendingSave
  )
}

export function useStartSave() {
  const requestSave = useEditor((state) => state.requestSave)
  const dismissSave = useEditor((state) => state.dismissSave)
  return useCallback(() => {
    if (pendingSave) return
    // Превью показывается только когда изменено больше одного файла и включено подтверждение записи
    // (то же условие в requestSave). Иначе окно со спиннером открывалось бы и сразу закрывалось.
    if (dirtyCount(useEditor.getState()) <= 1 || !getPrefs().confirmWrite) {
      requestSave()
      return
    }
    cancelledSave = false
    setPendingSave(true)
    // два кадра: окно и полоса успевают отрисоваться до подсчёта
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        void Promise.resolve()
          .then(() => requestSave())
          .catch(() => undefined)
          .finally(() => {
            setPendingSave(false)
            if (cancelledSave) dismissSave()
            cancelledSave = false
          })
      })
    )
  }, [requestSave, dismissSave])
}

// Список превью виртуальный (как в сайдбаре): в DOM только файлы у видимой части плюс запас.
const SAVE_OVERSCAN_PX = 240
const SAVE_VIEW_GUESS = 360

// Окно «Записать теги в N файлов»: превью изменений с поиском. Поиск только фильтрует показ,
// записываются ВСЕ файлы из preview.
// Меню «…» у файла в окне подтверждения: перейти к нему, показать в папке, скопировать путь или не записывать.
function SaveFileMenu({ path, disabled }: { path: string; disabled: boolean }) {
  const { pack } = useI18n()
  const select = useEditor((state) => state.select)
  const revealFile = useEditor((state) => state.revealFile)
  const notify = useEditor((state) => state.notify)
  const dismissSave = useEditor((state) => state.dismissSave)
  const excludeFromSave = useEditor((state) => state.excludeFromSave)
  const copyPath = async () => {
    try {
      await window.musicTagEditor?.copyText(path)
      notify({ kind: 'ok', text: 'Путь скопирован' })
    } catch {
      notify({ kind: 'err', text: 'Не удалось скопировать путь' })
    }
  }
  return (
    <DropdownMenu>
      <Hint label={pack.saveFileMenu} side="top" align="end" pass>
        <DropdownMenuTrigger asChild>
          <button type="button" className="icon-btn save-file-more" aria-label={pack.saveFileMenu} disabled={disabled}>
            <MoreIcon />
          </button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" aria-label={pack.saveFileMenu}>
        <DropdownMenuItem
          onSelect={() => {
            // Фокус на файле: список слева сам прокручивается к нему. Окно закрывается, чтобы файл был виден.
            select(path, 'single')
            dismissSave()
          }}
        >
          <ArrowRightIcon />
          {pack.saveGoTo}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void revealFile(path)}>
          <FolderOutIcon />
          {pack.revealFile}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copyPath()}>
          <CopyIcon />
          {pack.copyPath}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => excludeFromSave(path)}>
          <TrashIcon />
          {pack.saveSkip}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SaveDialog() {
  const { locale, pack } = useI18n()
  const preview = useEditor((state) => state.savePreview)
  const saving = useEditor((state) => state.saving)
  const previewProgress = useEditor((state) => state.savePreviewProgress)
  const expected = useEditor((state) => state.saveTotal)
  const confirmSave = useEditor((state) => state.confirmSave)
  const dismissSave = useEditor((state) => state.dismissSave)
  const [query, setQuery] = useState('')
  // Число файлов известно с самого начала: заголовок не «дрожит», пока список досчитывается.
  const count = expected ?? preview?.length ?? 0
  const needle = query.trim().toLowerCase()
  const pending = usePendingSave()
  // Превью может считаться и без useStartSave (Ctrl+S, меню): тогда признак — прогресс расчёта в сторе.
  const previewing = previewProgress !== null
  const loading = !preview && (pending || previewing)
  const shown = useMemo(
    () =>
      !preview || !needle
        ? preview
        : preview.filter((file) => file.name.toLowerCase().includes(needle) || file.lines.some((line) => line.toLowerCase().includes(needle))),
    [preview, needle]
  )
  const total = shown?.length ?? 0
  const metrics = useMemo(() => readSaveMetrics(), [])
  const layout = useMemo(() => fileOffsets((shown ?? []).map((file) => file.lines.length), metrics), [shown, metrics])
  // Положение прокрутки округляется до строки: окно меняется не чаще, чем нужно.
  const [scroll, setScroll] = useState({ row: 0, view: SAVE_VIEW_GUESS })
  const range = useMemo(
    () => fileRange(layout, scroll.row * metrics.row, scroll.view, SAVE_OVERSCAN_PX),
    [layout, scroll, metrics.row]
  )
  const scrollRef = useRef<{ current: HTMLDivElement | null } | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  // Окно обновляется синхронно, в том же кадре, что и прокрутка (flushSync): иначе при рывке (перетаскивание ползунка)
  // один кадр показывает пустое место, пока окно не доехало. В окне десятки узлов, перерисовка дешёвая.
  const onScroll = useCallback(
    (event: { currentTarget: HTMLDivElement }) => {
      const el = event.currentTarget
      const row = Math.floor(el.scrollTop / metrics.row)
      const view = el.clientHeight || SAVE_VIEW_GUESS
      flushSync(() => {
        setScroll((current) => (current.row === row && current.view === view ? current : { row, view }))
      })
    },
    [metrics.row]
  )
  // Высота холста и сдвиг окна задаются через CSSOM (inline-стили в разметке запрещены CSP), как в сайдбаре.
  useLayoutEffect(() => {
    if (canvasRef.current) canvasRef.current.style.height = `${layout[layout.length - 1] ?? 0}px`
  }, [layout])
  useLayoutEffect(() => {
    if (windowRef.current) windowRef.current.style.transform = `translateY(${layout[range.start] ?? 0}px)`
  }, [layout, range.start])
  // Новый поиск или новое превью — список с начала.
  useLayoutEffect(() => {
    scrollRef.current?.current?.scrollTo({ top: 0 })
    setScroll((current) => (current.row === 0 ? current : { ...current, row: 0 }))
  }, [needle, preview === null])
  const ru = String(locale).startsWith('ru')
  const searchLabel = ru ? 'Поиск по файлам' : 'Search files'
  const foundLabel = ru ? `Найдено файлов: ${total} из ${count}` : `Files found: ${total} of ${count}`

  useEffect(() => {
    if (!preview) setQuery('')
  }, [preview])

  return (
    <Dialog
      open={Boolean(preview) || pending || previewing}
      onOpenChange={(open) => {
        if (open || saving) return
        if (preview) {
          dismissSave()
          return
        }
        cancelledSave = true
        setPendingSave(false)
        dismissSave()
      }}
    >
      <DialogContent className="ask-dialog save-dialog" size="lg" closeLabel={pack.close} showCloseButton={!saving} data-no-track-nav="">
        <DialogHeader>
          <DialogTitle>
            {loading && expected === null ? pack.writeTags : pack.askSaveTitle(count, fileWord(count, pack))}
            {/* Место под спиннер занято всегда: заголовок не сдвигается, когда он появляется и исчезает. */}
            <span className="save-title-spin">
              {previewing ? <span className="list-spinner" role="status" aria-label={pack.refreshing} /> : null}
            </span>
          </DialogTitle>
          <DialogDescription>{loading && expected === null ? '\u00A0' : pack.askSaveBody}</DialogDescription>
        </DialogHeader>
        <DialogBody className="save-body">
          <div className="save-search">
            <SearchIcon aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchLabel}
              aria-label={searchLabel}
              spellCheck={false}
              autoComplete="off"
              disabled={loading}
            />
            {needle ? (
              <Hint label={foundLabel} align="end" pass>
                <span className="save-search-count" aria-live="polite">
                  {shown?.length ?? 0}/{count}
                </span>
              </Hint>
            ) : null}
          </div>
          <div className="save-list">
            <AxisScroll className="save-scroll" watch={`${count}:${needle}:${loading}`} extent={layout[layout.length - 1] ?? 0} shade>
              {(ref) => {
                scrollRef.current = ref
                return (
                <div ref={ref} className="save-preview" onScroll={onScroll} aria-busy={loading || previewing || undefined}>
                  {loading ? <div className="save-loading fill" role="status"><span className="cmd-spinner" aria-hidden="true" /></div> : null}
                  {needle && shown?.length === 0 ? <p className="save-empty">{pack.nothingFound}</p> : null}
                  <div ref={canvasRef} className="save-canvas">
                    <div ref={windowRef} className="save-window">
                      {shown?.slice(range.start, range.end).map((file, index) => (
                        <section key={file.path} className="save-file" data-first={range.start + index === 0 ? '' : undefined} aria-label={file.name}>
                          <div className="save-file-head">
                            <Hint label={<span>{file.name}</span>} side="top" align="start" pass>
                              <b>
                                <Marked text={file.name} needle={needle} />
                              </b>
                            </Hint>
                            <span className="save-file-count">{file.lines.length}</span>
                            <SaveFileMenu path={file.path} disabled={saving} />
                          </div>
                          <ul>
                            {file.lines.map((line, lineIndex) => (
                              <SaveLine key={`${lineIndex}-${line}`} line={line} needle={needle} />
                            ))}
                          </ul>
                        </section>
                      ))}
                    </div>
                  </div>
                </div>
                )
              }}
            </AxisScroll>
          </div>
        </DialogBody>
        <DialogFooter>
          <button type="button" className="btn" onClick={dismissSave} disabled={saving}>
            <span>{pack.cancel}</span>
          </button>
          <button type="button" className="btn primary" onClick={confirmSave} disabled={saving || loading || previewing} aria-busy={saving || undefined} autoFocus>
            <CheckIcon aria-hidden="true" />
            <span>{saving ? pack.saving : pack.write}</span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function SaveDialogs() {
  const { pack } = useI18n()
  const resetAsk = useEditor((state) => state.resetAsk)
  const closeAsk = useEditor((state) => state.closeAsk)
  const clearAsk = useEditor((state) => state.clearAsk)
  const confirmReset = useEditor((state) => state.confirmReset)
  const dismissReset = useEditor((state) => state.dismissReset)
  const confirmClose = useEditor((state) => state.confirmClose)
  const dismissClose = useEditor((state) => state.dismissClose)
  const confirmClear = useEditor((state) => state.confirmClear)
  const dismissClear = useEditor((state) => state.dismissClear)
  const [skipClearAsk, setSkipClearAsk] = useState(false)
  return (
    <>
      <Dialog open={resetAsk} onOpenChange={(open) => { if (!open) dismissReset() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askResetTitle}</DialogTitle>
            <DialogDescription>{pack.askResetBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissReset}>
              <span>{pack.keepChanges}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmReset} autoFocus>
              <RestoreIcon aria-hidden="true" />
              <span>{pack.undoAll}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={clearAsk}
        onOpenChange={(open) => {
          if (open) return
          setSkipClearAsk(false)
          dismissClear()
        }}
      >
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askClearTitle}</DialogTitle>
            <DialogDescription>{pack.askClearBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <label className="ask-skip">
              <input type="checkbox" checked={skipClearAsk} onChange={(event) => setSkipClearAsk(event.target.checked)} />
              <span>{pack.askClearSkip}</span>
            </label>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSkipClearAsk(false)
                dismissClear()
              }}
            >
              <span>{pack.cancel}</span>
            </button>
            <button
              type="button"
              className="btn danger"
              autoFocus
              onClick={() => {
                confirmClear(skipClearAsk)
                setSkipClearAsk(false)
              }}
            >
              <TrashIcon aria-hidden="true" />
              <span>{pack.clear}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={closeAsk} onOpenChange={(open) => { if (!open) dismissClose() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askCloseTitle}</DialogTitle>
            <DialogDescription>{pack.askCloseBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissClose} autoFocus>
              <span>{pack.stay}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmClose}>
              <CloseIcon aria-hidden="true" />
              <span>{pack.close}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SaveDialog />
    </>
  )
}
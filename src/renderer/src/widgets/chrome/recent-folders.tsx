import { useCallback, useEffect, useLayoutEffect, useRef, useState, type AnimationEvent, type MouseEvent } from 'react'
import { forgetRecent, getRecent, pinRecent, recentKey, useRecentFiles, useRecentFolders, type RecentFolder, type RecentKind } from '@/features/editor/lib/recent-folders'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { CloseIcon, FileIcon, FolderIcon, PinIcon, UnpinIcon } from '@/shared/ui/icons'
import { useI18n } from '@/shared/i18n'

type Phase = 'in' | 'idle' | 'out'

interface Row {
  key: string
  path: string
  name: string
  pinned: boolean
  phase: Phase
  /** Строка поднялась выше остальных: короткая подсветка. */
  moved: boolean
}

/** Страховка: если animationend не пришёл (окно скрыто, элемент не отрисован), строки всё равно доходят до конечного состояния. */
const SETTLE_MS = 700

/** Ширина блока, при которой путь скрыт стилями (@container recent в styles.css). Значения должны совпадать. */
const COMPACT_PX = 240

// как у перехода «список / дерево» (use-view-morph): старое гаснет на месте, затем проявляется новое
const LEAVE_MS = 90
const ENTER_MS = 160

const KIND_KEY = 'mte.recent-kind'

function readKind(): RecentKind {
  let stored: RecentKind = 'folders'
  try {
    if (localStorage.getItem(KIND_KEY) === 'files') stored = 'files'
  } catch {
    /* хранилище может быть закрыто */
  }
  const other: RecentKind = stored === 'files' ? 'folders' : 'files'
  return !getRecent(stored).length && getRecent(other).length ? other : stored
}

function rowOf(folder: RecentFolder, phase: Phase, moved = false): Row {
  return { key: recentKey(folder.path), path: folder.path, name: folder.name, pinned: Boolean(folder.pinned), phase, moved }
}

function settle(rows: readonly Row[]): Row[] {
  return rows
    .filter((row) => row.phase !== 'out')
    .map((row) => (row.phase === 'in' || row.moved ? { ...row, phase: 'idle' as const, moved: false } : row))
}

const isSettled = (rows: readonly Row[]) => rows.every((row) => row.phase === 'idle' && !row.moved)

function sameSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false
  for (const item of left) if (!right.has(item)) return false
  return true
}

function mergeRows(current: readonly Row[], folders: readonly RecentFolder[]): Row[] {
  const prev = current.filter((row) => row.phase !== 'out')
  const prevAt = new Map(prev.map((row, index) => [row.key, index]))
  const next = folders.map((folder) => rowOf(folder, prevAt.has(recentKey(folder.path)) ? 'idle' : 'in'))
  const live = new Set(next.map((row) => row.key))

  // Подсветка — только если ровно одна строка поднялась (открыта/закреплена), а ничего не удалялось.
  const removing = prev.some((row) => !live.has(row.key))
  const up = next.filter((row, index) => {
    const before = prevAt.get(row.key)
    return before !== undefined && before > index
  })
  const first = up[0]
  if (!removing && up.length === 1 && first) first.moved = true

  // Уходящие строки остаются на своих местах и сворачиваются на месте, а не прыгают в конец.
  current.forEach((row, at) => {
    if (live.has(row.key)) return
    next.splice(Math.min(at, next.length), 0, row.phase === 'out' ? row : { ...row, phase: 'out', moved: false })
  })
  return next
}

/** После удаления с клавиатуры фокус не теряется, а переходит на соседнюю строку. */
function focusNeighbor(button: HTMLElement): void {
  if (document.activeElement !== button) return
  const item = button.closest<HTMLElement>('.recent-item')
  if (!item) return
  for (const sibling of [item.nextElementSibling, item.previousElementSibling]) {
    if (!(sibling instanceof HTMLElement) || sibling.dataset.phase === 'out') continue
    const target = sibling.querySelector<HTMLElement>('.recent-row')
    if (target) {
      target.focus({ preventScroll: true })
      return
    }
  }
}

interface ItemProps {
  row: Row
  kind: RecentKind
  /** У строки что-то обрезано или скрыто: подсказка показывает полный путь. */
  clipped: boolean
  onOpen: (path: string) => void
  onAnimationEnd: (event: AnimationEvent<HTMLLIElement>) => void
}

function RecentItem({ row, kind, clipped, onOpen, onAnimationEnd }: ItemProps) {
  const { pack } = useI18n()
  const out = row.phase === 'out'
  const actionLabel = row.pinned ? pack.recentUnpin : pack.recentRemove
  // Смена значка (закрепить/открепить) анимируется, а первая отрисовка строки — нет.
  const mounted = useRef(false)
  const swapGlyph = mounted.current
  useEffect(() => {
    mounted.current = true
  }, [])

  return (
    <li
      className="recent-item"
      data-key={row.key}
      data-path={row.path}
      data-phase={row.phase}
      data-moved={row.moved}
      onAnimationEnd={onAnimationEnd}
    >
      <div className="recent-clip">
        <Hint label={row.path} side="top" align="start" pass className={clipped ? 'recent-tip' : 'recent-tip recent-tip-off'}>
          <button type="button" className="recent-row" disabled={out} onClick={() => onOpen(row.path)}>
            {kind === 'files' ? <FileIcon className="recent-icon" /> : <FolderIcon className="recent-icon" />}
            <span className="recent-copy">
              <FadeText className="recent-name">{row.name}</FadeText>
              <FadeText key={row.path} className="recent-path">
                {row.path}
              </FadeText>
            </span>
          </button>
        </Hint>
        <Hint label={actionLabel} side="top" pass>
          <button
            type="button"
            className="recent-action x-round"
            data-pinned={row.pinned}
            aria-label={`${actionLabel}: ${row.name}`}
            disabled={out}
            onClick={(event) => {
              event.stopPropagation()
              if (row.pinned) {
                pinRecent(kind, row.path, false)
                return
              }
              focusNeighbor(event.currentTarget)
              forgetRecent(kind, row.path)
            }}
          >
            {/* key на глифе: при смене закреплено/нет иконка плавно меняется, а фокус кнопки сохраняется */}
            <span key={row.pinned ? 'pin' : 'close'} className={swapGlyph ? 'recent-glyph recent-glyph-swap' : 'recent-glyph'}>
              {row.pinned ? (
                <>
                  <PinIcon className="recent-glyph-pin" />
                  <UnpinIcon className="recent-glyph-unpin" />
                </>
              ) : (
                <CloseIcon />
              )}
            </span>
          </button>
        </Hint>
      </div>
    </li>
  )
}

export function RecentFolders({ onOpen }: { onOpen: (path: string) => void }) {
  const { pack } = useI18n()
  const folderItems = useRecentFolders()
  const fileItems = useRecentFiles()
  // picked — положение переключателя (меняется сразу), kind — что показано (после угасания)
  const [kind, setKind] = useState<RecentKind>(readKind)
  const [picked, setPicked] = useState<RecentKind>(kind)
  const folders = kind === 'files' ? fileItems : folderItems
  const otherCount = (kind === 'files' ? folderItems : fileItems).length
  const leave = useRef<Animation | null>(null)
  const shownKind = useRef(kind)
  // Строки, которые уже есть при монтировании, появляются без анимации; 'in' — только для добавленных позже.
  const [rows, setRows] = useState<Row[]>(() => folders.map((folder) => rowOf(folder, 'idle')))
  const [clipped, setClipped] = useState<ReadonlySet<string>>(() => new Set())
  const [menuPath, setMenuPath] = useState<string | null>(null)
  const applied = useRef<readonly RecentFolder[]>(folders)
  const tops = useRef(new Map<string, number>())
  const frame = useRef(0)
  const sectionRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const hasRows = rows.length > 0
  const hasSection = hasRows || folderItems.length > 0 || fileItems.length > 0

  // Открытие папки поднимает её в хранилище, но на экране строки остаются на местах: папка открывается сразу,
  // а новый порядок будет виден при следующем показе списка.
  const opening = useRef(false)

  // Синхронизация со списком до отрисовки, чтобы не было кадра со старым порядком.
  useLayoutEffect(() => {
    if (applied.current === folders) return
    applied.current = folders
    if (opening.current) {
      opening.current = false
      return
    }
    setRows((current) => mergeRows(current, folders))
  }, [folders])

  // Страховочное завершение анимаций.
  useEffect(() => {
    if (isSettled(rows)) return
    const timer = window.setTimeout(() => setRows((current) => settle(current)), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [rows])

  // FLIP: плавное перемещение строк при смене порядка. Позиции считаются в координатах содержимого списка
  // (от его верха, с учётом прокрутки), поэтому прокрутка, смена размера окна, сдвиг блока и ресайз sidebar
  // не дают ложных анимаций.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const items = [...list.querySelectorAll<HTMLElement>('.recent-item')]
    const idle = items.filter((item) => item.dataset.phase === 'idle')
    if (idle.length !== items.length) return
    const base = list.getBoundingClientRect().top - list.scrollTop
    const next = new Map(idle.map((item) => [item.dataset.key ?? '', item.getBoundingClientRect().top - base]))
    const prev = tops.current
    const same = prev.size === next.size && [...next.keys()].every((key) => prev.has(key))
    if (same && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const item of idle) {
        const key = item.dataset.key ?? ''
        const dy = (prev.get(key) ?? 0) - (next.get(key) ?? 0)
        if (Math.abs(dy) < 0.5) continue
        item.animate(
          [
            { transform: `translateY(${dy}px)` },
            { transform: 'translateY(0)' }
          ],
          { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
        )
      }
    }
    tops.current = next
  })

  // Адаптация к размеру: у каких строк что-то обрезано (нужна подсказка) и есть ли за краем списка ещё строки (тень).
  const measure = useCallback(() => {
    const section = sectionRef.current
    const list = listRef.current
    if (!section || !list) return
    const narrow = section.clientWidth <= COMPACT_PX
    const next = new Set<string>()
    for (const item of list.querySelectorAll<HTMLElement>('.recent-item')) {
      let cut = narrow
      for (const part of item.querySelectorAll<HTMLElement>('.recent-name, .recent-path')) {
        if (part.dataset.fade === 'true' || part.scrollWidth > part.clientWidth + 1) cut = true
      }
      if (cut) next.add(item.dataset.key ?? '')
    }
    setClipped((prev) => (sameSet(prev, next) ? prev : next))
    list.dataset.top = String(list.scrollTop > 1)
    list.dataset.bottom = String(list.scrollHeight - list.clientHeight - list.scrollTop > 1)
  }, [])

  // Ресайз sidebar и окна даёт поток изменений размера: измеряем не чаще одного раза за кадр.
  const schedule = useCallback(() => {
    if (frame.current) return
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0
      measure()
    })
  }, [measure])

  useEffect(() => {
    const section = sectionRef.current
    const list = listRef.current
    if (!section || !list) return
    const observer = new ResizeObserver(schedule)
    observer.observe(section)
    observer.observe(list)
    list.addEventListener('scroll', schedule, { passive: true })
    measure()
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', schedule)
      window.cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [measure, schedule, hasSection])

  const choose = (next: RecentKind) => {
    if (next === picked) return
    setPicked(next)
    try {
      localStorage.setItem(KIND_KEY, next)
    } catch {
      /* хранилище может быть закрыто */
    }
    leave.current?.cancel()
    leave.current = null
    // передумали, пока старый список ещё гас: он остаётся на экране
    if (next === kind) return
    const show = () => {
      const items = getRecent(next)
      applied.current = items
      tops.current = new Map()
      setRows(items.map((folder) => rowOf(folder, 'idle')))
      setClipped(new Set())
      setKind(next)
    }
    const list = listRef.current
    if (!list || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return show()
    const run = list.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, easing: 'linear', fill: 'forwards' })
    leave.current = run
    run.onfinish = show
  }

  useLayoutEffect(() => {
    if (shownKind.current === kind) return
    shownKind.current = kind
    leave.current?.cancel()
    leave.current = null
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    listRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS, easing: 'ease-out' })
  }, [kind])

  useLayoutEffect(measure, [rows, measure])

  // Переключатель нужен, только когда есть и папки, и файлы
  const both = folderItems.length > 0 && fileItems.length > 0

  // Показанный список опустел, а другой нет: переходим на него (строки сначала доигрывают уход).
  useEffect(() => {
    if (!hasRows && !folders.length && otherCount > 0) choose(picked === 'files' ? 'folders' : 'files')
  }, [hasRows, folders.length, otherCount, picked])

  const onAnimationEnd = (event: AnimationEvent<HTMLLIElement>) => {
    const name = event.animationName
    if (name !== 'recent-in' && name !== 'recent-out' && name !== 'recent-flash') return
    const key = event.currentTarget.dataset.key
    if (!key) return
    if (name === 'recent-out') {
      setRows((current) => current.filter((row) => !(row.key === key && row.phase === 'out')))
      return
    }
    if (name === 'recent-in') {
      setRows((current) => current.map((row) => (row.key === key && row.phase === 'in' ? { ...row, phase: 'idle' } : row)))
      return
    }
    setRows((current) => current.map((row) => (row.key === key && row.moved ? { ...row, moved: false } : row)))
  }

  if (!hasSection) return null

  // Последняя папка уходит: заголовок и весь блок сворачиваются вместе с ней, а не после неё.
  const leaving = otherCount === 0 && hasRows && rows.every((row) => row.phase === 'out')
  const menuRow = rows.find((row) => row.path === menuPath && row.phase !== 'out')

  const onMenu = (event: MouseEvent<HTMLUListElement>) => {
    const target = event.target
    const item = target instanceof Element ? target.closest<HTMLElement>('.recent-item') : null
    const path = item?.dataset.path
    if (!path || item?.dataset.phase === 'out') {
      event.preventDefault()
      return
    }
    setMenuPath(path)
  }

  return (
    <section ref={sectionRef} className="recent" data-leaving={leaving || undefined} aria-labelledby="recent-title">
      <div className="recent-body">
        <div className="recent-head">
          <h2 id="recent-title" className="recent-title">
            {picked === 'files' ? pack.recentFiles : pack.recentFolders}
          </h2>
          {both ? (
          /* тот же переключатель, что «список / дерево»: data-view задаёт положение плашки */
          <div className="view-switch" role="group" aria-label={pack.recentKind} data-view={picked === 'files' ? 'tree' : 'list'}>
            <Hint label={pack.recentFolders}>
              <button type="button" className="view-opt" aria-label={pack.recentFolders} aria-pressed={picked === 'folders'} onClick={() => choose('folders')}>
                <FolderIcon />
              </button>
            </Hint>
            <Hint label={pack.recentFiles}>
              <button type="button" className="view-opt" aria-label={pack.recentFiles} aria-pressed={picked === 'files'} onClick={() => choose('files')}>
                <FileIcon />
              </button>
            </Hint>
          </div>
          ) : null}
        </div>
        <ContextMenu onOpenChange={(open) => { if (!open) setMenuPath(null) }}>
          <ContextMenuTrigger asChild>
            <ul ref={listRef} className="recent-list" onContextMenu={onMenu}>
              {rows.map((row) => (
                <RecentItem key={row.key} row={row} kind={kind} clipped={clipped.has(row.key)} onOpen={(path) => {
                opening.current = true
                onOpen(path)
              }} onAnimationEnd={onAnimationEnd} />
              ))}
            </ul>
          </ContextMenuTrigger>
          {menuRow ? (
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => pinRecent(kind, menuRow.path, !menuRow.pinned)}>
                {menuRow.pinned ? <UnpinIcon /> : <PinIcon />}
                {menuRow.pinned ? pack.recentUnpin : pack.recentPin}
              </ContextMenuItem>
              {menuRow.pinned ? null : (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem variant="destructive" onSelect={() => forgetRecent(kind, menuRow.path)}>
                    <CloseIcon />
                    {pack.recentRemove}
                  </ContextMenuItem>
                </>
              )}
            </ContextMenuContent>
          ) : null}
        </ContextMenu>
      </div>
    </section>
  )
}
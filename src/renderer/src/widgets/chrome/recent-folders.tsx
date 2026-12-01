import { useCallback, useEffect, useLayoutEffect, useRef, useState, type AnimationEvent, type MouseEvent } from 'react'
import { forgetFolder, pinFolder, recentKey, useRecentFolders, type RecentFolder } from '@/features/editor/lib/recent-folders'
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu'
import { FadeText } from '@/shared/ui/fade-text'
import { Hint } from '@/components/ui/tooltip'
import { CloseIcon, FolderIcon, PinIcon, UnpinIcon } from '@/shared/ui/icons'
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

function rowOf(folder: RecentFolder, phase: Phase, moved = false): Row {
  return { key: recentKey(folder.path), path: folder.path, name: folder.name, pinned: Boolean(folder.pinned), phase, moved }
}

function settle(rows: readonly Row[]): Row[] {
  return rows
    .filter((row) => row.phase !== 'out')
    .map((row) => (row.phase === 'in' || row.moved ? { ...row, phase: 'idle' as const, moved: false } : row))
}

const isSettled = (rows: readonly Row[]) => rows.every((row) => row.phase === 'idle' && !row.moved)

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

/** Ширина блока, при которой путь скрыт стилями (см. @container recent в styles.css). Значения должны совпадать. */
const COMPACT_PX = 240

function sameSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false
  for (const item of left) if (!right.has(item)) return false
  return true
}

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

export function RecentFolders({ onOpen }: { onOpen: (path: string) => void }) {
  const { pack } = useI18n()
  const folders = useRecentFolders()
  const [rows, setRows] = useState<Row[]>(() => folders.map((folder) => rowOf(folder, 'in')))
  const applied = useRef<readonly RecentFolder[]>(folders)
  const tops = useRef(new Map<string, number>())
  const listRef = useRef<HTMLUListElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  /** Строки, у которых что-то обрезано или скрыто: для них подсказка показывает полный путь. */
  const [clipped, setClipped] = useState<ReadonlySet<string>>(() => new Set())
  const [menuPath, setMenuPath] = useState<string | null>(null)

  // Синхронизация со списком до отрисовки, чтобы не было кадра со старым порядком.
  useLayoutEffect(() => {
    if (applied.current === folders) return
    applied.current = folders
    setRows((current) => mergeRows(current, folders))
  }, [folders])

  // Страховочное завершение анимаций.
  useEffect(() => {
    if (isSettled(rows)) return
    const timer = window.setTimeout(() => setRows((current) => settle(current)), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [rows])

  // FLIP: плавное перемещение строк при смене порядка. Позиции считаются относительно списка,
  // а прокрутка списка прибавляется, поэтому прокрутка, смена размера окна и сдвиг всего блока не дают ложных анимаций.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const nodes = [...list.querySelectorAll<HTMLElement>('[data-recent]')]
    const idle = nodes.filter((node) => node.dataset.phase === 'idle')
    if (idle.length !== nodes.length) return
    const base = list.getBoundingClientRect().top
    const next = new Map(idle.map((node) => [node.dataset.recent ?? '', node.getBoundingClientRect().top - base + list.scrollTop]))
    const prev = tops.current
    const same = prev.size === next.size && [...next.keys()].every((key) => prev.has(key))
    if (same && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const node of idle) {
        const key = node.dataset.recent ?? ''
        const dy = (prev.get(key) ?? 0) - (next.get(key) ?? 0)
        if (Math.abs(dy) < 0.5) continue
        node.animate(
          [
            { transform: `translateY(${dy}px)`, filter: 'blur(3px)' },
            { transform: 'translateY(0)', filter: 'blur(0)' }
          ],
          { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
        )
      }
    }
    tops.current = next
  })

  // Адаптация к размеру: какие строки обрезаны (нужна подсказка) и есть ли за краем списка ещё строки (тень сверху/снизу).
  const measure = useCallback(() => {
    const section = sectionRef.current
    const list = listRef.current
    if (!section || !list) return
    const narrow = section.clientWidth <= COMPACT_PX
    const next = new Set<string>()
    for (const item of list.querySelectorAll<HTMLElement>('[data-recent]')) {
      let cut = narrow
      for (const part of item.querySelectorAll<HTMLElement>('.recent-name, .recent-path')) {
        if (part.dataset.fade === 'true' || part.scrollWidth > part.clientWidth + 1) cut = true
      }
      if (cut) next.add(item.dataset.recent ?? '')
    }
    setClipped((prev) => (sameSet(prev, next) ? prev : next))
    list.dataset.top = String(list.scrollTop > 1)
    list.dataset.bottom = String(list.scrollHeight - list.clientHeight - list.scrollTop > 1)
  }, [])

  const hasRows = rows.length > 0

  useEffect(() => {
    const section = sectionRef.current
    const list = listRef.current
    if (!section || !list) return
    const observer = new ResizeObserver(measure)
    observer.observe(section)
    observer.observe(list)
    list.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', measure)
    }
  }, [measure, hasRows])

  useLayoutEffect(measure, [rows, measure])

  const onAnimationEnd = (event: AnimationEvent<HTMLLIElement>) => {
    const name = event.animationName
    if (name !== 'recent-in' && name !== 'recent-out' && name !== 'recent-flash') return
    const key = event.currentTarget.dataset.recent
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

  if (!rows.length) return null

  // Последняя папка уходит: заголовок и весь блок сворачиваются вместе с ней, а не после неё.
  const leaving = rows.every((row) => row.phase === 'out')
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
    <section ref={sectionRef} className={leaving ? 'empty-recent is-leaving' : 'empty-recent'} aria-labelledby="recent-folders-title">
      <div className="empty-recent-body">
      <h2 id="recent-folders-title" className="empty-recent-title">
        {pack.recentFolders}
      </h2>
      <ContextMenu onOpenChange={(open) => { if (!open) setMenuPath(null) }}>
        <ContextMenuTrigger asChild>
          <ul ref={listRef} className="recent-list" onContextMenu={onMenu}>
            {rows.map((row) => (
              <li
                key={row.key}
                className={row.phase === 'in' ? 'recent-item recent-in' : row.phase === 'out' ? 'recent-item recent-out' : row.moved ? 'recent-item recent-move' : 'recent-item'}
                data-recent={row.key}
                data-path={row.path}
                data-phase={row.phase}
                onAnimationEnd={onAnimationEnd}
              >
                <div className="recent-clip">
                  <Hint label={row.path} side="top" align="start" pass className={clipped.has(row.key) ? 'recent-tip' : 'recent-tip is-off'}>
                    <button
                      type="button"
                      className={row.pinned ? 'recent-row is-pinned' : 'recent-row'}
                      disabled={row.phase === 'out'}
                      onClick={() => onOpen(row.path)}
                    >
                      <FolderIcon />
                      <span className="recent-copy">
                        <FadeText className="recent-name">{row.name}</FadeText>
                        <FadeText key={row.path} className="recent-path">
                          {row.path}
                        </FadeText>
                      </span>
                    </button>
                  </Hint>
                  <Hint label={row.pinned ? pack.recentUnpin : pack.recentRemove} side="top" pass>
                    <button
                      type="button"
                      className={row.pinned ? 'recent-action is-unpin' : 'recent-action'}
                      aria-label={`${row.pinned ? pack.recentUnpin : pack.recentRemove}: ${row.name}`}
                      disabled={row.phase === 'out'}
                      onClick={(event) => {
                        event.stopPropagation()
                        if (row.pinned) {
                          pinFolder(row.path, false)
                          return
                        }
                        focusNeighbor(event.currentTarget)
                        forgetFolder(row.path)
                      }}
                    >
                      {/* key на глифе: при смене закреплено/нет иконка плавно меняется, а фокус кнопки сохраняется */}
                      <span key={row.pinned ? 'pin' : 'close'} className={row.pinned ? 'recent-glyph is-stack' : 'recent-glyph'}>
                        {row.pinned ? (
                          <>
                            <PinIcon size={14} className="glyph-pin" />
                            <UnpinIcon size={14} className="glyph-unpin" />
                          </>
                        ) : (
                          <CloseIcon />
                        )}
                      </span>
                    </button>
                  </Hint>
                </div>
              </li>
            ))}
          </ul>
        </ContextMenuTrigger>
        {menuRow ? (
          <ContextMenuContent>
            <ContextMenuItem onSelect={() => pinFolder(menuRow.path, !menuRow.pinned)}>
              {menuRow.pinned ? <UnpinIcon /> : <PinIcon />}
              {menuRow.pinned ? pack.recentUnpin : pack.recentPin}
            </ContextMenuItem>
            {menuRow.pinned ? null : (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem variant="destructive" onSelect={() => forgetFolder(menuRow.path)}>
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
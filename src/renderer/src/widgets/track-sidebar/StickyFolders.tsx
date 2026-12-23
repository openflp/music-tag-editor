// Прикреплённые папки над деревом (sticky): состав цепочки.
import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { buildStickyTree, sameChain, stickySlots, type StickySlot } from '@/features/editor/lib/sticky'
import { ROW, Row, STICKY_MAX } from './list-model'

// Прикреплённые папки: строки-родители текущего места списка остаются сверху (как sticky scroll в VS Code).
// Сам контейнер — position: sticky внутри прокручиваемого .track-list, поэтому остаётся в зоне его контекстного меню.
//
// Обновление идёт в том же кадре, что и прокрутка (из onScroll списка), иначе слот отстаёт от окна строк:
// состав цепочки меняется редко и коммитится синхронно через flushSync, чтобы на кадр не пропадала строка,
// уже ушедшая из окна, и не мигала лишняя.
// Контейнер смонтирован всегда (высота 0): появление первого слота не пересобирает дерево списка.
export interface StickyHandle {
  update: () => void
}

export const StickyFolders = forwardRef<
  StickyHandle,
  {
    rows: readonly Row[]
    scroll: () => number
    /** Отступ над первой строкой (padding-top списка). */
    head: () => number
    /** Сколько папок можно прикрепить при текущей высоте списка. */
    limit: () => number
    render: (row: Extract<Row, { kind: 'folder' }>, slot: number, index: number) => ReactNode
  }
>(function StickyFolders({ rows, scroll, head, limit, render }, ref) {
  const tree = useMemo(() => buildStickyTree(rows), [rows])
  const [slots, setSlots] = useState<StickySlot[]>([])
  const slotsRef = useRef<StickySlot[]>([])
  const nodes = useRef<(HTMLUListElement | null)[]>([])
  const boxRef = useRef<HTMLDivElement>(null)

  // Применяем сдвиг выталкивания к смонтированным слотам; уходящая строка заодно гаснет (фон слота остаётся
  // сплошным), чтобы под родителем не оставался обрезанный текст. Нижнюю границу блока публикуем на .list-scroll
  // (--sticky-h): тень списка в «дереве» начинается ровно под ним (05-sidebar.css).
  const paintShifts = (list: readonly StickySlot[]) => {
    for (let level = 0; level < list.length; level += 1) {
      const node = nodes.current[level]
      if (!node) continue
      // Сдвиг кратен физическому пикселю: дробный сдвиг даёт просветы и мыльный текст.
      const shift = Math.round(list[level]!.shift * window.devicePixelRatio) / window.devicePixelRatio
      node.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : ''
      // Гаснет только содержимое строки: направляющие линии (li::before) остаются сплошными.
      const row = node.querySelector<HTMLElement>('.track-clip')
      if (row) row.style.opacity = shift ? String(Math.max(0, 1 + (1.5 * shift) / ROW)) : ''
    }
    const host = boxRef.current?.closest<HTMLElement>('.list-scroll')
    if (!host) return
    const last = list.length - 1
    const value = `${last < 0 ? 0 : head() + last * ROW + ROW + list[last]!.shift}px`
    if (host.style.getPropertyValue('--sticky-h') !== value) host.style.setProperty('--sticky-h', value)
  }

  // flush=false нужен для вызова из layout-эффекта: flushSync внутри жизненного цикла React запрещён.
  const update = (flush = true) => {
    const next = stickySlots(tree, rows, scroll(), ROW, Math.min(STICKY_MAX, limit()))
    const chainChanged = !sameChain(slotsRef.current, next)
    slotsRef.current = next
    if (!chainChanged) {
      paintShifts(next)
      return
    }
    // Новый состав слотов нужен в этом же кадре; сдвиги дорисует layout-эффект ниже после коммита.
    if (flush) flushSync(() => setSlots(next))
    else setSlots(next)
  }

  const latest = useRef(update)
  latest.current = update
  useImperativeHandle(ref, () => ({ update: () => latest.current() }), [])

  // Состав строк изменился (раскрыли или закрыли папку, догрузились файлы): пересчёт сразу после коммита.
  useLayoutEffect(() => {
    latest.current(false)
  }, [tree])
  // После любого коммита слотов (в том числе вызванного не прокруткой) восстанавливаем сдвиг.
  useLayoutEffect(() => {
    paintShifts(slotsRef.current)
  }, [slots])

  // Копии строк скрыты от вспомогательных технологий, поэтому и по Tab в них попадать нельзя. Мышь работает.
  useLayoutEffect(() => {
    for (const button of boxRef.current?.querySelectorAll('button') ?? []) button.tabIndex = -1
  })

  return (
    <div ref={boxRef} className="track-sticky" aria-hidden="true">
      {slots.map((slot, level) => {
        const row = rows[slot.index]
        if (!row || row.kind !== 'folder') return null
        return (
          <ul
            key={row.id}
            ref={(node) => {
              nodes.current[level] = node
            }}
            className="sticky-slot"
            role="presentation"
            data-last={level === slots.length - 1 ? '' : undefined}
            style={{ top: level * ROW, zIndex: STICKY_MAX - level }}
          >
            {render(row, level, slot.index)}
          </ul>
        )
      })}
    </div>
  )
})

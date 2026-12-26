// Прикреплённые папки над деревом (sticky): состав цепочки.
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { buildStickyTree, sameChain, stickySlots, type StickyRow, type StickySlot } from '@/features/editor/lib/sticky'
import { ROW, STICKY_MAX } from './list-model'

// Прикреплённые папки: строки-родители текущего места списка остаются сверху (как sticky scroll в VS Code).
// Сам контейнер — position: sticky внутри прокручиваемого .track-list, поэтому остаётся в зоне его контекстного меню.
//
// Обновление идёт в том же кадре, что и прокрутка (из onScroll списка), иначе слот отстаёт от окна строк:
// состав цепочки меняется редко и коммитится синхронно через flushSync, чтобы на кадр не пропадала строка,
// уже ушедшая из окна, и не мигала лишняя.
// Контейнер смонтирован всегда (высота 0): появление первого слота не пересобирает дерево списка.
// Время гашения тени — как у transition теней в 05-sidebar.css.
const SHADE_MS = 600

export interface StickyHandle {
  update: () => void
}

export function StickyFolders<R extends StickyRow & { id: string }>({
  ref,
  rows,
  offsets,
  scroll,
  head,
  limit,
  render
}: {
  ref?: Ref<StickyHandle>
  rows: readonly R[]
  /** Верх каждой строки, если высоты разные (окно записи). Без них все строки высотой ROW. */
  offsets?: ArrayLike<number>
  scroll: () => number
  /** Отступ над первой строкой (padding-top списка). */
  head: () => number
  /** Сколько папок можно прикрепить при текущей высоте списка. */
  limit: () => number
  render: (row: Extract<R, { kind: 'folder' }>, slot: number, index: number) => ReactNode
}) {
  const tree = useMemo(() => buildStickyTree(rows), [rows])
  const [slots, setSlots] = useState<StickySlot[]>([])
  const slotsRef = useRef<StickySlot[]>([])
  const nodes = useRef<(HTMLUListElement | null)[]>([])
  const boxRef = useRef<HTMLDivElement>(null)
  const paintedRef = useRef<readonly StickySlot[]>([])
  const shadeRuns = useRef<Animation[]>([])

  // Папка встала на своё место, и граница тени прыгает на строку вверх за один кадр. Прежняя тень поэтому
  // гаснет там, где была, а на новом месте проявляется заново (в самом верху списка не появляется вовсе).
  const handOverShade = (host: HTMLElement) => {
    for (const run of shadeRuns.current) run.cancel()
    shadeRuns.current = []
    const opacity = Number(getComputedStyle(host, '::before').opacity)
    if (!(opacity > 0)) return
    const ghost = document.createElement('div')
    ghost.className = 'sticky-shade-ghost'
    ghost.style.top = host.style.getPropertyValue('--sticky-h')
    host.append(ghost)
    const timing: KeyframeAnimationOptions = { duration: SHADE_MS, easing: 'ease' }
    const out = ghost.animate([{ opacity }, { opacity: 0 }], { ...timing, fill: 'forwards' })
    out.onfinish = out.oncancel = () => ghost.remove()
    const next = scroll() > 2 ? 1 : 0
    shadeRuns.current = [out, host.animate([{ opacity: 0 }, { opacity: next }], { ...timing, pseudoElement: '::before' })]
  }

  // Применяем сдвиг выталкивания к смонтированным слотам; уходящая строка заодно гаснет (фон слота остаётся
  // сплошным), чтобы под родителем не оставался обрезанный текст. Нижнюю границу блока публикуем на .list-scroll
  // (--sticky-h): тень списка в «дереве» начинается ровно под ним (05-sidebar.css).
  const paintShifts = (list: readonly StickySlot[]) => {
    // Сдвиг кратен физическому пикселю: дробный сдвиг даёт просветы и мыльный текст.
    const snap = (value: number) => Math.round(value * window.devicePixelRatio) / window.devicePixelRatio
    for (let level = 0; level < list.length; level += 1) {
      const node = nodes.current[level]
      if (!node) continue
      const shift = snap(list[level]!.shift)
      node.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : ''
      // Гаснет только содержимое строки: направляющие линии (li::before) остаются сплошными.
      const row = node.querySelector<HTMLElement>('.track-clip, .save-folder')
      if (row) row.style.opacity = shift ? String(Math.max(0, 1 + (1.5 * shift) / ROW)) : ''
    }
    const host = boxRef.current?.closest<HTMLElement>('.list-scroll, .save-scroll')
    if (!host) return
    const before = paintedRef.current
    paintedRef.current = list
    // shift = 0: папку не выталкивал конец содержимого (там граница и так едет плавно).
    if (list.length < before.length && before[before.length - 1]!.shift === 0) handOverShade(host)
    else if (list.length > before.length) {
      for (const run of shadeRuns.current) run.cancel()
      shadeRuns.current = []
    }
    const last = list.length - 1
    const value = `${last < 0 ? 0 : head() + last * ROW + ROW + snap(list[last]!.shift)}px`
    if (host.style.getPropertyValue('--sticky-h') !== value) host.style.setProperty('--sticky-h', value)
  }

  // flush=false нужен для вызова из layout-эффекта: flushSync внутри жизненного цикла React запрещён.
  const update = (flush = true) => {
    const next = stickySlots(tree, rows, scroll(), ROW, Math.min(STICKY_MAX, limit()), offsets)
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
            {render(row as Extract<R, { kind: 'folder' }>, level, slot.index)}
          </ul>
        )
      })}
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { ROW, toggledOne, type Row } from './list-model'
import { rowGhost } from './row-ghost'

// Раскрытие и сворачивание папки: содержимое выезжает из-под строки папки (или уезжает под неё),
// строки ниже едут вместе с его нижним краем. Высота строк не меняется, поэтому текст не сплющивается.

const MOVE_MS = 260
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'

type Snapshot = { ids: string[]; rows: Map<string, { top: number; node: HTMLElement }> }

export function useFolderMorph({ view, listRef, windowRef, orderRef, sync }: {
  view: string
  listRef: RefObject<HTMLDivElement | null>
  windowRef: RefObject<HTMLUListElement | null>
  orderRef: RefObject<readonly Row[]>
  sync: () => void
}): void {
  const snapshot = useRef<Snapshot | null>(null)
  const stage = useRef<'sync' | 'play'>('sync')
  const running = useRef<Animation[]>([])
  const ghosts = useRef<HTMLElement[]>([])
  const viewRef = useRef(view)
  viewRef.current = view
  const [, setPass] = useState(0)

  const clear = () => {
    for (const run of running.current) run.cancel()
    for (const ghost of ghosts.current) ghost.remove()
    running.current = []
    ghosts.current = []
  }

  // Снимок снимается в момент переключения папки, пока в DOM ещё старые строки.
  useLayoutEffect(
    () =>
      useEditor.subscribe((state, previous) => {
        if (viewRef.current !== 'tree' || state.closed === previous.closed || !toggledOne(previous.closed, state.closed)) return
        const win = windowRef.current
        if (!win) return
        const rows: Snapshot['rows'] = new Map()
        for (const el of win.querySelectorAll<HTMLElement>('li [data-row-id]')) {
          const node = el.closest('li')
          if (node && el.dataset.rowId) rows.set(el.dataset.rowId, { top: node.getBoundingClientRect().top, node })
        }
        clear()
        stage.current = 'sync'
        snapshot.current = { ids: (orderRef.current ?? []).map((row) => row.id), rows }
      }),
    []
  )

  useEffect(() => clear, [])

  useLayoutEffect(() => {
    const shot = snapshot.current
    const list = listRef.current
    const win = windowRef.current
    const canvas = win?.parentElement
    if (!shot || !list || !win || !canvas) return

    if (stage.current === 'sync') {
      // Строки ниже могли ещё не отрисоваться: сначала обновляем окно, играем после этого коммита.
      stage.current = 'play'
      sync()
      setPass((pass) => pass + 1)
      return
    }

    snapshot.current = null
    stage.current = 'sync'
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ids = (orderRef.current ?? []).map((row) => row.id)
    const before = new Set(shot.ids)
    const after = new Set(ids)
    const opening = ids.length > shot.ids.length
    const full = opening ? ids : shot.ids
    const other = opening ? before : after
    const first = full.findIndex((id) => !other.has(id))
    if (first < 1) return
    const anchor = full[first - 1]!
    const at = ids.indexOf(anchor)
    if (at < 0) return
    let count = 0
    while (first + count < full.length && !other.has(full[first + count]!)) count += 1

    const origin = canvas.getBoundingClientRect().top
    const topOf = (index: number) => origin + index * ROW
    const blockTop = topOf(at + 1)
    const space = list.getBoundingClientRect().bottom - blockTop
    const height = Math.min(count * ROW, Math.max(ROW, space))
    const capped = count * ROW > height
    // сдвиг самой папки (прокрутку у нижнего края поджимает браузер)
    const drift = (shot.rows.get(anchor)?.top ?? topOf(at)) - topOf(at)

    const play = (el: Element, frames: Keyframe[]) => {
      const run = el.animate(frames, { duration: MOVE_MS, easing: EASE, fill: 'backwards' })
      running.current.push(run)
      return run
    }
    const slide = (el: Element, from: number, to = 0) => {
      if (from !== to) play(el, [{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }])
    }
    // Часть строки, ушедшая выше нижнего края папки, обрезается.
    // Снизу -2px: направляющая линия строки (.track-item::before) выходит на 2px за её край и закрывает зазор,
    // с нулевым отступом clip-path срезал бы этот кусок и линия на время анимации рвалась.
    const hidden = (px: number) => `inset(${Math.max(0, px)}px 0 -2px 0)`

    for (const node of win.querySelectorAll<HTMLElement>(':scope > li')) {
      const id = node.querySelector<HTMLElement>('[data-row-id]')?.dataset.rowId
      const index = id ? ids.indexOf(id) : -1
      if (!id || index < 0) continue
      if (index <= at) slide(node, drift)
      else if (opening && index < first + count) {
        const offset = (index - first) * ROW
        if (offset >= height) continue
        play(node, [
          { translate: `0 ${drift - height}px`, clipPath: hidden(height - offset) },
          // обрезка кончается раньше движения: в этот момент строка целиком вышла из-под папки
          { clipPath: hidden(0), offset: (height - offset) / height },
          { translate: '0 0', clipPath: hidden(0) }
        ])
      } else {
        const old = shot.rows.get(id)
        const measured = old ? old.top - topOf(index) : (opening ? -height : height) + drift
        slide(node, Math.max(-height, Math.min(height, measured)))
      }
    }

    const ghost = (node: HTMLElement, top: number) => {
      const copy = rowGhost(node, canvas, top - origin)
      ghosts.current.push(copy)
      return copy
    }
    const drop = (run: Animation, copy: HTMLElement) => {
      run.onfinish = () => copy.remove()
    }

    for (const [id, old] of shot.rows) {
      const index = shot.ids.indexOf(id)
      if (index < first) continue
      if (!opening && index < first + count) {
        const offset = (index - first) * ROW
        if (offset >= height) continue
        const copy = ghost(old.node, old.top)
        drop(
          play(copy, [
            { translate: '0 0', clipPath: hidden(0) },
            { clipPath: hidden(0), offset: offset / height },
            { translate: `0 ${-height - drift}px`, clipPath: hidden(height - offset) }
          ]),
          copy
        )
      } else if (opening && capped && after.has(id)) {
        // Папка больше экрана: прежние нижние строки уезжают вниз за край, а не пропадают разом.
        const copy = ghost(old.node, old.top)
        drop(play(copy, [{ translate: '0 0' }, { translate: `0 ${height}px` }]), copy)
      }
    }
  })
}

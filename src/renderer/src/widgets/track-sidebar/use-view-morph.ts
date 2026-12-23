import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { subscribeSideView } from '@/features/editor/lib/side-view'
import { ROW, STICKY_MAX, STICKY_SHARE, type Row } from './list-model'

// Переход «список / дерево»: ничего не движется. Старый вид гаснет на своём месте, затем проявляется новый.
// Выбранный файл остаётся на той же высоте списка.

const LEAVE_MS = 90
const ENTER_MS = 160

type Snapshot = { copy: HTMLElement; scroll: number; box: DOMRect; anchor: { id: string; offset: number } | null }

export function useViewMorph({ view, focus, listRef, windowRef, orderRef, head, sync }: {
  view: string
  focus: string | null
  listRef: RefObject<HTMLDivElement | null>
  windowRef: RefObject<HTMLUListElement | null>
  orderRef: RefObject<readonly Row[]>
  head: () => number
  sync: () => void
}): void {
  const snapshot = useRef<Snapshot | null>(null)
  const stage = useRef<'idle' | 'scroll' | 'play'>('idle')
  const lastView = useRef(view)
  const running = useRef<Animation[]>([])
  const ghost = useRef<HTMLElement | null>(null)
  const [, setPass] = useState(0)
  const focusRef = useRef(focus)
  focusRef.current = focus

  const clear = () => {
    for (const run of running.current) run.cancel()
    running.current = []
    ghost.current?.remove()
    ghost.current = null
  }

  // Копия списка снимается в момент переключения, пока в DOM ещё старый вид.
  useLayoutEffect(
    () =>
      subscribeSideView(() => {
        const list = listRef.current
        const win = windowRef.current
        if (!list || !win) return
        clear()
        const box = list.getBoundingClientRect()
        let anchor: Snapshot['anchor'] = null
        for (const el of win.querySelectorAll<HTMLElement>('.track-row')) {
          const rect = el.getBoundingClientRect()
          const id = el.dataset.rowId
          if (!id || rect.bottom <= box.top || rect.top >= box.bottom) continue
          // Якорь: выбранный файл, а если его не видно — первый целиком видимый.
          if (id === focusRef.current || (!anchor && rect.top >= box.top)) anchor = { id, offset: rect.top - box.top }
        }
        const copy = list.cloneNode(true) as HTMLElement
        copy.querySelectorAll('[data-row-id], [data-path], [data-folder-dir]').forEach((node) => {
          node.removeAttribute('data-row-id')
          node.removeAttribute('data-path')
          node.removeAttribute('data-folder-dir')
        })
        snapshot.current = { copy, scroll: list.scrollTop, box, anchor }
      }),
    []
  )

  useEffect(() => clear, [])

  useLayoutEffect(() => {
    if (lastView.current !== view) {
      lastView.current = view
      stage.current = 'scroll'
    }
    const list = listRef.current
    const shot = snapshot.current
    if (stage.current === 'idle' || !list || !shot) return

    if (stage.current === 'scroll') {
      const order = orderRef.current ?? []
      const index = order.findIndex((row) => row.id === shot.anchor?.id)
      if (shot.anchor && index >= 0) {
        // Сверху в дереве лежат прикреплённые папки: якорь не должен оказаться под ними.
        const limit = Math.max(1, Math.floor(list.clientHeight / ROW / STICKY_SHARE))
        const pinned = Math.min(order[index]!.depth, STICKY_MAX, limit) * ROW
        list.scrollTop = head() + index * ROW - Math.max(shot.anchor.offset, pinned)
      }
      sync()
      stage.current = 'play'
      // Окно строк перерисовывается под новую прокрутку; проигрываем после этого коммита, до отрисовки кадра.
      setPass((pass) => pass + 1)
      return
    }

    stage.current = 'idle'
    snapshot.current = null
    const host = list.parentElement
    if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    // Неинтерактивная копия старого вида ровно там, где он был на экране.
    const { copy, box } = shot
    copy.setAttribute('aria-hidden', 'true')
    copy.inert = true
    Object.assign(copy.style, { position: 'absolute', left: '0', top: '0', width: `${box.width}px`, height: `${box.height}px`, margin: '0', pointerEvents: 'none', zIndex: '1' })
    host.append(copy)
    const at = copy.getBoundingClientRect()
    copy.style.left = `${box.left - at.left}px`
    copy.style.top = `${box.top - at.top}px`
    copy.scrollTop = shot.scroll
    ghost.current = copy

    const leave = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, easing: 'linear', fill: 'forwards' })
    leave.onfinish = () => copy.remove()
    // Только прозрачность: сдвиг или масштаб дали бы движение и мыльный текст.
    const enter = list.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS, delay: LEAVE_MS, easing: 'ease-out', fill: 'backwards' })
    running.current = [leave, enter]
  })
}

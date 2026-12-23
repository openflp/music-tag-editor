import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { contentSpan, thumbBox } from '@/shared/ui/scroll-metrics'
import { ROW, THUMB_EASE_MS } from './list-model'

// Ползунок списка: отрисовка, показ и скрытие, перетаскивание, тени у краёв.

export function useScrollbars({ listRef, metrics, countRef, scrollRef }: {
  listRef: RefObject<HTMLDivElement | null>
  metrics: MutableRefObject<{ view: number; rail: number; head: number; tail: number }>
  countRef: MutableRefObject<number>
  scrollRef: MutableRefObject<number>
}) {
  const [edges, setEdges] = useState({ top: false, bottom: false })
  const [overflow, setOverflow] = useState(false)
  const [barOn, setBarOn] = useState(false)
  const railRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef(0)
  const drag = useRef<{ y: number; top: number } | null>(null)
  const overThumb = useRef(false)
  const overList = useRef(false)
  const barOnRef = useRef(false)
  const thumbDraw = useRef(0)
  const shownContent = useRef(0)
  const thumbTime = useRef(0)
  const thumbRaf = useRef(0)

  const drawThumb = () => {
    const view = metrics.current.view
    const railH = metrics.current.rail
    const content = contentSpan(countRef.current, ROW, metrics.current.head + metrics.current.tail)
    const scroll = scrollRef.current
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

  const reveal = () => {
    const max = contentSpan(countRef.current, ROW, metrics.current.head + metrics.current.tail) - metrics.current.view
    if (max <= 1) return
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

  const measureRail = () => {
    const rail = railRef.current
    if (rail) metrics.current.rail = rail.clientHeight
  }

  useLayoutEffect(() => {
    // Ползунок мог исчезнуть прямо во время перетаскивания: pointerup тогда не придёт.
    if (!overflow) drag.current = null
  }, [overflow])

  useEffect(() => {
    return () => {
      window.clearTimeout(hideTimer.current)
      if (thumbRaf.current) cancelAnimationFrame(thumbRaf.current)
      // Иначе scheduleThumb() после ремаунта (StrictMode/HMR) навсегда выходит по раннему return.
      thumbRaf.current = 0
    }
  }, [])

  const onThumbDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = listRef.current
    if (!el || event.button !== 0) return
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

  const onThumbUp = () => {
    drag.current = null
    thumbRef.current?.classList.remove('dragging')
    reveal()
  }

  const hoverList = (over: boolean) => {
    overList.current = over
    reveal()
  }

  const onPointerEnter = () => {
    overThumb.current = true
    window.clearTimeout(hideTimer.current)
  }
  const onPointerLeave = () => {
    overThumb.current = false
    reveal()
  }

  return {
    edges,
    overflow,
    barOn,
    railRef,
    thumbRef,
    scheduleThumb,
    reveal,
    measureRail,
    hoverList,
    thumbProps: {
      onPointerEnter,
      onPointerLeave,
      onPointerDown: onThumbDown,
      onPointerMove: onThumbMove,
      onPointerUp: onThumbUp,
      onPointerCancel: onThumbUp,
      onLostPointerCapture: onThumbUp
    }
  }
}

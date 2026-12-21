// Прокручиваемый список ошибок записи.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useI18n } from '@/shared/i18n'

export function ErrorScroll({ watch, children }: { watch: number; children: ReactNode }) {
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

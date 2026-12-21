import { lazy, Suspense, useEffect, useState } from 'react'
import { useI18n } from '@/shared/i18n'
import type { PanelFile } from './panel-editor'

const PanelEditor = lazy(() => import('./panel-editor'))

const WIDTH_KEY = 'mte.layout.rightPanelWidth'
const MIN = 320
const MAX = 960
// Тянем разделитель вправо дальше минимума на столько пикселей, и панель скрывается.
// Пока кнопка мыши зажата, жест не обрывается: повёл обратно, и панель снова показывается.
const COLLAPSE_SLACK = 40
// длительность анимации ширины панели (transition в styles.css)
const ANIM_MS = 240
const REST = 420

// Временное содержимое, пока нет настоящих данных.
const FILES: PanelFile[] = [
  { name: 'notes.txt', language: 'plaintext', text: '' },
  { name: 'lyrics.lrc', language: 'plaintext', text: '[00:00.00] ' },
  { name: 'tags.json', language: 'json', text: '{\n  "title": "",\n  "artist": ""\n}\n' }
]

const clamp = (width: number) => Math.min(MAX, Math.max(MIN, Math.round(width)))

function readWidth(): number {
  try {
    return clamp(Number(localStorage.getItem(WIDTH_KEY)) || REST)
  } catch {
    return REST
  }
}

export function RightPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { locale } = useI18n()
  const [width, setWidth] = useState(readWidth)
  const [active, setActive] = useState(0)
  // Monaco подгружается только после первого открытия и дальше не размонтируется.
  const [used, setUsed] = useState(open)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (open) setUsed(true)
  }, [open])

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(width))
    } catch {
      // ignore
    }
  }, [width])

  return (
    <aside
      className={`rpanel${open ? '' : ' is-closed'}${dragging ? ' is-drag' : ''}`}
      style={{ width: open ? width : 0 }}
      inert={!open}
      data-no-track-nav=""
    >
      <div
        className="rpanel-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={locale === 'ru' ? 'Ширина правой панели' : 'Right panel width'}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={width}
        tabIndex={0}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowLeft' ? 16 : event.key === 'ArrowRight' ? -16 : 0
          if (!step) return
          event.preventDefault()
          event.stopPropagation()
          setWidth(clamp(width + step))
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          // Отсчёт от видимой ширины: в узком окне CSS ограничивает панель.
          const start = { x: event.clientX, width: event.currentTarget.parentElement?.offsetWidth ?? width }
          let hidden = false
          let timer = 0
          setDragging(true)
          document.documentElement.classList.add('col-resizing')
          // Слушатели на window, а не pointer capture: закрытая панель inert и скрыта, но жест должен
          // продолжаться, пока кнопка мыши зажата.
          const move = (e: PointerEvent) => {
            const raw = start.width + start.x - e.clientX
            if (!hidden) {
              if (raw < MIN - COLLAPSE_SLACK) {
                // Ширина остаётся минимальной, панель скрывается с обычной анимацией (переходы на это время включены).
                hidden = true
                window.clearTimeout(timer)
                setDragging(false)
                setWidth(MIN)
                onOpenChange(false)
                return
              }
            } else {
              // небольшой гистерезис, чтобы на границе панель не мигала
              if (raw < MIN - COLLAPSE_SLACK / 2) return
              hidden = false
              onOpenChange(true)
              timer = window.setTimeout(() => setDragging(true), ANIM_MS)
            }
            setWidth(clamp(raw))
          }
          const end = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', end)
            window.removeEventListener('pointercancel', end)
            window.removeEventListener('blur', end)
            window.clearTimeout(timer)
            document.documentElement.classList.remove('col-resizing')
            setDragging(false)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', end)
          window.addEventListener('pointercancel', end)
          window.addEventListener('blur', end)
        }}
        onDoubleClick={() => setWidth(REST)}
      />
      <nav className="rpanel-side">
        {FILES.map((file, index) => (
          <button
            key={file.name}
            type="button"
            className="rpanel-item"
            aria-current={index === active || undefined}
            onClick={() => setActive(index)}
          >
            {file.name}
          </button>
        ))}
      </nav>
      <div className="rpanel-main">
        {used ? (
          <Suspense fallback={<span className="note-spinner" aria-hidden="true" />}>
            <PanelEditor file={FILES[active]!} />
          </Suspense>
        ) : null}
      </div>
    </aside>
  )
}

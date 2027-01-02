// Разделитель сайдбара: изменение ширины и скрытие перетаскиванием.
import { useEffect, useRef } from 'react'
import { useI18n } from '@/shared/i18n'
import { readSidebarWidth } from './sidebar-layout'

const SIDEBAR_MIN = 220

const SIDEBAR_MAX = 560

// сколько ширины окна всегда остаётся редактору (вместе с отступом разделителя)
const EDITOR_RESERVE = 372

// при масштабе 150% окно шириной 960px — это всего 640px для вёрстки
const sidebarLimit = () => Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, window.innerWidth - EDITOR_RESERVE))

// Тянем разделитель влево дальше минимума на столько пикселей, и панель скрывается (как в VS Code).
// Пока кнопка мыши зажата, жест не обрывается: повёл обратно, и панель снова показывается.
const SIDEBAR_COLLAPSE_SLACK = 40

// длительность анимации панели (--sb-dur): столько ждём после повторного показа, прежде чем снова отключить переходы
const SIDEBAR_ANIM_MS = 300

const SIDEBAR_REST = 300

let sidebarSheet: CSSStyleSheet | null = null

function paintSidebar(width: number): number {
  const next = Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, width)))
  if (!sidebarSheet) {
    sidebarSheet = new CSSStyleSheet()
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sidebarSheet]
  }
  // потолок по окну считает CSS: он сам следит за масштабом и размером окна, а выбранная ширина не теряется
  sidebarSheet.replaceSync(`html:root{--sbw:max(${SIDEBAR_MIN}px, min(${next}px, 100vw - ${EDITOR_RESERVE}px))}`)
  return next
}

// --sbw должен существовать уже на первом кадре. Иначе у закрытого sidebar
// margin-right: calc(var(--sbw) * -1) сначала невалиден (= 0), а после useEffect
// «доезжает» до -ширины — при запуске с закрытым sidebar было видно движение.
paintSidebar(readSidebarWidth())

export function SidebarResizer({
  width,
  onWidth,
  onOpenChange,
  collapsed = false
}: {
  width: number
  onWidth: (width: number) => void
  /** Во время перетаскивания панель скрылась (false) или показалась снова (true). */
  onOpenChange: (open: boolean) => void
  collapsed?: boolean
}) {
  const { pack } = useI18n()
  const drag = useRef<{ x: number; width: number } | null>(null)
  const live = useRef(width)

  useEffect(() => {
    if (drag.current) return
    const next = paintSidebar(width)
    live.current = next
    if (next !== width) onWidth(next)
  }, [width, onWidth])

  const commit = (next: number, node: HTMLElement) => {
    const value = paintSidebar(Math.min(next, sidebarLimit()))
    live.current = value
    node.setAttribute('aria-valuenow', String(value))
    return value
  }

  return (
    <div
      className="resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={pack.listWidth}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={width}
      tabIndex={collapsed ? -1 : 0}
      aria-hidden={collapsed || undefined}
      onKeyDown={(event) => {
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          // не пускаем наверх: глобальный Home/End в use-bindings иначе ещё и выделяет первый/последний трек (аудит H3)
          event.stopPropagation()
          onWidth(commit(event.key === 'Home' ? SIDEBAR_MIN : SIDEBAR_MAX, event.currentTarget))
          return
        }
        const step = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
        if (!step) return
        event.preventDefault()
        event.stopPropagation()
        onWidth(commit(Math.min(live.current, sidebarLimit()) + step, event.currentTarget))
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || collapsed) return
        // Слушатели на window, а не pointer capture на разделителе: при скрытии панели сам разделитель
        // схлопывается (width 0, pointer-events none), и жест должен продолжаться, пока кнопка зажата.
        const node = event.currentTarget
        const workspace = node.closest('.workspace')
        // от видимой ширины, иначе после увеличения масштаба первые пиксели жеста ничего не меняют
        const start = { x: event.clientX, width: Math.min(live.current, sidebarLimit()) }
        let hidden = false
        let timer = 0
        drag.current = start
        workspace?.classList.add('sb-drag')
        document.documentElement.classList.add('col-resizing')
        const move = (e: PointerEvent) => {
          const raw = start.width + e.clientX - start.x
          if (!hidden) {
            if (raw < SIDEBAR_MIN - SIDEBAR_COLLAPSE_SLACK) {
              // Ширина остаётся минимальной (при повторном показе панель вернётся к ней), закрытие идёт с обычной
              // анимацией: класс sb-drag, отключающий переходы, на это время снимается.
              hidden = true
              window.clearTimeout(timer)
              commit(SIDEBAR_MIN, node)
              workspace?.classList.remove('sb-drag')
              onOpenChange(false)
              return
            }
          } else {
            // небольшой гистерезис, чтобы на границе панель не мигала
            if (raw < SIDEBAR_MIN - SIDEBAR_COLLAPSE_SLACK / 2) return
            hidden = false
            onOpenChange(true)
            timer = window.setTimeout(() => workspace?.classList.add('sb-drag'), SIDEBAR_ANIM_MS)
          }
          commit(raw, node)
        }
        const end = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', end)
          window.removeEventListener('pointercancel', end)
          window.removeEventListener('blur', end)
          window.clearTimeout(timer)
          workspace?.classList.remove('sb-drag')
          document.documentElement.classList.remove('col-resizing')
          if (!drag.current) return
          drag.current = null
          onWidth(live.current)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', end)
        window.addEventListener('pointercancel', end)
        window.addEventListener('blur', end)
      }}
      onDoubleClick={(event) => {
        drag.current = null
        onWidth(commit(SIDEBAR_REST, event.currentTarget))
      }}
    />
  )
}

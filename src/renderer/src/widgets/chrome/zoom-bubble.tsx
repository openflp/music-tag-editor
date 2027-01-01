// Окошко масштаба: появляется при изменении клавишами или из меню и само скрывается.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { UI_SCALES } from '@shared/types'
import { useAppSettings } from '@/features/settings/app-settings'
import { resetZoom, stepZoom, ZOOM_EVENT } from '@/features/settings/zoom'
import { useI18n } from '@/shared/i18n'

const HIDE_MS = 2500
// Совпадает с --dur-2: столько длится исчезновение.
const FADE_MS = 180

export function ZoomBubble() {
  const { pack } = useI18n()
  const scale = useAppSettings().settings.uiScale
  const [state, setState] = useState<'hidden' | 'open' | 'closing'>('hidden')
  const timer = useRef(0)
  const held = useRef(false)

  const arm = useCallback(() => {
    window.clearTimeout(timer.current)
    // Курсор или новое изменение во время затухания возвращают окошко.
    setState('open')
    if (held.current) return
    timer.current = window.setTimeout(() => {
      setState('closing')
      timer.current = window.setTimeout(() => setState('hidden'), FADE_MS)
    }, HIDE_MS)
  }, [])

  useEffect(() => {
    window.addEventListener(ZOOM_EVENT, arm)
    return () => {
      window.removeEventListener(ZOOM_EVENT, arm)
      window.clearTimeout(timer.current)
    }
  }, [arm])

  if (state === 'hidden') return null

  // Пока курсор над окошком, оно не исчезает.
  const hold = (on: boolean) => {
    held.current = on
    arm()
  }

  return createPortal(
    <div className="zoom-bubble" data-state={state} role="group" aria-label={pack.settingsScale} onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)}>
      <button type="button" className="zoom-step" aria-label={pack.zoomOut} disabled={scale <= (UI_SCALES[0] ?? 100)} onClick={() => stepZoom(-1)}>−</button>
      <output className="zoom-value">{scale}%</output>
      <button type="button" className="zoom-step" aria-label={pack.zoomIn} disabled={scale >= (UI_SCALES.at(-1) ?? 100)} onClick={() => stepZoom(1)}>+</button>
      <button type="button" className="zoom-reset" disabled={scale === 100} onClick={resetZoom}>{pack.zoomResetShort}</button>
    </div>,
    // внутри редактора: так окошко центрируется по нему, а не по всему окну
    document.querySelector('.editor') ?? document.body
  )
}

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react'
import { createPortal } from 'react-dom'
import { useEditor, type Toast as ToastModel } from '@/features/editor/model/store'
import { AlertIcon, CheckIcon, CloseIcon, OpenExternalIcon, RocketIcon } from '@/shared/ui/icons'
import { tr, useI18n } from '@/shared/i18n'
import { Hint } from '@/components/ui/tooltip'

const TOAST_EXIT_MS = 240

const ICONS = {
  ok: CheckIcon,
  err: AlertIcon,
  update: RocketIcon,
} as const

export function Toast() {
  const toast = useEditor((state) => state.toast)
  const dismissToast = useEditor((state) => state.dismissToast)
  const holdToast = useEditor((state) => state.holdToast)
  const resumeToast = useEditor((state) => state.resumeToast)
  const { pack } = useI18n()
  const cardRef = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<ToastModel | null>(toast)
  const [on, setOn] = useState(false)

  useLayoutEffect(() => {
    if (toast) setShown(toast)
  }, [toast])

  useEffect(() => {
    if (toast) {
      const frame = requestAnimationFrame(() => setOn(true))
      return () => cancelAnimationFrame(frame)
    }
    setOn(false)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setShown(null), reduce ? 0 : TOAST_EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const card = cardRef.current
    if (card && (card.matches(':hover') || card.matches(':focus-within'))) holdToast()
  }, [toast, holdToast])

  useEffect(() => {
    if (!toast) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && cardRef.current?.contains(document.activeElement)) dismissToast()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toast, dismissToast])

  if (!shown) return null

  const kind = shown.kind in ICONS ? (shown.kind as keyof typeof ICONS) : 'err'
  const Icon = ICONS[kind]
  const title = kind === 'update' ? pack.settingsUpdateNewer : kind === 'ok' ? pack.done : pack.failed
  const leaving = !toast
  const showRelease = kind === 'update' && Boolean(shown.tag)

  const openRelease = () => {
    if (!shown.tag) return
    void window.musicTagEditor?.openRelease(shown.tag)
    dismissToast()
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    if (next && event.currentTarget.contains(next)) return
    if (!event.currentTarget.matches(':hover')) resumeToast()
  }

  return createPortal(
    <div className="toasts">
      <div
        ref={cardRef}
        className={`toast ${kind}${on && !leaving ? ' on' : ''}`}
        role={kind === 'err' ? 'alert' : 'status'}
        aria-live={kind === 'err' ? 'assertive' : 'polite'}
        aria-atomic="true"
        aria-hidden={leaving ? true : undefined}
        inert={leaving ? true : undefined}
        onPointerEnter={holdToast}
        onPointerLeave={resumeToast}
        onFocus={holdToast}
        onBlur={onBlur}
      >
        {kind === 'update' ? null : (
          <span className="toast-ico" aria-hidden="true">
            <Icon size={18} />
          </span>
        )}

        <div className="toast-copy">
          <strong>{title}</strong>
          <p>{tr(shown.text)}</p>
        </div>

        <div className="toast-tools">
          {showRelease ? (
            <Hint label={pack.settingsUpdateRelease} side="top" align="end" pass>
              <button type="button" className="icon-btn" aria-label={pack.settingsUpdateRelease} onClick={openRelease}>
                <OpenExternalIcon size={16} aria-hidden="true" />
              </button>
            </Hint>
          ) : null}
          <button
            type="button"
            className="icon-btn toast-close"
            aria-label={pack.closeToast}
            onClick={dismissToast}
          >
            <CloseIcon size={16} aria-hidden="true" />
          </button>
        </div>

        <span key={shown.id} className="toast-bar" aria-hidden="true" />
      </div>
    </div>,
    document.body
  )
}
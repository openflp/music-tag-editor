import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { createContext, useContext, useId, useRef, useState, useEffect, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useI18n } from '@/shared/i18n'
import { Collapse as SharedCollapse } from '@/shared/ui/collapse'
import { HelpTip } from '@/shared/ui/help-tip'
import { MoreIcon, YearNextIcon, YearPrevIcon } from './settings-icons'

/** Строка поиска (в нижнем регистре) — доступна всем строкам настроек для подсветки. */
export const FindContext = createContext('')

/** Блоки с анимацией сообщают, что их высота устоялась: прокрутка и тени пересчитываются. */
export const SettleContext = createContext<() => void>(() => undefined)

/** Текст с подсветкой найденного фрагмента. */
export function Hl({ text }: { text: string }) {
  const needle = useContext(FindContext)
  if (!needle) return <>{text}</>
  const lower = text.toLowerCase()
  const parts: ReactNode[] = []
  let from = 0
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
    if (at > from) parts.push(text.slice(from, at))
    parts.push(<mark key={at} className="st-mark">{text.slice(at, at + needle.length)}</mark>)
    from = at + needle.length
  }
  if (parts.length === 0) return <>{text}</>
  if (from < text.length) parts.push(text.slice(from))
  return <>{parts}</>
}

/** Название строки с необязательной подсказкой (?). */
export function RowTitle({ title, hint, htmlFor }: { title: string; hint?: string; htmlFor?: string }) {
  const text = <b><Hl text={title} /></b>
  return (
    <span className="st-title">
      {htmlFor ? <label htmlFor={htmlFor}>{text}</label> : text}
      <HelpTip hint={hint} />
    </span>
  )
}

/**
 * Группа настроек: подпись над карточкой (название, счётчик, действие справа) и сама карточка.
 * Строки в карточке разделяет линия 1px с теми же боковыми отступами, что у текста строк.
 */
export function SettingsGroup({ title, count, action, role, label, children }: { title?: string; count?: number; action?: ReactNode; role?: string; label?: string; children: ReactNode }) {
  return (
    <div className="st-group">
      {title || action ? (
        <div className="st-group-head">
          {title ? (
            <p className="st-group-title">
              <Hl text={title} />
              {count !== undefined ? <span className="st-count">{count}</span> : null}
            </p>
          ) : <span />}
          {action}
        </div>
      ) : null}
      <div className="st-card" role={role} aria-label={label}>{children}</div>
    </div>
  )
}

/** Строка настройки: слева название и пояснение, справа элемент управления. */
export function SettingsRow({ title, hint, htmlFor, stack = false, children }: { title: string; hint?: string; htmlFor?: string; stack?: boolean; children?: ReactNode }) {
  return (
    <div className={stack ? 'st-row st-stack' : 'st-row'}>
      <span className="st-copy">
        <RowTitle title={title} htmlFor={htmlFor} />
        {hint ? <span className="st-hint"><Hl text={hint} /></span> : null}
      </span>
      {children}
    </div>
  )
}

export function SwitchRow({ title, hint, on, onChange }: { title: string; hint: string; on: boolean; onChange: (next: boolean) => void }) {
  return (
    <SettingsRow title={title} hint={hint}>
      <Switch variant="bare" className="st-switch" checked={on} aria-label={title} onCheckedChange={onChange} />
    </SettingsRow>
  )
}

/** Меню «⋯» в конце строки. */
export function RowMenu({ label, children, onCloseAutoFocus }: { label: string; children: ReactNode; onCloseAutoFocus?: (event: Event) => void }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className="icon-btn st-more" aria-label={label} onClick={(event) => event.stopPropagation()}>
          <MoreIcon />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4} onCloseAutoFocus={onCloseAutoFocus}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Плавное появление и исчезновение блока; после анимации прокрутка и тени пересчитываются. */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const settled = useContext(SettleContext)
  return (
    <SharedCollapse open={open} innerClassName="st-page" onSettled={settled}>
      {children}
    </SharedCollapse>
  )
}

export function StepRow({ label, hint, wide = false, value, min, max, onChange }: { label: string; hint?: string; wide?: boolean; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const { pack } = useI18n()
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const valueRef = useRef(value)
  valueRef.current = value
  const timer = useRef<number | null>(null)
  const digits = String(max).length
  const draftOk = new RegExp(`^\\d{0,${digits}}$`)
  const limit = (raw: number) => Math.max(min, Math.min(max, raw))
  const clamp = (raw: string) => limit(Number(raw))
  const apply = (next: number) => {
    const clamped = limit(next)
    if (clamped === valueRef.current) return
    valueRef.current = clamped
    onChange(clamped)
  }
  const stop = () => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => stop, [])
  /** Нажатие меняет значение сразу; если шеврон удерживать, значение идёт дальше и ускоряется. */
  const hold = (dir: 1 | -1) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDraft(null)
    stop()
    apply(valueRef.current + dir)
    let delay = 380
    const repeat = () => {
      const next = limit(valueRef.current + dir)
      if (next === valueRef.current) {
        timer.current = null
        return
      }
      apply(next)
      delay = delay > 120 ? 120 : Math.max(40, delay * 0.9)
      timer.current = window.setTimeout(repeat, delay)
    }
    timer.current = window.setTimeout(repeat, delay)
  }
  const commit = () => {
    if (draft !== null && draft !== '') apply(clamp(draft))
    setDraft(null)
  }
  return (
    <SettingsRow title={label} hint={hint} htmlFor={id}>
      <div className={wide ? 'st-step wide' : 'st-step'}>
        <button
          type="button"
          className="st-step-btn"
          aria-label={pack.less}
          disabled={value <= min}
          onPointerDown={hold(-1)}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onClick={(event) => { if (event.detail === 0) { setDraft(null); apply(valueRef.current - 1) } }}
        >
          <YearPrevIcon />
        </button>
        <Input variant="bare"
          id={id}
          className="st-input"
          inputMode="numeric"
          autoComplete="off"
          value={draft ?? String(value)}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => { if (draftOk.test(event.target.value)) setDraft(event.target.value) }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            else if (event.key === 'Escape' && draft !== null) { event.stopPropagation(); setDraft(null) }
            else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault()
              setDraft(null)
              apply(valueRef.current + (event.key === 'ArrowUp' ? 1 : -1))
            }
          }}
        />
        <button
          type="button"
          className="st-step-btn"
          aria-label={pack.moreNum}
          disabled={value >= max}
          onPointerDown={hold(1)}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onClick={(event) => { if (event.detail === 0) { setDraft(null); apply(valueRef.current + 1) } }}
        >
          <YearNextIcon />
        </button>
      </div>
    </SettingsRow>
  )
}

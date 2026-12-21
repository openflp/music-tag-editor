// Строка статуса под списком файлов: прогресс чтения и записи, итоги и ошибки.
import { useEffect, useRef, useState } from 'react'
import { baseName } from '@/entities/track/lib'
import { useEditor } from '@/features/editor/model/store'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { CheckIcon, ChevronDownIcon, CloseIcon, CopyIcon } from '@/shared/ui/icons'
import { tr, useI18n } from '@/shared/i18n'
import { ErrorScroll } from './ErrorScroll'
import { useSaveState } from './save-state'

const STATUS_HIDE_MS = 800

// Полоса одна на оба этапа и всегда идёт вперёд:
//  1) «Сохранение…» — подготовка (обложки и т. п.), событий записи ещё нет: плавно ползёт до PROGRESS_PREP;
//  2) «Запись N из M» — события по файлам: доля PROGRESS_PREP…100% делится поровну между файлами.
// Цель двигается скачками, а показываемое значение к ней догоняет и ползёт между событиями.
const PROGRESS_PREP = 0.1 // доля полосы на этап подготовки

const PROGRESS_PREP_CREEP_MS = 1400 // скорость ползания на этапе подготовки

const PROGRESS_CATCH_MS = 220 // постоянная времени догоняния цели

const PROGRESS_FINISH_MS = 170 // то же после окончания записи: дойти до 100%

const PROGRESS_CREEP_MS = 2600 // медленное «ползание» вперёд, пока файл ещё пишется

const PROGRESS_CREEP_SPAN = 0.6 // насколько далеко в сторону следующего шага можно ползти (доля шага)

const PROGRESS_CEILING = 0.97 // до конца записи полоса не доходит до 100%

type StatusError = { path: string; error: string; code?: string }

type StatusFrame = {
  tone: 'err' | 'busy'
  left: string
  failed: boolean
  done: boolean
  progress: { current: number; total: number } | null
  errors: StatusError[]
}

function statusSession(saving: boolean, total: number | null, errors: StatusError[]): string {
  if (errors.length) return `err:${errors.map((item) => `${item.path}\0${item.code ?? ''}\0${item.error}`).join('\n')}`
  if (total !== null) return `write:${total}`
  if (saving) return 'save'
  return ''
}

export function SidebarStatus() {
  const { pack } = useI18n()
  // pack меняется по ссылке между рендерами: в зависимости эффекта его класть нельзя (бесконечный цикл setShown)
  const packRef = useRef(pack)
  packRef.current = pack
  const { progress, writeErrors, saving } = useSaveState()
  const saveCopy = useEditor((state) => state.saveCopy)
  const notify = useEditor((state) => state.notify)
  const [expanded, setExpanded] = useState(false)
  const [closed, setClosed] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState<StatusFrame | null>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const fillShown = useRef(0)
  const fillRun = useRef(0)
  const fillGoal = useRef({ ratio: 0, step: 0, saving: false, prepare: false })
  const liveRef = useRef(false)
  const [run, setRun] = useState(0)
  const copiedTimer = useRef(0)
  const hideTimer = useRef(0)
  const openRef = useRef(false)
  const session = statusSession(saving, progress ? progress.total : null, writeErrors)
  const live = Boolean(session) && closed !== session
  const failed = writeErrors.length > 0
  const counted = progress !== null && progress.current > 0
  const left = counted ? pack.writing(progress.current, progress.total) : failed ? (writeErrors.length === 1 ? pack.writeOneFail : pack.writeManyFail(writeErrors.length)) : pack.saving
  const view = shown
  const tone = view?.tone ?? 'busy'
  const frameProgress = view?.progress ?? null
  // writer шлёт progress ДО записи файла: current — номер файла, который пишется сейчас (готово current - 1).
  // current === 0 — этап подготовки («Сохранение…»), событий записи ещё не было.
  const done = Boolean(view?.done)
  const total = frameProgress?.total ?? 0
  const prepare = frameProgress !== null && frameProgress.current === 0 && !done
  const ratio = !frameProgress || total <= 0 ? 0 : done ? 1 : prepare ? 0 : PROGRESS_PREP + (1 - PROGRESS_PREP) * Math.min(1, Math.max(0, frameProgress.current - 1) / total)
  const step = prepare ? PROGRESS_PREP : total > 0 ? (1 - PROGRESS_PREP) / total : 0

  // «Закрыто» относится к одной записи. Иначе после закрытия панели следующая запись с тем же числом
  // файлов (тот же session) не показалась бы вовсе.
  useEffect(() => {
    if (!session && closed !== null) setClosed(null)
  }, [session, closed])

  useEffect(() => {
    window.clearTimeout(hideTimer.current)
    if (live) {
      setShown({
        tone: failed ? 'err' : 'busy',
        left,
        failed,
        done: false,
        progress: progress ? { current: progress.current, total: progress.total } : null,
        errors: writeErrors
      })
      // панель появляется сразу, даже если записывается один файл
      openRef.current = true
      setOpen(true)
      if (!liveRef.current) {
        liveRef.current = true
        setRun((value) => value + 1)
      }
      return
    }
    liveRef.current = false
    if (!openRef.current || closed === session) {
      openRef.current = false
      setOpen(false)
      return
    }
    // успех: дотягиваем полосу до 100% и только потом убираем панель
    setShown((prev) =>
      prev && prev.progress && !prev.done
        ? { ...prev, done: true, left: packRef.current.writing(prev.progress.total, prev.progress.total), progress: { current: prev.progress.total, total: prev.progress.total } }
        : prev
    )
    hideTimer.current = window.setTimeout(() => {
      openRef.current = false
      setOpen(false)
    }, STATUS_HIDE_MS)
    return () => window.clearTimeout(hideTimer.current)
  }, [live, session, closed, failed, left, progress, writeErrors])

  useEffect(() => {
    return () => window.clearTimeout(hideTimer.current)
  }, [])

  useEffect(() => {
    if (!view?.failed) setExpanded(false)
  }, [view?.failed])

  // Назад значение не идёт никогда; на новой записи (run) начинается с нуля.
  // transform пишется через CSSOM (el.style): это разрешено и при строгом CSP.
  fillGoal.current = { ratio, step, saving, prepare }
  const fillActive = open && frameProgress !== null
  useEffect(() => {
    const el = fillRef.current
    if (!el) return
    if (fillRun.current !== run) {
      fillRun.current = run
      fillShown.current = 0
      el.style.transform = 'scaleX(0)'
    }
    if (!fillActive) return
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      const dt = last ? Math.min(64, now - last) : 16
      last = now
      const goal = fillGoal.current
      const ceiling = goal.saving ? PROGRESS_CEILING : 1
      const target = Math.min(ceiling, goal.ratio)
      let value = fillShown.current
      if (value < target) {
        value += (target - value) * (1 - Math.exp(-dt / (goal.saving ? PROGRESS_CATCH_MS : PROGRESS_FINISH_MS)))
      } else if (goal.saving && goal.step > 0) {
        const limit = Math.min(ceiling, target + goal.step * (goal.prepare ? 0.9 : PROGRESS_CREEP_SPAN))
        if (value < limit) value += (limit - value) * (1 - Math.exp(-dt / (goal.prepare ? PROGRESS_PREP_CREEP_MS : PROGRESS_CREEP_MS)))
      }
      if (!goal.saving && target - value < 0.0005) value = target
      if (value > fillShown.current) {
        fillShown.current = value
        el.style.transform = `scaleX(${value})`
      }
      if (goal.saving || value < target) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [fillActive, run, saving])

  useEffect(() => {
    return () => window.clearTimeout(copiedTimer.current)
  }, [])

  const copyErrors = () => {
    const text = (view?.errors ?? []).map((item) => `${baseName(item.path)} — ${item.error}`).join('\n')
    if (!text) return
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1600)
    }).catch(() => notify({ kind: 'err', text: 'Не удалось скопировать ошибку' }))
  }

  return (
    <div
      className={open ? `side-status on ${tone}${expanded ? ' expanded' : ''}` : `side-status ${tone}`}
      role="status"
      aria-live="polite"
      aria-hidden={open ? undefined : true}
      inert={open ? undefined : true}
    >
      <div className="side-status-row">
        <span className="status-dot" aria-hidden="true" />
        <FadeText>{view?.left ?? ''}</FadeText>
        <div className="side-status-actions">
          {view?.failed ? (
            <button
              type="button"
              className={copied ? 'icon-btn copy-swap copied' : 'icon-btn copy-swap'}
              aria-label={copied ? pack.copied : pack.copyError}
              onClick={copyErrors}
            >
              <span className="copy-swap-icon copy">
                <CopyIcon />
              </span>
              <span className="copy-swap-icon check">
                <CheckIcon />
              </span>
            </button>
          ) : null}
          {view?.failed ? (
            <Hint label={expanded ? pack.collapseErrors : pack.showErrors}>
              <button
                type="button"
                className={expanded ? 'icon-btn side-status-toggle on' : 'icon-btn side-status-toggle'}
                aria-label={expanded ? pack.collapseErrors : pack.showErrors}
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                <ChevronDownIcon />
              </button>
            </Hint>
          ) : null}
          <Hint label={pack.close} align="end">
            <button type="button" className="icon-btn" aria-label={pack.close} onClick={() => setClosed(session)}>
              <CloseIcon />
            </button>
          </Hint>
        </div>
      </div>
      <div className={view?.progress ? 'side-progress-slot on' : 'side-progress-slot'}>
        <div>
          <div
            className="side-progress"
            role="progressbar"
            aria-valuenow={frameProgress ? Math.min(frameProgress.current, frameProgress.total) : 0}
            aria-valuemin={0}
            aria-valuemax={frameProgress?.total ?? 0}
            aria-label={pack.writeProgress}
          >
            <span ref={fillRef} className="side-progress-fill" />
          </div>
        </div>
      </div>
      {view?.failed ? (
        <div className="side-status-panel">
          <div>
            <ErrorScroll watch={view.errors.length}>
              {view.errors.map((item) => (
                <li key={item.path}>
                  <span>
                    {baseName(item.path)} — {tr(item.error)}
                  </span>
                  {item.code === 'locked' || item.code === 'readonly' ? (
                    <button type="button" className="btn" onClick={() => void saveCopy(item.path)} disabled={saving}>
                      {pack.copy}
                    </button>
                  ) : null}
                </li>
              ))}
            </ErrorScroll>
          </div>
        </div>
      ) : null}
    </div>
  )
}

import { Component, useEffect, type ErrorInfo, type ReactNode, type RefObject } from 'react'
import { useI18n } from '@/shared/i18n'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { restartInSafeMode } from './safe-mode'

/** Описание сбоя, отображаемое на экране ошибки: краткое сообщение и стек вызовов. */
export interface CrashInfo {
  message: string
  stack: string
}

/** Приводит произвольное значение (Error, строка или иное) к структуре CrashInfo. */
function describeError(error: unknown): CrashInfo {
  if (error instanceof Error) {
    const message = error.message.trim()
    const title = error.name && message && error.name !== 'Error' ? `${error.name}: ${message}` : message || error.name
    return { message: title, stack: error.stack?.trim() ?? '' }
  }
  if (typeof error === 'string') return { message: error.trim(), stack: '' }
  return { message: '', stack: '' }
}

/** Формирует текст для отчёта об ошибке: сообщение и стек, разделённые пустой строкой. */
function reportText(info: CrashInfo): string {
  return [info.message, info.stack].filter(Boolean).join('\n\n')
}

/**
 * Экран критической ошибки. Предлагает перезагрузить окно или сообщить об ошибке
 * (текст отчёта передаётся в системный обработчик openIssues).
 */
export function CrashScreen({ info }: { info: CrashInfo }) {
  const { pack } = useI18n()
  const message = info.message || pack.crashUnknown
  const details = [message, info.stack].filter(Boolean).join('\n\n')
  // App размонтирован вместе со своей подпиской: без этой окно было бы не закрыть
  useEffect(() => window.musicTagEditor?.onCloseQuery(() => void window.musicTagEditor.confirmClose()), [])
  return (
    <div className="crash-screen" role="alert">
      <div className="crash-card">
        <h1>{pack.crashTitle}</h1>
        <p>{pack.crashLead}</p>
        <h2>{pack.crashDetails}</h2>
        <AxisScroll className="crash-scroll" watch={details} shade>
          {(ref) => (
            <pre ref={ref as RefObject<HTMLPreElement | null>} className="crash-details" tabIndex={0}>{details}</pre>
          )}
        </AxisScroll>
        <div className="crash-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              if (window.musicTagEditor) void window.musicTagEditor.reloadWindow()
              else window.location.reload()
            }}
          >
            {pack.crashReload}
          </button>
          <button type="button" className="btn" onClick={restartInSafeMode}>
            {pack.crashSafeMode}
          </button>
          <button type="button" className="btn" onClick={() => void window.musicTagEditor?.openIssues(reportText({ message, stack: info.stack }))}>
            {pack.crashReport}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Состояние границы ошибок: информация о сбое либо null, если сбоя не было. */
interface BoundaryState {
  info: CrashInfo | null
}

// Сбои, возникшие до монтирования CrashBoundary (например, на старте приложения).
const waiting: CrashInfo[] = []
// Обработчик публикации сбоя; устанавливается смонтированной границей ошибок.
let publish: ((info: CrashInfo) => void) | null = null

/** Передаёт сбой границе ошибок, а если она ещё не смонтирована — помещает его в очередь. */
function remember(error: unknown): void {
  const info = describeError(error)
  if (!info.message && !info.stack) return
  if (publish) publish(info)
  else waiting.push(info)
}

/** Единожды подключает глобальные обработчики error и unhandledrejection. */
function installCrashHooks(): void {
  const host = window as Window & { __mteCrash?: boolean }
  if (host.__mteCrash) return
  host.__mteCrash = true
  window.addEventListener('error', (event) => {
    if (event.target && event.target !== window) return
    // Браузер откладывает часть замеров на следующий кадр: это предупреждение, а не сбой
    if (!event.error && event.message?.startsWith('ResizeObserver loop')) return
    remember(event.error ?? event.message)
  })
  // отклонённый промис не ломает отрисовку: несохранённые правки не должны пропадать из-за него
  window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled rejection', event.reason)
  })
}

/**
 * Граница ошибок React: перехватывает сбои отрисовки дочерних компонентов, а также
 * необработанные ошибки и отклонённые промисы окна, и отображает CrashScreen.
 */
export class CrashBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { info: null }

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { info: describeError(error) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    const base = describeError(error)
    const stack = [base.stack, info.componentStack?.trim()].filter(Boolean).join('\n\n')
    this.setState({ info: { message: base.message, stack } })
  }

  componentDidMount(): void {
    installCrashHooks()
    publish = (info) => {
      this.setState((state) => (state.info ? state : { info }))
    }
    const queued = waiting.shift()
    if (queued) this.setState((state) => (state.info ? state : { info: queued }))
  }

  componentWillUnmount(): void {
    if (publish) publish = null
  }

  render(): ReactNode {
    if (this.state.info) return <CrashScreen info={this.state.info} />
    return this.props.children
  }
}
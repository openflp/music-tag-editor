import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { localTime, parseLog } from '@shared/log-lines'
import { Input } from '@/components/ui/input'
import { Hint } from '@/components/ui/tooltip'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { CopySwapIcons, useCopied } from '@/shared/ui/copy-swap'
import { FolderOutIcon, RefreshIcon, SearchIcon } from '@/shared/ui/icons'
import { ToolbarGroup } from '@/shared/ui/toolbar-group'

// спиннер появляется только при долгой загрузке и, появившись, не гаснет мгновенно
const SPIN_DELAY = 200
// совпадает с line-height у .st-log
const LINE_HEIGHT = 18
const SPIN_MIN = 400

function useDelayedSpinner(busy: boolean): boolean {
  const [shown, setShown] = useState(false)
  const since = useRef(0)

  useEffect(() => {
    if (busy === shown) return
    const wait = busy ? SPIN_DELAY : Math.max(0, since.current + SPIN_MIN - Date.now())
    const timer = window.setTimeout(() => {
      if (busy) since.current = Date.now()
      setShown(busy)
    }, wait)
    return () => window.clearTimeout(timer)
  }, [busy, shown])

  return shown
}

/** Вкладка «Логи»: конец журнала приложения, обновление, копирование и переход к файлу. */
export function LogsPage() {
  const { pack } = useI18n()
  const notify = useEditor((state) => state.notify)
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(true)
  const view = useRef<HTMLDivElement | null>(null)
  const [copied, flash] = useCopied()
  // отрисовка тысяч строк дольше самого чтения: она идёт в фоне и тоже считается загрузкой
  const shown = useDeferredValue(text)
  const pending = busy || shown !== text
  const spinning = useDelayedSpinner(pending)

  // в файле время в UTC, на экране (и в поиске) — местное
  const lines = useMemo(
    () => parseLog(shown).map((line) => ({ ...line, tokens: line.tokens.map((token) => (token.kind === 'time' ? { ...token, text: localTime(token.text) } : token)) })),
    [shown]
  )

  // номер строки — из полного журнала, чтобы найденное можно было отыскать в файле
  const found = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return lines
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => !needle || line.tokens.map((token) => token.text).join('').toLowerCase().includes(needle))
  }, [lines, query])

  // без useMemo каждое обновление спиннера заново сверяло бы все строки
  const rows = useMemo(
    () => found.map(({ line, number }) => (
      <div key={number} data-line={number} className={`st-log-line is-${line.level}`}>
        {line.tokens.length === 0 ? <br /> : line.tokens.map((token, at) => <span key={at} className={`lg-${token.kind}`}>{token.text}</span>)}
      </div>
    )),
    [found]
  )

  const load = useCallback(async () => {
    setBusy(true)
    try {
      setText((await window.musicTagEditor?.readLogs()) ?? '')
    } catch {
      notify({ kind: 'err', text: pack.logsFailed })
    } finally {
      setBusy(false)
    }
  }, [notify, pack])

  useEffect(() => {
    void load()
  }, [load])

  // новые записи в конце файла
  useEffect(() => {
    const element = view.current
    if (element) element.scrollTop = element.scrollHeight
  }, [shown, query])

  const copy = () => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        flash()
        notify({ kind: 'ok', text: pack.logsCopied })
      })
      .catch(() => notify({ kind: 'err', text: pack.logsFailed }))
  }

  return (
    <section className="st-page st-logs">
      <div className="st-logs-bar">
        <label className="st-search">
          <SearchIcon />
          <Input variant="bare" value={query} placeholder={pack.logsSearch} aria-label={pack.logsSearch} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <ToolbarGroup>
          <Hint label={pack.logsRefresh}>
            <button type="button" className="icon-btn" aria-label={pack.logsRefresh} onClick={() => void load()}>
              <RefreshIcon />
            </button>
          </Hint>
          <Hint label={copied ? pack.copied : pack.logsCopy}>
            <button type="button" className={copied ? 'icon-btn copy-swap copied' : 'icon-btn copy-swap'} aria-label={copied ? pack.copied : pack.logsCopy} disabled={!text} onClick={copy}>
              <CopySwapIcons />
            </button>
          </Hint>
          <Hint label={pack.openLogs}>
            <button type="button" className="icon-btn" aria-label={pack.openLogs} onClick={() => void window.musicTagEditor?.openLogs()}>
              <FolderOutIcon />
            </button>
          </Hint>
        </ToolbarGroup>
      </div>
      {/* фокус нужен, чтобы журнал прокручивался с клавиатуры; номера строк рисует CSS и в выделение они не попадают */}
      <AxisScroll className="st-log-box" lineStep={LINE_HEIGHT} watch={`${query}\n${shown}`}>
        {(body) => (
          <>
          <div
            ref={(element) => {
              body.current = element
              view.current = element
            }}
            className="st-log"
            role="region"
            tabIndex={0}
            aria-label={pack.settingsLogs}
            data-readonly-text=""
            aria-busy={pending}
          >
            {found.length === 0 ? pending || spinning ? null : <div className="st-log-empty">{lines.length === 0 ? pack.logsEmpty : pack.logsNotFound}</div> : rows}
          </div>
          {spinning ? <div className="st-log-loading" role="status" aria-label={pack.reading}><span className="cmd-spinner" aria-hidden="true" /></div> : null}
          </>
        )}
      </AxisScroll>
    </section>
  )
}

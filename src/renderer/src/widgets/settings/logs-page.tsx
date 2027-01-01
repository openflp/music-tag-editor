import { useCallback, useEffect, useRef, useState } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { OpenExternalIcon, RefreshIcon } from './settings-icons'

/** Вкладка «Логи»: конец журнала приложения, обновление, копирование и переход к файлу. */
export function LogsPage() {
  const { pack } = useI18n()
  const notify = useEditor((state) => state.notify)
  const [text, setText] = useState('')
  const view = useRef<HTMLPreElement>(null)

  const load = useCallback(async () => {
    try {
      setText((await window.musicTagEditor?.readLogs()) ?? '')
    } catch {
      notify({ kind: 'err', text: pack.logsFailed })
    }
  }, [notify, pack])

  useEffect(() => {
    void load()
  }, [load])

  // новые записи в конце файла
  useEffect(() => {
    const element = view.current
    if (element) element.scrollTop = element.scrollHeight
  }, [text])

  const copy = () => {
    void navigator.clipboard
      .writeText(text)
      .then(() => notify({ kind: 'ok', text: pack.logsCopied }))
      .catch(() => notify({ kind: 'err', text: pack.logsFailed }))
  }

  return (
    <section className="st-page">
      <div className="st-actions">
        <button type="button" className="btn" onClick={() => void load()}>
          <RefreshIcon />
          <span>{pack.logsRefresh}</span>
        </button>
        <button type="button" className="btn" disabled={!text} onClick={copy}>
          <span>{pack.logsCopy}</span>
        </button>
        <button type="button" className="btn" onClick={() => void window.musicTagEditor?.openLogs()}>
          <OpenExternalIcon />
          <span>{pack.openLogs}</span>
        </button>
      </div>
      {/* фокус нужен, чтобы журнал прокручивался с клавиатуры */}
      <pre ref={view} className="st-log" tabIndex={0} aria-label={pack.settingsLogs}>{text || pack.logsEmpty}</pre>
    </section>
  )
}

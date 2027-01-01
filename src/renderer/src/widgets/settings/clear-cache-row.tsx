import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { SettingsRow } from './settings-ui'

const megabytes = (bytes: number) => (bytes / 1_048_576).toFixed(1)

/** Строка «Кэш приложения»: размер, очистка после подтверждения и сообщение об итоге. */
export function ClearCacheRow() {
  const { pack } = useI18n()
  const notify = useEditor((state) => state.notify)
  const [size, setSize] = useState<number | null>(null)
  const [asking, setAsking] = useState(false)
  const [clearing, setClearing] = useState(false)

  useEffect(() => {
    let alive = true
    void window.musicTagEditor?.cacheSize().then((bytes) => {
      if (alive) setSize(bytes)
    }).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const clear = async () => {
    setClearing(true)
    try {
      const result = await window.musicTagEditor.clearCache()
      setSize(result.size)
      notify({ kind: 'ok', text: pack.cacheCleared.replace('{size}', megabytes(result.freed)) })
    } catch {
      notify({ kind: 'err', text: pack.cacheClearFailed })
    }
    setClearing(false)
    setAsking(false)
  }

  return (
    <>
      <SettingsRow title={pack.settingsCache} hint={size === null ? pack.settingsCacheHint : `${pack.settingsCacheHint} ${pack.cacheSize.replace('{size}', megabytes(size))}`}>
        <button type="button" className="btn" disabled={clearing} onClick={() => setAsking(true)}>
          <span>{pack.cacheClear}</span>
        </button>
      </SettingsRow>
      <Dialog open={asking} onOpenChange={(next) => { if (!clearing) setAsking(next) }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.cacheAskTitle}</DialogTitle>
            <DialogDescription>{pack.cacheAskBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" disabled={clearing} onClick={() => setAsking(false)} autoFocus>
              <span>{pack.cancel}</span>
            </button>
            <button type="button" className="btn danger" disabled={clearing} onClick={() => void clear()}>
              <span>{clearing ? pack.cacheClearing : pack.cacheClear}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// Окна, открываемые из заголовка: настройки и «О программе».
import { useEffect, useState } from 'react'
import { GithubIcon } from '@/shared/ui/icons'
import { shortcutMatches } from '@/features/settings/prefs'
import { SettingsDialog, type SettingsSection } from '@/widgets/settings/SettingsDialog'
import { useI18n } from '@/shared/i18n'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

function isSettingsSection(value: unknown): value is SettingsSection {
  return value === 'language' || value === 'shortcuts' || value === 'operators' || value === 'writing' || value === 'playback' || value === 'export' || value === 'system' || value === 'updates' || value === 'logs'
}

/** Диалог настроек: открывается кнопкой в заголовке, из меню, палитры и по сочетанию клавиш. */
export function SettingsHost() {
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState<SettingsSection | undefined>(undefined)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!shortcutMatches('settings', event)) return
      event.preventDefault()
      setSection(undefined)
      setOpen((value) => !value)
    }
    const onOpen = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : undefined
      setSection(isSettingsSection(detail) ? detail : undefined)
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mte-open-settings', onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mte-open-settings', onOpen)
    }
  }, [])
  return <SettingsDialog open={open} section={section} onClose={() => setOpen(false)} />
}

// Окно «О программе»: имя и версия. Открывается из меню «Справка» и по команде нативного меню (macOS).
export function AboutHost() {
  const { pack } = useI18n()
  const [open, setOpen] = useState(false)
  const [version, setVersion] = useState('')
  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener('mte-open-about', show)
    const off = window.musicTagEditor?.onMenu((command) => {
      if (command === 'about') show()
    })
    return () => {
      window.removeEventListener('mte-open-about', show)
      off?.()
    }
  }, [])
  useEffect(() => {
    if (!open || version) return
    void window.musicTagEditor?.appVersion().then(setVersion).catch(() => undefined)
  }, [open, version])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="ask-dialog" size="sm" closeLabel={pack.close} data-no-track-nav="" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Music Tag Editor</DialogTitle>
          <DialogDescription>{pack.aboutVersion} {version || '—'}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button type="button" className="btn" onClick={() => void window.musicTagEditor?.openRepository()}>
            <GithubIcon />
            <span>{pack.github}</span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

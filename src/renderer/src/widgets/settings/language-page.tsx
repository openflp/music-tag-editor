import { type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, useState } from 'react'
import { languagePackTemplate } from '@shared/language-pack'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Hint } from '@/components/ui/tooltip'
import { useEditor } from '@/features/editor/model/store'
import { languagePacks, menuLocaleOf, removeLanguagePack, saveLanguagePack, useI18n, type ActiveLocale } from '@/shared/i18n'
import { FadeText } from '@/shared/ui/fade-text'
import { CheckIcon, ImportIcon, SampleIcon, TrashIcon } from './settings-icons'
import { Hl, RowMenu, SettingsGroup, SettingsRow } from './settings-ui'

type LanguageRow = { id: string; name: string; base: string; locale: ActiveLocale; removable: boolean }

/** Язык приложения: строка целиком выбирает язык, текущий отмечен галочкой. Ниже — загрузка своего пакета. */
export function LanguagePage() {
  const { locale, pack, setLocale } = useI18n()
  const notify = useEditor((state) => state.notify)
  const [loading, setLoading] = useState(false)
  const packs = languagePacks()
  const baseLabel = (base: 'ru' | 'en') => (base === 'en' ? 'English' : 'Русский')
  const rows: LanguageRow[] = [
    { id: 'ru', name: 'Русский', base: pack.settingsPackBuiltin, locale: 'ru', removable: false },
    { id: 'en', name: 'English', base: pack.settingsPackBuiltin, locale: 'en', removable: false },
    ...packs.map((item) => ({ id: item.id, name: item.name, base: baseLabel(item.base), locale: `pack:${item.id}` as const, removable: true }))
  ]

  const loadPack = async () => {
    if (!window.musicTagEditor || loading) return
    setLoading(true)
    try {
      const loaded = await window.musicTagEditor.loadLanguagePack()
      if (!loaded) return
      const saved = saveLanguagePack(loaded)
      setLocale(`pack:${saved.id}`)
    } catch {
      notify({ kind: 'err', text: pack.settingsPackBad })
    } finally {
      setLoading(false)
    }
  }

  // Клики из меню «⋯» (оно в портале) всплывают по дереву React, но не лежат внутри строки в DOM: их пропускаем.
  const onPick = (row: LanguageRow) => (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return
    if (event.target instanceof Element && event.target.closest('button')) return
    setLocale(row.locale)
  }

  const onPickKey = (row: LanguageRow) => (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    setLocale(row.locale)
  }

  return (
    <section className="st-page">
      <SettingsGroup role="radiogroup" label={pack.language}>
        {rows.map((row) => {
          const on = row.locale === locale
          return (
            <div
              key={row.locale}
              role="radio"
              aria-checked={on}
              tabIndex={0}
              className={on ? 'st-row st-pick on' : 'st-row st-pick'}
              onClick={onPick(row)}
              onKeyDown={onPickKey(row)}
            >
              <span className="st-copy">
                <span className="st-title"><FadeText className="st-name"><b><Hl text={row.name} /></b></FadeText></span>
                <FadeText className="st-hint"><Hl text={row.base} /></FadeText>
              </span>
              <CheckIcon className="st-check" aria-hidden="true" />
              {row.removable ? (
                <RowMenu label={pack.menuMore}>
                  <DropdownMenuItem variant="destructive" onSelect={() => removeLanguagePack(row.id)}>
                    <TrashIcon />
                    {pack.removeOne}
                  </DropdownMenuItem>
                </RowMenu>
              ) : null}
            </div>
          )
        })}
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow title={pack.settingsPacks} hint={pack.settingsPackHint} stack>
          <span className="st-actions">
            <button type="button" className="btn" disabled={loading} onClick={() => void loadPack()}>
              <ImportIcon />
              <span><Hl text={pack.settingsPackLoad} /></span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void window.musicTagEditor?.saveText({ text: languagePackTemplate(menuLocaleOf(locale)), name: 'language-pack.json' }).catch(() => notify({ kind: 'err', text: pack.exportFail }))}
            >
              <SampleIcon />
              <span><Hl text={pack.settingsPackSample} /></span>
            </button>
          </span>
        </SettingsRow>
      </SettingsGroup>
    </section>
  )
}

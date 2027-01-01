import { useEffect, useRef, useState } from 'react'
import { compareVersions, FIRST_RECOMMENDED_VERSION, type ReleaseInfo } from '@shared/update'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { setCheckUpdates, usePrefs } from '@/features/settings/prefs'
import { useUpdateState } from '@/features/update/use-update-state'
import { menuLocaleOf, useI18n } from '@/shared/i18n'
import { OpenExternalIcon, RefreshIcon } from './settings-icons'
import { Hl, SettingsGroup, SwitchRow } from './settings-ui'

function sameReleases(left: readonly ReleaseInfo[], right: readonly ReleaseInfo[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => {
    const other = right[index]
    return other !== undefined && item.tag === other.tag && item.version === other.version && item.publishedAt === other.publishedAt && item.prerelease === other.prerelease
  })
}

type UpdateTone = 'idle' | 'checking' | 'ok' | 'new' | 'fail'

// Частые нажатия на «Проверить»: пока идёт запрос, повторный клик игнорируется, у спиннера есть минимальная
// длительность (иначе на кэшированном ответе он мигает), а после проверки кнопка на несколько секунд неактивна.
const MIN_CHECK_MS = 600
const CHECK_COOLDOWN_MS = 4000

export function UpdatePage() {
  const { pack, locale } = useI18n()
  const prefs = usePrefs()
  const update = useUpdateState()
  const [current, setCurrent] = useState('')
  const [versions, setVersions] = useState<ReleaseInfo[]>([])
  const [checked, setChecked] = useState(false)
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const [checking, setChecking] = useState(false)
  const [cooling, setCooling] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)
  const coolRef = useRef(false)
  const alive = useRef(true)
  const coolTimer = useRef(0)

  useEffect(() => {
    alive.current = true
    void window.musicTagEditor?.appVersion().then((version) => {
      if (alive.current) setCurrent(version)
    }).catch(() => undefined)
    return () => {
      alive.current = false
      window.clearTimeout(coolTimer.current)
    }
  }, [])

  const check = async () => {
    // ref, а не состояние: два быстрых клика приходят до перерисовки, и состояние ещё «не занято»
    if (!window.musicTagEditor || busy.current || coolRef.current) return
    busy.current = true
    setChecking(true)
    setFailed(false)
    const started = performance.now()
    let result: Awaited<ReturnType<typeof window.musicTagEditor.checkUpdates>> | null = null
    try {
      result = await window.musicTagEditor.checkUpdates()
    } catch {
      result = null
    }
    const rest = MIN_CHECK_MS - (performance.now() - started)
    if (rest > 0) await new Promise((resolve) => window.setTimeout(resolve, rest))
    busy.current = false
    if (!alive.current) return
    if (result) {
      const fresh = result
      setCurrent((prev) => (prev === fresh.current ? prev : fresh.current))
      setVersions((prev) => (sameReleases(prev, fresh.versions) ? prev : fresh.versions))
      setChecked(true)
      setCheckedAt(new Date())
    } else {
      setFailed(true)
    }
    setChecking(false)
    setCooling(true)
    coolRef.current = true
    window.clearTimeout(coolTimer.current)
    coolTimer.current = window.setTimeout(() => {
      coolRef.current = false
      if (alive.current) setCooling(false)
    }, CHECK_COOLDOWN_MS)
  }

  const dateOf = (iso: string) => {
    if (!iso) return '—'
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return '—'
    return new Intl.DateTimeFormat(menuLocaleOf(locale), { dateStyle: 'medium' }).format(date)
  }

  const timeOf = (date: Date) => new Intl.DateTimeFormat(menuLocaleOf(locale), { timeStyle: 'short' }).format(date)

  const ahead = (item: ReleaseInfo) => Boolean(current) && !item.prerelease && compareVersions(item.version, current) > 0
  const newest = versions.find((item) => !item.prerelease && ahead(item)) ?? null

  const tone: UpdateTone = checking ? 'checking' : failed ? 'fail' : !checked ? 'idle' : newest ? 'new' : 'ok'
  const title =
    tone === 'checking'
      ? pack.settingsUpdateChecking
      : tone === 'fail'
        ? pack.settingsUpdateFail
        : tone === 'idle'
          ? pack.settingsUpdateIdle
          : tone === 'new'
            ? `${pack.settingsUpdateNewer}: ${newest?.version ?? ''}`
            : versions.length === 0
              ? pack.settingsUpdateNone
              : pack.settingsUpdateLatest
  const progress =
    update.status === 'downloading'
      ? `${pack.updateDownloading}: ${update.percent}%`
      : update.status === 'installing'
        ? pack.updateInstalling
        : update.status === 'error'
          ? pack.updateFailed
          : ''

  const detail = [
    progress,
    `${pack.settingsUpdateCurrent}: ${current || '—'}`,
    checkedAt && !checking ? pack.settingsUpdateCheckedAt.replace('{time}', timeOf(checkedAt)) : ''
  ]
    .filter(Boolean)
    .join(' · ')

  const noteOf = (item: ReleaseInfo) => {
    if (item.prerelease) return pack.settingsUpdatePrerelease
    const notes = [
      current && compareVersions(item.version, current) === 0 ? pack.settingsUpdateCurrentBadge : '',
      compareVersions(item.version, FIRST_RECOMMENDED_VERSION) < 0 ? pack.settingsUpdateOutdated : ''
    ]
    return notes.filter(Boolean).join(' · ')
  }

  const checkButton = (primary: boolean) => (
    <Hint label={cooling && !checking ? pack.settingsUpdateWait : pack.settingsUpdateCheckHint} side="top" align="start">
      <button type="button" className={primary ? 'btn primary' : 'btn'} aria-disabled={checking || cooling} onClick={() => void check()}>
        <RefreshIcon className={checking ? 'st-spin' : undefined} />
        <span><Hl text={pack.settingsUpdateCheck} /></span>
      </button>
    </Hint>
  )

  return (
    <section className="st-page">
      <div className={`st-status is-${tone}`}>
        <div className="st-status-copy" role={tone === 'fail' ? 'alert' : 'status'}>
          <strong>{title}</strong>
          <span>{detail}</span>
        </div>
        <div className="st-actions">
          {update.status === 'idle' && tone === 'new' ? (
            <button type="button" className="btn primary" onClick={() => void window.musicTagEditor?.downloadUpdate()}>
              <span>{pack.updateDownload}</span>
            </button>
          ) : null}
          {update.status === 'error' ? (
            <button type="button" className="btn primary" onClick={() => void window.musicTagEditor?.downloadUpdate()}>
              <span>{pack.updateRetry}</span>
            </button>
          ) : null}
          {update.status === 'downloading' ? (
            <button type="button" className="btn" onClick={() => void window.musicTagEditor?.cancelUpdate()}>
              <span>{pack.cancel}</span>
            </button>
          ) : null}
          {update.status === 'ready' ? (
            <button type="button" className="btn primary" onClick={() => void window.musicTagEditor?.installUpdate()}>
              <span>{pack.updateInstall}</span>
            </button>
          ) : null}
          {tone === 'new' && newest ? (
            <Hint label={pack.settingsUpdateReleaseHint} side="top" align="start">
              <button type="button" className={update.status === 'unsupported' ? 'btn primary' : 'btn'} onClick={() => void window.musicTagEditor?.openRelease(newest.tag)}>
                <OpenExternalIcon />
                <span><Hl text={pack.settingsUpdateRelease} /></span>
              </button>
            </Hint>
          ) : null}
          {checkButton(tone !== 'new' && update.status !== 'ready' && update.status !== 'error')}
          {/* при новой версии уже есть «Открыть релиз»: вторая похожая кнопка не нужна */}
          {tone === 'new' ? null : (
            <Hint label={pack.settingsUpdateOpenHint} side="top" align="start">
              <button type="button" className="btn" onClick={() => void window.musicTagEditor?.openReleases()}>
                <OpenExternalIcon />
                <span><Hl text={pack.settingsUpdateOpen} /></span>
              </button>
            </Hint>
          )}
        </div>
      </div>
      <SettingsGroup>
        <SwitchRow title={pack.settingsUpdateStartup} hint={pack.settingsUpdateStartupHint} on={prefs.checkUpdates} onChange={setCheckUpdates} />
      </SettingsGroup>
      {versions.length > 0 ? (
        <SettingsGroup>
          {versions.map((item) => {
            const newer = ahead(item)
            const note = noteOf(item)
            return (
              <div key={item.tag} className={newer ? 'st-row st-release is-new' : item.version === current ? 'st-row st-release is-current' : 'st-row st-release'}>
                <span className="st-version">{item.version}</span>
                <span className="st-date">{dateOf(item.publishedAt)}</span>
                <FadeText className="st-note-cell">{newer ? <span className="st-tag">{pack.settingsUpdateAhead}</span> : note}</FadeText>
                <Hint label={`${pack.settingsUpdateRelease} ${item.version}`} side="left">
                  <button type="button" className="icon-btn" aria-label={`${pack.settingsUpdateRelease} ${item.version}`} onClick={() => void window.musicTagEditor?.openRelease(item.tag)}>
                    <OpenExternalIcon />
                  </button>
                </Hint>
              </div>
            )
          })}
        </SettingsGroup>
      ) : null}
    </section>
  )
}

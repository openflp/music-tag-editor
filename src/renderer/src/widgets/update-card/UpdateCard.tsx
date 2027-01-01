// Карточка о новой версии в левом нижнем углу. Не блокирует работу: без подложки и без захвата фокуса.
import { useEffect, useState, type RefObject } from 'react'
import { splitImage } from '@shared/markdown'
import type { ReleaseInfo } from '@shared/update'
import { useUpdateState } from '@/features/update/use-update-state'
import { useI18n } from '@/shared/i18n'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { ChevronDownIcon, CloseIcon, OpenExternalIcon } from '@/shared/ui/icons'
import { Markdown } from '@/shared/ui/markdown'

interface Offer {
  current: string
  release: ReleaseInfo
}

const openLink = (href: string) => void window.musicTagEditor?.openLink(href)

export function UpdateCard() {
  const { pack } = useI18n()
  const [offer, setOffer] = useState<Offer | null>(null)
  const [broken, setBroken] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const update = useUpdateState()
  useEffect(() => {
    const show = (event: Event) => {
      if (!(event instanceof CustomEvent)) return
      setBroken(false)
      setExpanded(false)
      setOffer(event.detail as Offer)
    }
    window.addEventListener('mte-update-available', show)
    return () => window.removeEventListener('mte-update-available', show)
  }, [])
  if (!offer) return null
  const { current, release } = offer
  const { image, text } = splitImage(release.notes ?? '')
  const close = () => setOffer(null)
  return (
    <aside
      className="update-card"
      aria-labelledby="update-card-title"
      data-no-track-nav=""
      onKeyDown={(event) => {
        if (event.key === 'Escape') close()
      }}
    >
      <div className="update-cover">
        {image && !broken ? (
          <img className="update-shot" src={image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        ) : (
          <img className="update-logo" src="./icon.png" alt="" />
        )}
        <button type="button" className="icon-btn x-round update-close" aria-label={pack.close} onClick={close}>
          <CloseIcon size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="update-sep" />
      <div className="update-head">
        <h2 id="update-card-title">{release.name || release.version}</h2>
        <p>{pack.settingsUpdateNewer}: {current} → {release.version}</p>
      </div>
      <button
        type="button"
        className="update-toggle"
        aria-expanded={expanded}
        aria-controls="update-card-notes"
        onClick={() => setExpanded((value) => !value)}
      >
        <span>{expanded ? pack.updateHideNotes : pack.updateShowNotes}</span>
        <ChevronDownIcon size={16} aria-hidden="true" />
      </button>
      {/* inert: в свёрнутом блоке ссылки не должны получать фокус с клавиатуры. */}
      <div id="update-card-notes" className={expanded ? 'update-fold open' : 'update-fold'} inert={!expanded}>
        <div className="update-fold-inner">
          <AxisScroll className="update-scroll" watch={text} shade>
            {(ref) => (
              <div ref={ref as RefObject<HTMLDivElement | null>} className="update-notes" tabIndex={0}>
                {text.trim() ? <Markdown source={text} onOpenLink={openLink} /> : <p>{pack.updateNoNotes}</p>}
              </div>
            )}
          </AxisScroll>
        </div>
      </div>
      {update.status === 'downloading' ? (
        <div className="update-progress">
          <span>{pack.updateDownloading}: {update.percent}%</span>
          <div className="write-progress" role="progressbar" aria-label={pack.updateDownloading} aria-valuemin={0} aria-valuemax={100} aria-valuenow={update.percent}>
            <div style={{ width: `${update.percent}%` }} />
          </div>
        </div>
      ) : null}
      {update.status === 'error' ? <p className="update-error" role="alert">{pack.updateFailed}</p> : null}
      <div className="update-actions">
        {update.status === 'downloading' ? (
          <button type="button" className="btn" onClick={() => void window.musicTagEditor?.cancelUpdate()}>
            <span>{pack.cancel}</span>
          </button>
        ) : (
          <button type="button" className="btn" onClick={close}>
            <span>{pack.updateLater}</span>
          </button>
        )}
        {update.status === 'unsupported' || update.status === 'error' ? (
          <button
            type="button"
            className={update.status === 'unsupported' ? 'btn primary' : 'btn'}
            onClick={() => {
              void window.musicTagEditor?.openRelease(release.tag)
              close()
            }}
          >
            <OpenExternalIcon />
            <span>{pack.settingsUpdateRelease}</span>
          </button>
        ) : null}
        {update.status === 'idle' || update.status === 'error' ? (
          <button type="button" className="btn primary" onClick={() => void window.musicTagEditor?.downloadUpdate()}>
            <span>{update.status === 'error' ? pack.updateRetry : pack.updateDownload}</span>
          </button>
        ) : null}
        {update.status === 'ready' || update.status === 'installing' ? (
          <button type="button" className="btn primary" disabled={update.status === 'installing'} onClick={() => void window.musicTagEditor?.installUpdate()}>
            <span>{update.status === 'installing' ? pack.updateInstalling : pack.updateInstall}</span>
          </button>
        ) : null}
      </div>
    </aside>
  )
}

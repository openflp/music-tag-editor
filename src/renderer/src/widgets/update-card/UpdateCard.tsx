// Карточка о новой версии в левом нижнем углу. Не блокирует работу: без подложки и без захвата фокуса.
import { useEffect, useState, type RefObject } from 'react'
import { splitImage } from '@shared/markdown'
import type { ReleaseInfo } from '@shared/update'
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
      <div className="update-actions">
        <button type="button" className="btn" onClick={close}>
          <span>{pack.updateLater}</span>
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            void window.musicTagEditor?.openRelease(release.tag)
            close()
          }}
        >
          <OpenExternalIcon />
          <span>{pack.settingsUpdateRelease}</span>
        </button>
      </div>
    </aside>
  )
}

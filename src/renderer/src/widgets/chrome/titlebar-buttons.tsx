// Кнопки заголовка окна: сайдбар, вид списка, плеер, правая панель, история файлов, раскладка.
import { useEditor } from '@/features/editor/model/store'
import { Hint } from '@/components/ui/tooltip'
import { setSideView, useSideView } from '@/features/editor/lib/side-view'
import { ViewListIcon, ViewTreeIcon, SettingsIcon } from '@/shared/ui/icons'
import { ArrowLeftIcon, ArrowRightIcon, LayoutIcon, PlayerToggleIcon, SidebarIcon } from '@/shared/ui/icons'
import { openLayoutPicker } from './layout-picker'
import { ariaChord, formatChord, useShortcut } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'

export function SidebarToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { pack } = useI18n()
  const chord = useShortcut('sidebar')
  const label = open ? pack.hideList : pack.showList
  return (
    <Hint label={chord ? `${label} · ${formatChord(chord)}` : label}>
      <button type="button" className="icon-btn" aria-label={label} aria-pressed={open} aria-keyshortcuts={ariaChord(chord) || undefined} onClick={onToggle}>
        <SidebarIcon off={!open} />
      </button>
    </Hint>
  )
}

// Переключатель вида списка (список / дерево): правый край зоны сайдбара в titlebar.
export function SidebarViewSwitch() {
  const { pack } = useI18n()
  const view = useSideView()
  return (
    <div className="view-switch" role="group" aria-label={pack.viewMode} data-view={view}>
      <Hint label={pack.viewList}>
        <button type="button" className="view-opt" aria-label={pack.viewList} aria-pressed={view === 'list'} onClick={() => setSideView('list')}>
          <ViewListIcon />
        </button>
      </Hint>
      <Hint label={pack.viewTree}>
        <button type="button" className="view-opt" aria-label={pack.viewTree} aria-pressed={view === 'tree'} onClick={() => setSideView('tree')}>
          <ViewTreeIcon />
        </button>
      </Hint>
    </div>
  )
}

export function SettingsButton() {
  const { pack } = useI18n()
  const chord = useShortcut('settings')
  return (
    <Hint label={chord ? `${pack.settings} · ${formatChord(chord)}` : pack.settings}>
      <button type="button" className="icon-btn" aria-label={pack.settings} aria-haspopup="dialog" aria-keyshortcuts={ariaChord(chord) || undefined} onClick={() => window.dispatchEvent(new CustomEvent('mte-open-settings'))}>
        <SettingsIcon />
      </button>
    </Hint>
  )
}

export function PlayerToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { pack } = useI18n()
  const chord = useShortcut('player')
  const label = open ? pack.hidePlayer : pack.showPlayer
  return (
    <Hint label={chord ? `${label} · ${formatChord(chord)}` : label}>
      <button type="button" className="icon-btn" aria-label={label} aria-pressed={open} aria-keyshortcuts={ariaChord(chord) || undefined} onClick={onToggle}>
        <PlayerToggleIcon off={!open} />
      </button>
    </Hint>
  )
}

// Правой панели пока нет: кнопка только хранит состояние (App), содержимое появится позже.
export function FileHistoryNav() {
  const { pack } = useI18n()
  const back = useShortcut('fileBack')
  const forward = useShortcut('fileForward')
  const past = useEditor((state) => state.filePast.length)
  const future = useEditor((state) => state.fileFuture.length)
  const goFileHistory = useEditor((state) => state.goFileHistory)
  const backTip = back ? `${pack.fileBack} · ${formatChord(back)}` : pack.fileBack
  const forwardTip = forward ? `${pack.fileForward} · ${formatChord(forward)}` : pack.fileForward
  return (
    <div className="title-file-nav">
      <Hint label={backTip}>
        <button type="button" className="icon-btn" aria-label={pack.fileBack} aria-keyshortcuts={ariaChord(back) || undefined} disabled={past === 0} onClick={() => goFileHistory(-1)}>
          <ArrowLeftIcon />
        </button>
      </Hint>
      <Hint label={forwardTip}>
        <button type="button" className="icon-btn" aria-label={pack.fileForward} aria-keyshortcuts={ariaChord(forward) || undefined} disabled={future === 0} onClick={() => goFileHistory(1)}>
          <ArrowRightIcon />
        </button>
      </Hint>
    </div>
  )
}

export function LayoutButton() {
  const { pack } = useI18n()
  return (
    <Hint label={pack.customizeLayout}>
      <button type="button" className="icon-btn" aria-label={pack.customizeLayout} aria-haspopup="dialog" onClick={() => openLayoutPicker()}>
        <LayoutIcon />
      </button>
    </Hint>
  )
}

import { useEffect } from 'react'
import { runMenuCommand } from '@/features/editor/lib/use-bindings'
import { getAppSettings, setAppSetting, useAppSettings } from '@/features/settings/app-settings'
import { formatChord, getPrefs, setShowFormatBadges, shortcutOf, usePrefs, type ShortcutId } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import { toggleFullScreen, useFullScreen } from '@/shared/lib/fullscreen'
import { BadgeIcon, ExpandIcon, PinIcon, PlayerToggleIcon, ShrinkIcon, SidebarIcon } from '@/shared/ui/icons'
import type { Pack } from '@shared/i18n'
import { openQuickPick, updateQuickPick, type QuickPickItem } from './quick-pick'

/**
 * «Настроить интерфейс»: режим выбора со списком переключателей (как Customize Layout в VS Code).
 * Выбор пункта переключает его и оставляет список открытым; галочки обновляются на лету.
 * Новый элемент интерфейса добавляется одной записью в layoutItems и одним case в toggle.
 */
const LAYOUT_ID = 'layout'

type LayoutInputs = {
  pack: Pack
  sidebarOpen: boolean
  playerOpen: boolean
  badges: boolean
  onTop: boolean
  fullscreen: boolean
}

let latest: LayoutInputs | null = null

function key(id: ShortcutId): string | undefined {
  const chord = shortcutOf(id)
  if (!chord) return undefined
  return chord.includes('Arrow') ? formatChord(chord) : chord
}

function layoutItems(state: LayoutInputs): QuickPickItem[] {
  const { pack } = state
  const items: QuickPickItem[] = [
    { id: 'sidebar', label: pack.layoutSidebar, icon: <SidebarIcon off={!state.sidebarOpen} />, shortcut: key('sidebar'), picked: state.sidebarOpen },
    { id: 'player', label: pack.layoutPlayer, icon: <PlayerToggleIcon off={!state.playerOpen} />, shortcut: key('player'), picked: state.playerOpen }
  ]
  items.push(
    { id: 'badges', label: pack.settingsFormatBadges, icon: <BadgeIcon />, shortcut: key('formatBadges'), picked: state.badges },
    { id: 'onTop', label: pack.settingsOnTop, icon: <PinIcon />, shortcut: key('onTop'), picked: state.onTop },
    { id: 'fullscreen', label: pack.layoutFullscreen, icon: state.fullscreen ? <ShrinkIcon /> : <ExpandIcon />, shortcut: key('fullscreen'), picked: state.fullscreen }
  )
  return items
}

function toggle(item: QuickPickItem): void {
  switch (item.id) {
    case 'sidebar':
      runMenuCommand('toggleSidebar')
      break
    case 'player':
      runMenuCommand('togglePlayer')
      break
    case 'badges':
      setShowFormatBadges(!getPrefs().showFormatBadges)
      break
    case 'onTop':
      setAppSetting('alwaysOnTop', !getAppSettings().settings.alwaysOnTop)
      break
    case 'fullscreen':
      toggleFullScreen()
      break
  }
}

export function openLayoutPicker(options: { back?: boolean } = {}): void {
  if (!latest) return
  openQuickPick({
    id: LAYOUT_ID,
    title: latest.pack.customizeLayout,
    placeholder: latest.pack.layoutPlaceholder,
    items: layoutItems(latest),
    stay: true,
    back: options.back,
    onPick: toggle
  })
}

/** Монтируется один раз в TitleBar: держит актуальное состояние и обновляет галочки в открытом списке. */
export function useLayoutPickerSync(sidebarOpen: boolean, playerOpen: boolean): void {
  const { pack } = useI18n()
  const onTop = useAppSettings().settings.alwaysOnTop
  const badges = usePrefs().showFormatBadges
  const fullscreen = useFullScreen()
  const state: LayoutInputs = { pack, sidebarOpen, playerOpen, badges, onTop, fullscreen }
  latest = state
  useEffect(() => {
    updateQuickPick(LAYOUT_ID, layoutItems(state))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack, sidebarOpen, playerOpen, badges, onTop, fullscreen])
}

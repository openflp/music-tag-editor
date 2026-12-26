import { useMemo } from 'react'
import { currentTrackPath, isLocked } from '@/features/editor/model/helpers'
import type { ReactNode } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { commandAllowed, runMenuCommand } from '@/features/editor/lib/use-bindings'
import { openQuickPick } from './quick-pick'
import { openLayoutPicker } from './layout-picker'
import type { MenuCommand } from '@shared/types'
import { formatChord, shortcutOf, usePrefs, type ShortcutId } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import {
  CheckIcon,
  ClearListIcon,
  FileIcon,
  FilePlusIcon,
  FolderIcon,
  FolderOutIcon,
  InfoIcon,
  KeyboardIcon,
  LyricsIcon,
  NoteIcon,
  NotesIcon,
  PauseIcon,
  PlayIcon,
  RefreshStopIcon,
  RestoreIcon,
  SectionsIcon,
  SettingsIcon,
  LayoutIcon
} from '@/shared/ui/icons'

export type PaletteCommand = {
  id: string
  label: string
  shortcut?: string
  icon: ReactNode
  /** Вернуть true, если команда открыла режим выбора: палитра в этом случае остаётся открытой. */
  run: () => void | true
}

const SECTIONS = [
  { tab: 'main', label: 'tabMain', shortcut: 'tabMain', Icon: NoteIcon },
  { tab: 'detail', label: 'tabInfo', shortcut: 'tabInfo', Icon: InfoIcon },
  { tab: 'file', label: 'tabFile', shortcut: 'tabFile', Icon: FileIcon }
] as const

export function usePaletteCommands(active: boolean): PaletteCommand[] {
  const { pack } = useI18n()
  const prefs = usePrefs()
  const locked = useEditor((state) => (active ? isLocked(state) : false))
  const loading = useEditor((state) => (active ? state.loading : false))
  const playing = useEditor((state) => {
    if (!active) return false
    const path = currentTrackPath(state)
    return path !== null && state.nowPlaying === path
  })

  return useMemo(
    () => {
      const key = (id: ShortcutId) => {
        const chord = shortcutOf(id)
        if (!chord) return undefined
        return chord.includes('Arrow') ? formatChord(chord) : chord
      }
      const all: PaletteCommand[] = [
      { id: 'open', label: pack.openFiles, shortcut: key('open'), icon: <FilePlusIcon />, run: () => runMenuCommand('open') },
      { id: 'folder', label: pack.openFolder, shortcut: key('folder'), icon: <FolderIcon />, run: () => runMenuCommand('folder') },
      { id: 'save', label: pack.writeTags, shortcut: key('save'), icon: <CheckIcon />, run: () => runMenuCommand('save') },
      {
        id: 'refresh',
        label: loading ? pack.stopLoad : pack.refresh,
        shortcut: key('refresh'),
        icon: <RefreshStopIcon stop={loading} />,
        run: () => runMenuCommand('refresh')
      },
      { id: 'undoAll', label: pack.undoAll, shortcut: key('undoAll'), icon: <RestoreIcon />, run: () => runMenuCommand('undoAll') },
      { id: 'clear', label: pack.clearList, shortcut: key('clear'), icon: <ClearListIcon />, run: () => runMenuCommand('clear') },
      { id: 'reveal', label: pack.revealFile, shortcut: key('reveal'), icon: <FolderOutIcon />, run: () => runMenuCommand('reveal') },
      {
        id: 'play',
        label: playing ? pack.pause : pack.play,
        shortcut: key('play'),
        icon: playing ? <PauseIcon /> : <PlayIcon />,
        run: () => runMenuCommand('play')
      },
      {
        // Одна команда с выбором вместо пяти «Раздел: …» и «Предыдущий / следующий раздел».
        id: 'section',
        label: pack.goToSection,
        icon: <SectionsIcon />,
        run: () => {
          openQuickPick({
            title: pack.goToSection,
            placeholder: pack.pickSectionHint,
            back: true,
            items: SECTIONS.map((item) => ({
              id: item.tab,
              label: pack[item.label],
              icon: <item.Icon />,
              shortcut: key(item.shortcut)
            })),
            onPick: (item) => runMenuCommand(`tab:${item.id}` as MenuCommand)
          })
          return true
        }
      },
      {
        id: 'layout',
        label: pack.customizeLayout,
        icon: <LayoutIcon />,
        run: () => {
          openLayoutPicker({ back: true })
          return true
        }
      },
      { id: 'settings', label: pack.settings, shortcut: key('settings'), icon: <SettingsIcon />, run: () => runMenuCommand('settings') },
      { id: 'helpShortcuts', label: pack.settingsShortcuts, shortcut: key('helpShortcuts'), icon: <KeyboardIcon />, run: () => runMenuCommand('helpShortcuts') }
    ]
      // P32: во время записи остаётся только раскладка окна; «раздел» выполняется командой tab:
      return locked ? all.filter((item) => item.id === 'layout' || commandAllowed(item.id === 'section' ? 'tab:main' : item.id)) : all
    },
    [prefs, pack, loading, playing, locked]
  )
}

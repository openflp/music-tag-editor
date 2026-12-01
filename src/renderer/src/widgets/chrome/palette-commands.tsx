import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { runMenuCommand } from '@/features/editor/lib/use-bindings'
import { copyAllPaths, copySourceDir, copyTracks } from '@/features/editor/lib/copy'
import { formatChord, shortcutOf, usePrefs, type ShortcutId } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BadgeIcon,
  BugIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClearListIcon,
  CopyIcon,
  FileIcon,
  FilePlusIcon,
  FolderIcon,
  FolderOutIcon,
  GithubIcon,
  InfoIcon,
  KeyboardIcon,
  LyricsIcon,
  NoteIcon,
  NotesIcon,
  PauseIcon,
  PinIcon,
  PlayIcon,
  PlayerToggleIcon,
  QuitIcon,
  RedoIcon,
  RefreshStopIcon,
  ReloadIcon,
  RestoreIcon,
  SearchIcon,
  SectionsIcon,
  SelectAllIcon,
  SettingsIcon,
  SidebarIcon,
  TrashIcon,
  UndoIcon,
  ZoomInIcon,
  ZoomOutIcon,
  ZoomResetIcon
} from '@/shared/ui/icons'

export type PaletteCommand = {
  id: string
  label: string
  shortcut?: string
  icon: ReactNode
  run: () => void
}

function sheet(detail: 'next' | 'prev'): void {
  window.dispatchEvent(new CustomEvent('mte-sheet-tab', { detail }))
}

export function usePaletteCommands(active: boolean, sidebarOpen: boolean, playerOpen: boolean): PaletteCommand[] {
  const { pack } = useI18n()
  const prefs = usePrefs()
  const loading = useEditor((state) => (active ? state.loading : false))
  const selectedCount = useEditor((state) => (active ? state.selected.length : 0))
  const playing = useEditor((state) => {
    if (!active) return false
    const path =
      state.focus && state.selected.includes(state.focus)
        ? state.focus
        : state.anchor && state.selected.includes(state.anchor)
          ? state.anchor
          : (state.selected[0] ?? null)
    return path !== null && state.nowPlaying === path
  })
  const many = selectedCount > 1

  return useMemo(
    () => {
      const key = (id: ShortcutId) => {
        const chord = shortcutOf(id)
        if (!chord) return undefined
        return chord.includes('Arrow') ? formatChord(chord) : chord
      }
      return [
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
      { id: 'reveal', label: pack.revealFile, shortcut: key('reveal'), icon: <FolderOutIcon />, run: () => runMenuCommand('reveal') },
      { id: 'openFile', label: pack.openFile, shortcut: key('openFile'), icon: <FileIcon />, run: () => runMenuCommand('openFile') },
      {
        id: 'remove',
        label: many ? pack.removeMany : pack.removeOne,
        shortcut: key('remove'),
        icon: <TrashIcon />,
        run: () => runMenuCommand('remove')
      },
      { id: 'clear', label: pack.clearList, shortcut: key('clear'), icon: <ClearListIcon />, run: () => runMenuCommand('clear') },
      { id: 'quit', label: pack.nativeQuit, shortcut: key('quit'), icon: <QuitIcon />, run: () => runMenuCommand('quit') },
      { id: 'undo', label: pack.undo, shortcut: key('undo'), icon: <UndoIcon />, run: () => runMenuCommand('undo') },
      { id: 'redo', label: pack.redo, shortcut: key('redo'), icon: <RedoIcon />, run: () => runMenuCommand('redo') },
      { id: 'undoAll', label: pack.undoAll, shortcut: key('undoAll'), icon: <RestoreIcon />, run: () => runMenuCommand('undoAll') },
      { id: 'selectAll', label: pack.selectAll, shortcut: key('selectAll'), icon: <SelectAllIcon />, run: () => useEditor.getState().selectAll() },
      {
        id: 'copyFiles',
        label: many ? pack.copyFiles : pack.copyFile,
        shortcut: key('copyFiles'),
        icon: <CopyIcon />,
        run: () => void copyTracks('files')
      },
      {
        id: 'copyPaths',
        label: many ? pack.copyPaths : pack.copyPath,
        shortcut: key('copyPath'),
        icon: <CopyIcon />,
        run: () => runMenuCommand('copyPath')
      },
      { id: 'copyList', label: pack.copyFilePaths, shortcut: key('copyList'), icon: <FileIcon />, run: () => void copyAllPaths() },
      { id: 'openSource', label: pack.folderInExplorer, shortcut: key('openSource'), icon: <FolderIcon />, run: () => void useEditor.getState().openSource() },
      { id: 'copySource', label: pack.copyFolderPath, shortcut: key('copySource'), icon: <CopyIcon />, run: () => void copySourceDir() },
      { id: 'palette', label: pack.searchCommands, shortcut: key('palette'), icon: <SearchIcon />, run: () => runMenuCommand('palette') },
      { id: 'settings', label: pack.settings, shortcut: key('settings'), icon: <SettingsIcon />, run: () => runMenuCommand('settings') },
      {
        id: 'sidebar',
        label: sidebarOpen ? pack.hideList : pack.showList,
        shortcut: key('sidebar'),
        icon: <SidebarIcon off={!sidebarOpen} />,
        run: () => runMenuCommand('toggleSidebar')
      },
      {
        id: 'player',
        label: playerOpen ? pack.hidePlayer : pack.showPlayer,
        shortcut: key('player'),
        icon: <PlayerToggleIcon off={!playerOpen} />,
        run: () => runMenuCommand('togglePlayer')
      },
      {
        id: 'formatBadges',
        label: pack.settingsFormatBadges,
        shortcut: key('formatBadges'),
        icon: <BadgeIcon />,
        run: () => runMenuCommand('formatBadges')
      },
      { id: 'tab-main', label: pack.tabMain, shortcut: key('tabMain'), icon: <NoteIcon />, run: () => runMenuCommand('tab:main') },
      { id: 'tab-note', label: pack.tabNote, shortcut: key('tabNote'), icon: <NotesIcon />, run: () => runMenuCommand('tab:note') },
      { id: 'tab-lyrics', label: pack.tabLyrics, shortcut: key('tabLyrics'), icon: <LyricsIcon />, run: () => runMenuCommand('tab:lyrics') },
      { id: 'tab-info', label: pack.tabInfo, shortcut: key('tabInfo'), icon: <InfoIcon />, run: () => runMenuCommand('tab:detail') },
      { id: 'tab-file', label: pack.tabFile, shortcut: key('tabFile'), icon: <FileIcon />, run: () => runMenuCommand('tab:file') },
      { id: 'prevTab', label: pack.prevSection, shortcut: key('prevTab'), icon: <SectionsIcon />, run: () => sheet('prev') },
      { id: 'nextTab', label: pack.nextSection, shortcut: key('nextTab'), icon: <SectionsIcon />, run: () => sheet('next') },
      { id: 'prev', label: pack.prevFile, shortcut: '↑', icon: <ChevronUpIcon />, run: () => runMenuCommand('prev') },
      { id: 'next', label: pack.nextFile, shortcut: '↓', icon: <ChevronDownIcon />, run: () => runMenuCommand('next') },
      { id: 'fileBack', label: pack.fileBack, shortcut: key('fileBack'), icon: <ArrowLeftIcon />, run: () => runMenuCommand('fileBack') },
      { id: 'fileForward', label: pack.fileForward, shortcut: key('fileForward'), icon: <ArrowRightIcon />, run: () => runMenuCommand('fileForward') },
      {
        id: 'play',
        label: playing ? pack.pause : pack.play,
        shortcut: key('play'),
        icon: playing ? <PauseIcon /> : <PlayIcon />,
        run: () => runMenuCommand('play')
      },
      { id: 'onTop', label: pack.settingsOnTop, shortcut: key('onTop'), icon: <PinIcon />, run: () => runMenuCommand('alwaysOnTop') },
      { id: 'zoomOut', label: pack.nativeZoomOut, shortcut: key('zoomOut'), icon: <ZoomOutIcon />, run: () => runMenuCommand('zoomOut') },
      { id: 'zoomIn', label: pack.nativeZoomIn, shortcut: key('zoomIn'), icon: <ZoomInIcon />, run: () => runMenuCommand('zoomIn') },
      { id: 'zoomReset', label: pack.nativeZoom, shortcut: key('zoomReset'), icon: <ZoomResetIcon />, run: () => runMenuCommand('zoomReset') },
      { id: 'reload', label: pack.nativeReload, shortcut: key('reload'), icon: <ReloadIcon />, run: () => runMenuCommand('reload') },
      { id: 'helpShortcuts', label: pack.settingsShortcuts, shortcut: key('helpShortcuts'), icon: <KeyboardIcon />, run: () => runMenuCommand('helpShortcuts') },
      { id: 'github', label: pack.github, shortcut: key('github'), icon: <GithubIcon />, run: () => runMenuCommand('github') },
      { id: 'report', label: pack.crashReport, shortcut: key('report'), icon: <BugIcon />, run: () => runMenuCommand('report') }
    ]
    },
    [prefs, pack, loading, many, playing, sidebarOpen, playerOpen]
  )
}

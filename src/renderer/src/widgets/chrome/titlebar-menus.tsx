// Меню заголовка окна (Файл, Правка, Вид и другие) и кнопка-меню.
import { isLinux } from '@/shared/lib/platform'
import { currentTrackPath } from '@/features/editor/model/helpers'
import { useState } from 'react'
import { Menubar, MenubarCheckboxItem, MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger } from '@/components/ui/menubar'
import { useEditor } from '@/features/editor/model/store'
import { copyTracks } from '@/features/editor/lib/copy'
import { ArrowLeftIcon as MenuArrowLeftIcon, ArrowRightIcon as MenuArrowRightIcon, LayoutIcon as MenuLayoutIcon, PlayerToggleIcon as MenuPlayerIcon, SidebarIcon as MenuSidebarIcon } from '@/shared/ui/icons'
import { BadgeIcon, BugIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, ClearListIcon, CopyIcon, ExpandIcon, FileIcon, FilePlusIcon, FolderIcon, FolderOutIcon, GithubIcon, InfoIcon, KeyboardIcon, MenuIcon, NoteIcon, PauseIcon, PinIcon, PlayIcon, QuitIcon, RefreshStopIcon, ReloadIcon, RestoreIcon, SearchIcon, SectionsIcon, SelectAllIcon, SettingsIcon, ShrinkIcon, TrashIcon, UndoIcon, RedoIcon } from '@/shared/ui/icons'
import { setAppSetting, useAppSettings } from '@/features/settings/app-settings'
import { openLayoutPicker } from './layout-picker'
import { resetZoom, stepZoom } from '@/features/settings/zoom'
import { formatChord, setShowFormatBadges, usePrefs, useShortcut, type ShortcutId } from '@/features/settings/prefs'
import { toggleFullScreen, useFullScreen } from '@/shared/lib/fullscreen'
import { type SettingsSection } from '@/widgets/settings/SettingsDialog'
import { useI18n } from '@/shared/i18n'

const MENU_IDS = ['file', 'edit', 'view', 'window', 'help'] as const

type TitlebarMenuId = (typeof MENU_IDS)[number]

const SHEET_MENU = [
  { id: 'main', label: 'tabMain', shortcut: 'tabMain', Icon: NoteIcon },
  { id: 'detail', label: 'tabInfo', shortcut: 'tabInfo', Icon: InfoIcon },
  { id: 'file', label: 'tabFile', shortcut: 'tabFile', Icon: FileIcon }
] as const

type MenuChrome = {
  onPalette: () => void
  sidebarOpen: boolean
  onToggleSidebar: () => void
  playerOpen: boolean
  onTogglePlayer: () => void
}

function openSettings(section?: SettingsSection): void {
  window.dispatchEvent(new CustomEvent('mte-open-settings', { detail: section }))
}

function openAbout(): void {
  window.dispatchEvent(new CustomEvent('mte-open-about'))
}

function MenuKey({ id }: { id: ShortcutId }) {
  const chord = useShortcut(id)
  if (!chord) return null
  return <MenubarShortcut>{formatChord(chord)}</MenubarShortcut>
}

function MenuItems({ id, onPalette, sidebarOpen, onToggleSidebar, playerOpen, onTogglePlayer }: { id: TitlebarMenuId } & MenuChrome) {
  const { pack } = useI18n()
  const openDialog = useEditor((state) => state.openDialog)
  const openFolder = useEditor((state) => state.openFolder)
  const saveAll = useEditor((state) => state.requestSave)
  const requestClear = useEditor((state) => state.requestClear)
  const loading = useEditor((state) => state.loading)
  const rescan = useEditor((state) => state.rescan)
  const cancelLoad = useEditor((state) => state.cancelLoad)
  const revealCurrent = useEditor((state) => state.revealCurrent)
  const openCurrent = useEditor((state) => state.openCurrent)
  const undoOnce = useEditor((state) => state.undoOnce)
  const redoOnce = useEditor((state) => state.redoOnce)
  const requestReset = useEditor((state) => state.requestReset)
  const selectAll = useEditor((state) => state.selectAll)
  const selectDelta = useEditor((state) => state.selectDelta)
  const removeSelected = useEditor((state) => state.removeSelected)
  const requestPlay = useEditor((state) => state.requestPlay)
  const requestClose = useEditor((state) => state.requestClose)
  const requestReload = useEditor((state) => state.requestReload)
  const goFileHistory = useEditor((state) => state.goFileHistory)
  const trackCount = useEditor((state) => state.tracks.length)
  const selectedCount = useEditor((state) => state.selected.length)
  const canUndo = useEditor((state) => state.undo.length > 0)
  const canRedo = useEditor((state) => state.redo.length > 0)
  const canBack = useEditor((state) => state.filePast.length > 0)
  const canForward = useEditor((state) => state.fileFuture.length > 0)
  const busy = useEditor((state) => state.loading || state.saving)
  // Селекторы zustand обязаны возвращать СТАБИЛЬНОЕ значение: раньше здесь создавался новый объект
  // на каждый вызов, useSyncExternalStore видел «новый снимок» бесконечно -> Maximum update depth exceeded.
  // Поэтому три отдельных селектора с примитивами.
  const currentPath = useEditor((state) =>
    state.focus && state.selected.includes(state.focus)
      ? state.focus
      : state.anchor && state.selected.includes(state.anchor)
        ? state.anchor
        : (state.selected[0] ?? null)
  )
  const currentBroken = useEditor((state) => {
    const path = currentTrackPath(state)
    return path ? Boolean(state.tracks.find((item) => item.path === path)?.error) : false
  })
  const currentPlaying = useEditor((state) => {
    const path = currentTrackPath(state)
    return path !== null && state.nowPlaying === path
  })
  const showFormat = usePrefs().showFormatBadges
  const onTop = useAppSettings().settings.alwaysOnTop
  const fullscreen = useFullScreen()
  const noTracks = trackCount === 0
  const noSelection = selectedCount === 0

  if (id === 'file') {
    return (
      <>
        <MenubarItem onSelect={() => void openDialog()}>
          <FilePlusIcon />
          {pack.openFiles}
          <MenuKey id="open" />
        </MenubarItem>
        <MenubarItem onSelect={() => void openFolder()}>
          <FolderIcon />
          {pack.openFolder}
          <MenuKey id="folder" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem disabled={busy} onSelect={() => saveAll()}>
          <CheckIcon />
          {pack.writeTags}
          <MenuKey id="save" />
        </MenubarItem>
        <MenubarItem
          disabled={loading ? false : noTracks || busy}
          onSelect={() => (loading ? cancelLoad() : void rescan())}
        >
          <RefreshStopIcon stop={loading} />
          <span className={loading ? 'swap-label is-stop' : 'swap-label'}>
            <span aria-hidden={loading}>{pack.refresh}</span>
            <span aria-hidden={!loading}>{pack.stopLoad}</span>
          </span>
          <MenuKey id="refresh" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem disabled={noSelection} onSelect={() => void revealCurrent()}>
          <FolderOutIcon />
          {pack.revealFile}
          <MenuKey id="reveal" />
        </MenubarItem>
        <MenubarItem disabled={noSelection} onSelect={() => void openCurrent()}>
          <FileIcon />
          {pack.openFile}
          <MenuKey id="openFile" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem disabled={noSelection || busy} onSelect={() => removeSelected()}>
          <TrashIcon />
          {selectedCount > 1 ? pack.removeMany : pack.removeOne}
          <MenuKey id="remove" />
        </MenubarItem>
        <MenubarItem disabled={noTracks && !loading} onSelect={requestClear}>
          <ClearListIcon />
          {pack.clearList}
          <MenuKey id="clear" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem onSelect={() => requestClose()}>
          <QuitIcon />
          {pack.nativeQuit}
          <MenuKey id="quit" />
        </MenubarItem>
      </>
    )
  }
  if (id === 'edit') {
    return (
      <>
        <MenubarItem disabled={!canUndo} onSelect={undoOnce}>
          <UndoIcon />
          {pack.undo}
          <MenuKey id="undo" />
        </MenubarItem>
        <MenubarItem disabled={!canRedo} onSelect={redoOnce}>
          <RedoIcon />
          {pack.redo}
          <MenuKey id="redo" />
        </MenubarItem>
        <MenubarItem disabled={!canUndo} onSelect={() => requestReset()}>
          <RestoreIcon />
          {pack.undoAll}
          <MenuKey id="undoAll" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem disabled={noTracks} onSelect={selectAll}>
          <SelectAllIcon />
          {pack.selectAll}
          <MenuKey id="selectAll" />
        </MenubarItem>
        {isLinux ? null : (
          <MenubarItem disabled={noSelection} onSelect={() => void copyTracks('files')}>
            <CopyIcon />
            {selectedCount > 1 ? pack.copyFiles : pack.copyFile}
            <MenuKey id="copyFiles" />
          </MenubarItem>
        )}
        <MenubarItem disabled={noSelection} onSelect={() => void copyTracks('paths')}>
          <CopyIcon />
          {selectedCount > 1 ? pack.copyPaths : pack.copyPath}
          <MenuKey id="copyPath" />
        </MenubarItem>
      </>
    )
  }
  if (id === 'view') {
    return (
      <>
        <MenubarItem onSelect={onPalette}>
          <SearchIcon />
          {pack.searchCommands}
          <MenuKey id="palette" />
        </MenubarItem>
        <MenubarItem onSelect={() => openSettings()}>
          <SettingsIcon />
          {pack.settings}
          <MenuKey id="settings" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem onSelect={onToggleSidebar}>
          <MenuSidebarIcon off={!sidebarOpen} />
          {sidebarOpen ? pack.hideList : pack.showList}
          <MenuKey id="sidebar" />
        </MenubarItem>
        <MenubarItem onSelect={onTogglePlayer}>
          <MenuPlayerIcon off={!playerOpen} />
          {playerOpen ? pack.hidePlayer : pack.showPlayer}
          <MenuKey id="player" />
        </MenubarItem>
        <MenubarCheckboxItem checked={showFormat} onCheckedChange={(value) => setShowFormatBadges(value === true)}>
          <BadgeIcon />
          {pack.settingsFormatBadges}
          <MenuKey id="formatBadges" />
        </MenubarCheckboxItem>
        <MenubarItem onSelect={toggleFullScreen}>
          {fullscreen ? <ShrinkIcon /> : <ExpandIcon />}
          {pack.layoutFullscreen}
          <MenuKey id="fullscreen" />
        </MenubarItem>
        <MenubarItem onSelect={() => openLayoutPicker()}>
          <MenuLayoutIcon />
          {pack.customizeLayout}
        </MenubarItem>
        <MenubarSeparator />
        <MenubarSub>
          <MenubarSubTrigger>
            <SearchIcon />
            {pack.settingsScale}
          </MenubarSubTrigger>
          <MenubarSubContent className="mte-menubar-content">
            <MenubarItem onSelect={() => stepZoom(1)}>
              {pack.zoomIn}
              <MenuKey id="zoomIn" />
            </MenubarItem>
            <MenubarItem onSelect={() => stepZoom(-1)}>
              {pack.zoomOut}
              <MenuKey id="zoomOut" />
            </MenubarItem>
            <MenubarItem onSelect={resetZoom}>
              {pack.zoomReset}
              <MenuKey id="zoomReset" />
            </MenubarItem>
          </MenubarSubContent>
        </MenubarSub>
        <MenubarSub>
          <MenubarSubTrigger>
            <SectionsIcon />
            {pack.sections}
          </MenubarSubTrigger>
          <MenubarSubContent className="mte-menubar-content">
            {SHEET_MENU.map((item) => (
              <MenubarItem key={item.id} onSelect={() => window.dispatchEvent(new CustomEvent('mte-sheet-tab', { detail: item.id }))}>
                <item.Icon />
                {pack[item.label]}
                <MenuKey id={item.shortcut} />
              </MenubarItem>
            ))}
          </MenubarSubContent>
        </MenubarSub>
      </>
    )
  }
  if (id === 'window') {
    return (
      <>
        <MenubarItem disabled={noTracks} onSelect={() => selectDelta(-1)}>
          <ChevronUpIcon />
          {pack.prevFile}
          <MenubarShortcut>↑</MenubarShortcut>
        </MenubarItem>
        <MenubarItem disabled={noTracks} onSelect={() => selectDelta(1)}>
          <ChevronDownIcon />
          {pack.nextFile}
          <MenubarShortcut>↓</MenubarShortcut>
        </MenubarItem>
        <MenubarItem disabled={!canBack} onSelect={() => goFileHistory(-1)}>
          <MenuArrowLeftIcon />
          {pack.fileBack}
          <MenuKey id="fileBack" />
        </MenubarItem>
        <MenubarItem disabled={!canForward} onSelect={() => goFileHistory(1)}>
          <MenuArrowRightIcon />
          {pack.fileForward}
          <MenuKey id="fileForward" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarItem disabled={!currentPath || currentBroken} onSelect={() => currentPath && requestPlay(currentPath)}>
          {currentPlaying ? <PauseIcon /> : <PlayIcon />}
          {currentPlaying ? pack.pause : pack.play}
          <MenuKey id="play" />
        </MenubarItem>
        <MenubarSeparator />
        <MenubarCheckboxItem checked={onTop} onCheckedChange={(value) => setAppSetting('alwaysOnTop', value === true)}>
          <PinIcon />
          {pack.settingsOnTop}
          <MenuKey id="onTop" />
        </MenubarCheckboxItem>
        <MenubarSeparator />
        <MenubarItem onSelect={requestReload}>
          <ReloadIcon />
          {pack.nativeReload}
          <MenuKey id="reload" />
        </MenubarItem>
      </>
    )
  }
  return (
    <>
      <MenubarItem onSelect={() => openSettings('shortcuts')}>
        <KeyboardIcon />
        {pack.settingsShortcuts}
        <MenuKey id="helpShortcuts" />
      </MenubarItem>
      <MenubarItem onSelect={openAbout}>
        <InfoIcon />
        {pack.about}
      </MenubarItem>
      <MenubarItem onSelect={() => void window.musicTagEditor?.openRepository()}>
        <GithubIcon />
        {pack.github}
        <MenuKey id="github" />
      </MenubarItem>
      <MenubarItem onSelect={() => void window.musicTagEditor?.openIssues('')}>
        <BugIcon />
        {pack.crashReport}
        <MenuKey id="report" />
      </MenubarItem>
    </>
  )
}

function useTitlebarMenus() {
  const { pack, locale } = useI18n()
  const menus = [
    { id: 'file' as const, label: pack.file },
    { id: 'edit' as const, label: pack.edit },
    { id: 'view' as const, label: pack.view },
    { id: 'window' as const, label: pack.window },
    { id: 'help' as const, label: pack.help }
  ]
  return { pack, locale, menus }
}

export function IconMenu(chrome: MenuChrome) {
  const { pack, menus } = useTitlebarMenus()
  const [openMenu, setOpenMenu] = useState('')
  return (
    <Menubar className="mte-titlebar-menubar is-icon" aria-label={pack.menuApp} value={openMenu} onValueChange={setOpenMenu}>
      <MenubarMenu value="overflow">
        <MenubarTrigger className="mte-menu-overflow is-menu" data-menu="overflow" aria-label={pack.menuOverflow}>
          <MenuIcon />
        </MenubarTrigger>
        <MenubarContent className="mte-menubar-content" alignOffset={0} sideOffset={4}>
          {menus.map((menu) => (
            <MenubarSub key={menu.id}>
              <MenubarSubTrigger>{menu.label}</MenubarSubTrigger>
              <MenubarSubContent className="mte-menubar-content">
                <MenuItems id={menu.id} {...chrome} />
              </MenubarSubContent>
            </MenubarSub>
          ))}
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  )
}

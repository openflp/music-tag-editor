import { useEffect } from 'react'
import { currentTrackPath, isLocked } from '@/features/editor/model/helpers'
import type { MenuCommand, ProgressEvent } from '@shared/types'
import { getAppSettings, setAppSetting } from '@/features/settings/app-settings'
import { resetZoom, stepZoom } from '@/features/settings/zoom'
import { getPrefs, menuOwnsShortcut, setShowFormatBadges, shortcutMatches, shortcutOf } from '@/features/settings/prefs'
import { compareVersions, hasNewer } from '@shared/update'
import { isMac } from '@/shared/lib/platform'
import { toggleFullScreen } from '@/shared/lib/fullscreen'
import { copyAllPaths, copySourceDir, copyTracks } from './copy'
import { perFrame } from './per-frame'
import { useEditor } from '../model/store'

const WHILE_SAVING: ReadonlySet<string> = new Set(['zoomIn', 'zoomOut', 'zoomReset', 'fullscreen', 'alwaysOnTop', 'quit'])

// Под открытыми настройками остаются вид окна, выход и то, что не трогает список и теги.
const WHILE_SETTINGS: ReadonlySet<string> = new Set([...WHILE_SAVING, 'settings', 'helpShortcuts', 'github', 'report', 'toggleSidebar', 'togglePlayer', 'formatBadges'])

export function settingsOpen(): boolean {
  return typeof document !== 'undefined' && document.querySelector('.settings-window[data-state="open"]') !== null
}

/** Действует ли команда сейчас: по этому же правилу палитра прячет недоступное. */
export function commandAllowed(command: string): boolean {
  if (isLocked(useEditor.getState()) && !WHILE_SAVING.has(command)) return false
  return !settingsOpen() || WHILE_SETTINGS.has(command)
}

export function runMenuCommand(command: MenuCommand): void {
  const state = useEditor.getState()
  // Пока идёт запись или открыто окно подтверждения, работают только вид окна и выход; под настройками список не меняется.
  if (!commandAllowed(command)) return
  // пока набирают имя, команды меню не уводят выделение и не убирают файл
  if (state.renaming && ['prev', 'next', 'fileBack', 'fileForward', 'remove'].includes(command)) return
  switch (command) {
    case 'open':
      void state.openDialog()
      break
    case 'folder':
      void state.openFolder()
      break
    case 'save':
      state.requestSave()
      break
    case 'undo':
      state.undoOnce()
      break
    case 'redo':
      state.redoOnce()
      break
    case 'undoAll':
      state.requestReset()
      break
    case 'copyPath':
      void copyTracks('paths')
      break
    case 'fileBack':
      state.goFileHistory(-1)
      break
    case 'fileForward':
      state.goFileHistory(1)
      break
    case 'prev':
      state.selectDelta(-1)
      break
    case 'next':
      state.selectDelta(1)
      break
    case 'refresh':
      if (state.loading) state.cancelLoad()
      else if (!state.saving && (state.tracks.length > 0 || state.folders.length > 0)) void state.rescan()
      break
    case 'remove':
      state.removeSelected()
      break
    case 'clear':
      if (state.tracks.length > 0 || state.loading) state.requestClear()
      break
    case 'reveal':
      void state.revealCurrent()
      break
    case 'openFile':
      void state.openCurrent()
      break
    case 'formatBadges':
      setShowFormatBadges(!getPrefs().showFormatBadges)
      break
    case 'play': {
      const path = currentTrackPath(state)
      if (path) state.requestPlay(path)
      break
    }
    case 'settings':
      window.dispatchEvent(new CustomEvent('mte-open-settings'))
      break
    case 'palette':
    case 'toggleSidebar':
    case 'togglePlayer':
      window.dispatchEvent(new CustomEvent('mte-command', { detail: command }))
      break
    case 'reload':
      state.requestReload()
      break
    case 'quit':
      state.requestClose()
      break
    case 'zoomIn':
      stepZoom(1)
      break
    case 'zoomOut':
      stepZoom(-1)
      break
    case 'zoomReset':
      resetZoom()
      break
    case 'fullscreen':
      toggleFullScreen()
      break
    case 'alwaysOnTop':
      setAppSetting('alwaysOnTop', !getAppSettings().settings.alwaysOnTop)
      break
    case 'helpShortcuts':
      window.dispatchEvent(new CustomEvent('mte-open-settings', { detail: 'shortcuts' }))
      break
    case 'github':
      void window.musicTagEditor?.openRepository()
      break
    case 'report':
      void window.musicTagEditor?.openIssues('')
      break
    default:
      if (command.startsWith('tab:')) window.dispatchEvent(new CustomEvent('mte-sheet-tab', { detail: command.slice(4) }))
  }
}

function appShortcut(event: KeyboardEvent): MenuCommand | null {
  if (!menuOwnsShortcut('openFile') && shortcutMatches('openFile', event)) return 'openFile'
  if (!menuOwnsShortcut('reveal') && shortcutMatches('reveal', event)) return 'reveal'
  if (!menuOwnsShortcut('undoAll') && shortcutMatches('undoAll', event)) return 'undoAll'
  if (!menuOwnsShortcut('copyPath') && shortcutMatches('copyPath', event)) return 'copyPath'
  if (!menuOwnsShortcut('formatBadges') && shortcutMatches('formatBadges', event)) return 'formatBadges'
  if (shortcutMatches('sidebar', event)) return 'toggleSidebar'
  if (shortcutMatches('player', event)) return 'togglePlayer'
  if (shortcutMatches('refresh', event)) return 'refresh'
  if (shortcutMatches('clear', event)) return 'clear'
  if (shortcutMatches('onTop', event)) return 'alwaysOnTop'
  if (shortcutMatches('fullscreen', event)) return 'fullscreen'
  if (shortcutMatches('zoomIn', event)) return 'zoomIn'
  if (shortcutMatches('zoomOut', event)) return 'zoomOut'
  if (shortcutMatches('zoomReset', event)) return 'zoomReset'
  if (shortcutMatches('reload', event)) return 'reload'
  if (shortcutMatches('helpShortcuts', event)) return 'helpShortcuts'
  if (shortcutMatches('github', event)) return 'github'
  if (shortcutMatches('report', event)) return 'report'
  if (shortcutMatches('quit', event)) {
    // На macOS Cmd+Q уже закрывает приложение через меню программы.
    if (isMac && shortcutOf('quit') === 'Ctrl+Q') return null
    return 'quit'
  }
  return null
}

// Проверка при запуске живёт в эффекте. В StrictMode он вызывается дважды,
// и без этого флага одна и та же новая версия показывалась двумя тостами.
let updateAnnounced = false

export function useEditorBindings(): void {
  const selectDelta = useEditor((state) => state.selectDelta)

  useEffect(() => {
    const api = window.musicTagEditor
    if (!api) return
    void api.getHistory().then((history) => useEditor.setState({ history })).catch(() => undefined)
    if (getPrefs().checkUpdates && !updateAnnounced) {
      void api.checkUpdates().then((result) => {
        if (updateAnnounced || !hasNewer(result.current, result.versions)) return
        const newer = result.versions.find((item) => !item.prerelease && compareVersions(item.version, result.current) > 0)
        if (!newer) return
        updateAnnounced = true
        window.dispatchEvent(new CustomEvent('mte-update-available', { detail: { current: result.current, release: newer } }))
      }).catch(() => undefined)
    }
    // Запоздавшее событие (оно сбрасывается по таймеру) не должно вернуть прогресс после конца записи:
    // иначе в статусе остаётся «Запись N из N», а полоса зависает.
    const progressFrame = perFrame<ProgressEvent>((progress) => useEditor.setState((state) => (state.saving ? { progress } : {})), 100)
    const stopProgressEvents = api.onProgress((progress) => progressFrame.push(progress))
    const stopProgress = () => {
      stopProgressEvents()
      progressFrame.cancel()
    }
    const stopClose = api.onCloseQuery((forUpdate) => useEditor.getState().requestClose(forUpdate))
    const stopMenu = api.onMenu((command) => {
      // Ctrl+S приходит из системного меню и под открытым окном (настройки, вопросы): там он не действует.
      if (command === 'save' && document.querySelector('[data-slot="dialog-content"][data-state="open"]')) return
      runMenuCommand(command)
    })
    return () => {
      stopProgress()
      stopClose()
      stopMenu()
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isLocked(useEditor.getState()) || settingsOpen()) {
        const command = appShortcut(event)
        if (command) {
          event.preventDefault()
          if (!event.repeat) runMenuCommand(command)
        }
        return
      }
      if (shortcutMatches('redoAlt', event)) {
        event.preventDefault()
        useEditor.getState().redoOnce()
        return
      }
      if (!menuOwnsShortcut('folder') && shortcutMatches('folder', event)) {
        event.preventDefault()
        void useEditor.getState().openFolder()
        return
      }
      const command = appShortcut(event)
      if (command) {
        event.preventDefault()
        if (!event.repeat) runMenuCommand(command)
        return
      }
      const target = event.target
      if (target instanceof HTMLElement) {
        const tag = target.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || target.closest('[data-no-track-nav], [role="menu"]')) return
      }
      const history = shortcutMatches('fileBack', event) ? 'fileBack' : shortcutMatches('fileForward', event) ? 'fileForward' : null
      if (history && !menuOwnsShortcut(history)) {
        if (event.repeat || document.querySelector('[role="dialog"][data-state="open"]')) return
        event.preventDefault()
        runMenuCommand(history)
        return
      }
      if (shortcutMatches('play', event)) {
        if (event.repeat || document.querySelector('[role="dialog"][data-state="open"]')) return
        event.preventDefault()
        runMenuCommand('play')
        return
      }
      if (shortcutMatches('openSource', event)) {
        if (event.repeat) return
        event.preventDefault()
        void useEditor.getState().openSource()
        return
      }
      if (shortcutMatches('copySource', event)) {
        if (event.repeat) return
        event.preventDefault()
        void copySourceDir()
        return
      }
      if (shortcutMatches('copyList', event)) {
        if (event.repeat) return
        event.preventDefault()
        void copyAllPaths()
        return
      }
      // Под открытым диалогом список не трогаем.
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return
      if (shortcutMatches('copyFiles', event)) {
        if (!(target instanceof HTMLElement) || !target.closest('.sidebar')) return
        event.preventDefault()
        void copyTracks('files')
        return
      }
      if (shortcutMatches('selectAll', event)) {
        // есть выделенный мышью текст в «Информации»: Ctrl+A выделяет весь текст таблицы, а не все треки
        const selection = window.getSelection()
        const table = selection && !selection.isCollapsed ? selection.anchorNode?.parentElement?.closest('.info-pane .prop-table') : null
        if (selection && table) {
          event.preventDefault()
          selection.selectAllChildren(table)
          return
        }
        event.preventDefault()
        useEditor.getState().selectAll()
        return
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        useEditor.getState().selectEdge(event.key === 'Home' ? 'start' : 'end', event.shiftKey)
        return
      }
      if (event.key === 'Escape' && useEditor.getState().selected.length > 1) {
        const state = useEditor.getState()
        const path = state.focus ?? state.anchor ?? state.selected[0]
        if (path) state.select(path, 'single')
        return
      }
      if (shortcutMatches('remove', event)) {
        event.preventDefault()
        useEditor.getState().removeSelected()
        return
      }
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      selectDelta(event.key === 'ArrowUp' ? -1 : 1, event.shiftKey)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectDelta])
}
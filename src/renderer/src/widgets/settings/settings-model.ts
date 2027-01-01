import { NAME_TOKENS } from '@shared/filename'
import type { Pack } from '@shared/i18n'
import type { ShortcutId } from '@/features/settings/prefs'
import { LogsIcon, BracesIcon, DesktopIcon, PaletteIcon, ExportIcon, HeadphonesIcon, KeyboardIcon, LanguageIcon, PencilIcon, RefreshIcon } from './settings-icons'

export const SIDE_MIN = 176
export const SIDE_MAX = 300
export const SEARCH_DELAY = 200

export type SettingsSection = 'language' | 'shortcuts' | 'operators' | 'writing' | 'playback' | 'export' | 'system' | 'updates' | 'appearance' | 'logs'

const SECTION_KEY = 'mte.settings.section'
export const SECTION_IDS: readonly SettingsSection[] = ['system', 'appearance', 'language', 'shortcuts', 'writing', 'operators', 'export', 'playback', 'updates', 'logs']

/** Иконка и группа каждой вкладки: между соседними вкладками разных групп рисуется разделитель. */
export const NAV_META: Record<SettingsSection, { icon: typeof KeyboardIcon; group: number }> = {
  system: { icon: DesktopIcon, group: 0 },
  appearance: { icon: PaletteIcon, group: 0 },
  language: { icon: LanguageIcon, group: 0 },
  shortcuts: { icon: KeyboardIcon, group: 0 },
  writing: { icon: PencilIcon, group: 1 },
  operators: { icon: BracesIcon, group: 1 },
  export: { icon: ExportIcon, group: 1 },
  playback: { icon: HeadphonesIcon, group: 1 },
  updates: { icon: RefreshIcon, group: 2 },
  logs: { icon: LogsIcon, group: 2 }
}

export function readStoredSection(): SettingsSection {
  try {
    const raw = window.localStorage.getItem(SECTION_KEY)
    return SECTION_IDS.find((id) => id === raw) ?? 'system'
  } catch {
    return 'system'
  }
}

export function writeStoredSection(id: SettingsSection): void {
  try {
    window.localStorage.setItem(SECTION_KEY, id)
  } catch {
    // хранилище недоступно: вкладка просто не запоминается
  }
}

export const LABEL: Record<ShortcutId, keyof Pack> = {
  new: 'newItem',
  open: 'openFiles',
  folder: 'openFolder',
  openFile: 'openFile',
  reveal: 'revealFile',
  formatBadges: 'settingsFormatBadges',
  play: 'play',
  fileBack: 'fileBack',
  fileForward: 'fileForward',
  save: 'writeTags',
  undo: 'undo',
  redo: 'redo',
  redoAlt: 'settingsRedoAlt',
  undoAll: 'undoAll',
  palette: 'palette',
  settings: 'settings',
  nextTab: 'settingsNextTab',
  prevTab: 'settingsPrevTab',
  tabMain: 'tabMain',
  tabInfo: 'tabInfo',
  tabFile: 'tabFile',
  selectAll: 'selectAll',
  copyFiles: 'copyFile',
  copyPath: 'copyPath',
  copyList: 'copyFilePaths',
  openSource: 'folderInExplorer',
  copySource: 'copyFolderPath',
  remove: 'removeMany',
  sidebar: 'shortcutList',
  player: 'player',
  refresh: 'shortcutRefresh',
  clear: 'clearList',
  quit: 'nativeQuit',
  onTop: 'settingsOnTop',
  fullscreen: 'layoutFullscreen',
  zoomIn: 'zoomIn',
  zoomOut: 'zoomOut',
  zoomReset: 'zoomReset',
  reload: 'shortcutReload',
  helpShortcuts: 'settingsShortcuts',
  github: 'github',
  report: 'crashReport'
}

export const TOKEN_LABEL: Record<string, keyof Pack> = {
  '%artist%': 'fieldArtist',
  '%title%': 'fieldTitle',
  '%album%': 'fieldAlbum',
  '%albumartist%': 'fieldAlbumArtist',
  '%year%': 'fieldYear',
  '%track%': 'fieldTrack',
  '%disc%': 'fieldDiscShort',
  '%genre%': 'fieldGenre',
  '%filename%': 'fileName',
  '%n%': 'settingsNumbers'
}

export function sectionItems(id: SettingsSection, pack: Pack, extra: string[]): string[] {
  if (id === 'appearance') return [pack.settingsAppearance, pack.settingsTheme, pack.themeSystem, pack.themeLight, pack.themeDark, pack.settingsFont, pack.settingsScale]
  if (id === 'language') return [pack.language, pack.settingsPacks, pack.settingsPackLoad, pack.settingsPackSample, pack.settingsPackName, pack.settingsPackBase, 'Русский', 'English', ...extra]
  if (id === 'shortcuts') return [pack.settingsShortcuts, ...extra]
  if (id === 'operators') {
    return [pack.settingsOperators, pack.settingsCustom, pack.settingsBuiltin, pack.settingsNumbering, pack.settingsNumberStart, pack.settingsNumberWidth, ...NAME_TOKENS.map((item) => item.token), ...extra]
  }
  if (id === 'writing') return [pack.settingsWriting, pack.settingsConfirmWrite, pack.settingsConfirmReset, pack.settingsConfirmClear, pack.settingsConfirmClose, pack.settingsBackup]
  if (id === 'playback') return [pack.settingsPlayback, pack.settingsThrottle, pack.settingsSmooth, pack.settingsRememberVolume]
  if (id === 'export') return ['Экспорт', 'Export', 'ZIP', 'Шаблоны', 'Templates', 'M3U8', 'CSV', ...extra]
  if (id === 'logs') return [pack.settingsLogs, pack.logsRefresh, pack.logsCopy, pack.openLogs, pack.logsSearch]
  if (id === 'updates') return [pack.settingsUpdates, pack.settingsUpdateCurrent, pack.settingsUpdateStartup, pack.settingsUpdateCheck, pack.settingsUpdateOpen]
  return [
    pack.settingsSystem,
    pack.settingsCache,
    pack.settingsWindow,
    pack.settingsOnTop,
    pack.settingsRestore,
    pack.settingsFileList,
    pack.settingsFormatBadges,
    pack.settingsPreview,
    pack.settingsLimitFiles,
    pack.settingsLimitFilesHint,
    pack.settingsMaxFiles,
    pack.settingsPerformance,
    pack.settingsHardware,
    pack.settingsEfficiency,
    pack.settingsLowMemory
  ]
}

/** Сочетания по разделам меню: одно место для списка и для поиска. Что не попало ни в один раздел, идёт в последний. */
export const SHORTCUT_GROUPS: { title: 'file' | 'edit' | 'view' | 'window' | 'help'; ids: readonly ShortcutId[] }[] = [
  { title: 'file', ids: ['new', 'open', 'folder', 'openFile', 'reveal', 'openSource', 'copySource', 'save', 'refresh', 'clear', 'quit'] },
  { title: 'edit', ids: ['undo', 'redo', 'redoAlt', 'undoAll', 'selectAll', 'copyFiles', 'copyPath', 'copyList', 'remove'] },
  { title: 'view', ids: ['sidebar', 'player', 'fullscreen', 'zoomIn', 'zoomOut', 'zoomReset', 'tabMain', 'tabInfo', 'tabFile', 'nextTab', 'prevTab', 'formatBadges', 'palette'] },
  { title: 'window', ids: ['play', 'fileBack', 'fileForward', 'onTop', 'settings', 'reload'] },
  { title: 'help', ids: ['helpShortcuts', 'github', 'report'] }
]

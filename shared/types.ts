export const AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.ogg',
  '.oga',
  '.opus',
  '.flac',
  '.m4a',
  '.m4b',
  '.aac',
  '.aif',
  '.aiff',
  '.wma'
] as const

export type AudioExtension = (typeof AUDIO_EXTENSIONS)[number]

export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const

export const MAX_COVER_BYTES = 8 * 1024 * 1024
export const MAX_LYRICS_CHARS = 100_000
export const MAX_TEXT_CHARS = 4000

/** Предел длины значения: более длинное изменённое значение отклоняется при записи. */
export function textWarningLimit(field: string): number {
  return field === 'lyrics' ? MAX_LYRICS_CHARS : MAX_TEXT_CHARS
}
export const MAX_FILES = 5000
export const MAX_FILES_CAP = 100_000

/** Значение настройки «Максимум файлов»: 0 — без ограничений, иначе целое от 1 до MAX_FILES_CAP. */
export const MAX_FILES_UNLIMITED = 0

export function clampMaxFiles(value: unknown): number {
  if (value === MAX_FILES_UNLIMITED) return MAX_FILES_UNLIMITED
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_FILES_CAP ? value : MAX_FILES
}

/** Предел для сравнения «набрано >= предел»: 0 (без ограничений) превращается в Infinity. */
export function fileCap(value: unknown): number {
  const limit = clampMaxFiles(value)
  return limit === MAX_FILES_UNLIMITED ? Infinity : limit
}
export const HISTORY_LIMIT = 20

import { EXTRA_FIELDS, type ExtraField } from './extra-tags'

export const APPLY_FIELDS = ['artist', 'album', 'albumArtist', 'genre', 'year', 'comment'] as const
export const SOLO_FIELDS = ['title', 'trackNumber', 'trackTotal', 'discNumber', 'discTotal', 'lyrics', ...EXTRA_FIELDS] as const
export const HISTORY_FIELDS = ['artist', 'album', 'albumArtist', 'genre'] as const

export type ApplyField = (typeof APPLY_FIELDS)[number]
export type SoloField = (typeof SOLO_FIELDS)[number]
export type TagField = ApplyField | SoloField
export type HistoryField = (typeof HISTORY_FIELDS)[number]

export interface TrackTags extends Record<ExtraField, string> {
  title: string
  artist: string
  album: string
  albumArtist: string
  genre: string
  year: number | null
  trackNumber: number | null
  trackTotal: number | null
  discNumber: number | null
  discTotal: number | null
  comment: string
  lyrics: string
}

export interface CoverArt {
  mime: string
  bytes: number
  dataBase64: string
  // key — отпечаток содержимого (размер:sha1). Равные key = одинаковые байты.
  key?: string
  // lazy — «заглушка» обложки из файла: dataBase64 пуст, байты читаются по требованию (readCovers).
  // Заглушку НЕЛЬЗЯ записывать в файл: перед записью она заменяется полной обложкой.
  lazy?: boolean
  // файл, из которого её можно прочитать (подсказка; запасной вариант — пути треков с тем же key)
  src?: string
}

export interface TrackFact {
  key: string
  value: string
}

export interface TrackTech {
  durationMs: number
  bitrate: number
  sampleRate: number
  channels: number
  channelMode: '' | 'joint' | 'dual'
  bitsPerSample: number
  size: number
  createdMs: number
  modifiedMs: number
  bpm: number
  key: string
  encoder: string
  codec: string
  container: string
  lossless: boolean
  tagTypes: string
  composer: string
  publisher: string
  copyright: string
  conductor: string
  grouping: string
  remix: string
  subtitle: string
  isrc: string
  musicBrainz: string
  replayGain: string
  lyrics: string
  facts: TrackFact[]
}

export function emptyTech(): TrackTech {
  return {
    durationMs: 0,
    bitrate: 0,
    sampleRate: 0,
    channels: 0,
    channelMode: '',
    bitsPerSample: 0,
    size: 0,
    createdMs: 0,
    modifiedMs: 0,
    bpm: 0,
    key: '',
    encoder: '',
    codec: '',
    container: '',
    lossless: false,
    tagTypes: '',
    facts: [],
    composer: '',
    publisher: '',
    copyright: '',
    conductor: '',
    grouping: '',
    remix: '',
    subtitle: '',
    isrc: '',
    musicBrainz: '',
    replayGain: '',
    lyrics: ''
  }
}

export interface TrackSnapshot {
  path: string
  // настоящий путь, если path идёт через ссылку: по нему отсеиваются дубли
  real?: string
  format: string
  error?: string
  // false — «лёгкое» чтение для списка: без tech.facts, encoder, tagTypes (догружаются readDetails)
  detailed?: boolean
  tags: TrackTags
  cover: CoverArt | null
  tech: TrackTech
}

export type TagPatch = Partial<TrackTags>

/** Записывается только то, что выбрал пользователь. */
export interface RhythmWrite {
  bpm?: number
  initialKey?: string
}

export interface WriteJob {
  path: string
  patch: TagPatch
  cover?: CoverArt | null
  targetPath?: string
  rhythm?: RhythmWrite
  /** Куда положить копию файла до записи. Задаётся в main по настройке. */
  backupPath?: string
}

export interface WriteResult {
  path: string
  ok: boolean
  savedPath?: string
  error?: string
  code?: 'locked' | 'readonly' | 'invalid' | 'cancelled' | 'unknown'
}

/** Команда идущей записи: продолжить, приостановить или отменить оставшиеся файлы. */
export type WriteState = 'run' | 'pause' | 'stop'

export interface ProgressEvent {
  current: number
  total: number
  path: string
  /** Файл не записался: приходит сразу, не дожидаясь конца пакета. */
  failed?: WriteResult
}

export type HistoryMap = Record<HistoryField, string[]>

export type SheetTab = 'main' | 'detail' | 'file'

/** Сочетания, которые регистрирует системное меню. Пробел сюда не входит: его съел бы ввод в полях. */
export interface NativeShortcuts {
  open: string
  folder: string
  openFile: string
  formatBadges: string
  save: string
  undo: string
  redo: string
  reveal: string
  undoAll: string
  copyPath: string
  fileBack: string
  fileForward: string
}

export type MenuCommand =
  | 'open'
  | 'folder'
  | 'save'
  | 'undo'
  | 'redo'
  | 'undoAll'
  | 'copyPath'
  | 'fileBack'
  | 'fileForward'
  | 'prev'
  | 'next'
  | 'refresh'
  | 'remove'
  | 'clear'
  | 'reveal'
  | 'openFile'
  | 'formatBadges'
  | 'play'
  | 'palette'
  | 'settings'
  | 'toggleSidebar'
  | 'togglePlayer'
  | 'reload'
  | 'quit'
  | 'alwaysOnTop'
  | 'fullscreen'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'helpShortcuts'
  | 'about'
  | 'github'
  | 'report'
  | `tab:${SheetTab}`

export type ThemeChoice = 'system' | 'light' | 'dark'

/** Масштаб интерфейса в процентах. */
export const UI_SCALES: readonly number[] = [80, 90, 100, 110, 125, 150]

export interface AppSettings {
  uiScale: number
  theme: ThemeChoice
  hardwareAcceleration: boolean
  /** Режим экономии памяти: лёгкий редактор текста, остановка анализа после работы, малые кеши, облегчённый Chromium. Применяется после перезапуска. */
  lowMemory: boolean
  backgroundThrottling: boolean
  /** Режим эффективности Windows 11, пока окно свёрнуто. */
  efficiencyMode: boolean
  alwaysOnTop: boolean
  restoreBounds: boolean
  maxFiles: number
  /** Перед записью тегов сохранять прежний файл рядом как .bak */
  backupBeforeWrite: boolean
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'system',
  uiScale: 100,
  hardwareAcceleration: true,
  lowMemory: true,
  backgroundThrottling: true, // при true в свёрнутом окне может рваться затухание плеера
  efficiencyMode: false,
  alwaysOnTop: false,
  restoreBounds: true,
  maxFiles: MAX_FILES_UNLIMITED,
  backupBeforeWrite: false
}

export interface AppSettingsSnapshot {
  settings: AppSettings
  hardwareAccelerationLive: boolean
  /** значение lowMemory, с которым приложение реально запущено */
  lowMemoryLive: boolean
  /** Windows 11: только там есть режим эффективности. */
  efficiencySupported: boolean
}

export const REPOSITORY_URL = 'https://github.com/openflp/music-tag-editor'
export const RELEASES_URL = 'https://github.com/openflp/music-tag-editor/releases'
export const ISSUES_URL = 'https://github.com/openflp/music-tag-editor/issues/new'

export type RenameKind = 'track' | 'folder'
export type RenameResult = { ok: true; path: string } | { ok: false; error: string }

export const IPC = {
  renamePath: 'fs:rename',
  watchDirs: 'fs:watch',
  dirsChanged: 'fs:changed',
  missingPaths: 'fs:missing',
  openFiles: 'files:open',
  openFolder: 'files:open-folder',
  pickFolder: 'files:pick-folder',
  readTags: 'tags:read',
  takeTruncated: 'tags:truncated',
  cancelRead: 'tags:cancel',
  readDetails: 'tags:details',
  readRhythm: 'tags:rhythm',
  readCovers: 'tags:covers',
  trackBatch: 'tags:batch',
  trackEnd: 'tags:batch-end',
  writeTags: 'tags:write',
  writeControl: 'tags:write-control',
  progress: 'tags:progress',
  openCover: 'cover:open',
  saveCover: 'cover:save',
  saveText: 'text:save',
  saveList: 'export:list',
  saveZip: 'export:zip',
  saveFolderCovers: 'export:folder-covers',
  saveCopy: 'tags:save-copy',
  historyGet: 'history:get',
  historyPush: 'history:push',
  dragFiles: 'shell:drag-files',
  windowButtonsHidden: 'window:buttons-hidden',
  copyFiles: 'shell:copy-files',
  copyText: 'shell:copy-text',
  setShortcuts: 'app:shortcuts',
  revealPath: 'shell:reveal',
  revealDir: 'shell:reveal-dir',
  openPath: 'shell:open',
  openDir: 'shell:open-dir',
  openRepository: 'shell:open-repository',
  openReleases: 'shell:open-releases',
  openRelease: 'shell:open-release',
  openLink: 'shell:open-link',
  openIssues: 'shell:open-issues',
  reloadWindow: 'window:reload',
  setFullScreen: 'window:set-fullscreen',
  isFullScreen: 'window:is-fullscreen',
  fullScreenChanged: 'window:fullscreen',
  setLocale: 'app:locale',
  appVersion: 'app:version',
  checkUpdates: 'app:updates',
  updateState: 'update:state',
  updateDownload: 'update:download',
  updateCancel: 'update:cancel',
  updateInstall: 'update:install',
  openLogs: 'shell:open-logs',
  readLogs: 'app:read-logs',
  cacheSize: 'app:cache-size',
  cacheClear: 'app:cache-clear',
  updateChanged: 'update:changed',
  getAppSettings: 'app:settings-get',
  setAppSettings: 'app:settings-set',
  loadLanguagePack: 'app:language-pack',
  closeQuery: 'window:close-query',
  closeConfirm: 'window:close-confirm',
  closeCancel: 'window:close-cancel',
  launchPaths: 'app:launch-paths',
  openPaths: 'app:open-paths',
  elevated: 'app:elevated',
  menu: 'menu:command'
} as const

export function emptyTags(): TrackTags {
  return {
    title: '',
    artist: '',
    album: '',
    albumArtist: '',
    genre: '',
    year: null,
    trackNumber: null,
    trackTotal: null,
    discNumber: null,
    discTotal: null,
    comment: '',
    lyrics: '',
    ...(Object.fromEntries(EXTRA_FIELDS.map((key) => [key, ''])) as Record<ExtraField, string>)
  }
}

export function emptyHistory(): HistoryMap {
  return { artist: [], album: [], albumArtist: [], genre: [] }
}
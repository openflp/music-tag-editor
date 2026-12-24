import type { LocaleId } from '@shared/i18n'
import type { LanguagePack } from '@shared/language-pack'
import type { ReleaseInfo } from '@shared/update'
import type { StoredRhythm } from '@shared/analysis'
import type { AppSettings, AppSettingsSnapshot, CoverArt, HistoryMap, MenuCommand, NativeShortcuts, ProgressEvent, TrackSnapshot, WriteJob, WriteResult } from '@shared/types'

export interface MusicApi {
  platform: NodeJS.Platform
  // Язык из установщика; null, если он не выбран (main передаёт его аргументом окна).
  installLocale: LocaleId | null
  openFiles: () => Promise<string[]>
  openFolder: () => Promise<string[]>
  pickFolder: () => Promise<string | null>
  // stream: true — треки приходят только пачками через onTrackBatch, итоговый массив пустой.
  // Ответ может прийти раньше последних пачек, поэтому конец потока приходит отдельно (onTrackEnd с тем же id).
  readTags: (paths: string[], options?: { stream?: boolean; id?: string }) => Promise<TrackSnapshot[]>
  cancelRead: () => void
  readDetails: (paths: string[]) => Promise<TrackSnapshot[]>
  readRhythm: (path: string) => Promise<StoredRhythm>
  readCovers: (paths: string[]) => Promise<{ path: string; cover: CoverArt | null }[]>
  onTrackBatch: (callback: (tracks: TrackSnapshot[]) => void) => () => void
  onTrackEnd: (callback: (id: string) => void) => () => void
  writeTags: (jobs: WriteJob[]) => Promise<WriteResult[]>
  getPathForFile: (file: File) => string
  onProgress: (callback: (event: ProgressEvent) => void) => () => void
  openCover: () => Promise<CoverArt | null>
  saveCover: (cover: CoverArt) => Promise<boolean>
  saveText: (file: { text: string; name: string }) => Promise<boolean>
  saveCopy: (job: WriteJob) => Promise<WriteResult>
  getHistory: () => Promise<HistoryMap>
  pushHistory: (entries: Partial<HistoryMap>) => Promise<HistoryMap>
  dragFiles: (paths: string[]) => void
  setWindowButtonsHidden: (hidden: boolean) => void
  copyFiles: (paths: string[]) => Promise<void>
  saveList(kind: import('@shared/export-lists').ListKind, rows: import('@shared/export-lists').ListRow[]): Promise<boolean>
  saveZip(rows: import('@shared/export-lists').ListRow[], options: { folders: boolean; images: boolean; playlist: boolean }): Promise<{ files: number; failed: number } | null>
  convert(paths: string[], format: string, bitrate: number): Promise<{ done: number; failed: number; missing: boolean }>
  saveFolderCovers(paths: string[], name?: string): Promise<{ saved: number; skipped: number }>
  copyText: (text: string) => Promise<void>
  revealPath: (path: string) => Promise<void>
  revealDir: (path: string) => Promise<void>
  openPath: (path: string) => Promise<void>
  openDir: (path: string) => Promise<void>
  openRepository: () => Promise<void>
  openReleases: () => Promise<void>
  openRelease: (tag: string) => Promise<void>
  appVersion: () => Promise<string>
  checkUpdates: () => Promise<{ current: string; versions: ReleaseInfo[] }>
  openIssues: (details: string) => Promise<void>
  reloadWindow: () => Promise<void>
  setFullScreen: (on: boolean) => Promise<boolean>
  isFullScreen: () => Promise<boolean>
  onFullScreen: (callback: (on: boolean) => void) => () => void
  setLocale: (locale: LocaleId) => Promise<void>
  getAppSettings: () => Promise<AppSettingsSnapshot>
  setAppSettings: (patch: Partial<AppSettings>) => Promise<AppSettingsSnapshot>
  loadLanguagePack: () => Promise<LanguagePack | null>
  setShortcuts: (shortcuts: NativeShortcuts) => Promise<void>
  confirmClose: () => Promise<void>
  // Пути из командной строки: первый вызов забирает накопленные при запуске, затем они приходят событием.
  takeLaunchPaths: () => Promise<string[]>
  onOpenPaths: (callback: (paths: string[]) => void) => () => void
  isElevated: () => Promise<boolean>
  onCloseQuery: (callback: () => void) => () => void
  onMenu: (callback: (command: MenuCommand) => void) => () => void
}

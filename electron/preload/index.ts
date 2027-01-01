import type { ListKind, ListRow } from '@shared/export-lists'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { initCustomTitlebar, launchLocale } from './titlebar'
import type { StoredRhythm } from '@shared/analysis'
import type { LanguagePack } from '@shared/language-pack'
import type { ReleaseInfo, UpdateState } from '@shared/update'
import {
  IPC,
  RELEASES_URL,
  REPOSITORY_URL,
  type AppSettings,
  type AppSettingsSnapshot,
  type CoverArt,
  type HistoryMap,
  type MenuCommand,
  type NativeShortcuts,
  type ProgressEvent,
  type RenameKind,
  type RenameResult,
  type TrackSnapshot,
  type WriteJob, type WriteState,
  type WriteResult
} from '@shared/types'

const api = {
  platform: process.platform,
  // Язык из установщика (null, если не выбран): renderer берёт его, пока пользователь сам не переключил язык.
  installLocale: launchLocale(),
  renamePath: (path: string, name: string, kind: RenameKind): Promise<RenameResult> => ipcRenderer.invoke(IPC.renamePath, path, name, kind),
  missingPaths: (paths: string[]): Promise<string[]> => ipcRenderer.invoke(IPC.missingPaths, paths),
  watchDirs: (deep: string[], shallow: string[]): void => {
    ipcRenderer.send(IPC.watchDirs, deep, shallow)
  },
  onDirsChanged: (callback: (dir: string) => void): (() => void) => {
    const listener = (_event: unknown, dir: string) => callback(dir)
    ipcRenderer.on(IPC.dirsChanged, listener)
    return () => ipcRenderer.removeListener(IPC.dirsChanged, listener)
  },
  openFiles: (): Promise<string[]> => ipcRenderer.invoke(IPC.openFiles),
  openFolder: (): Promise<string[]> => ipcRenderer.invoke(IPC.openFolder),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke(IPC.pickFolder),
  readTags: (paths: string[], options?: { stream?: boolean; id?: string; all?: boolean }): Promise<TrackSnapshot[]> => ipcRenderer.invoke(IPC.readTags, paths, options),
  cancelRead: (): void => {
    ipcRenderer.send(IPC.cancelRead)
  },
  takeTruncated: (id: string): Promise<boolean> => ipcRenderer.invoke(IPC.takeTruncated, id),
  readDetails: (paths: string[]): Promise<TrackSnapshot[]> => ipcRenderer.invoke(IPC.readDetails, paths),
  readRhythm: (path: string): Promise<StoredRhythm> => ipcRenderer.invoke(IPC.readRhythm, path),
  readCovers: (paths: string[]): Promise<{ path: string; cover: CoverArt | null }[]> => ipcRenderer.invoke(IPC.readCovers, paths),
  onTrackBatch: (callback: (tracks: TrackSnapshot[]) => void): (() => void) => {
    const listener = (_event: unknown, payload: TrackSnapshot[]) => callback(payload)
    ipcRenderer.on(IPC.trackBatch, listener)
    return () => ipcRenderer.removeListener(IPC.trackBatch, listener)
  },
  onTrackEnd: (callback: (id: string) => void): (() => void) => {
    const listener = (_event: unknown, id: string) => callback(id)
    ipcRenderer.on(IPC.trackEnd, listener)
    return () => ipcRenderer.removeListener(IPC.trackEnd, listener)
  },
  writeTags: (jobs: WriteJob[], state?: WriteState): Promise<WriteResult[]> => ipcRenderer.invoke(IPC.writeTags, jobs, state),
  writeControl: (state: WriteState): Promise<void> => ipcRenderer.invoke(IPC.writeControl, state),
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
  onProgress: (callback: (event: ProgressEvent) => void): (() => void) => {
    const listener = (_event: unknown, payload: ProgressEvent) => callback(payload)
    ipcRenderer.on(IPC.progress, listener)
    return () => ipcRenderer.removeListener(IPC.progress, listener)
  },
  openCover: (): Promise<CoverArt | null> => ipcRenderer.invoke(IPC.openCover),
  saveCover: (cover: CoverArt): Promise<boolean> => ipcRenderer.invoke(IPC.saveCover, cover),
  saveList: (kind: ListKind, rows: ListRow[]): Promise<boolean> => ipcRenderer.invoke(IPC.saveList, { kind, rows }),
  saveZip: (rows: ListRow[], options: { folders: boolean; images: boolean; playlist: boolean; roots?: string[] }): Promise<{ files: number; failed: number } | null> => ipcRenderer.invoke(IPC.saveZip, { rows, options }),
  saveFolderCovers: (paths: string[], name?: string): Promise<{ saved: number; skipped: number; exists: number; noCover: number; failed: number }> => ipcRenderer.invoke(IPC.saveFolderCovers, paths, name),
  saveText: (file: { text: string; name: string }): Promise<boolean> => ipcRenderer.invoke(IPC.saveText, file),
  saveCopy: (job: WriteJob): Promise<WriteResult> => ipcRenderer.invoke(IPC.saveCopy, job),
  getHistory: (): Promise<HistoryMap> => ipcRenderer.invoke(IPC.historyGet),
  pushHistory: (entries: Partial<HistoryMap>): Promise<HistoryMap> => ipcRenderer.invoke(IPC.historyPush, entries),
  dragFiles: (paths: string[]): void => {
    ipcRenderer.send(IPC.dragFiles, paths)
  },
  copyFiles: (paths: string[]): Promise<void> => ipcRenderer.invoke(IPC.copyFiles, paths),
  copyText: (text: string): Promise<void> => ipcRenderer.invoke(IPC.copyText, text),
  revealPath: (path: string): Promise<void> => ipcRenderer.invoke(IPC.revealPath, path),
  revealDir: (path: string): Promise<void> => ipcRenderer.invoke(IPC.revealDir, path),
  openPath: (path: string): Promise<void> => ipcRenderer.invoke(IPC.openPath, path),
  openDir: (path: string): Promise<void> => ipcRenderer.invoke(IPC.openDir, path),
  openRepository: (): Promise<void> => ipcRenderer.invoke(IPC.openRepository, REPOSITORY_URL),
  openReleases: (): Promise<void> => ipcRenderer.invoke(IPC.openReleases, RELEASES_URL),
  openRelease: (tag: string): Promise<void> => ipcRenderer.invoke(IPC.openRelease, tag),
  openLink: (url: string): Promise<void> => ipcRenderer.invoke(IPC.openLink, url),
  appVersion: (): Promise<string> => ipcRenderer.invoke(IPC.appVersion),
  checkUpdates: (): Promise<{ current: string; versions: ReleaseInfo[] }> => ipcRenderer.invoke(IPC.checkUpdates),
  getUpdateState: (): Promise<UpdateState> => ipcRenderer.invoke(IPC.updateState),
  downloadUpdate: (): Promise<void> => ipcRenderer.invoke(IPC.updateDownload),
  cancelUpdate: (): Promise<void> => ipcRenderer.invoke(IPC.updateCancel),
  openLogs: (): Promise<void> => ipcRenderer.invoke(IPC.openLogs),
  cacheSize: (): Promise<number> => ipcRenderer.invoke(IPC.cacheSize),
  clearCache: (): Promise<{ size: number; freed: number }> => ipcRenderer.invoke(IPC.cacheClear),
  readLogs: (): Promise<string> => ipcRenderer.invoke(IPC.readLogs),
  installUpdate: (): Promise<void> => ipcRenderer.invoke(IPC.updateInstall),
  onUpdateState: (callback: (state: UpdateState) => void): (() => void) => {
    const listener = (_event: unknown, state: UpdateState) => callback(state)
    ipcRenderer.on(IPC.updateChanged, listener)
    return () => ipcRenderer.removeListener(IPC.updateChanged, listener)
  },
  openIssues: (details: string): Promise<void> => ipcRenderer.invoke(IPC.openIssues, details),
  reloadWindow: (): Promise<void> => ipcRenderer.invoke(IPC.reloadWindow),
  setFullScreen: (on: boolean): Promise<boolean> => ipcRenderer.invoke(IPC.setFullScreen, on),
  isFullScreen: (): Promise<boolean> => ipcRenderer.invoke(IPC.isFullScreen),
  onFullScreen: (callback: (on: boolean) => void): (() => void) => {
    const listener = (_event: unknown, on: boolean) => callback(on === true)
    ipcRenderer.on(IPC.fullScreenChanged, listener)
    return () => ipcRenderer.removeListener(IPC.fullScreenChanged, listener)
  },
  setWindowButtonsHidden: (hidden: boolean): void => {
    ipcRenderer.send(IPC.windowButtonsHidden, hidden === true)
  },
  setLocale: (locale: 'ru' | 'en'): Promise<void> => ipcRenderer.invoke(IPC.setLocale, locale),
  getAppSettings: (): Promise<AppSettingsSnapshot> => ipcRenderer.invoke(IPC.getAppSettings),
  setAppSettings: (patch: Partial<AppSettings>): Promise<AppSettingsSnapshot> => ipcRenderer.invoke(IPC.setAppSettings, patch),
  loadLanguagePack: (): Promise<LanguagePack | null> => ipcRenderer.invoke(IPC.loadLanguagePack),
  setShortcuts: (shortcuts: NativeShortcuts): Promise<void> => ipcRenderer.invoke(IPC.setShortcuts, shortcuts),
  confirmClose: (): Promise<void> => ipcRenderer.invoke(IPC.closeConfirm, true),
  cancelClose: (): Promise<void> => ipcRenderer.invoke(IPC.closeCancel),
  // Пути из командной строки (пункты меню Проводника). Первый вызов забирает накопленные при запуске.
  takeLaunchPaths: (): Promise<string[]> => ipcRenderer.invoke(IPC.launchPaths),
  onOpenPaths: (callback: (paths: string[]) => void): (() => void) => {
    const listener = (_event: unknown, payload: string[]) => callback(payload)
    ipcRenderer.on(IPC.openPaths, listener)
    return () => ipcRenderer.removeListener(IPC.openPaths, listener)
  },
  isElevated: (): Promise<boolean> => ipcRenderer.invoke(IPC.elevated),
  onCloseQuery: (callback: (forUpdate: boolean) => void): (() => void) => {
    const listener = (_event: unknown, forUpdate: unknown) => callback(forUpdate === true)
    ipcRenderer.on(IPC.closeQuery, listener)
    return () => ipcRenderer.removeListener(IPC.closeQuery, listener)
  },
  onMenu: (callback: (command: MenuCommand) => void): (() => void) => {
    const listener = (_event: unknown, command: MenuCommand) => callback(command)
    ipcRenderer.on(IPC.menu, listener)
    return () => ipcRenderer.removeListener(IPC.menu, listener)
  }
}

contextBridge.exposeInMainWorld('musicTagEditor', api)

function isFileDrag(event: DragEvent): boolean {
  const types = event.dataTransfer?.types
  return !types || types.length === 0 || Array.from(types).includes('Files')
}

function allowExternalDrop(event: DragEvent): void {
  // внутренние драги страницы (перестановка разделов и т. п.) не трогаем: иначе dropEffect = 'copy'
  // конфликтует с effectAllowed = 'move' и drop отменяется
  if (!isFileDrag(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

window.addEventListener('dragover', allowExternalDrop)
window.addEventListener('drop', (event) => {
  event.preventDefault()
})

initCustomTitlebar()
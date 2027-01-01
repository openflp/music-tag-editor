import { copyFileSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { app } from 'electron'
import { mergeHistoryList } from '@shared/history'
import { UI_SCALES, DEFAULT_APP_SETTINGS, HISTORY_FIELDS, clampMaxFiles, emptyHistory, type AppSettings, type HistoryField, type HistoryMap } from '@shared/types'

interface Bounds {
  x: number
  y: number
  width: number
  height: number
  maximized: boolean
}

interface Persisted {
  bounds?: Bounds
  history: HistoryMap
  app?: AppSettings
}

interface StoreLike<T> {
  get<K extends keyof T>(key: K): T[K]
  set<K extends keyof T>(key: K, value: T[K]): void
}

const nodeRequire = createRequire(import.meta.url)
type StoreClass = new (options?: { name?: string; cwd?: string; defaults?: Persisted; clearInvalidConfig?: boolean }) => StoreLike<Persisted>

let store: StoreLike<Persisted> | null = null

// Повреждённый файл настроек сбрасывается, а не останавливает запуск; прежнее содержимое остаётся в копии .broken.
function backupBrokenConfig(file: string): void {
  try {
    JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (!(error instanceof SyntaxError)) return
    try {
      copyFileSync(file, `${file}.broken`)
    } catch (copyError) {
      console.error(copyError)
    }
  }
}

function getStore(): StoreLike<Persisted> {
  if (!store) {
    backupBrokenConfig(join(app.getPath('userData'), 'music-tag-editor.json'))
    // electron-store с версии 9 — ESM: nodeRequire возвращает объект модуля, класс лежит в default.
    // Загрузка здесь, а не при импорте файла: тестам без Electron пакет не нужен.
    const Store = (nodeRequire('electron-store') as { default: StoreClass }).default
    store = new Store({
      name: 'music-tag-editor',
      cwd: app.getPath('userData'),
      clearInvalidConfig: true,
      defaults: { history: emptyHistory(), app: DEFAULT_APP_SETTINGS }
    })
  }
  return store
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function readAppSettings(): AppSettings {
  const raw = getStore().get('app')
  const item = raw && typeof raw === 'object' ? raw : DEFAULT_APP_SETTINGS
  return {
    theme: item.theme === 'light' || item.theme === 'dark' ? item.theme : 'system',
    uiScale: UI_SCALES.includes(item.uiScale) ? item.uiScale : 100,
    hardwareAcceleration: asBool(item.hardwareAcceleration, DEFAULT_APP_SETTINGS.hardwareAcceleration),
    lowMemory: asBool(item.lowMemory, DEFAULT_APP_SETTINGS.lowMemory),
    backgroundThrottling: asBool(item.backgroundThrottling, DEFAULT_APP_SETTINGS.backgroundThrottling),
    efficiencyMode: asBool(item.efficiencyMode, DEFAULT_APP_SETTINGS.efficiencyMode),
    alwaysOnTop: asBool(item.alwaysOnTop, DEFAULT_APP_SETTINGS.alwaysOnTop),
    restoreBounds: asBool(item.restoreBounds, DEFAULT_APP_SETTINGS.restoreBounds),
    backupBeforeWrite: asBool(item.backupBeforeWrite, DEFAULT_APP_SETTINGS.backupBeforeWrite),
    // настройки без этого поля: ограничение выключено, как по умолчанию
    maxFiles: item.maxFiles === undefined ? DEFAULT_APP_SETTINGS.maxFiles : clampMaxFiles(item.maxFiles)
  }
}

export function readFileLimit(): number {
  return readAppSettings().maxFiles
}

export function writeAppSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...readAppSettings(), ...patch }
  getStore().set('app', next)
  return next
}

export function readBounds(): Bounds | undefined {
  return getStore().get('bounds')
}

export function writeBounds(bounds: Bounds): void {
  getStore().set('bounds', bounds)
}

function asHistoryList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

export function readHistory(): HistoryMap {
  const raw = getStore().get('history')
  const history = emptyHistory()
  if (!raw || typeof raw !== 'object') return history
  for (const field of HISTORY_FIELDS) history[field] = asHistoryList(raw[field])
  return history
}

export function pushHistory(partial: Partial<HistoryMap>): HistoryMap {
  const current = readHistory()
  for (const field of HISTORY_FIELDS) {
    current[field] = mergeHistoryList(current[field], asHistoryList(partial[field]))
  }
  getStore().set('history', current)
  return current
}

export type { HistoryField }

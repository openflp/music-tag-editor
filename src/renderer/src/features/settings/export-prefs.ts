// Настройки экспорта и свои шаблоны: общие для вкладки «Экспорт» и окна настроек.
import { useSyncExternalStore } from 'react'
import type { ListKind } from '@shared/export-lists'

export type Template = { name: string; mask: string; directory: string }
export type CoverName = 'cover' | 'folder' | 'front'

/** Встроенные шаблоны переименования: видны и на вкладке «Экспорт», и в настройках. */
export const PRESETS = [
  { name: '01. Title', mask: '%track%. %title%', directory: '' },
  { name: 'Artist - Title', mask: '%artist% - %title%', directory: '' },
  { name: 'Artist / Album', mask: '%track%. %title%', directory: '%artist%/%album%' }
]

export const FORMATS = ['mp3', 'm4a', 'opus', 'ogg', 'flac', 'wav']
export const BITRATES = [128, 192, 256, 320]
export const LISTS: ListKind[] = ['m3u8', 'csv', 'txt']
export const COVER_NAMES: CoverName[] = ['cover', 'folder', 'front']

export type ExportPrefs = { format: string; bitrate: number; listKind: ListKind; selectedOnly: boolean; coverName: CoverName; templates: Template[] }

const KEY = 'mte.export'
// старый ключ шаблонов: сохранённое раньше не теряется
const TEMPLATES_KEY = 'export-templates'
const listeners = new Set<() => void>()

function json(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

const one = <T,>(value: unknown, list: readonly T[], fallback: T): T => (list.includes(value as T) ? (value as T) : fallback)

function read(): ExportPrefs {
  const saved = (json(KEY) ?? {}) as Partial<ExportPrefs>
  const list = json(TEMPLATES_KEY)
  return {
    format: one(saved.format, FORMATS, 'mp3'),
    bitrate: one(saved.bitrate, BITRATES, 320),
    listKind: one(saved.listKind, LISTS, 'm3u8'),
    selectedOnly: saved.selectedOnly === true,
    coverName: one(saved.coverName, COVER_NAMES, 'cover'),
    templates: Array.isArray(list) ? list.filter((item) => typeof item?.name === 'string' && typeof item.mask === 'string' && typeof item.directory === 'string') : []
  }
}

let current = read()

/** false — хранилище недоступно: изменения действуют только до перезапуска. */
export function setExportPrefs(patch: Partial<ExportPrefs>): boolean {
  current = { ...current, ...patch }
  listeners.forEach((listener) => listener())
  try {
    const { templates, ...rest } = current
    localStorage.setItem(KEY, JSON.stringify(rest))
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templates))
    return true
  } catch {
    return false
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useExportPrefs = (): ExportPrefs => useSyncExternalStore(subscribe, () => current, () => current)

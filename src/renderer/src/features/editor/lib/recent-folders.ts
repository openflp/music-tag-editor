import { useSyncExternalStore } from 'react'
import { AUDIO_EXTENSIONS } from '@shared/types'

export const RECENT_LIMIT = 5

export interface RecentFolder {
  path: string
  name: string
  pinned?: boolean
}

const KEY = 'mte.recent-folders'
const FILES_KEY = 'mte.recent-files'
const AUDIO = new Set<string>(AUDIO_EXTENSIONS)

/** На Linux пути чувствительны к регистру, а «\» — обычный символ имени, а не разделитель. */
export function sensitivePaths(): boolean {
  return typeof window !== 'undefined' && window.musicTagEditor?.platform === 'linux'
}

/** Путь без хвостовых разделителей; корень («/», «C:\») не превращается в пустую строку. */
function trimTail(path: string, sensitive: boolean): string {
  const clean = path.trim()
  const stripped = clean.replace(sensitive ? /\/+$/ : /[\\/]+$/, '')
  return stripped || clean
}

function lastName(path: string, sensitive: boolean): string {
  const base = trimTail(path, sensitive)
  const slash = sensitive ? base.lastIndexOf('/') : Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\'))
  return slash >= 0 ? base.slice(slash + 1) : base
}

function extensionOf(path: string, sensitive: boolean): string {
  const name = lastName(path, sensitive)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot).toLowerCase() : ''
}

export function folderTitle(path: string, sensitive = false): string {
  return lastName(path, sensitive) || path.trim()
}

export function folderKey(path: string, sensitive = false): string {
  const norm = trimTail(path, sensitive)
  return sensitive ? norm : norm.replaceAll('\\', '/').toLowerCase()
}

/** Ключ папки с учётом текущей платформы: по нему строки списка сопоставляются с хранилищем. */
export function recentKey(path: string): string {
  return folderKey(path, sensitivePaths())
}

/** Папка в перетаскивании: у пути нет расширения аудиофайла. */
export function isFolderDrop(path: string, sensitive = false): boolean {
  const ext = extensionOf(path, sensitive)
  return ext === '' || !AUDIO.has(ext)
}

/** Закреплённые остаются сверху и не входят в лимит недавних. */
export function arrangeRecent(list: readonly RecentFolder[]): RecentFolder[] {
  const pinned = list.filter((item) => item.pinned)
  const recent = list.filter((item) => !item.pinned).slice(0, RECENT_LIMIT)
  return [...pinned, ...recent]
}

export function pushRecent(list: readonly RecentFolder[], path: string, sensitive = false): RecentFolder[] {
  const clean = path.trim()
  if (!clean) return arrangeRecent(list)
  const key = folderKey(clean, sensitive)
  const existing = list.find((item) => folderKey(item.path, sensitive) === key)
  const next: RecentFolder = { path: clean, name: folderTitle(clean, sensitive), ...(existing?.pinned ? { pinned: true } : {}) }
  // Закреплённая папка не «прыгает» при открытии: порядок закреплённых задаёт пользователь.
  if (existing?.pinned) return arrangeRecent(list.map((item) => (item === existing ? next : item)))
  const rest = list.filter((item) => folderKey(item.path, sensitive) !== key)
  return arrangeRecent([next, ...rest])
}

export function setRecentPinned(list: readonly RecentFolder[], path: string, pinned: boolean, sensitive = false): RecentFolder[] {
  const key = folderKey(path, sensitive)
  const index = list.findIndex((item) => folderKey(item.path, sensitive) === key)
  if (index < 0) return arrangeRecent(list)
  const current = list[index]
  if (!current || Boolean(current.pinned) === pinned) return arrangeRecent(list)
  const next: RecentFolder = pinned ? { path: current.path, name: current.name, pinned: true } : { path: current.path, name: current.name }
  const rest = list.filter((_, item) => item !== index)
  if (pinned) return arrangeRecent([next, ...rest])
  // Открепленная папка становится самой свежей среди недавних.
  const pins = rest.filter((item) => item.pinned)
  const recent = rest.filter((item) => !item.pinned)
  return arrangeRecent([...pins, next, ...recent])
}

/** Закреплённую папку сначала нужно открепить: без `force` она остаётся в списке. */
export function removeRecent(list: readonly RecentFolder[], path: string, sensitive = false, force = false): RecentFolder[] {
  const key = folderKey(path, sensitive)
  if (!key) return arrangeRecent(list)
  return list.filter((item) => folderKey(item.path, sensitive) !== key || (item.pinned && !force))
}

/** Папку переименовали: её запись и записи вложенных папок переезжают на новый путь, порядок и закрепление сохраняются. */
export function moveRecent(list: readonly RecentFolder[], from: string, to: string, sensitive = false): RecentFolder[] {
  const source = folderKey(from, sensitive)
  const oldLength = trimTail(from, sensitive).length
  const target = trimTail(to, sensitive)
  const seen = new Set<string>()
  const moved: RecentFolder[] = []
  for (const item of list) {
    const key = folderKey(item.path, sensitive)
    const inside = key === source || key.startsWith(`${source}/`) || (!sensitive && key.startsWith(`${source}\\`))
    const path = inside ? target + trimTail(item.path, sensitive).slice(oldLength) : item.path
    const nextKey = folderKey(path, sensitive)
    // под новым именем в списке могла остаться старая запись
    if (seen.has(nextKey)) continue
    seen.add(nextKey)
    moved.push(inside ? { ...item, path, name: folderTitle(path, sensitive) } : item)
  }
  return arrangeRecent(moved)
}

function sameOrder(left: readonly RecentFolder[], right: readonly RecentFolder[]): boolean {
  return left.length === right.length && left.every((item, index) => item.path === right[index]?.path && item.name === right[index]?.name && Boolean(item.pinned) === Boolean(right[index]?.pinned))
}

export type RecentKind = 'folders' | 'files'

function readStored(key: string): RecentFolder[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = JSON.parse(localStorage.getItem(key) || '[]') as unknown
    if (!Array.isArray(raw)) return []
    const sensitive = sensitivePaths()
    const seen = new Set<string>()
    const folders: RecentFolder[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const path = 'path' in item && typeof item.path === 'string' ? item.path.trim() : ''
      if (!path) continue
      // Дубликаты (например, после смены регистра или платформы) дали бы одинаковые React-ключи.
      const id = folderKey(path, sensitive)
      if (seen.has(id)) continue
      seen.add(id)
      const pinned = 'pinned' in item && item.pinned === true
      folders.push({ path, name: folderTitle(path, sensitive), ...(pinned ? { pinned: true } : {}) })
    }
    return arrangeRecent(folders)
  } catch {
    return []
  }
}

// папки и файлы хранятся раздельно, правила списка общие
function createStore(key: string) {
  let current = readStored(key)
  const listeners = new Set<() => void>()
  const emit = (): void => {
    for (const listener of listeners) listener()
  }

  // Изменения из другого окна приложения (общий localStorage).
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key !== null && event.key !== key) return
      const next = readStored(key)
      if (sameOrder(current, next)) return
      current = next
      emit()
    })
  }

  return {
    get: (): readonly RecentFolder[] => current,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    commit: (next: RecentFolder[]): void => {
      if (sameOrder(current, next)) return
      current = next
      try {
        localStorage.setItem(key, JSON.stringify(current))
      } catch {
        /* хранилище может быть закрыто */
      }
      emit()
    }
  }
}

const stores = { folders: createStore(KEY), files: createStore(FILES_KEY) }

export function rememberFolder(path: string): void {
  stores.folders.commit(pushRecent(stores.folders.get(), path, sensitivePaths()))
}

export function rememberFile(path: string): void {
  stores.files.commit(pushRecent(stores.files.get(), path, sensitivePaths()))
}

/** Переименование папки или файла: переезжают записи в обоих списках. */
export function renameRecentFolder(from: string, to: string): void {
  for (const store of [stores.folders, stores.files]) store.commit(moveRecent(store.get(), from, to, sensitivePaths()))
}

export function pinRecent(kind: RecentKind, path: string, pinned: boolean): void {
  stores[kind].commit(setRecentPinned(stores[kind].get(), path, pinned, sensitivePaths()))
}

/** `force` — убрать даже закреплённую (например, папка исчезла с диска). */
export function forgetRecent(kind: RecentKind, path: string, force = false): void {
  stores[kind].commit(removeRecent(stores[kind].get(), path, sensitivePaths(), force))
}

export const pinFolder = (path: string, pinned: boolean): void => pinRecent('folders', path, pinned)
export const forgetFolder = (path: string, force = false): void => forgetRecent('folders', path, force)
export const subscribeRecentFolders = (listener: () => void): (() => void) => stores.folders.subscribe(listener)
export const getRecentFolders = (): readonly RecentFolder[] => stores.folders.get()
export const getRecent = (kind: RecentKind): readonly RecentFolder[] => stores[kind].get()

export function useRecentFolders(): readonly RecentFolder[] {
  return useSyncExternalStore(stores.folders.subscribe, stores.folders.get, stores.folders.get)
}

export function useRecentFiles(): readonly RecentFolder[] {
  return useSyncExternalStore(stores.files.subscribe, stores.files.get, stores.files.get)
}

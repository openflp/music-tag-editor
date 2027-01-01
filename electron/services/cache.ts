import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Папки кэша Chromium внутри sessionData. Настройки, история и localStorage лежат отдельно и не входят. */
const CHROMIUM_CACHES = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache']

/** Скачанное, но не установленное обновление: тот же путь, что строит electron-updater. */
export function pendingUpdateDir(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string {
  const base = platform === 'win32' ? (env.LOCALAPPDATA || join(home, 'AppData', 'Local')) : (env.XDG_CACHE_HOME || join(home, '.cache'))
  return join(base, 'music-tag-editor-updater', 'pending')
}

export function cacheDirs(sessionData: string, pendingUpdate: string | null): string[] {
  const dirs = CHROMIUM_CACHES.map((name) => join(sessionData, name))
  return pendingUpdate ? [...dirs, pendingUpdate] : dirs
}

export async function sizeOf(path: string): Promise<number> {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return info.size
    const sizes = await Promise.all((await readdir(path)).map((name) => sizeOf(join(path, name))))
    return sizes.reduce((sum, size) => sum + size, 0)
  } catch {
    // нет папки или файл занят
    return 0
  }
}

export async function totalSize(paths: readonly string[]): Promise<number> {
  return (await Promise.all(paths.map(sizeOf))).reduce((sum, size) => sum + size, 0)
}

export async function removeDir(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true })
}

// Слежение за открытыми папками (рекурсивно) и папками отдельных файлов.
import { watch, type FSWatcher } from 'node:fs'
import { resolve, sep } from 'node:path'

export function createFolderWatch(onChange: (dir: string) => void) {
  const open = new Map<string, { dir: string; watcher: FSWatcher }>()
  let wanted: { deep: string[]; shallow: string[] } = { deep: [], shallow: [] }

  const close = (key: string): void => {
    open.get(key)?.watcher.close()
    open.delete(key)
  }

  const apply = (): void => {
    const next = new Map<string, { dir: string; recursive: boolean }>()
    for (const dir of wanted.deep) next.set(`r:${dir}`, { dir, recursive: true })
    for (const dir of wanted.shallow) next.set(`s:${dir}`, { dir, recursive: false })
    for (const key of [...open.keys()]) if (!next.has(key)) close(key)
    for (const [key, { dir, recursive }] of next) {
      if (open.has(key)) continue
      try {
        const watcher = watch(dir, { recursive, persistent: false }, () => onChange(dir))
        watcher.on('error', () => {
          close(key)
          onChange(dir)
        })
        open.set(key, { dir, watcher })
      } catch {
        /* папки нет или диск отключён: следить не за чем */
      }
    }
  }

  return {
    set(deep: string[], shallow: string[]): void {
      wanted = { deep, shallow }
      apply()
    },
    /** Перед переименованием: открытый дескриптор не должен мешать. */
    release(path: string): void {
      const root = resolve(path)
      for (const [key, { dir }] of [...open]) if (resolve(dir) === root || resolve(dir).startsWith(root + sep)) close(key)
    },
    restore: apply
  }
}

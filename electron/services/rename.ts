// Переименование файла или папки из боковой панели. Существующее не перезаписывается.
import { lstat, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { RenameKind, RenameResult } from '@shared/types'
import { isAudioPath } from './validate'

function badName(name: string): boolean {
  if (!name || name === '.' || name === '..' || /[/\\\0]/.test(name)) return true
  return process.platform === 'win32' && (/[<>:"|?*]/.test(name) || /[. ]$/.test(name))
}

export async function renameEntry(from: string, name: string, kind: RenameKind): Promise<RenameResult> {
  if (badName(name)) return { ok: false, error: 'Недопустимое имя' }
  const to = join(dirname(from), name)
  if (kind === 'track' && !isAudioPath(to)) return { ok: false, error: 'Формат файла не поддерживается' }
  try {
    const source = await lstat(from)
    const target = await lstat(to).catch(() => null)
    // тот же inode: меняется только регистр букв
    if (target && (target.ino !== source.ino || target.dev !== source.dev)) return { ok: false, error: 'Такое имя уже занято' }
    await rename(from, to)
    return { ok: true, path: to }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return { ok: false, error: 'Нет на диске' }
    if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return { ok: false, error: 'Файл занят другой программой' }
    return { ok: false, error: 'Не удалось переименовать' }
  }
}

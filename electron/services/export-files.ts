import { writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { CoverArt } from '@shared/types'
import { extensionForMime } from './validate'

/** cover.<ext> рядом с треками, по одной на папку. Существующий файл не перезаписывается. */
export async function saveFolderCovers(paths: string[], read: (path: string) => CoverArt | null, name = 'cover'): Promise<{ saved: number; skipped: number }> {
  const done = new Set<string>()
  const seen = new Set<string>()
  let saved = 0
  for (const path of paths) {
    const dir = dirname(path)
    seen.add(dir)
    if (done.has(dir)) continue
    const cover = read(path)
    const ext = cover ? extensionForMime(cover.mime) : ''
    if (!cover || !ext) continue
    done.add(dir)
    try {
      await writeFile(join(dir, `${name}.${ext}`), Buffer.from(cover.dataBase64, 'base64'), { flag: 'wx' })
      saved++
    } catch {
      /* уже есть или папка недоступна */
    }
  }
  return { saved, skipped: seen.size - saved }
}

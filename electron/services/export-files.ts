import { writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { CoverArt } from '@shared/types'
import { extensionForMime } from './validate'

export type CoversResult = { saved: number; skipped: number; exists: number; noCover: number; failed: number }

/** cover.<ext> рядом с треками, по одной на папку. Существующий файл не перезаписывается. */
export async function saveFolderCovers(paths: string[], read: (path: string) => CoverArt | null, name = 'cover'): Promise<CoversResult> {
  // папка решена, когда обложка записана или запись не удалась; остальные объясняются в конце
  const done = new Set<string>()
  const broken = new Set<string>()
  const seen = new Set<string>()
  let saved = 0
  let exists = 0
  let failed = 0
  for (const path of paths) {
    const dir = dirname(path)
    seen.add(dir)
    if (done.has(dir)) continue
    let cover: CoverArt | null
    try {
      cover = read(path)
    } catch {
      broken.add(dir)
      continue
    }
    const ext = cover ? extensionForMime(cover.mime) : ''
    if (!cover || !ext) continue
    done.add(dir)
    try {
      await writeFile(join(dir, `${name}.${ext}`), Buffer.from(cover.dataBase64, 'base64'), { flag: 'wx' })
      saved++
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') exists++
      else failed++
    }
  }
  let noCover = 0
  for (const dir of seen) {
    if (done.has(dir)) continue
    if (broken.has(dir)) failed++
    else noCover++
  }
  return { saved, skipped: seen.size - saved, exists, noCover, failed }
}

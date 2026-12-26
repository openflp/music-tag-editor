// Экспорт треков в ZIP: как лежат на диске (то есть с уже сохранёнными тегами).
import { createWriteStream } from 'node:fs'
import { readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'
import { buildM3u, type ListRow } from '@shared/export-lists'
import { IMAGE_EXTENSIONS } from '@shared/types'

export type ZipOptions = { folders: boolean; images: boolean; playlist: boolean; roots?: string[] }
export type ZipResult = { files: number; failed: number }

const split = (path: string): string[] => path.split(/[\\/]+/).filter(Boolean)
const safe = (part: string): string => part.replace(/[:*?"<>|]/g, '') || '_'

const isDrive = (part: string | undefined): boolean => /^[a-z]:$/i.test(part ?? '')

// «C:/Users/имя», «/home/имя», «/Users/имя»: имя пользователя в архив не попадает
function homeDepth(parts: readonly string[]): number {
  const at = isDrive(parts[0]) ? 1 : 0
  return /^(users|home)$/i.test(parts[at] ?? '') && parts.length > at + 2 ? at + 2 : at
}

/**
 * Имена внутри архива. С папками пути строятся отдельно для каждой открытой папки (включая её саму);
 * для файлов вне них — от общей родительской папки своего диска. Повторы получают номер.
 */
export function zipNames(paths: readonly string[], folders: boolean, roots: readonly string[] = []): string[] {
  const parts = paths.map(split)
  const same = (left: string, right: string, windows: boolean): boolean => (windows ? left.toLowerCase() === right.toLowerCase() : left === right)
  const rootParts = roots.map(split).filter((root) => root.length > 0).sort((left, right) => right.length - left.length)
  const rootOf = parts.map((item) =>
    rootParts.find((root) => root.length < item.length && root.every((part, index) => same(part, item[index]!, isDrive(item[0]))))
  )
  // общая родительская папка файлов вне открытых папок, отдельно на каждый диск или верхний каталог
  const common = new Map<string, number>()
  const first = new Map<string, string[]>()
  parts.forEach((item, at) => {
    if (rootOf[at]) return
    const key = (item[0] ?? '').toLowerCase()
    const base = first.get(key)
    if (!base) {
      first.set(key, item)
      common.set(key, item.length - 1)
      return
    }
    let length = 0
    while (length < common.get(key)! && length < item.length - 1 && same(item[length]!, base[length]!, isDrive(item[0]))) length += 1
    common.set(key, length)
  })
  const used = new Set<string>()
  return parts.map((item, at) => {
    const root = rootOf[at]
    const shared = root ? root.length : common.get((item[0] ?? '').toLowerCase())!
    const from = Math.min(item.length - 1, Math.max(shared - 1, homeDepth(item)))
    const kept = folders ? item.slice(from) : item.slice(-1)
    const name = kept.map(safe).join('/')
    const ext = extname(name)
    const stem = name.slice(0, name.length - ext.length)
    let next = name
    for (let n = 2; used.has(next.toLowerCase()); n += 1) next = `${stem} (${n})${ext}`
    used.add(next.toLowerCase())
    return next
  })
}

async function folderImages(paths: readonly string[]): Promise<string[]> {
  const found: string[] = []
  for (const dir of new Set(paths.map((path) => dirname(path)))) {
    try {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const ext = extname(entry.name).toLowerCase()
        if (entry.isFile() && (IMAGE_EXTENSIONS as readonly string[]).includes(ext)) found.push(join(dir, entry.name))
      }
    } catch {
      continue // папка недоступна: треки всё равно уедут в архив
    }
  }
  return found
}

export async function exportZip(target: string, rows: readonly ListRow[], options: ZipOptions): Promise<ZipResult> {
  const tracks: ListRow[] = []
  let failed = 0
  for (const row of rows) {
    if (await stat(row.path).then((info) => info.isFile(), () => false)) tracks.push(row)
    else failed += 1
  }
  if (!tracks.length) throw new Error('Nothing to archive')

  const trackPaths = tracks.map((row) => row.path)
  const paths = [...trackPaths, ...(options.images ? await folderImages(trackPaths) : [])]
  const names = zipNames(paths, options.folders, options.roots)

  const zip = new ZipFile()
  // сжатый звук и картинки повторно не сжимаются: это долго и почти ничего не даёт
  paths.forEach((path, index) => zip.addFile(path, names[index]!, { compress: extname(path).toLowerCase() === '.wav' }))
  if (options.playlist) {
    const inside = new Map(trackPaths.map((path, index) => [path, names[index]!]))
    zip.addBuffer(Buffer.from(buildM3u([...tracks], (path) => inside.get(path)!), 'utf8'), 'playlist.m3u8')
  }

  // сначала во временный файл: при ошибке прежний архив с тем же именем остаётся цел
  const temp = `${target}.part`
  try {
    zip.on('error', (error) => (zip.outputStream as NodeJS.ReadableStream & { destroy(e: Error): void }).destroy(error as Error))
    const done = pipeline(zip.outputStream, createWriteStream(temp))
    zip.end()
    await done
    await rename(temp, target)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  return { files: tracks.length, failed }
}

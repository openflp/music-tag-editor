import { readdir, realpath, stat } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { MAX_FILES, emptyTags, emptyTech, fileCap, type TrackSnapshot } from '@shared/types'
import { readTrack } from './tag-io'
import { isAudioPath } from './paths'

// Запас от зацикливания; обычные библиотеки до него не доходят.
const MAX_DEPTH = 32
const READ_BATCH = 48
// первые файлы отдаём сразу по одному, чтобы список оживал мгновенно
const FIRST_SINGLE = 4
// и не держим готовые треки дольше этого, даже если пачка не набралась
const FLUSH_MS = 100

export interface ReadOptions {
  lite?: boolean
  cancelled?: () => boolean
  limit?: number
  /** Вызывается, если из-за лимита прочитаны не все файлы */
  onTruncated?: () => void
}

function breathe(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

function readFailure(error: unknown, directory: boolean): string {
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : ''
  if (code === 'ENOENT') return directory ? 'Папка не найдена' : 'Файл не найден'
  if (code === 'EACCES' || code === 'EPERM') return directory ? 'Нет доступа к папке' : 'Нет доступа к файлу'
  if (error instanceof Error && error.message) return error.message
  return directory ? 'Не удалось прочитать папку' : 'Не удалось прочитать файл'
}

async function walk(dir: string, depth: number, push: (filePath: string) => Promise<void>, limit: () => boolean): Promise<void> {
  if (depth > MAX_DEPTH || limit()) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (error) {
    // корневую папку ошибка касается целиком, во вложенных (нет доступа) просто пропускаем
    if (depth === 0) throw error
    return
  }
  const files: string[] = []
  const dirs: string[] = []
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) dirs.push(full)
    else if (entry.isFile() && isAudioPath(full)) files.push(full)
  }
  for (const filePath of files) {
    if (limit()) return
    await push(filePath)
  }
  for (const nested of dirs) {
    if (limit()) return
    await walk(nested, depth + 1, push, limit)
  }
}

export async function readTracks(
  inputs: string[],
  onBatch?: (tracks: TrackSnapshot[]) => void,
  options: ReadOptions = {}
): Promise<TrackSnapshot[]> {
  const lite = options.lite === true
  const cap = fileCap(options.limit ?? MAX_FILES)
  let lastFlush = Date.now()
  const snapshots: TrackSnapshot[] = []
  const seen = new Set<string>()
  let pending: TrackSnapshot[] = []

  const flush = async () => {
    if (!pending.length) return
    const batch = pending
    pending = []
    lastFlush = Date.now()
    onBatch?.(batch)
    await breathe()
  }

  let truncated = false
  const full = () => {
    if (snapshots.length < cap) return false
    if (!truncated) options.onTruncated?.()
    truncated = true
    return true
  }
  // обход не обрывается на самом лимите: нужно узнать, остались ли ещё файлы
  const stop = () => truncated || options.cancelled?.() === true

  // real — настоящий путь того же файла: нужен только чтобы не показать один файл дважды
  const pushFile = async (filePath: string, real: string) => {
    if (stop()) return
    const key = process.platform === 'linux' ? real : real.toLowerCase()
    if (seen.has(key) || full()) return
    seen.add(key)
    const snapshot = readTrack(filePath, lite)
    if (real !== filePath) snapshot.real = real
    snapshots.push(snapshot)
    pending.push(snapshot)
    if (snapshots.length <= FIRST_SINGLE || pending.length >= READ_BATCH || Date.now() - lastFlush >= FLUSH_MS) await flush()
  }

  for (const input of inputs) {
    if (stop()) break
    let directory = false
    try {
      // Пути остаются такими, какими их открыли (ссылка, junction, сетевой диск): по ним окно
      // сопоставляет файлы с открытой папкой. realpath служит только для поиска дублей.
      const base = resolve(input)
      const info = await stat(base)
      const real = await realpath(base).catch(() => base)
      if (info.isDirectory()) {
        directory = true
        await walk(base, 0, (filePath) => pushFile(filePath, join(real, relative(base, filePath))), stop)
        continue
      }
      if (!info.isFile()) continue
      if (!isAudioPath(base)) {
        const key = process.platform === 'linux' ? real : real.toLowerCase()
        if (seen.has(key) || full()) continue
        seen.add(key)
        const snapshot = {
          path: base,
          format: '',
          error: 'Формат не поддерживается',
          tags: emptyTags(),
          cover: null,
          tech: emptyTech()
        }
        snapshots.push(snapshot)
        pending.push(snapshot)
        continue
      }
      await pushFile(base, real)
    } catch (error) {
      const message = readFailure(error, directory)
      const snapshot = {
        path: input,
        format: '',
        error: message,
        tags: emptyTags(),
        cover: null,
        tech: emptyTech()
      }
      snapshots.push(snapshot)
      pending.push(snapshot)
    }
  }

  if (!options.cancelled?.()) await flush()
  return snapshots
}
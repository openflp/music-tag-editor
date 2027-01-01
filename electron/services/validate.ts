import type { ListKind, ListRow } from '@shared/export-lists'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { EXTRA_TAGS } from '@shared/extra-tags'
import { releasePageUrl } from '@shared/update'
import { safeLink } from '@shared/markdown'
import { ISSUES_URL, MAX_COVER_BYTES, MAX_FILES_CAP, MAX_LYRICS_CHARS, MAX_TEXT_CHARS, RELEASES_URL, REPOSITORY_URL, UI_SCALES, clampMaxFiles, fileCap, type AppSettings, type CoverArt, type RhythmWrite, type WriteJob, type WriteResult } from '@shared/types'
import { InputError, extensionOf, isAudioPath, isImagePath } from './paths'
import { readFileLimit } from './settings'

export { InputError, extensionOf, isAudioPath, isImagePath }

export function assertStringPath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) {
    throw new InputError('Некорректный путь')
  }
  return value
}

export function assertDirectoryPath(value: unknown): string {
  return assertStringPath(value)
}

export function assertRepositoryUrl(value: unknown): string {
  if (value !== REPOSITORY_URL) throw new InputError('Некорректная ссылка')
  return REPOSITORY_URL
}

export function assertReleasesUrl(value: unknown): string {
  if (value !== RELEASES_URL) throw new InputError('Некорректная ссылка')
  return RELEASES_URL
}

export function assertReleaseTag(value: unknown): string {
  if (typeof value !== 'string') throw new InputError('Некорректная ссылка')
  const url = releasePageUrl(value)
  if (!url) throw new InputError('Некорректная ссылка')
  return url
}

/** Ссылка из описания релиза: только https. */
export function assertLinkUrl(value: unknown): string {
  const url = typeof value === 'string' ? safeLink(value) : null
  if (!url) throw new InputError('Некорректная ссылка')
  return url
}

const ISSUES_PATH = '/openflp/music-tag-editor/issues/new'

export function issueReportUrl(value: unknown, title: string): string {
  const url = new URL(ISSUES_URL)
  const heading = title.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120) || 'Unexpected error'
  url.searchParams.set('title', heading)
  if (typeof value === 'string') {
    const body = value.replace(/\u0000/g, '').trim().slice(0, 3500)
    if (body) url.searchParams.set('body', body)
  } else if (value != null) {
    throw new InputError('Некорректная ссылка')
  }
  if (url.origin !== 'https://github.com' || url.pathname !== ISSUES_PATH) {
    throw new InputError('Некорректная ссылка')
  }
  return url.toString()
}

export function assertCloseConfirm(value: unknown): true {
  if (value !== true) throw new InputError('Некорректное подтверждение')
  return true
}

export function assertAudioFilePath(value: unknown): string {
  const filePath = assertStringPath(value)
  if (!isAudioPath(filePath)) throw new InputError('Формат файла не поддерживается')
  return filePath
}

export function assertPathList(value: unknown, limit = readFileLimit()): string[] {
  if (!Array.isArray(value)) throw new InputError('Ожидался список путей')
  const cap = fileCap(limit)
  if (value.length > cap) throw new InputError(`Не больше ${cap} файлов за раз`)
  return value.map((item) => assertStringPath(item))
}

const ACCELERATOR = /^(CmdOrCtrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|Delete|Backspace|Enter|Space|Home|End|Up|Down|Left|Right|F([1-9]|1[0-2]))$/

const APP_FLAGS = ['hardwareAcceleration', 'lowMemory', 'backgroundThrottling', 'efficiencyMode', 'alwaysOnTop', 'restoreBounds', 'backupBeforeWrite'] as const

export function assertAppSettings(value: unknown): Partial<AppSettings> {
  if (!value || typeof value !== 'object') throw new InputError('Некорректные настройки')
  const item = value as Record<string, unknown>
  const next: Partial<AppSettings> = {}
  for (const key of APP_FLAGS) {
    if (!(key in item)) continue
    if (typeof item[key] !== 'boolean') throw new InputError('Некорректные настройки')
    next[key] = item[key]
  }
  if ('theme' in item) {
    if (item.theme !== 'system' && item.theme !== 'light' && item.theme !== 'dark') throw new InputError('Некорректные настройки')
    next.theme = item.theme
  }
  if ('uiScale' in item) {
    if (!UI_SCALES.includes(item.uiScale as number)) throw new InputError('Некорректные настройки')
    next.uiScale = item.uiScale as number
  }
  if ('maxFiles' in item) {
    if (clampMaxFiles(item.maxFiles) !== item.maxFiles) throw new InputError('Некорректные настройки')
    next.maxFiles = item.maxFiles as number
  }
  return next
}

export function assertAccelerator(value: unknown): string {
  if (value === '') return ''
  if (typeof value !== 'string' || !ACCELERATOR.test(value)) throw new InputError('Некорректное сочетание')
  return value
}

export function assertDragFiles(value: unknown): string[] {
  const files: string[] = []
  for (const filePath of assertPathList(value, MAX_FILES_CAP)) {
    try {
      if (statSync(filePath).isFile()) files.push(filePath)
    } catch {
      continue
    }
  }
  return files
}

// общий объект обложки приходит во многих заданиях: декодируем его один раз
const checkedCovers = new WeakSet<object>()

export function assertCover(cover: WriteJob['cover']): void {
  if (cover === undefined || cover === null || checkedCovers.has(cover)) return
  if (typeof cover.mime !== 'string' || !cover.mime.startsWith('image/')) {
    throw new InputError('Обложка должна быть изображением')
  }
  if (typeof cover.dataBase64 !== 'string') throw new InputError('Повреждённые данные обложки')
  const bytes = Buffer.from(cover.dataBase64, 'base64').byteLength
  if (!Number.isFinite(bytes) || bytes <= 0 || bytes > MAX_COVER_BYTES) {
    throw new InputError('Обложка больше 8 МБ или пустая')
  }
  checkedCovers.add(cover)
}

function assertOptionalNumber(value: unknown, label: string): void {
  if (value === null || value === undefined) return
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 9999) {
    throw new InputError(`Поле «${label}» вне диапазона`)
  }
}

function assertOptionalString(value: unknown, label: string, max = MAX_TEXT_CHARS): void {
  if (value === undefined) return
  if (typeof value !== 'string' || value.length > max) throw new InputError(`Поле «${label}» слишком длинное`)
}

export function assertRhythmWrite(value: unknown): RhythmWrite {
  if (!value || typeof value !== 'object') throw new InputError('Некорректный темп')
  const item = value as RhythmWrite
  const next: RhythmWrite = {}
  if (item.bpm !== undefined) {
    if (typeof item.bpm !== 'number' || !Number.isFinite(item.bpm) || item.bpm <= 0 || item.bpm > 400) throw new InputError('Некорректный темп')
    next.bpm = Math.round(item.bpm * 10) / 10
  }
  if (item.initialKey !== undefined) {
    if (typeof item.initialKey !== 'string' || !/^[\dA-Za-z#b♯♭m ]{1,32}$/.test(item.initialKey.trim())) throw new InputError('Некорректная тональность')
    next.initialKey = item.initialKey.trim()
  }
  if (next.bpm === undefined && next.initialKey === undefined) throw new InputError('Нечего записывать')
  return next
}

export function assertWriteJob(value: unknown): WriteJob {
  if (!value || typeof value !== 'object') throw new InputError('Некорректное задание записи')
  const job = value as WriteJob
  const path = assertStringPath(job.path)
  if (!isAudioPath(path)) throw new InputError('Формат файла не поддерживается')
  const patch = job.patch
  if (!patch || typeof patch !== 'object') throw new InputError('Нет набора полей')
  assertOptionalString(patch.title, 'название')
  assertOptionalString(patch.artist, 'исполнитель')
  assertOptionalString(patch.album, 'альбом')
  assertOptionalString(patch.albumArtist, 'исполнитель альбома')
  assertOptionalString(patch.genre, 'жанр')
  assertOptionalString(patch.comment, 'комментарий')
  assertOptionalString(patch.lyrics, 'текст', MAX_LYRICS_CHARS)
  assertOptionalNumber(patch.year, 'год')
  assertOptionalNumber(patch.trackNumber, 'номер трека')
  assertOptionalNumber(patch.trackTotal, 'число треков')
  assertOptionalNumber(patch.discNumber, 'номер диска')
  assertOptionalNumber(patch.discTotal, 'число дисков')
  for (const [key, kind, label] of EXTRA_TAGS) {
    assertOptionalString(patch[key], label)
    const value = patch[key]
    if (kind === 'n' && value?.trim() && !Number.isFinite(Number(value.replace(',', '.')))) throw new InputError(`Поле «${label}» должно быть числом`)
  }
  assertCover(job.cover)
  const rhythm = job.rhythm == null ? undefined : assertRhythmWrite(job.rhythm)
  let targetPath: string | undefined
  if (job.targetPath != null) {
    targetPath = assertAudioFilePath(job.targetPath)
    const left = resolve(targetPath)
    const right = resolve(path)
    // отличие только в регистре — тоже переименование
    if (left === right) targetPath = undefined
  }
  const next: WriteJob = { path, patch: { ...patch }, cover: job.cover }
  if (rhythm) next.rhythm = rhythm
  if (targetPath) next.targetPath = targetPath
  return next
}

/** Неверное задание не отменяет пакет: оно возвращается как отдельная ошибка, остальные пишутся. */
export function assertWriteJobs(value: unknown): { jobs: WriteJob[]; rejected: WriteResult[] } {
  if (!Array.isArray(value)) throw new InputError('Ожидался список заданий')
  if (value.length > MAX_FILES_CAP) throw new InputError(`Не больше ${MAX_FILES_CAP} файлов за раз`)
  const jobs: WriteJob[] = []
  const rejected: WriteResult[] = []
  for (const item of value) {
    try {
      jobs.push(assertWriteJob(item))
    } catch (error) {
      const path = (item as Partial<WriteJob> | null)?.path
      if (!(error instanceof InputError) || typeof path !== 'string') throw error
      rejected.push({ path, ok: false, code: 'invalid', error: error.message })
    }
  }
  return { jobs, rejected }
}

export function assertCoverInput(value: unknown): CoverArt {
  if (!value || typeof value !== 'object') throw new InputError('Некорректная обложка')
  const cover = value as CoverArt
  assertCover(cover)
  if (extensionForMime(cover.mime) === '') throw new InputError('Обложка должна быть изображением')
  return {
    mime: cover.mime,
    bytes: Buffer.from(cover.dataBase64, 'base64').byteLength,
    dataBase64: cover.dataBase64
  }
}

export function assertTextExport(value: unknown): { text: string; name: string } {
  if (!value || typeof value !== 'object') throw new InputError('Некорректный текст')
  const item = value as { text?: unknown; name?: unknown }
  if (typeof item.text !== 'string' || item.text.length === 0 || item.text.length > 500_000) {
    throw new InputError('Некорректный текст')
  }
  const raw = typeof item.name === 'string' ? item.name.trim() : ''
  const name = (raw || 'info.txt').slice(0, 120)
  if (name.includes('\0') || name.includes('/') || name.includes('\\')) throw new InputError('Некорректное имя файла')
  return { text: item.text, name }
}

export function assertListExport(value: unknown): { kind: ListKind; rows: ListRow[] } {
  const item = (value ?? {}) as { kind?: unknown; rows?: unknown }
  if ((item.kind !== 'm3u8' && item.kind !== 'csv' && item.kind !== 'txt') || !Array.isArray(item.rows) || item.rows.length === 0 || item.rows.length > MAX_FILES_CAP) {
    throw new InputError('Некорректный список')
  }
  const fields = ['path', 'title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNumber']
  const ok = item.rows.every((row) => row && fields.every((field) => typeof row[field] === 'string' && row[field].length <= 4000))
  if (!ok) throw new InputError('Некорректный список')
  return { kind: item.kind, rows: item.rows as ListRow[] }
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
    case 'image/gif':
      return 'gif'
    case 'image/jpeg':
      return 'jpg'
    default:
      return ''
  }
}

export function mimeFromImagePath(filePath: string): string {
  switch (extensionOf(filePath)) {
    case '.png':
      return 'image/png'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    default:
      return 'application/octet-stream'
  }
}
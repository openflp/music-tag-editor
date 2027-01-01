import { chmod, copyFile, access, link, lstat, mkdir, open, readdir, realpath, rename, symlink, unlink, constants, stat } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, basename, join, extname, resolve } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import type { ByteVector, File as TagFile, IPicture } from 'node-taglib-sharp'
import {
  MAX_COVER_BYTES,
  MAX_LYRICS_CHARS,
  emptyTags,
  emptyTech,
  type CoverArt,
  type TrackSnapshot,
  type TrackTags,
  type WriteJob,
  type WriteResult
} from '@shared/types'
import { EXTRA_TAGS, type ExtraField } from '@shared/extra-tags'
import { describeMedia } from './file-facts'
import { InputError } from './paths'

const nodeRequire = createRequire(import.meta.url)
const { ByteVector: Bytes, File, Picture, PictureType, TagTypes } = nodeRequire('node-taglib-sharp') as typeof import('node-taglib-sharp')

function numOrNull(value: number | undefined): number | null {
  if (!value || value <= 0) return null
  return value
}

// Строки RIFF INFO приходят с завершающим нулевым символом.
function text(value: string | undefined): string {
  return (value ?? '').replace(/\0+$/, '')
}

function list(values: string[] | undefined): string[] {
  return (values ?? []).map(text).filter(Boolean)
}

function errorSnapshot(filePath: string, error: unknown): TrackSnapshot {
  const message = error instanceof Error ? error.message : 'Не удалось прочитать файл'
  return {
    path: filePath,
    format: extname(filePath).toLowerCase(),
    error: message || 'Не удалось прочитать файл',
    tags: emptyTags(),
    cover: null,
    tech: emptyTech()
  }
}

// Отпечаток содержимого обложки: размер + начало sha1. Тот же алгоритм — в renderer (drop.ts).
export function coverKey(bytes: Uint8Array): string {
  return `${bytes.byteLength}:${createHash('sha1').update(bytes).digest('hex').slice(0, 20)}`
}

// lazy: base64 не собираем и по IPC не гоним — только mime, размер и отпечаток.
function coverFromPictures(pictures: IPicture[] | undefined, lazy: boolean, src: string): CoverArt | null {
  if (!pictures?.length) return null
  const picture = pictures.find((item) => item.type === PictureType.FrontCover) ?? pictures[0]
  const bytes = Buffer.from(picture.data.toByteArray())
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) return null
  const mime = picture.mimeType || 'image/jpeg'
  const key = coverKey(bytes)
  if (lazy) return { mime, bytes: bytes.byteLength, dataBase64: '', key, lazy: true, src }
  return { mime, bytes: bytes.byteLength, dataBase64: bytes.toString('base64'), key }
}

// Только обложка файла (для миниатюр и показа): без остальных тегов и свойств.
export function readCoverOnly(filePath: string): CoverArt | null {
  let file: TagFile | null = null
  try {
    file = File.createFromPath(filePath)
    return coverFromPictures(file.tag.pictures, false, filePath)
  } catch {
    return null
  } finally {
    try {
      file?.dispose()
    } catch {
      /* ignore */
    }
  }
}

function joinText(values: string[] | undefined): string {
  return list(values).map((item) => item.trim()).filter(Boolean).join(', ')
}

function gainText(label: string, gain: number, peak: number): string {
  const parts: string[] = []
  if (gain) parts.push(`${gain > 0 ? '+' : ''}${gain.toFixed(2)} dB`)
  if (peak) parts.push(`пик ${peak.toFixed(3)}`)
  return parts.length ? `${label} ${parts.join(', ')}` : ''
}

function codecLabel(properties: TagFile['properties']): string {
  const names = (properties.codecs ?? []).flatMap((item) => (item?.description ? [item.description] : []))
  return names.join(', ') || text(properties.description)
}

function fileStamp(filePath: string): { size: number; createdMs: number; modifiedMs: number } {
  try {
    const info = statSync(filePath)
    return {
      size: info.size,
      createdMs: Math.round(info.birthtimeMs || info.ctimeMs || 0),
      modifiedMs: Math.round(info.mtimeMs || 0)
    }
  } catch {
    return { size: 0, createdMs: 0, modifiedMs: 0 }
  }
}

function readExtra(tag: TagFile['tag']): Record<ExtraField, string> {
  const source = tag as unknown as Record<string, unknown>
  return Object.fromEntries(EXTRA_TAGS.map(([key, kind]) => {
    const raw = source[key]
    if (kind === 'a') return [key, Array.isArray(raw) ? joinList(raw) : '']
    if (kind === 'n') return [key, typeof raw === 'number' && Number.isFinite(raw) && raw !== 0 ? String(Math.round(raw * 1e6) / 1e6) : '']
    return [key, typeof raw === 'string' ? text(raw) : '']
  })) as Record<ExtraField, string>
}

// Несколько значений показываются через «; » и так же разбираются обратно, чтобы правка не теряла остальные.
function joinList(values: string[] | undefined): string {
  return list(values).join('; ')
}

function splitList(value: string): string[] {
  return value.split(';').map((item) => item.trim()).filter(Boolean)
}

// Меняется только обложка, показанная в интерфейсе; задняя сторона и прочие картинки остаются.
function replaceCover(tag: TagFile['tag'], next: IPicture | null): void {
  const old = tag.pictures ?? []
  const shown = Math.max(0, old.findIndex((item) => item.type === PictureType.FrontCover))
  const others = old.filter((item, index) => index !== shown && item.type !== PictureType.FrontCover)
  tag.pictures = next ? [next, ...others] : others
}

function writeExtra(tag: TagFile['tag'], patch: WriteJob['patch']): void {
  const target = tag as unknown as Record<string, unknown>
  for (const [key, kind] of EXTRA_TAGS) {
    const value = patch[key]
    if (value === undefined) continue
    if (kind === 'a') target[key] = value.split(';').map((item) => item.trim()).filter(Boolean)
    else if (key === 'beatsPerMinute') target[key] = value.trim() ? Math.round(Number(value.replace(',', '.'))) : 0
    else if (kind === 'n') target[key] = value.trim() ? Number(value.replace(',', '.')) : NaN
    else target[key] = value
  }
}

// WAV: исполнитель в RIFF INFO по общему соглашению лежит в IART, а библиотека считает IART исполнителем альбома
// (исполнителя она пишет в ISTR). Поэтому оба поля разбираются здесь. Для остальных форматов ничего не меняется.
function readArtists(file: TagFile): { artists: string[]; albumArtists: string[] } {
  const info = file.getTag(TagTypes.RiffInfo, false)
  if (!info) return { artists: list(file.tag.performers), albumArtists: list(file.tag.albumArtists) }
  const id3 = file.getTag(TagTypes.Id3v2, false)
  const ownArtists = list(id3?.performers)
  const ownAlbumArtists = list(id3?.albumArtists)
  const iart = list(info.albumArtists)
  const istr = list(info.performers)
  const artists = ownArtists.length ? ownArtists : istr.length ? istr : iart
  // Открывая WAV без ID3v2, библиотека сама копирует IART в исполнителя альбома нового тега: это не он.
  const copied = !ownArtists.length && !istr.length && ownAlbumArtists.join() === iart.join()
  // IART рядом с отдельным ISTR — исполнитель альбома, записанный прежними версиями
  const albumArtists = copied ? [] : ownAlbumArtists.length ? ownAlbumArtists : istr.length && iart.join() !== artists.join() ? iart : []
  return { artists, albumArtists }
}

function writeArtists(file: TagFile, patch: WriteJob['patch'], before: ReturnType<typeof readArtists>): void {
  const artists = patch.artist === undefined ? before.artists : splitList(patch.artist)
  const albumArtists = patch.albumArtist === undefined ? before.albumArtists : splitList(patch.albumArtist)
  const info = file.getTag(TagTypes.RiffInfo, false)
  // в WAV поля раскладываются при любой записи: иначе копия IART осталась бы в исполнителе альбома
  if (!info) {
    if (patch.artist !== undefined) file.tag.performers = artists
    if (patch.albumArtist !== undefined) file.tag.albumArtists = albumArtists
    return
  }
  const id3 = file.getTag(TagTypes.Id3v2, true)
  id3.performers = artists
  id3.albumArtists = albumArtists
  // IART и ISTR получают исполнителя; отдельного поля исполнителя альбома в INFO нет, он остаётся в ID3v2
  info.albumArtists = artists
  info.performers = artists
}

function readTags(file: TagFile): TrackTags {
  const tag = file.tag
  const { artists, albumArtists } = readArtists(file)
  return {
    ...readExtra(tag),
    title: text(tag.title),
    artist: artists.join('; '),
    album: text(tag.album),
    albumArtist: albumArtists.join('; '),
    genre: joinList(tag.genres),
    year: numOrNull(tag.year),
    trackNumber: numOrNull(tag.track),
    trackTotal: numOrNull(tag.trackCount),
    discNumber: numOrNull(tag.disc),
    discTotal: numOrNull(tag.discCount),
    comment: text(tag.comment),
    lyrics: text(tag.lyrics).slice(0, MAX_LYRICS_CHARS)
  }
}

// «Лёгкое» чтение для списка: describeMedia (обход всех фреймов/полей, до 300 фактов) —
// самая дорогая часть, а нужна только во вкладке «Информация». Дешёвые свойства берём напрямую.
function mediaBasics(file: TagFile): ReturnType<typeof describeMedia> {
  return {
    encoder: '',
    container: text(file.properties.description).trim(),
    lossless: (file.properties.mediaTypes & 16) !== 0,
    tagTypes: '',
    channelMode: '',
    facts: []
  }
}

export function readTrack(filePath: string, lite = false, cover: 'lazy' | 'full' | 'none' = lite ? 'lazy' : 'full'): TrackSnapshot {
  let file: TagFile | null = null
  try {
    file = File.createFromPath(filePath)
    const media = lite ? mediaBasics(file) : (() => {
      try {
        return describeMedia(file)
      } catch {
        return { encoder: '', container: '', lossless: false, tagTypes: '', channelMode: '' as const, facts: [] }
      }
    })()
    const stamp = fileStamp(filePath)
    return {
      path: filePath,
      format: extname(filePath).toLowerCase(),
      tags: readTags(file),
      detailed: !lite,
      cover: cover === 'none' ? null : coverFromPictures(file.tag.pictures, cover === 'lazy', filePath),
      tech: {
        durationMs: file.properties.durationMilliseconds || 0,
        bitrate: file.properties.audioBitrate || 0,
        sampleRate: file.properties.audioSampleRate || 0,
        channels: file.properties.audioChannels || 0,
        channelMode: media.channelMode,
        bitsPerSample: file.properties.bitsPerSample || 0,
        ...stamp,
        bpm: file.tag.beatsPerMinute || 0,
        key: text(file.tag.initialKey),
        encoder: media.encoder,
        codec: codecLabel(file.properties),
        container: media.container,
        lossless: media.lossless,
        tagTypes: media.tagTypes,
        facts: media.facts,
        composer: joinText(file.tag.composers),
        publisher: text(file.tag.publisher),
        copyright: text(file.tag.copyright),
        conductor: text(file.tag.conductor),
        grouping: text(file.tag.grouping),
        remix: text(file.tag.remixedBy),
        subtitle: text(file.tag.subtitle),
        isrc: text(file.tag.isrc),
        musicBrainz: text(file.tag.musicBrainzTrackId),
        replayGain: [gainText('трек', file.tag.replayGainTrackGain, file.tag.replayGainTrackPeak), gainText('альбом', file.tag.replayGainAlbumGain, file.tag.replayGainAlbumPeak)]
          .filter(Boolean)
          .join(' · '),
        lyrics: lite ? '' : text(file.tag.lyrics).slice(0, MAX_LYRICS_CHARS)
      }
    }
  } catch (error) {
    return errorSnapshot(filePath, error)
  } finally {
    try {
      file?.dispose()
    } catch {
      /* ignore */
    }
  }
}

function applyPatch(file: TagFile, job: WriteJob): void {
  const tag = file.tag
  const patch = job.patch
  const artistsBefore = readArtists(file)
  if (patch.title !== undefined) tag.title = patch.title
  if (patch.album !== undefined) tag.album = patch.album
  writeArtists(file, patch, artistsBefore)
  if (patch.genre !== undefined) tag.genres = splitList(patch.genre)
  if (patch.year !== undefined) tag.year = patch.year ?? 0
  if (patch.trackNumber !== undefined) tag.track = patch.trackNumber ?? 0
  if (patch.trackTotal !== undefined) tag.trackCount = patch.trackTotal ?? 0
  if (patch.discNumber !== undefined) tag.disc = patch.discNumber ?? 0
  if (patch.discTotal !== undefined) tag.discCount = patch.discTotal ?? 0
  if (patch.comment !== undefined) tag.comment = patch.comment
  if (patch.lyrics !== undefined) tag.lyrics = patch.lyrics
  writeExtra(tag, patch)
  if (job.rhythm) {
    if (job.rhythm.bpm !== undefined) tag.beatsPerMinute = Math.round(job.rhythm.bpm)
    if (job.rhythm.initialKey !== undefined) tag.initialKey = job.rhythm.initialKey
  }
  if (job.cover === null) replaceCover(tag, null)
  if (job.cover) {
    if (job.cover.lazy || !job.cover.dataBase64) throw new InputError('Обложка не загружена')
    const data: ByteVector = Bytes.fromByteArray(Buffer.from(job.cover.dataBase64, 'base64'))
    replaceCover(tag, Picture.fromFullData(data, PictureType.FrontCover, job.cover.mime, 'Front Cover'))
  }
}

// Данные должны дойти до диска раньше, чем временный файл заменит оригинал.
async function flushToDisk(filePath: string): Promise<void> {
  const handle = await open(filePath, 'r+')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

const STALE_TEMP = /^\.mte-[0-9a-f]{16}\.tmp$/
const STALE_MS = 60 * 60 * 1000
const sweptDirs = new Set<string>()

/** Временные файлы оборванных записей. swap-* и backup-* не трогаются: в них может быть единственная копия. */
export async function removeStaleTemps(dir: string, now = Date.now()): Promise<void> {
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (!STALE_TEMP.test(name)) continue
    const path = join(dir, name)
    // ctime, а не mtime: копия может унаследовать время изменения исходного файла
    const info = await lstat(path).catch(() => null)
    if (info?.isFile() && now - info.ctimeMs > STALE_MS) await unlink(path).catch(() => undefined)
  }
}

// Windows ненадолго держит файл открытым (антивирус, индексатор), поэтому rename повторяется.
// Оригинал никуда не переносится: при любой неудаче или обрыве он остаётся под своим именем.
export async function replaceOriginal(tempPath: string, targetPath: string, move = rename, delays = [50, 150, 400, 1000]): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await move(tempPath, targetPath)
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if ((code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') || attempt >= delays.length) throw error
      await new Promise((done) => setTimeout(done, delays[attempt]))
    }
  }
}

/** Копия до записи. Уже существующая не трогается: в ней самый ранний вариант файла. */
async function keepBackup(source: string, backupPath: string): Promise<void> {
  try {
    await copyFile(source, backupPath, constants.COPYFILE_EXCL)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return
    throw error
  }
  await chmod(backupPath, (await stat(backupPath)).mode | 0o200)
  try {
    await flushToDisk(backupPath)
  } catch (error) {
    await unlink(backupPath).catch(() => undefined)
    throw error
  }
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

/**
 * Ставит файл под новое имя, ничего не перезаписывая, даже если оно появилось только что.
 * link атомарен; там, где жёстких ссылок нет (FAT, exFAT, часть сетевых дисков), — копия с запретом перезаписи.
 */
export async function placeNew(tempPath: string, targetPath: string, hardLink = link, flush = flushToDisk): Promise<void> {
  try {
    await hardLink(tempPath, targetPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new InputError('Файл с таким именем уже есть')
    await copyFile(tempPath, targetPath, constants.COPYFILE_EXCL).catch((copyError: NodeJS.ErrnoException) => {
      throw copyError.code === 'EEXIST' ? new InputError('Файл с таким именем уже есть') : copyError
    })
    // оригинал удаляется следом: копия сначала должна оказаться на диске, а не только в кэше
    try {
      await flush(targetPath)
    } catch (flushError) {
      await unlink(targetPath).catch(() => undefined)
      throw flushError
    }
  }
  await unlink(tempPath).catch(() => undefined)
}

// У файла несколько жёстких ссылок: пишем в него же, чтобы они остались связаны. Копия прежнего
// содержимого лежит рядом до конца записи и остаётся на диске, если вернуть его не получилось.
async function overwriteKeepingLinks(tempPath: string, targetPath: string): Promise<void> {
  const backup = join(dirname(targetPath), `backup-${randomBytes(4).toString('hex')}${extname(targetPath)}`)
  await copyFile(targetPath, backup, constants.COPYFILE_EXCL)
  await flushToDisk(backup)
  try {
    await copyFile(tempPath, targetPath)
    await flushToDisk(targetPath)
  } catch (error) {
    try {
      await copyFile(backup, targetPath)
    } catch {
      throw new InputError(`Файл повреждён при записи, прежняя версия сохранена: ${backup}`)
    }
    await unlink(backup).catch(() => undefined)
    throw error
  }
  await unlink(backup).catch(() => undefined)
  await unlink(tempPath).catch(() => undefined)
}

async function removeWithRetry(filePath: string): Promise<boolean> {
  for (const delay of [0, 100, 400]) {
    await pause(delay)
    try {
      await unlink(filePath)
      return true
    } catch {
      /* повторяем */
    }
  }
  return false
}

function resultFromError(filePath: string, error: unknown): WriteResult {
  const code = (error as NodeJS.ErrnoException).code
  if (code === 'EBUSY' || code === 'EPERM') {
    return { path: filePath, ok: false, code: 'locked', error: 'Файл занят другой программой' }
  }
  if (code === 'EACCES' || code === 'EROFS') {
    return { path: filePath, ok: false, code: 'readonly', error: 'Нет прав на запись' }
  }
  if (error instanceof InputError) return { path: filePath, ok: false, code: 'invalid', error: error.message }
  const message = error instanceof Error ? error.message : 'Не удалось записать файл'
  return { path: filePath, ok: false, code: 'unknown', error: message }
}

function mimeFor(filePath: string): string {
  return `taglib/${extname(filePath).slice(1).toLowerCase()}`
}

function samePath(a: string, b: string): boolean {
  const left = resolve(a)
  const right = resolve(b)
  return process.platform === 'linux' ? left === right : left.toLowerCase() === right.toLowerCase()
}

export async function pathExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath)
    return true
  } catch {
    return false
  }
}

// Символическая ссылка: теги пишутся в файл, на который она указывает, а переименовывается сама ссылка.
async function writeThroughLink(job: WriteJob): Promise<WriteResult> {
  try {
    const real = await realpath(job.path)
    const dest = job.targetPath && resolve(job.targetPath) !== resolve(job.path) ? job.targetPath : null
    const recase = dest !== null && samePath(dest, job.path)
    if (dest && !recase && (await lstat(dest).then(() => true, () => false))) {
      return { path: job.path, ok: false, code: 'invalid', error: 'Файл с таким именем уже есть' }
    }
    const written = await writeTrack({ ...job, path: real, targetPath: undefined }, { type: mimeFor(job.path) })
    if (!written.ok || !dest) return { ...written, path: job.path }
    try {
      // В той же папке переименовываем саму ссылку: в Windows для этого не нужны права на создание ссылок.
      if (recase || resolve(dirname(dest)) === resolve(dirname(job.path))) {
        if (!recase && (await pathExists(dest))) throw new InputError('Файл с таким именем уже есть')
        await rename(job.path, dest)
      } else {
        // относительная ссылка после переноса в другую папку указывала бы не туда
        await mkdir(dirname(dest), { recursive: true })
        await symlink(real, dest)
        await unlink(job.path).catch(async (error) => {
          await unlink(dest).catch(() => undefined)
          throw error
        })
      }
    } catch {
      return { path: job.path, ok: false, code: 'locked', error: 'Теги записаны, имя не изменено' }
    }
    return { path: job.path, savedPath: dest, ok: true }
  } catch (error) {
    return resultFromError(job.path, error)
  }
}

/** copy: записать в новый файл по выбору пользователя, исходный не трогать. */
export async function writeTrack(job: WriteJob, { copy = false, type = '' } = {}): Promise<WriteResult> {
  if (!copy && (await lstat(job.path).then((info) => info.isSymbolicLink(), () => false))) return writeThroughLink(job)
  const dest = job.targetPath && resolve(job.targetPath) !== resolve(job.path) ? job.targetPath : job.path
  // другое имя того же файла: только регистр на Windows и macOS
  const recase = dest !== job.path && samePath(dest, job.path)
  const moved = dest !== job.path && !recase
  const written = recase ? job.path : dest
  // имя временного файла не зависит от имени трека: длинное имя не упирается в предел файловой системы
  const tempPath = join(dirname(dest), `.mte-${randomBytes(8).toString('hex')}.tmp`)
  try {
    await access(job.path, copy ? constants.R_OK : constants.R_OK | constants.W_OK)
    if (moved && !copy && (await pathExists(dest))) {
      return { path: job.path, ok: false, code: 'invalid', error: 'Файл с таким именем уже есть' }
    }
    // на чувствительном к регистру томе это может быть другой файл
    if (recase && (await pathExists(dest)) && (await stat(dest)).ino !== (await stat(job.path)).ino) {
      return { path: job.path, ok: false, code: 'invalid', error: 'Файл с таким именем уже есть' }
    }
    // папка из операторов может ещё не существовать
    if (moved) await mkdir(dirname(dest), { recursive: true })
    if (!sweptDirs.has(dirname(dest))) {
      sweptDirs.add(dirname(dest))
      await removeStaleTemps(dirname(dest))
    }
    if (!copy && job.backupPath) await keepBackup(job.path, job.backupPath)
    await copyFile(job.path, tempPath)
    // копия наследует «только для чтения», а в неё ещё писать теги
    if (copy) await chmod(tempPath, (await stat(tempPath)).mode | 0o200)
    const file = File.createFromPath(tempPath, type || mimeFor(job.path))
    try {
      applyPatch(file, job)
      file.save()
    } finally {
      file.dispose()
    }
    await flushToDisk(tempPath)
    if (moved && !copy) await placeNew(tempPath, dest)
    else if (!moved && (await stat(job.path)).nlink > 1) await overwriteKeepingLinks(tempPath, written)
    else await replaceOriginal(tempPath, written)
    if (recase) {
      try {
        await rename(job.path, dest)
      } catch {
        return { path: job.path, ok: false, code: 'locked', error: 'Теги записаны, имя не изменено' }
      }
    }
    if (moved && !copy && !(await removeWithRetry(job.path))) {
      // старый файл не удаляется — убираем новый, чтобы не остался дубликат
      if (await removeWithRetry(dest)) return { path: job.path, ok: false, code: 'locked', error: 'Файл занят другой программой' }
      return { path: job.path, savedPath: dest, ok: false, code: 'locked', error: 'Новый файл записан, исходный не удалён' }
    }
    return dest !== job.path ? { path: job.path, savedPath: dest, ok: true } : { path: job.path, ok: true }
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    // Windows отвечает EPERM и на «только для чтения», и на занятый файл: различаем по атрибуту
    if ((error as NodeJS.ErrnoException).code === 'EPERM' && (await stat(job.path).then((info) => (info.mode & 0o200) === 0, () => false))) {
      return { path: job.path, ok: false, code: 'readonly', error: 'Нет прав на запись' }
    }
    return resultFromError(job.path, error)
  }
}

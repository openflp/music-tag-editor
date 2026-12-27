// Защиты, которые раньше не проверял ни один тест: лимиты, проверки входных данных, экспорт.
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))

import { MAX_COVER_BYTES, MAX_FILES_CAP, REPOSITORY_URL, emptyTags } from '../shared/types'
import { buildM3u } from '../shared/export-lists'
import { expandOperators } from '../shared/filename'
import { readTracks } from '../electron/services/library'
import { readTrack, writeTrack } from '../electron/services/tag-io'
import { assertPathList, assertRepositoryUrl, assertStringPath, assertWriteJobs } from '../electron/services/validate'
import { exportZip } from '../electron/services/zip-export'

const temps: string[] = []
async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'mte-guard-'))
  temps.push(dir)
  return dir
}
async function fixture(name: string): Promise<string> {
  const path = join(await folder(), name)
  await copyFile(resolve('tests/fixtures', name), path)
  return path
}
afterAll(async () => {
  for (const dir of temps) await rm(dir, { recursive: true, force: true })
})

/** Распаковка по центральному каталогу: имя → содержимое. */
function unzip(zip: Buffer): Record<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  let at = zip.readUInt32LE(end + 16)
  const files: Record<string, Buffer> = {}
  for (let index = 0; index < zip.readUInt16LE(end + 10); index += 1) {
    const method = zip.readUInt16LE(at + 10)
    const size = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const data = zip.subarray(start, start + size)
    files[name] = method === 8 ? inflateRawSync(data) : Buffer.from(data)
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return files
}

describe('запись и чтение тегов', () => {
  it.each(['mp3.mp3', 'sample.flac', 'sample.m4a'])('текст песни сохраняется: %s', async (name) => {
    const path = await fixture(name)
    expect((await writeTrack({ path, patch: { lyrics: 'первая строка\nвторая' } })).ok).toBe(true)
    expect(readTrack(path).tags.lyrics).toBe('первая строка\nвторая')
  })

  it('обложка больше лимита не читается в приложение', async () => {
    const path = await fixture('mp3.mp3')
    const big = Buffer.alloc(MAX_COVER_BYTES + 1)
    big.set([0xff, 0xd8, 0xff, 0xe0])
    const written = await writeTrack({ path, patch: {}, cover: { mime: 'image/jpeg', bytes: big.length, dataBase64: big.toString('base64'), key: 'big' } })
    expect(written.ok).toBe(true)
    expect(readTrack(path).cover).toBeNull()
  })
})

describe('проверка данных от окна', () => {
  it('отклоняет слишком длинный список путей и заданий', () => {
    expect(() => assertPathList(['/a', '/b', '/c'], 2)).toThrow()
    expect(assertPathList(['/a', '/b'], 2)).toEqual(['/a', '/b'])
    expect(() => assertWriteJobs(new Array(MAX_FILES_CAP + 1).fill(null))).toThrow(String(MAX_FILES_CAP))
  })

  it('отклоняет путь с нулевым байтом', () => {
    expect(() => assertStringPath('/music/a.mp3\0.txt')).toThrow()
  })

  it('открывает только ссылку на репозиторий', () => {
    expect(assertRepositoryUrl(REPOSITORY_URL)).toBe(REPOSITORY_URL)
    expect(() => assertRepositoryUrl('https://example.com')).toThrow()
  })
})

describe('обход папок', () => {
  it('останавливается на глубине 32', async () => {
    const root = await folder()
    let dir = root
    for (let depth = 1; depth <= 33; depth += 1) {
      dir = join(dir, 'd')
      await mkdir(dir)
      if (depth >= 32) await copyFile(resolve('tests/fixtures/mp3.mp3'), join(dir, `${depth}.mp3`))
    }
    const tracks = await readTracks([root], undefined, { lite: true })
    expect(tracks.map((track) => track.path.split(/[\\/]/).pop())).toEqual(['32.mp3'])
  })
})

describe('выгрузка', () => {
  const row = { path: '/m/a.mp3', title: 'one\r\ntwo', artist: '', album: '', albumArtist: '', genre: '', year: '', trackNumber: '' }

  it('перевод строки в теге не добавляет строк в плейлист', () => {
    expect(buildM3u([row], () => 'a.mp3')).toBe('#EXTM3U\n#EXTINF:-1,one two\na.mp3\n')
  })

  it('в архиве лежит само содержимое файлов', async () => {
    const dir = await folder()
    const wav = Buffer.from('звук '.repeat(100))
    await writeFile(join(dir, 'a.mp3'), 'mp3-bytes')
    await writeFile(join(dir, 'b.wav'), wav)
    const target = join(dir, 'out.zip')
    await exportZip(target, [{ ...row, path: join(dir, 'a.mp3') }, { ...row, path: join(dir, 'b.wav') }], { folders: false, images: false, playlist: false })
    const files = unzip(await readFile(target))
    expect(files['a.mp3']?.toString()).toBe('mp3-bytes')
    expect(files['b.wav']?.equals(wav)).toBe(true)
  })

  it('неудачный экспорт не оставляет .part', async () => {
    const dir = await folder()
    await writeFile(join(dir, 'a.mp3'), 'x')
    const target = join(dir, 'taken.zip')
    // на месте архива папка: переименовать временный файл в неё нельзя
    await mkdir(target)
    await expect(exportZip(target, [{ ...row, path: join(dir, 'a.mp3') }], { folders: false, images: false, playlist: false })).rejects.toThrow()
    expect((await readdir(dir)).sort()).toEqual(['a.mp3', 'taken.zip'])
  })
})

describe('пользовательские операторы', () => {
  it('ссылка по кругу обрывается на первом повторе', () => {
    expect(expandOperators('%a%', emptyTags(), '/m/a.mp3', undefined, { a: 'x%b%', b: 'y%a%' })).toBe('xy%a%')
  })
})

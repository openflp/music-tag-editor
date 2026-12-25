// Цепочки записи 7.3–7.5: все форматы, цепочка имён, сбой посреди пакета, пауза и отмена.
import { copyFile, lstat, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readTrack, writeTrack } from '../electron/services/tag-io'
import { runJobs } from '../electron/services/run-jobs'
import { createWriteControl } from '../electron/services/write-control'
import type { WriteJob, WriteResult } from '../shared/types'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'mte-chain-'))
  dirs.push(dir)
  return dir
}

async function copyOf(dir: string, fixture: string, name: string): Promise<string> {
  const path = join(dir, name)
  await copyFile(resolve('tests/fixtures', fixture), path)
  return path
}

async function run(jobs: WriteJob[], gate?: () => Promise<boolean>): Promise<WriteResult[]> {
  const results: WriteResult[] = []
  await runJobs(jobs, () => undefined, (result) => results.push(result), undefined, gate)
  return results
}

const title = (path: string) => readTrack(path).tags.title
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

describe('все форматы', () => {
  const fixtures = ['mp3.mp3', 'sample.flac', 'sample.m4a', 'sine.ogg', 'wav.wav', 'silence.opus', 'silence.aiff', 'silence.wma', 'silence.aac']

  it.each(fixtures)('%s: кириллица и обложка читаются обратно', async (fixture) => {
    const dir = await folder()
    // wav.wav в наборе повреждён нарочно, поэтому для WAV берётся пустой файл с верным заголовком
    const path = join(dir, fixture)
    if (fixture === 'wav.wav') {
      const wav = Buffer.alloc(60)
      wav.write('RIFF', 0)
      wav.writeUInt32LE(52, 4)
      wav.write('WAVEfmt ', 8)
      wav.writeUInt32LE(16, 16)
      wav.writeUInt16LE(1, 20)
      wav.writeUInt16LE(1, 22)
      wav.writeUInt32LE(8000, 24)
      wav.writeUInt32LE(16000, 28)
      wav.writeUInt16LE(2, 32)
      wav.writeUInt16LE(16, 34)
      wav.write('data', 36)
      wav.writeUInt32LE(16, 40)
      await writeFile(path, wav)
    } else await copyFile(resolve('tests/fixtures', fixture), path)

    const patch = { title: 'Ночь 🎵', artist: 'Артист; Второй', album: 'Альбом', year: 2026, trackNumber: 3 }
    const result = await writeTrack({ path, patch, cover: { mime: 'image/png', bytes: 70, dataBase64: PNG } })

    expect(result).toEqual({ path, ok: true })
    const after = readTrack(path)
    expect(after.error).toBeUndefined()
    expect(after.tags).toMatchObject(patch)
    expect(after.cover?.dataBase64).toBe(PNG)
    expect(await readdir(dir)).toEqual([fixture])
  })
})

describe('цепочки записи', () => {
  it('A → B → C: сначала освобождается занятое имя', async () => {
    const dir = await folder()
    const a = await copyOf(dir, 'mp3.mp3', 'a.mp3')
    const b = await copyOf(dir, 'mp3.mp3', 'b.mp3')
    const c = join(dir, 'c.mp3')
    const results = await run([{ path: a, targetPath: b, patch: { title: 'бывший a' } }, { path: b, targetPath: c, patch: { title: 'бывший b' } }])
    expect(results.every((item) => item.ok)).toBe(true)
    expect((await readdir(dir)).sort()).toEqual(['b.mp3', 'c.mp3'])
    expect([title(b), title(c)]).toEqual(['бывший a', 'бывший b'])
  })

  it('сбой посреди пакета не мешает остальным и не оставляет временных файлов', async () => {
    const dir = await folder()
    const first = await copyOf(dir, 'mp3.mp3', '1.mp3')
    const broken = join(dir, '2.flac')
    await writeFile(broken, 'это не flac')
    const last = await copyOf(dir, 'mp3.mp3', '3.mp3')
    const results = await run([first, broken, last].map((path) => ({ path, patch: { title: 'T' } })))
    expect(results.map((item) => item.ok)).toEqual([true, false, true])
    expect((await readdir(dir)).sort()).toEqual(['1.mp3', '2.flac', '3.mp3'])
  })

  it('отмена после первого файла оставляет остальные нетронутыми', async () => {
    const dir = await folder()
    const paths = [await copyOf(dir, 'mp3.mp3', '1.mp3'), await copyOf(dir, 'mp3.mp3', '2.mp3')]
    const before = title(paths[1]!)
    const control = createWriteControl()
    const results: WriteResult[] = []
    await runJobs(paths.map((path) => ({ path, patch: { title: 'новое' } })), () => undefined, (result) => {
      results.push(result)
      control.set('stop')
    }, undefined, () => control.gate(() => undefined))
    expect(results.map((item) => item.code ?? 'ok')).toEqual(['ok', 'cancelled'])
    expect(title(paths[1]!)).toBe(before)
  })

  it('пауза держит следующий файл, продолжение дописывает', async () => {
    const dir = await folder()
    const paths = [await copyOf(dir, 'mp3.mp3', '1.mp3'), await copyOf(dir, 'mp3.mp3', '2.mp3')]
    const before = title(paths[1]!)
    const control = createWriteControl()
    let paused: () => void = () => undefined
    const reached = new Promise<void>((done) => (paused = done))
    const done = runJobs(paths.map((path) => ({ path, patch: { title: 'новое' } })), () => undefined, () => control.set('pause'), undefined, () => control.gate(() => paused()))
    await reached
    expect(title(paths[1]!)).toBe(before)
    control.set('run')
    await done
    expect(title(paths[1]!)).toBe('новое')
  })

  it.skipIf(process.platform === 'win32')('символическая ссылка остаётся ссылкой, теги идут в цель', async () => {
    const dir = await folder()
    const target = await copyOf(dir, 'mp3.mp3', 'target.mp3')
    const path = join(dir, 'link.mp3')
    await symlink(target, path)
    expect((await writeTrack({ path, patch: { title: 'через ссылку' } })).ok).toBe(true)
    expect((await lstat(path)).isSymbolicLink()).toBe(true)
    expect(title(target)).toBe('через ссылку')
  })
})

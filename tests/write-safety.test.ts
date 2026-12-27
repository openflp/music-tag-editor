import { chmod, link, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { afterEach, describe, expect, it } from 'vitest'
import { writeTrack, readTrack, replaceOriginal, placeNew } from '../electron/services/tag-io'
import { createQueue, runWriteSession, WriterNotStarted, type WriterChild } from '../electron/services/write-session'
import { runJobs } from '../electron/services/run-jobs'
import { resolveTarget } from '../shared/filename'
import { buildJobs, settleDraft, type PlanState } from '../shared/plan'
import { APPLY_FIELDS, emptyTags } from '../shared/types'

const { File, Picture, PictureType, ByteVector } = createRequire(import.meta.url)('node-taglib-sharp') as typeof import('node-taglib-sharp')
const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function wav(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'music-tag-'))
  dirs.push(dir)
  const file = Buffer.alloc(60)
  file.write('RIFF', 0)
  file.writeUInt32LE(52, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(1, 22)
  file.writeUInt32LE(8000, 24)
  file.writeUInt32LE(16000, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(16, 40)
  const path = join(dir, 'song.wav')
  await writeFile(path, file)
  return path
}

describe('запись тегов', () => {
  it('сохраняет копию файла «только для чтения», не трогая оригинал', async () => {
    const path = await wav()
    const target = join(dirname(path), 'copy.wav')
    await chmod(path, 0o444)
    try {
      const result = await writeTrack({ path, targetPath: target, patch: { title: 'Копия' } }, { copy: true })
      expect(result.ok).toBe(true)
      expect(readTrack(target).tags.title).toBe('Копия')
      expect(readTrack(path).tags.title).toBe('')
      expect((await stat(path)).mode & 0o200).toBe(0)
    } finally {
      // в Windows файл «только для чтения» не удалится вместе с папкой
      await chmod(path, 0o644)
    }
  })

  it('пишет дробный темп целым', async () => {
    const path = await wav()
    expect((await writeTrack({ path, patch: {}, rhythm: { bpm: 127.5, initialKey: 'Am' } })).ok).toBe(true)
    expect((await writeTrack({ path, patch: { beatsPerMinute: '127,4' } })).ok).toBe(true)
    expect(readTrack(path).tech.bpm).toBe(127)
  })

  it('не теряет значения и картинки', async () => {
    const path = await wav()
    const bytes = ByteVector.fromByteArray(Buffer.from([137, 80, 78, 71, 1]))
    const file = File.createFromPath(path)
    file.tag.performers = ['A', 'B']
    file.tag.pictures = [PictureType.FrontCover, PictureType.BackCover].map((type) => Picture.fromFullData(bytes, type, 'image/png', ''))
    file.save()
    file.dispose()
    expect(readTrack(path).tags.artist).toBe('A; B')
    await writeTrack({ path, patch: { artist: 'A; C' }, cover: { mime: 'image/png', bytes: 3, dataBase64: 'AQID' } })
    const after = File.createFromPath(path)
    expect(after.tag.performers).toEqual(['A', 'C'])
    expect(after.tag.pictures).toHaveLength(2)
    after.dispose()
  })

  it('копия не трогает исходный файл', async () => {
    const path = await wav()
    const target = `${path}.copy.wav`
    expect((await writeTrack({ path, targetPath: target, patch: { title: 'copy' } }, { copy: true })).ok).toBe(true)
    expect(readTrack(path).tags.title).toBe('')
    expect(readTrack(target).tags.title).toBe('copy')
  })
})

describe('план после записи', () => {
  const state = (done: string[]): PlanState => ({
    applyAll: Object.fromEntries(APPLY_FIELDS.map((field) => [field, false])) as PlanState['applyAll'],
    applyValues: emptyTags(),
    applyCover: false,
    sharedCover: null,
    fileName: { mask: 'new %filename%', directory: '', platform: 'linux', all: true, fixed: { '/m/new song.mp3': '5' }, done }
  })
  const track = { path: '/m/new song.mp3', original: emptyTags(), draft: emptyTags(), originalCover: null, draftCover: null }

  it('не переименовывает повторно', () => {
    expect(buildJobs([track], state([track.path]))).toEqual([])
  })

  it('сохраняет правку, сделанную во время записи', () => {
    const sent = { ...emptyTags(), title: 'a', album: 'x' }
    const next = settleDraft({ ...sent, title: 'later' }, sent, { title: 'A', album: 'X' })
    expect([next.title, next.album]).toEqual(['later', 'X'])
  })
})

describe('сессия записи', () => {
  function fake(script: (send: (message: unknown) => void, exit: () => void) => void): WriterChild {
    let send: (message: never) => void = () => undefined
    let exit: (code: number) => void = () => undefined
    return {
      on: (_event, listener) => (send = listener as typeof send),
      once: (_event, listener) => (exit = listener),
      postMessage: () => script((message) => send(message as never), () => exit(1)),
      kill: () => undefined
    }
  }
  const jobs = [{ path: 'a', patch: {} }, { path: 'b', patch: {} }]

  it('после падения на середине не повторяет пакет', async () => {
    const results = await runWriteSession(fake((send, exit) => {
      send({ type: 'progress', current: 1, total: 2, path: 'a' })
      send({ type: 'result', result: { path: 'a', ok: true } })
      exit()
    }), jobs, () => undefined)
    expect(results.map((item) => item.ok)).toEqual([true, false])
  })

  it('отличает процесс, который не начал работу', async () => {
    await expect(runWriteSession(fake((_send, exit) => exit()), jobs, () => undefined)).rejects.toBeInstanceOf(WriterNotStarted)
  })

  it('выполняет записи по очереди', async () => {
    const queue = createQueue()
    const order: number[] = []
    void queue.run(() => new Promise<void>((resolve) => setTimeout(() => { order.push(1); resolve() }, 20)))
    void queue.run(async () => { order.push(2) })
    await queue.idle()
    expect(order).toEqual([1, 2])
  })
})

describe('замена файла', () => {
  const busy = () => Object.assign(new Error('busy'), { code: 'EBUSY' })

  it('повторяет rename, пока файл занят', async () => {
    let calls = 0
    await replaceOriginal('t', 'a', async () => { if (++calls < 3) throw busy() }, [0, 0, 0])
    expect(calls).toBe(3)
  })

  it('не переносит оригинал, если файл так и не освободился', async () => {
    const moves: string[] = []
    await expect(replaceOriginal('t', 'a', async (from) => { moves.push(String(from)); throw busy() }, [0, 0])).rejects.toThrow('busy')
    expect(moves).toEqual(['t', 't', 't'])
  })
})

describe('имена файлов', () => {
  it('меняет местами два имени', async () => {
    const a = await wav()
    const b = join(dirname(a), 'other.wav')
    await writeFile(b, await (await import('node:fs/promises')).readFile(a))
    const results: boolean[] = []
    await runJobs([{ path: a, targetPath: b, patch: { title: 'from a' } }, { path: b, targetPath: a, patch: { title: 'from b' } }], () => undefined, (result) => results.push(result.ok))
    expect(results).toEqual([true, true])
    expect([readTrack(a).tags.title, readTrack(b).tags.title]).toEqual(['from b', 'from a'])
    expect(await readdir(dirname(a))).toHaveLength(2)
  })

  it('меняет только регистр и принимает очень длинное имя', async () => {
    expect(resolveTarget('/m/a.wav', emptyTags(), { mask: 'A', directory: '', platform: 'win32' })).toBe('/m/A.wav')
    const path = await wav()
    const long = join(dirname(path), `${'x'.repeat(250)}.wav`)
    expect((await writeTrack({ path, targetPath: long, patch: {} })).ok).toBe(true)
    expect(await readdir(dirname(path))).toEqual([basename(long)])
  })

  it('не перезаписывает появившийся файл, в том числе без жёстких ссылок', async () => {
    const path = await wav()
    const other = `${path}.other`
    await writeFile(other, 'keep')
    await expect(placeNew(path, other)).rejects.toThrow('уже есть')
    await expect(placeNew(path, other, async () => { throw Object.assign(new Error(), { code: 'ENOTSUP' }) })).rejects.toThrow('уже есть')
    expect((await stat(other)).size).toBe(4)
  })

  it('сохраняет жёсткие ссылки', async () => {
    const path = await wav()
    const twin = `${path}.twin.wav`
    await link(path, twin)
    expect((await writeTrack({ path, patch: { title: 'both' } })).ok).toBe(true)
    expect(readTrack(twin).tags.title).toBe('both')
    expect(await readdir(dirname(path))).toHaveLength(2)
  })

  it('одно неверное задание не отменяет остальные', async () => {
    const { assertWriteJobs } = await import('../electron/services/validate')
    const { jobs, rejected } = assertWriteJobs([{ path: '/a.wav', patch: { year: 99999 } }, { path: '/b.wav', patch: {} }])
    expect([jobs.length, rejected.length]).toEqual([1, 1])
  })
})

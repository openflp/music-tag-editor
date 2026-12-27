import { afterEach, describe, expect, it } from 'vitest'
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readTrack, writeTrack } from '../electron/services/tag-io'

// ASF Data Object GUID в порядке байт файла
const DATA_GUID = Buffer.from('3626b2758e66cf11a6d900aa0062ce6c', 'hex')

/** Объект с аудиопакетами: обходим объекты верхнего уровня по их размерам. */
function audioData(file: Buffer): Buffer {
  for (let offset = 0; offset + 24 <= file.length; ) {
    const size = Number(file.readBigUInt64LE(offset + 16))
    if (size < 24) break
    if (file.subarray(offset, offset + 16).equals(DATA_GUID)) return file.subarray(offset, offset + size)
    offset += size
  }
  throw new Error('ASF data object not found')
}

let dir = ''
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('WMA: запись тегов не меняет аудио', () => {
  it('небольшая правка, рост и уменьшение заголовка', async () => {
    dir = await mkdtemp(join(tmpdir(), 'mte-asf-'))
    const path = join(dir, 'a.wma')
    await copyFile(resolve('tests/fixtures/silence.wma'), path)
    const before = Buffer.from(audioData(await readFile(path)))

    for (const [title, lyrics] of [['x', ''], ['рост', 'строка\n'.repeat(2000)], ['y', '']]) {
      expect(await writeTrack({ path, patch: { title, lyrics } })).toEqual({ path, ok: true })
      expect(audioData(await readFile(path)).equals(before)).toBe(true)
      expect(readTrack(path).tags.title).toBe(title)
    }
  })
})

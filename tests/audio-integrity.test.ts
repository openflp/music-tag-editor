import { afterEach, describe, expect, it } from 'vitest'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readTrack, writeTrack } from '../electron/services/tag-io'

// WMA проверяется отдельно в asf-audio.test.ts.

/** Тело блока RIFF (WAV, длины LE) или IFF (AIFF, длины BE). */
function chunk(file: Buffer, id: string, bigEndian: boolean): Buffer {
  for (let at = 12; at + 8 <= file.length; ) {
    const size = bigEndian ? file.readUInt32BE(at + 4) : file.readUInt32LE(at + 4)
    if (file.toString('latin1', at, at + 4) === id) return file.subarray(at + 8, at + 8 + size)
    at += 8 + size + (size % 2)
  }
  throw new Error(`${id} chunk not found`)
}

/** Всё после блоков метаданных FLAC. */
function flacFrames(file: Buffer): Buffer {
  let at = file.indexOf('fLaC') + 4
  for (let last = false; !last; at += 4 + file.readUIntBE(at + 1, 3)) last = (file[at] & 0x80) !== 0
  return file.subarray(at)
}

/** Атом MP4 верхнего или вложенного уровня. */
function atom(file: Buffer, path: string[]): { start: number; body: Buffer } {
  let from = 0
  let to = file.length
  for (const name of path) {
    let at = from
    while (at + 8 <= to && file.toString('latin1', at + 4, at + 8) !== name) {
      const size = file.readUInt32BE(at)
      if (size < 8) break
      at += size
    }
    if (file.toString('latin1', at + 4, at + 8) !== name) throw new Error(`${name} atom not found`)
    to = at + file.readUInt32BE(at)
    from = at + 8
  }
  return { start: from, body: file.subarray(from, to) }
}

/** mdat и смещения фрагментов относительно его начала: плеер находит звук именно по ним. */
function m4aAudio(file: Buffer): Buffer {
  const data = atom(file, ['mdat'])
  const table = atom(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stco']).body
  const offsets = Array.from({ length: table.readUInt32BE(4) }, (_, i) => table.readUInt32BE(8 + i * 4) - data.start)
  return Buffer.concat([Buffer.from(offsets.join(',')), data.body])
}

/** Пакеты Ogg без заголовочных: номера и CRC страниц при записи тегов меняются, пакеты — нет. */
function oggAudio(file: Buffer, headerPackets: number): Buffer {
  const packets: Buffer[] = []
  let parts: Buffer[] = []
  for (let at = 0; at + 27 <= file.length; ) {
    const table = file.subarray(at + 27, at + 27 + file[at + 26])
    let body = at + 27 + table.length
    for (const length of table) {
      parts.push(file.subarray(body, body + length))
      body += length
      if (length < 255) {
        packets.push(Buffer.concat(parts))
        parts = []
      }
    }
    at = body
  }
  return Buffer.concat(packets.slice(headerPackets))
}

/** Для MP3 и AAC теги дописываются вокруг потока, поэтому исходные байты должны остаться целиком. */
const stream = (original: Buffer) => (file: Buffer) => {
  const at = file.indexOf(original)
  return at < 0 ? Buffer.alloc(0) : file.subarray(at, at + original.length)
}

function pcmWav(): Buffer {
  const data = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 37) % 251))
  const head = Buffer.from('524946460000000057415645666d74201000000001000100401f0000803e0000020010006461746100000000', 'hex')
  head.writeUInt32LE(36 + data.length, 4)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

const FORMATS: [string, (original: Buffer) => (file: Buffer) => Buffer][] = [
  ['mp3.mp3', stream],
  ['silence.aac', stream],
  ['sample.flac', () => flacFrames],
  ['sample.m4a', () => m4aAudio],
  ['sine.ogg', () => (file) => oggAudio(file, 3)],
  ['silence.opus', () => (file) => oggAudio(file, 2)],
  ['silence.aiff', () => (file) => chunk(file, 'SSND', true)],
  ['wav.wav', () => (file) => chunk(file, 'data', false)]
]

const COVER = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

let dir = ''
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('запись тегов не меняет аудио', () => {
  it.each(FORMATS)('%s: правка, рост и уменьшение тегов', async (fixture, reader) => {
    dir = await mkdtemp(join(tmpdir(), 'mte-audio-'))
    const path = join(dir, fixture)
    // wav.wav в наборе повреждён нарочно, поэтому WAV создаётся здесь
    if (fixture === 'wav.wav') await writeFile(path, pcmWav())
    else await copyFile(resolve('tests/fixtures', fixture), path)

    const original = await readFile(path)
    const audio = reader(original)
    const before = Buffer.from(audio(original))
    expect(before.length).toBeGreaterThan(0)

    const steps = [
      { patch: { title: 'x' } },
      { patch: { title: 'рост', lyrics: 'строка\n'.repeat(3000) }, cover: { mime: 'image/png', bytes: 70, dataBase64: COVER } },
      { patch: { title: 'y', lyrics: '' }, cover: null }
    ]
    for (const step of steps) {
      expect(await writeTrack({ path, ...step })).toEqual({ path, ok: true })
      expect(audio(await readFile(path)).equals(before)).toBe(true)
      expect(readTrack(path).tags.title).toBe(step.patch.title)
    }
  })
})

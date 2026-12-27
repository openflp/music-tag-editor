// WAV: исполнитель в RIFF INFO лежит в IART.
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readTrack, writeTrack } from '../electron/services/tag-io'

let dir = ''
afterEach(() => rm(dir, { recursive: true, force: true }))

const chunk = (id: string, body: Buffer) => {
  const head = Buffer.alloc(8)
  head.write(id, 0)
  head.writeUInt32LE(body.length, 4)
  return Buffer.concat([head, body, Buffer.alloc(body.length % 2)])
}

async function wav(): Promise<string> {
  dir = await mkdtemp(join(tmpdir(), 'mte-wav-'))
  const format = Buffer.alloc(16)
  format.writeUInt16LE(1, 0)
  format.writeUInt16LE(1, 2)
  format.writeUInt32LE(8000, 4)
  format.writeUInt32LE(16000, 8)
  format.writeUInt16LE(2, 12)
  format.writeUInt16LE(16, 14)
  const info = Buffer.concat([Buffer.from('INFO'), chunk('IART', Buffer.from('Old\0')), chunk('INAM', Buffer.from('Song\0'))])
  const body = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', format), chunk('LIST', info), chunk('data', Buffer.alloc(64))])
  const path = join(dir, 'a.wav')
  await writeFile(path, chunk('RIFF', body))
  return path
}

const tags = (path: string) => {
  const { title, artist, albumArtist } = readTrack(path).tags
  return { title, artist, albumArtist }
}
const iart = async (path: string) => {
  const bytes = await readFile(path)
  const at = bytes.indexOf('IART')
  return at < 0 ? '' : bytes.subarray(at + 8, at + 8 + bytes.readUInt32LE(at + 4)).toString().replace(/\0+$/, '')
}

describe('WAV: исполнитель', () => {
  it('читается из IART без нулевого символа', async () => {
    expect(tags(await wav())).toEqual({ title: 'Song', artist: 'Old', albumArtist: '' })
  })

  it('пишется в IART, исполнитель альбома хранится отдельно', async () => {
    const path = await wav()
    expect((await writeTrack({ path, patch: { album: 'X' } })).ok).toBe(true)
    expect(tags(path)).toEqual({ title: 'Song', artist: 'Old', albumArtist: '' })
    await writeTrack({ path, patch: { artist: 'New' } })
    await writeTrack({ path, patch: { albumArtist: 'Band' } })
    expect(tags(path)).toEqual({ title: 'Song', artist: 'New', albumArtist: 'Band' })
    expect(await iart(path)).toBe('New')
    await writeTrack({ path, patch: { artist: '' } })
    expect(tags(path)).toEqual({ title: 'Song', artist: '', albumArtist: 'Band' })
  })
})

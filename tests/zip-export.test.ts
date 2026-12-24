import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportZip, zipNames } from '../electron/services/zip-export'

describe('zip export', () => {
  it('keeps folders from the common parent or flattens, without name clashes', () => {
    const paths = ['/m/lib/A/1.mp3', '/m/lib/B/1.mp3']
    expect(zipNames(paths, true)).toEqual(['lib/A/1.mp3', 'lib/B/1.mp3'])
    expect(zipNames(paths, false)).toEqual(['1.mp3', '1 (2).mp3'])
    expect(zipNames(['C:\\x\\1.mp3', 'D:\\y\\1.mp3'], true)).toEqual(['C/x/1.mp3', 'D/y/1.mp3'])
  })

  it('writes a readable archive with images and a playlist', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zip-'))
    mkdirSync(join(dir, 'Альбом'))
    const track = join(dir, 'Альбом', 'трек.mp3')
    writeFileSync(track, 'audio')
    writeFileSync(join(dir, 'Альбом', 'cover.jpg'), 'image')
    const row = { path: track, title: 'T', artist: 'A', album: '', albumArtist: '', genre: '', year: '', trackNumber: '' }
    const target = join(dir, 'out.zip')
    const result = await exportZip(target, [row, { ...row, path: join(dir, 'нет.mp3') }], { folders: true, images: true, playlist: true })
    expect(result).toEqual({ files: 1, failed: 1 })
    const bytes = readFileSync(target)
    for (const name of ['Альбом/трек.mp3', 'Альбом/cover.jpg', 'playlist.m3u8']) expect(bytes.includes(Buffer.from(name, 'utf8'))).toBe(true)
    expect(bytes.subarray(0, 2).toString()).toBe('PK')
  })
})

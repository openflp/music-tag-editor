import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renameEntry } from '../electron/services/rename'

describe('переименование из боковой панели', () => {
  it('не перезаписывает занятое имя и не выпускает из папки', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mte-'))
    await writeFile(join(dir, 'a.mp3'), 'a')
    await writeFile(join(dir, 'b.mp3'), 'b')
    expect((await renameEntry(join(dir, 'a.mp3'), 'b.mp3', 'track')).ok).toBe(false)
    expect((await renameEntry(join(dir, 'a.mp3'), '../c.mp3', 'track')).ok).toBe(false)
    expect((await renameEntry(join(dir, 'a.mp3'), 'c.txt', 'track')).ok).toBe(false)
    expect(await readFile(join(dir, 'b.mp3'), 'utf8')).toBe('b')
    expect(await renameEntry(join(dir, 'a.mp3'), 'c.mp3', 'track')).toEqual({ ok: true, path: join(dir, 'c.mp3') })
  })
})

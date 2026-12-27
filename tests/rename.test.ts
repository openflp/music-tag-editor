import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renameEntry } from '../electron/services/rename'

describe('переименование из боковой панели', () => {
  it('не перезаписывает занятое имя и не выпускает из папки', async () => {
    // своя внешняя папка: по ней видно, что файл не вышел наружу, и чужие остатки в /tmp не мешают
    const root = await mkdtemp(join(tmpdir(), 'mte-'))
    const dir = join(root, 'music')
    await mkdir(dir)
    await writeFile(join(dir, 'a.mp3'), 'a')
    await writeFile(join(dir, 'b.mp3'), 'b')
    expect((await renameEntry(join(dir, 'a.mp3'), 'b.mp3', 'track')).ok).toBe(false)
    expect((await renameEntry(join(dir, 'a.mp3'), '../c.mp3', 'track')).ok).toBe(false)
    expect((await renameEntry(join(dir, 'a.mp3'), 'c.txt', 'track')).ok).toBe(false)
    expect(await readFile(join(dir, 'b.mp3'), 'utf8')).toBe('b')
    expect(await readdir(root)).toEqual(['music'])
    expect(await renameEntry(join(dir, 'a.mp3'), 'c.mp3', 'track')).toEqual({ ok: true, path: join(dir, 'c.mp3') })
    await rm(root, { recursive: true, force: true })
  })
})

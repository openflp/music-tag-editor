// Этап 7: P29, P30 — выгрузка.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { zipNames } from '../electron/services/zip-export'
import { saveFolderCovers } from '../electron/services/export-files'

describe('P29: имена в ZIP без пути с именем пользователя', () => {
  it('открытые папки из разных дисков: каждая со своим именем', () => {
    const paths = ['C:\\Users\\ivan\\Music\\A\\1.mp3', 'D:\\Sets\\Live\\2.mp3']
    expect(zipNames(paths, true, ['c:\\users\\ivan\\music', 'D:\\Sets\\Live'])).toEqual(['Music/A/1.mp3', 'Live/2.mp3'])
  })
  it('отдельные файлы: профиль пользователя отрезается', () => {
    expect(zipNames(['/home/ivan/Music/1.mp3', '/home/ivan/Downloads/2.mp3'], true)).toEqual(['Music/1.mp3', 'Downloads/2.mp3'])
  })
})

describe('P30: почему папка пропущена', () => {
  it('различает «уже есть», «нет обложки» и ошибку', async () => {
    const root = mkdtempSync(join(tmpdir(), 'covers-'))
    const dirs = ['new', 'has', 'none', 'bad'].map((name) => {
      mkdirSync(join(root, name))
      return join(root, name, 't.mp3')
    })
    writeFileSync(join(root, 'has', 'cover.jpg'), 'old')
    const result = await saveFolderCovers(dirs, (path) => {
      if (path.includes('bad')) throw new Error('read')
      return path.includes('none') ? null : ({ mime: 'image/jpeg', dataBase64: 'eA==' } as never)
    })
    expect(result).toEqual({ saved: 1, skipped: 3, exists: 1, noCover: 1, failed: 1 })
  })
})

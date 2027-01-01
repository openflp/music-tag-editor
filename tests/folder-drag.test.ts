import { describe, expect, it } from 'vitest'
import { filesIn } from '../src/renderer/src/features/editor/lib/folders'

const key = (path: string): string => path.replace(/\\/g, '/').toLowerCase()
const folders = ['C:\\Music']
const paths = ['C:\\Music\\a.mp3', 'C:\\Music\\Sub\\b.mp3', 'C:\\Music2\\c.mp3']

describe('filesIn: что уносит перетаскивание папки', () => {
  it('берёт файлы папки и подпапок, но не соседней с похожим именем', () => {
    expect(filesIn(paths, 'c:/music', folders, key)).toEqual(paths.slice(0, 2))
  })

  it('для пустой папки ничего не отдаёт', () => {
    expect(filesIn(paths, 'c:/music/empty', folders, key)).toEqual([])
  })

  it('для рабочей области берёт файлы вне открытых папок', () => {
    expect(filesIn(paths, '', folders, key)).toEqual([paths[2]])
  })
})

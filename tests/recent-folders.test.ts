import { describe, expect, it } from 'vitest'
import { folderTitle, isFolderDrop, pushRecent, removeRecent, setRecentPinned, type RecentFolder } from '../src/renderer/src/features/editor/lib/recent-folders'

const folder = (path: string): RecentFolder => ({ path, name: folderTitle(path) })

describe('recent folders', () => {
  it('ставит последнюю папку первой и оставляет пять', () => {
    let list: RecentFolder[] = []
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) list = pushRecent(list, `D:\\Music\\${name}`)
    expect(list.map((item) => item.name)).toEqual(['f', 'e', 'd', 'c', 'b'])
  })

  it('повторно открытая папка поднимается наверх без дубля', () => {
    const list = pushRecent([folder('D:\\Music\\a'), folder('D:\\Music\\b')], 'd:/music/a')
    expect(list.map((item) => item.name)).toEqual(['a', 'b'])
    expect(list[0]?.path).toBe('d:/music/a')
  })

  it('пустое значение не меняет список', () => {
    const list = [folder('D:\\Music\\a')]
    expect(pushRecent(list, '   ')).toEqual(list)
  })

  it('закреплённая папка остаётся, когда недавних больше пяти', () => {
    const pinned = setRecentPinned([folder('D:\\Music\\a'), folder('D:\\Music\\b')], 'D:\\Music\\a', true)
    let list = pinned
    for (const name of ['c', 'd', 'e', 'f', 'g']) list = pushRecent(list, `D:\\Music\\${name}`)
    expect(list.map((item) => item.name)).toEqual(['a', 'g', 'f', 'e', 'd', 'c'])
    expect(list[0]?.pinned).toBe(true)
    expect(list.slice(1).every((item) => !item.pinned)).toBe(true)
  })

  it('повторное открытие сохраняет закрепление и поднимает папку среди закреплённых', () => {
    const list = setRecentPinned(
      [folder('D:\\Music\\a'), folder('D:\\Music\\b'), folder('D:\\Music\\c')],
      'D:\\Music\\b',
      true
    )
    const again = pushRecent(list, 'd:/music/b')
    expect(again.map((item) => item.name)).toEqual(['b', 'a', 'c'])
    expect(again[0]?.pinned).toBe(true)
    expect(again[0]?.path).toBe('d:/music/b')
  })

  it('открепление возвращает папку в начало недавних', () => {
    const pinned = setRecentPinned([folder('D:\\Music\\a'), folder('D:\\Music\\b')], 'D:\\Music\\b', true)
    const list = setRecentPinned(pinned, 'D:\\Music\\b', false)
    expect(list.map((item) => item.name)).toEqual(['a', 'b'])
    expect(list.every((item) => !item.pinned)).toBe(true)
  })

  it('убирает папку из списка', () => {
    const list = removeRecent([folder('D:\\Music\\a'), folder('D:\\Music\\b')], 'D:\\Music\\a')
    expect(list.map((item) => item.name)).toEqual(['b'])
  })

  it('отличает папку от аудиофайла', () => {
    expect(isFolderDrop('D:\\Music\\Rock')).toBe(true)
    expect(isFolderDrop('D:\\Music\\Rock.Live')).toBe(true)
    expect(isFolderDrop('D:\\Music\\song.mp3')).toBe(false)
    expect(isFolderDrop('D:\\Music\\song.FLAC')).toBe(false)
  })
})

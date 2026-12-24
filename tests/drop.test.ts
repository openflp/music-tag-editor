import { describe, expect, it } from 'vitest'
import { fileKind, textDropField } from '../src/renderer/src/features/editor/lib/drop'

describe('fileKind', () => {
  it('различает аудио, папку, картинку и текст', () => {
    expect(fileKind('song.mp3', false)).toBe('audio')
    expect(fileKind('Album', true)).toBe('folder')
    expect(fileKind('cover.PNG', false)).toBe('image')
    expect(fileKind('note.txt', false)).toBe('text')
    expect(fileKind('notes.md', false)).toBe('other')
    expect(fileKind('pack.JSON', false)).toBe('pack')
  })

  it('верхняя половина окна — комментарий, нижняя — текст песни', () => {
    expect(textDropField()).toBe('comment')
    expect(textDropField(100, 600)).toBe('comment')
    expect(textDropField(300, 600)).toBe('lyrics')
    expect(textDropField(599, 600)).toBe('lyrics')
  })
})

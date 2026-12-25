// P6: история отмены переживает смену вида при нескольких папках.
import { describe, expect, it } from 'vitest'

Object.assign(globalThis, { window: { addEventListener: () => undefined, matchMedia: () => ({ matches: false }) } })
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')

const track = (path: string) =>
  ({ path, format: 'mp3', error: null, original: { album: '' }, draft: { album: '' }, originalCover: null, draftCover: null, tech: {}, detailed: true }) as never

const albums = () => useEditor.getState().tracks.map((item) => item.draft.album)
const pick = (path: string) => useEditor.setState({ selected: [path], anchor: path, focus: path })

describe('история при смене вида', () => {
  it('шаги обеих папок отменяются в списке и раскладываются обратно в дереве', () => {
    useEditor.setState({ tracks: [track('/m/a/1.mp3'), track('/m/b/2.mp3')], folders: ['/m/a', '/m/b'], selected: ['/m/a/1.mp3'], anchor: '/m/a/1.mp3', focus: '/m/a/1.mp3', grouped: true, active: '/m/a' })
    useEditor.getState().setField('album', 'A')
    pick('/m/b/2.mp3')
    useEditor.getState().setField('album', 'B')

    useEditor.getState().setGrouped(false)
    expect(useEditor.getState().undo).toHaveLength(2)
    useEditor.getState().undoOnce()
    expect(albums()).toEqual(['A', ''])

    useEditor.getState().setGrouped(true)
    pick('/m/a/1.mp3')
    expect(useEditor.getState().undo).toHaveLength(1)
    useEditor.getState().undoOnce()
    expect(albums()).toEqual(['', ''])
    pick('/m/b/2.mp3')
    expect(useEditor.getState().undo).toHaveLength(0)
  })

  it('значение «ко всем», запечённое при переключении, тоже отменяется', () => {
    useEditor.setState({ tracks: [track('/m/a/1.mp3'), track('/m/a/2.mp3'), track('/m/b/3.mp3')], folders: ['/m/a', '/m/b'], selected: ['/m/a/1.mp3'], anchor: '/m/a/1.mp3', focus: '/m/a/1.mp3', grouped: true, active: '/m/a', parked: {}, undo: [], redo: [] })
    useEditor.getState().setApply('album', true)
    useEditor.getState().setField('album', 'X')
    useEditor.getState().setGrouped(false)
    expect(albums()).toEqual(['X', 'X', ''])
    while (useEditor.getState().undo.length) useEditor.getState().undoOnce()
    expect(albums()).toEqual(['', '', ''])
  })
})

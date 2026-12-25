// Темп и тональность записываются по выбору: по одному или вместе.
import { describe, expect, it } from 'vitest'
import { emptyTags } from '../shared/types'

Object.assign(globalThis, { window: { addEventListener: () => undefined, matchMedia: () => ({ matches: false }) } })
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')

const load = () => {
  const tags = { ...emptyTags(), beatsPerMinute: '100', initialKey: 'Am' }
  useEditor.setState({ tracks: [{ path: '/m/x.mp3', original: tags, draft: { ...tags }, originalCover: null, draftCover: null, tech: {} } as never], selected: ['/m/x.mp3'], folders: [], grouped: false, undo: [], redo: [], parked: {} })
}
const track = () => useEditor.getState().tracks[0]!

describe('запись темпа и тональности по выбору', () => {
  it('темп не трогает тональность', () => {
    load()
    useEditor.getState().rhythmSaved('/m/x.mp3', { bpm: 128 })
    expect(track().original.beatsPerMinute).toBe('128')
    expect(track().original.initialKey).toBe('Am')
  })
  it('тональность не трогает темп', () => {
    load()
    useEditor.getState().rhythmSaved('/m/x.mp3', { initialKey: 'Cm' })
    expect(track().original.beatsPerMinute).toBe('100')
    expect(track().original.initialKey).toBe('Cm')
  })
  it('P26: отмена прежнего шага не возвращает старый темп', () => {
    load()
    useEditor.getState().setField('title', 'Mine')
    useEditor.getState().rhythmSaved('/m/x.mp3', { bpm: 128 })
    useEditor.getState().undoOnce()
    expect(track().draft.beatsPerMinute).toBe('128')
  })
})

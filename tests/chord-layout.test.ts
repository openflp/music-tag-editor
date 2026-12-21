import { chordFromEvent } from '../src/renderer/src/features/settings/prefs'

const press = (key: string, code: string) =>
  ({ key, code, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }) as KeyboardEvent

describe('сочетания не зависят от раскладки', () => {
  it.each([
    ['б', 'Comma', 'Ctrl+,'],
    [',', 'Comma', 'Ctrl+,'],
    ['ы', 'KeyS', 'Ctrl+S'],
    ['х', 'BracketLeft', 'Ctrl+['],
    ['.', 'Slash', 'Ctrl+/']
  ])('%s на клавише %s даёт %s', (key, code, chord) => {
    expect(chordFromEvent(press(key, code))).toBe(chord)
  })
})

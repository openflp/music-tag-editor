// Этап 6: запись темпа и тональности.
import { describe, expect, it } from 'vitest'
import { rhythmPartSupported } from '../shared/extra-tags'

describe('запись темпа и тональности по форматам', () => {
  it('в WMA пишется только темп', () => {
    expect((['bpm', 'key', 'camelot', 'all'] as const).map((part) => rhythmPartSupported('/m/a.WMA', part))).toEqual([true, false, false, false])
  })
  it('в MP3 пишется всё', () => {
    expect((['bpm', 'key', 'camelot', 'all'] as const).every((part) => rhythmPartSupported('/m/a.mp3', part))).toBe(true)
  })
})

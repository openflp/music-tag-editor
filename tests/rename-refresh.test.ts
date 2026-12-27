// Переименование во время фонового обновления: устаревшее чтение не должно перетирать новое имя.
import { describe, expect, it, vi } from 'vitest'
import { emptyTags } from '../shared/types'

vi.mock('../src/renderer/src/components/ui/toast', () => ({ toast: { add: () => 'id', close: () => undefined } }))

const snap = (path: string) => ({ path, format: '.mp3', tags: emptyTags(), cover: null, tech: {} })
let end: (id: string) => void = () => undefined
let batch: (tracks: unknown[]) => void = () => undefined
let answer: (tracks: unknown[]) => void = () => undefined
Object.assign(globalThis, {
  localStorage: { getItem: () => null, setItem: () => undefined },
  window: {
    addEventListener: () => undefined,
    matchMedia: () => ({ matches: false }),
    musicTagEditor: {
      platform: 'linux',
      readTags: async (_paths: string[], options: { id: string; stream?: boolean }) => {
        if (options.stream) return (batch([snap('/music/a.mp3')]), end(options.id), [])
        return new Promise((resolve) => (answer = resolve))
      },
      takeTruncated: async () => false,
      onTrackBatch: (listener: typeof batch) => ((batch = listener), () => undefined),
      onTrackEnd: (listener: typeof end) => ((end = listener), () => undefined),
      renamePath: async () => ({ ok: true, path: '/music/new.mp3' }),
      missingPaths: async () => []
    }
  }
})
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')

describe('переименование во время фонового обновления', () => {
  it('устаревшее чтение отбрасывается', async () => {
    await useEditor.getState().addPaths(['/music'])
    const refresh = useEditor.getState().refreshSource(['/music'], true)
    await new Promise((resolve) => setTimeout(resolve, 20))
    await useEditor.getState().renamePath('track', '/music/a.mp3', 'new.mp3')
    answer([snap('/music/a.mp3')])
    await refresh
    expect(useEditor.getState().tracks.map((track) => [track.path, Boolean(track.missing)])).toEqual([['/music/new.mp3', false]])
  })
})

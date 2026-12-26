// Чтение, обрезанное лимитом в main, должно показывать уведомление и при добавлении файлов.
import { describe, expect, it, vi } from 'vitest'
import { emptyTags } from '../shared/types'

const added = vi.hoisted(() => [] as { type?: string }[])
vi.mock('../src/renderer/src/components/ui/toast', () => ({
  toast: { add: (item: { type?: string }) => (added.push(item), 'id'), close: () => undefined }
}))

let end: (id: string) => void = () => undefined
let batch: (tracks: unknown[]) => void = () => undefined
const track = { path: '/music/a.mp3', format: '.mp3', tags: emptyTags(), cover: null, tech: {} }
Object.assign(globalThis, {
  localStorage: { getItem: () => null, setItem: () => undefined },
  window: {
    addEventListener: () => undefined,
    matchMedia: () => ({ matches: false }),
    musicTagEditor: {
      platform: 'linux',
      readTags: async (_paths: string[], options: { id: string }) => (batch([track]), end(options.id), []),
      takeTruncated: async () => true,
      onTrackBatch: (listener: typeof batch) => ((batch = listener), () => undefined),
      onTrackEnd: (listener: typeof end) => ((end = listener), () => undefined)
    }
  }
})
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')

describe('лимит списка при добавлении', () => {
  it('показывает уведомление, если main обрезал чтение', async () => {
    await useEditor.getState().addPaths(['/music'])
    expect(added.filter((item) => item.type === 'error')).toHaveLength(1)
  })
})

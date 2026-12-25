// Этап 3: P34, P16, P17 — чтение и список.
import { describe, expect, it } from 'vitest'
import { emptyTags } from '../shared/types'

const disk = { gone: new Set<string>(), broken: new Set<string>(), listed: [] as string[], cut: false }
const snap = (path: string) => ({
  path,
  format: 'mp3',
  tags: disk.gone.has(path) || disk.broken.has(path) ? emptyTags() : { ...emptyTags(), title: 'T' },
  cover: null,
  tech: {},
  ...(disk.gone.has(path) ? { error: 'Файл не найден' } : disk.broken.has(path) ? { error: 'Нет доступа к файлу' } : {})
})
const ends: ((id: string) => void)[] = []
const recent = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => recent.get(k) ?? null, setItem: (k: string, v: string) => void recent.set(k, v) },
  window: {
    addEventListener: () => undefined,
    matchMedia: () => ({ matches: false }),
    musicTagEditor: {
      platform: 'linux',
      readTags: async (paths: string[], options?: { stream?: boolean; id?: string }) => {
        if (options?.stream) ends.forEach((end) => end(options.id!))
        return paths[0] === '/m' ? disk.listed.map(snap) : paths.map(snap)
      },
      takeTruncated: async () => disk.cut,
      missingPaths: async (paths: string[]) => paths.filter((path) => disk.gone.has(path)),
      openFolder: async () => ['/bad'],
      onTrackBatch: () => () => undefined,
      // конец потока приходит сразу: иначе загрузка ждёт его по таймауту 4 секунды
      onTrackEnd: (end: (id: string) => void) => {
        ends.push(end)
        return () => undefined
      }
    }
  }
})
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')
const { toVm } = await import('../src/renderer/src/features/editor/model/helpers')

const load = (paths: string[], folders: string[] = []) => {
  disk.gone.clear()
  disk.broken.clear()
  disk.cut = false
  useEditor.setState({ tracks: paths.map((path) => toVm(snap(path) as never)), folders, removed: [], selected: [], loading: false, saving: false })
}
const state = () => useEditor.getState()

describe('P34: «Обновить» не стирает недоступный файл', () => {
  it('удалённый отдельный файл зачёркивается с прежними тегами и правками, потом возвращается', async () => {
    load(['/x/a.mp3'])
    useEditor.setState({ tracks: state().tracks.map((t) => ({ ...t, draft: { ...t.draft, artist: 'Q' } })) })
    disk.gone.add('/x/a.mp3')
    await state().refresh()
    expect(state().tracks[0]!.missing).toBe(true)
    expect(state().tracks[0]!.original.title).toBe('T')
    disk.gone.clear()
    await state().refresh()
    expect(Boolean(state().tracks[0]!.missing)).toBe(false)
    expect(state().tracks[0]!.draft.artist).toBe('Q')
  })
  it('временный сбой чтения в папке не заменяет теги пустыми', async () => {
    load(['/m/a.mp3'], ['/m'])
    disk.listed = ['/m/a.mp3']
    disk.broken.add('/m/a.mp3')
    await state().refreshSource()
    expect(state().tracks[0]!.original.title).toBe('T')
  })
})

describe('P16: обрезанное чтение', () => {
  it('файлы за лимитом не зачёркиваются, удалённые зачёркиваются', async () => {
    load(['/m/a.mp3', '/m/b.mp3', '/m/c.mp3'], ['/m'])
    disk.listed = ['/m/a.mp3']
    disk.cut = true
    disk.gone.add('/m/c.mp3')
    await state().refreshSource()
    expect(state().tracks.map((t) => Boolean(t.missing))).toEqual([false, false, true])
  })
})

describe('P17: неудачная папка не попадает в «Недавние»', () => {
  it('отсутствующая папка', async () => {
    load([])
    disk.gone.add('/bad')
    const { getRecentFolders } = await import('../src/renderer/src/features/editor/lib/recent-folders')
    const reading = state().openFolder()
    await reading
    expect(getRecentFolders().length).toBe(0)
  })
})

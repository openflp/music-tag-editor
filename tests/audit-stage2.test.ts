// P22 и P33: отмена не должна повторять переименование и возвращать значения, изменённые снаружи.
import { describe, expect, it } from 'vitest'
import { emptyTags, type TrackTags } from '../shared/types'

const disk: { tags: Partial<TrackTags> } = { tags: {} }
const snapshot = (path: string) => ({ path, format: 'mp3', tags: { ...emptyTags(), ...disk.tags }, cover: null, tech: {} })
Object.assign(globalThis, {
  window: {
    addEventListener: () => undefined,
    matchMedia: () => ({ matches: false }),
    musicTagEditor: {
      platform: 'linux',
      readTags: async (paths: string[]) => paths.map(snapshot),
      writeTags: async (jobs: { path: string; targetPath?: string }[]) => jobs.map((job) => ({ path: job.path, ok: true, ...(job.targetPath ? { savedPath: job.targetPath } : {}) })),
      onProgress: () => () => undefined,
      pushHistory: async () => ({})
    }
  }
})
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')
const { emptyBulk } = await import('../src/renderer/src/features/editor/model/helpers')

const load = (path: string, tags: Partial<TrackTags> = {}) => {
  const value = { ...emptyTags(), title: 'T', artist: 'A', album: 'B', ...tags }
  disk.tags = value
  useEditor.setState({ ...emptyBulk(), tracks: [{ path, format: 'mp3', original: value, draft: { ...value }, originalCover: null, draftCover: null, tech: {}, detailed: true } as never], selected: [path], anchor: path, focus: path, folders: [], grouped: false, parked: {}, saving: false, loading: false })
}
const state = () => useEditor.getState()
const path = () => state().tracks[0]!.path
const save = async () => {
  await state().saveAll()
}

describe('P22: переименование не повторяется после отмены', () => {
  for (const [mask, directory, expected] of [['new %filename%', '', '/m/new x.mp3'], ['', '%artist%/%album%', '/m/A/B/x.mp3']] as const) {
    it(`«Сбросить» → Ctrl+Z: ${mask || directory}`, async () => {
      load('/m/x.mp3')
      if (mask) state().setFileMask(mask)
      else state().setFileDir(directory)
      await save()
      expect(path()).toBe(expected)
      state().requestReset('all')
      if (state().resetAsk) state().confirmReset()
      state().undoOnce()
      await save()
      expect(path()).toBe(expected)
    })
  }
  it('Ctrl+Z → Ctrl+Y после записи', async () => {
    load('/m/x.mp3')
    state().setFileMask('new %filename%')
    await save()
    state().undoOnce()
    state().redoOnce()
    await save()
    expect(path()).toBe('/m/new x.mp3')
  })
  it('шаг, сделанный до записи с тем же шаблоном, тоже помнит переименование', async () => {
    load('/m/x.mp3')
    state().setFileMask('new %filename%')
    state().setField('genre', 'rock')
    await save()
    state().undoOnce()
    await save()
    expect(path()).toBe('/m/new x.mp3')
  })
  it('новый шаблон применяется к уже переименованному файлу', async () => {
    load('/m/x.mp3')
    state().setFileMask('new %filename%')
    await save()
    state().setFileMask('%title%')
    await save()
    expect(path()).toBe('/m/T.mp3')
  })
})

describe('P33: отмена после «Обновить»', () => {
  it('не возвращает значение, изменённое другой программой', async () => {
    load('/m/x.mp3', { genre: 'old' })
    state().setField('title', 'Mine')
    disk.tags = { ...disk.tags, genre: 'outside' }
    await state().refresh()
    state().undoOnce()
    expect(state().tracks[0]!.draft.genre).toBe('outside')
    expect(state().tracks[0]!.draft.title).toBe('T')
    state().redoOnce()
    expect(state().tracks[0]!.draft.title).toBe('Mine')
    expect(state().tracks[0]!.draft.genre).toBe('outside')
  })
  it('отмена после обычной записи по-прежнему возвращает прежнее значение', async () => {
    load('/m/x.mp3')
    state().setField('title', 'Mine')
    await save()
    state().undoOnce()
    expect(state().tracks[0]!.draft.title).toBe('T')
  })
})

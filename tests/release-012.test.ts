// Перед 0.1.2: папка по ссылке, отмена замены обложки после записи, лимит списка.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_APP_SETTINGS, emptyTags } from '../shared/types'
import { readTracks } from '../electron/services/library'

let limit = 0
let onBatch: (tracks: unknown[]) => void = () => undefined
let onEnd: (id: string) => void = () => undefined
const covers = new Map<string, string>()
const written: unknown[] = []
const image = (key: string) => ({ mime: 'image/png', bytes: 3, key, dataBase64: key })

Object.assign(globalThis, {
  requestAnimationFrame: (done: () => void) => setTimeout(done, 0),
  localStorage: { getItem: () => null, setItem: () => undefined },
  window: {
    addEventListener: () => undefined,
    matchMedia: () => ({ matches: false }),
    musicTagEditor: {
      platform: process.platform,
      getAppSettings: async () => ({ settings: { ...DEFAULT_APP_SETTINGS, maxFiles: limit } }),
      readTags: async (paths: string[], options?: { stream?: boolean; id?: string; all?: boolean }) => {
        const tracks = await readTracks(paths, undefined, { lite: true, limit: options?.all ? 0 : limit })
        if (!options?.stream) return tracks
        onBatch(tracks)
        onEnd(options.id!)
        return []
      },
      takeTruncated: async () => false,
      missingPaths: async () => [],
      cancelRead: () => undefined,
      onTrackBatch: (listener: typeof onBatch) => {
        onBatch = listener
        return () => undefined
      },
      onTrackEnd: (listener: typeof onEnd) => {
        onEnd = listener
        return () => undefined
      },
      readCovers: async (paths: string[]) => paths.map((path) => ({ path, cover: covers.has(path) ? image(covers.get(path)!) : null })),
      onProgress: () => () => undefined,
      pushHistory: async () => ({}),
      writeTags: async (jobs: { path: string; cover?: { dataBase64: string } | null }[]) =>
        jobs.map((job) => {
          written.push(job)
          if (job.cover === null) covers.delete(job.path)
          else if (job.cover) covers.set(job.path, job.cover.dataBase64)
          return { path: job.path, ok: true }
        })
    }
  }
})

const { useEditor } = await import('../src/renderer/src/features/editor/model/store')
const { toVm } = await import('../src/renderer/src/features/editor/model/helpers')
const state = () => useEditor.getState()

const temps: string[] = []
function folder(...names: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'mte-012-'))
  temps.push(root)
  mkdirSync(join(root, 'real'))
  for (const name of names) copyFileSync(resolve('tests/fixtures/sample.m4a'), join(root, 'real', name))
  // junction не требует прав администратора в Windows, на других системах это обычная ссылка
  symlinkSync(join(root, 'real'), join(root, 'link'), 'junction')
  return root
}
afterAll(() => temps.forEach((root) => rmSync(root, { recursive: true, force: true })))
beforeEach(() => {
  state().clear()
  useEditor.setState({ removed: [] })
  limit = 0
})

describe('папка, открытая через ссылку', () => {
  it('остаётся в списке папок, удалённый файл зачёркивается', async () => {
    const root = folder('a.m4a', 'b.m4a')
    const link = join(root, 'link')
    await state().addPaths([link])
    expect(state().folders).toEqual([link])
    expect(state().tracks.map((track) => track.path).sort()).toEqual([join(link, 'a.m4a'), join(link, 'b.m4a')])
    unlinkSync(join(root, 'real', 'b.m4a'))
    await state().refreshSource()
    expect(state().tracks.find((track) => track.path === join(link, 'b.m4a'))?.missing).toBe(true)
  })

  it('не добавляет те же файлы второй раз по настоящему пути', async () => {
    const root = folder('a.m4a')
    await state().addPaths([join(root, 'link')])
    await state().addPaths([join(root, 'real')])
    expect(state().tracks).toHaveLength(1)
    const both = await readTracks([join(root, 'real'), join(root, 'link')])
    expect(both).toHaveLength(1)
  })
})

describe('лимит файлов относится ко всему списку', () => {
  it('второе добавление не выводит список за лимит, обновление работает и после его снижения', async () => {
    const first = join(folder('a.m4a', 'b.m4a'), 'real')
    const second = join(folder('c.m4a', 'd.m4a'), 'real')
    limit = 3
    await state().addPaths([first])
    await state().addPaths([second])
    expect(state().tracks).toHaveLength(3)
    await state().refreshSource()
    expect(state().tracks).toHaveLength(3)
    limit = 1
    useEditor.setState({ folders: [] })
    await state().refresh()
    expect(state().tracks.every((track) => !track.error && !track.missing)).toBe(true)
  })
})

describe('отмена после записи возвращает обложку', () => {
  it.each([['удаление', null], ['замена', image('NEW')]])('%s', async (name, next) => {
    // у каждого случая своя обложка, чтобы второй не брал её из кэша первого
    const key = `OLD-${name}`
    const path = `/covers/${name}.mp3`
    covers.set(path, key)
    const lazy = { mime: 'image/png', bytes: 3, key, dataBase64: '', lazy: true, src: path }
    useEditor.setState({ tracks: [toVm({ path, format: '.mp3', tags: emptyTags(), cover: lazy, tech: {} } as never)], selected: [path] })
    state().setCover(next)
    await state().saveAll()
    state().undoOnce()
    written.length = 0
    await state().saveAll()
    expect(written).toHaveLength(1)
    expect(covers.get(path)).toBe(key)
  })
})

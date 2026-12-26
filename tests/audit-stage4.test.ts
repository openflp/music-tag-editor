// Этап 4: P31, P32, P20, P21 — команды и форма.
import { describe, expect, it } from 'vitest'
import { emptyTags, type TrackTags } from '../shared/types'
import { buildJob } from '../shared/plan'

const page = { settings: false }
Object.assign(globalThis, {
  document: {
    documentElement: {}, querySelector: (query: string) => (page.settings && query.includes('settings-window') ? {} : null) },
  localStorage: { getItem: () => null, setItem: () => undefined },
  window: {
    addEventListener: () => undefined,
    dispatchEvent: () => true,
    matchMedia: () => ({ matches: false }),
    musicTagEditor: { platform: 'linux' }
  }
})
const { useEditor } = await import('../src/renderer/src/features/editor/model/store')
const { toVm, planState } = await import('../src/renderer/src/features/editor/model/helpers')
const { runMenuCommand, commandAllowed } = await import('../src/renderer/src/features/editor/lib/use-bindings')
const { textWarningLimit } = await import('../shared/types')

const track = (path: string, tags: Partial<TrackTags> = {}) => toVm({ path, format: path.slice(path.lastIndexOf('.')), tags: { ...emptyTags(), ...tags }, cover: null, tech: {} } as never)

describe('P31: настройки открыты — список не меняется', () => {
  it('Delete из меню не убирает файл', () => {
    page.settings = true
    useEditor.setState({ tracks: [track('/m/a.mp3')], selected: ['/m/a.mp3'], saving: false, loading: false })
    runMenuCommand('remove')
    expect(useEditor.getState().tracks.length).toBe(1)
    page.settings = false
  })
  it('вид окна и выход остаются, команды списка закрыты', () => {
    page.settings = true
    expect([commandAllowed('zoomIn'), commandAllowed('quit'), commandAllowed('open'), commandAllowed('palette'), commandAllowed('undo')]).toEqual([true, true, false, false, false])
    page.settings = false
  })
})

describe('P32: во время записи', () => {
  it('команды списка недоступны', () => {
    useEditor.setState({ saving: true })
    expect([commandAllowed('open'), commandAllowed('tab:main'), commandAllowed('zoomIn')]).toEqual([false, false, true])
    useEditor.setState({ saving: false })
  })
})

describe('P20: длинное значение', () => {
  it('предел 4000, для текста песни — отдельный', () => {
    expect([textWarningLimit('comment'), textWarningLimit('lyrics')]).toEqual([4000, 100000])
  })
})

describe('P21: поле, которого нет в формате', () => {
  it('не попадает в задание, а для других форматов пишется', () => {
    const tracks = [track('/m/a.aiff'), track('/m/b.mp3')].map((item) => ({ ...item, draft: { ...item.draft, titleSort: 'x' } }))
    useEditor.setState({ tracks, selected: [] })
    const state = planState(useEditor.getState())
    expect(buildJob(tracks[0]!, state)).toBe(null)
    expect(buildJob(tracks[1]!, state)!.patch.titleSort).toBe('x')
  })
})

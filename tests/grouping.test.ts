export {}
// Хранилище читает window.musicTagEditor (платформа для ключей путей): в node-окружении окна нет.
Object.assign(globalThis, { window: { addEventListener: () => undefined, matchMedia: () => ({ matches: false }) } })
const { dirtyCount, editorPlan, useEditor } = await import('../src/renderer/src/features/editor/model/store')
const { setSideView } = await import('../src/renderer/src/features/editor/lib/side-view')

const track = (path: string, album = '') =>
  ({
    path,
    format: 'mp3',
    error: null,
    original: { album },
    draft: { album },
    originalCover: null,
    draftCover: null,
    tech: {},
    detailed: true
  }) as never

describe('режимы дерево и список', () => {
  it('в списке все файлы — одна группа, в дереве — своя группа у каждой папки', () => {
    const tracks = [track('/m/a/1.mp3'), track('/m/a/2.mp3'), track('/m/b/3.mp3')]
    useEditor.setState({ tracks, folders: ['/m/a', '/m/b'], selected: ['/m/a/1.mp3'], anchor: '/m/a/1.mp3', focus: '/m/a/1.mp3', grouped: true, active: '/m/a' })
    expect(editorPlan(useEditor.getState())).toBeTruthy()

    useEditor.getState().setGrouped(false)
    const list = useEditor.getState()
    expect(list.grouped).toBe(false)
    expect(list.active).toBe('')
    // «ко всем» теперь касается всех трёх файлов
    expect(dirtyCount({ ...list, applyAll: { ...list.applyAll, album: true }, applyValues: { ...list.applyValues, album: 'X' } })).toBe(3)

    useEditor.getState().setGrouped(true)
    const tree = useEditor.getState()
    expect(tree.active).toBe('/m/a')
    expect(dirtyCount({ ...tree, applyAll: { ...tree.applyAll, album: true }, applyValues: { ...tree.applyValues, album: 'X' } })).toBe(2)
  })

  it('правки «ко всем» не теряются при смене вида: уходят в черновики', () => {
    const tracks = [track('/m/a/1.mp3'), track('/m/b/3.mp3')]
    const base = useEditor.getState()
    useEditor.setState({
      tracks,
      folders: ['/m/a', '/m/b'],
      selected: ['/m/a/1.mp3'],
      anchor: '/m/a/1.mp3',
      focus: '/m/a/1.mp3',
      grouped: true,
      active: '/m/a',
      applyAll: { ...base.applyAll, album: true },
      applyValues: { ...base.applyValues, album: 'Новое' }
    })
    useEditor.getState().setGrouped(false)
    const after = useEditor.getState()
    expect(after.tracks.map((item) => item.draft.album)).toEqual(['Новое', ''])
    expect(after.applyAll.album).toBe(false)
    setSideView('tree')
  })
})

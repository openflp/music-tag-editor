export {}
// Хранилище читает window.musicTagEditor (платформа для ключей путей): в node-окружении окна нет.
Object.assign(globalThis, { window: { addEventListener: () => undefined, matchMedia: () => ({ matches: false }) } })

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

const { useEditor } = await import('../src/renderer/src/features/editor/model/store')

describe('Ctrl+A при открытых папках', () => {
  it('выделяет все файлы всех папок, включая свёрнутые; Ctrl+щелчок убирает только один', () => {
    const paths = ['/m/a/1.mp3', '/m/a/2.mp3', '/m/b/3.mp3']
    useEditor.setState({ tracks: paths.map((path) => track(path)), listOrder: paths, folders: ['/m/a', '/m/b'], closed: ['/m/b'], selected: [paths[0]!], anchor: paths[0]!, focus: paths[0]!, grouped: true, active: '/m/a' })
    useEditor.getState().selectAll()
    expect(useEditor.getState().selected).toEqual(paths)
    expect(useEditor.getState().closed).toEqual([])
    useEditor.getState().select(paths[2]!, 'toggle')
    expect(useEditor.getState().selected).toEqual(paths.slice(0, 2))
  })
})

// Свёрнутые и вложенные папки (docs/sidebar-audit.md, пункты 1–3).
export {}
Object.assign(globalThis, { window: { addEventListener: () => undefined, matchMedia: () => ({ matches: false }) } })
const { useEditor, dirtyTreeDirs } = await import('../src/renderer/src/features/editor/model/store')

const track = (path: string, album = '') =>
  ({ path, format: 'mp3', error: null, original: { album: '' }, draft: { album }, originalCover: null, draftCover: null, tech: {}, detailed: true }) as never

const setup = (selected: string[], focus = selected[0]!) =>
  useEditor.setState({ tracks: [track('/r/a/1.mp3'), track('/r/b/c/2.mp3', 'X')], folders: ['/r'], closed: [], grouped: true, active: '/r', selected, anchor: focus, focus })

describe('свёрнутые и вложенные папки', () => {
  it('сворачивание убирает скрытые файлы из выделения', () => {
    setup(['/r/a/1.mp3', '/r/b/c/2.mp3'], '/r/b/c/2.mp3')
    useEditor.getState().toggleFolder('/r/b')
    expect(useEditor.getState().selected).toEqual(['/r/a/1.mp3'])
    expect(useEditor.getState().focus).toBe('/r/a/1.mp3')
  })

  it('если всё выделение скрыто, остаётся один текущий файл и focus не прыгает', () => {
    setup(['/r/a/1.mp3', '/r/b/c/2.mp3'], '/r/b/c/2.mp3')
    useEditor.setState({ closed: ['/r/a'] })
    useEditor.getState().toggleFolder('/r/b')
    expect(useEditor.getState().selected).toEqual(['/r/b/c/2.mp3'])
    expect(useEditor.getState().focus).toBe('/r/b/c/2.mp3')
  })

  it('отметка изменений есть у всех папок-предков', () => {
    setup(['/r/a/1.mp3'])
    expect([...dirtyTreeDirs(useEditor.getState())].sort()).toEqual(['/r', '/r/b', '/r/b/c'])
  })

  it('закрытие корня забывает свёрнутые подпапки', () => {
    setup(['/r/a/1.mp3'])
    useEditor.setState({ closed: ['/r/b', '/r/b/c'], closeFolderAsk: '/r' })
    useEditor.getState().confirmCloseFolder()
    expect(useEditor.getState().closed).toEqual([])
  })
})

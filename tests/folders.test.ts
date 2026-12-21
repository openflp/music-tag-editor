import { WORKSPACE, addRoot, buildRows, groupOf, hiddenBy, pathPrefix } from '../src/renderer/src/features/editor/lib/folders'

const key = (path: string) => path.replaceAll('\\', '/').toLowerCase()
const tracks = ['/m/Rock/01.mp3', '/m/Rock/Live/03.mp3', '/m/Jazz/a.mp3', '/x/demo.flac'].map((path) => ({ path }))
const folders = ['/m/Rock', '/m/Jazz']
const names = (closed: string[]) =>
  buildRows(tracks, folders, closed, key, 'Workspace').map((row) => `${row.depth}:${row.kind === 'folder' ? row.name : row.track.path.split('/').pop()}`)

describe('folders', () => {
  it('отличает папку от соседней с похожим именем', () => {
    expect(groupOf('/m/Rock/01.mp3', folders, key)).toBe('/m/rock')
    expect(groupOf('/m/Rockabilly/01.mp3', folders, key)).toBe(WORKSPACE)
  })

  it('не пересекает корни', () => {
    expect(addRoot(folders, '/m/Rock/Live', key)).toBe(folders)
    expect(addRoot(folders, '/m', key)).toEqual(['/m'])
  })

  it('строит дерево: подпапки, файлы, рабочая область в конце', () => {
    expect(names([])).toEqual(['0:Rock', '1:Live', '2:03.mp3', '1:01.mp3', '0:Jazz', '1:a.mp3', '0:Workspace', '1:demo.flac'])
    expect(names(['/m/rock'])).toEqual(['0:Rock', '0:Jazz', '1:a.mp3', '0:Workspace', '1:demo.flac'])
    expect(hiddenBy('/m/Rock/Live/03.mp3', ['/m/rock'], folders, key)).toBe(true)
  })

  it('склеивает цепочку папок с единственной подпапкой в одну строку', () => {
    const deep = [{ path: '/m/123/resources/models/samples/audio.mp3' }]
    const rows = buildRows(deep, ['/m/123'], [], key, 'Workspace')
    expect(rows.map((row) => `${row.depth}:${row.kind === 'folder' ? row.name : 'file'}`)).toEqual(['0:123', '1:resources/models/samples', '2:file'])
    const chain = rows[1]!
    if (chain.kind !== 'folder') throw new Error('folder expected')
    expect(chain.segments.map((part) => part.path)).toEqual(['/m/123/resources', '/m/123/resources/models', '/m/123/resources/models/samples'])
    expect(chain.dir).toBe('/m/123/resources/models/samples')
    expect(chain.count).toBe(1)
  })

  it('обрывает цепочку на папке с файлами, соседней папкой или свёрнутой папкой', () => {
    const mixed = [{ path: '/m/123/a/b/x.mp3' }, { path: '/m/123/a/b/c/d/y.mp3' }, { path: '/m/123/a/z/w.mp3' }]
    const names = (closed: string[]) => buildRows(mixed, ['/m/123'], closed, key, 'W').flatMap((row) => (row.kind === 'folder' ? [`${row.depth}:${row.name}`] : []))
    expect(names([])).toEqual(['0:123', '1:a', '2:b', '3:c/d', '2:z'])
    expect(names(['/m/123/a/b'])).toEqual(['0:123', '1:a', '2:b', '2:z'])
    expect(names(['/m/123/a/b/c'])).toEqual(['0:123', '1:a', '2:b', '3:c', '2:z'])
  })

  it('берёт настоящий путь сегмента из пути файла, не из ключа', () => {
    expect(pathPrefix('C:\\Music\\Rock\\Live\\a.mp3', 3)).toBe('C:\\Music\\Rock')
    expect(pathPrefix('/m/Rock/Live/a.mp3', 3)).toBe('/m/Rock/Live')
    const rows = buildRows([{ path: '/M/Rock/Live/Sets/a.mp3' }], ['/M/Rock'], [], key, 'W')
    const chain = rows[1]!
    if (chain.kind !== 'folder') throw new Error('folder expected')
    expect(chain.segments.map((part) => part.path)).toEqual(['/M/Rock/Live', '/M/Rock/Live/Sets'])
  })
})

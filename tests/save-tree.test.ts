import { describe, expect, it } from 'vitest'
import { saveItems } from '../src/renderer/src/widgets/save-bar/save-tree'

const key = (path: string) => path.replace(/\\/g, '/').toLowerCase()
const files = [{ path: 'C:\\Music\\a.mp3' }, { path: 'C:\\Music\\Album\\b.mp3' }, { path: 'D:\\one.mp3' }]
const tree = { folders: ['C:\\Music'], key, workspace: 'Workspace' }

describe('saveItems', () => {
  it('keeps a flat list without a tree', () => {
    expect(saveItems(files, null).map((item) => [item.kind, item.depth])).toEqual([['file', 0], ['file', 0], ['file', 0]])
  })

  it('groups files by folder and lists every nested path on the folder row', () => {
    const items = saveItems(files, { ...tree, closed: new Set<string>() })
    expect(items.map((item) => (item.kind === 'folder' ? item.name : item.id))).toEqual(['Music', 'Album', files[1]!.path, files[0]!.path, 'Workspace', files[2]!.path])
    expect(items[0]!.kind === 'folder' && items[0]!.paths).toEqual([files[0]!.path, files[1]!.path])
  })

  it('hides the content of a collapsed folder but keeps its paths', () => {
    const items = saveItems(files, { ...tree, closed: new Set(['c:/music']) })
    expect(items.map((item) => item.kind)).toEqual(['folder', 'folder', 'file'])
    expect(items[0]!.kind === 'folder' && items[0]!.paths).toHaveLength(2)
  })
})

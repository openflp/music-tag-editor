// Строки окна записи: плоский список файлов или то же дерево папок, что в боковой панели.
import { buildRows, dirsOf } from '../../features/editor/lib/folders'

export type SaveItem<T> =
  | { kind: 'folder'; id: string; dir: string; name: string; depth: number; open: boolean; paths: string[] }
  | { kind: 'file'; id: string; depth: number; file: T }

export function saveItems<T extends { path: string }>(
  files: readonly T[],
  tree: { folders: readonly string[]; closed: ReadonlySet<string>; key: (path: string) => string; workspace: string; locale?: string } | null
): SaveItem<T>[] {
  if (!tree) return files.map((file) => ({ kind: 'file', id: file.path, depth: 0, file }))
  // Файлы каждой папки (вместе с вложенными и скрытыми сворачиванием): на них действуют кнопки её строки.
  const inside = new Map<string, string[]>()
  for (const file of files) {
    for (const dir of dirsOf(file.path, tree.folders, tree.key)) {
      const list = inside.get(dir)
      if (list) list.push(file.path)
      else inside.set(dir, [file.path])
    }
  }
  return buildRows(files, tree.folders, [...tree.closed], tree.key, tree.workspace, false, tree.locale).map((row) =>
    row.kind === 'folder'
      ? { kind: 'folder', id: row.id, dir: row.dir, name: row.segments.map((part) => part.name).join(' / '), depth: row.depth, open: row.open, paths: inside.get(row.dir) ?? [] }
      : { kind: 'file', id: row.id, depth: row.depth, file: row.track }
  )
}

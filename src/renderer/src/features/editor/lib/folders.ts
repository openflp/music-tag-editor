// Открытые папки и дерево боковой панели. Чистые функции: ключ пути (регистр, разделители) передаёт вызывающий.

/** Ключ рабочей области: одиночные файлы, не входящие ни в одну открытую папку. */
export const WORKSPACE = ''

type Key = (path: string) => string

export function rootKey(path: string, key: Key): string {
  return key(path.trim()).replace(/\/+$/, '') || '/'
}

function under(pathKey: string, dirKey: string): boolean {
  return pathKey.startsWith(dirKey === '/' ? '/' : `${dirKey}/`)
}

// groupOf вызывается на каждый файл по нескольку раз за отрисовку. Массив папок не мутируется.
const rootCache = new WeakMap<readonly string[], { key: Key; dirs: string[] }>()

function rootKeys(folders: readonly string[], key: Key): string[] {
  const cached = rootCache.get(folders)
  if (cached && cached.key === key) return cached.dirs
  const dirs = folders.map((folder) => rootKey(folder, key))
  rootCache.set(folders, { key, dirs })
  return dirs
}

/** Ключ открытой папки, в которой лежит файл, или WORKSPACE. */
export function groupOf(path: string, folders: readonly string[], key: Key): string {
  if (!folders.length) return WORKSPACE
  const own = key(path)
  for (const dir of rootKeys(folders, key)) if (under(own, dir)) return dir
  return WORKSPACE
}

/** Все папки дерева, в которых лежит файл: от корня до ближайшей. Вне открытых папок — рабочая область. */
export function dirsOf(path: string, folders: readonly string[], key: Key): string[] {
  const root = groupOf(path, folders, key)
  if (root === WORKSPACE) return [WORKSPACE]
  const parts = key(path).slice(root === '/' ? 1 : root.length + 1).split('/').filter(Boolean).slice(0, -1)
  const dirs = [root]
  for (const part of parts) dirs.push(`${dirs.at(-1) === '/' ? '' : dirs.at(-1)}/${part}`)
  return dirs
}

/** Лежит ли ключ папки `dir` строго внутри `root`. */
export function insideDir(dir: string, root: string): boolean {
  return root !== WORKSPACE && dir !== root && under(dir, root)
}

/** Корни не пересекаются: вложенная в открытую папка не добавляется, а родительская поглощает вложенные. */
export function addRoot(folders: readonly string[], root: string, key: Key): readonly string[] {
  const next = rootKey(root, key)
  const covered = folders.some((folder) => {
    const dir = rootKey(folder, key)
    return dir === next || under(next, dir)
  })
  if (covered) return folders
  return [...folders.filter((folder) => !under(rootKey(folder, key), next)), root.trim()]
}

/** Скрыт ли файл свёрнутой папкой, подпапкой или рабочей областью. */
export function hiddenBy(path: string, closed: readonly string[], folders: readonly string[], key: Key): boolean {
  if (!closed.length) return false
  const own = key(path)
  return closed.some((dir) => (dir === WORKSPACE ? groupOf(path, folders, key) === WORKSPACE : under(own, dir)))
}

/** Файлы папки вместе с подпапками, в порядке `paths`. Их отдаёт перетаскивание строки папки. */
export function filesIn(paths: readonly string[], dir: string, folders: readonly string[], key: Key): string[] {
  return paths.filter((path) => hiddenBy(path, [dir], folders, key))
}

/** Одна папка внутри строки: ключ (для closed), имя и настоящий путь в файловой системе (пусто у рабочей области). */
export interface FolderSegment {
  dir: string
  name: string
  path: string
}

export type TreeRow<T> =
  | {
      kind: 'folder'
      id: string
      /** Ключ самой глубокой папки строки: её сворачивает шеврон и по ней считается счётчик. */
      dir: string
      /** Настоящий путь самой глубокой папки. */
      path: string
      /** Имена всех папок цепочки через «/». */
      name: string
      /** Папки строки от верхней к нижней. Больше одной — «компактная» цепочка, как в VS Code. */
      segments: FolderSegment[]
      depth: number
      open: boolean
      count: number
      root: boolean
    }
  | { kind: 'track'; id: string; depth: number; track: T }

interface Node<T> {
  dir: string
  name: string
  path: string
  dirs: Map<string, Node<T>>
  files: T[]
  count: number
}

const node = <T>(dir: string, name: string, path = ''): Node<T> => ({ dir, name, path, dirs: new Map(), files: [], count: 0 })

function segments(path: string): string[] {
  return path.split(/[\\/]+/).filter(Boolean)
}

/** Начало пути до `count`-го сегмента включительно, с исходными разделителями и регистром («C:\\a\\b», 2 -> «C:\\a»). */
export function pathPrefix(path: string, count: number): string {
  let seen = 0
  for (const match of path.matchAll(/[^\\/]+/g)) {
    seen += 1
    if (seen === count) return path.slice(0, (match.index ?? 0) + match[0].length)
  }
  return path
}

// Дерево папок зависит только от файлов и открытых папок. Строим его один раз: сворачивание папки лишь
// заново обходит готовые узлы, не разбирая пути всех файлов. Массивы tracks и folders не мутируются.
interface Tree<T> {
  folders: readonly string[]
  key: Key
  locale: string | undefined
  roots: Node<T>[]
  loose: Node<T>
  /** Подпапки узла по имени: сортируются при первом обходе. */
  sorted: Map<Node<T>, Node<T>[]>
}

const treeCache = new WeakMap<readonly unknown[], Tree<unknown>>()

function treeOf<T extends { path: string }>(
  tracks: readonly T[],
  folders: readonly string[],
  key: Key,
  locale?: string
): Tree<T> {
  const cached = treeCache.get(tracks) as Tree<T> | undefined
  if (cached && cached.folders === folders && cached.key === key && cached.locale === locale) return cached
  const roots = folders.map((folder) => node<T>(rootKey(folder, key), segments(folder).at(-1) ?? folder, folder.trim().replace(/[\\/]+$/, '') || folder.trim()))
  const byDir = new Map(roots.map((item, index) => [item.dir, { item, depth: segments(folders[index]!).length }]))
  const loose = node<T>(WORKSPACE, '')
  for (const track of tracks) {
    const root = byDir.get(groupOf(track.path, folders, key))
    if (!root) {
      loose.files.push(track)
      loose.count += 1
      continue
    }
    const parts = segments(track.path)
    let at = root.item
    at.count += 1
    for (let index = root.depth; index < parts.length - 1; index += 1) {
      const dir = `${at.dir === '/' ? '' : at.dir}/${key(parts[index]!)}`
      let next = at.dirs.get(dir)
      if (!next) {
        next = node<T>(dir, parts[index]!, pathPrefix(track.path, index + 1))
        at.dirs.set(dir, next)
      }
      at = next
      at.count += 1
    }
    at.files.push(track)
  }
  const tree: Tree<T> = { folders, key, locale, roots, loose, sorted: new Map() }
  treeCache.set(tracks, tree as Tree<unknown>)
  return tree
}

/**
 * Строки списка: открытые папки (внутри подпапки по имени, затем файлы в порядке `tracks`), в конце рабочая область.
 * `all` раскрывает всё — для порядка клавиатуры и копирования.
 */
export function buildRows<T extends { path: string }>(
  tracks: readonly T[],
  folders: readonly string[],
  closed: readonly string[],
  key: Key,
  workspaceName: string,
  all = false,
  locale?: string
): TreeRow<T>[] {
  const tree = treeOf(tracks, folders, key, locale)
  const { roots, loose } = tree
  // имя рабочей области зависит от вызывающего и языка, в кэш дерева не входит
  loose.name = workspaceName
  const childrenOf = (item: Node<T>): Node<T>[] => {
    let list = tree.sorted.get(item)
    if (!list) {
      list = [...item.dirs.values()].sort((a, b) => a.name.localeCompare(b.name, locale, { numeric: true }))
      tree.sorted.set(item, list)
    }
    return list
  }
  const shut = new Set(closed)
  const rows: TreeRow<T>[] = []
  const isOpen = (item: Node<T>): boolean => all || !shut.has(item.dir)
  const walk = (item: Node<T>, depth: number): void => {
    // Компактные папки: пока папка раскрыта, в ней нет файлов и одна подпапка, строка «поглощает» подпапку.
    // Корни остаются отдельными строками (у них кнопки закрытия и фильтров). Свёрнутая папка обрывает цепочку,
    // поэтому состояние «свёрнута» может оказаться и у промежуточной папки (например, из прежнего сеанса).
    const chain = [item]
    let tail = item
    while (depth > 0 && isOpen(tail) && tail.files.length === 0 && tail.dirs.size === 1) {
      tail = [...tail.dirs.values()][0]!
      chain.push(tail)
    }
    rows.push({
      kind: 'folder',
      id: `dir:${item.dir}`,
      dir: tail.dir,
      path: tail.path,
      name: chain.map((part) => part.name).join('/'),
      segments: chain.map((part) => ({ dir: part.dir, name: part.name, path: part.path })),
      depth,
      open: isOpen(tail),
      count: tail.count,
      root: depth === 0
    })
    if (!isOpen(tail)) return
    for (const child of childrenOf(tail)) walk(child, depth + 1)
    for (const track of tail.files) rows.push({ kind: 'track', id: track.path, depth: depth + 1, track })
  }
  for (const root of roots) walk(root, 0)
  if (loose.files.length) walk(loose, 0)
  return rows
}

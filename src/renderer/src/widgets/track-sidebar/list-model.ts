// Модель списка треков: константы вёрстки, типы строк, сортировка и вспомогательные функции окна виртуализации.
import { editorPlan, isTrackDirty, type TrackVm } from '@/features/editor/model/store'
import { type TreeRow } from '@/features/editor/lib/folders'

export type SideSort = 'open' | 'name' | 'title' | 'artist' | 'created' | 'modified' | 'duration'

const SORT_KEY = 'sidebar.sort'

const SORTS: readonly SideSort[] = ['open', 'name', 'title', 'artist', 'created', 'modified', 'duration']

export function readSort(): SideSort {
  try {
    const raw = localStorage.getItem(SORT_KEY) as SideSort | null
    return raw && SORTS.includes(raw) ? raw : 'open'
  } catch {
    return 'open'
  }
}

export function writeSort(sort: SideSort): void {
  try {
    localStorage.setItem(SORT_KEY, sort)
  } catch {
    // хранилище недоступно: сортировка живёт до перезапуска
  }
}

export const ROW = 32

// Отступ одного уровня вложенности задаёт CSS (--tree-indent): от него зависят и шаг направляющих линий.
// Горизонтальной прокрутки нет, поэтому глубже MAX_INDENT отступ не растёт: иначе названиям не остаётся места.
export const MAX_INDENT = 8

export const indentOf = (depth: number): string => `calc(${Math.min(depth, MAX_INDENT)} * var(--tree-indent))`

export const OVERSCAN = 24

// сколько родительских папок максимум остаётся прикреплёнными сверху
export const STICKY_MAX = 6

// прикреплённые папки не занимают больше трети высоты списка (в низком окне их меньше, чем STICKY_MAX)
export const STICKY_SHARE = 3

// окно строк двигается шагами по WINDOW_STEP, а не на каждую строку
export const WINDOW_STEP = 4

// постоянная времени сглаживания ползунка (мс): за это время он проходит ~63% пути к новой высоте списка
export const THUMB_EASE_MS = 110

// padding-bottom у .track-list по умолчанию. Входит в высоту прокрутки, но не в строки.
// Реальное значение читается в measure(): при открытом статус-баре оно 64 или 160px.
export const LIST_TAIL = 10

export const NO_PATHS: ReadonlySet<string> = new Set()

// больше стольких новых строк за раз — это «пачка», без анимации появления
export const BULK_ROWS = 24

export const TRACK_MS = 200

export const HEAD_MS = 220

export type Row = TreeRow<TrackVm>

export type ExitRow = { row: Row; index: number }

export type ListMotion = {
  ready: boolean
  generation: number
  paths: string[]
  entered: ReadonlySet<string>
  exits: ExitRow[]
  above: number
  defer: boolean
}

export type TreePosition = { pos: number; size: number }

// Позиция строки среди соседей одного родителя (aria-posinset и aria-setsize).
export function treePositions(rows: readonly { id: string; depth: number }[]): Map<string, TreePosition> {
  const result = new Map<string, TreePosition>()
  const open: string[][] = []
  const close = (depth: number): void => {
    while (open.length > depth) {
      const group = open.pop()
      group?.forEach((id, index) => result.set(id, { pos: index + 1, size: group.length }))
    }
  }
  for (const row of rows) {
    close(row.depth + 1)
    while (open.length <= row.depth) open.push([])
    open[row.depth]!.push(row.id)
  }
  close(0)
  return result
}

// Прежний порядок для уже показанных файлов; новые идут в конец в своём порядке.
export function holdOrder<T extends { path: string }>(sorted: readonly T[], previous: readonly string[]): T[] {
  const place = new Map(previous.map((path, index) => [path, index]))
  return [...sorted].sort((left, right) => (place.get(left.path) ?? previous.length) - (place.get(right.path) ?? previous.length))
}

export function samePaths(left: readonly string[], right: readonly string[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false
  return true
}

export function sameFiles(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  const known = new Set(left)
  return right.every((path) => known.has(path))
}

// Свернули или раскрыли ровно одну папку (такие изменения анимирует useFolderMorph).
export function toggledOne(previous: readonly string[], next: readonly string[]): boolean {
  if (Math.abs(previous.length - next.length) !== 1) return false
  const [short, long] = previous.length < next.length ? [previous, next] : [next, previous]
  return short.every((dir) => long.includes(dir))
}

export function viewportRows(list: HTMLElement | null): { first: number; last: number } {
  if (!list || list.clientHeight <= 0) return { first: 0, last: 0 }
  return {
    first: Math.floor(list.scrollTop / ROW),
    last: Math.ceil((list.scrollTop + list.clientHeight) / ROW)
  }
}

export function placeExits(visible: Row[], exits: readonly ExitRow[], above: number): { row: Row; leaving: boolean }[] {
  const rows = visible.map((row) => ({ row, leaving: false }))
  for (const exit of exits) {
    const at = Math.min(rows.length, Math.max(0, exit.index - above))
    rows.splice(at, 0, { row: exit.row, leaving: true })
  }
  return rows
}

function fileLabel(path: string): string {
  return path.split(/[/\\]/).pop() || path
}

// Ключ сортировки считается один раз на трек (O(n)), а не заново на каждое из ~n·log n сравнений:
// раньше каждое сравнение гоняло regex-split пути и localeCompare с новыми options.
export function sortKey(track: TrackVm, sort: SideSort): string | number {
  if (sort === 'name') return fileLabel(track.path)
  if (sort === 'title') return track.draft.title || fileLabel(track.path)
  if (sort === 'artist') return track.draft.artist
  if (sort === 'created') return track.tech.createdMs ?? 0
  if (sort === 'modified') return track.tech.modifiedMs ?? 0
  if (sort === 'duration') return track.tech.durationMs ?? 0
  return 0
}

export function compareKeys(left: string | number, right: string | number, sort: SideSort, text: (a: string, b: string) => number): number {
  // даты и длительность: новые/длинные первыми
  if (typeof left === 'number' || typeof right === 'number') return Number(right) - Number(left)
  if (sort === 'artist') return compareArtist(left, right, text)
  return text(left, right)
}

export function toView(track: TrackVm) {
  return {
    path: track.path,
    error: track.error,
    original: track.original,
    draft: track.draft,
    originalCover: track.originalCover,
    draftCover: track.draftCover
  }
}

export function isDirty(track: TrackVm, plan: ReturnType<typeof editorPlan>): boolean {
  return isTrackDirty(track, plan)
}

// Tracks without an artist go last instead of first.
function compareArtist(a: string, b: string, text: (a: string, b: string) => number): number {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  return text(a, b)
}

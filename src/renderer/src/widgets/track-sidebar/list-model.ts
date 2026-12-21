// Модель списка треков: константы вёрстки, типы строк, сортировка и вспомогательные функции окна виртуализации.
import { editorPlan, type TrackVm } from '@/features/editor/model/store'
import { type TreeRow } from '@/features/editor/lib/folders'
import { trackDirty } from '@shared/plan'

export type SideSort = 'open' | 'name' | 'title' | 'artist' | 'created' | 'modified' | 'duration'

export const ROW = 32

// Отступ одного уровня вложенности задаёт CSS (--tree-indent): от него зависят и шаг направляющих линий.
export const indentOf = (depth: number): string => `calc(${depth} * var(--tree-indent))`

export const OVERSCAN = 24

// сколько родительских папок максимум остаётся прикреплёнными сверху
export const STICKY_MAX = 6

// прикреплённые папки не занимают больше трети высоты списка (в низком окне их меньше, чем STICKY_MAX)
export const STICKY_SHARE = 3

// Горизонтальная прокрутка дерева: минимальная ширина содержимого считается по глубине вложенности.
// TREE_INDENT совпадает с --tree-indent в стилях, FOLDER_CHROME — шеврон, отступы, точка и счётчик строки папки,
// NAME_CAP ограничивает вклад длинного имени (иначе одна длинная папка растягивала бы весь список),
// TRACK_MIN — минимум для строки файла (обложка и текст).
export const TREE_INDENT = 20

export const FOLDER_CHROME = 100

export const NAME_CAP = 180

export const TRACK_MIN = 160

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

let textCtx: CanvasRenderingContext2D | null | undefined

const textCache = new Map<string, number>()

// Ширина текста без вставки в DOM: нужна, чтобы оценить ширину дерева, не рисуя строки за пределами окна виртуализации.
export function textWidth(text: string, font: string): number {
  const key = `${font}|${text}`
  const hit = textCache.get(key)
  if (hit !== undefined) return hit
  if (textCtx === undefined) textCtx = document.createElement('canvas').getContext('2d')
  let width = text.length * 8
  if (textCtx) {
    textCtx.font = font
    width = textCtx.measureText(text).width
  }
  if (textCache.size > 5000) textCache.clear()
  textCache.set(key, width)
  return width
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
  return trackDirty(toView(track), plan)
}

// Tracks without an artist go last instead of first.
function compareArtist(a: string, b: string, text: (a: string, b: string) => number): number {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  return text(a, b)
}

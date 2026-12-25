// Виртуальный список превью записи: у каждого файла известная высота (заголовок + по строке на изменение),
// поэтому в DOM попадает только окно у видимой части, а полная высота считается из числа строк.
// Высоты берутся из CSS-переменных --save-row-h, --save-file-pad и --save-file-gap (tokens.css): одно место.

export interface SaveMetrics {
  row: number
  pad: number
  gap: number
}

export const SAVE_METRICS_FALLBACK: SaveMetrics = { row: 24, pad: 12, gap: 4 }

export function readSaveMetrics(root: Element | null = typeof document === 'undefined' ? null : document.documentElement): SaveMetrics {
  if (!root || typeof getComputedStyle === 'undefined') return SAVE_METRICS_FALLBACK
  const style = getComputedStyle(root)
  const read = (name: string, fallback: number): number => {
    const value = Number.parseFloat(style.getPropertyValue(name))
    return Number.isFinite(value) && value > 0 ? value : fallback
  }
  return {
    row: read('--save-row-h', SAVE_METRICS_FALLBACK.row),
    pad: read('--save-file-pad', SAVE_METRICS_FALLBACK.pad),
    gap: read('--save-file-gap', SAVE_METRICS_FALLBACK.gap)
  }
}

export function fileHeight(lines: number, metrics: SaveMetrics): number {
  return metrics.pad * 2 + metrics.row + metrics.gap + metrics.row * lines
}

/** offsets[i] — верх файла i; последний элемент — полная высота списка. */
export function fileOffsets(lineCounts: readonly number[], metrics: SaveMetrics): Float64Array {
  return offsetsOf(lineCounts.map((lines) => fileHeight(lines, metrics)))
}

/** То же для строк любой высоты (в дереве между файлами стоят строки папок). */
export function offsetsOf(heights: readonly number[]): Float64Array {
  const offsets = new Float64Array(heights.length + 1)
  for (let index = 0; index < heights.length; index += 1) offsets[index + 1] = offsets[index]! + heights[index]!
  return offsets
}

/** Диапазон файлов [start, end), пересекающих окно [top, top + view] с запасом overscan пикселей. */
export function fileRange(offsets: Float64Array, top: number, view: number, overscan: number): { start: number; end: number } {
  const count = offsets.length - 1
  if (count <= 0) return { start: 0, end: 0 }
  const from = Math.max(0, top - overscan)
  const to = top + view + overscan
  // первый файл, нижний край которого ниже from
  let low = 0
  let high = count
  while (low < high) {
    const mid = (low + high) >> 1
    if (offsets[mid + 1]! > from) high = mid
    else low = mid + 1
  }
  const start = low
  // первый файл, верх которого не выше to
  low = start
  high = count
  while (low < high) {
    const mid = (low + high) >> 1
    if (offsets[mid]! >= to) high = mid
    else low = mid + 1
  }
  return { start, end: Math.max(start, low) }
}

export interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

export interface SavedWindow extends WindowRect {
  maximized: boolean
}

interface Limits {
  defaultWidth: number
  defaultHeight: number
  minWidth: number
  minHeight: number
}

export interface RestoredWindow {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

function overlap(a: WindowRect, b: WindowRect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return Math.max(0, width) * Math.max(0, height)
}

/** Окно можно ухватить мышью: видна заметная часть полосы заголовка. */
function reachable(window: WindowRect, area: WindowRect): boolean {
  const visible = Math.min(window.x + window.width, area.x + area.width) - Math.max(window.x, area.x)
  return visible >= 120 && window.y >= area.y - 8 && window.y <= area.y + area.height - 40
}

/** Размер и место нового окна по сохранённым. areas — рабочие области мониторов, первой идёт основного. */
export function restoreWindow(stored: SavedWindow | undefined, areas: readonly WindowRect[], limits: Limits): RestoredWindow {
  // файл настроек могли повредить или поправить руками: нечисловые размеры не дали бы создать окно
  const saved = stored && [stored.x, stored.y, stored.width, stored.height].every(Number.isFinite) ? stored : undefined
  // монитор, на котором лежала бо́льшая часть окна; если его отключили, берём основной и окно центрируется
  let area = areas[0]
  let best = 0
  for (const candidate of saved ? areas : []) {
    const size = overlap(saved!, candidate)
    if (size > best) {
      best = size
      area = candidate
    }
  }
  const maximized = saved?.maximized === true
  // Старые версии записывали у развёрнутого окна размер «на весь экран»: как обычный размер он не годится.
  const stale = maximized && saved!.width >= area.width && saved!.height >= area.height
  const usable = stale ? undefined : saved
  const width = Math.min(Math.max(usable?.width ?? limits.defaultWidth, limits.minWidth), area.width)
  const height = Math.min(Math.max(usable?.height ?? limits.defaultHeight, limits.minHeight), area.height)
  if (!usable) {
    // для развёрнутого окна позиция задаёт монитор, на котором его развернуть
    if (!saved || best === 0) return { width, height, maximized }
    return { x: area.x + Math.max(0, Math.round((area.width - width) / 2)), y: area.y + Math.max(0, Math.round((area.height - height) / 2)), width, height, maximized }
  }
  if (!reachable(usable, area)) return { width, height, maximized }
  return { x: usable.x, y: usable.y, width, height, maximized }
}

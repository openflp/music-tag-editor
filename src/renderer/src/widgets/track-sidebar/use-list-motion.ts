import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { BULK_ROWS, ExitRow, HEAD_MS, ListMotion, NO_PATHS, ROW, Row, TRACK_MS, sameFiles, samePaths, toggledOne, viewportRows } from './list-model'

// Анимации списка: вход и выход строк (смена вида — use-view-morph).

export function useListMotion({ view, closed, visible, paths, loading, listRef }: {
  view: string
  closed: readonly string[]
  visible: readonly Row[]
  paths: string[]
  loading: boolean
  listRef: RefObject<HTMLDivElement | null>
}): ListMotion {
  const knownRows = useRef<readonly Row[]>([])
  const [shownView, setShownView] = useState(view)
  const [shownClosed, setShownClosed] = useState(closed)
  const toggled = shownClosed !== closed && toggledOne(shownClosed, closed)
  if (shownClosed !== closed) setShownClosed(closed)
  const [motion, setMotion] = useState<ListMotion>({
    ready: false,
    generation: 0,
    paths: [],
    entered: new Set(),
    exits: [],
    above: 0,
    defer: false
  })

  useLayoutEffect(() => {
    knownRows.current = visible
  }, [visible])

  useEffect(() => {
    if (!motion.entered.size && !motion.exits.length) return
    const wait = motion.defer ? HEAD_MS + TRACK_MS : TRACK_MS
    const id = window.setTimeout(() => {
      setMotion((current) => {
        if (!current.entered.size && !current.exits.length) return current
        return { ...current, entered: new Set(), exits: [], above: 0, defer: false, fill: false }
      })
    }, wait)
    return () => window.clearTimeout(id)
  }, [motion.generation, motion.defer, motion.entered])

  if (!motion.ready) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const many = paths.length > BULK_ROWS
    const entered = reduced || many ? NO_PATHS : new Set(paths)
    setMotion({
      ready: true,
      generation: 1,
      paths,
      entered,
      exits: [],
      above: 0,
      defer: entered.size > 0
    })
  } else if (toggled && view === 'tree') {
    // Одна папка: движение целиком за useFolderMorph.
    setMotion({ ...motion, paths, entered: NO_PATHS, exits: [], above: 0, defer: false })
  } else if (shownView !== view) {
    // «Дерево / список»: переход анимирует useViewMorph, вход и выход строк здесь не нужны.
    setShownView(view)
    setMotion({ ...motion, paths, entered: NO_PATHS, exits: [], above: 0, defer: false })
  } else if (motion.paths !== paths && (loading || paths.length - motion.paths.length > BULK_ROWS)) {
    // Догрузка: множество строим только для строк на экране и не анимируем тысячи остальных.
    // generation не растим — иначе эффект прокрутки срабатывает на каждую пачку.
    setMotion({
      ready: true,
      generation: motion.generation,
      paths,
      entered: arrivedInView(motion, paths, listRef.current),
      exits: [],
      above: 0,
      defer: false,
      fill: true
    })
  } else if (!samePaths(motion.paths, paths)) {
    if (sameFiles(motion.paths, paths)) {
      // тот же состав, другой порядок (сортировка): анимации входа/выхода тут не нужны,
      // иначе перемещённые узлы заново проигрывают track-in
      setMotion({ ...motion, paths, entered: new Set(), exits: [], above: 0, defer: false })
    } else {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const previous = new Set(motion.paths)
      const nextSet = new Set(paths)
      const entered = new Set<string>()
      const exits: ExitRow[] = []
      let above = 0
      {
        if (!reduced) {
          for (const path of paths) {
            if (!previous.has(path)) entered.add(path)
          }
        }
        const { first, last } = viewportRows(listRef.current)
        motion.paths.forEach((path, index) => {
          if (nextSet.has(path)) return
          const row = knownRows.current[index]
          if (!row) return
          if (index < first) {
            above += 1
            return
          }
          if (reduced || index >= last) return
          exits.push({ row, index })
        })
        exits.sort((left, right) => left.index - right.index)
      }
      setMotion({
        ready: true,
        generation: motion.generation + 1,
        paths,
        entered,
        exits,
        above,
        defer: motion.paths.length === 0 && entered.size > 0
      })
    }
  }

  return motion
}

// Новые строки в видимой части списка. Уже проявляющиеся остаются в наборе, чтобы следующая пачка не обрывала анимацию.
function arrivedInView(motion: ListMotion, paths: readonly string[], list: HTMLElement | null): ReadonlySet<string> {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return NO_PATHS
  const { first, last } = viewportRows(list)
  // у ещё не измеренного списка берём первый экран
  const shown = paths.slice(first, last > first ? last + 1 : BULK_ROWS)
  const fresh = new Set(shown)
  for (const path of motion.paths) {
    if (!motion.entered.has(path)) fresh.delete(path)
  }
  return fresh.size ? fresh : NO_PATHS
}

/** Сдвигает прокрутку, когда строки выше экрана удалены. Вызывать после эффекта, который задаёт высоту холста. */
export function useMotionScroll(motion: ListMotion, listRef: RefObject<HTMLDivElement | null>, onShift: () => void): void {
  const scrollGen = useRef(0)

  useLayoutEffect(() => {
    if (scrollGen.current === motion.generation) return
    scrollGen.current = motion.generation
    const list = listRef.current
    if (!list || !motion.above) return
    // Rows removed above the viewport are not drawn; shift scroll so the visible files stay put.
    list.scrollTop = Math.max(0, list.scrollTop - motion.above * ROW)
    onShift()
  }, [motion.generation, motion.above])
}

// Залипающие папки дерева (как sticky scroll в VS Code): пока прокручена часть содержимого папки, её строка и строки
// её родителей остаются сверху списка. Считается по плоскому списку строк: у каждой строки известна глубина,
// родитель — ближайшая предыдущая строка меньшей глубины. Высота строки одна и та же (ROW), как в виртуализации.

export interface StickyRow {
  kind: 'folder' | 'track' | 'file'
  depth: number
}

export interface StickyTree {
  /** Индекс строки-родителя или -1. */
  parent: Int32Array
  /** Для папки: индекс последней строки её содержимого (для остальных строк равен собственному индексу). */
  end: Int32Array
}

export interface StickySlot {
  /** Индекс папки в списке строк. */
  index: number
  /** Сдвиг слота вверх (≤ 0): папку «выталкивает» конец её содержимого, как у VS Code. */
  shift: number
}

export function buildStickyTree(rows: readonly StickyRow[]): StickyTree {
  const count = rows.length
  const parent = new Int32Array(count)
  const end = new Int32Array(count)
  const stack: number[] = []
  for (let index = 0; index < count; index += 1) {
    const row = rows[index]!
    while (stack.length && rows[stack[stack.length - 1]!]!.depth >= row.depth) {
      const closed = stack.pop()!
      end[closed] = index - 1
    }
    parent[index] = stack.length ? stack[stack.length - 1]! : -1
    end[index] = index
    if (row.kind === 'folder') stack.push(index)
  }
  for (const open of stack) end[open] = count - 1
  return { parent, end }
}

/** Какие папки залипают при прокрутке `scrollTop`: слот k занимает полосу [k·rowHeight, (k+1)·rowHeight) у верхнего края. */
export function stickySlots(tree: StickyTree, rows: readonly StickyRow[], scrollTop: number, rowHeight: number, max: number, offsets?: ArrayLike<number>): StickySlot[] {
  // offsets[i] — верх строки i (последний элемент — полная высота); без них высоты равны rowHeight.
  const topOf = (index: number) => (offsets ? offsets[index]! : index * rowHeight)
  const rowAt = (y: number) => {
    if (!offsets) return Math.floor(y / rowHeight)
    let low = 0
    let high = rows.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (offsets[mid + 1]! > y) high = mid
      else low = mid + 1
    }
    return low
  }
  const slots: StickySlot[] = []
  const count = rows.length
  for (let level = 0; level < max; level += 1) {
    // строка, которая сейчас лежала бы под k-м слотом
    // у конца списка строка под слотом может не существовать (прокручено дальше содержимого): берём последнюю
    const probe = Math.min(count - 1, rowAt(scrollTop + level * rowHeight))
    if (probe < 0) break
    let index = probe
    if (rows[index]!.depth < level) break
    while (index >= 0 && rows[index]!.depth > level) index = tree.parent[index]!
    const row = index >= 0 ? rows[index] : undefined
    if (!row || row.kind !== 'folder' || row.depth !== level) break
    // Залипает только строка, уже ушедшая выше своего слота. Копия поверх стоящей на месте папки появлялась и
    // исчезала при сворачивании под курсором, и подсветка наведения мигала. Пустой или свёрнутой папке
    // прикрепляться незачем.
    if (topOf(index) >= scrollTop + level * rowHeight || tree.end[index] === index) break
    const endBottom = topOf(tree.end[index]! + 1) - scrollTop
    const shift = Math.min(0, endBottom - (level + 1) * rowHeight)
    if (shift <= -rowHeight) break
    slots.push({ index, shift })
  }
  return slots
}

/** Тот же набор залипших папок: перерисовка нужна только при его смене. */
export function sameChain(left: readonly StickySlot[], right: readonly StickySlot[]): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (left[index]!.index !== right[index]!.index) return false
  }
  return true
}

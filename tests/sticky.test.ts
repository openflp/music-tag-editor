import { buildStickyTree, sameChain, stickySlots, type StickyRow } from '../src/renderer/src/features/editor/lib/sticky'

const ROW = 32
const folder = (depth: number): StickyRow => ({ kind: 'folder', depth })
const file = (depth: number): StickyRow => ({ kind: 'track', depth })

// 0 root
// 1   a
// 2     f1 f2 f3 f4 (4..)  -> индексы 2..5
// 6   b
// 7     f5
const rows: StickyRow[] = [folder(0), folder(1), file(2), file(2), file(2), file(2), folder(1), file(2)]

describe('залипающие папки', () => {
  const tree = buildStickyTree(rows)

  it('считает родителей и конец содержимого', () => {
    expect(Array.from(tree.parent)).toEqual([-1, 0, 1, 1, 1, 1, 0, 6])
    expect(Array.from(tree.end)).toEqual([7, 5, 2, 3, 4, 5, 7, 7])
  })

  it('пока папки стоят на своих местах, копий поверх них нет', () => {
    expect(stickySlots(tree, rows, 0, ROW, 4)).toEqual([])
    expect(stickySlots(tree, rows, 1, ROW, 4).map((slot) => slot.index)).toEqual([0, 1])
  })

  it('прокрутка внутрь папки закрепляет цепочку родителей', () => {
    const slots = stickySlots(tree, rows, ROW * 3, ROW, 4)
    expect(slots.map((slot) => slot.index)).toEqual([0, 1])
  })

  it('конец содержимого выталкивает папку вверх', () => {
    // folder «a» (индекс 1) заканчивается на индексе 5
    expect(stickySlots(tree, rows, ROW * 4 + 16, ROW, 4)).toEqual([{ index: 0, shift: 0 }, { index: 1, shift: -16 }])
  })

  it('следующая папка того же уровня занимает слот без залипания старой', () => {
    const slots = stickySlots(tree, rows, ROW * 6, ROW, 4)
    expect(slots.map((slot) => slot.index)).toEqual([0, 6])
  })

  it('учитывает предел числа слотов и сравнение', () => {
    expect(stickySlots(tree, rows, ROW * 3, ROW, 1)).toHaveLength(1)
  })
})

describe('залипающие папки: края', () => {
  const tree = buildStickyTree(rows)

  it('у конца списка (прокручено дальше содержимого) ничего не прикреплено', () => {
    expect(stickySlots(tree, rows, ROW * 20, ROW, 4)).toEqual([])
  })

  it('sameChain учитывает состав', () => {
    expect(sameChain([{ index: 1, shift: 0 }], [{ index: 1, shift: 0 }])).toBe(true)
    expect(sameChain([{ index: 1, shift: 0 }], [{ index: 2, shift: -4 }])).toBe(false)
    expect(sameChain([], [{ index: 1, shift: 0 }])).toBe(false)
  })
})

describe('строки разной высоты (окно записи)', () => {
  const rows = [{ kind: 'folder', depth: 0 }, { kind: 'file', depth: 1 }, { kind: 'file', depth: 1 }] as const
  const offsets = [0, 32, 132, 232]
  const tree = buildStickyTree(rows)

  it('папка держится, пока видно её содержимое, и выталкивается в конце', () => {
    expect(stickySlots(tree, rows, 0, 32, 6, offsets)).toEqual([])
    expect(stickySlots(tree, rows, 150, 32, 6, offsets)).toEqual([{ index: 0, shift: 0 }])
    expect(stickySlots(tree, rows, 210, 32, 6, offsets)).toEqual([{ index: 0, shift: -10 }])
  })
})

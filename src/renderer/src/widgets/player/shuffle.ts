// Перемешивание: каждый трек один раз за круг, «назад» — по сыгранному.

export type ShuffleState = {
  /** сыгранное по порядку; после «назад» хвост остаётся впереди */
  history: readonly string[]
  /** позиция текущего трека в history */
  index: number
  /** с какой позиции начался нынешний круг */
  roundStart: number
}

export type ShuffleStep = { state: ShuffleState; path: string | null }

export function emptyShuffle(): ShuffleState {
  return { history: [], index: -1, roundStart: 0 }
}

/** Трек начал играть (в том числе выбранный вручную): он считается сыгранным. */
export function shuffleVisit(state: ShuffleState, path: string): ShuffleState {
  if (!path || state.history[state.index] === path) return state
  const history = [...state.history]
  history.splice(state.index + 1, 0, path)
  return { ...state, history, index: state.index + 1 }
}

export function shuffleNext(state: ShuffleState, order: readonly string[], current: string, loop: boolean, random: () => number = Math.random): ShuffleStep {
  const here = shuffleVisit(state, current)
  const known = new Set(order)
  // после «назад»: сначала идём вперёд по уже сыгранному, удалённые пропускаем
  for (let index = here.index + 1; index < here.history.length; index += 1) {
    const path = here.history[index]!
    if (known.has(path)) return { state: { ...here, index }, path }
  }
  const played = new Set(here.history.slice(here.roundStart))
  let pool = order.filter((path) => !played.has(path))
  let roundStart = here.roundStart
  if (!pool.length) {
    if (!loop || !order.length) return { state: here, path: null }
    // новый круг не начинается с только что сыгранного
    pool = order.filter((path) => path !== current)
    if (!pool.length) return { state: here, path: order[0]! }
    roundStart = here.history.length
  }
  const path = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!
  return { state: { history: [...here.history, path], index: here.history.length, roundStart }, path }
}

export function shuffleBack(state: ShuffleState, order: readonly string[], current: string): ShuffleStep {
  const here = shuffleVisit(state, current)
  const known = new Set(order)
  for (let index = here.index - 1; index >= 0; index -= 1) {
    const path = here.history[index]!
    if (known.has(path)) return { state: { ...here, index }, path }
  }
  return { state: here, path: null }
}

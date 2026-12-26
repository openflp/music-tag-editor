// Этап 5: P27 — перемешивание.
import { describe, expect, it } from 'vitest'
import { emptyShuffle, shuffleBack, shuffleNext, shuffleVisit, type ShuffleState } from '../src/renderer/src/widgets/player/shuffle'

const all = ['a', 'b', 'c', 'd']

function play(from: string, order: string[], steps: number, loop: boolean, start: ShuffleState = emptyShuffle()) {
  let state = start
  let current = from
  const played = [from]
  for (let index = 0; index < steps; index += 1) {
    const step = shuffleNext(state, order, current, loop)
    state = step.state
    if (step.path === null) break
    current = step.path
    played.push(current)
  }
  return { state, current, played }
}

describe('P27: перемешивание', () => {
  it('каждый трек один раз за круг, без повтора — остановка', () => {
    const { played } = play('a', all, 20, false)
    expect(played.length).toBe(4)
    expect([...played].sort()).toEqual(all)
  })
  it('с повтором идёт новый круг без повтора трека подряд', () => {
    const { played } = play('a', all, 11, true)
    expect(played.length).toBe(12)
    for (const from of [0, 4, 8]) expect(played.slice(from, from + 4).sort()).toEqual(all)
    expect(played.some((path, index) => index > 0 && path === played[index - 1])).toBe(false)
  })
  it('«назад» идёт по сыгранному, «вперёд» затем повторяет тот же путь', () => {
    const { state, current, played } = play('a', all, 2, false)
    const first = shuffleBack(state, all, current)
    const second = shuffleBack(first.state, all, first.path!)
    expect([first.path, second.path]).toEqual([played[1], played[0]])
    expect(shuffleBack(second.state, all, second.path!).path).toBe(null)
    expect(shuffleNext(second.state, all, second.path!, false).path).toBe(played[1])
  })
  it('удалённый трек пропускается, добавленный входит в круг', () => {
    const start = play('a', all, 2, false)
    const gone = start.played[1]!
    const order = [...all.filter((path) => path !== gone), 'e']
    const rest = play(start.current, order, 20, false, start.state)
    expect([...new Set([...start.played, ...rest.played])].sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(rest.played.includes(gone)).toBe(false)
  })
  it('выбранный вручную трек считается сыгранным', () => {
    const state = shuffleVisit(shuffleVisit(emptyShuffle(), 'a'), 'c')
    expect(play('c', all, 20, false, state).played.sort()).toEqual(['b', 'c', 'd'])
  })
  it('один трек: с повтором играет снова, без повтора — остановка', () => {
    expect(shuffleNext(emptyShuffle(), ['a'], 'a', true).path).toBe('a')
    expect(shuffleNext(emptyShuffle(), ['a'], 'a', false).path).toBe(null)
  })
})

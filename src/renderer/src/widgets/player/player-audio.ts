// Звук плеера: огибающая затухания, порядок воспроизведения и вспомогательные функции полосы прогресса.
import { useEditor } from '@/features/editor/model/store'
import { getPrefs } from '@/features/settings/prefs'

export type RepeatMode = 'off' | 'all' | 'one'

export const SEEK_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

const FADE_MS = 400

// Без плавности остаётся короткая рампа: резкая остановка звука на ненулевой громкости даёт щелчок.
const QUICK_FADE_MS = 30

function fadeMs(): number {
  return getPrefs().smoothPlayback ? FADE_MS : QUICK_FADE_MS
}

export const audioSlot = String(Date.now())

function smoothstep(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

export type Envelope = {
  move: (to: number, done?: () => void, from?: number) => void
  cut: (value: number) => void
  stop: () => void
  paint: () => void
}

export function makeEnvelope(read: () => { audio: HTMLAudioElement | null; level: number }): Envelope {
  let token = 0
  let frame = 0
  let timer = 0
  let env = { from: 1, to: 1, start: 0, dur: 0 }

  const heard = () => {
    if (env.dur <= 0) return env.to
    const t = (performance.now() - env.start) / env.dur
    if (t <= 0) return env.from
    if (t >= 1) return env.to
    return env.from + (env.to - env.from) * smoothstep(t)
  }

  const paint = () => {
    const { audio, level } = read()
    if (!audio) return
    // ИЗМЕНЕНО: появление и затухание идут по квадратичной кривой (было level * heard()); ползунок громкости остаётся линейным
    const fade = heard()
    audio.volume = clamp01(level * fade * fade)
  }

  const clear = () => {
    if (frame) window.cancelAnimationFrame(frame)
    if (timer) window.clearTimeout(timer)
    frame = 0
    timer = 0
  }

  const hold = (value: number) => {
    token += 1
    clear()
    const next = clamp01(value)
    env = { from: next, to: next, start: performance.now(), dur: 0 }
    paint()
  }

  return {
    cut: hold,
    stop() {
      hold(heard())
    },
    paint,
    move(to, done, fromValue) {
      const mine = ++token
      clear()
      const target = clamp01(to)
      const from = fromValue == null ? heard() : clamp01(fromValue)
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (reduced || Math.abs(from - target) < 0.004) {
        env = { from: target, to: target, start: performance.now(), dur: 0 }
        paint()
        done?.()
        return
      }
      const dur = fadeMs()
      env = { from, to: target, start: performance.now(), dur }
      paint()
      let settled = false
      const finish = () => {
        if (settled || mine !== token) return
        settled = true
        clear()
        env = { from: target, to: target, start: performance.now(), dur: 0 }
        paint()
        done?.()
      }
      const step = () => {
        if (mine !== token) return
        if (performance.now() >= env.start + env.dur) {
          finish()
          return
        }
        paint()
        frame = window.requestAnimationFrame(step)
      }
      frame = window.requestAnimationFrame(step)
      timer = window.setTimeout(finish, dur + 40)
    },
  }
}

function playableOrder(): string[] {
  const state = useEditor.getState()
  const known = new Set(state.tracks.filter((track) => !track.error).map((track) => track.path))
  const listed = state.listOrder.filter((path) => known.has(path))
  if (listed.length === known.size && known.size) return listed
  return [...known]
}

export function nextPath(from: string, shuffled: boolean): string | null {
  const order = playableOrder()
  if (!order.length) return null
  if (shuffled) {
    const pool = order.filter((path) => path !== from)
    if (!pool.length) return order[0] ?? null
    return pool[Math.floor(Math.random() * pool.length)] ?? null
  }
  const index = order.indexOf(from)
  return order[(index < 0 ? 0 : index + 1) % order.length] ?? null
}

export function paintBar(fill: HTMLSpanElement | null, thumb: HTMLSpanElement | null, ratio: number) {
  const clamped = Math.min(1, Math.max(0, ratio))
  const zero = clamped === 0
  if (fill) {
    fill.style.removeProperty('transform')
    fill.style.width = zero ? '0px' : `${clamped * 100}%`
  }
  if (thumb) {
    thumb.style.left = `${clamped * 100}%`
    const mark = zero ? '1' : '0'
    if (thumb.dataset.zero !== mark) thumb.dataset.zero = mark
  }
}

export function blurUnlessKeyboard(input: Element | null | undefined) {
  if (!(input instanceof HTMLInputElement)) return
  let keyboard = false
  try {
    keyboard = input.matches(':focus-visible')
  } catch {
    keyboard = false
  }
  if (!keyboard) input.blur()
}

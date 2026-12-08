// Схлопывает поток событий: значение применяется не чаще, чем раз в `interval` мс (по умолчанию в кадр), а
// применяется последнее. События прогресса записи приходят пачками (тысячи за миг); setState на каждое из них
// перегружает React («Maximum update depth exceeded») и тормозит окно.
export function perFrame<T>(apply: (value: T) => void, interval = 0): { push: (value: T) => void; cancel: () => void } {
  let latest: T | undefined
  let pending = false
  let frame = 0
  let timer = 0
  let lastAt = Number.NEGATIVE_INFINITY
  const flush = () => {
    frame = 0
    timer = 0
    if (!pending) return
    pending = false
    lastAt = performance.now()
    apply(latest as T)
  }
  return {
    push(value) {
      latest = value
      pending = true
      if (frame || timer) return
      const wait = interval - (performance.now() - lastAt)
      if (wait > 0) timer = window.setTimeout(() => (frame = requestAnimationFrame(flush)), wait)
      else frame = requestAnimationFrame(flush)
    },
    cancel() {
      if (frame) cancelAnimationFrame(frame)
      if (timer) window.clearTimeout(timer)
      frame = 0
      timer = 0
      pending = false
    }
  }
}

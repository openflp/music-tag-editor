// Колесо мыши прокручивает список из кода, а не силами браузера. Нативная прокрутка идёт на композиторе и обгоняет
// обработчик scroll: прикреплённые папки отставали на кадр и дёргались. Здесь положение задаётся и отрисовывается
// в одном кадре (как при перетаскивании ползунка), а шаг колеса растягивается на несколько кадров.
const EASE_MS = 60

export function smoothWheel(el: HTMLElement, line: number, paint: () => void): () => void {
  let frame = 0
  let position = 0
  let target = 0
  let written = 0
  let time = 0
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

  const step = (now: number) => {
    frame = 0
    // Список прокрутили иначе (ползунок, клавиатура, клик по папке): уступаем.
    if (el.scrollTop !== written) return
    const dt = Math.min(64, Math.max(1, now - time))
    time = now
    position += (target - position) * (reduced.matches ? 1 : 1 - Math.exp(-dt / EASE_MS))
    if (Math.abs(target - position) < 0.5) position = target
    el.scrollTop = position
    written = el.scrollTop
    paint()
    if (position !== target) frame = requestAnimationFrame(step)
  }

  const onWheel = (event: WheelEvent) => {
    // Масштабирование и горизонтальная прокрутка остаются браузеру.
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    const max = el.scrollHeight - el.clientHeight
    if (max <= 0) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? line : event.deltaMode === 2 ? el.clientHeight : 1
    if (!frame || el.scrollTop !== written) {
      position = target = written = el.scrollTop
      time = performance.now()
    }
    target = Math.max(0, Math.min(max, target + event.deltaY * unit))
    if (!frame) frame = requestAnimationFrame(step)
  }

  el.addEventListener('wheel', onWheel, { passive: false })
  return () => {
    cancelAnimationFrame(frame)
    el.removeEventListener('wheel', onWheel)
  }
}

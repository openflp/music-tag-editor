// При прокрутке настоящую строку папки под курсором сменяет прикреплённая копия и наоборот. Браузер даёт новому
// элементу :hover с опозданием, и переходы (фон, кнопки) играют заново — это видно как мигание. Поэтому, пока под
// курсором та же папка, новой строке в том же кадре ставится data-hold: вид наведения без переходов.
export function holdHover(list: HTMLElement): { sync: () => void; dispose: () => void } {
  let point: { x: number; y: number } | null = null
  let dir: string | undefined
  let held: HTMLElement | null = null

  const release = () => {
    held?.removeAttribute('data-hold')
    held = null
  }
  const rowOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('.folder-row') : null)

  // Мышь двинулась: настоящий :hover уже верный.
  const onMove = (event: PointerEvent) => {
    point = { x: event.clientX, y: event.clientY }
    dir = rowOf(event.target)?.dataset.folderDir
    release()
  }
  const onLeave = () => {
    point = null
    dir = undefined
    release()
  }

  list.addEventListener('pointermove', onMove, { passive: true })
  list.addEventListener('pointerleave', onLeave)

  return {
    sync: () => {
      if (!point) return
      const hit = document.elementFromPoint(point.x, point.y)
      const row = rowOf(hit)
      if (!row || row.dataset.folderDir !== dir) {
        // Под курсором уже другое: дальше — обычное наведение с переходами.
        dir = undefined
        release()
        return
      }
      if (row !== held) release()
      held = row
      row.dataset.hold = hit?.closest('.folder-toggle') ? 'toggle' : 'row'
    },
    dispose: () => {
      release()
      list.removeEventListener('pointermove', onMove)
      list.removeEventListener('pointerleave', onLeave)
    }
  }
}

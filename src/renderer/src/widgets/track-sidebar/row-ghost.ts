// Неинтерактивная копия строки списка на заданной высоте: по ней проигрывается уход строки, которой в DOM уже нет.
export function rowGhost(node: HTMLElement, canvas: HTMLElement, top: number): HTMLElement {
  const ghost = node.cloneNode(true) as HTMLElement
  ghost.querySelectorAll('[data-row-id], [data-path], [data-folder-dir]').forEach((item) => {
    item.removeAttribute('data-row-id')
    item.removeAttribute('data-path')
    item.removeAttribute('data-folder-dir')
  })
  ghost.classList.remove('track-in', 'track-out')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  Object.assign(ghost.style, { position: 'absolute', left: '0', right: '0', top: `${top}px`, pointerEvents: 'none' })
  canvas.append(ghost)
  return ghost
}

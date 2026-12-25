// Эффект нажатия сжимает и смещает кнопку (18-platform-press.css). Если нажать у самого края, к моменту
// отпускания кнопка «уезжает» из-под курсора и браузер не создаёт click. Здесь такой клик восстанавливается:
// считается место кнопки в момент нажатия, а не после сжатия.
const PRESSABLE = 'button, a, [role="button"], [role="tab"], [role="switch"], [cmdk-item], .cmd-row'

export function keepPressClicks(): void {
  let pressed: { node: HTMLElement; rect: DOMRect; id: number } | null = null

  document.addEventListener('pointerdown', (event) => {
    pressed = null
    if (event.button !== 0 || !(event.target instanceof Element)) return
    const node = event.target.closest<HTMLElement>(PRESSABLE)
    // меню открываются уже по pointerdown: второй раз нажимать их нельзя
    if (!node || node.matches(':disabled, [aria-disabled="true"], [aria-haspopup="menu"]')) return
    pressed = { node, rect: node.getBoundingClientRect(), id: event.pointerId }
  }, true)

  document.addEventListener('pointercancel', () => { pressed = null }, true)

  document.addEventListener('pointerup', (event) => {
    const press = pressed
    pressed = null
    if (!press || event.pointerId !== press.id || !press.node.isConnected) return
    const { node, rect } = press
    const target = event.target
    // отпустили на самой кнопке — click придёт обычным путём
    if (!(target instanceof Node) || node.contains(target)) return
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
    // только фон или соседи кнопки: то, что открылось поверх неё, клик не «пробивает»
    const near = target.contains(node) || Boolean(node.parentElement?.parentElement?.contains(target))
    if (!inside || !near) return
    node.dispatchEvent(new MouseEvent('click', {
      bubbles: true, cancelable: true, detail: 1, clientX: event.clientX, clientY: event.clientY,
      ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, metaKey: event.metaKey, altKey: event.altKey
    }))
  }, true)
}

// Обводка фокуса нужна при навигации с клавиатуры. Chromium включает :focus-visible после любой клавиши,
// даже если элемент получил фокус щелчком мыши (F2, цифры и т. п.), поэтому способ ввода отслеживается здесь.
const NAV_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])

export function watchFocusModality(): void {
  const root = document.documentElement
  window.addEventListener('pointerdown', () => { root.dataset.input = 'pointer' }, true)
  window.addEventListener('keydown', (event) => {
    if (NAV_KEYS.has(event.key)) delete root.dataset.input
  }, true)
}

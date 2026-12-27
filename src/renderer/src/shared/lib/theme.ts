// Тема окна. Выбор (системная, светлая, тёмная) хранит main и передаёт в nativeTheme.themeSource,
// поэтому здесь достаточно следить за prefers-color-scheme: он меняется и от настройки, и от системы.
const CLICK_FRESH_MS = 2000
// Linux сообщает системную тему с задержкой: такую смену при запуске применяем без анимации.
const STARTUP_MS = 3000

export function initTheme(): void {
  const media = window.matchMedia('(prefers-color-scheme: light)')
  const root = document.documentElement
  let click = { x: 0, y: 0, at: -Infinity }
  const paint = () => {
    root.dataset.theme = media.matches ? 'light' : 'dark'
  }
  window.addEventListener('pointerdown', (event) => {
    click = { x: event.clientX, y: event.clientY, at: performance.now() }
  }, true)
  media.addEventListener('change', () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const starting = 'boot' in root.dataset || performance.now() < STARTUP_MS
    if (starting || still || document.hidden || typeof document.startViewTransition !== 'function') return paint()
    const fresh = performance.now() - click.at < CLICK_FRESH_MS
    const x = fresh ? click.x : window.innerWidth / 2
    const y = fresh ? click.y : window.innerHeight / 2
    root.style.setProperty('--theme-x', `${x}px`)
    root.style.setProperty('--theme-y', `${y}px`)
    root.style.setProperty('--theme-r', `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`)
    root.classList.add('theme-switching')
    void document.startViewTransition(paint).finished.finally(() => root.classList.remove('theme-switching'))
  })
  paint()
}

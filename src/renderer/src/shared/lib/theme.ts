// Тема окна. Выбор (системная, светлая, тёмная) хранит main и передаёт в nativeTheme.themeSource,
// поэтому здесь достаточно следить за prefers-color-scheme: он меняется и от настройки, и от системы.
// Linux сообщает системную тему с задержкой: такую смену при запуске применяем без анимации.
const STARTUP_MS = 3000

export function initTheme(): void {
  const media = window.matchMedia('(prefers-color-scheme: light)')
  const root = document.documentElement
  const paint = () => {
    root.dataset.theme = media.matches ? 'light' : 'dark'
  }
  media.addEventListener('change', () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const starting = 'boot' in root.dataset || performance.now() < STARTUP_MS
    if (starting || still || document.hidden || typeof document.startViewTransition !== 'function') return paint()
    root.classList.add('theme-switching')
    void document.startViewTransition(paint).finished.finally(() => root.classList.remove('theme-switching'))
  })
  paint()
}

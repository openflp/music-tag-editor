// Запуск и перезагрузка окна: интерфейс скрыт, пока не загрузятся шрифты и настройки и раскладка не встанет
// на место. Переходы в это время выключены (правила html[data-boot] в 01-base.css).
import { loadAppSettings } from '@/features/settings/app-settings'

const SETTLE_MS = 200
const LIMIT_MS = 1500 // интерфейс открывается в любом случае, даже если что-то не загрузилось

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

export function holdFirstPaint(): void {
  const root = document.documentElement
  root.dataset.boot = ''
  const reveal = () => delete root.dataset.boot
  window.setTimeout(reveal, LIMIT_MS)
  // пауза до ожидания шрифтов: их загрузка начинается только после первой отрисовки React
  void pause(0)
    .then(() => Promise.allSettled([document.fonts.ready, loadAppSettings()]))
    .then(() => pause(SETTLE_MS))
    .then(reveal)
}

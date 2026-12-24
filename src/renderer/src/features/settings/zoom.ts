// Масштаб интерфейса: одна точка изменения для клавиш, меню и окошка масштаба.
import { UI_SCALES } from '@shared/types'
import { getAppSettings, setAppSetting, subscribeAppSettings } from './app-settings'

export const ZOOM_EVENT = 'mte-zoom'

export function nextScale(current: number, direction: 1 | -1): number {
  const next = direction > 0 ? UI_SCALES.find((value) => value > current) : [...UI_SCALES].reverse().find((value) => value < current)
  return next ?? current
}

function apply(value: number): void {
  if (value !== getAppSettings().settings.uiScale) setAppSetting('uiScale', value)
  // Окошко показывается и на краю диапазона: видно, что дальше некуда.
  window.dispatchEvent(new CustomEvent(ZOOM_EVENT))
}

export function stepZoom(direction: 1 | -1): void {
  apply(nextScale(getAppSettings().settings.uiScale, direction))
}

export function resetZoom(): void {
  apply(100)
}

// CSS нужен масштаб там, где рядом стоят системные элементы, которые вместе со страницей не растут.
export function syncZoomVar(): () => void {
  const paint = () => document.documentElement.style.setProperty('--mte-zoom', String(getAppSettings().settings.uiScale / 100))
  paint()
  return subscribeAppSettings(paint)
}

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BrowserWindow } from 'electron'
import { setupTitlebarAndAttachToWindow } from 'custom-electron-titlebar/main'
import {
  TITLEBAR_OVERLAY_HEIGHT,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH
} from '@shared/titlebar'

const mainDir = fileURLToPath(new URL('.', import.meta.url))

export function resolveTitlebarThemePath(): string {
  const bundled = join(mainDir, 'titlebar.theme.json')
  if (existsSync(bundled)) return bundled
  return join(process.cwd(), 'electron/main/titlebar.theme.json')
}

export type OverlayColors = { color: string; symbolColor: string }

// custom-electron-titlebar при каждой смене фокуса окна присылает свои тёмные цвета кнопок (IPC update-window-controls),
// и в светлой теме за кнопками появлялся тёмный блок. Поэтому цвета из вызова не берутся: их всегда задаёт colors().
function pinTitlebarOverlay(window: BrowserWindow, colors: () => OverlayColors): void {
  if (process.platform !== 'win32' || typeof window.setTitleBarOverlay !== 'function') return
  const native = window.setTitleBarOverlay.bind(window)
  window.setTitleBarOverlay = () =>
    native({ ...colors(), height: Math.round(TITLEBAR_OVERLAY_HEIGHT * window.webContents.getZoomFactor()) })
  try {
    window.setTitleBarOverlay({})
  } catch {
    // Overlay exists only on Windows. Other platforms use the titlebar buttons.
  }
}

export function attachTitlebar(window: BrowserWindow, colors: () => OverlayColors): Promise<() => void> {
  pinTitlebarOverlay(window, colors)
  return setupTitlebarAndAttachToWindow(window, {
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    themeConfigPath: resolveTitlebarThemePath()
  })
}

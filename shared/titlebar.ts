export const TITLEBAR_BACKGROUND = '#1f1f1f'
export const TITLEBAR_FOREGROUND = '#f5f5f7'
export const TITLEBAR_HOVER = '#303030'
export const TITLEBAR_OVERLAY_HEIGHT = 34
/** Цвета окна вне CSS: совпадают с --panel, --bg и --text в tokens.css. */
export const WINDOW_COLORS = {
  dark: { panel: TITLEBAR_BACKGROUND, content: '#191919', symbol: TITLEBAR_FOREGROUND },
  light: { panel: '#eef0f5', content: '#ffffff', symbol: '#191c24' }
}
/** Кнопки справа (интерфейс, плеер) с зазорами и отступом: место резервируется заранее. */
export const TITLEBAR_PANEL_BUTTONS_WIDTH_PX = 92
export const TITLEBAR_OVERLAY_FALLBACK_PX = 138
export const WINDOW_MIN_WIDTH = 960
export const WINDOW_MIN_HEIGHT = 560

export const TITLEBAR_LEFT_ID = 'mte-titlebar-left'
export const TITLEBAR_CENTER_ID = 'mte-titlebar-center'
export const TITLEBAR_RIGHT_ID = 'mte-titlebar-right'

function region(id: string): HTMLDivElement {
  const existing = document.getElementById(id)
  if (existing instanceof HTMLDivElement) return existing
  const node = document.createElement('div')
  node.id = id
  return node
}

function isRegion(node: Element): boolean {
  return node.id === TITLEBAR_LEFT_ID || node.id === TITLEBAR_CENTER_ID || node.id === TITLEBAR_RIGHT_ID
}

function isDragRegion(node: { classList?: { contains: (name: string) => boolean } }): boolean {
  return Boolean(node.classList?.contains('cet-drag-region'))
}

export function titlebarOverlayWidthPx(windowWidth: number, areaX: number, areaWidth: number): number {
  return Math.max(0, Math.round(windowWidth - areaX - areaWidth))
}

export function titlebarInFlowWindowControlsPx(overlay: number, measuredControlsWidth: number): number {
  if (overlay > 0) return 0
  return Math.max(0, Math.round(measuredControlsWidth))
}

export function titlebarRightReservePx(settings: number, overlay: number, inFlowWindowControls: number): number {
  return settings + overlay + inFlowWindowControls
}

export function ensureTitlebarRegions(bar: HTMLElement): {
  left: HTMLDivElement
  center: HTMLDivElement
  right: HTMLDivElement
} {
  const left = region(TITLEBAR_LEFT_ID)
  const center = region(TITLEBAR_CENTER_ID)
  const right = region(TITLEBAR_RIGHT_ID)
  const icon = bar.querySelector('.cet-icon, .window-appicon')
  const controls = bar.querySelector('.cet-window-controls')
  if (icon instanceof HTMLElement && icon.parentElement !== left) left.prepend(icon)
  if (controls instanceof HTMLElement && controls.parentElement !== right) right.append(controls)
  const drag = bar.querySelector('.cet-drag-region')
  if (drag instanceof HTMLElement) {
    drag.style.display = ''
    drag.removeAttribute('aria-hidden')
    bar.prepend(drag)
  }
  for (const child of [...bar.children]) {
    if (!(child instanceof HTMLElement) || isRegion(child) || isDragRegion(child)) continue
    child.style.display = 'none'
    child.setAttribute('aria-hidden', 'true')
  }
  if (left.parentElement !== bar || center.parentElement !== bar || right.parentElement !== bar) {
    bar.append(left, center, right)
  } else if (left.nextElementSibling !== center || center.nextElementSibling !== right) {
    bar.append(left, center, right)
  }
  return { left, center, right }
}

export function syncTitlebarOverlayVars(
  root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement
): number {
  if (!root || typeof document === 'undefined') return TITLEBAR_OVERLAY_FALLBACK_PX
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText =
    'position:fixed;left:env(titlebar-area-x,0px);width:env(titlebar-area-width,100%);top:0;height:0;pointer-events:none;visibility:hidden'
  document.documentElement.append(probe)
  const overlayRaw = titlebarOverlayWidthPx(window.innerWidth, probe.offsetLeft, probe.offsetWidth)
  probe.remove()
  const platform = root.dataset.platform
  const controls = document.querySelector('.cet-window-controls')
  let measured = 0
  // Windows: кнопки всегда рисует ОС (overlay), встроенные скрыты в CSS навсегда: их показ даже на кадр сдвигает правую группу.
  // macOS: нативный светофор. Свои кнопки cet рисует только на Linux и других платформах.
  if (controls instanceof HTMLElement && platform !== 'win32' && platform !== 'darwin') {
    controls.style.display = ''
    controls.removeAttribute('aria-hidden')
    measured = controls.offsetWidth
  }
  const overlay = platform === 'win32' ? overlayRaw : 0
  const windowControls = titlebarInFlowWindowControlsPx(overlay, measured)
  // Ширину overlay на Windows пишет useStableOverlay (с проверкой на два кадра); здесь её трогаем только вне Windows.
  if (platform !== 'win32') root.style.setProperty('--mte-overlay-width', '0px')
  root.style.setProperty('--mte-panel-buttons-width', `${TITLEBAR_PANEL_BUTTONS_WIDTH_PX}px`)
  root.style.setProperty('--mte-window-controls-width', `${windowControls}px`)
  return overlay
}
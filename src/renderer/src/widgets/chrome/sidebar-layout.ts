const SIDEBAR_OPEN_KEY = 'mte.layout.sidebarOpen'
const PLAYER_OPEN_KEY = 'mte.layout.playerOpen'
const RIGHT_PANEL_OPEN_KEY = 'mte.layout.rightPanelOpen'
const SIDEBAR_WIDTH_KEY = 'mte.layout.sidebarWidth'

export const SIDEBAR_WIDTH_DEFAULT = 300

function readFlag(key: string): boolean {
  try {
    const raw = localStorage.getItem(key)
    if (raw === '0') return false
    if (raw === '1') return true
  } catch {
    // private mode / missing storage
  }
  return true
}

function writeFlag(key: string, open: boolean): void {
  try {
    localStorage.setItem(key, open ? '1' : '0')
  } catch {
    // ignore
  }
}

export const readSidebarOpen = (): boolean => readFlag(SIDEBAR_OPEN_KEY)
export const writeSidebarOpen = (open: boolean): void => writeFlag(SIDEBAR_OPEN_KEY, open)

// Сайдбар без записи открыт. Плеер без записи закрыт: явные «1» и «0» те же, запасной вариант другой.
export function readPlayerOpen(): boolean {
  try {
    const raw = localStorage.getItem(PLAYER_OPEN_KEY)
    if (raw === '0') return false
    if (raw === '1') return true
  } catch {
    // private mode / missing storage
  }
  return false
}

export const writePlayerOpen = (open: boolean): void => writeFlag(PLAYER_OPEN_KEY, open)

// Правая панель без записи закрыта.
export function readRightPanelOpen(): boolean {
  try {
    return localStorage.getItem(RIGHT_PANEL_OPEN_KEY) === '1'
  } catch {
    return false
  }
}

export const writeRightPanelOpen = (open: boolean): void => writeFlag(RIGHT_PANEL_OPEN_KEY, open)

// Raw value: SidebarResizer clamps it to its own min/max on mount.
export function readSidebarWidth(): number {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
    if (Number.isFinite(value) && value > 0) return Math.round(value)
  } catch {
    // private mode / missing storage
  }
  return SIDEBAR_WIDTH_DEFAULT
}

export function writeSidebarWidth(width: number): void {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(width)))
  } catch {
    // ignore
  }
}
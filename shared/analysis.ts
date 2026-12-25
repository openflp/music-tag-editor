export const ANALYSIS_RATE = 44100
export const SLICE_MIN_SEC = 60
export const SLICE_MAX_SEC = 90
const SLICE_SEC = 75

export interface AnalysisResult {
  bpm: number
  key: string
  scale: 'major' | 'minor'
  camelot: string
  initialKey: string
  /** Отклонение строя от A = 440 Гц в центах, [-50, 50). null — не удалось определить; undefined — ещё не считали. */
  detune?: number | null
}

export interface StoredRhythm {
  bpm: number | null
  initialKey: string
}

export function sliceWindow(durationSec: number): { startSec: number; lengthSec: number } {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return { startSec: 0, lengthSec: 0 }
  if (durationSec <= SLICE_MAX_SEC) return { startSec: 0, lengthSec: durationSec }
  const lengthSec = Math.min(SLICE_MAX_SEC, Math.max(SLICE_MIN_SEC, SLICE_SEC))
  return { startSec: (durationSec - lengthSec) / 2, lengthSec }
}

export function roundBpm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value * 10) / 10
}

/**
 * Большинство треков сведено на целом темпе (140, а не 139.9). Если оценка ближе чем на 0.25 BPM
 * к целому — берём целое; дробные темпы (87.5, 128.4) остаются как есть.
 */
export function snapBpm(value: number): number {
  const rounded = roundBpm(value)
  if (!rounded) return 0
  const whole = Math.round(rounded)
  return Math.abs(rounded - whole) <= 0.25 ? whole : rounded
}

const A4_HZ = 440

/**
 * Опорная частота «ля» в Гц → отклонение от 440 Гц в центах. Оценка строя определена с точностью до
 * полутона (−40 и +60 центов неотличимы), поэтому результат сворачивается в диапазон [−50, 50).
 */
export function centsFromHz(hz: number): number | null {
  if (!Number.isFinite(hz) || hz <= 0) return null
  const cents = 1200 * Math.log2(hz / A4_HZ)
  const folded = ((((cents + 50) % 100) + 100) % 100) - 50
  const rounded = Math.round(folded)
  // −50 и +50 — одна и та же точка; показываем её как −50
  return rounded === 50 ? -50 : rounded
}

export function formatDetune(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return ''
  const hz = A4_HZ * 2 ** (cents / 1200)
  const sign = cents > 0 ? '+' : cents < 0 ? '−' : ''
  return `${sign}${Math.abs(cents)} ¢ (A = ${hz.toFixed(1)} Hz)`
}

export function partsOf(raw: string): { key: string; scale: 'major' | 'minor' } {
  const text = raw.trim().replace(/♯/g, '#').replace(/♭/g, 'b')
  if (/^\d{1,2}[ab]$/i.test(text)) {
    return { key: text.toUpperCase(), scale: /a$/i.test(text) ? 'minor' : 'major' }
  }
  const minor = /(?:minor|min|m)$/i.test(text)
  const key = text
    .replace(/\s*(major|minor|maj|min)$/i, '')
    .replace(/m$/i, '')
    .trim()
  return { key, scale: minor ? 'minor' : 'major' }
}

export function initialKeyOf(key: string, scale: string): string {
  const root = key.trim()
  if (!root) return ''
  if (/^\d{1,2}[ab]$/i.test(root)) return root.toUpperCase()
  return scale === 'minor' ? `${root}m` : root
}

export function displayKey(raw: string): string {
  const text = raw.trim()
  if (!text) return ''
  const normalized = text.replace(/♯/g, '#').replace(/♭/g, 'b')
  if (/^\d{1,2}[ab]$/i.test(normalized)) return normalized.toUpperCase()
  const { key, scale } = partsOf(text)
  if (!key) return text
  return `${key} ${scale}`
}

/** Файлы длиннее не анализируются: декодер разворачивает весь файл в памяти, а не только нужный отрезок. */
export const ANALYSIS_MAX_SEC = 20 * 60

/** AIFF и WMA редактируются, но декодеры Chromium их не читают. */
export function isDecodable(filePath: string): boolean {
  return !/\.(aiff?|wma)$/i.test(filePath)
}

// Шрифт интерфейса: хранится в localStorage, чтобы примениться до первого кадра.
import { useSyncExternalStore } from 'react'

const KEY = 'mte.font'
const FALLBACK = '"Segoe UI", system-ui, sans-serif'

export const FONTS = [
  { id: 'inter', name: 'Inter', stack: `Inter, ${FALLBACK}` },
  { id: 'system', name: '', stack: `"MTE Segoe", system-ui, ${FALLBACK}` },
  { id: 'arial', name: 'Arial', stack: `"MTE Arial", Arial, ${FALLBACK}` },
  { id: 'verdana', name: 'Verdana', stack: `"MTE Verdana", Verdana, ${FALLBACK}` },
  { id: 'tahoma', name: 'Tahoma', stack: `"MTE Tahoma", Tahoma, ${FALLBACK}` },
  { id: 'georgia', name: 'Georgia', stack: `"MTE Georgia", Georgia, serif` }
] as const

export type FontId = (typeof FONTS)[number]['id']

function read(): FontId {
  try {
    const raw = localStorage.getItem(KEY)
    return FONTS.find((item) => item.id === raw)?.id ?? 'inter'
  } catch {
    return 'inter'
  }
}

let current: FontId = 'inter'
const listeners = new Set<() => void>()

function paint(): void {
  const font = FONTS.find((item) => item.id === current) ?? FONTS[0]
  document.documentElement.style.setProperty('--font', font.stack)
}

export function initFont(): void {
  current = read()
  paint()
}

export function setFont(next: FontId): void {
  current = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    /* storage can be unavailable */
  }
  paint()
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useFont(): FontId {
  return useSyncExternalStore(subscribe, () => current, () => current)
}

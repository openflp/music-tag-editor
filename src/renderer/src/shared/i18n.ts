import { useSyncExternalStore } from 'react'
import { packFor, translate, type LocaleId, type Pack } from '@shared/i18n'
import { applyLanguagePack, parseLanguagePack, type LanguagePack } from '@shared/language-pack'

const KEY = 'mte.locale'
const PACKS_KEY = 'mte.languagePacks'
const MAX_PACKS = 8

export type ActiveLocale = LocaleId | `pack:${string}`

const DEFAULT_LOCALE: LocaleId = 'en'

function installerLocale(): LocaleId | null {
  const value = typeof window === 'undefined' ? null : window.musicTagEditor?.installLocale
  return value === 'ru' || value === 'en' ? value : null
}

function readPacks(): LanguagePack[] {
  try {
    const raw = localStorage.getItem(PACKS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const packs: LanguagePack[] = []
    for (const item of parsed) {
      try {
        packs.push(parseLanguagePack(item))
      } catch {
        /* skip a damaged pack */
      }
    }
    return packs.slice(0, MAX_PACKS)
  } catch {
    return []
  }
}

function readLocale(packs: LanguagePack[]): ActiveLocale {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === 'en' || raw === 'ru') return raw
    if (raw?.startsWith('pack:') && packs.some((item) => `pack:${item.id}` === raw)) return raw as ActiveLocale
  } catch {
    /* storage can be unavailable */
  }
  // Выбора пользователя ещё нет: язык из установщика, иначе английский.
  return installerLocale() ?? DEFAULT_LOCALE
}

let packs = readPacks()
let current: ActiveLocale = readLocale(packs)

interface LocaleSnap {
  locale: ActiveLocale
  revision: number
}

let snapshot: LocaleSnap = { locale: current, revision: 0 }
const serverSnapshot: LocaleSnap = { locale: DEFAULT_LOCALE, revision: 0 }
const listeners = new Set<() => void>()

function publish(): void {
  snapshot = { locale: current, revision: snapshot.revision + 1 }
  listeners.forEach((listener) => listener())
}

function storePacks(): void {
  try {
    localStorage.setItem(PACKS_KEY, JSON.stringify(packs))
  } catch {
    /* storage can be unavailable */
  }
}

export function languagePacks(): LanguagePack[] {
  return packs
}

export function menuLocaleOf(next: ActiveLocale = current): LocaleId {
  if (next === 'en' || next === 'ru') return next
  const found = packs.find((item) => `pack:${item.id}` === next)
  return found?.base ?? DEFAULT_LOCALE
}

/** Тег языка для Intl и localeCompare: «pack:zh-cn» они не принимают. Неизвестный id пакета заменяется базовым языком. */
export function intlLocale(): string {
  if (current === 'ru' || current === 'en') return current
  const tag = current.slice(5)
  try {
    if (Intl.Collator.supportedLocalesOf(tag).length) return tag
  } catch {
    /* id пакета не обязан быть тегом языка */
  }
  return menuLocaleOf()
}

function applyDocument(next: ActiveLocale): void {
  const menu = menuLocaleOf(next)
  const lang = next === 'ru' || next === 'en' ? next : next.slice(5)
  document.documentElement.lang = lang
  window.dispatchEvent(new CustomEvent('mte-locale', { detail: menu }))
  void window.musicTagEditor?.setLocale(menu)
}

export function getLocale(): ActiveLocale {
  return current
}

function packForActive(locale: ActiveLocale): Pack {
  if (locale === 'ru' || locale === 'en') return packFor(locale)
  const found = packs.find((item) => `pack:${item.id}` === locale)
  if (!found) return packFor(DEFAULT_LOCALE)
  return applyLanguagePack(found.base, found.strings)
}

export function getPack(): Pack {
  return packForActive(current)
}

export function tr(message: string): string {
  return translate(message, menuLocaleOf(), getPack())
}

export function fileWord(count: number, pack: Pack = getPack()): string {
  if (pack.fileFew === pack.fileMany) return count === 1 ? pack.fileOne : pack.fileMany
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return pack.fileOne
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return pack.fileFew
  return pack.fileMany
}

export function setLocale(next: ActiveLocale): void {
  if (next !== 'ru' && next !== 'en' && !packs.some((item) => `pack:${item.id}` === next)) return
  current = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    /* storage can be unavailable */
  }
  applyDocument(next)
  publish()
}

export function saveLanguagePack(pack: LanguagePack): LanguagePack {
  const clean = parseLanguagePack(pack)
  packs = [clean, ...packs.filter((item) => item.id !== clean.id)].slice(0, MAX_PACKS)
  storePacks()
  publish()
  return clean
}

export function removeLanguagePack(id: string): void {
  packs = packs.filter((item) => item.id !== id)
  storePacks()
  if (current === `pack:${id}`) {
    current = installerLocale() ?? DEFAULT_LOCALE
    try {
      localStorage.setItem(KEY, current)
    } catch {
      /* storage can be unavailable */
    }
    applyDocument(current)
  }
  publish()
}

export function syncLocale(): void {
  applyDocument(current)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot(): LocaleSnap {
  return snapshot
}

export function useI18n(): { locale: ActiveLocale; pack: Pack; setLocale: (next: ActiveLocale) => void } {
  const snap = useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot)
  return { locale: snap.locale, pack: packForActive(snap.locale), setLocale }
}

if (typeof document !== 'undefined') document.documentElement.lang = current === 'ru' || current === 'en' ? current : current.slice(5)
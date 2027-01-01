import { RELEASES_URL } from './types'

export interface ReleaseInfo {
  version: string
  tag: string
  publishedAt: string
  prerelease: boolean
  /** Название релиза, как его дал автор. */
  name?: string
  /** Описание релиза в Markdown. */
  notes?: string
}

const NAME_LIMIT = 120
const NOTES_LIMIT = 8000

const VERSION = /^v?(\d+(?:\.\d+){0,3})(?:[.-][A-Za-z0-9.]+)?$/
const TAG = /^[A-Za-z0-9._+-]{1,64}$/

export function compareVersions(left: string, right: string): number {
  const a = left.split('.')
  const b = right.split('.')
  const count = Math.max(a.length, b.length)
  for (let index = 0; index < count; index += 1) {
    const delta = part(a[index]) - part(b[index])
    if (delta !== 0) return delta > 0 ? 1 : -1
  }
  return 0
}

function part(value: string | undefined): number {
  const match = value ? /^(\d+)/.exec(value) : null
  return match ? Number(match[1]) : 0
}

export function hasNewer(current: string, versions: readonly ReleaseInfo[]): boolean {
  return versions.some((item) => !item.prerelease && compareVersions(item.version, current) > 0)
}

export function parseReleaseList(payload: unknown): ReleaseInfo[] {
  if (!Array.isArray(payload)) return []
  const out: ReleaseInfo[] = []
  const seen = new Set<string>()
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (row.draft === true) continue
    const raw = typeof row.tag_name === 'string' ? row.tag_name : typeof row.name === 'string' ? row.name : ''
    const version = versionOf(raw)
    if (!version || seen.has(version)) continue
    seen.add(version)
    const published = typeof row.published_at === 'string' ? row.published_at : ''
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, NAME_LIMIT) : ''
    const notes = typeof row.body === 'string' ? row.body.trim().slice(0, NOTES_LIMIT) : ''
    out.push({
      ...(name && name !== raw.trim() ? { name } : {}),
      ...(notes ? { notes } : {}),
      version,
      tag: raw.trim(),
      publishedAt: /^\d{4}-\d{2}-\d{2}/.test(published) ? published : '',
      prerelease: row.prerelease === true
    })
  }
  out.sort((left, right) => compareVersions(right.version, left.version))
  return out.slice(0, 20)
}

function versionOf(raw: string): string | null {
  const tag = raw.trim()
  if (!TAG.test(tag) || !VERSION.test(tag)) return null
  return tag.replace(/^v/i, '')
}

const RELEASE_API = 'https://api.github.com/repos/openflp/music-tag-editor/'

export function isReleaseApiUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.origin === 'https://api.github.com' && url.pathname.startsWith('/repos/openflp/music-tag-editor/')
  } catch {
    return false
  }
}

export function releaseResponse(status: number, finalUrl: string): 'empty' | 'json' | 'reject' {
  if (finalUrl !== '' && !isReleaseApiUrl(finalUrl)) return 'reject'
  if (status === 404) return 'empty'
  if (status >= 200 && status < 300) return 'json'
  return 'reject'
}

export const RELEASES_API = `${RELEASE_API}releases?per_page=20`
export const TAGS_API = `${RELEASE_API}tags?per_page=20`

const FEED_ORIGIN = 'https://github.com'
const FEED_ROOT = '/openflp/music-tag-editor/'

export const RELEASES_ATOM = `${FEED_ORIGIN}${FEED_ROOT}releases.atom`
export const TAGS_ATOM = `${FEED_ORIGIN}${FEED_ROOT}tags.atom`

export function isReleaseFeedUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.origin === FEED_ORIGIN && (url.pathname === `${FEED_ROOT}releases.atom` || url.pathname === `${FEED_ROOT}tags.atom`)
  } catch {
    return false
  }
}

export function feedResponse(status: number, finalUrl: string): 'empty' | 'xml' | 'reject' {
  if (finalUrl !== '' && !isReleaseFeedUrl(finalUrl)) return 'reject'
  if (status === 404) return 'empty'
  if (status >= 200 && status < 300) return 'xml'
  return 'reject'
}

const ATOM_LIMIT = 500_000
const RELEASE_HREF = /^https:\/\/github\.com\/openflp\/music-tag-editor\/releases\/tag\/([^/?#]+)$/
const STABLE_TAG = /^v?\d+(?:\.\d+){0,3}$/i

/** Список из Atom-ленты релизов или тегов. null — это не лента GitHub. */
export function parseAtomFeed(xml: string): ReleaseInfo[] | null {
  if (typeof xml !== 'string' || xml.length === 0 || xml.length > ATOM_LIMIT) return null
  if (!xml.includes('<feed') || !xml.includes('http://www.w3.org/2005/Atom')) return null
  const rows: { tag_name: string; name: string; body: string; published_at: string; prerelease: boolean; draft: boolean }[] = []
  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const block = match[1] ?? ''
    const href = decodeXml(/<link\b[^>]*\bhref="([^"]+)"/i.exec(block)?.[1] ?? '')
    const tag = tagFromHref(href)
    if (!tag) continue
    const published = /<updated>([^<]*)<\/updated>/i.exec(block)?.[1]?.trim() ?? ''
    const name = decodeXml(/<title>([^<]*)<\/title>/i.exec(block)?.[1] ?? '')
    const body = htmlToMarkdown(decodeXml(/<content\b[^>]*>([\s\S]*?)<\/content>/i.exec(block)?.[1] ?? ''))
    rows.push({ tag_name: tag, name, body, published_at: published, prerelease: !STABLE_TAG.test(tag), draft: false })
  }
  return parseReleaseList(rows)
}

/** В ленте описание лежит готовым HTML: возвращаем ему разметку Markdown, остальные теги убираем. */
function htmlToMarkdown(html: string): string {
  return decodeXml(
    html
      .replace(/\n\s*(?=<)/g, '')
      .replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
      .replace(/<img\b[^>]*\bsrc="([^"]*)"[^>]*>/gi, '![]($1)')
      .replace(/<h[1-6]\b[^>]*>/gi, '\n## ')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<\/?(?:strong|b)>/gi, '**')
      .replace(/<\/?code>/gi, '`')
      .replace(/<br\s*\/?>|<\/(?:p|h[1-6]|ul|ol|pre|div)>/gi, '\n\n')
      .replace(/<[^>]*>/g, '')
  ).replace(/\n{3,}/g, '\n\n').trim()
}

function tagFromHref(href: string): string {
  const match = RELEASE_HREF.exec(href)
  if (!match?.[1]) return ''
  try {
    return decodeURIComponent(match[1])
  } catch {
    return ''
  }
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&(?:apos|#39);/g, "'")
}

/** Страница одного релиза. Чужой адрес и не-тег сюда не проходят. */
export function releasePageUrl(tag: string): string | null {
  const clean = tag.trim()
  if (!TAG.test(clean) || !VERSION.test(clean)) return null
  return `${RELEASES_URL}/tag/${encodeURIComponent(clean)}`
}

/** Состояние скачивания обновления из приложения. */
export type UpdateState =
  | { status: 'unsupported' | 'idle' | 'error' }
  | { status: 'downloading'; percent: number }
  | { status: 'ready' | 'installing'; version: string }

/** Версии ниже этой не рекомендуются (0.1.0–0.1.3). */
export const FIRST_RECOMMENDED_VERSION = '0.2.0'

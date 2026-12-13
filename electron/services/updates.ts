import { net } from 'electron'
import { RELEASES_API, RELEASES_ATOM, TAGS_API, TAGS_ATOM, feedResponse, isReleaseApiUrl, isReleaseFeedUrl, parseAtomFeed, parseReleaseList, releaseResponse, type ReleaseInfo } from '@shared/update'

const HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'MusicTagEditor'
}

const FAIL = 'Не удалось проверить обновления'
const CACHE_MS = 5 * 60 * 1000
// После неудачной проверки повторный запрос в течение этого времени сразу отклоняется: иначе частые нажатия
// «Проверить» без сети или при лимите GitHub (60 запросов в час без токена) только множат неудачные обращения.
const FAIL_COOLDOWN_MS = 15 * 1000

let cached: { at: number; versions: ReleaseInfo[] } | null = null
let pending: Promise<ReleaseInfo[]> | null = null
let failedAt = 0

async function readJson(url: string): Promise<unknown> {
  if (!isReleaseApiUrl(url)) throw new Error(FAIL)
  const response = await net.fetch(url, { headers: HEADERS, redirect: 'error', signal: AbortSignal.timeout(12000) })
  const gate = releaseResponse(response.status, response.url)
  if (gate === 'empty') return []
  if (gate === 'reject') throw new Error(FAIL)
  return response.json() as Promise<unknown>
}

async function readApi(url: string): Promise<ReleaseInfo[] | null> {
  try {
    return parseReleaseList(await readJson(url))
  } catch {
    return null
  }
}

async function readFeed(url: string): Promise<ReleaseInfo[] | null> {
  if (!isReleaseFeedUrl(url)) return null
  try {
    const response = await net.fetch(url, { headers: { 'User-Agent': 'MusicTagEditor' }, redirect: 'error', signal: AbortSignal.timeout(12000) })
    const gate = feedResponse(response.status, response.url)
    if (gate === 'empty') return []
    if (gate === 'reject') return null
    return parseAtomFeed(await response.text())
  } catch {
    return null
  }
}

async function loadVersions(): Promise<ReleaseInfo[]> {
  const releases = await readApi(RELEASES_API)
  if (releases?.length) return releases
  if (releases) {
    const tags = await readApi(TAGS_API)
    if (tags) return tags
  }
  const feed = (await readFeed(RELEASES_ATOM)) ?? (await readFeed(TAGS_ATOM))
  if (feed) return feed
  throw new Error(FAIL)
}

export function fetchVersions(): Promise<ReleaseInfo[]> {
  if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.versions)
  if (!pending && failedAt && Date.now() - failedAt < FAIL_COOLDOWN_MS) return Promise.reject(new Error(FAIL))
  if (!pending) {
    pending = loadVersions()
      .then((versions) => {
        cached = { at: Date.now(), versions }
        failedAt = 0
        return versions
      })
      .catch((error: unknown) => {
        failedAt = Date.now()
        throw error
      })
      .finally(() => {
        pending = null
      })
  }
  return pending
}

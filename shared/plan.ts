import { unsupportedFields } from './extra-tags'
import { EXTRA_FIELDS } from './extra-tags'
import { expandOperators, fileName, fileParts, hasNumberToken, resolveTarget, sameFilePath, shuffleNumbers, type FileNamePlan } from './filename'
import { fieldLabels } from './field-labels'
import { packFor } from './i18n'
import { APPLY_FIELDS, SOLO_FIELDS, type CoverArt, type TagField, type TrackTags, type WriteJob } from './types'

export interface PlanTrack {
  path: string
  error?: string
  original: TrackTags
  draft: TrackTags
  originalCover: CoverArt | null
  draftCover: CoverArt | null
}

export interface PlanState {
  applyAll: Record<(typeof APPLY_FIELDS)[number], boolean>
  applyValues: TrackTags
  applyCover: boolean
  sharedCover: CoverArt | null
  fileName?: FileNamePlan
}

const FIELD_LABEL = fieldLabels(packFor('ru'))

export interface WriteChange {
  path: string
  name: string
  lines: string[]
}

// Операторы раскрываются во всех строковых тегах, включая дополнительные.
const TEXT_FIELDS = ['title', 'artist', 'album', 'albumArtist', 'genre', 'comment', 'lyrics', ...EXTRA_FIELDS] as const

// Операторы раскрываются только в том, что задал пользователь: в изменённых полях и в полях «для всех».
// «%title%», уже лежащий в теге файла, — это текст, а не команда.
function userSet(tags: TrackTags, field: (typeof TEXT_FIELDS)[number], original: TrackTags, state: PlanState): boolean {
  if ((APPLY_FIELDS as readonly string[]).includes(field) && state.applyAll[field as (typeof APPLY_FIELDS)[number]]) return true
  return !sameValue(tags[field] ?? null, original[field] ?? null)
}

const usesNumber = (track: PlanTrack, state: PlanState): boolean => {
  const tags = overlayTags(track, state)
  return TEXT_FIELDS.some((field) => {
    const value = tags[field]
    return typeof value === 'string' && value.includes('%') && hasNumberToken(value) && userSet(tags, field, track.original, state)
  })
}

export function numberingActive(tracks: PlanTrack[], state: PlanState): boolean {
  if (hasFixed(state.fileName?.fixed)) return true
  if (hasNumberToken(state.fileName?.mask ?? '') || hasNumberToken(state.fileName?.directory ?? '')) return true
  for (const field of APPLY_FIELDS) {
    if (state.applyAll[field] && hasNumberToken(String(state.applyValues[field] ?? ''))) return true
  }
  return tracks.some((track) => !track.error && usesNumber(track, state))
}

function hasFixed(fixed: Record<string, string> | undefined): boolean {
  return Object.values(fixed ?? {}).some((value) => value.trim())
}

/** Есть ли %n% в тегах, которые получит файл: в своих или в применённых «для всех». */
function needsNumber(track: PlanTrack, state: PlanState): boolean {
  return hasNumberToken(state.fileName?.directory ?? '') || usesNumber(track, state)
}

/** Поля «для всех», в которых стоит %n%: у каждого файла из них получается своё значение. */
export function numberedFields(state: PlanState): (typeof APPLY_FIELDS)[number][] {
  return APPLY_FIELDS.filter((field) => state.applyAll[field] && hasNumberToken(String(state.applyValues[field] ?? '')))
}

function fileScope(track: PlanTrack, state: PlanState): boolean {
  const plan = state.fileName
  if (plan?.fixed?.[track.path]?.trim()) return true
  if (!plan || plan.all !== false) return true
  if ((plan.selected ?? []).includes(track.path)) return true
  return needsNumber(track, state)
}

function withFixed(numbers: Record<string, string>, fixed: Record<string, string> | undefined): Record<string, string> {
  const next = { ...numbers }
  for (const [path, value] of Object.entries(fixed ?? {})) {
    const clean = value.trim()
    if (clean) next[path] = clean
  }
  return next
}

export function preparePlan(tracks: PlanTrack[], state: PlanState): PlanState {
  if (!state.fileName || state.fileName.numbers) return state
  const auto = numberingActive(tracks, { ...state, fileName: { ...state.fileName, fixed: undefined } })
  const fixed = hasFixed(state.fileName.fixed)
  if (!auto && !fixed) return state
  const paths = tracks.filter((track) => !track.error && (auto ? fileScope(track, state) : Boolean(state.fileName?.fixed?.[track.path]?.trim()))).map((track) => track.path)
  const numbers = auto ? shuffleNumbers(paths, state.fileName.seed ?? 1, { start: state.fileName.start, width: state.fileName.width }) : {}
  const all = withFixed(numbers, state.fileName.fixed)
  // done отключает только повторное переименование. Номер остаётся, если без него в тег ушло бы буквальное %n%.
  const done = new Set(state.fileName.done ?? [])
  if (done.size) for (const track of tracks) if (done.has(track.path) && !needsNumber(track, state)) delete all[track.path]
  return {
    ...state,
    fileName: { ...state.fileName, numbers: all }
  }
}

/** Поля, которые пользователь успел изменить, пока шла запись, остаются за ним; остальные берут записанное. */
export function settleDraft(current: TrackTags, sent: TrackTags, patch: WriteJob['patch']): TrackTags {
  const next = { ...current }
  for (const field of Object.keys(patch) as TagField[]) {
    if (sameValue(current[field], sent[field])) Object.assign(next, { [field]: patch[field] })
  }
  return next
}

function assignApply<K extends (typeof APPLY_FIELDS)[number]>(tags: TrackTags, field: K, value: TrackTags[K]): void {
  tags[field] = value
}

function overlayTags(track: PlanTrack, state: PlanState): TrackTags {
  const tags = { ...track.draft }
  for (const field of APPLY_FIELDS) {
    if (state.applyAll[field]) assignApply(tags, field, state.applyValues[field])
  }
  return tags
}

export function shownText(value: string, tags: TrackTags, sourcePath: string, number?: string, tokens?: Record<string, string>, off?: readonly string[]): string {
  const expanded = expandOperators(value, tags, sourcePath, number, tokens, false, off).trim()
  return expanded || value.trim()
}

function stampTags(track: PlanTrack, state: PlanState, tags: TrackTags, number: string | undefined, keepTrack: boolean): TrackTags {
  const { tokens, off } = state.fileName ?? {}
  const sourcePath = track.path
  const next = { ...tags }
  for (const field of TEXT_FIELDS) {
    const value = next[field]
    if (typeof value !== 'string' || !value.includes('%') || !userSet(tags, field, track.original, state)) continue
    const expanded = expandOperators(value, tags, sourcePath, number, tokens, false, off)
    if (expanded !== value) next[field] = expanded
  }
  if (!number || keepTrack) return next
  const parsed = Number(number)
  if (Number.isInteger(parsed)) next.trackNumber = parsed
  return next
}

function namePlan(state: PlanState): FileNamePlan | undefined {
  const plan = state.fileName
  if (!plan?.numbers || hasNumberToken(plan.mask) || hasNumberToken(plan.directory) || plan.off?.includes('n')) return plan
  const mask = plan.mask.trim()
  return { ...plan, mask: mask ? `%n% ${mask}` : '%n% %filename%' }
}

export function shownTrackTitle(track: PlanTrack, state: PlanState): string {
  const tags = overlayTags(track, state)
  const title = userSet(tags, 'title', track.original, state) ? shownText(tags.title, tags, track.path, state.fileName?.numbers?.[track.path], state.fileName?.tokens, state.fileName?.off) : tags.title.trim()
  if (title) return title
  return fileName(resolveTarget(track.path, writtenTags(track, state), namePlan(state)) ?? track.path)
}

export function shownTrackArtist(track: PlanTrack, state: PlanState): string {
  const tags = overlayTags(track, state)
  if (!userSet(tags, 'artist', track.original, state)) return tags.artist.trim()
  return shownText(tags.artist, tags, track.path, state.fileName?.numbers?.[track.path], state.fileName?.tokens, state.fileName?.off)
}

export function writtenTags(track: PlanTrack, state: PlanState): TrackTags {
  const tags = overlayTags(track, state)
  // у уже переименованного файла номер дорожки записан: правку пользователя не перетираем
  return stampTags(track, state, tags, state.fileName?.numbers?.[track.path], state.fileName?.done?.includes(track.path) === true)
}

export interface PreviewWords {
  empty: string
  coverRemove: string
  coverReplace: string
  name: string
  folder: string
  fields: Record<TagField, string>
}

const PREVIEW_RU: PreviewWords = {
  empty: 'пусто',
  coverRemove: 'Обложка: удалить',
  coverReplace: 'Обложка: заменить',
  name: 'Имя',
  folder: 'Папка',
  fields: FIELD_LABEL
}

function shown(value: string | number | null, empty: string): string {
  if (value === null || value === '') return empty
  return String(value)
}

export function sameValue(a: string | number | null, b: string | number | null): boolean {
  if (typeof a === 'string' || typeof b === 'string') return String(a ?? '') === String(b ?? '')
  return a === b
}

export function coverSame(a: CoverArt | null, b: CoverArt | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  // у обеих есть отпечаток — сравниваем его (равный key = те же байты), без base64
  if (a.key && b.key) return a.key === b.key
  // заглушка без отпечатка для сравнения не годится: считаем обложки разными
  if (a.lazy || b.lazy) return false
  return a.mime === b.mime && a.dataBase64 === b.dataBase64
}

export function tagsEqual(a: TrackTags, b: TrackTags): boolean {
  const fields: TagField[] = [...SOLO_FIELDS, ...APPLY_FIELDS]
  return fields.every((field) => sameValue(a[field], b[field]))
}

function setPatch<K extends TagField>(patch: WriteJob['patch'], field: K, value: TrackTags[K]): void {
  patch[field] = value
}

export function buildJob(track: PlanTrack, state: PlanState): WriteJob | null {
  if (track.error) return null
  const patch: WriteJob['patch'] = {}
  const next = writtenTags(track, state)

  // P21: поле, которого нет в формате, не пишется и не считается изменением
  const unsupported = unsupportedFields(track.path)
  for (const field of [...SOLO_FIELDS, ...APPLY_FIELDS]) {
    if (unsupported.includes(field)) continue
    if (!sameValue(next[field], track.original[field])) setPatch(patch, field, next[field])
  }

  let cover: CoverArt | null | undefined
  if (state.applyCover) {
    if (!coverSame(state.sharedCover, track.originalCover)) cover = state.sharedCover
  } else if (!coverSame(track.draftCover, track.originalCover)) {
    cover = track.draftCover
  }

  const target = resolveTarget(track.path, next, namePlan(state))
  if (Object.keys(patch).length === 0 && cover === undefined && !target) return null
  const job: WriteJob = { path: track.path, patch }
  if (cover !== undefined) job.cover = cover
  if (target) job.targetPath = target
  return job
}

function previewChange(track: PlanTrack, plan: PlanState, words: PreviewWords): WriteChange | null {
  const job = buildJob(track, plan)
  if (!job) return null
  {
    const lines: string[] = []
    for (const field of [...SOLO_FIELDS, ...APPLY_FIELDS]) {
      if (job.patch[field] === undefined) continue
      lines.push(`${words.fields[field]}: ${shown(track.original[field], words.empty)} → ${shown(job.patch[field] ?? null, words.empty)}`)
    }
    if (job.cover === null) lines.push(words.coverRemove)
    else if (job.cover) lines.push(words.coverReplace)
    if (job.targetPath) {
      const from = fileParts(track.path)
      const to = fileParts(job.targetPath)
      const platform = plan.fileName?.platform
      if (`${from.stem}${from.ext}` !== `${to.stem}${to.ext}`) {
        lines.push(`${words.name}: ${from.stem}${from.ext} → ${to.stem}${to.ext}`)
      }
      if (!sameFilePath(from.dir, to.dir, platform)) lines.push(`${words.folder}: ${to.dir}`)
    }
    return { path: track.path, name: fileName(track.path), lines }
  }
}

export function previewJobs(tracks: PlanTrack[], state: PlanState, words: PreviewWords = PREVIEW_RU): WriteChange[] {
  const plan = preparePlan(tracks, state)
  const changes: WriteChange[] = []
  for (const track of tracks) {
    const change = previewChange(track, plan, words)
    if (change) changes.push(change)
  }
  return changes
}

export interface PreviewChunking {
  /** Сколько треков обрабатывать между уступками потоку. */
  step?: number
  /** Уступить потоку (кадр отрисовки): без этого окно не перерисовывается и не реагирует. */
  yieldNow: () => Promise<void>
  onProgress?: (done: number, total: number) => void
  /** Вызывается после каждого куска с накопленным списком: интерфейс показывает готовое, пока считается остальное. */
  onPartial?: (changes: WriteChange[]) => void
  cancelled?: () => boolean
}

/** То же, что previewJobs, но кусками: большая библиотека не блокирует интерфейс. null — отменено. */
export async function previewJobsChunked(
  tracks: PlanTrack[],
  state: PlanState,
  words: PreviewWords | undefined,
  options: PreviewChunking
): Promise<WriteChange[] | null> {
  const step = Math.max(1, options.step ?? 200)
  const wording = words ?? PREVIEW_RU
  const plan = preparePlan(tracks, state)
  const changes: WriteChange[] = []
  options.onProgress?.(0, tracks.length)
  for (let index = 0; index < tracks.length; index += step) {
    const end = Math.min(tracks.length, index + step)
    for (let at = index; at < end; at += 1) {
      const change = previewChange(tracks[at]!, plan, wording)
      if (change) changes.push(change)
    }
    options.onProgress?.(end, tracks.length)
    if (end < tracks.length) {
      options.onPartial?.(changes)
      await options.yieldNow()
      if (options.cancelled?.()) return null
    }
  }
  return options.cancelled?.() ? null : changes
}

export function buildJobs(tracks: PlanTrack[], state: PlanState): WriteJob[] {
  const plan = preparePlan(tracks, state)
  return tracks.flatMap((track) => {
    const job = buildJob(track, plan)
    return job ? [job] : []
  })
}

export function trackDirty(track: PlanTrack, state: PlanState): boolean {
  return buildJob(track, state) !== null
}

export function uniformField<T>(values: T[], equals: (a: T, b: T) => boolean): { mixed: boolean; value: T | null } {
  if (values.length === 0) return { mixed: false, value: null }
  const first = values[0]
  if (values.every((value) => equals(value, first))) return { mixed: false, value: first }
  return { mixed: true, value: null }
}

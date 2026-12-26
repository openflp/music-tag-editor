// Чистые функции над состоянием редактора: массовые правки, группы папок, undo/redo, порядок выбора, подписи шагов истории.
import { fieldLabels } from '@shared/field-labels'
import { sameNamePlan } from './history-sync'
import { EXTRA_FIELDS } from '@shared/extra-tags'
import type { CoverArt, TrackSnapshot, TrackTags } from '@shared/types'
import { APPLY_FIELDS, emptyTags } from '@shared/types'
import { coverSame, preparePlan, sameValue, uniformField, type PlanState, type PlanTrack } from '@shared/plan'
import { getPrefs, planTokens } from '@/features/settings/prefs'
import type { PreviewWords } from '@shared/plan'
import { WORKSPACE, groupOf, hiddenBy } from '@/features/editor/lib/folders'
import { getLocale, getPack } from '@/shared/i18n'
import { EditorState, TrackVm, UndoSnap } from './types'

export const applyOff = (): PlanState['applyAll'] => ({
  artist: false,
  album: false,
  albumArtist: false,
  genre: false,
  year: false,
  comment: false
})

function writeApply<K extends (typeof APPLY_FIELDS)[number]>(tags: TrackTags, field: K, value: TrackTags[K]): void {
  tags[field] = value
}

export function fillApply(tags: TrackTags, fields: readonly (typeof APPLY_FIELDS)[number][], tracks: TrackVm[]): void {
  for (const field of fields) {
    const values = tracks.map((track) => track.draft[field])
    const uniform = uniformField(values, sameValue)
    const fallback = emptyTags()[field]
    const next = uniform.mixed || uniform.value === null ? fallback : uniform.value
    writeApply(tags, field, next as TrackTags[typeof field])
  }
}

export function pathKey(filePath: string): string {
  const norm = filePath.replaceAll('\\', '/')
  const platform = window.musicTagEditor?.platform ?? 'win32'
  return platform === 'linux' ? norm : norm.toLowerCase()
}

function parentDir(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return slash > 0 ? filePath.slice(0, slash) : ''
}

export function inDir(filePath: string, dir: string): boolean {
  const root = dir.replace(/[\\/]+$/, '')
  const key = pathKey(filePath)
  const base = pathKey(root)
  return key === base || key.startsWith(`${base}/`)
}

/** Массовые правки, от которых зависит план записи. Новое поле такого рода добавляется только сюда. */
export const PLAN_BULK_KEYS = ['applyAll', 'applyValues', 'applyCover', 'sharedCover', 'fileMask', 'fileDir', 'fileClean', 'fileAll', 'fileNumbers', 'fileNumberSeed', 'fileApplied', 'fileTargets'] as const
const BULK_KEYS = [...PLAN_BULK_KEYS, 'undo', 'redo'] as const

export type Bulk = Pick<EditorState, (typeof BULK_KEYS)[number]>

export const emptyBulk = (): Bulk => ({
  applyAll: applyOff(),
  applyValues: emptyTags(),
  applyCover: false,
  sharedCover: null,
  fileMask: '',
  fileDir: '',
  fileClean: [],
  fileAll: false,
  fileNumbers: {},
  fileNumberSeed: 1,
  fileApplied: [],
  fileTargets: null,
  undo: [],
  redo: []
})

export const pickBulk = (state: EditorState): Bulk => Object.fromEntries(BULK_KEYS.map((key) => [key, state[key]])) as Bulk

export const bulkOf = (state: EditorState, group: string): Bulk => (group === state.active ? pickBulk(state) : (state.parked[group] ?? emptyBulk()))

const NO_FOLDERS: readonly string[] = []

/** Папки, по которым файлы делятся на группы. В виде «список» их нет: все файлы лежат в одной группе. */
export const foldersFor = (state: Pick<EditorState, 'folders' | 'grouped'>): readonly string[] => (state.grouped ? state.folders : NO_FOLDERS)

export const groupFor = (state: Pick<EditorState, 'folders' | 'grouped'>, path: string): string => groupOf(path, foldersFor(state), pathKey)

/** Файлы открытой папки в настоящем дереве, независимо от режима разбиения. */
export const folderTracks = (state: Pick<EditorState, 'tracks' | 'folders'>, dir: string): TrackVm[] => state.tracks.filter((track) => groupOf(track.path, state.folders, pathKey) === dir)

// Один и тот же массив, пока не менялись треки и папки: от его ссылки зависят кэши плана и счётчиков.
let groupCache: { tracks: TrackVm[]; folders: readonly string[]; groups: Map<string, TrackVm[]> } | null = null

const NO_TRACKS: TrackVm[] = []

export function groupTracks(state: Pick<EditorState, 'tracks' | 'folders' | 'grouped'>, group: string): TrackVm[] {
  const folders = foldersFor(state)
  if (!folders.length) return group === WORKSPACE ? state.tracks : NO_TRACKS
  if (!groupCache || groupCache.tracks !== state.tracks || groupCache.folders !== folders) {
    const groups = new Map<string, TrackVm[]>()
    for (const track of state.tracks) {
      const own = groupFor(state, track.path)
      const list = groups.get(own)
      if (list) list.push(track)
      else groups.set(own, [track])
    }
    groupCache = { tracks: state.tracks, folders, groups }
  }
  return groupCache.groups.get(group) ?? NO_TRACKS
}

/** Состояние, каким его видят массовые операции: только файлы текущей папки. */
export function scoped<S extends Pick<EditorState, 'tracks' | 'folders' | 'grouped' | 'active'>>(state: S): S {
  if (!foldersFor(state).length) return state
  return { ...state, tracks: groupTracks(state, state.active) }
}

/** Файл, уходящий в другую группу (открыли его папку), уносит применённые ко всем значения в черновик. */
export function regroup(state: EditorState, folders: readonly string[]): Pick<EditorState, 'folders' | 'tracks'> {
  const tracks = state.tracks.map((track) => {
    const from = groupFor(state, track.path)
    if (from === groupOf(track.path, state.grouped ? folders : NO_FOLDERS, pathKey)) return track
    return bake(track, bulkOf(state, from))
  })
  return { folders, tracks }
}

/** Применённые ко всем значения переходят в черновик файла: он больше не зависит от массовых правок своей группы. */
export function bake(track: TrackVm, bulk: Bulk): TrackVm {
  const fields = APPLY_FIELDS.filter((field) => bulk.applyAll[field])
  if (!fields.length && !bulk.applyCover) return track
  const draft = { ...track.draft }
  for (const field of fields) writeApply(draft, field, bulk.applyValues[field])
  return { ...track, draft, draftCover: bulk.applyCover ? bulk.sharedCover : track.draftCover }
}

function tagsOf(snapshot: TrackSnapshot): TrackTags {
  return {
    ...emptyTags(),
    ...snapshot.tags,
    lyrics: snapshot.tags.lyrics ?? snapshot.tech.lyrics ?? ''
  }
}

export function toVm(snapshot: TrackSnapshot): TrackVm {
  const tags = tagsOf(snapshot)
  return {
    path: snapshot.path,
    real: snapshot.real,
    format: snapshot.format,
    error: snapshot.error,
    original: tags,
    draft: { ...tags },
    originalCover: snapshot.cover,
    draftCover: snapshot.cover,
    tech: snapshot.tech,
    detailed: snapshot.detailed
  }
}

// Обновление с диска не должно терять несохранённый ввод (аудит B3): поля, которые пользователь
// успел изменить (draft != original), и изменённая обложка остаются, всё остальное берётся с диска.
export function mergeRefreshed(track: TrackVm, snapshot: TrackSnapshot): TrackVm {
  const next = toVm(snapshot)
  const draft: TrackTags = { ...next.draft }
  const keep = <K extends keyof TrackTags>(key: K): void => {
    if (track.draft[key] !== track.original[key]) draft[key] = track.draft[key]
  }
  for (const key of Object.keys(draft) as (keyof TrackTags)[]) keep(key)
  const coverEdited = track.draftCover !== track.originalCover
  return { ...next, draft, draftCover: coverEdited ? track.draftCover : next.draftCover }
}

// Ручные номера файлов не должны переживать удаление строки (аудит E4).
export function withoutNumbers(numbers: Record<string, string>, drop: ReadonlySet<string>): Record<string, string> {
  let changed = false
  const next: Record<string, string> = {}
  for (const [path, value] of Object.entries(numbers)) {
    if (drop.has(path)) changed = true
    else next[path] = value
  }
  return changed ? next : numbers
}

export function planOf(track: TrackVm): PlanTrack {
  return {
    path: track.path,
    error: track.error,
    original: track.original,
    draft: track.draft,
    originalCover: track.originalCover,
    draftCover: track.draftCover
  }
}

export function planState(state: Pick<EditorState, 'tracks' | 'selected' | 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover' | 'fileMask' | 'fileDir' | 'fileClean' | 'fileAll' | 'fileNumbers' | 'fileNumberSeed' | 'fileApplied' | 'fileTargets'>): PlanState {
  return preparePlan(state.tracks.map(planOf), {
    applyAll: state.applyAll,
    applyValues: state.applyValues,
    applyCover: state.applyCover,
    sharedCover: state.sharedCover,
    fileName: {
      mask: state.fileMask,
      directory: state.fileDir,
      clean: state.fileClean,
      platform: window.musicTagEditor?.platform ?? 'win32',
      seed: state.fileNumberSeed,
      done: state.fileApplied,
      fixed: state.fileNumbers,
      all: state.fileAll,
      // файлы, для которых задавали маску: переключение выделения не переносит переименование на другие
      selected: state.fileTargets ?? state.selected,
      start: getPrefs().numberStart,
      width: getPrefs().numberWidth,
      tokens: planTokens(),
      off: getPrefs().builtinOff
    }
  })
}

// Серия ввода в одно поле одним выделением — один шаг отката. Раньше каждая буква снимала полный снимок
// черновиков всех треков (и вытесняла настоящие шаги: 30 букв — и вся история пуста). Серия обрывается паузой
// или любым другим действием, которое пишет в историю через pushUndo.
const TYPING_BURST_MS = 1200

let typingBurst: { field: string; at: number; selected: readonly string[] } | null = null

/** Следующая правка поля начнёт новую запись в истории (смена вида списка, вставка, undo). */
export function resetTypingBurst(): void {
  typingBurst = null
}

export function pushUndo(state: EditorState): { undo: UndoSnap[]; redo: UndoSnap[] } {
  typingBurst = null
  return { undo: [...state.undo, takeSnap(state)].slice(-30), redo: [] }
}

export function pushFieldUndo(state: EditorState, field: string): { undo: UndoSnap[]; redo: UndoSnap[] } | Record<string, never> {
  const now = Date.now()
  const burst = typingBurst
  const continues =
    burst !== null &&
    burst.field === field &&
    burst.selected === state.selected &&
    now - burst.at < TYPING_BURST_MS &&
    state.undo.length > 0 &&
    state.redo.length === 0
  if (continues) {
    typingBurst = { field, at: now, selected: state.selected }
    return {}
  }
  const next = pushUndo(state)
  typingBurst = { field, at: now, selected: state.selected }
  return next
}

export function applySnap(state: EditorState, snap: UndoSnap): Pick<EditorState, 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover' | 'tracks' | 'fileMask' | 'fileDir' | 'fileClean' | 'fileAll' | 'fileNumbers' | 'fileNumberSeed' | 'fileApplied' | 'fileTargets'> {
  const sameName = sameNamePlan(snap, state)
  const fileClean = snap.fileClean ?? state.fileClean
  return {
    fileClean,
    // тот же шаблон: текущий список полнее; другой: берём тот, что был у шага
    fileApplied: sameName ? state.fileApplied : (snap.fileApplied ?? []),
    applyAll: snap.applyAll,
    applyValues: snap.applyValues,
    applyCover: snap.applyCover,
    sharedCover: snap.sharedCover,
    fileMask: snap.fileMask ?? state.fileMask,
    fileDir: snap.fileDir ?? state.fileDir,
    fileAll: snap.fileAll ?? state.fileAll,
    fileTargets: snap.fileTargets === undefined ? state.fileTargets : snap.fileTargets,
    fileNumbers: snap.fileNumbers ?? state.fileNumbers,
    fileNumberSeed: snap.fileNumberSeed ?? state.fileNumberSeed,
    tracks: state.tracks.map((track) =>
      snap.drafts[track.path] && groupFor(state, track.path) === state.active ? { ...track, draft: snap.drafts[track.path], draftCover: snap.covers[track.path] } : track
    )
  }
}

export function remapSnap(snap: UndoSnap, moved: Map<string, string>): UndoSnap {
  if (!moved.size) return snap
  const drafts: UndoSnap['drafts'] = {}
  const covers: UndoSnap['covers'] = {}
  for (const [path, draft] of Object.entries(snap.drafts)) {
    const next = moved.get(path) ?? path
    drafts[next] = draft
    covers[next] = snap.covers[path]
  }
  const fileNumbers: Record<string, string> = {}
  for (const [path, value] of Object.entries(snap.fileNumbers ?? {})) fileNumbers[moved.get(path) ?? path] = value
  const fileTargets = snap.fileTargets && snap.fileTargets.map((path) => moved.get(path) ?? path)
  const fileApplied = snap.fileApplied?.map((path) => moved.get(path) ?? path)
  return { ...snap, drafts, covers, fileNumbers, fileTargets, fileApplied }
}

export function currentTrackPath(state: EditorState): string | null {
  if (state.focus && state.selected.includes(state.focus)) return state.focus
  if (state.anchor && state.selected.includes(state.anchor)) return state.anchor
  return state.selected[0] ?? null
}

export function samePaths(left: readonly string[], right: readonly string[]): boolean {
  if (left === right) return true
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false
  return true
}

function shownTracks(state: EditorState): TrackVm[] {
  const pool = state.hideBroken ? state.tracks.filter((track) => !track.error) : state.tracks
  return state.grouped && state.closed.length ? pool.filter((track) => !hiddenBy(track.path, state.closed, state.folders, pathKey)) : pool
}

/**
 * Убирает из выделения файлы свёрнутых папок, чтобы форма не правила то, чего не видно.
 * Если видимых выделенных не осталось, остаётся один текущий файл (плеер его не теряет), а focus не меняется,
 * иначе боковая панель снова раскрыла бы только что свёрнутую папку.
 */
export function pruneHidden(state: EditorState): Partial<Pick<EditorState, 'selected' | 'anchor' | 'focus'>> {
  if (!state.grouped || !state.closed.length || !state.selected.length) return {}
  const visible = state.selected.filter((path) => !hiddenBy(path, state.closed, state.folders, pathKey))
  if (visible.length === state.selected.length) return {}
  if (!visible.length) {
    const keep = state.focus && state.selected.includes(state.focus) ? state.focus : state.selected[0]!
    return { selected: [keep], anchor: keep }
  }
  const anchor = state.anchor && visible.includes(state.anchor) ? state.anchor : visible[0]!
  const focus = state.focus && visible.includes(state.focus) ? state.focus : anchor
  return { selected: visible, anchor, focus }
}

/** Видимый порядок внутри одной папки: выделение не пересекает границы папок. */
export function orderIn(state: EditorState, group: string): string[] {
  const order = viewOrder(state)
  return foldersFor(state).length ? order.filter((path) => groupFor(state, path) === group) : order
}

export function viewOrder(state: EditorState): string[] {
  const pool = shownTracks(state)
  const known = new Set(pool.map((track) => track.path))
  const listed = state.listOrder.filter((path) => known.has(path))
  return listed.length === pool.length && pool.length ? listed : pool.map((track) => track.path)
}

// Порядок сайдбара совпадает с порядком открытия — новые пути можно дописать, не сортируя всё заново.
export function extendOrder(state: EditorState, added: readonly string[]): string[] | null {
  const order = state.listOrder
  if (order.length !== state.tracks.length) return null
  for (let index = 0; index < order.length; index += 1) {
    if (order[index] !== state.tracks[index]?.path) return null
  }
  if (!added.length) return order
  return order.length ? [...order, ...added] : [...added]
}

export function span(order: string[], anchor: string, end: string): string[] | null {
  const start = order.indexOf(anchor)
  const finish = order.indexOf(end)
  if (start < 0 || finish < 0) return null
  const [from, to] = start < finish ? [start, finish] : [finish, start]
  return order.slice(from, to + 1)
}

export function selectedTracks(state: EditorState): TrackVm[] {
  const picked = new Set(state.selected)
  return state.tracks.filter((track) => picked.has(track.path) && !track.error)
}

function sameCover(left: CoverArt | null | undefined, right: CoverArt | null | undefined): boolean {
  if (left === right) return true
  if (!left || !right) return !left && !right
  return coverSame(left, right)
}

const STEP_FIELDS = ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNumber', 'trackTotal', 'discNumber', 'discTotal', 'comment', 'lyrics', ...EXTRA_FIELDS] as const

function stepLabel(field: string): string {
  const labels: Record<string, string> = fieldLabels(getPack())
  return labels[field] ?? field
}

export function previewWords(): PreviewWords {
  const pack = getPack()
  return {
    empty: pack.previewEmpty,
    coverRemove: pack.previewCoverRemove,
    coverReplace: pack.previewCoverReplace,
    name: pack.previewName,
    folder: pack.previewFolder,
    fields: fieldLabels(pack)
  }
}

function describeStep(before: UndoSnap, after: UndoSnap): string {
  const pack = getPack()
  const names = new Set<string>()
  const paths = new Set([...Object.keys(before.drafts), ...Object.keys(after.drafts)])
  for (const path of paths) {
    const left = before.drafts[path]
    const right = after.drafts[path]
    if (!left || !right) {
      names.add(pack.stepFiles)
      continue
    }
    for (const field of STEP_FIELDS) {
      if (left[field] !== right[field]) names.add(stepLabel(field))
    }
    if (!sameCover(before.covers[path], after.covers[path])) names.add(pack.stepCover)
  }
  if ((before.fileMask ?? '') !== (after.fileMask ?? '')) names.add(pack.fileName)
  if ((before.fileDir ?? '') !== (after.fileDir ?? '')) names.add(pack.folder)
  if (String(before.fileClean ?? []) !== String(after.fileClean ?? [])) names.add(pack.fileName)
  if ((before.fileAll ?? true) !== (after.fileAll ?? true)) names.add(pack.forAllFiles)
  if ((before.fileNumberSeed ?? 1) !== (after.fileNumberSeed ?? 1) || JSON.stringify(before.fileNumbers ?? {}) !== JSON.stringify(after.fileNumbers ?? {})) {
    names.add(pack.stepNumber)
  }
  if (before.applyCover !== after.applyCover || !sameCover(before.sharedCover, after.sharedCover)) names.add(pack.stepSharedCover)
  for (const field of Object.keys(before.applyAll ?? {}) as (keyof UndoSnap['applyAll'])[]) {
    if (before.applyAll[field] !== after.applyAll?.[field]) names.add(pack.stepEveryone(stepLabel(field)))
  }
  if (before.applyValues && after.applyValues) {
    for (const field of STEP_FIELDS) {
      if (before.applyValues[field] !== after.applyValues[field]) names.add(stepLabel(field))
    }
  }
  if (!names.size) return pack.stepChange
  return [...names].slice(0, 3).join(', ')
}

// takeSnap копирует draft КАЖДОГО трека. Раньше кэш держался на identity всего state, а он новый
// после любого set (клик по строке, пачка загрузки) — снимок пересобирался каждый раз.
const HISTORY_KEYS = ['folders', 'grouped', 'active', 'tracks', ...BULK_KEYS] as const

type HistoryInputs = Pick<EditorState, (typeof HISTORY_KEYS)[number]>

let historyCache: { inputs: HistoryInputs; locale: string; entries: { undo: string[]; redo: string[] } } | null = null

function sameHistoryInputs(a: HistoryInputs, b: HistoryInputs): boolean {
  return HISTORY_KEYS.every((key) => a[key] === b[key])
}

const EMPTY_HISTORY = { undo: [] as string[], redo: [] as string[] }

export function historyEntries(state: EditorState, locale = getLocale()): { undo: string[]; redo: string[] } {
  // Пока стеки пустые, снимок всех черновиков не нужен: на пачке загрузки это была копия каждого тега.
  if (!state.undo.length && !state.redo.length) return EMPTY_HISTORY
  if (historyCache && historyCache.locale === locale && sameHistoryInputs(historyCache.inputs, state)) return historyCache.entries
  const current = takeSnap(state)
  const undo = state.undo.map((snap, index) => describeStep(snap, state.undo[index + 1] ?? current)).reverse()
  const redo: string[] = []
  let previous = current
  for (let index = state.redo.length - 1; index >= 0; index -= 1) {
    const snap = state.redo[index]
    redo.push(describeStep(previous, snap))
    previous = snap
  }
  const entries = { undo, redo }
  historyCache = { inputs: Object.fromEntries(HISTORY_KEYS.map((key) => [key, state[key]])) as HistoryInputs, locale, entries }
  return entries
}

let snapSeq = 0

export function takeSnap(state: EditorState): UndoSnap {
  const drafts: UndoSnap['drafts'] = {}
  const covers: UndoSnap['covers'] = {}
  for (const track of groupTracks(state, state.active)) {
    drafts[track.path] = { ...track.draft }
    covers[track.path] = track.draftCover
  }
  return {
    seq: ++snapSeq,
    drafts,
    covers,
    applyAll: { ...state.applyAll },
    applyValues: { ...state.applyValues },
    applyCover: state.applyCover,
    sharedCover: state.sharedCover,
    fileMask: state.fileMask,
    fileDir: state.fileDir,
    fileClean: state.fileClean,
    fileAll: state.fileAll,
    fileNumbers: { ...state.fileNumbers },
    fileNumberSeed: state.fileNumberSeed,
    fileTargets: state.fileTargets,
    fileApplied: state.fileApplied
  }
}

/** Идёт запись или открыто окно подтверждения: состав и правки менять нельзя (аудит P1, P9). */
export function isLocked(state: EditorState): boolean {
  return state.saving || state.savePreview !== null || state.savePreviewProgress !== null
}

/** Все пути состояния после переименования файла или папки: правки, выбор и история остаются на месте. */
export function renamed(state: EditorState, kind: 'track' | 'folder', from: string, to: string): Partial<EditorState> {
  const trim = (value: string): string => value.replace(/[\\/]+$/, '')
  const source = trim(from)
  const move = (path: string): string => {
    if (kind === 'track') return path === from ? to : path
    return inDir(path, source) ? to + path.slice(source.length) : path
  }
  const oldKey = pathKey(source)
  const moveKey = (key: string): string =>
    key === oldKey || (kind === 'folder' && key.startsWith(`${oldKey}/`)) ? pathKey(to) + key.slice(oldKey.length) : key
  const moved = new Map<string, string>()
  const tracks = state.tracks.map((track) => {
    const path = move(track.path)
    if (path === track.path) return track
    moved.set(track.path, path)
    return { ...track, path, real: undefined }
  })
  const bulk = <T extends Bulk>(value: T): T => ({
    ...value,
    fileNumbers: Object.fromEntries(Object.entries(value.fileNumbers).map(([path, number]) => [move(path), number])),
    fileApplied: value.fileApplied.map(move),
    fileTargets: value.fileTargets && value.fileTargets.map(move),
    undo: value.undo.map((snap) => remapSnap(snap, moved)),
    redo: value.redo.map((snap) => remapSnap(snap, moved))
  })
  const own = bulk(state)
  return {
    tracks,
    fileNumbers: own.fileNumbers,
    fileApplied: own.fileApplied,
    fileTargets: own.fileTargets,
    undo: own.undo,
    redo: own.redo,
    parked: Object.fromEntries(Object.entries(state.parked).map(([key, value]) => [moveKey(key), bulk(value)])),
    selected: state.selected.map(move),
    focus: state.focus && move(state.focus),
    anchor: state.anchor && move(state.anchor),
    listOrder: state.listOrder.map(move),
    filePast: state.filePast.map(move),
    fileFuture: state.fileFuture.map(move),
    writeErrors: state.writeErrors.map((item) => ({ ...item, path: move(item.path) })),
    nowPlaying: state.nowPlaying && move(state.nowPlaying),
    folders: state.folders.map(move),
    closed: state.closed.map(moveKey),
    removed: state.removed.map(moveKey),
    active: moveKey(state.active),
    sourceDir: state.sourceDir && move(state.sourceDir)
  }
}

// Поля шаблона имени в снимке. Без них applySnap оставляет текущие значения.
const NAME_KEYS = ['fileMask', 'fileDir', 'fileClean', 'fileAll', 'fileNumbers', 'fileNumberSeed', 'fileTargets'] as const

/** Переводит шаг истории в черновики: значения «ко всем» запечены, поэтому шаг не зависит от состава группы. */
function flattenSnap(snap: UndoSnap, tracks: readonly TrackVm[], keepNames: boolean): UndoSnap {
  const drafts: UndoSnap['drafts'] = {}
  const covers: UndoSnap['covers'] = {}
  for (const track of tracks) {
    const draft = snap.drafts[track.path]
    if (!draft) continue
    const baked = bake({ ...track, draft, draftCover: snap.covers[track.path] ?? null }, snap as unknown as Bulk)
    drafts[track.path] = baked.draft
    covers[track.path] = baked.draftCover
  }
  const next: UndoSnap = { ...snap, drafts, covers, applyAll: applyOff(), applyValues: emptyTags(), applyCover: false, sharedCover: null }
  if (!keepNames) {
    for (const key of NAME_KEYS) delete (next as Partial<UndoSnap>)[key]
    delete next.fileApplied
  }
  return next
}

/** Меняет ли шаг что-нибудь по сравнению с состоянием, идущим следом за ним. */
function snapChanges(snap: UndoSnap, after: UndoSnap): boolean {
  for (const [path, draft] of Object.entries(snap.drafts)) {
    if (snap.covers[path] !== after.covers[path]) return true
    const other = after.drafts[path]
    if (!other || (Object.keys(draft) as (keyof TrackTags)[]).some((key) => draft[key] !== other[key])) return true
  }
  return NAME_KEYS.some((key) => snap[key] !== undefined && JSON.stringify(snap[key]) !== JSON.stringify(after[key]))
}

/**
 * История отмены при новом разбиении на группы (аудит P6). Шаги всех прежних групп сливаются по порядку
 * и раскладываются по новым; шаги, не касающиеся файлов группы, отбрасываются. Повтор не переносится.
 */
export function regroupHistory(before: EditorState, after: EditorState): Map<string, UndoSnap[]> {
  const old = new Set([before.active, ...Object.keys(before.parked)])
  const steps = [...old]
    .flatMap((group) => bulkOf(before, group).undo.map((snap) => ({ snap, group })))
    .sort((a, b) => (a.snap.seq ?? 0) - (b.snap.seq ?? 0))
  const members = new Map<string, TrackVm[]>()
  for (const track of after.tracks) {
    const group = groupFor(after, track.path)
    const list = members.get(group)
    if (list) list.push(track)
    else members.set(group, [track])
  }
  const result = new Map<string, UndoSnap[]>()
  for (const [group, tracks] of members) {
    // Шаблон имени переезжает только из активной группы в новую активную.
    const flat = steps.map(({ snap, group: from }) => flattenSnap(snap, tracks, from === before.active && group === after.active))
    let next = takeSnap({ ...after, active: group, ...(group === after.active ? {} : emptyBulk()) })
    const kept: UndoSnap[] = []
    for (let index = flat.length - 1; index >= 0; index--) {
      const snap = flat[index]!
      if (!Object.keys(snap.drafts).length || !snapChanges(snap, next)) continue
      kept.unshift(snap)
      // Следующее состояние для более раннего шага: этот снимок поверх уже известного.
      next = { ...next, ...snap, drafts: { ...next.drafts, ...snap.drafts }, covers: { ...next.covers, ...snap.covers } }
    }
    if (kept.length) result.set(group, kept.slice(-30))
  }
  return result
}

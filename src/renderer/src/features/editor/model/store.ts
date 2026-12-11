import type { CoverArt, HistoryMap, TagField, TrackSnapshot, TrackTags, TrackTech, WriteJob } from '@shared/types'
import { noteFileVisit, stepFileNav } from '@shared/file-nav'
import { collectHistory } from '@shared/history'
import { APPLY_FIELDS, emptyHistory, emptyTags } from '@shared/types'
import { candidatesFor, loadFullCover, plainCover } from '@/entities/track/cover-cache'
import { buildJobs, coverSame, numberingActive, preparePlan, previewJobsChunked, sameValue, trackDirty, uniformField, type PlanState, type PlanTrack, type WriteChange } from '@shared/plan'
import { hasNumberToken, orderWrites } from '@shared/filename'
import { getPrefs, planTokens, setConfirmClearLoad, subscribePrefs } from '@/features/settings/prefs'
import type { PreviewWords } from '@shared/plan'
import { perFrame } from '@/features/editor/lib/per-frame'
import { rememberFolder } from '@/features/editor/lib/recent-folders'
import { getLocale, getPack, tr } from '@/shared/i18n'
import { toast as pushToast } from '@/components/ui/toast'
import { create } from 'zustand'

export interface TrackVm {
  path: string
  format: string
  error?: string
  original: TrackTags
  draft: TrackTags
  originalCover: CoverArt | null
  draftCover: CoverArt | null
  tech: TrackTech
  // false — tech.facts/encoder/tagTypes ещё не прочитаны (список читается «легко»)
  detailed?: boolean
}

interface UndoSnap {
  drafts: Record<string, TrackTags>
  covers: Record<string, CoverArt | null>
  applyAll: PlanState['applyAll']
  applyValues: TrackTags
  applyCover: boolean
  sharedCover: CoverArt | null
  fileMask: string
  fileDir: string
  fileAll: boolean
  fileNumbers: Record<string, string>
  fileNumberSeed: number
}

export interface Toast {
  kind: 'ok' | 'err' | 'update'
  text: string
  id?: number
  /** Тег релиза: у тоста обновления открывает страницу этой версии. */
  tag?: string
}

interface EditorState {
  tracks: TrackVm[]
  selected: string[]
  anchor: string | null
  focus: string | null
  filePast: string[]
  fileFuture: string[]
  listOrder: string[]
  hideBroken: boolean
  nowPlaying: string | null
  playCommand: { id: number; type: 'play' | 'pause'; path: string } | null
  applyAll: PlanState['applyAll']
  applyValues: TrackTags
  applyCover: boolean
  sharedCover: CoverArt | null
  history: HistoryMap
  loading: boolean
  saving: boolean
  progress: { current: number; total: number; path: string } | null
  writeErrors: { path: string; error: string; code?: string }[]
  undo: UndoSnap[]
  redo: UndoSnap[]
  fileMask: string
  fileDir: string
  fileAll: boolean
  fileNumbers: Record<string, string>
  fileNumberSeed: number
  sourceDir: string | null
  savePreview: WriteChange[] | null
  // Доля готового превью записи (0..1), пока оно считается; null — не считается.
  savePreviewProgress: number | null
  // Сколько файлов будет записано: известно сразу, до расчёта превью (заголовок окна не меняется по ходу расчёта).
  saveTotal: number | null
  // Файлы, убранные из списка записи в окне подтверждения: изменения остаются в редакторе, но не записываются.
  saveExcluded: string[]
  resetAsk: boolean
  closeAsk: boolean
  clearAsk: boolean
  addPaths: (paths: string[]) => Promise<void>
  openDialog: () => Promise<void>
  openFolder: () => Promise<void>
  openRecentFolder: (path: string) => Promise<void>
  refresh: () => Promise<void>
  loadDetails: (paths: string[]) => Promise<void>
  refreshSource: () => Promise<void>
  revealSource: () => Promise<void>
  openSource: () => Promise<void>
  revealCurrent: () => Promise<void>
  revealFile: (path: string) => Promise<void>
  openCurrent: () => Promise<void>
  openFile: (path: string) => Promise<void>
  clear: () => void
  cancelLoad: () => void
  requestClear: () => void
  confirmClear: (skip: boolean) => void
  dismissClear: () => void
  remove: (path: string) => void
  removeSelected: () => void
  select: (path: string, mode: 'single' | 'toggle' | 'range') => void
  selectAll: () => void
  selectEdge: (edge: 'start' | 'end', extend?: boolean) => void
  selectDelta: (direction: 1 | -1, extend?: boolean) => void
  goFileHistory: (direction: 1 | -1) => void
  setListOrder: (paths: string[]) => void
  setHideBroken: (on: boolean) => void
  setTrackOrder: (paths: string[]) => void
  setField: (field: TagField, value: TrackTags[TagField]) => void
  setApply: (field: (typeof APPLY_FIELDS)[number], on: boolean) => void
  setApplyEvery: (on: boolean) => void
  setApplyScope: (on: boolean) => void
  setCover: (cover: CoverArt | null) => void
  setApplyCover: (on: boolean) => void
  reset: () => void
  undoOnce: () => void
  redoOnce: () => void
  undoTo: (index: number) => void
  redoTo: (index: number) => void
  requestSave: () => Promise<void>
  excludeFromSave: (path: string) => void
  confirmSave: () => void
  dismissSave: () => void
  requestReset: () => void
  confirmReset: () => void
  dismissReset: () => void
  requestClose: () => void
  confirmClose: () => void
  dismissClose: () => void
  setFileMask: (mask: string) => void
  setFileDir: (directory: string) => void
  setFileAll: (on: boolean) => void
  setFileNumber: (path: string, value: string) => void
  reshuffleNumbers: () => void
  pickFileDir: () => Promise<void>
  saveAll: () => Promise<void>
  saveCopy: (path: string) => Promise<void>
  notify: (toast: Toast) => void
  noteRhythm: (path: string, bpm: number, key: string) => void
  requestPlay: (path: string) => void
}

const applyOff = (): PlanState['applyAll'] => ({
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

function fillApply(tags: TrackTags, fields: readonly (typeof APPLY_FIELDS)[number][], tracks: TrackVm[]): void {
  for (const field of fields) {
    const values = tracks.map((track) => track.draft[field])
    const uniform = uniformField(values, sameValue)
    const fallback = emptyTags()[field]
    const next = uniform.mixed || uniform.value === null ? fallback : uniform.value
    writeApply(tags, field, next as TrackTags[typeof field])
  }
}

function pathKey(filePath: string): string {
  const norm = filePath.replaceAll('\\', '/')
  const platform = window.musicTagEditor?.platform ?? 'win32'
  return platform === 'linux' ? norm : norm.toLowerCase()
}

function parentDir(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return slash > 0 ? filePath.slice(0, slash) : ''
}

function sharedDir(paths: string[]): string | null {
  const dirs = new Set(paths.map(parentDir).filter(Boolean))
  return dirs.size === 1 ? [...dirs][0] : null
}

function inDir(filePath: string, dir: string): boolean {
  const root = dir.replace(/[\\/]+$/, '')
  const key = pathKey(filePath)
  const base = pathKey(root)
  return key === base || key.startsWith(`${base}/`)
}

function tagsOf(snapshot: TrackSnapshot): TrackTags {
  return {
    ...emptyTags(),
    ...snapshot.tags,
    lyrics: snapshot.tags.lyrics ?? snapshot.tech.lyrics ?? ''
  }
}

function toVm(snapshot: TrackSnapshot): TrackVm {
  const tags = tagsOf(snapshot)
  return {
    path: snapshot.path,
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
function mergeRefreshed(track: TrackVm, snapshot: TrackSnapshot): TrackVm {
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
function withoutNumbers(numbers: Record<string, string>, drop: ReadonlySet<string>): Record<string, string> {
  let changed = false
  const next: Record<string, string> = {}
  for (const [path, value] of Object.entries(numbers)) {
    if (drop.has(path)) changed = true
    else next[path] = value
  }
  return changed ? next : numbers
}

function planOf(track: TrackVm): PlanTrack {
  return {
    path: track.path,
    error: track.error,
    original: track.original,
    draft: track.draft,
    originalCover: track.originalCover,
    draftCover: track.draftCover
  }
}

function planState(state: Pick<EditorState, 'tracks' | 'selected' | 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover' | 'fileMask' | 'fileDir' | 'fileAll' | 'fileNumbers' | 'fileNumberSeed'>): PlanState {
  return preparePlan(state.tracks.map(planOf), {
    applyAll: state.applyAll,
    applyValues: state.applyValues,
    applyCover: state.applyCover,
    sharedCover: state.sharedCover,
    fileName: {
      mask: state.fileMask,
      directory: state.fileDir,
      platform: window.musicTagEditor?.platform ?? 'win32',
      seed: state.fileNumberSeed,
      fixed: state.fileNumbers,
      all: state.fileAll,
      selected: state.selected,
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

function pushUndo(state: EditorState): { undo: UndoSnap[]; redo: UndoSnap[] } {
  typingBurst = null
  return { undo: [...state.undo, takeSnap(state)].slice(-30), redo: [] }
}

function pushFieldUndo(state: EditorState, field: string): { undo: UndoSnap[]; redo: UndoSnap[] } | Record<string, never> {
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

function applySnap(state: EditorState, snap: UndoSnap): Pick<EditorState, 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover' | 'tracks' | 'fileMask' | 'fileDir' | 'fileAll' | 'fileNumbers' | 'fileNumberSeed'> {
  return {
    applyAll: snap.applyAll,
    applyValues: snap.applyValues,
    applyCover: snap.applyCover,
    sharedCover: snap.sharedCover,
    fileMask: snap.fileMask ?? state.fileMask,
    fileDir: snap.fileDir ?? state.fileDir,
    fileAll: snap.fileAll ?? state.fileAll,
    fileNumbers: snap.fileNumbers ?? state.fileNumbers,
    fileNumberSeed: snap.fileNumberSeed ?? state.fileNumberSeed,
    tracks: state.tracks.map((track) =>
      snap.drafts[track.path] ? { ...track, draft: snap.drafts[track.path], draftCover: snap.covers[track.path] } : track
    )
  }
}

function remapSnap(snap: UndoSnap, moved: Map<string, string>): UndoSnap {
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
  return { ...snap, drafts, covers, fileNumbers }
}

function currentTrackPath(state: EditorState): string | null {
  if (state.focus && state.selected.includes(state.focus)) return state.focus
  if (state.anchor && state.selected.includes(state.anchor)) return state.anchor
  return state.selected[0] ?? null
}

function samePaths(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false
  return true
}

function shownTracks(state: EditorState): TrackVm[] {
  return state.hideBroken ? state.tracks.filter((track) => !track.error) : state.tracks
}

function viewOrder(state: EditorState): string[] {
  const pool = shownTracks(state)
  const known = new Set(pool.map((track) => track.path))
  const listed = state.listOrder.filter((path) => known.has(path))
  return listed.length === pool.length && pool.length ? listed : pool.map((track) => track.path)
}

// Порядок сайдбара совпадает с порядком открытия — новые пути можно дописать, не сортируя всё заново.
function extendOrder(state: EditorState, added: readonly string[]): string[] | null {
  const order = state.listOrder
  if (order.length !== state.tracks.length) return null
  for (let index = 0; index < order.length; index += 1) {
    if (order[index] !== state.tracks[index]?.path) return null
  }
  if (!added.length) return order
  return order.length ? [...order, ...added] : [...added]
}

function span(order: string[], anchor: string, end: string): string[] | null {
  const start = order.indexOf(anchor)
  const finish = order.indexOf(end)
  if (start < 0 || finish < 0) return null
  const [from, to] = start < finish ? [start, finish] : [finish, start]
  return order.slice(from, to + 1)
}

function selectedTracks(state: EditorState): TrackVm[] {
  const picked = new Set(state.selected)
  return state.tracks.filter((track) => picked.has(track.path) && !track.error)
}

function sameCover(left: CoverArt | null | undefined, right: CoverArt | null | undefined): boolean {
  if (left === right) return true
  if (!left || !right) return !left && !right
  return coverSame(left, right)
}

const STEP_FIELDS = ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNumber', 'trackTotal', 'discNumber', 'discTotal', 'comment', 'lyrics'] as const

function stepLabel(field: string): string {
  const pack = getPack()
  const labels: Record<string, string> = {
    title: pack.fieldTitle,
    artist: pack.fieldArtist,
    album: pack.fieldAlbum,
    albumArtist: pack.fieldAlbumArtist,
    genre: pack.fieldGenre,
    year: pack.fieldYear,
    trackNumber: pack.fieldTrack,
    trackTotal: pack.fieldTrackCount,
    discNumber: pack.fieldDisc,
    discTotal: pack.fieldDiscCount,
    comment: pack.comment,
    lyrics: pack.infoLyrics
  }
  return labels[field] ?? field
}

function previewWords(): PreviewWords {
  const pack = getPack()
  return {
    empty: pack.previewEmpty,
    coverRemove: pack.previewCoverRemove,
    coverReplace: pack.previewCoverReplace,
    name: pack.previewName,
    folder: pack.previewFolder,
    fields: {
      title: pack.fieldTitle,
      artist: pack.fieldArtist,
      album: pack.fieldAlbum,
      albumArtist: pack.fieldAlbumArtist,
      genre: pack.fieldGenre,
      year: pack.fieldYear,
      trackNumber: pack.fieldTrack,
      trackTotal: pack.fieldTrackCount,
      discNumber: pack.fieldDisc,
      discTotal: pack.fieldDiscCount,
      comment: pack.comment,
      lyrics: pack.infoLyrics
    }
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
const HISTORY_KEYS = [
  'undo',
  'redo',
  'tracks',
  'applyAll',
  'applyValues',
  'applyCover',
  'sharedCover',
  'fileMask',
  'fileDir',
  'fileAll',
  'fileNumbers',
  'fileNumberSeed'
] as const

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

function takeSnap(state: EditorState): UndoSnap {
  const drafts: UndoSnap['drafts'] = {}
  const covers: UndoSnap['covers'] = {}
  for (const track of state.tracks) {
    drafts[track.path] = { ...track.draft }
    covers[track.path] = track.draftCover
  }
  return {
    drafts,
    covers,
    applyAll: { ...state.applyAll },
    applyValues: { ...state.applyValues },
    applyCover: state.applyCover,
    sharedCover: state.sharedCover,
    fileMask: state.fileMask,
    fileDir: state.fileDir,
    fileAll: state.fileAll,
    fileNumbers: { ...state.fileNumbers },
    fileNumberSeed: state.fileNumberSeed
  }
}

function loadMiss(errors: string[], sawTracks: boolean): string {
  if (errors.length) {
    const unique = new Set(errors)
    return unique.size === 1 ? errors[0] : 'Не удалось прочитать файлы'
  }
  return sawTracks ? 'Файлы уже в списке' : 'В папке нет аудиофайлов'
}

// Пачки треков от main идут часто; каждая в сторе — копия массива плюс перерисовка списка.
// Первую пачку показываем сразу, дальше копим и сбрасываем реже, чтобы список не дрожал.
// Номер текущего расчёта превью записи: смена номера отменяет устаревший расчёт.
let previewToken = 0
const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

const LOAD_FLUSH_MS = 320
// Сколько ждать сигнала конца потока после ответа main: запасной вариант, чтобы загрузка не зависла навсегда.
const LOAD_END_WAIT_MS = 4000
let loadSerial = 0
// Как часто событие прогресса записи попадает в стор: полоса сама плавно доезжает между обновлениями.
const PROGRESS_STORE_MS = 100
const LOAD_FLUSH_ROWS = 240
// сведения «Информации» подгружаем кусками, чтобы не слать тысячи фактов одним сообщением
const DETAILS_CHUNK = 100
const detailsPending = new Set<string>()
let playSeq = 0
// Длительности совпадают с анимацией [data-slot="toast-bar"] в styles.css.
const TOAST_MS = 3200
const UPDATE_TOAST_MS = 10000

let errorToast: { text: string; id: string } | null = null

function showToast(item: Toast): void {
  const pack = getPack()
  const description = tr(item.text)
  if (item.kind === 'update') {
    pushToast.add({
      title: pack.settingsUpdateNewer,
      description,
      type: 'update',
      timeout: UPDATE_TOAST_MS,
      actionProps: item.tag
        ? {
            onClick() {
              if (item.tag) void window.musicTagEditor?.openRelease(item.tag)
            }
          }
        : undefined
    })
    return
  }
  if (item.kind === 'err') {
    // Ошибку нельзя пропустить: она висит, пока её не закроют крестиком. Повтор того же текста
    // заменяет прежнее уведомление, иначе одинаковые ошибки копились бы стопкой.
    if (errorToast && errorToast.text === description) pushToast.close(errorToast.id)
    errorToast = {
      text: description,
      id: pushToast.add({ title: pack.failed, description, type: 'error', priority: 'high', timeout: 0 })
    }
    return
  }
  pushToast.add({ title: pack.done, description, type: 'success', priority: 'low', timeout: TOAST_MS })
}

// Чтения (addPaths / refresh / refreshSource) могут идти одновременно. loading гаснет только когда
// закончилось ПОСЛЕДНЕЕ из них, иначе первый finally снимает флаг у ещё идущего второго (аудит B4).
let activeLoads = 0
let readEpoch = 0
// сбрасывают буфер уже полученных, но ещё не показанных треков (нужно при «Стоп», чтобы они не терялись)
const loadFlushers = new Set<() => void>()

export function currentReadEpoch(): number {
  return readEpoch
}

function beginLoad(set: (partial: Partial<EditorState>) => void): void {
  activeLoads += 1
  set({ loading: true })
}

function endLoad(set: (partial: Partial<EditorState>) => void, epoch: number): void {
  if (epoch !== readEpoch) return
  activeLoads = Math.max(0, activeLoads - 1)
  if (activeLoads === 0) set({ loading: false })
}

function abortLibraryRead(set: (partial: Partial<EditorState>) => void): void {
  readEpoch += 1
  activeLoads = 0
  set({ loading: false })
  window.musicTagEditor?.cancelRead()
}

function historyFromJobs(jobs: WriteJob[]): Partial<HistoryMap> {
  return collectHistory(jobs.map((job) => job.patch))
}

export const useEditor = create<EditorState>((set, get) => ({
  tracks: [],
  selected: [],
  anchor: null,
  focus: null,
  filePast: [],
  fileFuture: [],
  listOrder: [],
  hideBroken: false,
  nowPlaying: null,
  playCommand: null,
  applyAll: applyOff(),
  applyValues: emptyTags(),
  applyCover: false,
  sharedCover: null,
  history: emptyHistory(),
  loading: false,
  saving: false,
  progress: null,
  writeErrors: [],
  undo: [],
  redo: [],
  fileMask: '',
  fileDir: '',
  fileAll: false,
  fileNumbers: {},
  fileNumberSeed: 1,
  sourceDir: null,
  savePreview: null,
  savePreviewProgress: null,
  saveTotal: null,
  saveExcluded: [],
  resetAsk: false,
  closeAsk: false,
  clearAsk: false,

  addPaths: async (paths) => {
    const known = new Set(get().tracks.map((track) => pathKey(track.path)))
    const fresh = paths.map((item) => item.trim()).filter((item) => item && !known.has(pathKey(item)))
    if (!window.musicTagEditor) return
    if (!fresh.length) {
      if (paths.some((item) => item.trim())) showToast({ kind: 'err', text: 'Файлы уже в списке' })
      return
    }
    const have = new Set(known)
    let tracked = get().tracks.length
    const commit = (incoming: TrackSnapshot[]) => {
      if (!incoming.length) return
      set((state) => {
        if (state.tracks.length !== tracked) {
          have.clear()
          for (const track of state.tracks) have.add(pathKey(track.path))
          tracked = state.tracks.length
        }
        const added: TrackSnapshot[] = []
        for (const item of incoming) {
          if (!item.path) continue
          const key = pathKey(item.path)
          if (have.has(key)) continue
          have.add(key)
          added.push(item)
          if (item.error) freshErrors.push(item.error)
          else addedOk += 1
        }
        if (!added.length) return state
        const tracks = [...state.tracks, ...added.map(toVm)]
        tracked = tracks.length
        const sourceDir = state.sourceDir ?? sharedDir(added.map((item) => item.path))
        const listOrder = extendOrder(state, added.map((item) => item.path))
        const base = { tracks, sourceDir, ...(listOrder ? { listOrder } : {}) }
        // Выбор, якорь и focus не трогаем повторно: сайдбар иначе прокручивается к первому файлу на каждой пачке.
        if (pinned || state.selected.length) {
          pinned = true
          return base
        }
        const first = tracks.find((track) => !track.error)?.path ?? tracks[0]?.path ?? null
        if (!first) return base
        pinned = true
        return { ...base, selected: [first], anchor: state.anchor ?? first }
      })
    }
    let buffer: TrackSnapshot[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    let primed = false
    let addedOk = 0
    const freshErrors: string[] = []
    // Автовыбор первого файла — один раз за загрузку. Сброс выделения посреди пачек его не повторяет.
    let pinned = get().selected.length > 0
    const epoch = readEpoch
    const alive = () => epoch === readEpoch
    const flush = () => {
      if (!alive()) {
        buffer = []
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
        return
      }
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      if (!buffer.length) return
      const batch = buffer
      buffer = []
      commit(batch)
    }
    const accept = (incoming: TrackSnapshot[]) => {
      if (!alive()) return
      for (const item of incoming) buffer.push(item)
      if (!primed) {
        primed = true
        flush()
        return
      }
      if (buffer.length >= LOAD_FLUSH_ROWS) {
        flush()
        return
      }
      if (timer === undefined) timer = setTimeout(flush, LOAD_FLUSH_MS)
    }
    beginLoad(set)
    loadFlushers.add(flush)
    const stop = window.musicTagEditor.onTrackBatch(accept)
    // Ответ readTags приходит по другому каналу, чем пачки, и может обогнать последние из них. Пока не пришёл
    // сигнал конца (он идёт тем же каналом, что и пачки), отписываться и завершать загрузку нельзя: хвост списка потеряется.
    const streamId = `${Date.now().toString(36)}-${(loadSerial += 1)}`
    let streamEnded = false
    let notifyEnd: (() => void) | null = null
    const stopEnd = window.musicTagEditor.onTrackEnd((id) => {
      if (id !== streamId) return
      streamEnded = true
      notifyEnd?.()
    })
    let failed = false
    let sawTracks = false
    try {
      // stream: треки идут только пачками (onTrackBatch), без повторной отправки всего массива
      const snapshots = await window.musicTagEditor.readTags(fresh, { stream: true, id: streamId })
      sawTracks = snapshots.length > 0
      if (alive()) accept(snapshots)
      if (!streamEnded && alive()) {
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, LOAD_END_WAIT_MS)
          notifyEnd = () => {
            clearTimeout(timeout)
            resolve()
          }
        })
      }
    } catch (error) {
      failed = true
      if (alive()) showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось прочитать файлы' })
    } finally {
      stop()
      stopEnd()
      flush()
      loadFlushers.delete(flush)
      endLoad(set, epoch)
      if (alive() && !failed && addedOk === 0) showToast({ kind: 'err', text: loadMiss(freshErrors, sawTracks) })
    }
  },

  openDialog: async () => {
    if (!window.musicTagEditor) return
    const paths = await window.musicTagEditor.openFiles()
    if (paths.length) await get().addPaths(paths)
  },

  openFolder: async () => {
    if (!window.musicTagEditor) return
    const paths = await window.musicTagEditor.openFolder()
    const dir = paths[0]
    if (!dir) return
    rememberFolder(dir)
    set({ sourceDir: dir })
    await get().addPaths(paths)
  },

  openRecentFolder: async (path) => {
    const dir = path.trim()
    if (!dir || !window.musicTagEditor) return
    rememberFolder(dir)
    set({ sourceDir: dir })
    await get().addPaths([dir])
  },

  loadDetails: async (paths) => {
    const api = window.musicTagEditor
    if (!api) return
    const want = paths.filter((path) => !detailsPending.has(path))
    if (!want.length) return
    for (const path of want) detailsPending.add(path)
    try {
      for (let index = 0; index < want.length; index += DETAILS_CHUNK) {
        const chunk = want.slice(index, index + DETAILS_CHUNK)
        const snapshots = await api.readDetails(chunk)
        const byPath = new Map(snapshots.filter((item) => !item.error).map((item) => [item.path, item]))
        if (!byPath.size) continue
        set((state) => {
          let changed = false
          const tracks = state.tracks.map((track) => {
            const snapshot = byPath.get(track.path)
            if (!snapshot || track.detailed) return track
            changed = true
            const tech = { ...snapshot.tech }
            if (!tech.bpm && track.tech.bpm) tech.bpm = track.tech.bpm
            if (!tech.key && track.tech.key) tech.key = track.tech.key
            return { ...track, tech, detailed: true }
          })
          return changed ? { tracks } : state
        })
      }
    } catch {
      /* сведения не критичны: вкладка покажет то, что уже прочитано */
    } finally {
      for (const path of want) detailsPending.delete(path)
    }
  },

  refresh: async () => {
    const current = get().tracks
    if (!current.length || get().loading || get().saving || !window.musicTagEditor) return
    const epoch = readEpoch
    beginLoad(set)
    try {
      const requested = current.map((track) => track.path)
      const snapshots = await window.musicTagEditor.readTags(requested)
      if (epoch !== readEpoch) return
      const byPath = new Map<string, TrackSnapshot>()
      requested.forEach((path, index) => {
        const snapshot = snapshots[index]
        if (snapshot) byPath.set(path, snapshot)
      })
      set((state) => {
        // Состав берём ТЕКУЩИЙ, не снятый до await: убранный за время чтения файл не воскресает,
        // добавленный не пропадает (аудит B3). Несохранённые правки сохраняются (mergeRefreshed).
        const remap = new Map<string, string>()
        const tracks = state.tracks.map((track) => {
          const snapshot = byPath.get(track.path)
          if (!snapshot) return track
          const merged = mergeRefreshed(track, snapshot)
          remap.set(track.path, merged.path)
          return merged
        })
        const present = new Set(tracks.map((track) => track.path))
        const selected = state.selected.map((path) => remap.get(path) ?? path).filter((path) => present.has(path))
        const anchor = state.anchor ? (remap.get(state.anchor) ?? state.anchor) : null
        return {
          tracks,
          selected,
          anchor: anchor && selected.includes(anchor) ? anchor : (selected[0] ?? null),
          writeErrors: state.writeErrors.filter((item) => present.has(item.path))
        }
      })
    } catch (error) {
      if (epoch === readEpoch) showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось обновить файлы' })
    } finally {
      endLoad(set, epoch)
    }
  },

  refreshSource: async () => {
    const dir = get().sourceDir
    if (!dir || get().loading || get().saving || !window.musicTagEditor) return
    const epoch = readEpoch
    beginLoad(set)
    try {
      const snapshots = await window.musicTagEditor.readTags([dir])
      if (epoch !== readEpoch) return
      // Папку не удалось прочитать (удалена, отключён диск или сетевой ресурс): main отвечает одной записью
      // с ошибкой на путь самой папки. Это не «в папке пусто», поэтому список и несохранённые правки не трогаем.
      const root = (value: string): string => pathKey(value.replace(/[\\/]+$/, ''))
      if (snapshots.length && snapshots.every((item) => item.error && root(item.path) === root(dir))) {
        showToast({ kind: 'err', text: loadMiss(snapshots.flatMap((item) => (item.error ? [item.error] : [])), true) })
        return
      }
      if (!snapshots.length) showToast({ kind: 'err', text: 'В папке нет аудиофайлов' })
      else if (snapshots.every((item) => item.error)) showToast({ kind: 'err', text: loadMiss(snapshots.flatMap((item) => item.error ? [item.error] : []), true) })
      set((state) => {
        const fresh = new Map(snapshots.map((snapshot) => [pathKey(snapshot.path), snapshot]))
        const kept = state.tracks
          .filter((track) => !inDir(track.path, dir) || fresh.has(pathKey(track.path)))
          .map((track) => {
            const snapshot = fresh.get(pathKey(track.path))
            // правки в черновиках внутри папки сохраняются (аудит B3)
            return snapshot ? mergeRefreshed(track, snapshot) : track
          })
        const have = new Set(kept.map((track) => pathKey(track.path)))
        for (const snapshot of snapshots) {
          const key = pathKey(snapshot.path)
          if (have.has(key)) continue
          have.add(key)
          kept.push(toVm(snapshot))
        }
        const selected = state.selected.filter((path) => kept.some((track) => track.path === path))
        const anchor = state.anchor && selected.includes(state.anchor) ? state.anchor : (selected[0] ?? kept[0]?.path ?? null)
        return { tracks: kept, selected: selected.length ? selected : anchor ? [anchor] : [], anchor }
      })
    } catch (error) {
      if (epoch === readEpoch) showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось обновить папку' })
    } finally {
      endLoad(set, epoch)
    }
  },

  revealSource: async () => {
    const dir = get().sourceDir
    if (!dir || !window.musicTagEditor) return
    try {
      await window.musicTagEditor.revealDir(dir)
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось показать папку' })
    }
  },

  openSource: async () => {
    const dir = get().sourceDir
    if (!dir || !window.musicTagEditor) return
    try {
      await window.musicTagEditor.openDir(dir)
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось открыть папку' })
    }
  },

  revealFile: async (path) => {
    if (!path || !window.musicTagEditor) return
    try {
      await window.musicTagEditor.revealPath(path)
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось показать файл' })
    }
  },

  revealCurrent: async () => {
    const path = currentTrackPath(get())
    if (path) await get().revealFile(path)
  },

  openFile: async (path) => {
    if (!path || !window.musicTagEditor) return
    try {
      await window.musicTagEditor.openPath(path)
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось открыть файл' })
    }
  },

  openCurrent: async () => {
    const path = currentTrackPath(get())
    if (path) await get().openFile(path)
  },

  cancelLoad: () => {
    if (!get().loading) return
    // «Стоп» оставляет всё, что уже прочитано: сначала показываем накопленный буфер, потом обрываем чтение
    for (const flushNow of [...loadFlushers]) flushNow()
    abortLibraryRead(set)
  },

  requestClear: () => {
    if (get().loading && getPrefs().confirmClearLoad) {
      set({ clearAsk: true })
      return
    }
    get().clear()
  },

  confirmClear: (skip) => {
    if (skip) setConfirmClearLoad(false)
    get().clear()
  },

  dismissClear: () => set({ clearAsk: false }),

  clear: () => {
    abortLibraryRead(set)
    set({
      tracks: [],
      selected: [],
      anchor: null,
      focus: null,
      listOrder: [],
      applyAll: applyOff(),
      applyValues: emptyTags(),
      applyCover: false,
      sharedCover: null,
      undo: [],
      redo: [],
      sourceDir: null,
      writeErrors: [],
      progress: null,
      // шаблон имени, ручные номера, команда play и диалоги не должны переживать очистку (аудит B2):
      // иначе новая порция файлов сразу «грязная» от старой маски
      fileMask: '',
      fileDir: '',
      fileAll: false,
      fileNumbers: {},
      fileNumberSeed: 1,
      playCommand: null,
      nowPlaying: null,
      savePreview: null,
      savePreviewProgress: null,
      saveTotal: null,
      saveExcluded: [],
      resetAsk: false,
      clearAsk: false,
      loading: false
    })
  },

  remove: (path) => {
    set((state) => {
      const order = viewOrder(state)
      const index = order.indexOf(path)
      const tracks = state.tracks.filter((track) => track.path !== path)
      const listOrder = order.filter((item) => item !== path)
      let selected = state.selected.filter((item) => item !== path)
      if (!selected.length && listOrder.length) {
        const next = listOrder[Math.min(Math.max(index, 0), listOrder.length - 1)]
        selected = next ? [next] : []
      }
      const focus = state.focus && selected.includes(state.focus) ? state.focus : (selected[0] ?? null)
      return {
        tracks,
        selected,
        listOrder,
        anchor: focus,
        focus,
        fileNumbers: withoutNumbers(state.fileNumbers, new Set([path])),
        writeErrors: state.writeErrors.filter((item) => item.path !== path)
      }
    })
  },

  removeSelected: () => {
    const state = get()
    if (!state.selected.length) return
    const drop = new Set(state.selected)
    const order = viewOrder(state)
    const tracks = state.tracks.filter((track) => !drop.has(track.path))
    const listOrder = order.filter((path) => !drop.has(path))
    const firstGone = order.findIndex((path) => drop.has(path))
    const next = listOrder[Math.min(Math.max(firstGone, 0), listOrder.length - 1)] ?? null
    set({
      tracks,
      listOrder,
      selected: next ? [next] : [],
      anchor: next,
      focus: next,
      fileNumbers: withoutNumbers(state.fileNumbers, drop),
      writeErrors: state.writeErrors.filter((item) => !drop.has(item.path))
    })
  },

  select: (path, mode) => {
    set((state) => {
      const order = viewOrder(state)
      if (mode === 'toggle') {
        const selected = state.selected.includes(path) ? state.selected.filter((item) => item !== path) : [...state.selected, path]
        return { selected, anchor: path, focus: path }
      }
      if (mode === 'range') {
        const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : path
        return { selected: span(order, anchor, path) ?? [path], anchor, focus: path }
      }
      return { selected: [path], anchor: path, focus: path }
    })
  },

  selectAll: () => {
    const state = get()
    const order = viewOrder(state)
    if (!order.length) return
    const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : order[0]
    const focus = state.focus && order.includes(state.focus) ? state.focus : order[order.length - 1]
    set({ selected: order, anchor, focus })
  },

  selectEdge: (edge, extend = false) => {
    const state = get()
    const order = viewOrder(state)
    const next = edge === 'start' ? order[0] : order.at(-1)
    if (!next) return
    if (extend) {
      const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : next
      set({ selected: span(order, anchor, next) ?? [next], anchor, focus: next })
      return
    }
    set({ selected: [next], anchor: next, focus: next })
  },

  selectDelta: (direction, extend = false) => {
    const state = get()
    const order = viewOrder(state)
    if (!order.length) return
    const cursor = state.focus && order.includes(state.focus) ? state.focus : (state.anchor ?? state.selected.at(-1) ?? null)
    const index = cursor ? order.indexOf(cursor) : -1
    const next = order[Math.min(order.length - 1, Math.max(0, index < 0 ? 0 : index + direction))]
    if (!next) return
    if (extend) {
      const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : next
      set({ selected: span(order, anchor, next) ?? [next], anchor, focus: next })
      return
    }
    set({ selected: [next], anchor: next, focus: next })
  },

  goFileHistory: (direction) => {
    const state = get()
    const alive = new Set(state.tracks.map((track) => track.path))
    const step = stepFileNav({ past: state.filePast, future: state.fileFuture }, direction, currentTrackPath(state), alive)
    if (!step.path) {
      if (samePaths(state.filePast, step.nav.past) && samePaths(state.fileFuture, step.nav.future)) return
      set({ filePast: step.nav.past, fileFuture: step.nav.future })
      return
    }
    fileNavLock = true
    set({
      filePast: step.nav.past,
      fileFuture: step.nav.future,
      selected: [step.path],
      anchor: step.path,
      focus: step.path
    })
    fileNavLock = false
  },

  setListOrder: (paths) => {
    const current = get().listOrder
    if (current.length === paths.length && current.every((path, index) => path === paths[index])) return
    set({ listOrder: paths })
  },

  setHideBroken: (on) => {
    const state = get()
    if (!on) {
      set({ hideBroken: false })
      return
    }
    const order = viewOrder({ ...state, hideBroken: true })
    if (!order.length) {
      set({ hideBroken: true, selected: [], anchor: null, focus: null })
      return
    }
    const selected = state.selected.filter((path) => order.includes(path))
    const focus = state.focus && order.includes(state.focus) ? state.focus : (selected.at(-1) ?? order[0])
    set({
      hideBroken: true,
      selected: selected.length ? selected : [focus],
      anchor: state.anchor && order.includes(state.anchor) ? state.anchor : focus,
      focus
    })
  },

  setTrackOrder: (paths) => {
    const state = get()
    const byPath = new Map(state.tracks.map((track) => [track.path, track]))
    if (paths.length !== state.tracks.length || paths.some((path) => !byPath.has(path))) return
    if (paths.every((path, index) => state.tracks[index]?.path === path)) return
    set({
      tracks: paths.map((path) => byPath.get(path) as TrackVm),
      listOrder: paths
    })
  },

  setField: (field, value) => {
    const state = get()
    const targets = selectedTracks(state)
    if (!targets.length) return
    const applyField = (APPLY_FIELDS as readonly string[]).includes(field)
    if (applyField && state.applyAll[field as (typeof APPLY_FIELDS)[number]]) {
      if (sameValue(state.applyValues[field], value)) return
      set({
        ...pushFieldUndo(state, field),
        applyValues: { ...state.applyValues, [field]: value }
      })
      return
    }
    if (targets.every((track) => sameValue(track.draft[field], value))) return
    const paths = new Set(targets.map((track) => track.path))
    set({
      ...pushFieldUndo(state, field),
      tracks: state.tracks.map((track) =>
        paths.has(track.path) ? { ...track, draft: { ...track.draft, [field]: value } } : track
      )
    })
  },

  setApply: (field, on) => {
    const state = get()
    if (state.applyAll[field] === on) return
    const targets = selectedTracks(state)
    const values = targets.map((track) => track.draft[field])
    const uniform = uniformField(values, sameValue)
    const nextValue = uniform.mixed || uniform.value === null ? emptyTags()[field] : uniform.value
    set({
      ...pushUndo(state),
      applyAll: { ...state.applyAll, [field]: on },
      applyValues: on ? { ...state.applyValues, [field]: nextValue } : state.applyValues
    })
  },

  setApplyEvery: (on) => {
    const state = get()
    const fields = APPLY_FIELDS.filter((field) => state.applyAll[field] !== on)
    if (!fields.length) return
    const targets = selectedTracks(state)
    const applyValues = { ...state.applyValues }
    if (on) fillApply(applyValues, fields, targets)
    const applyAll = { ...state.applyAll }
    for (const field of fields) applyAll[field] = on
    set({
      ...pushUndo(state),
      applyAll,
      applyValues
    })
  },

  setApplyScope: (on) => {
    const state = get()
    const fields = APPLY_FIELDS.filter((field) => state.applyAll[field] !== on)
    const coverSameState = state.applyCover === on
    if (!fields.length && coverSameState && state.fileAll === on) return
    const targets = selectedTracks(state)
    const applyValues = { ...state.applyValues }
    if (on) fillApply(applyValues, fields, targets)
    const applyAll = { ...state.applyAll }
    for (const field of fields) applyAll[field] = on
    const covers = targets.map((track) => track.draftCover)
    const uniform = uniformField(covers, coverSame)
    set({
      ...pushUndo(state),
      applyAll,
      applyValues,
      applyCover: on,
      sharedCover: on && !coverSameState ? (uniform.mixed ? null : uniform.value) : state.sharedCover,
      fileAll: on
    })
  },

  setCover: (cover) => {
    const state = get()
    if (state.applyCover) {
      if (coverSame(state.sharedCover, cover)) return
      set({ ...pushUndo(state), sharedCover: cover })
      return
    }
    const targets = selectedTracks(state)
    if (!targets.length) return
    const paths = new Set(targets.map((track) => track.path))
    set({
      ...pushUndo(state),
      tracks: state.tracks.map((track) => (paths.has(track.path) ? { ...track, draftCover: cover } : track))
    })
  },

  setApplyCover: (on) => {
    const state = get()
    if (state.applyCover === on) return
    const targets = selectedTracks(state)
    const covers = targets.map((track) => track.draftCover)
    const uniform = uniformField(covers, coverSame)
    set({
      ...pushUndo(state),
      applyCover: on,
      sharedCover: on ? (uniform.mixed ? null : uniform.value) : state.sharedCover
    })
  },

  reset: () => {
    set((state) => ({
      tracks: state.tracks.map((track) => ({
        ...track,
        draft: { ...track.original },
        draftCover: track.originalCover
      })),
      applyAll: applyOff(),
      applyCover: false,
      sharedCover: null,
      undo: [],
      redo: [],
      writeErrors: []
    }))
  },

  undoOnce: () => {
    const snap = get().undo.at(-1)
    if (!snap) return
    set((state) => ({
      ...applySnap(state, snap),
      undo: state.undo.slice(0, -1),
      redo: [...state.redo, takeSnap(state)].slice(-30)
    }))
  },

  redoOnce: () => {
    const snap = get().redo.at(-1)
    if (!snap) return
    set((state) => ({
      ...applySnap(state, snap),
      redo: state.redo.slice(0, -1),
      undo: [...state.undo, takeSnap(state)].slice(-30)
    }))
  },

  undoTo: (index) => {
    const state = get()
    const snap = state.undo[index]
    if (!snap || state.saving) return
    const undone = [...state.undo.slice(index + 1), takeSnap(state)].reverse()
    set({
      ...applySnap(state, snap),
      undo: state.undo.slice(0, index),
      redo: [...state.redo, ...undone].slice(-30)
    })
  },

  redoTo: (index) => {
    const state = get()
    const snap = state.redo[index]
    if (!snap || state.saving) return
    const passed = state.redo.slice(index + 1)
    set({
      ...applySnap(state, snap),
      undo: [...state.undo, takeSnap(state), ...passed].slice(-30),
      redo: state.redo.slice(0, index)
    })
  },

  setFileMask: (mask) =>
    set((state) => {
      if (state.fileMask === mask) return state
      return { ...pushFieldUndo(state, 'fileMask'), fileMask: mask }
    }),

  setFileDir: (directory) =>
    set((state) => {
      if (state.fileDir === directory) return state
      return { ...pushFieldUndo(state, 'fileDir'), fileDir: directory }
    }),

  setFileAll: (on) =>
    set((state) => {
      if (state.fileAll === on) return state
      return { ...pushUndo(state), fileAll: on }
    }),

  setFileNumber: (path, value) =>
    set((state) => {
      const clean = value.replace(/\D/g, '').slice(0, 6)
      if ((state.fileNumbers[path] ?? '') === clean) return state
      const fileNumbers = { ...state.fileNumbers }
      if (clean) fileNumbers[path] = clean
      else delete fileNumbers[path]
      return { ...pushFieldUndo(state, `fileNumber:${path}`), fileNumbers }
    }),

  reshuffleNumbers: () =>
    set((state) => ({
      ...pushUndo(state),
      fileNumbers: {},
      fileNumberSeed: (Math.imul(state.fileNumberSeed, 1664525) + 1013904223) >>> 0 || 1,
      fileMask: hasNumberToken(state.fileMask) ? state.fileMask : state.fileMask.trim() ? `%n% ${state.fileMask.trim()}` : '%n%'
    })),

  pickFileDir: async () => {
    if (!window.musicTagEditor) return
    const directory = await window.musicTagEditor.pickFolder()
    if (!directory) return
    set((state) => (state.fileDir === directory ? state : { ...pushUndo(state), fileDir: directory }))
  },

  requestReset: () => {
    if (draftCount(get()) === 0) return
    if (!getPrefs().confirmReset) {
      get().reset()
      return
    }
    set({ resetAsk: true })
  },

  confirmReset: () => {
    get().reset()
    set({ resetAsk: false })
  },

  dismissReset: () => set({ resetAsk: false }),

  requestClose: () => {
    const state = get()
    if (state.saving || (dirtyCount(state) > 0 && getPrefs().confirmClose)) {
      set({ closeAsk: true })
      return
    }
    void window.musicTagEditor?.confirmClose()
  },

  confirmClose: () => {
    set({ closeAsk: false })
    void window.musicTagEditor?.confirmClose()
  },

  dismissClose: () => set({ closeAsk: false }),

  requestSave: async () => {
    if (get().saving || !window.musicTagEditor) return
    const state = get()
    const plan = planState(state)
    const jobs = buildJobs(state.tracks.map(planOf), plan)
    if (!jobs.length) {
      showToast({ kind: 'ok', text: 'Нет изменений' })
      return
    }
    if (orderWrites(jobs, plan.fileName?.platform).blocked.length) {
      showToast({ kind: 'err', text: 'Несколько файлов получают одно имя' })
      return
    }
    if (jobs.length > 1 && getPrefs().confirmWrite) {
      // Превью считается кусками с уступкой потоку: окно не замирает, а список растёт по мере расчёта (как список в сайдбаре).
      const token = (previewToken += 1)
      set({ savePreviewProgress: 0, saveTotal: jobs.length, saveExcluded: [] })
      const preview = await previewJobsChunked(state.tracks.map(planOf), plan, previewWords(), {
        yieldNow: nextFrame,
        cancelled: () => token !== previewToken,
        onProgress: (done, total) => {
          if (token === previewToken) set({ savePreviewProgress: total ? done / total : 1 })
        },
        onPartial: (changes) => {
          if (token !== previewToken) return
          const skip = new Set(get().saveExcluded)
          set({ savePreview: skip.size ? changes.filter((change) => !skip.has(change.path)) : changes.slice() })
        }
      })
      if (token !== previewToken || !preview) return
      const skip = new Set(get().saveExcluded)
      const rest = skip.size ? preview.filter((change) => !skip.has(change.path)) : preview
      set({ savePreview: rest, savePreviewProgress: null, saveTotal: rest.length })
      if (!rest.length) get().dismissSave()
      return
    }
    void get().saveAll()
  },

  confirmSave: () => {
    previewToken += 1
    // saveExcluded не сбрасывается здесь: saveAll читает его и сбрасывает сам.
    set({ savePreview: null, savePreviewProgress: null, saveTotal: null })
    void get().saveAll()
  },

  dismissSave: () => {
    previewToken += 1
    set({ savePreview: null, savePreviewProgress: null, saveTotal: null, saveExcluded: [] })
  },

  excludeFromSave: (path) => {
    const state = get()
    if (!state.savePreview || state.saveExcluded.includes(path)) return
    const savePreview = state.savePreview.filter((change) => change.path !== path)
    const saveTotal = Math.max(0, (state.saveTotal ?? state.savePreview.length) - 1)
    set({ savePreview, saveTotal, saveExcluded: [...state.saveExcluded, path] })
    // Список опустел и расчёт закончен: записывать нечего.
    if (!savePreview.length && state.savePreviewProgress === null) get().dismissSave()
  },

  saveAll: async () => {
    if (get().saving || !window.musicTagEditor) return
    const state = get()
    const plan = planState(state)
    const skip = new Set(state.saveExcluded)
    const jobs = buildJobs(state.tracks.map(planOf), plan).filter((job) => !skip.has(job.path))
    if (state.saveExcluded.length) set({ saveExcluded: [] })
    if (!jobs.length) {
      showToast({ kind: 'ok', text: 'Нет изменений' })
      return
    }
    const planned = orderWrites(jobs, plan.fileName?.platform)
    if (planned.blocked.length) {
      showToast({ kind: 'err', text: 'Несколько файлов получают одно имя' })
      return
    }
    const ready = planned.ready
    set({ saving: true, writeErrors: [], savePreview: null, savePreviewProgress: null, saveTotal: null, saveExcluded: [], progress: { current: 0, total: ready.length, path: '' } })
    let stopProgress: (() => void) | undefined
    try {
      const withCovers = await withFullCovers(ready, state.tracks)
      // main шлёт tags:progress по мере записи; счётчик только растёт, чтобы запоздавшее событие не откатывало полосу
      // Событий тысячи за миг: применяется последнее, не чаще 10 раз в секунду (иначе React: Maximum update depth exceeded).
      const frame = perFrame<{ current: number; total: number; path: string }>((event) =>
        set((current) =>
          current.saving
            ? { progress: { current: Math.max(current.progress?.current ?? 0, event.current), total: event.total, path: event.path } }
            : {}
        ),
        PROGRESS_STORE_MS
      )
      const stopListening = window.musicTagEditor.onProgress((event) => frame.push(event))
      stopProgress = () => {
        stopListening()
        frame.cancel()
      }
      const results = await window.musicTagEditor.writeTags(withCovers.send)
      if (results.length !== ready.length) throw new Error('Запись вернула неполный результат')
      const byPath = new Map(ready.map((job) => [job.path, job]))
      const byResult = new Map(results.map((item) => [item.path, item]))
      const moved = new Map<string, string>()
      for (const result of results) {
        if (result.savedPath && result.savedPath !== result.path) moved.set(result.path, result.savedPath)
      }
      const ok = new Set(results.filter((item) => item.ok).map((item) => item.path))
      set((current) => {
        const tracks = current.tracks.map((track) => {
          const job = byPath.get(track.path)
          const result = byResult.get(track.path)
          if (!job || !result) return track
          const nextPath = moved.get(track.path) ?? track.path
          if (!ok.has(track.path)) return nextPath === track.path ? track : { ...track, path: nextPath }
          const original = { ...track.original, ...job.patch }
          return {
            ...track,
            path: nextPath,
            original,
            draft: { ...track.draft, ...job.patch },
            originalCover: job.cover !== undefined ? (withCovers.full.get(job.path) ?? job.cover) : track.originalCover,
            draftCover: job.cover !== undefined ? (withCovers.full.get(job.path) ?? job.cover) : track.draftCover
          }
        })
        const remap = (path: string) => moved.get(path) ?? path
        const selected = current.selected.map(remap).filter((path) => tracks.some((track) => track.path === path))
        const anchor = current.anchor ? remap(current.anchor) : null
        const fileNumbers: Record<string, string> = {}
        for (const [path, value] of Object.entries(current.fileNumbers)) fileNumbers[remap(path)] = value
        return {
          tracks,
          selected,
          fileNumbers,
          anchor: anchor && selected.includes(anchor) ? anchor : (selected[0] ?? null),
          undo: current.undo.map((snap) => remapSnap(snap, moved)),
          redo: current.redo.map((snap) => remapSnap(snap, moved))
        }
      })
      const entries = historyFromJobs(ready.filter((job) => ok.has(job.path)))
      if (Object.keys(entries).length) {
        const history = await window.musicTagEditor.pushHistory(entries)
        set({ history })
      }
      const failed = results.filter((item) => !item.ok)
      set({
        writeErrors: failed.map((item) => ({
          path: moved.get(item.path) ?? item.path,
          error: item.error ?? 'Ошибка записи',
          code: item.code
        }))
      })
      showToast(failed.length ? { kind: 'err', text: 'Часть файлов не сохранена' } : { kind: 'ok', text: 'Сохранено' })
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось сохранить' })
    } finally {
      stopProgress?.()
      set({ saving: false, progress: null })
    }
  },

  saveCopy: async (path) => {
    if (!window.musicTagEditor) return
    const state = get()
    const job = buildJobs(state.tracks.map(planOf), planState(state)).find((item) => item.path === path)
    if (!job) return
    let sendJob = job
    try {
      sendJob = (await withFullCovers([job], state.tracks)).send[0]
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось прочитать обложку' })
      return
    }
    const result = await window.musicTagEditor.saveCopy(sendJob)
    if (result.code === 'cancelled') return
    showToast(result.ok ? { kind: 'ok', text: 'Копия сохранена' } : { kind: 'err', text: result.error ?? 'Не удалось сохранить копию' })
    if (result.ok) {
      set((current) => ({
        writeErrors: current.writeErrors.filter((item) => item.path !== path)
      }))
      const entries = historyFromJobs([job])
      if (Object.keys(entries).length) {
        try {
          const history = await window.musicTagEditor.pushHistory(entries)
          set({ history })
        } catch {
          /* подсказки не мешают копии */
        }
      }
    }
  },

  notify: (item) => showToast(item),

  noteRhythm: (path, bpm, key) => {
    set((state) => ({
      tracks: state.tracks.map((track) =>
        track.path === path ? { ...track, tech: { ...track.tech, bpm, key } } : track
      )
    }))
  },

  requestPlay: (path) => {
    const state = get()
    const track = state.tracks.find((item) => item.path === path)
    if (!track || track.error) return
    if (state.nowPlaying === path) {
      set({ playCommand: { id: ++playSeq, type: 'pause', path } })
      return
    }
    const same = state.selected.length === 1 && state.selected[0] === path
    set({
      ...(same ? {} : { selected: [path], anchor: path, focus: path }),
      playCommand: { id: ++playSeq, type: 'play', path }
    })
  },

}))

// Перед записью/копией заглушки обложек (lazy) заменяются полными байтами из файлов.
// Если прочитать нельзя или файл изменился — бросаем ошибку: пустую обложку в файл не пишем никогда.
async function withFullCovers(jobs: WriteJob[], tracks: TrackVm[]): Promise<{ send: WriteJob[]; full: Map<string, CoverArt | null> }> {
  const full = new Map<string, CoverArt | null>()
  const send: WriteJob[] = []
  for (const job of jobs) {
    const cover = job.cover
    if (!cover) {
      send.push(job)
      continue
    }
    const resolved = cover.lazy ? await loadFullCover(cover, candidatesFor(tracks, cover)) : cover
    full.set(job.path, resolved)
    send.push({ ...job, cover: plainCover(resolved) })
  }
  return { send, full }
}

export function readableTracks(tracks: TrackVm[]): TrackVm[] {
  return tracks.filter((track) => !track.error)
}

type PlanInputs = Parameters<typeof planState>[0]

const PLAN_INPUT_KEYS = [
  'tracks',
  'selected',
  'applyAll',
  'applyValues',
  'applyCover',
  'sharedCover',
  'fileMask',
  'fileDir',
  'fileAll',
  'fileNumbers',
  'fileNumberSeed'
] as const

// planState читает ещё и настройки (нумерация, токены) — их смена должна сбрасывать кэш.
let prefsVersion = 0

let planCache: { inputs: PlanInputs; version: number; plan: PlanState } | null = null

function samePlanInputs(a: PlanInputs, b: PlanInputs): boolean {
  return PLAN_INPUT_KEYS.every((key) => a[key] === b[key])
}

function samePlanInputsExceptTracks(a: PlanInputs, b: PlanInputs): boolean {
  return PLAN_INPUT_KEYS.every((key) => key === 'tracks' || a[key] === b[key])
}

function sameTrackPrefix(prev: readonly TrackVm[], next: readonly TrackVm[]): boolean {
  if (prev.length > next.length) return false
  for (let index = 0; index < prev.length; index += 1) if (prev[index] !== next[index]) return false
  return true
}

let pathIndex: { tracks: readonly TrackVm[]; map: Map<string, TrackVm> } | null = null

export function trackAt(tracks: readonly TrackVm[], path: string): TrackVm | undefined {
  if (!path) return undefined
  let index = pathIndex
  if (!index || !sameTrackPrefix(index.tracks, tracks)) {
    const map = new Map<string, TrackVm>()
    for (const track of tracks) map.set(track.path, track)
    index = { tracks, map }
  } else if (index.tracks !== tracks) {
    for (let at = index.tracks.length; at < tracks.length; at += 1) index.map.set(tracks[at].path, tracks[at])
    index = { tracks, map: index.map }
  }
  pathIndex = index
  return index.map.get(path)
}

let selectionCache: { tracks: readonly TrackVm[]; selected: readonly string[]; picked: TrackVm[] } | null = null

export function selectionTracks(state: Pick<EditorState, 'tracks' | 'selected'>): TrackVm[] {
  const cache = selectionCache
  if (cache && cache.tracks === state.tracks && cache.selected === state.selected) return cache.picked
  if (cache && cache.selected === state.selected && sameTrackPrefix(cache.tracks, state.tracks)) {
    selectionCache = { tracks: state.tracks, selected: state.selected, picked: cache.picked }
    return cache.picked
  }
  const want = new Set(state.selected)
  const picked = state.tracks.filter((track) => want.has(track.path))
  selectionCache = { tracks: state.tracks, selected: state.selected, picked }
  return picked
}

// Кэш по ВХОДАМ плана, а не по identity state: state новый после любого set, а preparePlan — O(n)
// по всем трекам. Пока треки/выбор/маска не менялись, план — тот же объект (и memo-строки списка
// не перерисовываются).
function cachedPlan(state: PlanInputs): PlanState {
  if (planCache && planCache.version === prefsVersion && samePlanInputs(planCache.inputs, state)) return planCache.plan
  // Дописанные в конец треки не меняют план, пока в них нет нумерации. Иначе preparePlan
  // заново обходит все файлы, и memo-строки списка перерисовываются из-за нового объекта плана.
  if (
    planCache &&
    planCache.version === prefsVersion &&
    samePlanInputsExceptTracks(planCache.inputs, state) &&
    sameTrackPrefix(planCache.inputs.tracks, state.tracks) &&
    !planCache.plan.fileName?.numbers
  ) {
    const added = state.tracks.slice(planCache.inputs.tracks.length)
    if (!added.length || !numberingActive(added.map(planOf), planCache.plan)) {
      planCache = { inputs: { ...planCache.inputs, tracks: state.tracks }, version: planCache.version, plan: planCache.plan }
      return planCache.plan
    }
  }
  const plan = planState(state)
  planCache = {
    inputs: {
      tracks: state.tracks,
      selected: state.selected,
      applyAll: state.applyAll,
      applyValues: state.applyValues,
      applyCover: state.applyCover,
      sharedCover: state.sharedCover,
      fileMask: state.fileMask,
      fileDir: state.fileDir,
      fileAll: state.fileAll,
      fileNumbers: state.fileNumbers,
      fileNumberSeed: state.fileNumberSeed
    },
    version: prefsVersion,
    plan
  }
  return plan
}

export function editorPlan(state: EditorState): PlanState {
  return cachedPlan(state)
}

let draftCache: {
  tracks: TrackVm[]
  applyAll: PlanState['applyAll']
  applyValues: TrackTags
  applyCover: boolean
  sharedCover: CoverArt | null
  value: number
} | null = null

export function draftCount(state: Pick<EditorState, 'tracks' | 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover'>): number {
  const plan: PlanState = {
    applyAll: state.applyAll,
    applyValues: state.applyValues,
    applyCover: state.applyCover,
    sharedCover: state.sharedCover
  }
  const cache = draftCache
  if (
    cache &&
    cache.tracks === state.tracks &&
    cache.applyAll === state.applyAll &&
    cache.applyValues === state.applyValues &&
    cache.applyCover === state.applyCover &&
    cache.sharedCover === state.sharedCover
  ) {
    return cache.value
  }
  if (
    cache &&
    cache.applyAll === state.applyAll &&
    cache.applyValues === state.applyValues &&
    cache.applyCover === state.applyCover &&
    cache.sharedCover === state.sharedCover &&
    sameTrackPrefix(cache.tracks, state.tracks)
  ) {
    let value = cache.value
    for (let index = cache.tracks.length; index < state.tracks.length; index += 1) {
      if (trackDirty(planOf(state.tracks[index]), plan)) value += 1
    }
    draftCache = { tracks: state.tracks, applyAll: state.applyAll, applyValues: state.applyValues, applyCover: state.applyCover, sharedCover: state.sharedCover, value }
    return value
  }
  const value = state.tracks.filter((track) => trackDirty(planOf(track), plan)).length
  draftCache = {
    tracks: state.tracks,
    applyAll: state.applyAll,
    applyValues: state.applyValues,
    applyCover: state.applyCover,
    sharedCover: state.sharedCover,
    value
  }
  return value
}

let dirtyCache: { plan: PlanState; tracks: TrackVm[]; value: number } | null = null

export function dirtyCount(state: Pick<EditorState, 'tracks' | 'selected' | 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover' | 'fileMask' | 'fileDir' | 'fileAll' | 'fileNumbers' | 'fileNumberSeed'>): number {
  const plan = cachedPlan(state)
  if (dirtyCache && dirtyCache.plan === plan && dirtyCache.tracks === state.tracks) return dirtyCache.value
  if (dirtyCache && dirtyCache.plan === plan && sameTrackPrefix(dirtyCache.tracks, state.tracks)) {
    let value = dirtyCache.value
    for (let index = dirtyCache.tracks.length; index < state.tracks.length; index += 1) {
      if (trackDirty(planOf(state.tracks[index]), plan)) value += 1
    }
    dirtyCache = { plan, tracks: state.tracks, value }
    return value
  }
  const value = state.tracks.filter((track) => trackDirty(planOf(track), plan)).length
  dirtyCache = { plan, tracks: state.tracks, value }
  return value
}

subscribePrefs(() => {
  prefsVersion += 1
  useEditor.setState((state) => ({ fileNumberSeed: state.fileNumberSeed }))
})

let fileNavLock = false
let fileNavSeen: string | null = null

useEditor.subscribe((state, prev) => {
  // Догрузка пачек и правка тегов не меняют текущий файл. Не сканируем все пути на каждое такое обновление.
  if (
    state.selected === prev.selected &&
    state.focus === prev.focus &&
    state.anchor === prev.anchor &&
    state.filePast === prev.filePast &&
    state.fileFuture === prev.fileFuture &&
    state.tracks.length >= prev.tracks.length
  ) {
    return
  }
  const current = currentTrackPath(state)
  if (fileNavLock) {
    fileNavSeen = current
    return
  }
  const alive = new Set(state.tracks.map((track) => track.path))
  const next = noteFileVisit({ past: state.filePast, future: state.fileFuture }, fileNavSeen, current, alive)
  fileNavSeen = current && alive.has(current) ? current : null
  if (samePaths(state.filePast, next.past) && samePaths(state.fileFuture, next.future)) return
  fileNavLock = true
  useEditor.setState({ filePast: next.past, fileFuture: next.future })
  fileNavLock = false
})
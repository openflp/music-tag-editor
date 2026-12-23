// Кэшируемые выборки из состояния редактора: планы записи, число изменённых файлов, выбранные треки.
import { dirsOf } from '@/features/editor/lib/folders'
import { recentKey } from '@/features/editor/lib/recent-folders'
import type { CoverArt, TrackTags, WriteJob } from '@shared/types'
import { candidatesFor, loadFullCover, plainCover } from '@/entities/track/cover-cache'
import { numberingActive, preparePlan, trackDirty, type PlanState } from '@shared/plan'
import { WORKSPACE } from '@/features/editor/lib/folders'
import { EditorState, TrackVm } from './types'
import { bulkOf, foldersFor, groupFor, groupTracks, planOf, planState, scoped } from './helpers'

// Перед записью/копией заглушки обложек (lazy) заменяются полными байтами из файлов.
// Если прочитать нельзя или файл изменился — бросаем ошибку: пустую обложку в файл не пишем никогда.
export async function withFullCovers(jobs: WriteJob[], tracks: TrackVm[]): Promise<{ send: WriteJob[]; full: Map<string, CoverArt | null> }> {
  const full = new Map<string, CoverArt | null>()
  const send: WriteJob[] = []
  // Одинаковые обложки — один объект на весь пакет: structured clone передаёт его через IPC один раз.
  const shared = new Map<string, CoverArt>()
  for (const job of jobs) {
    const cover = job.cover
    if (!cover) {
      send.push(job)
      continue
    }
    const resolved = cover.lazy ? await loadFullCover(cover, candidatesFor(tracks, cover)) : cover
    full.set(job.path, resolved)
    const key = `${resolved.mime}\n${resolved.dataBase64}`
    let plain = shared.get(key)
    if (!plain) shared.set(key, (plain = plainCover(resolved)))
    send.push({ ...job, cover: plain })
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
  'fileClean',
  'fileAll',
  'fileNumbers',
  'fileNumberSeed',
  'fileApplied'
] as const

// planState читает ещё и настройки (нумерация, токены) — их смена должна сбрасывать кэш.
let prefsVersion = 0

/** Настройки поменялись: кэши планов (зависят от шаблонов имён и т. п.) нужно пересчитать. */
export function bumpPrefsVersion(): void {
  prefsVersion += 1
}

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
      fileClean: state.fileClean,
      fileAll: state.fileAll,
      fileNumbers: state.fileNumbers,
      fileNumberSeed: state.fileNumberSeed,
      fileApplied: state.fileApplied
    },
    version: prefsVersion,
    plan
  }
  return plan
}

export function editorPlan(state: EditorState): PlanState {
  return cachedPlan(scoped(state))
}

// buildJob на каждый файл — самое дорогое в боковой панели. Трек и план неизменяемы, поэтому ответ
// для той же пары объектов не меняется: при догрузке и перерисовках считаются только новые файлы.
const dirtyMemo = new WeakMap<PlanState, WeakMap<TrackVm, boolean>>()

export function isTrackDirty(track: TrackVm, plan: PlanState): boolean {
  let known = dirtyMemo.get(plan)
  if (!known) dirtyMemo.set(plan, (known = new WeakMap()))
  let value = known.get(track)
  if (value === undefined) known.set(track, (value = trackDirty(planOf(track), plan)))
  return value
}

// Планы неактивных папок живут между пачками: дописанные в конец файлы не меняют план, пока нет нумерации.
type GroupPlan = { bulk: unknown; selected: readonly string[]; version: number; tracks: TrackVm[]; plan: PlanState }

const groupPlans = new Map<string, GroupPlan>()

function groupPlan(state: EditorState, group: string): PlanState {
  const tracks = groupTracks(state, group)
  const bulk = state.parked[group]
  const cache = groupPlans.get(group)
  if (
    cache &&
    cache.bulk === bulk &&
    cache.selected === state.selected &&
    cache.version === prefsVersion &&
    !cache.plan.fileName?.numbers &&
    sameTrackPrefix(cache.tracks, tracks)
  ) {
    const added = tracks.slice(cache.tracks.length)
    if (!added.length || !numberingActive(added.map(planOf), cache.plan)) {
      cache.tracks = tracks
      return cache.plan
    }
  }
  const plan = planState({ ...state, ...bulkOf(state, group), tracks })
  groupPlans.set(group, { bulk, selected: state.selected, version: prefsVersion, tracks, plan })
  return plan
}

let plansCache: { inputs: unknown[]; lookup: (path: string) => PlanState } | null = null

/** План для любого файла списка: у каждой папки свои массовые правки. */
export function trackPlans(state: EditorState): (path: string) => PlanState {
  const current = editorPlan(state)
  const inputs = [current, state.folders, state.grouped, state.parked, foldersFor(state).length ? state.tracks : null]
  if (plansCache && plansCache.inputs.every((value, index) => value === inputs[index])) return plansCache.lookup
  const others = new Map<string, PlanState>()
  const lookup = (path: string): PlanState => {
    const group = groupFor(state, path)
    if (group === state.active) return current
    let plan = others.get(group)
    if (!plan) {
      plan = groupPlan(state, group)
      others.set(group, plan)
    }
    return plan
  }
  plansCache = { inputs, lookup }
  return lookup
}

let foldersDirtyCache: { lookup: (path: string) => PlanState; tracks: TrackVm[]; value: ReadonlySet<string> } | null = null

/** Папки с несохранёнными изменениями (WORKSPACE — рабочая область). */
export function dirtyFolders(state: EditorState): ReadonlySet<string> {
  const lookup = trackPlans(state)
  if (foldersDirtyCache && foldersDirtyCache.lookup === lookup && foldersDirtyCache.tracks === state.tracks) return foldersDirtyCache.value
  const value = new Set<string>()
  for (const track of state.tracks) {
    const group = groupFor(state, track.path)
    if (!value.has(group) && isTrackDirty(track, lookup(track.path))) value.add(group)
  }
  foldersDirtyCache = { lookup, tracks: state.tracks, value }
  return value
}

let treeDirtyCache: { lookup: (path: string) => PlanState; tracks: TrackVm[]; folders: readonly string[]; value: ReadonlySet<string> } | null = null

/** Для отметок в дереве: все папки (корни и подпапки), внутри которых есть несохранённые изменения. */
export function dirtyTreeDirs(state: EditorState): ReadonlySet<string> {
  const lookup = trackPlans(state)
  const cache = treeDirtyCache
  if (cache && cache.lookup === lookup && cache.tracks === state.tracks && cache.folders === state.folders) return cache.value
  const value = new Set<string>()
  for (const track of state.tracks) {
    if (!isTrackDirty(track, lookup(track.path))) continue
    for (const dir of dirsOf(track.path, state.folders, recentKey)) value.add(dir)
  }
  treeDirtyCache = { lookup, tracks: state.tracks, folders: state.folders, value }
  return value
}

let draftCache: {
  tracks: TrackVm[]
  applyAll: PlanState['applyAll']
  applyValues: TrackTags
  applyCover: boolean
  sharedCover: CoverArt | null
  value: number
} | null = null

export function draftCount(input: Pick<EditorState, 'tracks' | 'folders' | 'grouped' | 'active' | 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover'>): number {
  const state = scoped(input)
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

export function dirtyCount(input: Pick<EditorState, 'tracks' | 'folders' | 'grouped' | 'active' | 'selected' | 'applyAll' | 'applyValues' | 'applyCover' | 'sharedCover' | 'fileMask' | 'fileDir' | 'fileClean' | 'fileAll' | 'fileNumbers' | 'fileNumberSeed' | 'fileApplied'>): number {
  const state = scoped(input)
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

/** Стартовый экран: ничего не открыто и ничего не читается. Тогда инструменты списка (вид, счётчик, обновить,
 *  фильтр, очистить) не показываются — им не с чем работать. */
export function isStartScreen(state: EditorState): boolean {
  return state.tracks.length === 0 && !state.loading && !state.sourceDir && state.loadingDirs.length === 0
}

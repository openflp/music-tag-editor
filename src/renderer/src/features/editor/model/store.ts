import type { HistoryMap, TrackSnapshot, TagField, TrackTags, WriteJob, WriteResult } from '@shared/types'
import { noteFileVisit, stepFileNav } from '@shared/file-nav'
import { collectHistory } from '@shared/history'
import { APPLY_FIELDS, emptyHistory, emptyTags, fileCap } from '@shared/types'
import { buildJobs, settleDraft, coverSame, previewJobsChunked, sameValue, uniformField, numberedFields, writtenTags } from '@shared/plan'
import { hasNumberToken, orderWrites } from '@shared/filename'
import { getPrefs, setConfirmClearLoad, subscribePrefs } from '@/features/settings/prefs'
import { perFrame } from '@/features/editor/lib/per-frame'
import { isFolderDrop, rememberFile, rememberFolder, renameRecentFolder } from '@/features/editor/lib/recent-folders'
import { WORKSPACE, addRoot, dirsOf, insideDir, rootKey, groupOf } from '@/features/editor/lib/folders'
import { getSideView, subscribeSideView } from '@/features/editor/lib/side-view'
import { unsupportedFields } from '@shared/extra-tags'
import { getPack, tr } from '@/shared/i18n'
import { toast as pushToast } from '@/components/ui/toast'
import { getAppSettings, setSettingsErrorHandler } from '@/features/settings/app-settings'
import { create } from 'zustand'
import { candidatesFor, keepCover, releaseCovers } from '@/entities/track/cover-cache'

// Публичный API модуля: реализация разнесена по types.ts (типы), helpers.ts (чистые функции состояния)
// и selectors.ts (кэшируемые выборки), чтобы остальной код по-прежнему импортировал всё из store.
export type { TrackVm, Toast } from './types'
export { historyEntries } from './helpers'
export { dirtyCount, dirtyFolders, dirtyTreeDirs, draftCount, editorPlan, isStartScreen, isTrackDirty, readableTracks, selectionTracks, trackAt, trackPlans } from './selectors'
import { EditorState, Toast, TrackVm } from './types'
import { hasEdits, revertOnly, spreadEdits } from './scope'
import { applyOff, applySnap, bake, bulkOf, currentTrackPath, emptyBulk, extendOrder, fillApply, foldersFor, folderTracks, groupFor, inDir, mergeRefreshed, orderIn, pruneHidden, pathKey, pickBulk, planOf, planState, regroupHistory, previewWords, pushFieldUndo, pushUndo, regroup, remapSnap, resetTypingBurst, samePaths, scoped, selectedTracks, span, takeSnap, toVm, viewOrder, withoutNumbers, isLocked, renamed } from './helpers'
import { markApplied, rebaseHistory, type Reread } from './history-sync'
import { dirtyFolders, isTrackDirty, trackPlans, draftCount, withFullCovers, bumpPrefsVersion } from './selectors'

function unlocked(): Promise<void> {
  return new Promise((resolve) => {
    const stop = useEditor.subscribe((state) => {
      if (isLocked(state)) return
      stop()
      resolve()
    })
  })
}

function hasUnsaved(state: EditorState, paths: readonly string[]): boolean {
  const only = new Set(paths)
  const plans = trackPlans(state)
  return state.tracks.some((track) => only.has(track.path) && isTrackDirty(track, plans(track.path)))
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
const LOAD_FLUSH_MAX_MS = 1500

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

const TOAST_MS = 3200

const ERROR_TOAST_MS = 6000

let errorToast: { text: string; id: string } | null = null

/** Называет файлы, из-за которых остановлена вся запись. */
function sameNameText(blocked: readonly { path: string }[]): string {
  const names = blocked.slice(0, 3).map((job) => job.path.split(/[\\/]/).pop()).join(', ')
  return `${tr('Несколько файлов получают одно имя')}: ${names}${blocked.length > 3 ? '…' : ''}`
}

function showToast(item: Toast): void {
  const pack = getPack()
  const description = tr(item.text)
  if (item.kind === 'err') {
    // Ошибка висит дольше обычного уведомления: её надо успеть прочитать. Повтор того же текста
    // заменяет прежнее уведомление, иначе одинаковые ошибки копились бы стопкой.
    if (errorToast && errorToast.text === description) pushToast.close(errorToast.id)
    errorToast = {
      text: description,
      id: pushToast.add({ title: pack.failed, description, type: 'error', priority: 'high', timeout: ERROR_TOAST_MS })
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

export function currentWriteEpoch(): number {
  return writeEpoch
}

// Папки, закрытые во время чтения: чтение остальных не прерывается, а их файлы из пачек отбрасываются.
const closedWhileLoading = new Set<string>()

// Идущие добавления (addPaths): что читает каждое и какие папки закрыли, пока оно шло.
const activeAdds = new Set<{ inputs: readonly string[]; skip: string[] }>()

function beginLoad(set: (partial: Partial<EditorState>) => void): void {
  activeLoads += 1
  set({ loading: true })
}

function endLoad(set: (partial: Partial<EditorState>) => void, epoch: number): void {
  if (epoch !== readEpoch) return
  activeLoads = Math.max(0, activeLoads - 1)
  if (activeLoads === 0) {
    closedWhileLoading.clear()
    set({ loading: false })
  }
}

// Какие корни папок читаются (счётчик на ключ: чтения одной папки могут перекрываться).
const dirLoads = new Map<string, number>()

function dirLoadStart(set: (partial: Partial<EditorState>) => void, keys: string[]): void {
  if (!keys.length) return
  for (const key of keys) dirLoads.set(key, (dirLoads.get(key) ?? 0) + 1)
  set({ loadingDirs: [...dirLoads.keys()] })
}

function dirLoadEnd(set: (partial: Partial<EditorState>) => void, keys: string[]): void {
  let changed = false
  for (const key of keys) {
    const left = (dirLoads.get(key) ?? 0) - 1
    if (left > 0) dirLoads.set(key, left)
    else if (dirLoads.delete(key)) changed = true
  }
  if (changed) set({ loadingDirs: [...dirLoads.keys()] })
}

function abortLibraryRead(set: (partial: Partial<EditorState>) => void): void {
  readEpoch += 1
  activeLoads = 0
  dirLoads.clear()
  closedWhileLoading.clear()
  activeAdds.clear()
  set({ loading: false, loadingDirs: [] })
  window.musicTagEditor?.cancelRead()
}

/** Лимит списка из настроек. Спрашиваем main: при запуске настройки окна могут быть ещё не загружены. */
async function listCap(): Promise<number> {
  const snapshot = await window.musicTagEditor?.getAppSettings?.()
  return fileCap((snapshot ?? getAppSettings()).settings.maxFiles)
}

function historyFromJobs(jobs: WriteJob[]): Partial<HistoryMap> {
  return collectHistory(jobs.map((job) => job.patch))
}

/** Задан ли шаблон имени, папка или ручные номера: их тоже есть что сбрасывать. */
export const hasExportPlan = (state: Pick<EditorState, 'fileMask' | 'fileDir' | 'fileClean' | 'fileNumbers'>): boolean =>
  Boolean(state.fileMask || state.fileDir || state.fileClean.length || Object.keys(state.fileNumbers).length)

/** Правка маски, папки или чистки имени относится к файлам, выделенным в этот момент. */
/** Растёт при каждой записи и переименовании на диске: чтение, начатое раньше, не должно перетирать их результат. */
let writeEpoch = 0
// пока копия пишется (или открыт диалог), повторное нажатие «Копия» ничего не делает
let copying = false

const mixedField = (tracks: TrackVm[], field: (typeof APPLY_FIELDS)[number]): boolean =>
  uniformField(tracks.map((track) => track.draft[field]), sameValue).mixed

const retarget = (state: EditorState) => ({ fileApplied: [], fileAll: false, fileTargets: state.selected })

/** В «Недавние» попадают только прочитанные папки: у неудачной в списке остаётся строка с ошибкой на её путь (P17). */
export function rememberOpened(dirs: readonly string[]): void {
  const { tracks } = useEditor.getState()
  // в обратном порядке: первая из открытых оказывается вверху списка
  for (const dir of [...dirs].reverse()) {
    if (!tracks.some((track) => track.error && pathKey(track.path) === pathKey(dir))) rememberFolder(dir)
  }
}

/** P21: после записи поле, не поддержанное форматом, показывает то, что осталось в файле. */
function dropUnsupported(track: TrackVm): TrackVm {
  const changed = (unsupportedFields(track.path) as TagField[]).filter((field) => track.draft[field] !== track.original[field])
  if (!changed.length) return track
  return { ...track, draft: { ...track.draft, ...Object.fromEntries(changed.map((field) => [field, track.original[field]])) } }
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
  ...emptyBulk(),
  history: emptyHistory(),
  loading: false,
  loadingDirs: [],
  saving: false,
  progress: null,
  writeErrors: [],
  writeState: 'run',
  saveSpread: false,
  sourceDir: null,
  folders: [],
  closed: [],
  grouped: getSideView() === 'tree',
  active: WORKSPACE,
  parked: {},
  closeFolderAsk: null,
  savePreview: null,
  savePreviewProgress: null,
  saveTotal: null,
  saveExcluded: [],
  resetAsk: false,
  resetOnly: null,
  saveOnly: null,
  closeAsk: false,
  closeForUpdate: false,
  reloadAsk: false,
  clearAsk: false,
  removeAsk: null,
  removed: [],
  renaming: null,
  setRenaming: (path) => set({ renaming: path }),
  pickedFolder: null,
  setPickedFolder: (path) => set({ pickedFolder: path }),

  checkLoose: async () => {
    const api = window.musicTagEditor
    if (!api) return
    const { tracks, folders } = get()
    const loose = tracks.filter((track) => !folders.some((dir) => inDir(track.path, dir))).map((track) => track.path)
    if (!loose.length) return
    const gone = new Set(await api.missingPaths(loose))
    const checked = new Set(loose)
    set((state) => {
      let changed = false
      const next = state.tracks.map((track) => {
        if (!checked.has(track.path) || Boolean(track.missing) === gone.has(track.path)) return track
        changed = true
        return { ...track, missing: gone.has(track.path) }
      })
      return changed ? { tracks: next } : {}
    })
  },

  renamePath: async (kind, from, name) => {
    const api = window.musicTagEditor
    if (!api) return
    if (get().loading || isLocked(get())) {
      showToast({ kind: 'err', text: 'Дождитесь окончания чтения или записи' })
      return
    }
    // и до, и после: устаревшим считается чтение, начатое как раньше переименования, так и во время него
    writeEpoch += 1
    const result = await api.renamePath(from, name, kind)
    if (!result.ok) {
      showToast({ kind: 'err', text: result.error })
      return
    }
    writeEpoch += 1
    renameRecentFolder(from, result.path)
    set((state) => renamed(state, kind, from, result.path))
  },
  liveFailures: [],

  addPaths: async (paths) => {
    // Пути от второго запуска не теряются: ждём конца записи или закрытия окна подтверждения (аудит P9).
    while (isLocked(get())) await unlocked()
    const known = new Set(get().tracks.map((track) => pathKey(track.path)))
    const fresh = paths.map((item) => item.trim()).filter((item) => item && !known.has(pathKey(item)))
    if (!window.musicTagEditor) return
    if (!fresh.length) {
      if (paths.some((item) => item.trim())) showToast({ kind: 'err', text: 'Файлы уже в списке' })
      return
    }
    const have = new Set<string>()
    const remember = (track: { path: string; real?: string }): void => {
      have.add(pathKey(track.path))
      if (track.real) have.add(pathKey(track.real))
    }
    get().tracks.forEach(remember)
    let cap = Infinity
    let overflow = false
    let duplicates = 0
    let tracked = get().tracks
    const commit = (incoming: TrackSnapshot[]) => {
      if (!incoming.length) return
      set((state) => {
        if (state.tracks !== tracked) {
          have.clear()
          state.tracks.forEach(remember)
          tracked = state.tracks
        }
        const added: TrackSnapshot[] = []
        for (const item of incoming) {
          if (!item.path) continue
          // Пачки не различают запросы, поэтому файл закрытой папки берём, только если именно этот запрос открывает его заново.
          const inClosed = (dir: string): boolean => inDir(item.path, dir)
          // Начатое раньше закрытия отбрасывает всю папку. Начатое позже берёт из неё только то, что само открывает.
          const dropped = job.skip.some(inClosed) || ([...closedWhileLoading].some(inClosed) && !fresh.some((input) => inDir(item.path, input)))
          if (dropped) {
            skipped += 1
            continue
          }
          if (have.has(pathKey(item.path)) || (item.real && have.has(pathKey(item.real)))) {
            duplicates += 1
            continue
          }
          // лимит — на весь список, а не на одно добавление
          if (state.tracks.length + added.length >= cap) {
            overflow = true
            continue
          }
          remember(item)
          added.push(item)
          if (item.error) freshErrors.push(item.error)
          else addedOk += 1
        }
        if (!added.length) return state
        const tracks = [...state.tracks, ...added.map(toVm)]
        tracked = tracks
        const listOrder = extendOrder(state, added.map((item) => item.path))
        const base = { tracks, ...(listOrder ? { listOrder } : {}) }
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
    let skipped = 0
    const job = { inputs: fresh, skip: [] as string[] }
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
      // Каждый коммит стоит O(всех файлов), поэтому чем длиннее список, тем крупнее и реже пачки.
      if (buffer.length >= Math.max(LOAD_FLUSH_ROWS, tracked.length >> 2)) {
        flush()
        return
      }
      if (timer === undefined) timer = setTimeout(flush, Math.min(LOAD_FLUSH_MAX_MS, LOAD_FLUSH_MS + tracked.length / 10))
    }
    beginLoad(set)
    const dirs = fresh.filter((path) => isFolderDrop(path, window.musicTagEditor.platform === 'linux'))
    if (dirs.length) set((state) => regroup(state, dirs.reduce((list, dir) => addRoot(list, dir, pathKey), state.folders)))
    const loadingKeys = dirs.map((dir) => rootKey(dir, pathKey))
    dirLoadStart(set, loadingKeys)
    loadFlushers.add(flush)
    activeAdds.add(job)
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
    let cut = false
    let sawTracks = false
    try {
      cap = await listCap()
      // stream: треки идут только пачками (onTrackBatch), без повторной отправки всего массива
      const snapshots = await window.musicTagEditor.readTags(fresh, { stream: true, id: streamId })
      sawTracks = snapshots.length > 0
      cut = Boolean(await window.musicTagEditor.takeTruncated?.(streamId))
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
      // после flush: последняя пачка тоже могла не поместиться
      if (alive() && !failed && (cut || overflow)) showToast({ kind: 'err', text: getPack().listTruncated })
      loadFlushers.delete(flush)
      activeAdds.delete(job)
      dirLoadEnd(set, loadingKeys)
      endLoad(set, epoch)
      if (alive() && !failed) {
        // отдельно открытые файлы — в «Недавние»; в обратном порядке, чтобы первый оказался сверху
        const readable = new Set(get().tracks.filter((track) => !track.error).map((track) => pathKey(track.path)))
        for (const path of [...fresh].reverse()) {
          if (!dirs.includes(path) && readable.has(pathKey(path))) rememberFile(path)
        }
      }
      if (alive() && !failed && addedOk === 0 && !skipped && !overflow) showToast({ kind: 'err', text: loadMiss(freshErrors, sawTracks || duplicates > 0) })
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
    await get().addPaths(paths)
    // после загрузки: список недавних не перестраивается на глазах перед открытием
    rememberOpened([dir])
  },

  openRecentFolder: async (path) => {
    const dir = path.trim()
    if (!dir || !window.musicTagEditor) return
    await get().addPaths([dir])
    // из списка файлов сюда приходит файл: в недавние папки он не попадает
    if (isFolderDrop(dir, window.musicTagEditor.platform === 'linux')) rememberOpened([dir])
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

  rescan: async () => {
    const epoch = readEpoch
    const hadTracks = get().tracks.length > 0
    const scanned = get().folders
    if (scanned.length) await get().refreshSource()
    // «Стоп» меняет эпоху чтения: дальше не идём.
    if (epoch !== readEpoch || !hadTracks) return
    // Файлы открытых папок только что прочитаны, второй раз их не читаем.
    const loose = get().tracks.filter((track) => !scanned.some((dir) => inDir(track.path, dir)))
    if (loose.length) await get().refresh(loose)
  },

  refresh: async (only) => {
    const current = only ?? get().tracks
    if (!current.length || get().loading || get().saving || !window.musicTagEditor) return
    const epoch = readEpoch
    const written = writeEpoch
    beginLoad(set)
    const loadingKeys = only ? [] : get().folders.map((folder) => rootKey(folder, pathKey))
    dirLoadStart(set, loadingKeys)
    try {
      const requested = current.map((track) => track.path)
      const readId = `r-${(loadSerial += 1)}`
      // эти файлы уже в списке: лимит не должен мешать перечитать их
      const snapshots = await window.musicTagEditor.readTags(requested, { id: readId, all: true })
      // P34: ошибка чтения не стирает прежние данные; отсутствующий на диске файл зачёркивается
      const failed = requested.filter((path) => snapshots.some((item) => item.error && pathKey(item.path) === pathKey(path)))
      const gone = new Set(failed.length ? await window.musicTagEditor.missingPaths(failed) : [])
      if (epoch !== readEpoch) return
      // пока читали, файлы записывали: прочитанное могло устареть
      if (written !== writeEpoch) return
      const byPath = new Map<string, TrackSnapshot>()
      // Сопоставляем по пути, а не по номеру: main пропускает дубли после realpath, и номера сдвигаются (аудит P8).
      const answers = new Map(snapshots.map((snapshot) => [pathKey(snapshot.path), snapshot]))
      for (const path of requested) {
        const snapshot = answers.get(pathKey(path))
        if (snapshot) byPath.set(path, snapshot)
      }
      set((state) => {
        // Состав берём ТЕКУЩИЙ, не снятый до await: убранный за время чтения файл не воскресает,
        // добавленный не пропадает (аудит B3). Несохранённые правки сохраняются (mergeRefreshed).
        const remap = new Map<string, string>()
        const reread: Reread[] = []
        const tracks = state.tracks.map((track) => {
          const snapshot = byPath.get(track.path)
          if (!snapshot) return track
          if (snapshot.error && (!track.error || gone.has(track.path))) return { ...track, missing: gone.has(track.path) }
          const merged = mergeRefreshed(track, snapshot)
          reread.push({ from: track, to: merged })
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
          writeErrors: state.writeErrors.filter((item) => present.has(item.path)),
          ...rebaseHistory(state, reread)
        }
      })
    } catch (error) {
      if (epoch === readEpoch) showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось обновить файлы' })
    } finally {
      dirLoadEnd(set, loadingKeys)
      endLoad(set, epoch)
    }
  },

  refreshSource: async (only, quiet = false) => {
    // обычное «Обновить» возвращает и убранные из списка файлы
    if (!quiet) set({ removed: [] })
    if (!get().folders.length || get().loading || get().saving || !window.musicTagEditor) return
    const epoch = readEpoch
    if (!quiet) beginLoad(set)
    const loadingKeys = get().folders.map((folder) => rootKey(folder, pathKey))
    if (!quiet) dirLoadStart(set, loadingKeys)
    try {
      for (const dir of get().folders) {
      if (quiet && only && !only.includes(dir)) continue
      if (epoch !== readEpoch) return
      // Папку могли закрыть, пока читались предыдущие.
      if (!get().folders.includes(dir)) continue
      const written = writeEpoch
      const readId = `r-${(loadSerial += 1)}`
      const cap = await listCap()
      const snapshots = await window.musicTagEditor.readTags([dir], { id: readId })
      const truncated = Boolean(await window.musicTagEditor.takeTruncated?.(readId))
      if (epoch !== readEpoch) return
      if (written !== writeEpoch || get().saving) return
      if (!get().folders.includes(dir)) continue
      // Папку не удалось прочитать (удалена, отключён диск или сетевой ресурс): main отвечает одной записью
      // с ошибкой на путь самой папки. Это не «в папке пусто», поэтому список и несохранённые правки не трогаем.
      const root = (value: string): string => pathKey(value.replace(/[\\/]+$/, ''))
      if (snapshots.length && snapshots.every((item) => item.error && root(item.path) === root(dir))) {
        // Папки нет совсем — её файлы зачёркиваются. Иначе это сбой чтения, список не трогаем.
        if ((await window.musicTagEditor.missingPaths([dir])).length) {
          set((state) => ({ tracks: state.tracks.map((track) => (inDir(track.path, dir) && !track.missing ? { ...track, missing: true } : track)) }))
        } else if (!quiet) showToast({ kind: 'err', text: loadMiss(snapshots.flatMap((item) => (item.error ? [item.error] : [])), true) })
        continue
      }
      if (quiet) {
        /* слежение не показывает уведомления */
      } else if (!snapshots.length) showToast({ kind: 'err', text: 'В папке нет аудиофайлов' })
      else if (snapshots.every((item) => item.error)) showToast({ kind: 'err', text: loadMiss(snapshots.flatMap((item) => item.error ? [item.error] : []), true) })
      // P16: при обрезанном чтении «нет в ответе» не значит «нет на диске»
      let gone: Set<string> | null = null
      if (truncated) {
        if (!quiet) showToast({ kind: 'err', text: getPack().listTruncated })
        const listed = new Set(snapshots.map((item) => pathKey(item.path)))
        const unread = get().tracks.filter((track) => inDir(track.path, dir) && !listed.has(pathKey(track.path))).map((track) => track.path)
        gone = new Set(unread.length ? await window.musicTagEditor.missingPaths(unread) : [])
        if (epoch !== readEpoch) return
        if (written !== writeEpoch || get().saving) return
      }
      let overflow = false
      set((state) => {
        const fresh = new Map(snapshots.map((snapshot) => [pathKey(snapshot.path), snapshot]))
        const reread: Reread[] = []
        const kept = state.tracks
          .map((track) => {
            const snapshot = fresh.get(pathKey(track.path))
            // правки в черновиках внутри папки сохраняются (аудит B3)
            if (snapshot) {
              // P34: файл есть в папке, но не прочитался: прежние теги остаются
              if (snapshot.error && !track.error) return track.missing ? { ...track, missing: false } : track
              const merged = mergeRefreshed(track, snapshot)
              reread.push({ from: track, to: merged })
              return merged.missing ? { ...merged, missing: false } : merged
            }
            // Файла больше нет на диске: остаётся в списке зачёркнутым.
            if (!inDir(track.path, dir)) return track
            if (gone) return Boolean(track.missing) === gone.has(track.path) ? track : { ...track, missing: gone.has(track.path) }
            return track.missing ? track : { ...track, missing: true }
          })
        const have = new Set(kept.flatMap((track) => (track.real ? [pathKey(track.path), pathKey(track.real)] : [pathKey(track.path)])))
        for (const snapshot of snapshots) {
          const key = pathKey(snapshot.path)
          const real = snapshot.real ? pathKey(snapshot.real) : key
          if (have.has(key) || have.has(real) || state.removed.includes(key)) continue
          if (kept.length >= cap) {
            overflow = true
            continue
          }
          have.add(key)
          have.add(real)
          kept.push(toVm(snapshot))
        }
        const selected = state.selected.filter((path) => kept.some((track) => track.path === path))
        const anchor = state.anchor && selected.includes(state.anchor) ? state.anchor : (selected[0] ?? kept[0]?.path ?? null)
        const next = selected.length ? selected : anchor ? [anchor] : []
        const focus = state.focus && next.includes(state.focus) ? state.focus : anchor
        // Подпапки, исчезнувшие с диска, не должны оставаться в списке свёрнутых.
        const rootDir = rootKey(dir, pathKey)
        const alive = new Set(kept.flatMap((track) => dirsOf(track.path, state.folders, pathKey)))
        const closed = state.closed.filter((item) => !insideDir(item, rootDir) || alive.has(item))
        return { tracks: kept, selected: next, anchor, focus, closed, ...rebaseHistory(state, reread) }
      })
      if (overflow && !truncated && !quiet) showToast({ kind: 'err', text: getPack().listTruncated })
      }
    } catch (error) {
      if (!quiet && epoch === readEpoch) showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось обновить папку' })
    } finally {
      if (!quiet) {
        dirLoadEnd(set, loadingKeys)
        endLoad(set, epoch)
      }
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
    if (!path || !window.musicTagEditor || get().tracks.some((track) => track.path === path && track.missing)) return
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
    if (!path || !window.musicTagEditor || get().tracks.some((track) => track.path === path && track.missing)) return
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
    // Несохранённые правки спрашиваем всегда, даже с «не показывать больше» (аудит P2).
    if (dirtyFolders(get()).size > 0 || (get().loading && getPrefs().confirmClearLoad)) {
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
    releaseCovers()
    set({
      tracks: [],
      selected: [],
      anchor: null,
      focus: null,
      listOrder: [],
      ...emptyBulk(),
      sourceDir: null,
      folders: [],
      closed: [],
      active: WORKSPACE,
      parked: {},
      closeFolderAsk: null,
      writeErrors: [],
      progress: null,
      // шаблон имени, ручные номера, команда play и диалоги не должны переживать очистку (аудит B2):
      // иначе новая порция файлов сразу «грязная» от старой маски
      saveSpread: false,
      playCommand: null,
      nowPlaying: null,
      savePreview: null,
      savePreviewProgress: null,
      saveTotal: null,
      saveExcluded: [],
      resetAsk: false,
      resetOnly: null,
      saveOnly: null,
      clearAsk: false,
      removeAsk: null,
      loading: false
    })
  },

  setGrouped: (on) => {
    set((state) => {
      if (state.grouped === on) return {}
      // Все файлы в одной группе в обоих видах: состав не меняется, история отмены сохраняется (аудит P6).
      const groups = new Set(state.tracks.map((track) => groupOf(track.path, state.folders, pathKey)))
      if (state.folders.length <= 1 && groups.size <= 1) {
        const only = [...groups][0] ?? WORKSPACE
        const root = state.folders.find((folder) => rootKey(folder, pathKey) === only)
        resetTypingBurst()
        return { grouped: on, active: on ? only : WORKSPACE, ...(on ? { sourceDir: root ?? null } : {}) }
      }
      const baked = state.tracks.map((track) => bake(track, bulkOf(state, groupFor(state, track.path))))
      // Ничего не изменилось: оставляем прежний массив, чтобы не сбрасывать кэши счётчиков и сортировку.
      const tracks = baked.every((track, index) => track === state.tracks[index]) ? state.tracks : baked
      const next = { ...state, grouped: on, tracks }
      const path = currentTrackPath(next)
      const active = on && path ? groupFor(next, path) : WORKSPACE
      const root = on ? state.folders.find((folder) => rootKey(folder, pathKey) === active) : undefined
      resetTypingBurst()
      // Имя-шаблон переносится, история отмены раскладывается по новым группам.
      const names = { fileMask: state.fileMask, fileDir: state.fileDir, fileClean: state.fileClean, fileAll: state.fileAll, fileApplied: state.fileApplied, fileTargets: state.fileTargets }
      const history = regroupHistory(state, { ...next, ...emptyBulk(), ...names, active, parked: {} })
      const parked = Object.fromEntries([...history].filter(([group]) => group !== active).map(([group, undo]) => [group, { ...emptyBulk(), undo }]))
      return {
        tracks,
        grouped: on,
        active,
        parked,
        ...emptyBulk(),
        undo: history.get(active) ?? [],
        fileMask: state.fileMask,
        fileDir: state.fileDir,
        fileClean: state.fileClean,
        fileAll: state.fileAll,
        fileApplied: state.fileApplied,
        fileTargets: state.fileTargets,
        ...(on ? { sourceDir: root ?? null } : {})
      }
    })
    set(pruneHidden(get()))
  },

  toggleFolder: (dir) => {
    set((state) => ({ closed: state.closed.includes(dir) ? state.closed.filter((item) => item !== dir) : [...state.closed, dir] }))
    set(pruneHidden(get()))
  },

  requestCloseFolder: (dir) => {
    if (get().saving) return
    set({ closeFolderAsk: dir })
    // Без несохранённых правок спрашивать не о чем.
    if (!dirtyFolders(get()).has(dir)) get().confirmCloseFolder()
  },

  confirmCloseFolder: () => {
    const state = get()
    const dir = state.closeFolderAsk
    if (dir === null) return
    // у рабочей области нет пути, поэтому отменять чтение по ней нечего
    if (state.loading && dir !== WORKSPACE) {
      // Если читается только эта папка, отменяем чтение целиком, чтобы не нагружать диск впустую.
      const onlyThis = activeAdds.size === activeLoads && [...activeAdds].every(({ inputs }) => inputs.every((input) => inDir(input, dir)))
      if (onlyThis) get().cancelLoad()
      else {
        closedWhileLoading.add(dir)
        for (const job of activeAdds) job.skip.push(dir)
      }
    }
    set((current) => {
      const drop = new Set(folderTracks(current, dir).map((track) => track.path))
      const tracks = current.tracks.filter((track) => !drop.has(track.path))
      const selected = current.selected.filter((path) => !drop.has(path))
      const next = selected.length ? selected : tracks[0] ? [tracks[0].path] : []
      const parked = { ...current.parked }
      delete parked[dir]
      const bulk = dir === current.active ? emptyBulk() : null
      const anchor = current.anchor && next.includes(current.anchor) ? current.anchor : (next[0] ?? null)
      const focus = current.focus && next.includes(current.focus) ? current.focus : anchor
      return {
        ...bulk,
        fileNumbers: withoutNumbers(bulk?.fileNumbers ?? current.fileNumbers, drop),
        tracks,
        parked,
        folders: current.folders.filter((folder) => rootKey(folder, pathKey) !== dir),
        closed: current.closed.filter((item) => item !== dir && !insideDir(item, dir)),
        selected: next,
        anchor,
        focus,
        listOrder: current.listOrder.filter((path) => !drop.has(path)),
        writeErrors: current.writeErrors.filter((item) => !drop.has(item.path)),
        closeFolderAsk: null
      }
    })
  },

  dismissCloseFolder: () => set({ closeFolderAsk: null }),

  confirmRemove: () => {
    const paths = get().removeAsk
    if (!paths) return
    set({ removeAsk: null })
    removeNow(paths)
  },

  dismissRemove: () => set({ removeAsk: null }),

  remove: (path) => {
    if (hasUnsaved(get(), [path])) set({ removeAsk: [path] })
    else removeNow([path])
  },

  removeSelected: () => {
    const state = get()
    // Файлы из свёрнутых папок остаются выделенными, но невидимы: их не убираем.
    const shown = new Set(viewOrder(state))
    const paths = state.selected.filter((path) => shown.has(path))
    if (!paths.length) return
    // Правки удалённого файла отменой не вернуть, поэтому спрашиваем (аудит P3).
    if (hasUnsaved(state, paths)) set({ removeAsk: paths })
    else removeNow(paths)
  },

  select: (path, mode) => {
    set((state) => {
      const group = groupFor(state, path)
      const order = orderIn(state, group)
      // после Ctrl+A выделение лежит в нескольких папках: Ctrl+щелчок меняет один файл, а не заменяет всё
      const across = state.selected.includes(path) || state.selected.some((item) => groupFor(state, item) !== state.active)
      if (mode === 'toggle' && (!state.selected.length || group === state.active || across)) {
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
    // все файлы всех папок; свёрнутые раскрываются, чтобы форма не правила то, чего не видно
    const order = state.listOrder.length === state.tracks.length ? [...state.listOrder] : state.tracks.map((track) => track.path)
    if (!order.length) return
    const anchor = state.anchor && order.includes(state.anchor) ? state.anchor : order[0]
    const focus = state.focus && order.includes(state.focus) ? state.focus : order[order.length - 1]
    set({ selected: order, anchor, focus, closed: [] })
  },

  selectEdge: (edge, extend = false) => {
    const state = get()
    const order = viewOrder(state)
    const next = edge === 'start' ? order[0] : order.at(-1)
    if (!next) return
    if (extend) {
      const inside = orderIn(state, groupFor(state, next))
      const anchor = state.anchor && inside.includes(state.anchor) ? state.anchor : next
      set({ selected: span(inside, anchor, next) ?? [next], anchor, focus: next })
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
      const inside = orderIn(state, groupFor(state, next))
      const anchor = state.anchor && inside.includes(state.anchor) ? state.anchor : next
      set({ selected: span(inside, anchor, next) ?? [next], anchor, focus: next })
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
    if (state.saving) return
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
    // разные значения «для всех» стали бы пустотой во всех файлах
    if (on && uniform.mixed) return
    const nextValue = uniform.mixed || uniform.value === null ? emptyTags()[field] : uniform.value
    set({
      ...pushUndo(state),
      applyAll: { ...state.applyAll, [field]: on },
      applyValues: on ? { ...state.applyValues, [field]: nextValue } : state.applyValues
    })
  },

  setApplyEvery: (on) => {
    const state = get()
    const targets = selectedTracks(state)
    const fields = APPLY_FIELDS.filter((field) => state.applyAll[field] !== on && (!on || !mixedField(targets, field)))
    if (!fields.length) return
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
    const targets = selectedTracks(state)
    const fields = APPLY_FIELDS.filter((field) => state.applyAll[field] !== on && (!on || !mixedField(targets, field)))
    const mixedCover = on && uniformField(targets.map((track) => track.draftCover), coverSame).mixed
    const coverSameState = state.applyCover === on || mixedCover
    if (!fields.length && coverSameState && state.fileAll === on) return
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
      applyCover: mixedCover ? state.applyCover : on,
      sharedCover: on && !coverSameState ? uniform.value : state.sharedCover,
      fileAll: on
    })
  },

  setCover: (cover) => {
    const state = get()
    if (state.saving) return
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
    if (on && uniform.mixed) return
    set({
      ...pushUndo(state),
      applyCover: on,
      sharedCover: on ? uniform.value : state.sharedCover
    })
  },

  reset: () => {
    set((state) => ({
      fileMask: '',
      fileDir: '',
      fileClean: [],
      fileNumbers: {},
      fileApplied: [],
      fileAll: false,
      fileTargets: null,
      tracks: state.tracks.map((track) =>
        groupFor(state, track.path) === state.active ? { ...track, draft: { ...track.original }, draftCover: track.originalCover } : track
      ),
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
      return { ...pushFieldUndo(state, 'fileMask'), fileMask: mask, ...retarget(state) }
    }),

  setFileDir: (directory) =>
    set((state) => {
      if (state.fileDir === directory) return state
      return { ...pushFieldUndo(state, 'fileDir'), fileDir: directory, ...retarget(state) }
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
      return { ...pushFieldUndo(state, `fileNumber:${path}`), fileNumbers, fileApplied: state.fileApplied.filter((item) => item !== path) }
    }),

  reshuffleNumbers: () =>
    set((state) => ({
      ...pushUndo(state),
      fileNumbers: {},
      fileNumberSeed: (Math.imul(state.fileNumberSeed, 1664525) + 1013904223) >>> 0 || 1,
      ...retarget(state),
      fileMask: hasNumberToken(state.fileMask) ? state.fileMask : state.fileMask.trim() ? `%n% ${state.fileMask.trim()}` : '%n%'
    })),

  pickFileDir: async () => {
    if (!window.musicTagEditor) return
    const directory = await window.musicTagEditor.pickFolder()
    if (!directory) return
    set((state) => (state.fileDir === directory ? state : { ...pushUndo(state), fileDir: directory, ...retarget(state) }))
  },

  requestReset: (scope) => {
    if (draftCount(get()) === 0 && !(scope !== 'current' && hasExportPlan(get()))) return
    // из меню и кнопок сюда может прийти событие, поэтому сравнение строгое
    const only = scope === 'current' ? get().selected : null
    if (only && !hasEdits(get(), only)) return
    set({ resetOnly: only })
    if (!getPrefs().confirmReset) {
      get().confirmReset()
      return
    }
    set({ resetAsk: true })
  },

  confirmReset: () => {
    const only = get().resetOnly
    if (only) set((state) => revertOnly(state, only))
    else {
      // «Сбросить» отменяется через Ctrl+Z (аудит P7).
      const { undo } = pushUndo(get())
      get().reset()
      set({ undo, redo: [] })
    }
    set({ resetAsk: false, resetOnly: null })
  },

  dismissReset: () => set({ resetAsk: false, resetOnly: null }),

  requestClose: (forUpdate) => {
    set({ closeForUpdate: forUpdate === true })
    const state = get()
    if (state.saving || (dirtyFolders(state).size > 0 && getPrefs().confirmClose)) {
      set({ closeAsk: true })
      return
    }
    void window.musicTagEditor?.confirmClose()
  },

  confirmClose: () => {
    set({ closeAsk: false })
    void window.musicTagEditor?.confirmClose()
  },

  dismissClose: () => {
    set({ closeAsk: false })
    void window.musicTagEditor?.cancelClose?.()
  },

  requestReload: () => {
    const state = get()
    if (state.saving) return
    if (dirtyFolders(state).size > 0 && getPrefs().confirmClose) {
      set({ reloadAsk: true })
      return
    }
    void window.musicTagEditor?.reloadWindow()
  },

  confirmReload: () => {
    set({ reloadAsk: false })
    void window.musicTagEditor?.reloadWindow()
  },

  dismissReload: () => set({ reloadAsk: false }),

  requestSave: async (scope) => {
    if (get().saving || !window.musicTagEditor) return
    // Окно записи уже открыто: повторный вызов вернул бы пропущенные файлы и потерял выбранную область.
    if (get().savePreview || get().savePreviewProgress !== null) return
    // «Для всех»: план считается по копии состояния. Сами правки переносит saveAll, поэтому «Отмена» ничего не меняет.
    const spread = scope === 'all'
    set({ saveOnly: scope === 'current' ? get().selected : null, saveSpread: spread })
    const state = scoped(spread ? { ...get(), ...spreadEdits(get()) } : get())
    const plan = planState(state)
    const only = state.saveOnly ? new Set(state.saveOnly) : null
    const tracks = only ? state.tracks.filter((track) => only.has(track.path)) : state.tracks
    const jobs = buildJobs(tracks.filter((track) => !track.missing).map(planOf), plan)
    if (!jobs.length) {
      // Диагностика «Нет изменений» при видимых правках: смотреть в консоли DevTools.
      console.warn('[save] нечего записывать', {
        scope,
        files: tracks.map((track) => ({ path: track.path, missing: track.missing, error: track.error, draft: track.draft, original: track.original }))
      })
      const elsewhere = [...dirtyFolders(get())].some((group) => group !== get().active)
      showToast({ kind: 'ok', text: elsewhere ? 'Изменения есть в другой папке' : 'Нет изменений' })
      return
    }
    const { blocked } = orderWrites(jobs, plan.fileName?.platform)
    if (blocked.length) {
      showToast({ kind: 'err', text: sameNameText(blocked) })
      return
    }
    if (jobs.length > 1 && getPrefs().confirmWrite) {
      // Превью считается кусками с уступкой потоку: окно не замирает, а список растёт по мере расчёта (как список в сайдбаре).
      const token = (previewToken += 1)
      set({ savePreviewProgress: 0, saveTotal: jobs.length, saveExcluded: [] })
      const preview = await previewJobsChunked(tracks.map(planOf), plan, previewWords(), {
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
    set({ savePreview: null, savePreviewProgress: null, saveTotal: null, saveExcluded: [], saveOnly: null, saveSpread: false })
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

  revertFromSave: (paths) => {
    const state = get()
    if (!state.savePreview || state.saving) return
    const next = state.saveSpread ? { ...state, ...spreadEdits(state) } : state
    if (!hasEdits(next, paths)) return
    // «Для всех» берёт значения из выбранных файлов во время записи. Перед откатом они переносятся в черновики,
    // иначе запись взяла бы значения уже откатанного файла.
    if (state.saveSpread) set((current) => ({ ...spreadEdits(current), saveSpread: false }))
    set((current) => revertOnly(current, paths))
    for (const path of paths) get().excludeFromSave(path)
  },

  saveAll: async () => {
    if (get().saving || !window.musicTagEditor) return
    if (get().saveSpread) set((current) => ({ ...spreadEdits(current), saveSpread: false }))
    const state = scoped(get())
    const plan = planState(state)
    const skip = new Set(state.saveExcluded)
    const only = state.saveOnly ? new Set(state.saveOnly) : null
    const jobs = buildJobs(state.tracks.filter((track) => !track.missing).map(planOf), plan).filter((job) => !skip.has(job.path) && (!only || only.has(job.path)))
    if (state.saveExcluded.length) set({ saveExcluded: [] })
    if (state.saveOnly) set({ saveOnly: null })
    if (!jobs.length) {
      showToast({ kind: 'ok', text: 'Нет изменений' })
      return
    }
    const planned = orderWrites(jobs, plan.fileName?.platform)
    if (planned.blocked.length) {
      showToast({ kind: 'err', text: sameNameText(planned.blocked) })
      return
    }
    const ready = [...planned.ready, ...planned.swaps]
    writeEpoch += 1
    set({ saving: true, writeState: 'run', liveFailures: [], writeErrors: [], savePreview: null, savePreviewProgress: null, saveTotal: null, saveExcluded: [], progress: { current: 0, total: ready.length, path: '' } })
    let stopProgress: (() => void) | undefined
    try {
      const sentTracks = new Map<string, TrackVm>(state.tracks.map((track) => [track.path, track]))
      const withCovers = await withFullCovers(ready, state.tracks)
      // прежняя обложка после записи пропадёт из файла, а отмена должна её вернуть
      for (const job of ready) {
        const before = sentTracks.get(job.path)?.originalCover
        if (job.cover !== undefined && before?.lazy) await keepCover(before, candidatesFor(state.tracks, before))
      }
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
      const stopListening = window.musicTagEditor.onProgress((event) => {
        // ошибки не прореживаются по кадрам, иначе часть потерялась бы
        const failed = event.failed
        if (failed) {
          set((current) => ({
            liveFailures: [...current.liveFailures.filter((item) => item.path !== failed.path), { path: failed.path, error: failed.error ?? 'Ошибка записи' }]
          }))
        } else frame.push(event)
      })
      stopProgress = () => {
        stopListening()
        frame.cancel()
      }
      // отменить могли ещё на подготовке, до передачи в main
      const before = get().writeState
      const results: WriteResult[] = before === 'stop'
        ? ready.map((job) => ({ path: job.path, ok: false, code: 'cancelled' }))
        : await window.musicTagEditor.writeTags(withCovers.send, before)
      if (results.length !== ready.length) throw new Error('Запись вернула неполный результат')
      const byPath = new Map(ready.map((job) => [job.path, job]))
      const byResult = new Map(results.map((item) => [item.path, item]))
      const moved = new Map<string, string>()
      for (const result of results) {
        if (result.savedPath && result.savedPath !== result.path) moved.set(result.path, result.savedPath)
      }
      const ok = new Set(results.filter((item) => item.ok).map((item) => item.path))
      set((current) => {
        // «Для всех» с %n% после записи раскладывается по черновикам файлов и выключается: иначе повторная
        // запись считала бы номера заново. Незаписанные файлы сохраняют своё значение как правку.
        const numbered = numberedFields(plan)
        const stamped = (track: TrackVm): TrackVm => {
          const sent = sentTracks.get(track.path)
          if (!sent || !numbered.length || track.error) return track
          const values = writtenTags(planOf(sent), plan)
          return { ...track, draft: { ...track.draft, ...Object.fromEntries(numbered.map((field) => [field, values[field]])) } }
        }
        const applyAll = { ...current.applyAll }
        for (const field of numbered) applyAll[field] = false
        const tracks = current.tracks.map((row) => {
          const track = stamped(row)
          const job = byPath.get(track.path)
          const result = byResult.get(track.path)
          if (!job || !result) return sentTracks.has(track.path) ? dropUnsupported(track) : track
          const nextPath = moved.get(track.path) ?? track.path
          if (!ok.has(track.path)) return nextPath === track.path ? track : { ...track, path: nextPath, real: undefined }
          const original = { ...track.original, ...job.patch }
          const sent = sentTracks.get(track.path) ?? track
          const written = job.cover !== undefined ? (withCovers.full.get(job.path) ?? job.cover) : undefined
          return dropUnsupported({
            ...track,
            path: nextPath,
            real: nextPath === track.path ? track.real : undefined,
            original,
            draft: settleDraft(track.draft, stamped(sent).draft, job.patch),
            originalCover: written !== undefined ? written : track.originalCover,
            draftCover: written !== undefined && track.draftCover === sent.draftCover ? written : track.draftCover
          })
        })
        const remap = (path: string) => moved.get(path) ?? path
        const selected = current.selected.map(remap).filter((path) => tracks.some((track) => track.path === path))
        const anchor = current.anchor ? remap(current.anchor) : null
        const fileNumbers: Record<string, string> = {}
        for (const [path, value] of Object.entries(current.fileNumbers)) fileNumbers[remap(path)] = value
        // Незаписанные файлы сохраняют свой номер: после переименования остальных порядок списка мог измениться.
        for (const result of results) {
          const number = plan.fileName?.numbers?.[result.path]
          if (!result.ok && number) fileNumbers[remap(result.path)] = number
        }
        const renamed = results.filter((item) => byPath.get(item.path)?.targetPath && (item.ok || item.savedPath === byPath.get(item.path)?.targetPath))
        const fileApplied = [...new Set([...current.fileApplied.map(remap), ...renamed.map((item) => remap(item.path))])]
        return {
          tracks,
          ...(numbered.length ? { applyAll } : {}),
          selected,
          fileNumbers,
          fileApplied,
          fileTargets: current.fileTargets && current.fileTargets.map(remap),
          focus: current.focus ? remap(current.focus) : null,
          listOrder: current.listOrder.map(remap),
          filePast: current.filePast.map(remap),
          fileFuture: current.fileFuture.map(remap),
          anchor: anchor && selected.includes(anchor) ? anchor : (selected[0] ?? null),
          undo: current.undo.map((snap) => markApplied(remapSnap(snap, moved), current, renamed.map((item) => remap(item.path)))),
          redo: current.redo.map((snap) => markApplied(remapSnap(snap, moved), current, renamed.map((item) => remap(item.path))))
        }
      })
      const entries = historyFromJobs(ready.filter((job) => ok.has(job.path)))
      if (Object.keys(entries).length) {
        try {
          set({ history: await window.musicTagEditor.pushHistory(entries) })
        } catch {
          /* файлы уже записаны: подсказки не повод сообщать об ошибке */
        }
      }
      const failed = results.filter((item) => !item.ok && item.code !== 'cancelled')
      const cancelled = results.some((item) => item.code === 'cancelled')
      set({
        writeErrors: failed.map((item) => ({
          path: moved.get(item.path) ?? item.path,
          error: item.error ?? 'Ошибка записи',
          code: item.code
        }))
      })
      const elsewhere = [...dirtyFolders(get())].some((group) => group !== get().active)
      const done = elsewhere ? 'Сохранено. В других папках остались изменения' : 'Сохранено'
      if (!failed.length) showToast({ kind: 'ok', text: cancelled ? getPack().writeCancelled(ok.size, results.length) : done })
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось сохранить' })
    } finally {
      stopProgress?.()
      set({ saving: false, progress: null })
    }
  },

  setWriteState: (next) => {
    const state = get()
    if (!state.saving || state.writeState === 'stop') return
    set({ writeState: next })
    void window.musicTagEditor?.writeControl(next)
  },

  saveCopy: async (path) => {
    if (!window.musicTagEditor || copying) return
    const state = scoped(get())
    const job = buildJobs(state.tracks.map(planOf), planState(state)).find((item) => item.path === path)
    if (!job) return
    copying = true
    let sendJob = job
    try {
      sendJob = (await withFullCovers([job], state.tracks)).send[0]
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось прочитать обложку' })
      copying = false
      return
    }
    let result: WriteResult
    try {
      result = await window.musicTagEditor.saveCopy(sendJob)
    } catch (error) {
      showToast({ kind: 'err', text: error instanceof Error ? error.message : 'Не удалось сохранить копию' })
      return
    } finally {
      copying = false
    }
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

  toggleClean: (id) => {
    set((state) => {
      if (state.saving) return {}
      const fileClean = state.fileClean.includes(id) ? state.fileClean.filter((item) => item !== id) : [...state.fileClean, id]
      return { ...pushUndo(state), fileClean, ...retarget(state) }
    })
  },

  rhythmSaved: (path, written) => {
    writeEpoch += 1
    // то же округление, что при записи: в тег уходит целое
    const saved: Partial<Pick<TrackTags, 'beatsPerMinute' | 'initialKey'>> = {
      ...(written.bpm !== undefined ? { beatsPerMinute: String(Math.round(Math.round(written.bpm * 10) / 10)) } : {}),
      ...(written.initialKey !== undefined ? { initialKey: written.initialKey.trim() } : {})
    }
    set((state) => {
      const reread: Reread[] = []
      const tracks = state.tracks.map((track) => {
        if (track.path !== path) return track
        const draft = { ...track.draft }
        for (const field of Object.keys(saved) as (keyof typeof saved)[]) {
          if (draft[field] === track.original[field]) draft[field] = saved[field]!
        }
        const next = { ...track, original: { ...track.original, ...saved }, draft }
        reread.push({ from: track, to: next })
        return next
      })
      return { tracks, ...rebaseHistory(state, reread) }
    })
  },

  requestPlay: (path) => {
    const state = get()
    const track = state.tracks.find((item) => item.path === path)
    if (!track || track.error || (track.missing && state.nowPlaying !== path)) return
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

subscribePrefs(() => {
  bumpPrefsVersion()
  useEditor.setState((state) => ({ fileNumberSeed: state.fileNumberSeed }))
})

// Текущий файл перешёл в другую папку — меняем набор массовых правок и историю. Пока идёт запись, не трогаем.
useEditor.subscribe((state, prev) => {
  if (state.saving) return
  // Папка без файлов (пустая, не прочиталась или всё убрали) из списка уходит.
  if (!state.loading && state.folders.length && (prev.loading || state.tracks.length < prev.tracks.length)) {
    const folders = state.folders.filter((folder) => folderTracks(state, rootKey(folder, pathKey)).length > 0)
    if (folders.length !== state.folders.length) {
      useEditor.setState({ folders })
      return
    }
  }
  const path = currentTrackPath(state)
  const exists = (group: string): boolean => group === WORKSPACE || foldersFor(state).some((folder) => rootKey(folder, pathKey) === group)
  const next = path ? groupFor(state, path) : exists(state.active) ? state.active : WORKSPACE
  if (next === state.active) return
  // порядок важен: сначала паркуем прежнюю папку, потом достаём новую
  const parked = { ...state.parked }
  if (exists(state.active)) parked[state.active] = pickBulk(state)
  const bulk = parked[next] ?? emptyBulk()
  delete parked[next]
  resetTypingBurst()
  const root = state.folders.find((folder) => rootKey(folder, pathKey) === next)
  useEditor.setState({ ...bulk, parked, active: next, ...(state.grouped ? { sourceDir: root ?? null } : {}) })
})

// Вид «дерево» делит файлы на папки, вид «список» собирает все файлы в одну группу. Правки, применённые ко всем,
// переходят в черновики файлов, потому что состав групп меняется; шаблон имени переносится в новую группу.
// Во время записи состав групп не трогаем: переключение дожидается её конца.
function syncGrouped(): void {
  const state = useEditor.getState()
  const on = getSideView() === 'tree'
  if (state.grouped === on || state.saving) return
  state.setGrouped(on)
}

subscribeSideView(syncGrouped)
setSettingsErrorHandler(() => useEditor.getState().notify({ kind: 'err', text: 'Не удалось сохранить настройку' }))
useEditor.subscribe((state, prev) => {
  if (prev.saving && !state.saving) syncGrouped()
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

function removeNow(paths: readonly string[]): void {
  useEditor.setState((state) => {
    const order = viewOrder(state)
    const drop = new Set(paths)
    const tracks = state.tracks.filter((track) => !drop.has(track.path))
    const listOrder = order.filter((path) => !drop.has(path))
    const firstGone = order.findIndex((path) => drop.has(path))
    let selected = state.selected.filter((path) => !drop.has(path))
    if (!selected.length && listOrder.length) {
      const next = listOrder[Math.min(Math.max(firstGone, 0), listOrder.length - 1)]
      selected = next ? [next] : []
    }
    const focus = state.focus && selected.includes(state.focus) ? state.focus : (selected[0] ?? null)
    return {
      tracks,
      removed: [...state.removed, ...paths.map(pathKey)],
      selected,
      listOrder,
      anchor: focus,
      focus,
      fileNumbers: withoutNumbers(state.fileNumbers, drop),
      writeErrors: state.writeErrors.filter((item) => !drop.has(item.path))
    }
  })
}

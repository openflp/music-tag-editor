import type { RhythmWrite } from '@shared/types'
import type { WriteState } from '@shared/types'
import type { NameClean } from '@shared/filename'
// Типы состояния редактора: строка списка (TrackVm), снимок отмены, уведомление и интерфейс стора.
import type { CoverArt, HistoryMap, TagField, TrackTags, TrackTech } from '@shared/types'
import type { APPLY_FIELDS } from '@shared/types'
import type { PlanState, WriteChange } from '@shared/plan'
import type { rootKey } from '@/features/editor/lib/folders'
import type { Bulk } from './helpers'

export interface TrackVm {
  path: string
  real?: string
  format: string
  error?: string
  /** Файла больше нет на диске: строка зачёркнута и не записывается. */
  missing?: boolean
  original: TrackTags
  draft: TrackTags
  originalCover: CoverArt | null
  draftCover: CoverArt | null
  tech: TrackTech
  // false — tech.facts/encoder/tagTypes ещё не прочитаны (список читается «легко»)
  detailed?: boolean
}

export interface UndoSnap {
  /** Порядок создания: нужен, чтобы слить истории папок при смене вида. */
  seq?: number
  drafts: Record<string, TrackTags>
  covers: Record<string, CoverArt | null>
  applyAll: PlanState['applyAll']
  applyValues: TrackTags
  applyCover: boolean
  sharedCover: CoverArt | null
  fileMask: string
  fileDir: string
  fileClean: readonly NameClean[]
  fileAll: boolean
  fileNumbers: Record<string, string>
  fileNumberSeed: number
  fileTargets?: string[] | null
  /** Файлы, уже переименованные по шаблону этого шага. */
  fileApplied?: readonly string[]
}

export interface Toast {
  kind: 'ok' | 'err'
  text: string
  id?: number
}

/** «current» — выбранные файлы, «all» — все файлы группы */
export type SaveScope = 'current' | 'all'

export interface EditorState {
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
  // Корни открытых папок (rootKey), которые читаются прямо сейчас: в дереве у такой папки вместо шеврона крутится индикатор.
  loadingDirs: string[]
  saving: boolean
  progress: { current: number; total: number; path: string } | null
  writeErrors: { path: string; error: string; code?: string }[]
  writeState: WriteState
  setWriteState: (next: WriteState) => void
  undo: UndoSnap[]
  redo: UndoSnap[]
  fileMask: string
  fileDir: string
  fileClean: readonly NameClean[]
  fileAll: boolean
  fileNumbers: Record<string, string>
  fileNumberSeed: number
  fileApplied: readonly string[]
  /** Файлы, для которых задан экспорт (пока не «для всех»). */
  fileTargets: string[] | null
  sourceDir: string | null
  // Открытые папки (не пересекаются). Файлы вне них лежат в рабочей области.
  folders: readonly string[]
  // Свёрнутые узлы дерева боковой панели.
  closed: readonly string[]
  // Режим разбиения по папкам. В виде «дерево» (true) массовые правки, нумерация, отмена и запись действуют
  // в пределах папки текущего файла; в виде «список» (false) все файлы списка — одна группа.
  grouped: boolean
  // Папка текущего файла: массовые правки, нумерация, отмена и запись действуют только в ней.
  active: string
  // Массовые правки и история остальных папок.
  parked: Readonly<Record<string, Bulk>>
  closeFolderAsk: string | null
  setGrouped: (on: boolean) => void
  toggleFolder: (dir: string) => void
  requestCloseFolder: (dir: string) => void
  confirmCloseFolder: () => void
  dismissCloseFolder: () => void
  savePreview: WriteChange[] | null
  // Доля готового превью записи (0..1), пока оно считается; null — не считается.
  savePreviewProgress: number | null
  // Сколько файлов будет записано: известно сразу, до расчёта превью (заголовок окна не меняется по ходу расчёта).
  saveTotal: number | null
  // Файлы, убранные из списка записи в окне подтверждения: изменения остаются в редакторе, но не записываются.
  saveExcluded: string[]
  resetAsk: boolean
  /** пути, которые сбрасывает подтверждение; null — все файлы */
  resetOnly: string[] | null
  /** пути, которые пишет текущая запись; null — все изменённые */
  saveOnly: string[] | null
  /** Запрошено «для всех»: правки переносятся только после подтверждения. */
  saveSpread: boolean
  closeAsk: boolean
  /** Окно закрывают ради установки обновления: у вопроса свой текст. */
  closeForUpdate: boolean
  reloadAsk: boolean
  clearAsk: boolean
  removeAsk: string[] | null
  /** Убранные из списка пути: слежение за папкой не должно возвращать их. */
  removed: readonly string[]
  /** Путь файла или папки, имя которых сейчас редактируется в панели. */
  renaming: string | null
  /** Выбранный сегмент компактной цепочки папок: к нему относятся F2 и меню. */
  pickedFolder: string | null
  setPickedFolder: (path: string | null) => void
  setRenaming: (path: string | null) => void
  renamePath: (kind: 'track' | 'folder', path: string, name: string) => Promise<void>
  checkLoose: () => Promise<void>
  /** Ошибки идущей записи, по мере поступления. */
  liveFailures: { path: string; error: string }[]
  confirmRemove: () => void
  dismissRemove: () => void
  addPaths: (paths: string[]) => Promise<void>
  openDialog: () => Promise<void>
  openFolder: () => Promise<void>
  openRecentFolder: (path: string) => Promise<void>
  refresh: (only?: readonly TrackVm[]) => Promise<void>
  rescan: () => Promise<void>
  loadDetails: (paths: string[]) => Promise<void>
  refreshSource: (only?: readonly string[], quiet?: boolean) => Promise<void>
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
  requestSave: (scope?: SaveScope) => Promise<void>
  excludeFromSave: (path: string) => void
  revertFromSave: (paths: readonly string[]) => void
  confirmSave: () => void
  dismissSave: () => void
  requestReset: (scope?: SaveScope) => void
  confirmReset: () => void
  dismissReset: () => void
  requestClose: (forUpdate?: boolean) => void
  requestReload: () => void
  confirmReload: () => void
  dismissReload: () => void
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
  toggleClean: (id: NameClean) => void
  noteRhythm: (path: string, bpm: number, key: string) => void
  /** Темп и тональность записаны в файл: обновить и значения тегов в редакторе. */
  rhythmSaved: (path: string, written: RhythmWrite) => void
  requestPlay: (path: string) => void
}

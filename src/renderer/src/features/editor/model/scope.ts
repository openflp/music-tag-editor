// «Для текущего / для всех»: чистые функции состояния для меню у кнопок «Сбросить» и «Применить».
import { APPLY_FIELDS, SOLO_FIELDS, type TagField, type TrackTags } from '@shared/types'
import { coverSame, sameValue } from '@shared/plan'
import { applyOff, bake, bulkOf, groupFor, pushUndo } from './helpers'
import type { EditorState, TrackVm } from './types'

const FIELDS: readonly TagField[] = [...SOLO_FIELDS, ...APPLY_FIELDS]

const edited = (track: TrackVm): boolean =>
  track.draftCover !== track.originalCover || FIELDS.some((field) => !sameValue(track.draft[field], track.original[field]))

export function hasEdits(state: EditorState, paths: readonly string[]): boolean {
  const only = new Set(paths)
  const bulk = bulkOf(state, state.active)
  return state.tracks.some((track) => only.has(track.path) && (state.fileNumbers[track.path] !== undefined || edited(bake(track, bulk))))
}

/** Какие из файлов отличаются от диска по тегам или обложке (то, что может вернуть revertOnly). */
export function editedPaths(state: EditorState, paths: readonly string[]): Set<string> {
  const only = new Set(paths)
  const bulk = bulkOf(state, state.active)
  return new Set(state.tracks.filter((track) => only.has(track.path) && (state.fileNumbers[track.path] !== undefined || edited(bake(track, bulk)))).map((track) => track.path))
}

/** Значения «применить ко всем» переходят в черновики файлов группы, чтобы дальше менять файлы по отдельности. */
function baked(state: EditorState): TrackVm[] {
  const bulk = bulkOf(state, state.active)
  return state.tracks.map((track) => (groupFor(state, track.path) === state.active ? bake(track, bulk) : track))
}

const noBulk = () => ({ applyAll: applyOff(), applyCover: false, sharedCover: null })

/** Возвращает выбранным файлам значения с диска; остальные правки не трогаются. */
export function revertOnly(state: EditorState, paths: readonly string[]): Partial<EditorState> {
  const only = new Set(paths)
  const fileNumbers = Object.fromEntries(Object.entries(state.fileNumbers).filter(([path]) => !only.has(path)))
  return {
    ...pushUndo(state),
    ...noBulk(),
    fileNumbers,
    writeErrors: state.writeErrors.filter((item) => !only.has(item.path)),
    tracks: baked(state).map((track) =>
      only.has(track.path) ? { ...track, draft: { ...track.original }, draftCover: track.originalCover } : track
    )
  }
}

/**
 * Переносит на все файлы группы только изменённые поля (и обложку) выбранных файлов.
 * Поле, в котором у выбранных файлов разные значения, не переносится.
 * Шаблон имени и папка из «Экспорта» тоже начинают действовать на все файлы.
 */
export function spreadEdits(state: EditorState): Partial<EditorState> {
  const tracks = baked(state)
  const selected = new Set(state.selected)
  const sources = tracks.filter((track) => selected.has(track.path) && !track.error)
  const patch: Partial<TrackTags> = {}
  const [first] = sources
  if (first) {
    for (const field of FIELDS) {
      const changed = sources.some((track) => !sameValue(track.draft[field], track.original[field]))
      if (changed && sources.every((track) => sameValue(track.draft[field], first.draft[field]))) {
        Object.assign(patch, { [field]: first.draft[field] })
      }
    }
  }
  const cover =
    first !== undefined &&
    sources.some((track) => track.draftCover !== track.originalCover) &&
    sources.every((track) => coverSame(track.draftCover, first.draftCover))
  const spread = Object.keys(patch).length > 0 || cover
  const exporting = Boolean(state.fileMask || state.fileDir || state.fileClean.length) && !state.fileAll
  if (!spread && !exporting) return {}
  return {
    ...pushUndo(state),
    ...noBulk(),
    fileAll: state.fileAll || exporting,
    tracks: tracks.map((track) =>
      !spread || track.error || groupFor(state, track.path) !== state.active
        ? track
        : { ...track, draft: { ...track.draft, ...patch }, draftCover: cover ? first.draftCover : track.draftCover }
    )
  }
}

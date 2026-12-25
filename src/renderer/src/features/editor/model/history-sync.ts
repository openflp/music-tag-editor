// Шаги отмены хранят черновики целиком. Здесь они подстраиваются под то, что изменилось не правкой:
// файлы переименованы записью или значения на диске изменились снаружи.
import { coverSame, sameValue } from '@shared/plan'
import type { TrackTags } from '@shared/types'
import type { EditorState, TrackVm, UndoSnap } from './types'

type NamePlan = Pick<UndoSnap, 'fileMask' | 'fileDir' | 'fileClean'>

export const sameNamePlan = (a: Partial<NamePlan>, b: NamePlan): boolean =>
  (a.fileMask ?? b.fileMask) === b.fileMask && (a.fileDir ?? b.fileDir) === b.fileDir && String(a.fileClean ?? b.fileClean) === String(b.fileClean)

/** Шаги с тем же шаблоном имени запоминают, что эти файлы уже переименованы (аудит P22). */
export function markApplied(snap: UndoSnap, written: NamePlan, renamed: readonly string[]): UndoSnap {
  if (!renamed.length || !sameNamePlan(snap, written)) return snap
  return { ...snap, fileApplied: [...new Set([...(snap.fileApplied ?? []), ...renamed])] }
}

export type Reread = { from: TrackVm; to: TrackVm }

/** Поля, не изменённые в шаге, следуют за диском: отмена не вернёт то, что поменяла другая программа (аудит P33). */
function rebaseSnap(snap: UndoSnap, changes: readonly Reread[]): UndoSnap {
  let { drafts, covers } = snap
  for (const { from, to } of changes) {
    const draft = drafts[from.path]
    if (!draft) continue
    let next: TrackTags = draft
    for (const key of Object.keys(to.original) as (keyof TrackTags)[]) {
      const before = from.original[key] ?? null
      if (sameValue(before, to.original[key] ?? null) || !sameValue(draft[key] ?? null, before)) continue
      next = { ...next, [key]: to.original[key] }
    }
    if (next !== draft) drafts = { ...drafts, [from.path]: next }
    const cover = covers[from.path]
    if (cover === from.originalCover && !coverSame(from.originalCover, to.originalCover)) covers = { ...covers, [from.path]: to.originalCover }
  }
  return drafts === snap.drafts && covers === snap.covers ? snap : { ...snap, drafts, covers }
}

/** Отмена и повтор всех папок после повторного чтения файлов. Ошибка чтения — не новое значение. */
export function rebaseHistory(state: Pick<EditorState, 'undo' | 'redo' | 'parked'>, reread: readonly Reread[]): Pick<EditorState, 'undo' | 'redo' | 'parked'> {
  const changes = reread.filter(({ from, to }) => !from.error && !to.error)
  const apply = (snaps: UndoSnap[]): UndoSnap[] => (changes.length ? snaps.map((snap) => rebaseSnap(snap, changes)) : snaps)
  return {
    undo: apply(state.undo),
    redo: apply(state.redo),
    parked: changes.length ? Object.fromEntries(Object.entries(state.parked).map(([key, bulk]) => [key, { ...bulk, undo: apply(bulk.undo), redo: apply(bulk.redo) }])) : state.parked
  }
}

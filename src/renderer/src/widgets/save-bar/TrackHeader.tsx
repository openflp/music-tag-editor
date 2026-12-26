// Шапка редактора (undo/redo, действия вкладки, «Сбросить | ⌄» и «Применить | ⌄») и название файла для titlebar.
import { hasExportPlan, draftCount, dirtyCount, editorPlan, historyEntries, selectionTracks, useEditor } from '@/features/editor/model/store'
import { fileName } from '@shared/filename'
import { safeMode } from '@/app/safe-mode'
import { trackDirty } from '@shared/plan'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { TOOLBAR_SLOT_ID } from '@/widgets/metadata-form/toolbar-actions'
import { CheckIcon, RedoIcon, RestoreIcon, UndoIcon } from '@/shared/ui/icons'
import { ariaChord, formatChord, useShortcut } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import { ToolbarGroup } from '@/shared/ui/toolbar-group'
import { HistoryButton } from './HistoryButton'
import { useStartSave } from './save-state'
import { planOf, scoped } from '@/features/editor/model/helpers'
import { SplitButton } from '@/shared/ui/split-button'

const APP_NAME = 'Music Tag Editor'

/** Название выбранного файла с индикатором несохранённых правок: живёт в заголовке окна (titlebar). */
export function TrackTitle() {
  const { pack } = useI18n()
  const picked = useEditor(selectionTracks)
  const plan = useEditor(editorPlan)
  const fileDirty = picked.some((track) =>
    trackDirty(
      {
        path: track.path,
        error: track.error,
        original: track.original,
        draft: track.draft,
        originalCover: track.originalCover,
        draftCover: track.draftCover
      },
      plan
    )
  )
  const first = picked[0]
  if (!first)
    return (
      <div className="head-title-row">
        <span className="head-app-name">{safeMode ? `${APP_NAME} — ${pack.crashSafeMode}` : APP_NAME}</span>
      </div>
    )
  // в заголовке окна — имя файла на диске как есть, а не тег и не будущее имя после переименования
  const title = picked.length === 1 ? fileName(first.path) : pack.selectedN(picked.length)
  return (
    <div className="head-title-row">
      <span className={fileDirty ? 'head-dirty on' : 'head-dirty'}>
        <span>
          <span className="dirty" aria-label={fileDirty ? pack.dirty : undefined} />
        </span>
      </span>
      <FadeText className="head-title">{title}</FadeText>
    </div>
  )
}

export function TrackHeader() {
  const { locale, pack } = useI18n()
  const saving = useEditor((state) => state.saving)
  const reset = useEditor((state) => state.requestReset)
  const undoAllKey = useShortcut('undoAll')
  const undoAllTip = undoAllKey ? `${pack.undoAll} · ${formatChord(undoAllKey)}` : pack.undoAll
  const undoOnce = useEditor((state) => state.undoOnce)
  const redoOnce = useEditor((state) => state.redoOnce)
  const undoTo = useEditor((state) => state.undoTo)
  const redoTo = useEditor((state) => state.redoTo)
  const canUndo = useEditor((state) => state.undo.length > 0)
  const canRedo = useEditor((state) => state.redo.length > 0)
  const undoCount = useEditor((state) => state.undo.length)
  const redoCount = useEditor((state) => state.redo.length)
  const startSave = useStartSave()
  const liveDirty = useEditor((state) => dirtyCount(state))
  const drafts = useEditor((state) => draftCount(state))
  const exportPlan = useEditor(hasExportPlan)
  // «Для всех» имеет смысл, только если в открытой папке больше одного доступного файла.
  const several = useEditor((state) => scoped(state).tracks.filter((track) => !track.missing && !track.error).length > 1)
  const picked = useEditor((state) => state.selected.length)
  const currentEdited = useEditor((state) => {
    const only = new Set(state.selected)
    const plan = editorPlan(state)
    return state.tracks.some((track) => only.has(track.path) && trackDirty(planOf(track), plan))
  })
  const currentLabel = picked > 1 ? pack.forSelected(picked) : pack.forCurrentFile
  return (
    <header className="track-head with-toolbar">
      <div className="head-actions" role="toolbar" aria-label={pack.fileOps}>
        <ToolbarGroup>
          <HistoryButton
            label={pack.undoKey}
            disabled={saving || !canUndo}
            icon={<UndoIcon />}
            count={undoCount}
            getSteps={() => historyEntries(useEditor.getState(), locale).undo}
            onOnce={undoOnce}
            onStep={(index) => undoTo(undoCount - 1 - index)}
          />
          <HistoryButton
            label={pack.redoKey}
            disabled={saving || !canRedo}
            icon={<RedoIcon />}
            count={redoCount}
            getSteps={() => historyEntries(useEditor.getState(), locale).redo}
            onOnce={redoOnce}
            onStep={(index) => redoTo(redoCount - 1 - index)}
          />
        </ToolbarGroup>
        <span className="tool-sep" />
        <div id={TOOLBAR_SLOT_ID} className="toolbar-slot" />
        <SplitButton
          label={pack.reset}
          icon={<RestoreIcon />}
          hint={undoAllTip}
          title={pack.undoAll}
          shortcut={ariaChord(undoAllKey) || undefined}
          moreLabel={pack.resetScope}
          disabled={saving || (drafts === 0 && !exportPlan)}
          onClick={() => reset()}
          items={[
            { label: currentLabel, disabled: !currentEdited, onSelect: () => reset('current') },
            { label: pack.forAllFiles, disabled: !several, onSelect: () => reset('all') }
          ]}
        />
        <SplitButton
          accent
          label={pack.apply}
          icon={<CheckIcon />}
          hint={saving ? pack.saving : pack.writeTagsKey}
          title={pack.writeTags}
          moreLabel={pack.applyScope}
          disabled={saving || liveDirty === 0}
          onClick={() => startSave()}
          items={[
            { label: currentLabel, disabled: !currentEdited, onSelect: () => startSave('current') },
            { label: pack.forAllFiles, disabled: !several, onSelect: () => startSave('all') }
          ]}
        />
      </div>
    </header>
  )
}

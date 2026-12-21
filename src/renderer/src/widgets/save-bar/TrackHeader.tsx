// Шапка редактора (undo/redo, действия вкладки, «Сбросить» и «Применить») и название файла для titlebar.
import { draftCount, dirtyCount, editorPlan, historyEntries, selectionTracks, useEditor } from '@/features/editor/model/store'
import { shownTrackTitle, trackDirty } from '@shared/plan'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { TOOLBAR_SLOT_ID } from '@/widgets/metadata-form/toolbar-actions'
import { CheckIcon, RedoIcon, RestoreIcon, UndoIcon } from '@/shared/ui/icons'
import { ariaChord, formatChord, useShortcut } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import { hidePill, movePill } from '@/shared/ui/pill-group'
import { HistoryButton } from './HistoryButton'
import { useStartSave } from './save-state'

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
        <span className="head-app-name">{APP_NAME}</span>
      </div>
    )
  const title =
    picked.length === 1
      ? shownTrackTitle(
          {
            path: first.path,
            error: first.error,
            original: first.original,
            draft: first.draft,
            originalCover: first.originalCover,
            draftCover: first.draftCover
          },
          plan
        )
      : pack.selectedN(picked.length)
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
  return (
    <header className="track-head with-toolbar">
      <div className="head-actions" role="toolbar" aria-label={pack.fileOps}>
        <div
          className="pill-group toolbar-group"
          onPointerOver={(event) => movePill(event.currentTarget, event.target)}
          onPointerLeave={(event) => hidePill(event.currentTarget)}
          onFocus={(event) => { if (event.target.matches(':focus-visible')) movePill(event.currentTarget, event.target) }}
          onBlur={(event) => hidePill(event.currentTarget)}
        >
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
        </div>
        <span className="tool-sep" />
        <div id={TOOLBAR_SLOT_ID} className="toolbar-slot" />
        <Hint label={undoAllTip} align="end">
          <button type="button" className="tool-btn" aria-label={pack.undoAll} aria-keyshortcuts={ariaChord(undoAllKey) || undefined} onClick={reset} disabled={saving || drafts === 0}>
            <RestoreIcon />
            <span>{locale.startsWith('ru') ? 'Сбросить' : 'Reset'}</span>
          </button>
        </Hint>
        <Hint label={saving ? pack.saving : pack.writeTagsKey} align="end">
          <button type="button" className="tool-btn accent" aria-label={pack.writeTags} onClick={startSave} disabled={saving || liveDirty === 0}>
            <CheckIcon />
            <span>{locale.startsWith('ru') ? 'Применить' : 'Apply'}</span>
          </button>
        </Hint>
      </div>
    </header>
  )
}

// Контекстное меню строки файла.
import { focusRenameInput } from './RenameInput'
import { isLinux } from '@/shared/lib/platform'
import { copyTracks } from '@/features/editor/lib/copy'
import { useEditor } from '@/features/editor/model/store'
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import { CopyIcon, FileIcon, FolderOutIcon, PauseIcon, PlayIcon, TrashIcon, PencilIcon } from '@/shared/ui/icons'
import { useI18n } from '@/shared/i18n'
import { MenuChord } from './ToolMenu'

// Одно контекстное меню на весь список (аудит A1). ContextMenuContent всегда держит
// Portal + Presence; меню на каждой из 32+ строк давало 64 вложенных dispatch на первом
// коммите и «Maximum update depth exceeded». Здесь меню одно, а путь строки берётся в момент ПКМ.
export function TrackMenuContent({ path, group, broken }: { path: string | null; group: boolean; broken: boolean }) {
  const remove = useEditor((state) => state.remove)
  const removeSelected = useEditor((state) => state.removeSelected)
  const revealFile = useEditor((state) => state.revealFile)
  const openFile = useEditor((state) => state.openFile)
  const requestPlay = useEditor((state) => state.requestPlay)
  const nowPlaying = useEditor((state) => state.nowPlaying)
  const setRenaming = useEditor((state) => state.setRenaming)
  // Файла нет на диске (для группы — ни одного из выбранных): остаётся только удаление из списка.
  const gone = useEditor((state) =>
    state.tracks.filter((track) => (group ? state.selected.includes(track.path) : track.path === path)).every((track) => track.missing) ||
    (!group && state.tracks.some((track) => track.path === path && track.missing))
  )
  const { pack } = useI18n()
  if (!path) return null
  const playing = nowPlaying === path
  return (
    <ContextMenuContent onCloseAutoFocus={focusRenameInput}>
      {gone ? null : (
      <>
      <ContextMenuItem disabled={broken} onSelect={() => requestPlay(path)}>
        {playing ? <PauseIcon /> : <PlayIcon />}
        {playing ? pack.pause : pack.play}
        <MenuChord id="play" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void revealFile(path)}>
        <FolderOutIcon />
        {pack.revealFile}
        <MenuChord id="reveal" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void openFile(path)}>
        <FileIcon />
        {pack.openFile}
        <MenuChord id="openFile" menu="context" />
      </ContextMenuItem>
      {isLinux ? null : (
        <ContextMenuItem onSelect={() => void copyTracks('files', path)}>
          <CopyIcon />
          {group ? pack.copyFiles : pack.copyFile}
          <MenuChord id="copyFiles" menu="context" />
        </ContextMenuItem>
      )}
      <ContextMenuItem onSelect={() => void copyTracks('paths', path)}>
        <CopyIcon />
        {group ? pack.copyPaths : pack.copyPath}
        <MenuChord id="copyPath" menu="context" />
      </ContextMenuItem>
      <ContextMenuItem disabled={group} onSelect={() => setRenaming(path)}>
        <PencilIcon />
        {pack.rename}
        <span className="menu-key">F2</span>
      </ContextMenuItem>
      <ContextMenuSeparator />
      </>
      )}
      <ContextMenuItem variant="destructive" onSelect={() => (group ? removeSelected() : remove(path))}>
        <TrashIcon />
        {group ? pack.removeMany : pack.removeOne}
        <MenuChord id="remove" menu="context" />
      </ContextMenuItem>
    </ContextMenuContent>
  )
}

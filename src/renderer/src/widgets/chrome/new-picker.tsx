import { runMenuCommand } from '@/features/editor/lib/use-bindings'
import { formatChord, shortcutOf, type ShortcutId } from '@/features/settings/prefs'
import { FilePlusIcon, FolderIcon } from '@/shared/ui/icons'
import type { Pack } from '@shared/i18n'
import { openQuickPick, type QuickPickItem } from './quick-pick'

/**
 * «Новое»: режим выбора в командной палитре со списком типов — открыть файлы или папку.
 * Это выбор действия, а не переключатель: без галочек (picked), палитра закрывается после выбора.
 * Новый тип — одна запись в newItems и один case в run.
 */
const NEW_ID = 'new'

function key(id: ShortcutId): string | undefined {
  const chord = shortcutOf(id)
  if (!chord) return undefined
  return chord.includes('Arrow') ? formatChord(chord) : chord
}

function newItems(pack: Pack): QuickPickItem[] {
  return [
    { id: 'files', label: pack.openFiles, icon: <FilePlusIcon />, shortcut: key('open') },
    { id: 'folder', label: pack.openFolder, icon: <FolderIcon />, shortcut: key('folder') }
  ]
}

function run(item: QuickPickItem): void {
  switch (item.id) {
    case 'files':
      runMenuCommand('open')
      break
    case 'folder':
      runMenuCommand('folder')
      break
  }
}

export function openNewPicker(pack: Pack): void {
  openQuickPick({
    id: NEW_ID,
    title: pack.newItem,
    placeholder: pack.newPlaceholder,
    items: newItems(pack),
    onPick: run
  })
}

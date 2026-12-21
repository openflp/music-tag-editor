// Меню инструментов списка: сортировка, обновление, добавление файлов.
import { type ReactNode } from 'react'
import { formatChord, useShortcut, type ShortcutId } from '@/features/settings/prefs'
import { DropdownMenu, DropdownMenuContent, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ContextMenuShortcut } from '@/components/ui/context-menu'
import { Hint } from '@/components/ui/tooltip'
import { ArtistIcon, CreatedIcon, DurationIcon, ModifiedIcon, NoteIcon, OrderIcon, SortNameIcon } from '@/shared/ui/icons'
import { SideSort } from './list-model'

export const SORT_ICON: Record<SideSort, ReactNode> = {
  open: <OrderIcon />,
  name: <SortNameIcon />,
  title: <NoteIcon />,
  artist: <ArtistIcon />,
  created: <CreatedIcon />,
  modified: <ModifiedIcon />,
  duration: <DurationIcon />
}

export function MenuChord({ id, menu }: { id: ShortcutId; menu: 'context' | 'drop' }) {
  const chord = useShortcut(id)
  if (!chord) return null
  const label = formatChord(chord)
  if (menu === 'context') return <ContextMenuShortcut>{label}</ContextMenuShortcut>
  return <DropdownMenuShortcut>{label}</DropdownMenuShortcut>
}

export function ToolMenu({
  label,
  disabled,
  align,
  icon,
  pressed,
  children
}: {
  label: string
  disabled?: boolean
  align: 'start' | 'end'
  icon: ReactNode
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <DropdownMenu>
      <Hint label={label} align={align}>
        <DropdownMenuTrigger asChild>
          <button type="button" className={pressed ? 'icon-btn on' : 'icon-btn'} aria-label={label} aria-pressed={pressed} disabled={disabled}>
            {icon}
          </button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align={align} aria-label={label}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

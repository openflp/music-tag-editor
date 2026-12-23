// Составная кнопка «действие | ⌄»: левая часть выполняет действие сразу, шеврон открывает меню вариантов.
import type { ReactNode } from 'react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Hint } from '@/components/ui/tooltip'
import { ChevronDownIcon } from './icons'

export interface SplitItem {
  label: string
  disabled?: boolean
  onSelect: () => void
}

export function SplitButton({
  label,
  icon,
  hint,
  title,
  shortcut,
  moreLabel,
  accent = false,
  disabled,
  onClick,
  items
}: {
  label: string
  icon: ReactNode
  hint: string
  /** доступное имя основной кнопки */
  title: string
  shortcut?: string
  moreLabel: string
  accent?: boolean
  disabled: boolean
  onClick: () => void
  items: SplitItem[]
}) {
  const part = accent ? 'tool-btn accent' : 'tool-btn'
  return (
    <div className={accent ? 'split-btn accent' : 'split-btn'} role="group">
      <Hint label={hint} align="end">
        <button type="button" className={`${part} split-main`} aria-label={title} aria-keyshortcuts={shortcut} disabled={disabled} onClick={onClick}>
          {icon}
          <span>{label}</span>
        </button>
      </Hint>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={`${part} split-more`} aria-label={moreLabel} disabled={disabled}>
            <ChevronDownIcon />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={4}>
          {items.map((item) => (
            <DropdownMenuItem key={item.label} disabled={item.disabled} onSelect={item.onSelect}>
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

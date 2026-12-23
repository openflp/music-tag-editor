// Общий выпадающий список (.hist-menu, как у полей «Основного»): вкладка «Экспорт» и окно настроек.
import { useRef, useState, type ReactNode } from 'react'
import { Popover } from 'radix-ui'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { CheckIcon, ChevronDownIcon } from '@/shared/ui/icons'
import { useI18n } from '@/shared/i18n'

export type Choice = { value: string; label: string }

export type MenuProps = { value: string; items: Choice[]; onChange: (value: string) => void; hint: string; disabled?: boolean; children: ReactNode; className: string; align?: 'start' | 'end'; onClosed?: (event: Event) => void }

// поиск нужен только длинным спискам: в коротких всё видно сразу
const SEARCH_FROM = 8

// ищем по подписи: value пункта — служебный ключ («preset:0», «%artist%»)
const byLabel = (_value: string, search: string, keywords?: string[]) => (keywords?.join(' ').toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)

/** Тот же выпадающий список, что у полей главной вкладки (.hist-menu). */
export function Menu({ value, items, onChange, hint, disabled, children, className, align = 'start', onClosed }: MenuProps) {
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const search = items.length >= SEARCH_FROM
  const { pack } = useI18n()
  const toggle = (next: boolean) => {
    setOpen(next)
    if (!next) setQuery('')
  }
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild>
        <button type="button" className={className} aria-label={hint} disabled={disabled} data-no-track-nav="">{children}</button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="hist-menu"
          align={align}
          sideOffset={6}
          data-no-track-nav=""
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            ;(search ? searchRef.current : listRef.current)?.focus()
          }}
          onCloseAutoFocus={onClosed}
        >
          <Command ref={listRef} defaultValue={value} filter={byLabel}>
            {search ? <CommandInput ref={searchRef} onValueChange={setQuery} placeholder={pack.historySearch} aria-label={pack.historySearch} /> : null}
            <AxisScroll watch={`${items.length}:${query}`} shade>
              {(ref) => (
                <CommandList ref={ref} className="cmd-scroll-body">
                  {search ? <CommandEmpty>{pack.nothingFound}</CommandEmpty> : null}
                  {items.map((item) => (
                    <CommandItem key={item.value} value={item.value} keywords={[item.label]} onSelect={() => {
                      toggle(false)
                      onChange(item.value)
                    }}>
                      <span className="hist-value">{item.label}</span>
                      <span className="hist-mark">{item.value === value ? <CheckIcon /> : null}</span>
                    </CommandItem>
                  ))}
                </CommandList>
              )}
            </AxisScroll>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function Picker({ label, placeholder, ...props }: Omit<MenuProps, 'hint' | 'children' | 'className'> & { label: string; placeholder?: string }) {
  return (
    <Menu {...props} hint={label} className="fld export-select">
      <span>{props.items.find((item) => item.value === props.value)?.label ?? placeholder}</span>
      <ChevronDownIcon />
    </Menu>
  )
}

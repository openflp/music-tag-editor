// Кнопки undo/redo с меню истории изменений.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Popover } from 'radix-ui'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Hint } from '@/components/ui/tooltip'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { keepOpenForMenus } from '@/shared/lib/keep-open'
import { useI18n } from '@/shared/i18n'

const NO_STEPS: string[] = []

export function HistoryButton({
  label,
  disabled,
  icon,
  count,
  getSteps,
  onStep,
  onOnce
}: {
  label: string
  disabled: boolean
  icon: ReactNode
  /** сколько шагов в истории (дёшево, нужно для доступности кнопки) */
  count: number
  /** подписи шагов считаются только при открытом меню: на каждую букву в поле их пересчитывать нельзя */
  getSteps: () => string[]
  onStep: (index: number) => void
  onOnce: () => void
}) {
  const { pack } = useI18n()
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  // Portal/Content монтируем только после первого открытия (аудит G4), дальше он остаётся — ради анимации закрытия
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (open) setArmed(true)
  }, [open])
  const [query, setQuery] = useState('')
  const name = label.split(' · ')[0]
  // Подписи пересчитываются только пока меню открыто. При закрытии список остаётся прежним до конца анимации:
  // иначе он сначала очищается («Ничего не найдено»), и только потом меню исчезает.
  const lastSteps = useRef<string[]>(NO_STEPS)
  const steps = useMemo(() => {
    if (open) lastSteps.current = getSteps()
    return lastSteps.current
  }, [open, count])
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Запрос сбрасывается при открытии, а не при закрытии: на закрытии он перестроил бы список под анимацией выхода.
        if (next) setQuery('')
      }}
    >
      <Hint label={label} align="end">
        <Popover.Anchor asChild>
          <button
            type="button"
            className="icon-btn"
            aria-label={name}
            aria-expanded={open}
            disabled={disabled}
            onPointerUp={(event) => {
              if (event.button !== 0 || disabled) return
              setOpen(false)
              onOnce()
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onOnce()
            }}
            onContextMenu={(event) => {
              event.preventDefault()
              if (!disabled && count) setOpen(true)
            }}
          >
            {icon}
          </button>
        </Popover.Anchor>
      </Hint>
      {open || armed ? (
      <Popover.Portal>
        <Popover.Content
          className="hist-menu"
          align="end"
          sideOffset={6}
          aria-label={name}
          data-no-track-nav=""
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            searchRef.current?.focus()
          }}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={keepOpenForMenus}
        >
          <Command>
            <CommandInput ref={searchRef} onValueChange={setQuery} placeholder={pack.historySearch} aria-label={pack.historySearch} />
            <AxisScroll watch={`${query}:${steps.length}`} shade>
              {(ref) => (
                <CommandList ref={ref} className="cmd-scroll-body">
                  <CommandEmpty>{pack.nothingFound}</CommandEmpty>
                  <CommandGroup>
                    {steps.map((step, index) => (
                      <CommandItem
                        key={`${index}-${step}`}
                        value={`${index}\u0000${step}`}
                        keywords={[step]}
                        onSelect={() => {
                          onStep(index)
                          setOpen(false)
                        }}
                      >
                        <span className="hist-value">{step}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              )}
            </AxisScroll>
          </Command>
        </Popover.Content>
      </Popover.Portal>
      ) : null}
    </Popover.Root>
  )
}

import { forwardRef, type ComponentProps } from 'react'
import { cn } from 'cn'
import { Hint } from '@/components/ui/tooltip'
import { HelpIcon } from '@/shared/ui/icons'

/** Кнопка (?) — единый вид во всём приложении (эталон: окно настроек).
 *  Используется как триггер для Hint или HoverCard, когда подсказке нужно своё содержимое. */
export const HelpButton = forwardRef<HTMLButtonElement, ComponentProps<'button'>>(function HelpButton(
  { className, type = 'button', ...props },
  ref
) {
  return (
    <button ref={ref} type={type} className={cn('icon-btn settings-help', className)} {...props}>
      <HelpIcon />
    </button>
  )
})

/** Подсказка спрятана за (?): текст виден только при наведении. */
export function HelpTip({
  hint,
  side = 'top',
  align
}: {
  hint?: string
  side?: ComponentProps<typeof Hint>['side']
  align?: ComponentProps<typeof Hint>['align']
}) {
  if (!hint) return null
  return (
    <Hint label={hint} side={side} align={align}>
      <HelpButton aria-label={hint} />
    </Hint>
  )
}

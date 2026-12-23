import { Textarea } from '@/components/ui/textarea'
import { useEffect, useRef } from 'react'
import { getPack, useI18n } from '@/shared/i18n'

interface CommentEditorProps {
  value: string
  mixed: boolean
  disabled?: boolean
  label?: string
  onChange: (value: string) => void
}

/** Поле комментария и текста песни: значение, подсказка «разные значения» и режим «только чтение». */
export function CommentEditor({ value, mixed, disabled, label, onChange }: CommentEditorProps) {
  const { locale } = useI18n()
  const ref = useRef<HTMLTextAreaElement>(null)
  const next = mixed ? '' : value

  useEffect(() => {
    // значение приходит из выбранного трека: при смене трека поле обновляется, при вводе текст уже совпадает
    if (ref.current && ref.current.value !== next) ref.current.value = next
  }, [next])

  return (
    <div className="note-editor" data-no-track-nav="">
      <Textarea variant="bare"
        key={locale}
        ref={ref}
        className="note-plain"
        defaultValue={next}
        readOnly={Boolean(disabled)}
        placeholder={mixed ? getPack().mixed : ''}
        aria-label={label || getPack().comment}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

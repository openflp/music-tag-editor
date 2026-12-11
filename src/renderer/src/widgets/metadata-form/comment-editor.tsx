import { lazy, Suspense, useEffect, useRef } from 'react'
import { isLowMemory } from '@/features/settings/app-settings'
import { getPack, useI18n } from '@/shared/i18n'

/** Пока подгружается Monaco (первое открытие вкладки), вместо пустой рамки виден спиннер. */
function EditorLoading() {
  const { pack } = useI18n()
  return (
    <div className="note-editor note-loading" data-no-track-nav="" role="status" aria-label={pack.loadingEditor}>
      <span className="note-spinner" aria-hidden="true" />
    </div>
  )
}

interface CommentEditorProps {
  value: string
  mixed: boolean
  disabled?: boolean
  label?: string
  onChange: (value: string) => void
}

// Monaco тяжёлый (сотни килобайт кода, свой worker, десятки мегабайт памяти), поэтому он подгружается
// отдельным куском только при открытии вкладки, а в режиме экономии памяти не грузится совсем.
const MonacoCommentEditor = lazy(() => import('./monaco-comment-editor').then((module) => ({ default: module.MonacoCommentEditor })))

/** Простое поле вместо Monaco: те же значение, подсказка «разные значения» и режим «только чтение». */
function PlainCommentEditor({ value, mixed, disabled, label, onChange }: CommentEditorProps) {
  const { locale } = useI18n()
  const ref = useRef<HTMLTextAreaElement>(null)
  const next = mixed ? '' : value

  useEffect(() => {
    // значение приходит из выбранного трека: при смене трека поле обновляется, при вводе текст уже совпадает
    if (ref.current && ref.current.value !== next) ref.current.value = next
  }, [next])

  return (
    <div className="note-editor" data-no-track-nav="">
      <textarea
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

export function CommentEditor(props: CommentEditorProps) {
  if (isLowMemory()) return <PlainCommentEditor {...props} />
  return (
    <Suspense fallback={<EditorLoading />}>
      <MonacoCommentEditor {...props} />
    </Suspense>
  )
}

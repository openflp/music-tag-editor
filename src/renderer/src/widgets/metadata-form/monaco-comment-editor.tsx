import { useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import { registerEditHost, type EditActions } from '@/shared/lib/edit-actions'
import { getPack, useI18n } from '@/shared/i18n'

export const THEME = 'mte-comment'

export function ensureMonaco(): void {
  const scope = globalThis as typeof globalThis & { MonacoEnvironment?: { getWorker: () => Worker } }
  if (!scope.MonacoEnvironment) {
    scope.MonacoEnvironment = {
      getWorker: () => new EditorWorker()
    }
    monaco.editor.defineTheme(THEME, {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      // Monaco принимает только #RRGGBB(AA): значения продублированы из tokens.css, держите их в синхроне.
      colors: {
        'editor.background': '#1f1f1f', // --input
        'editor.foreground': '#f5f5f7',
        'editorGutter.background': '#1f1f1f',
        'editorLineNumber.foreground': '#6a6a6a',
        'editorLineNumber.activeForeground': '#b5b5b8',
        'editor.lineHighlightBackground': '#252525', // --card
        'editorCursor.foreground': '#f5f5f7',
        'editor.selectionBackground': '#1b6ec0',
        'editor.inactiveSelectionBackground': '#1b6ec066',
        'editorPlaceholder.foreground': '#919197', // --faint поверх --input
        'scrollbarSlider.background': '#ffffff24', // --thumb-bg
        'scrollbarSlider.hoverBackground': '#ffffff42', // --thumb-bg-hot
        'scrollbarSlider.activeBackground': '#4a4a4a' // --thumb-active (--gray-4)
      }
    })
  }
}

export function monacoActions(editor: monaco.editor.IStandaloneCodeEditor): EditActions {
  const readOnly = Boolean(editor.getRawOptions().readOnly)
  const selection = editor.getSelection()
  const picked = Boolean(selection && !selection.isEmpty())
  const model = editor.getModel()
  // Стек отката самого редактора: setValue (смена трека) его сбрасывает, поэтому «Отменить» зажигается только после правки.
  const whole = Boolean(model && selection && selection.equalsRange(model.getFullModelRange()))
  const focus = () => {
    editor.focus()
    if (selection) editor.setSelection(selection)
  }
  const run = (id: string) => {
    focus()
    editor.trigger('edit-menu', id, null)
  }
  return {
    canUndo: !readOnly && Boolean(model?.canUndo()),
    canRedo: !readOnly && Boolean(model?.canRedo()),
    canCut: picked && !readOnly,
    canCopy: picked,
    canPaste: !readOnly,
    canRemove: picked && !readOnly,
    canSelectAll: editor.getValue().length > 0 && !whole,
    undo: () => run('undo'),
    redo: () => run('redo'),
    cut: () => run('editor.action.clipboardCutAction'),
    copy: () => run('editor.action.clipboardCopyAction'),
    paste: () => run('editor.action.clipboardPasteAction'),
    remove: () => {
      focus()
      const range = editor.getSelection()
      if (!range || range.isEmpty()) return
      editor.executeEdits('edit-menu', [{ range, text: '' }])
    },
    selectAll: () => run('editor.action.selectAll')
  }
}

// Monaco уже отрисовывался в этом окне: при переключении вкладок спиннер не нужен, он мелькал бы на пару кадров.
let editorPainted = false

export function MonacoCommentEditor({
  value,
  mixed,
  disabled,
  label,
  onChange
}: {
  value: string
  mixed: boolean
  disabled?: boolean
  label?: string
  onChange: (value: string) => void
}) {
  const { locale } = useI18n()
  const hostRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const onChangeRef = useRef(onChange)
  const applying = useRef(false)
  onChangeRef.current = onChange

  const [ready, setReady] = useState(editorPainted)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    ensureMonaco()
    const editor = monaco.editor.create(host, {
      value: mixed ? '' : value,
      language: 'plaintext',
      theme: THEME,
      readOnly: Boolean(disabled),
      placeholder: mixed ? getPack().mixed : '',
      automaticLayout: true,
      minimap: { enabled: false },
      wordWrap: 'on',
      fontFamily: 'Inter, Segoe UI, sans-serif',
      fontSize: 13,
      lineHeight: 20,
      padding: { top: 8, bottom: 8 },
      scrollBeyondLastLine: false,
      renderLineHighlight: 'line',
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      overviewRulerBorder: false,
      folding: false,
      glyphMargin: false,
      lineNumbersMinChars: 3,
      tabSize: 2,
      fixedOverflowWidgets: true,
      contextmenu: false,
      ariaLabel: label || getPack().comment,
      scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 }
    })
    editorRef.current = editor
    const stopEdit = registerEditHost(host, () => monacoActions(editor))
    const sub = editor.onDidChangeModelContent(() => {
      if (applying.current) return
      onChangeRef.current(editor.getValue())
    })
    // Спиннер остаётся, пока Monaco не отрисовал первый кадр: иначе между подгрузкой кода и появлением
    // редактора на ~0,1 с видна пустая рамка.
    const frame = editorPainted
      ? 0
      : window.requestAnimationFrame(() =>
          window.requestAnimationFrame(() => {
            editorPainted = true
            setReady(true)
          })
        )
    return () => {
      window.cancelAnimationFrame(frame)
      stopEdit()
      sub.dispose()
      editor.dispose()
      editorRef.current = null
    }
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const next = mixed ? '' : value
    if (editor.getValue() !== next) {
      applying.current = true
      editor.setValue(next)
      applying.current = false
    }
    editor.updateOptions({
      readOnly: Boolean(disabled),
      placeholder: mixed ? getPack().mixed : '',
      ariaLabel: label || getPack().comment
    })
  }, [value, mixed, disabled, locale, label])

  return (
    <div className="note-editor" data-no-track-nav="">
      <div ref={hostRef} className="note-monaco" />
      {ready ? null : (
        <div className="note-loading-overlay" role="status" aria-label={getPack().loadingEditor}>
          <span className="note-spinner" aria-hidden="true" />
        </div>
      )}
    </div>
  )
}

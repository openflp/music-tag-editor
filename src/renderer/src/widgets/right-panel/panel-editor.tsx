import { useEffect, useRef } from 'react'
import * as monaco from 'monaco-editor'
import { ensureMonaco, monacoActions, THEME } from '@/widgets/metadata-form/monaco-comment-editor'
import { registerEditHost } from '@/shared/lib/edit-actions'

export type PanelFile = { name: string; language: string; text: string }

// Заглушка: у каждого файла своя модель, поэтому правки и история отмены сохраняются при переключении.
export default function PanelEditor({ file }: { file: PanelFile }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const models = useRef(new Map<string, monaco.editor.ITextModel>())

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    ensureMonaco()
    const editor = monaco.editor.create(host, {
      model: null,
      theme: THEME,
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 13,
      lineHeight: 20,
      scrollBeyondLastLine: false,
      fixedOverflowWidgets: true,
      contextmenu: false
    })
    editorRef.current = editor
    const stopEdit = registerEditHost(host, () => monacoActions(editor))
    const created = models.current
    return () => {
      stopEdit()
      editor.dispose()
      created.forEach((model) => model.dispose())
      created.clear()
      editorRef.current = null
    }
  }, [])

  useEffect(() => {
    let model = models.current.get(file.name)
    if (!model) {
      model = monaco.editor.createModel(file.text, file.language)
      models.current.set(file.name, model)
    }
    editorRef.current?.setModel(model)
  }, [file])

  return <div ref={hostRef} className="rpanel-monaco" />
}

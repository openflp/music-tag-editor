import { useContext, useEffect, useRef, useState } from 'react'
import { BITRATES, COVER_NAMES, FORMATS, LISTS, PRESETS, setExportPrefs, useExportPrefs, type CoverName, type Template } from '@/features/settings/export-prefs'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { Picker } from '@/shared/ui/picker'
import { CheckIcon, CloseIcon, PlusIcon, TrashIcon } from './settings-icons'
import { Hl, RowMenu, SettingsGroup, SettingsRow, SettleContext, SwitchRow } from './settings-ui'

const EMPTY: Template = { name: '', mask: '', directory: '' }

const upper = (value: string) => value.toUpperCase()

function ChoiceRow({ title, hint, value, items, label = (item) => item, onChange }: { title: string; hint?: string; value: string; items: string[]; label?: (item: string) => string; onChange: (value: string) => void }) {
  return (
    <SettingsRow title={title} hint={hint}>
      <span className="st-select">
        <Picker label={title} value={value} align="end" items={items.map((item) => ({ value: item, label: label(item) }))} onChange={onChange} />
      </span>
    </SettingsRow>
  )
}

/** Свои шаблоны: добавление в первой строке и правка на месте, как у операторов. */
function TemplateGroup({ templates }: { templates: Template[] }) {
  const { pack } = useI18n()
  const notify = useEditor((state) => state.notify)
  const settle = useContext(SettleContext)
  const [draft, setDraft] = useState<Template>(EMPTY)
  const [editName, setEditName] = useState<string | null>(null)
  const [editFocus, setEditFocus] = useState<keyof Template>('name')
  const [edit, setEdit] = useState<Template>(EMPTY)
  const editing = useRef(false)

  // список растёт и сокращается: прокрутка и тени пересчитываются
  useEffect(() => settle(), [settle, templates.length, editName])

  const taken = (name: string, except: string | null) => templates.some((item) => item.name === name.trim() && item.name !== except)
  const valid = (item: Template, except: string | null) => !!item.name.trim() && !!(item.mask || item.directory) && !taken(item.name, except)
  const store = (next: Template[]) => {
    if (!setExportPrefs({ templates: next })) notify({ kind: 'err', text: pack.uiCouldNotSaveTheTemplate })
  }

  const startEdit = (item: Template, focus: keyof Template = 'name') => {
    setEditFocus(focus)
    setEditName(item.name)
    setEdit(item)
  }

  const submitAdd = () => {
    if (!valid(draft, null)) return
    store([...templates, { ...draft, name: draft.name.trim() }])
    setDraft(EMPTY)
  }

  const submitEdit = () => {
    if (!valid(edit, editName)) return
    store(templates.map((item) => (item.name === editName ? { ...edit, name: edit.name.trim() } : item)))
    setEditName(null)
  }

  const fields = (value: Template, set: (next: Template) => void, except: string | null, focus?: keyof Template) =>
    ([
      ['name', pack.uiName],
      ['mask', pack.mask],
      ['directory', pack.folder]
    ] as const).map(([key, label]) => (
      <Input
        variant="bare"
        key={key}
        className="st-input"
        autoFocus={focus === key}
        value={value[key]}
        placeholder={label}
        aria-label={label}
        aria-invalid={key === 'name' && taken(value.name, except)}
        spellCheck={false}
        onChange={(event) => set({ ...value, [key]: event.target.value })}
      />
    ))

  return (
    <SettingsGroup title={pack.uiMyTemplates} count={templates.length}>
      <form
        className="st-row st-op st-tpl st-add"
        onSubmit={(event) => {
          event.preventDefault()
          submitAdd()
        }}
      >
        {fields(draft, setDraft, null)}
        <button type="submit" className="icon-btn accent" aria-label={pack.uiAddTemplate} disabled={!valid(draft, null)}>
          <PlusIcon />
        </button>
      </form>
      {templates.map((item) =>
        item.name === editName ? (
          <form
            key={item.name}
            className="st-row st-op st-tpl st-edit"
            onSubmit={(event) => {
              event.preventDefault()
              submitEdit()
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.stopPropagation()
              setEditName(null)
            }}
          >
            {fields(edit, setEdit, item.name, editFocus)}
            <span className="st-edit-actions">
              <button type="submit" className="icon-btn accent" aria-label={pack.settingsTokenSave} disabled={!valid(edit, item.name)}>
                <CheckIcon />
              </button>
              <button type="button" className="icon-btn" aria-label={pack.settingsTokenCancel} onClick={() => setEditName(null)}>
                <CloseIcon />
              </button>
            </span>
          </form>
        ) : (
          <div
            key={item.name}
            className="st-row st-op st-tpl"
            onDoubleClick={(event) => {
              if (!(event.target instanceof Element) || event.target.closest('button')) return
              window.getSelection()?.removeAllRanges()
              const cell = event.target.closest<HTMLElement>('[data-field]')
              startEdit(item, (cell?.dataset.field as keyof Template | undefined) ?? 'name')
            }}
          >
            <code data-field="name"><Hl text={item.name} /></code>
            <span className="st-clip" data-field="mask"><Hl text={item.mask} /></span>
            <span className="st-clip" data-field="directory"><Hl text={item.directory} /></span>
            <RowMenu label={pack.menuMore} onCloseAutoFocus={(event) => { if (editing.current) { event.preventDefault(); editing.current = false } }}>
              <DropdownMenuItem onSelect={() => { editing.current = true; startEdit(item) }}>
                {pack.settingsTokenEdit}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => store(templates.filter((other) => other !== item))}>
                <TrashIcon />
                {pack.removeOne}
              </DropdownMenuItem>
            </RowMenu>
          </div>
        )
      )}
    </SettingsGroup>
  )
}

export function ExportPage() {
  const { pack } = useI18n()
  const prefs = useExportPrefs()
  return (
    <section className="st-page">
      <SettingsGroup title={pack.uiConverter}>
        <ChoiceRow title={pack.uiDefaultFormat} value={prefs.format} items={FORMATS} label={upper} onChange={(format) => setExportPrefs({ format })} />
        <ChoiceRow title={pack.uiBitrate} hint={pack.uiIgnoredForFLACAndWAV} value={String(prefs.bitrate)} items={BITRATES.map(String)} label={(item) => `${item} ${pack.uiKbps}`} onChange={(value) => setExportPrefs({ bitrate: Number(value) })} />
      </SettingsGroup>
      <SettingsGroup title={pack.uiExportFiles}>
        <ChoiceRow title={pack.uiListFormat} value={prefs.listKind} items={LISTS} label={upper} onChange={(value) => setExportPrefs({ listKind: value as (typeof LISTS)[number] })} />
        <ChoiceRow title={pack.uiCoverFileName} value={prefs.coverName} items={COVER_NAMES} onChange={(value) => setExportPrefs({ coverName: value as CoverName })} />
        <SwitchRow title={pack.uiSelectedFilesOnly} hint={pack.uiExportAndConvertTheSelection} on={prefs.selectedOnly} onChange={(selectedOnly) => setExportPrefs({ selectedOnly })} />
      </SettingsGroup>
      <TemplateGroup templates={prefs.templates} />
      <SettingsGroup title={pack.settingsBuiltin} count={PRESETS.length}>
        {PRESETS.map((item) => (
          <div key={item.name} className="st-row st-op st-tpl st-builtin">
            <code><Hl text={item.name} /></code>
            <span className="st-clip"><Hl text={item.mask} /></span>
            <span className="st-clip"><Hl text={item.directory} /></span>
          </div>
        ))}
      </SettingsGroup>
    </section>
  )
}

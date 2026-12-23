import { Input } from '@/components/ui/input'
import { useContext, useEffect, useRef, useState } from 'react'
import { NAME_TOKENS } from '@shared/filename'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useEditor } from '@/features/editor/model/store'
import {
  addToken,
  operatorsEnabled,
  removeToken,
  setAllOperators,
  setNumberStart,
  setNumberWidth,
  setTokenEnabled,
  tokenNameError,
  updateToken,
  usePrefs
} from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import { CheckIcon, CloseIcon, PlusIcon, TrashIcon } from './settings-icons'
import { TOKEN_LABEL } from './settings-model'
import { Collapse, Hl, RowMenu, SettingsGroup, SettleContext, StepRow, SwitchRow } from './settings-ui'

type EditFocus = 'name' | 'value'

/**
 * Операторы имени файла: переключатель, свои операторы (добавление в первой строке, правка на месте),
 * встроенные и нумерация. Колонки у добавления, списка и правки общие, поэтому поля стоят ровно друг под другом.
 */
export function OperatorsPage() {
  const { pack } = useI18n()
  const prefs = usePrefs()
  const notify = useEditor((state) => state.notify)
  const settle = useContext(SettleContext)
  const on = operatorsEnabled(prefs)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [editFocus, setEditFocus] = useState<EditFocus>('name')
  const [editName, setEditName] = useState('')
  const [editValue, setEditValue] = useState('')
  const editing = useRef(false)

  // список растёт и сокращается: прокрутка и тени пересчитываются
  useEffect(() => settle(), [settle, prefs.tokens.length, editId])

  const startEdit = (item: { id: string; name: string; value: string }, focus: EditFocus = 'name') => {
    setEditFocus(focus)
    setEditId(item.id)
    setEditName(item.name)
    setEditValue(item.value)
  }

  const submitAdd = () => {
    if (!addToken(name, value)) {
      notify({ kind: 'err', text: pack.settingsTokenReserved })
      return
    }
    setName('')
    setValue('')
  }

  const submitEdit = (id: string) => {
    if (updateToken(id, editName, editValue)) setEditId(null)
    else notify({ kind: 'err', text: pack.settingsTokenReserved })
  }

  return (
    <section className="st-page">
      <SettingsGroup>
        <SwitchRow title={pack.settingsOperators} hint={pack.fileNameBody} on={on} onChange={setAllOperators} />
      </SettingsGroup>
      <Collapse open={on}>
        <SettingsGroup title={pack.settingsCustom} count={prefs.tokens.length}>
          <form
            className="st-row st-op st-add"
            onSubmit={(event) => {
              event.preventDefault()
              submitAdd()
            }}
          >
            <Input variant="bare" className="st-input" value={name} placeholder={pack.settingsTokenName} aria-label={pack.settingsTokenName} onChange={(event) => setName(event.target.value)} />
            <Input variant="bare" className="st-input" value={value} placeholder={pack.settingsTokenValue} aria-label={pack.settingsTokenValue} onChange={(event) => setValue(event.target.value)} />
            <button type="submit" className="icon-btn accent" aria-label={pack.settingsTokenAdd} disabled={tokenNameError(name)}>
              <PlusIcon />
            </button>
          </form>
          {prefs.tokens.map((item) =>
            item.id === editId ? (
              <form
                key={item.id}
                className="st-row st-op st-edit"
                onSubmit={(event) => {
                  event.preventDefault()
                  submitEdit(item.id)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return
                  event.stopPropagation()
                  setEditId(null)
                }}
              >
                <Input variant="bare" className="st-input" autoFocus={editFocus === 'name'} value={editName} placeholder={pack.settingsTokenName} aria-label={pack.settingsTokenName} onChange={(event) => setEditName(event.target.value)} />
                <Input variant="bare" className="st-input" autoFocus={editFocus === 'value'} value={editValue} placeholder={pack.settingsTokenValue} aria-label={pack.settingsTokenValue} onChange={(event) => setEditValue(event.target.value)} />
                <span className="st-edit-actions">
                  <button type="submit" className="icon-btn accent" aria-label={pack.settingsTokenSave} disabled={tokenNameError(editName, item.id)}>
                    <CheckIcon />
                  </button>
                  <button type="button" className="icon-btn" aria-label={pack.settingsTokenCancel} onClick={() => setEditId(null)}>
                    <CloseIcon />
                  </button>
                </span>
              </form>
            ) : (
              <div
                key={item.id}
                className={item.enabled ? 'st-row st-op' : 'st-row st-op is-off'}
                onDoubleClick={(event) => {
                  if (!(event.target instanceof Element) || event.target.closest('button')) return
                  window.getSelection()?.removeAllRanges()
                  startEdit(item, event.target.closest('.st-clip') ? 'value' : 'name')
                }}
              >
                <code><Hl text={`%${item.name}%`} /></code>
                <span className="st-clip"><Hl text={item.value} /></span>
                <RowMenu label={pack.menuMore} onCloseAutoFocus={(event) => { if (editing.current) { event.preventDefault(); editing.current = false } }}>
                  <DropdownMenuItem onSelect={() => { editing.current = true; startEdit(item) }}>
                    {pack.settingsTokenEdit}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setTokenEnabled(item.id, !item.enabled)}>
                    {item.enabled ? pack.settingsTokenDisable : pack.settingsTokenEnable}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => removeToken(item.id)}>
                    <TrashIcon />
                    {pack.removeOne}
                  </DropdownMenuItem>
                </RowMenu>
              </div>
            )
          )}
        </SettingsGroup>
        <SettingsGroup title={pack.settingsBuiltin} count={NAME_TOKENS.length}>
          {NAME_TOKENS.map((item) => (
            <div key={item.token} className="st-row st-op st-builtin">
              <code><Hl text={item.token} /></code>
              <span className="st-clip">{String(pack[TOKEN_LABEL[item.token] ?? 'settingsOperators'])}</span>
            </div>
          ))}
        </SettingsGroup>
        <SettingsGroup title={pack.settingsNumbering}>
          <StepRow label={pack.settingsNumberStart} hint={pack.settingsNumberStartHint} value={prefs.numberStart} min={0} max={9999} onChange={setNumberStart} />
          <StepRow label={pack.settingsNumberWidth} hint={pack.settingsNumberAuto} value={prefs.numberWidth} min={0} max={6} onChange={setNumberWidth} />
        </SettingsGroup>
      </Collapse>
      <Collapse open={!on}>
        <p className="st-note">{pack.settingsTokenOff}</p>
      </Collapse>
    </section>
  )
}

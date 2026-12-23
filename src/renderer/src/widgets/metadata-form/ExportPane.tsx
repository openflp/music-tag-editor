// Вкладка «Экспорт»: имя и папка, выгрузка списка и обложек.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Collapse } from '@/shared/ui/collapse'
import { ToolbarActions } from './toolbar-actions'
import type { ListKind, ListRow } from '@shared/export-lists'
import { create } from 'zustand'
import { BITRATES, FORMATS, LISTS, PRESETS, setExportPrefs, useExportPrefs, type Template } from '@/features/settings/export-prefs'
import { NAME_TOKENS, fileName } from '@shared/filename'
import type { Pack } from '@shared/i18n'
import { Input } from '@/components/ui/input'
import { Hint } from '@/components/ui/tooltip'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { Menu, Picker } from '@/shared/ui/picker'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, GripIcon, CopyIcon, DownloadIcon, FolderOpenIcon, ImageIcon, Loader2Icon, PencilIcon, PlusIcon, RefreshIcon, SaveIcon, CloseIcon, RestoreIcon, TrashIcon } from '@/shared/ui/icons'

const TOKEN_KEY: Record<string, keyof Pack> = {
  '%artist%': 'fieldArtist',
  '%title%': 'fieldTitle',
  '%album%': 'fieldAlbum',
  '%albumartist%': 'fieldAlbumArtist',
  '%year%': 'fieldYear',
  '%track%': 'fieldNumber',
  '%disc%': 'fieldDiscShort',
  '%genre%': 'fieldGenre',
  '%filename%': 'tokenFile',
  '%n%': 'fieldNumber'
}

function tokenLabel(pack: Pack, token: string): string {
  const key = TOKEN_KEY[token]
  const value = key ? pack[key] : token
  return typeof value === 'string' ? value : token
}

// состояние конвертации живёт вне компонента: переключение вкладки не сбрасывает крутилку и не даёт запустить второй раз
type Phase = 'idle' | 'busy' | 'done'
const usePhase = create<{ phase: Phase }>(() => ({ phase: 'idle' }))
// какой шаблон открыт: чтобы правки можно было сохранить обратно в него
const useActive = create<{ active: string }>(() => ({ active: '' }))

/** Строка карточки: такая же сетка «подпись — значение», как на остальных вкладках. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="form-row">
      <span className="form-label">{label}</span>
      <div className="fl">{children}</div>
    </div>
  )
}

/** Кнопка как в настройках: значок, подпись и подсказка. */
function Action({ icon, label, hint, onClick, disabled, primary }: { icon: ReactNode; label: string; hint: string; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <Hint label={hint} side="top">
      <button type="button" className={primary ? 'btn primary' : 'btn'} disabled={disabled} onClick={onClick}>
        {icon}
        <span>{label}</span>
      </button>
    </Hint>
  )
}

function IconAction({ icon, hint, onClick, disabled }: { icon: ReactNode; hint: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Hint label={hint} side="top">
      <button type="button" className="icon-btn" aria-label={hint} disabled={disabled} onClick={onClick}>{icon}</button>
    </Hint>
  )
}

type SectionId = 'rename' | 'export' | 'convert'
const IDS: SectionId[] = ['rename', 'export', 'convert']
const CLOSED_KEY = 'mte.export.closed'
const ORDER_KEY = 'mte.export.order'
const DRAG_MIME = 'application/x-mte-export-section'

function readIds(key: string): SectionId[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? IDS.filter((id) => list.includes(id)).sort((a, b) => list.indexOf(a) - list.indexOf(b)) : []
  } catch {
    return []
  }
}

function saveIds(key: string, value: SectionId[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage can be unavailable */
  }
}

export function ExportPane({ disabled }: { disabled: boolean }) {
  const { pack, locale } = useI18n()
  const ru = String(locale).startsWith('ru')
  const t = (a: string, b: string) => (ru ? a : b)
  const fileMask = useEditor((state) => state.fileMask)
  const fileDir = useEditor((state) => state.fileDir)
  const fileClean = useEditor((state) => state.fileClean)
  const saving = useEditor((state) => state.saving)
  const tracks = useEditor((state) => state.tracks)
  const selectedPaths = useEditor((state) => state.selected)
  const setFileMask = useEditor((state) => state.setFileMask)
  const setFileDir = useEditor((state) => state.setFileDir)
  const pickFileDir = useEditor((state) => state.pickFileDir)
  const toggleClean = useEditor((state) => state.toggleClean)
  const notify = useEditor((state) => state.notify)
  const { templates, format, bitrate, listKind, selectedOnly: onlySelected, coverName } = useExportPrefs()
  const phase = usePhase((state) => state.phase)
  const converting = phase === 'busy'
  const active = useActive((state) => state.active)
  // null — поле имени скрыто
  const [naming, setNaming] = useState<'create' | 'rename' | null>(null)
  const [name, setName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [closed, setClosed] = useState(() => readIds(CLOSED_KEY))
  const [order, setOrder] = useState(() => {
    const saved = readIds(ORDER_KEY)
    return [...saved, ...IDS.filter((id) => !saved.includes(id))]
  })
  const [dragId, setDragId] = useState<SectionId | null>(null)
  const [overId, setOverId] = useState<SectionId | null>(null)
  const [settle, setSettle] = useState(0)
  useEffect(() => saveIds(CLOSED_KEY, closed), [closed])
  useEffect(() => saveIds(ORDER_KEY, order), [order])
  const place = (from: SectionId, to: SectionId) => {
    setOrder((current) => {
      const next = current.filter((id) => id !== from)
      next.splice(current.indexOf(to), 0, from)
      return next
    })
  }
  const endDrag = () => {
    setDragId(null)
    setOverId(null)
  }
  const maskRef = useRef<HTMLInputElement>(null)
  const insertedRef = useRef(false)

  const ready = tracks.filter((track) => !track.error)
  const selected = new Set(selectedPaths)
  const picked = onlySelected ? ready.filter((track) => selected.has(track.path)) : ready
  const none = picked.length === 0

  const store = (next: Template[]) => {
    if (!setExportPrefs({ templates: next })) notify({ kind: 'err', text: t('Не удалось сохранить шаблон', 'Could not save the template') })
  }

  const apply = (item: Template) => {
    setFileMask(item.mask)
    setFileDir(item.directory)
  }

  const putToken = (token: string) => {
    const field = maskRef.current
    const start = field?.selectionStart ?? fileMask.length
    const end = field?.selectionEnd ?? start
    setFileMask(`${fileMask.slice(0, start)}${token}${fileMask.slice(end)}`)
    requestAnimationFrame(() => {
      field?.focus()
      field?.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const run = async (action: () => Promise<string | null>) => {
    try {
      const text = await action()
      if (text) notify({ kind: 'ok', text })
    } catch {
      notify({ kind: 'err', text: t('Экспорт не удался', 'Export failed') })
    }
  }

  const list = (kind: ListKind) =>
    run(async () => {
      const rows: ListRow[] = picked.map(({ path, original }) => ({
        path,
        title: original.title,
        artist: original.artist,
        album: original.album,
        albumArtist: original.albumArtist,
        genre: original.genre,
        year: String(original.year ?? ''),
        trackNumber: String(original.trackNumber ?? '')
      }))
      return (await window.musicTagEditor.saveList(kind, rows)) ? t('Файл сохранён', 'File saved') : null
    })

  // true — кнопка в toolbar показывает галочку
  const copy = async () => {
    let ok = false
    await run(async () => {
      const lines = picked.map(({ path, original }) => [original.artist, original.title].filter(Boolean).join(' - ') || fileName(path))
      await window.musicTagEditor.copyText(lines.join('\n'))
      ok = true
      return t('Список скопирован', 'List copied')
    })
    return ok
  }

  const covers = () =>
    run(async () => {
      const { saved, skipped } = await window.musicTagEditor.saveFolderCovers(picked.map((track) => track.path), coverName)
      return t(`Обложек сохранено: ${saved}, папок пропущено: ${skipped}`, `Covers saved: ${saved}, folders skipped: ${skipped}`)
    })

  const convert = async () => {
    if (usePhase.getState().phase === 'busy') return
    usePhase.setState({ phase: 'busy' })
    let ok = false
    await run(async () => {
      const { done, failed, missing } = await window.musicTagEditor.convert(picked.map((track) => track.path), format, bitrate)
      if (missing) {
        notify({ kind: 'err', text: t('FFmpeg не найден. Установите его и добавьте в PATH.', 'FFmpeg not found. Install it and add it to PATH.') })
        return null
      }
      const text = t(`Сконвертировано: ${done}, ошибок: ${failed}`, `Converted: ${done}, failed: ${failed}`)
      ok = !failed
      if (ok) return text
      notify({ kind: 'err', text })
      return null
    })
    usePhase.setState({ phase: ok ? 'done' : 'idle' })
    if (ok) window.setTimeout(() => { if (usePhase.getState().phase === 'done') usePhase.setState({ phase: 'idle' }) }, 1800)
  }

  const all = [
    ...PRESETS.map((item, index) => ({ ...item, value: `preset:${index}`, label: item.name })),
    ...templates.map((item) => ({ ...item, value: `user:${item.name}`, label: `★ ${item.name}` }))
  ]
  const own = templates.find((item) => `user:${item.name}` === active)
  const matched = all.find((item) => item.mask === fileMask && item.directory === fileDir)
  const changed = !!own && (own.mask !== fileMask || own.directory !== fileDir)
  const selectedValue = own ? active : (matched?.value ?? '')
  const typed = name.trim()
  const taken = templates.some((item) => item.name === typed && !(naming === 'rename' && item === own))
  const closeName = () => {
    setNaming(null)
    setName('')
  }
  const submitName = () => {
    if (!typed || taken) return
    if (naming === 'rename' && own) store(templates.map((item) => (item === own ? { ...item, name: typed } : item)))
    else store([...templates, { name: typed, mask: fileMask, directory: fileDir }])
    useActive.setState({ active: `user:${typed}` })
    closeName()
  }
  const lossless = format === 'flac' || format === 'wav'

  const clean = (id: (typeof fileClean)[number], label: string, on: string) => (
    <Row label={label}>
      <Picker
        label={label}
        value={fileClean.includes(id) ? 'on' : 'off'}
        disabled={saving}
        items={[{ value: 'off', label: t('Не менять', 'Keep as is') }, { value: 'on', label: on }]}
        onChange={(value) => {
          if ((value === 'on') !== fileClean.includes(id)) toggleClean(id)
        }}
      />
    </Row>
  )

  const bodies: Record<SectionId, ReactNode> = {
    rename: (
      <>
              <Row label={t('Шаблон', 'Template')}>
          <Picker
            label={t('Шаблон', 'Template')}
            value={selectedValue}
            placeholder={t('Свой вариант', 'Custom')}
            disabled={disabled}
            items={all}
            onChange={(value) => {
              const item = all.find((entry) => entry.value === value)
              if (!item) return
              useActive.setState({ active: value })
              setConfirmDelete(false)
              closeName()
              apply(item)
            }}
          />
          <IconAction icon={<PlusIcon />} hint={t('Новый шаблон из текущих маски и папки', 'New template from the current mask and folder')} disabled={!(fileMask || fileDir)} onClick={() => { setName(''); setNaming('create') }} />
        </Row>
        {own && (
          <div className="st-actions export-actions">
              <Action icon={<SaveIcon />} label={t('Сохранить', 'Save')} hint={t('Записать изменения в шаблон', 'Write the changes into the template')} disabled={!changed || !(fileMask || fileDir)} onClick={() => store(templates.map((item) => (item === own ? { ...item, mask: fileMask, directory: fileDir } : item)))} />
              <Action icon={<PencilIcon />} label={t('Переименовать', 'Rename')} hint={t('Изменить название шаблона', 'Change the template name')} onClick={() => { setName(own.name); setNaming('rename') }} />
              <Action icon={<TrashIcon />} label={confirmDelete ? t('Точно удалить?', 'Really delete?') : t('Удалить', 'Delete')} hint={t('Удаление подтверждается вторым нажатием', 'Press twice to delete')} onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                store(templates.filter((item) => item !== own))
                useActive.setState({ active: '' })
                setConfirmDelete(false)
                closeName()
              }} />
          </div>
        )}
        {naming && (
          <Row label={naming === 'create' ? t('Название', 'Name') : t('Новое имя', 'New name')}>
            <div className="fld">
              <Input variant="bare" autoFocus value={name} placeholder={taken ? '' : t('Название шаблона', 'Template name')} aria-label={t('Название шаблона', 'Template name')} aria-invalid={taken} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => {
                if (event.key === 'Enter') submitName()
                if (event.key === 'Escape') closeName()
              }} />
            </div>
            <IconAction icon={<CheckIcon />} hint={taken ? t('Такое имя уже есть', 'This name is taken') : t('Готово', 'Done')} disabled={!typed || taken} onClick={submitName} />
            <IconAction icon={<CloseIcon />} hint={t('Отмена', 'Cancel')} onClick={closeName} />
          </Row>
        )}
        <Row label={pack.mask}>
                <div className="fld">
                  <Input variant="bare" ref={maskRef} value={fileMask} disabled={disabled} placeholder={pack.keepName} aria-label={pack.mask} spellCheck={false} onChange={(event) => setFileMask(event.target.value)} />
                  <Menu
                    value=""
                    hint={t('Вставить поле', 'Insert field')}
                    className="chevron"
                    align="end"
                    disabled={disabled}
                    items={NAME_TOKENS.map((item) => ({ value: item.token, label: tokenLabel(pack, item.token) }))}
                    onChange={(token) => {
                      insertedRef.current = true
                      putToken(token)
                    }}
                    onClosed={(event) => {
                      if (!insertedRef.current) return
                      insertedRef.current = false
                      event.preventDefault()
                      maskRef.current?.focus()
                    }}
                  >
                    <ChevronDownIcon />
                  </Menu>
                </div>
              </Row>
              <Row label={pack.folder}>
                <div className="fld">
                  <Input variant="bare" value={fileDir} disabled={disabled} placeholder={pack.beside} aria-label={pack.folder} spellCheck={false} onChange={(event) => setFileDir(event.target.value)} />
                </div>
                <IconAction icon={<FolderOpenIcon />} hint={pack.pickFolder} disabled={saving} onClick={() => void pickFileDir()} />
              </Row>
              {clean('spaces', t('Пробелы', 'Spaces'), t('Заменить на _', 'Replace with _'))}
              {clean('lower', t('Регистр', 'Case'), t('Строчные буквы', 'Lowercase'))}
              {clean('translit', t('Кириллица', 'Cyrillic'), t('Транслит', 'Transliterate'))}
      </>
    ),
    export: (
      <>
              <Row label={t('Файлы', 'Files')}>
                <Picker
                  label={t('Файлы', 'Files')}
                  value={onlySelected ? 'selected' : 'all'}
                  items={[
                    { value: 'all', label: `${t('Все', 'All')} · ${ready.length}` },
                    { value: 'selected', label: `${t('Только выбранные', 'Selected only')} · ${ready.filter((track) => selected.has(track.path)).length}` }
                  ]}
                  onChange={(value) => setExportPrefs({ selectedOnly: value === 'selected' })}
                />
              </Row>
              <Row label={t('Список', 'List')}>
                <Picker label={t('Формат списка', 'List format')} value={listKind} items={LISTS.map((id) => ({ value: id, label: id.toUpperCase() }))} onChange={(value) => setExportPrefs({ listKind: value as ListKind })} />
              </Row>
              <div className="st-actions export-actions">
                <Action icon={<DownloadIcon />} label={t('Экспортировать', 'Export')} hint={t('Сохранить список в файл', 'Save the list to a file')} primary disabled={none} onClick={() => void list(listKind)} />
              </div>
      </>
    ),
    convert: (
      <>
              <Row label={t('Формат', 'Format')}>
                <Picker label={t('Формат', 'Format')} value={format} disabled={converting} items={FORMATS.map((id) => ({ value: id, label: id.toUpperCase() }))} onChange={(value) => setExportPrefs({ format: value })} />
              </Row>
              <Row label={t('Битрейт', 'Bitrate')}>
                <Picker
                  label={t('Битрейт', 'Bitrate')}
                  value={lossless ? '' : String(bitrate)}
                  placeholder={t('Без потерь', 'Lossless')}
                  disabled={converting || lossless}
                  items={BITRATES.map((value) => ({ value: String(value), label: `${value} ${t('кбит/с', 'kbps')}` }))}
                  onChange={(value) => setExportPrefs({ bitrate: Number(value) })}
                />
              </Row>
              <div className="st-actions export-actions">
                <Hint label={t('Создать копии в выбранном формате', 'Create copies in the chosen format')} side="top">
            <button type="button" className="btn primary export-convert" disabled={none || saving || converting} aria-busy={converting} onClick={() => void convert()}>
              <span className="state-swap" aria-hidden="true">
                <span className={phase === 'idle' ? 'on' : undefined}><RefreshIcon /></span>
                <span className={converting ? 'on' : undefined}><Loader2Icon className="st-spin" /></span>
                <span className={phase === 'done' ? 'on' : undefined}><CheckIcon /></span>
              </span>
              <span aria-live="polite">{converting ? t('Конвертирую…', 'Converting…') : phase === 'done' ? t('Готово', 'Done') : `${t('Конвертировать', 'Convert')} · ${picked.length}`}</span>
            </button>
          </Hint>
        </div>
      </>
    )
  }
  const titles: Record<SectionId, string> = { rename: t('Переименование', 'Renaming'), export: t('Выгрузка', 'Export files'), convert: t('Конвертер', 'Converter') }

  return (
    <div className="info-pane">
      <ToolbarActions
        actions={[
          { label: t('Копировать список', 'Copy list'), Icon: CopyIcon, hot: true, disabled: none, run: copy },
          { label: t('Обложки в папки', 'Covers to folders'), Icon: ImageIcon, hot: true, disabled: none || saving, run: () => void covers() },
          { label: t('Развернуть все', 'Expand all'), Icon: ChevronDownIcon, run: () => setClosed([]) },
          { label: t('Свернуть все', 'Collapse all'), Icon: ChevronRightIcon, run: () => setClosed([...IDS]) },
          { label: t('Сбросить порядок секций', 'Reset section order'), Icon: RestoreIcon, run: () => setOrder([...IDS]) }
        ]}
      />
      <AxisScroll className="info-scroll" watch={`${order.join()}:${closed.join()}:${settle}:${naming}:${selectedValue}:${locale}`} shade>
        {(ref) => (
          <div ref={ref} className="prop-table export-grid">
            {order.map((id) => {
              const open = !closed.includes(id)
              return (
                <section
                  key={id}
                  className={['info-section', dragId === id ? 'dragging' : '', dragId && overId === id && dragId !== id ? (order.indexOf(dragId) > order.indexOf(id) ? 'over-before' : 'over-after') : ''].filter(Boolean).join(' ')}
                  onDragOver={(event) => {
                    if (!dragId || !event.dataTransfer.types.includes(DRAG_MIME)) return
                    event.preventDefault()
                    event.stopPropagation()
                    if (overId !== id) setOverId(id)
                  }}
                  onDrop={(event) => {
                    if (!dragId || !event.dataTransfer.types.includes(DRAG_MIME)) return
                    event.preventDefault()
                    event.stopPropagation()
                    place(dragId, id)
                    endDrag()
                  }}
                >
                  <div className="info-section-head">
                    <button type="button" className="info-section-toggle" aria-expanded={open} onClick={() => setClosed((now) => (now.includes(id) ? now.filter((item) => item !== id) : [...now, id]))}>
                      <ChevronRightIcon className={open ? 'info-chevron open' : 'info-chevron'} />
                      <span>{titles[id]}</span>
                    </button>
                    <button
                      type="button"
                      className="info-grip"
                      draggable
                      aria-label={pack.infoMoveSection}
                      onDragStart={(event) => {
                        event.stopPropagation()
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData(DRAG_MIME, id)
                        const host = event.currentTarget.closest('.info-section')
                        if (host) event.dataTransfer.setDragImage(host, 20, 16)
                        window.setTimeout(() => setDragId(id), 0)
                      }}
                      onDragEnd={endDrag}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                        event.preventDefault()
                        const next = order[order.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)]
                        if (next) place(id, next)
                      }}
                    >
                      <GripIcon />
                    </button>
                  </div>
                  <Collapse open={open} innerClassName="info-section-body" onSettled={() => setSettle((value) => value + 1)}>
                    {bodies[id]}
                  </Collapse>
                </section>
              )
            })}
          </div>
        )}
      </AxisScroll>
    </div>
  )
}

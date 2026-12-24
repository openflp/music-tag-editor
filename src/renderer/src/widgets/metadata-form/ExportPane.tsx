// Вкладка «Экспорт»: имя и папка, выгрузка списка и обложек.
import { fill } from '@shared/i18n'
import { useRef, useState, type ReactNode } from 'react'
import { Section, useSections } from './sections'
import { ToolbarActions } from './toolbar-actions'
import { ToolbarGroup } from '@/shared/ui/toolbar-group'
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
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CopyIcon, DownloadIcon, FolderOpenIcon, ImageIcon, Loader2Icon, PencilIcon, PlusIcon, RefreshIcon, SaveIcon, CloseIcon, RestoreIcon, TrashIcon } from '@/shared/ui/icons'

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

/** Кнопка группы шаблонов: только значок, название в подсказке. */
function TemplateButton({ hint, onClick, onLeave, disabled, danger, children }: { hint: string; onClick: () => void; onLeave?: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <Hint label={hint} side="top">
      <button type="button" className={danger ? 'icon-btn tpl-btn danger' : 'icon-btn tpl-btn'} aria-label={hint} disabled={disabled} onClick={onClick} onPointerLeave={onLeave} onBlur={onLeave}>
        {children}
      </button>
    </Hint>
  )
}

// настройки архива живут, пока открыто приложение; busy не даёт запустить второй раз
const useZip = create<{ folders: boolean; images: boolean; playlist: boolean; busy: boolean }>(() => ({ folders: true, images: true, playlist: false, busy: false }))

type SectionId = 'rename' | 'export' | 'zip' | 'convert'
const IDS: SectionId[] = ['rename', 'export', 'zip', 'convert']
export function ExportPane({ disabled }: { disabled: boolean }) {
  const { pack, locale } = useI18n()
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
  const zip = useZip()
  const converting = phase === 'busy'
  const active = useActive((state) => state.active)
  // null — поле имени скрыто
  const [naming, setNaming] = useState<'create' | 'rename' | null>(null)
  const [name, setName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const sections = useSections({ ids: IDS, name: 'export' })
  const { order, closed, settle } = sections
  const maskRef = useRef<HTMLInputElement>(null)
  const insertedRef = useRef(false)

  const ready = tracks.filter((track) => !track.error)
  const selected = new Set(selectedPaths)
  const picked = onlySelected ? ready.filter((track) => selected.has(track.path)) : ready
  const none = picked.length === 0

  const store = (next: Template[]) => {
    if (!setExportPrefs({ templates: next })) notify({ kind: 'err', text: pack.uiCouldNotSaveTheTemplate })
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
      notify({ kind: 'err', text: pack.uiExportFailed })
    }
  }

  const listRows = (): ListRow[] =>
    picked.map(({ path, original }) => ({
        path,
        title: original.title,
        artist: original.artist,
        album: original.album,
        albumArtist: original.albumArtist,
        genre: original.genre,
        year: String(original.year ?? ''),
        trackNumber: String(original.trackNumber ?? '')
      }))

  const list = (kind: ListKind) =>
    run(async () => {
      return (await window.musicTagEditor.saveList(kind, listRows())) ? pack.uiFileSaved : null
    })

  // true — кнопка в toolbar показывает галочку
  const copy = async () => {
    let ok = false
    await run(async () => {
      const lines = picked.map(({ path, original }) => [original.artist, original.title].filter(Boolean).join(' - ') || fileName(path))
      await window.musicTagEditor.copyText(lines.join('\n'))
      ok = true
      return pack.uiListCopied
    })
    return ok
  }

  const covers = () =>
    run(async () => {
      const { saved, skipped } = await window.musicTagEditor.saveFolderCovers(picked.map((track) => track.path), coverName)
      return fill(pack.uiCoversSavedFoldersSkipped, saved, skipped)
    })

  const archive = async () => {
    if (useZip.getState().busy) return
    useZip.setState({ busy: true })
    await run(async () => {
      const { folders, images, playlist } = useZip.getState()
      const result = await window.musicTagEditor.saveZip(listRows(), { folders, images, playlist })
      if (!result) return null
      return fill(pack.uiTracksInTheArchiveSkipped, result.files, result.failed)
    })
    useZip.setState({ busy: false })
  }

  const convert = async () => {
    if (usePhase.getState().phase === 'busy') return
    usePhase.setState({ phase: 'busy' })
    let ok = false
    await run(async () => {
      const { done, failed, missing } = await window.musicTagEditor.convert(picked.map((track) => track.path), format, bitrate)
      if (missing) {
        notify({ kind: 'err', text: pack.uiFFmpegNotFoundInstallIt })
        return null
      }
      const text = fill(pack.uiConvertedFailed, done, failed)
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
        items={[{ value: 'off', label: pack.uiKeepAsIs }, { value: 'on', label: on }]}
        onChange={(value) => {
          if ((value === 'on') !== fileClean.includes(id)) toggleClean(id)
        }}
      />
    </Row>
  )

  const filesRow = (
              <Row label={pack.uiFiles}>
                <Picker
                  label={pack.uiFiles}
                  value={onlySelected ? 'selected' : 'all'}
                  items={[
                    { value: 'all', label: `${pack.uiAll} · ${ready.length}` },
                    { value: 'selected', label: `${pack.uiSelectedOnly} · ${ready.filter((track) => selected.has(track.path)).length}` }
                  ]}
                  onChange={(value) => setExportPrefs({ selectedOnly: value === 'selected' })}
                />
              </Row>
  )

  const zipChoice = (label: string, key: 'folders' | 'images' | 'playlist', on: string, off: string) => (
    <Row label={label}>
      <Picker label={label} value={zip[key] ? 'on' : 'off'} disabled={zip.busy} items={[{ value: 'on', label: on }, { value: 'off', label: off }]} onChange={(value) => useZip.setState({ [key]: value === 'on' })} />
    </Row>
  )

  const bodies: Record<SectionId, ReactNode> = {
    rename: (
      <>
              <Row label={pack.uiTemplate}>
          <Picker
            label={pack.uiTemplate}
            value={selectedValue}
            placeholder={pack.uiCustom}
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
          <ToolbarGroup>
            <TemplateButton hint={pack.uiNewTemplateFromTheCurrent} disabled={!(fileMask || fileDir)} onClick={() => { setName(''); setNaming('create') }}>
              <PlusIcon />
            </TemplateButton>
            {/* Кнопки своего шаблона всегда в разметке: ширина группы меняется плавно, и список вместе с ней. */}
            <div className={own ? 'tpl-more on' : 'tpl-more'} inert={!own} aria-hidden={own ? undefined : true}>
              <div>
                <TemplateButton hint={pack.uiWriteTheChangesIntoThe} disabled={!changed || !(fileMask || fileDir)} onClick={() => store(templates.map((item) => (item === own ? { ...item, mask: fileMask, directory: fileDir } : item)))}>
                  <SaveIcon />
                </TemplateButton>
                <TemplateButton hint={pack.uiChangeTheTemplateName} onClick={() => { if (!own) return; setName(own.name); setNaming('rename') }}>
                  <PencilIcon />
                </TemplateButton>
                {/* Удаление в два нажатия: корзина перетекает в галочку, уход с кнопки отменяет. */}
                <TemplateButton hint={confirmDelete ? pack.uiReallyDelete : pack.uiDelete} danger={confirmDelete} onLeave={() => setConfirmDelete(false)} onClick={() => {
                  if (!own) return
                  if (!confirmDelete) return setConfirmDelete(true)
                  store(templates.filter((item) => item !== own))
                  useActive.setState({ active: '' })
                  setConfirmDelete(false)
                  closeName()
                }}>
                  <span className={confirmDelete ? 'icon-swap is-stop' : 'icon-swap'}>
                    <TrashIcon />
                    <CheckIcon />
                  </span>
                </TemplateButton>
              </div>
            </div>
          </ToolbarGroup>
        </Row>
        {naming && (
          <Row label={naming === 'create' ? pack.uiName : pack.uiNewName}>
            <div className="fld">
              <Input variant="bare" autoFocus value={name} placeholder={taken ? '' : pack.uiTemplateName} aria-label={pack.uiTemplateName} aria-invalid={taken} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => {
                if (event.key === 'Enter') submitName()
                if (event.key === 'Escape') closeName()
              }} />
            </div>
            <IconAction icon={<CheckIcon />} hint={taken ? pack.uiThisNameIsTaken : pack.uiDone} disabled={!typed || taken} onClick={submitName} />
            <IconAction icon={<CloseIcon />} hint={pack.uiCancel} onClick={closeName} />
          </Row>
        )}
        <Row label={pack.mask}>
                <div className="fld">
                  <Input variant="bare" ref={maskRef} value={fileMask} disabled={disabled} placeholder={pack.keepName} aria-label={pack.mask} spellCheck={false} onChange={(event) => setFileMask(event.target.value)} />
                  <Menu
                    value=""
                    hint={pack.uiInsertField}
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
              {clean('spaces', pack.uiSpaces, pack.uiReplaceWith)}
              {clean('lower', pack.uiCase, pack.uiLowercase)}
              {clean('translit', pack.uiCyrillic, pack.uiTransliterate)}
      </>
    ),
    export: (
      <>
              {filesRow}
              <Row label={pack.uiList}>
                <Picker label={pack.uiListFormat} value={listKind} items={LISTS.map((id) => ({ value: id, label: id.toUpperCase() }))} onChange={(value) => setExportPrefs({ listKind: value as ListKind })} />
              </Row>
              <div className="st-actions export-actions">
                <Action icon={<DownloadIcon />} label={pack.uiExport} hint={pack.uiSaveTheListToA} primary disabled={none} onClick={() => void list(listKind)} />
              </div>
      </>
    ),
    zip: (
      <>
        {filesRow}
        {zipChoice(pack.uiFolders, 'folders', pack.uiKeepStructure, pack.uiAllInOne)}
        {zipChoice(pack.uiImages, 'images', pack.uiIncludeFromFolders, pack.uiLeaveOut)}
        {zipChoice(pack.uiPlaylist, 'playlist', pack.uiIncludeM3U8, pack.uiLeaveOut)}
        <div className="st-actions export-actions">
          <Action icon={zip.busy ? <Loader2Icon className="st-spin" /> : <DownloadIcon />} label={zip.busy ? pack.uiPacking : `${pack.uiCreateZIP} · ${picked.length}`} hint={pack.uiFilesAreReadFromDisk} primary disabled={none || saving || zip.busy} onClick={() => void archive()} />
        </div>
      </>
    ),
    convert: (
      <>
              <Row label={pack.uiFormat}>
                <Picker label={pack.uiFormat} value={format} disabled={converting} items={FORMATS.map((id) => ({ value: id, label: id.toUpperCase() }))} onChange={(value) => setExportPrefs({ format: value })} />
              </Row>
              <Row label={pack.uiBitrate}>
                <Picker
                  label={pack.uiBitrate}
                  value={lossless ? '' : String(bitrate)}
                  placeholder={pack.uiLossless}
                  disabled={converting || lossless}
                  items={BITRATES.map((value) => ({ value: String(value), label: `${value} ${pack.uiKbps}` }))}
                  onChange={(value) => setExportPrefs({ bitrate: Number(value) })}
                />
              </Row>
              <div className="st-actions export-actions">
                <Hint label={pack.uiCreateCopiesInTheChosen} side="top">
            <button type="button" className="btn primary export-convert" disabled={none || saving || converting} aria-busy={converting} onClick={() => void convert()}>
              <span className="state-swap" aria-hidden="true">
                <span className={phase === 'idle' ? 'on' : undefined}><RefreshIcon /></span>
                <span className={converting ? 'on' : undefined}><Loader2Icon className="st-spin" /></span>
                <span className={phase === 'done' ? 'on' : undefined}><CheckIcon /></span>
              </span>
              <span aria-live="polite">{converting ? pack.uiConverting : phase === 'done' ? pack.uiDone : `${pack.uiConvert} · ${picked.length}`}</span>
            </button>
          </Hint>
        </div>
      </>
    )
  }
  const titles: Record<SectionId, string> = { rename: pack.uiRenaming, export: pack.uiExportFiles, convert: pack.uiConverter, zip: pack.uiZIPArchive }

  return (
    <div className="info-pane">
      <ToolbarActions
        actions={[
          { label: pack.uiCopyList, Icon: CopyIcon, hot: true, disabled: none, run: copy },
          { label: pack.uiCoversToFolders, Icon: ImageIcon, hot: true, disabled: none || saving, run: () => void covers() },
          { label: pack.expandAll, Icon: ChevronDownIcon, run: sections.expandAll },
          { label: pack.collapseAll, Icon: ChevronRightIcon, run: sections.collapseAll },
          { label: pack.resetSectionOrder, Icon: RestoreIcon, run: sections.resetOrder }
        ]}
      />
      <AxisScroll className="info-scroll" watch={`${order.join()}:${closed.join()}:${settle}:${naming}:${selectedValue}:${locale}`} shade>
        {(ref) => (
          <div ref={ref} className="prop-table export-grid">
            {order.map((id) => (
              <Section key={id} id={id} title={titles[id]} sections={sections}>
                {bodies[id]}
              </Section>
            ))}
          </div>
        )}
      </AxisScroll>
    </div>
  )
}

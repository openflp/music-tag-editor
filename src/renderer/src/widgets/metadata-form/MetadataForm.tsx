import { useEffect, useMemo, useRef, useState } from 'react'
import { shortcutMatches, type ShortcutId } from '@/features/settings/prefs'
import { coverSrc } from '@/entities/track/lib'
import { selectionTracks, useEditor, type TrackVm } from '@/features/editor/model/store'
import { APPLY_FIELDS, HISTORY_FIELDS, type HistoryField, type TagField } from '@shared/types'
import { NAME_TOKENS } from '@shared/filename'
import { sameValue, uniformField } from '@shared/plan'
import { HoverCard } from 'radix-ui'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { SheetTabs } from './sheet-tabs'
import { SHEET_TABS, useSheetTab } from '@/features/editor/lib/sheet-tab'
import type { SheetTab } from '@shared/types'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Hint } from '@/components/ui/tooltip'
import { CoverIcon, DownloadIcon, EyeIcon, FolderOpenIcon, ImageIcon, RestoreIcon, TrashIcon } from '@/shared/ui/icons'
import { HelpButton, HelpTip } from '@/shared/ui/help-tip'
import { FadeText } from '@/shared/ui/fade-text'
import { useCoverActions } from './cover-actions'
import { hidePill, movePill } from '@/shared/ui/pill-group'
import { TagTable, extraRows, type TagRow } from './TagTable'
import { InfoPane } from './info-pane'
import { ToolbarActions } from './toolbar-actions'
import { getLocale, tr, useI18n } from '@/shared/i18n'
import type { Pack } from '@shared/i18n'


const TAB_SHORTCUT: Record<SheetTab, ShortcutId> = {
  main: 'tabMain',
  detail: 'tabInfo',
  file: 'tabFile'
}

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

function TrackCover() {
  const { pack } = useI18n()
  const { cover, disabled, canRemove, replace, remove, download } = useCoverActions()
  const [view, setView] = useState(false)
  return (
    <div className="form-row cover-row">
      <span className="form-label">{pack.cover}</span>
      <div className="cover-value">
        <button type="button" className="cover-thumb-btn" aria-label={pack.viewCover} disabled={!cover} onClick={() => setView(true)}>
          {cover ? <img alt="" src={coverSrc(cover.mime, cover.dataBase64)} /> : <CoverIcon />}
        </button>
        <div
          className="pill-group cover-actions"
          role="group"
          aria-label={pack.cover}
          onPointerOver={(event) => movePill(event.currentTarget, event.target)}
          onPointerLeave={(event) => hidePill(event.currentTarget)}
          onFocus={(event) => { if (event.target.matches(':focus-visible')) movePill(event.currentTarget, event.target) }}
          onBlur={(event) => hidePill(event.currentTarget)}
        >
          <Hint label={pack.viewCover}>
            <button type="button" className="cover-action" aria-label={pack.viewCover} disabled={!cover} onClick={() => setView(true)}>
              <EyeIcon />
            </button>
          </Hint>
          <Hint label={pack.replaceCover}>
            <button type="button" className="cover-action" aria-label={pack.replaceCover} disabled={disabled} onClick={() => void replace()}>
              <ImageIcon />
            </button>
          </Hint>
          <Hint label={pack.saveCover}>
            <button type="button" className="cover-action" aria-label={pack.saveCover} disabled={disabled || !cover} onClick={() => { if (cover) void download(cover) }}>
              <DownloadIcon />
            </button>
          </Hint>
          <Hint label={pack.removeCover}>
            <button type="button" className="cover-action" aria-label={pack.removeCover} disabled={disabled || !canRemove} onClick={remove}>
              <TrashIcon />
            </button>
          </Hint>
        </div>
      </div>
      <Dialog open={view} onOpenChange={setView}>
        <DialogContent className="cover-dialog" data-no-track-nav="">
          <DialogTitle className="sr-only">{pack.cover}</DialogTitle>
          <DialogDescription className="sr-only">{pack.viewCover}</DialogDescription>
          {cover ? (
            <div className="cover-preview">
              <img alt="" src={coverSrc(cover.mime, cover.dataBase64)} />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function MetadataForm() {
  const { pack } = useI18n()
  const picked = useEditor(selectionTracks)
  const applyAll = useEditor((state) => state.applyAll)
  const applyValues = useEditor((state) => state.applyValues)
  const history = useEditor((state) => state.history)
  const saving = useEditor((state) => state.saving)
  const setField = useEditor((state) => state.setField)
  const applyCover = useEditor((state) => state.applyCover)
  const fileMask = useEditor((state) => state.fileMask)
  const fileDir = useEditor((state) => state.fileDir)
  const fileAll = useEditor((state) => state.fileAll)
  const setFileMask = useEditor((state) => state.setFileMask)
  const setFileDir = useEditor((state) => state.setFileDir)
  const setApplyScope = useEditor((state) => state.setApplyScope)
  const pickFileDir = useEditor((state) => state.pickFileDir)
  const maskRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useSheetTab()
  const everywhere = fileAll && applyCover && APPLY_FIELDS.every((field) => applyAll[field])

  useEffect(() => {
    const onSheet = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : null
      if (detail === 'next' || detail === 'prev') {
        setTab((current) => {
          const index = SHEET_TABS.indexOf(current)
          const dir = detail === 'prev' ? -1 : 1
          return SHEET_TABS[(index + dir + SHEET_TABS.length) % SHEET_TABS.length]
        })
        return
      }
      if (detail === 'main' || detail === 'detail' || detail === 'file') setTab(detail)
    }
    window.addEventListener('mte-sheet-tab', onSheet)
    return () => window.removeEventListener('mte-sheet-tab', onSheet)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"][data-state="open"]')) return
      const jump = SHEET_TABS.find((id) => shortcutMatches(TAB_SHORTCUT[id], event))
      if (jump) {
        event.preventDefault()
        event.stopPropagation()
        setTab(jump)
        return
      }
      const next = shortcutMatches('nextTab', event)
      const prev = shortcutMatches('prevTab', event)
      if (!next && !prev) return
      event.preventDefault()
      event.stopPropagation()
      setTab((current) => {
        const index = SHEET_TABS.indexOf(current)
        const dir = prev ? -1 : 1
        return SHEET_TABS[(index + dir + SHEET_TABS.length) % SHEET_TABS.length]
      })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // стабильная ссылка: InfoPane мемоизируется по ней
  const editable = useMemo(() => picked.filter((track) => !track.error), [picked])
  const disabled = saving || editable.length === 0

  const textField = (field: TagField) => {
    const apply = (APPLY_FIELDS as readonly string[]).includes(field)
      ? applyAll[field as (typeof APPLY_FIELDS)[number]]
      : false
    if (apply) return { mixed: false, value: String(applyValues[field] ?? '') }
    const view = uniformField(
      editable.map((track) => String(track.draft[field] ?? '')),
      (left, right) => left === right
    )
    return { mixed: view.mixed, value: view.value ?? '' }
  }

  const numberField = (field: 'year' | 'trackNumber' | 'trackTotal' | 'discNumber' | 'discTotal') => {
    if (field === 'year' && applyAll.year) return { mixed: false, value: applyValues.year }
    const view = uniformField(
      editable.map((track) => track.draft[field]),
      sameValue
    )
    return { mixed: view.mixed, value: view.mixed ? null : view.value }
  }

  // Варианты для выпадающих списков считаются лениво: только для того поля, чей список открыли,
  // и по текущему массиву треков из стора. Раньше useMemo пересчитывал все поля по всем трекам
  // на каждый символ (правка меняет объект трека, и инкрементальный кэш не срабатывал).
  // Подписки на tracks у формы больше нет — она не перерисовывается из-за чужих правок списка.
  const optionCache = useRef(new Map<HistoryField, { tracks: TrackVm[]; list: { value: string; count: number }[] }>())
  const optionGetters = useMemo(() => {
    const getters = {} as Record<HistoryField, () => { value: string; count: number }[]>
    for (const field of HISTORY_FIELDS) {
      getters[field] = () => {
        const all = useEditor.getState().tracks
        const hit = optionCache.current.get(field)
        if (hit && hit.tracks === all) return hit.list
        const bag = new Map<string, number>()
        for (const track of all) {
          if (track.error) continue
          const value = String(track.draft[field] ?? '').trim()
          if (value) bag.set(value, (bag.get(value) ?? 0) + 1)
        }
        // один Collator на проход: localeCompare(…, locale) на каждое сравнение многократно дороже
        const collator = new Intl.Collator(getLocale())
        const list = [...bag.entries()].sort((left, right) => collator.compare(left[0], right[0])).map(([value, count]) => ({ value, count }))
        optionCache.current.set(field, { tracks: all, list })
        return list
      }
    }
    return getters
  }, [])

  if (picked.length > 0 && !editable.length) {
    return (
      <section className="stage-empty">
        <p>{picked[0]?.error ? tr(picked[0].error) : pack.readFail}</p>
      </section>
    )
  }

  const text = (field: TagField, label: string, kind: 'text' | 'long' = 'text'): TagRow => ({ kind, field, label, ...textField(field) })
  const combo = (field: HistoryField, label: string): TagRow => ({ kind: 'text', field, label, ...textField(field), getOptions: optionGetters[field], history: history[field] ?? [] })
  const rows: TagRow[] = [
    text('title', pack.fieldTitle),
    combo('artist', pack.fieldArtist),
    combo('genre', pack.fieldGenre),
    { kind: 'index', field: 'trackNumber', total: 'trackTotal', label: pack.fieldTrackNo, left: numberField('trackNumber'), right: numberField('trackTotal') },
    combo('album', pack.fieldAlbum),
    combo('albumArtist', pack.fieldAlbumArtist),
    { kind: 'number', field: 'year', label: pack.fieldYear, ...numberField('year') },
    { kind: 'index', field: 'discNumber', total: 'discTotal', label: pack.fieldDiscNo, left: numberField('discNumber'), right: numberField('discTotal') },
    text('comment', pack.comment, 'long'),
    text('lyrics', pack.infoLyrics, 'long'),
    ...extraRows(textField)
  ]
  const formats = [...new Set(editable.map((track) => track.format))]

  const putToken = (token: string) => {
    const field = maskRef.current
    const start = field?.selectionStart ?? fileMask.length
    const end = field?.selectionEnd ?? start
    const next = `${fileMask.slice(0, start)}${token}${fileMask.slice(end)}`
    setFileMask(next)
    const caret = start + token.length
    requestAnimationFrame(() => {
      field?.focus()
      field?.setSelectionRange(caret, caret)
    })
  }

  return (
    <section className="stage">
      <Tabs value={tab} onValueChange={(value) => {
        if ((SHEET_TABS as readonly string[]).includes(value)) setTab(value as SheetTab)
      }} className="sheet">
      <SheetTabs
        ids={SHEET_TABS}
        labels={{ main: pack.tabMain, detail: pack.tabInfo, file: pack.tabFile }}
        active={tab}
        onSelect={setTab}
        label={pack.tabs}
        moreLabel={pack.more}
      />
      <TabsContent value="main" className="groups main-pane">
        <TagTable cover={<TrackCover />} rows={rows} formats={formats} disabled={disabled} onChange={setField} />
      </TabsContent>
      <TabsContent value="detail" className="groups info-scroll">
        <InfoPane tracks={editable} />
      </TabsContent>
      <TabsContent value="file" className="groups file-pane">
        <ToolbarActions actions={[]} />
        <section>
          <div className="group-head">
            <span className="group-title">
              <span>{pack.forAllFiles}</span>
              <HelpTip hint={pack.forAllFilesHint} />
            </span>
          </div>
          <div className="export-scope">
            <span id="apply-everywhere">{pack.applyEverywhere}</span>
            <button
              type="button"
              role="switch"
              className={everywhere ? 'st-switch on' : 'st-switch'}
              aria-checked={everywhere}
              aria-labelledby="apply-everywhere"
              disabled={disabled}
              onClick={() => setApplyScope(!everywhere)}
            >
              <span />
            </button>
          </div>
        </section>
        <section>
          <div className="group-head">
            <span className="group-title">
              <span>{pack.fileName}</span>
              <HoverCard.Root openDelay={200} closeDelay={160}>
                <HoverCard.Trigger asChild>
                  <HelpButton aria-label={pack.fileNameHelp} />
                </HoverCard.Trigger>
                <HoverCard.Portal>
                  <HoverCard.Content className="file-help" side="bottom" align="start" sideOffset={6} data-no-track-nav="">
                    <p>{pack.fileNameBody}</p>
                    <div className="file-tokens">
                      {NAME_TOKENS.map((item) => (
                        <button key={item.token} type="button" className="mask-token" disabled={disabled} onClick={() => putToken(item.token)}>
                          <span>{tokenLabel(pack, item.token)}</span>
                          <b>{item.token}</b>
                        </button>
                      ))}
                    </div>
                  </HoverCard.Content>
                </HoverCard.Portal>
              </HoverCard.Root>
            </span>
          </div>
          <div className="group-card">
            <div className="form-row">
              <label className="form-label" htmlFor="file-mask">{pack.mask}</label>
              <div className="fld">
                <input
                  ref={maskRef}
                  id="file-mask"
                  value={fileMask}
                  disabled={disabled}
                  placeholder={pack.keepName}
                  spellCheck={false}
                  onChange={(event) => setFileMask(event.target.value)}
                />
              </div>
            </div>
          </div>
        </section>
        <section>
          <div className="group-head">
            <span className="group-title">
              <span>{pack.folder}</span>
              <HelpTip hint={pack.folderHint} />
            </span>
          </div>
          <div className="group-card">
            <div className="form-row file-folder-row">
              <span className="form-label">{pack.where}</span>
              <Hint className="file-path-tip" label={fileDir || pack.beside}>
                <span className="file-path">
                  <FadeText>{fileDir || pack.beside}</FadeText>
                </span>
              </Hint>
              <div className="file-actions">
                <Hint label={pack.pickFolder} align="end">
                  <button type="button" className="icon-btn" aria-label={pack.pickFolder} disabled={saving} onClick={() => void pickFileDir()}>
                    <FolderOpenIcon />
                  </button>
                </Hint>
                <Hint label={pack.resetFolder} align="end">
                  <button type="button" className="icon-btn" aria-label={pack.resetFolder} disabled={saving || !fileDir} onClick={() => setFileDir('')}>
                    <RestoreIcon />
                  </button>
                </Hint>
              </div>
            </div>
          </div>
        </section>
      </TabsContent>
      </Tabs>
    </section>
  )
}
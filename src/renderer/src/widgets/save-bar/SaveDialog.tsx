// Окно «Записать теги»: список файлов с изменениями, меню файла и запуск записи.
import { fill } from '@shared/i18n'
import { Input } from '@/components/ui/input'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useEditor, dirtyFolders } from '@/features/editor/model/store'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Hint } from '@/components/ui/tooltip'
import { snapPx } from '@/shared/lib/snap'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { fileHeight, fileRange, offsetsOf, readSaveMetrics } from './save-layout'
import { saveItems, type SaveItem } from './save-tree'
import { editedPaths, spreadEdits } from '@/features/editor/model/scope'
import { recentKey } from '@/features/editor/lib/recent-folders'
import { StickyFolders, type StickyHandle } from '@/widgets/track-sidebar/StickyFolders'
import { indentOf, ROW, STICKY_SHARE } from '@/widgets/track-sidebar/list-model'
import { FadeText } from '@/shared/ui/fade-text'
import { guideStyle } from '@/widgets/track-sidebar/TrackRow'
import { ArrowRightIcon, CheckIcon, ChevronRightIcon, CloseIcon, CopyIcon, FolderOutIcon, MoreIcon, RestoreIcon, SearchIcon, TrashIcon, ReloadIcon, ViewListIcon, ViewTreeIcon } from '@/shared/ui/icons'
import { fileWord, intlLocale, useI18n } from '@/shared/i18n'
import { Marked, SaveLine } from './SaveDiff'
import { cancelPendingSave, setPendingSave, usePendingSave } from './save-state'

// Список превью виртуальный (как в сайдбаре): в DOM только файлы у видимой части плюс запас.
const SAVE_OVERSCAN_PX = 240

const SAVE_VIEW_GUESS = 560

// Окно «Записать теги в N файлов»: превью изменений с поиском. Поиск только фильтрует показ,
// записываются ВСЕ файлы из preview.
// Вид списка в окне записи запоминается отдельно от боковой панели.
const VIEW_KEY = 'save.view'

type SaveView = 'tree' | 'list'

function readView(): SaveView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tree'
  } catch {
    return 'tree'
  }
}

// Пара кнопок строки (файла или папки): отменить изменения и убрать из записи.
function SaveActions({ revertLabel, skipLabel, canRevert, disabled, onRevert, onSkip }: {
  revertLabel: string
  skipLabel: string
  canRevert: boolean
  disabled: boolean
  onRevert: () => void
  onSkip: () => void
}) {
  return (
    <>
      <Hint label={revertLabel} side="top" align="end" pass>
        <button type="button" className="icon-btn save-act" aria-label={revertLabel} disabled={disabled || !canRevert} onClick={onRevert}>
          <RestoreIcon />
        </button>
      </Hint>
      <Hint label={skipLabel} side="top" align="end" pass>
        <button type="button" className="icon-btn save-act x-round" aria-label={skipLabel} disabled={disabled} onClick={onSkip}>
          <CloseIcon />
        </button>
      </Hint>
    </>
  )
}

// Меню «…» у файла в окне подтверждения: перейти к нему, показать в папке или скопировать путь.
function SaveFileMenu({ path, disabled }: { path: string; disabled: boolean }) {
  const { pack } = useI18n()
  const select = useEditor((state) => state.select)
  const revealFile = useEditor((state) => state.revealFile)
  const notify = useEditor((state) => state.notify)
  const dismissSave = useEditor((state) => state.dismissSave)
  const copyPath = async () => {
    try {
      await window.musicTagEditor?.copyText(path)
      notify({ kind: 'ok', text: 'Путь скопирован' })
    } catch {
      notify({ kind: 'err', text: 'Не удалось скопировать путь' })
    }
  }
  return (
    <DropdownMenu>
      <Hint label={pack.saveFileMenu} side="top" align="end" pass>
        <DropdownMenuTrigger asChild>
          <button type="button" className="icon-btn save-act" aria-label={pack.saveFileMenu} disabled={disabled}>
            <MoreIcon />
          </button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" aria-label={pack.saveFileMenu}>
        <DropdownMenuItem
          onSelect={() => {
            // Фокус на файле: список слева сам прокручивается к нему. Окно закрывается, чтобы файл был виден.
            select(path, 'single')
            dismissSave()
          }}
        >
          <ArrowRightIcon />
          {pack.saveGoTo}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void revealFile(path)}>
          <FolderOutIcon />
          {pack.revealFile}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copyPath()}>
          <CopyIcon />
          {pack.copyPath}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Строка папки: разметка и стили те же, что в боковой панели.
function SaveFolder({ item, first, disabled, canRevert, onToggle, onRevert, onSkip }: {
  item: Extract<SaveItem<unknown>, { kind: 'folder' }>
  first: '' | undefined
  disabled: boolean
  canRevert: boolean
  onToggle: () => void
  onRevert: () => void
  onSkip: () => void
}) {
  const { pack } = useI18n()
  return (
    <div className="folder-row save-folder" data-first={first} style={{ ...guideStyle(item.depth, -1), paddingLeft: indentOf(item.depth) }}>
      <button type="button" className="folder-toggle" aria-expanded={item.open} onClick={onToggle}>
        <span className="folder-lead">
          <ChevronRightIcon className="folder-chev" />
        </span>
        <FadeText className="folder-name">{item.name}</FadeText>
      </button>
      <span className="save-file-count">{item.paths.length}</span>
      <div className="save-actions">
        <SaveActions revertLabel={pack.saveRevertFolder} skipLabel={pack.saveSkipFolder} canRevert={canRevert} disabled={disabled} onRevert={onRevert} onSkip={onSkip} />
      </div>
    </div>
  )
}

function SaveDialog() {
  const { pack } = useI18n()
  const preview = useEditor((state) => state.savePreview)
  const saving = useEditor((state) => state.saving)
  const previewProgress = useEditor((state) => state.savePreviewProgress)
  const expected = useEditor((state) => state.saveTotal)
  const confirmSave = useEditor((state) => state.confirmSave)
  const dismissSave = useEditor((state) => state.dismissSave)
  const [query, setQuery] = useState('')
  // Число файлов известно с самого начала: заголовок не «дрожит», пока список досчитывается.
  const count = expected ?? preview?.length ?? 0
  const needle = query.trim().toLowerCase()
  const pending = usePendingSave()
  // Превью может считаться и без useStartSave (Ctrl+S, меню): тогда признак — прогресс расчёта в сторе.
  const previewing = previewProgress !== null
  const loading = !preview && (pending || previewing)
  const shown = useMemo(
    () =>
      !preview || !needle
        ? preview
        : preview.filter((file) => file.name.toLowerCase().includes(needle) || file.lines.some((line) => line.toLowerCase().includes(needle))),
    [preview, needle]
  )
  const total = shown?.length ?? 0
  const [view, setView] = useState<SaveView>(readView)
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set())
  const changeView = (next: SaveView) => {
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      /* хранилище недоступно: вид живёт до перезапуска */
    }
  }
  const folders = useEditor((state) => state.folders)
  const excludeFromSave = useEditor((state) => state.excludeFromSave)
  const revertFromSave = useEditor((state) => state.revertFromSave)
  const spread = useEditor((state) => state.saveSpread)
  const tracks = useEditor((state) => state.tracks)
  const revertable = useMemo(() => {
    // Пока превью досчитывается пачками, не пересчитываем правки всех файлов на каждую пачку.
    if (!preview || previewing) return new Set<string>()
    const state = useEditor.getState()
    return editedPaths(spread ? { ...state, ...spreadEdits(state) } : state, preview.map((file) => file.path))
  }, [preview, previewing, spread, tracks])
  const items = useMemo(
    () =>
      saveItems(
        shown ?? [],
        // При поиске папки раскрыты: найденное не прячется.
        view === 'tree' ? { folders, closed: needle ? new Set<string>() : closed, key: recentKey, workspace: pack.workspace, locale: intlLocale() } : null
      ),
    [shown, view, folders, closed, needle, pack]
  )
  const toggle = (dir: string) =>
    setClosed((current) => {
      const next = new Set(current)
      if (!next.delete(dir)) next.add(dir)
      return next
    })
  const skip = (paths: readonly string[]) => paths.forEach(excludeFromSave)
  const metrics = useMemo(() => readSaveMetrics(), [])
  const layout = useMemo(
    () => offsetsOf(items.map((item) => (item.kind === 'folder' ? ROW : fileHeight(item.file.lines.length, metrics)))),
    [items, metrics]
  )
  // Положение прокрутки округляется до строки: окно меняется не чаще, чем нужно.
  const [scroll, setScroll] = useState({ row: 0, view: SAVE_VIEW_GUESS })
  const range = useMemo(
    () => fileRange(layout, scroll.row * metrics.row, scroll.view, SAVE_OVERSCAN_PX),
    [layout, scroll, metrics.row]
  )
  const scrollRef = useRef<{ current: HTMLDivElement | null } | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef<StickyHandle>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  // Окно обновляется синхронно, в том же кадре, что и прокрутка (flushSync): иначе при рывке (перетаскивание ползунка)
  // один кадр показывает пустое место, пока окно не доехало. В окне десятки узлов, перерисовка дешёвая.
  const onScroll = useCallback(
    (event: { currentTarget: HTMLDivElement }) => {
      const el = event.currentTarget
      const row = Math.floor(el.scrollTop / metrics.row)
      const view = el.clientHeight || SAVE_VIEW_GUESS
      flushSync(() => {
        setScroll((current) => (current.row === row && current.view === view ? current : { row, view }))
      })
      stickyRef.current?.update()
    },
    [metrics.row]
  )
  // Высота холста и сдвиг окна задаются через CSSOM (inline-стили в разметке запрещены CSP), как в сайдбаре.
  useLayoutEffect(() => {
    if (canvasRef.current) canvasRef.current.style.height = `${layout[layout.length - 1] ?? 0}px`
  }, [layout])
  useLayoutEffect(() => {
    if (windowRef.current) windowRef.current.style.transform = `translateY(${snapPx(layout[range.start] ?? 0)}px)`
  }, [layout, range.start])
  // Новый поиск или новое превью — список с начала.
  useLayoutEffect(() => {
    scrollRef.current?.current?.scrollTo({ top: 0 })
    setScroll((current) => (current.row === 0 ? current : { ...current, row: 0 }))
  }, [needle, view, preview === null])
  const searchLabel = pack.searchFiles
  // autoFocus не срабатывает на отключённой кнопке: после расчёта списка фокус ставится вручную, чтобы работал Enter.
  const writeRef = useRef<HTMLButtonElement>(null)
  const ready = Boolean(preview) && !loading && !previewing
  useEffect(() => {
    if (ready) writeRef.current?.focus()
  }, [ready])
  const foundLabel = fill(pack.filesFound, total, count)

  useEffect(() => {
    if (preview) return
    setQuery('')
    setClosed(new Set())
  }, [preview])

  return (
    <Dialog
      open={Boolean(preview) || pending || previewing}
      onOpenChange={(open) => {
        if (open || saving) return
        if (preview) {
          dismissSave()
          return
        }
        cancelPendingSave()
        setPendingSave(false)
        dismissSave()
      }}
    >
      <DialogContent className="ask-dialog save-dialog" size="xl" closeLabel={pack.close} showCloseButton={!saving} data-no-track-nav="">
        <DialogHeader>
          <DialogTitle>
            {loading && expected === null ? pack.writeTags : pack.askSaveTitle(count, fileWord(count, pack))}
            {/* Место под спиннер занято всегда: заголовок не сдвигается, когда он появляется и исчезает. */}
            <span className="save-title-spin">
              {previewing ? <span className="list-spinner" role="status" aria-label={pack.refreshing} /> : null}
            </span>
          </DialogTitle>
          <DialogDescription>{loading && expected === null ? '\u00A0' : pack.askSaveBody}</DialogDescription>
        </DialogHeader>
        <DialogBody className="save-body">
          <div className="save-tools">
            <div className="save-search">
              <SearchIcon aria-hidden="true" />
              <Input variant="bare"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchLabel}
                aria-label={searchLabel}
                spellCheck={false}
                autoComplete="off"
                disabled={loading}
              />
              {needle ? (
                <Hint label={foundLabel} align="end" pass>
                  <span className="save-search-count" aria-live="polite">
                    {shown?.length ?? 0}/{count}
                  </span>
                </Hint>
              ) : null}
            </div>
            <div className="view-switch" role="group" aria-label={pack.viewMode} data-view={view}>
              <Hint label={pack.viewList} pass>
                <button type="button" className="view-opt" aria-label={pack.viewList} aria-pressed={view === 'list'} onClick={() => changeView('list')}>
                  <ViewListIcon />
                </button>
              </Hint>
              <Hint label={pack.viewTree} pass>
                <button type="button" className="view-opt" aria-label={pack.viewTree} aria-pressed={view === 'tree'} onClick={() => changeView('tree')}>
                  <ViewTreeIcon />
                </button>
              </Hint>
            </div>
          </div>
          <div className="save-list">
            <AxisScroll className="save-scroll" watch={`${count}:${needle}:${loading}:${view}:${items.length}`} extent={layout[layout.length - 1] ?? 0} shade>
              {(ref) => {
                scrollRef.current = ref
                return (
                <div ref={ref} className="save-preview" onScroll={onScroll} aria-busy={loading || previewing || undefined}>
                  {loading ? <div className="save-loading fill" role="status"><span className="cmd-spinner" aria-hidden="true" /></div> : null}
                  {needle && shown?.length === 0 ? <p className="save-empty">{pack.nothingFound}</p> : null}
                  <StickyFolders
                    ref={stickyRef}
                    rows={items}
                    offsets={layout}
                    scroll={() => scrollRef.current?.current?.scrollTop ?? 0}
                    head={() => 0}
                    limit={() => Math.max(1, Math.floor((scrollRef.current?.current?.clientHeight ?? SAVE_VIEW_GUESS) / ROW / STICKY_SHARE))}
                    render={(item, level, index) =>
                      item.kind !== 'folder' ? null : (
                        <SaveFolder item={item} first={undefined} disabled={saving} canRevert={item.paths.some((path) => revertable.has(path))}
                          onToggle={() => {
                            // Прикреплённая папка: список встаёт на её место, иначе после сворачивания она ушла бы из вида.
                            scrollRef.current?.current?.scrollTo({ top: Math.max(0, layout[index]! - level * ROW) })
                            toggle(item.dir)
                          }}
                          onRevert={() => revertFromSave(item.paths)} onSkip={() => skip(item.paths)} />
                      )
                    }
                  />
                  <div ref={canvasRef} className="save-canvas">
                    <div ref={windowRef} className="save-window">
                      {items.slice(range.start, range.end).map((item, index) => {
                        const first = range.start + index === 0 ? '' : undefined
                        if (item.kind === 'folder') return (
                          <SaveFolder key={item.id} item={item} first={first} disabled={saving} canRevert={item.paths.some((path) => revertable.has(path))}
                            onToggle={() => toggle(item.dir)} onRevert={() => revertFromSave(item.paths)} onSkip={() => skip(item.paths)} />
                        )
                        const { file } = item
                        return (
                          <section key={file.path} className="save-file" data-first={first} style={view === 'tree' ? { ...guideStyle(item.depth, -1), paddingLeft: `calc(${indentOf(item.depth)} + 32px)` } : undefined} aria-label={file.name}>
                            <div className="save-file-head">
                              <Hint label={<span>{file.name}</span>} side="top" align="start" pass>
                                <b>
                                  <FadeText>
                                    <Marked text={file.name} needle={needle} />
                                  </FadeText>
                                </b>
                              </Hint>
                              <span className="save-file-count">{file.lines.length}</span>
                              <div className="save-actions">
                                <SaveActions revertLabel={pack.saveRevert} skipLabel={pack.saveSkip} canRevert={revertable.has(file.path)} disabled={saving}
                                  onRevert={() => revertFromSave([file.path])} onSkip={() => excludeFromSave(file.path)} />
                                <SaveFileMenu path={file.path} disabled={saving} />
                              </div>
                            </div>
                            <ul>
                              {file.lines.map((line, lineIndex) => (
                                <SaveLine key={`${lineIndex}-${line}`} line={line} needle={needle} />
                              ))}
                            </ul>
                          </section>
                        )
                      })}
                    </div>
                  </div>
                </div>
                )
              }}
            </AxisScroll>
          </div>
        </DialogBody>
        <DialogFooter>
          <button type="button" className="btn" onClick={dismissSave} disabled={saving}>
            <span>{pack.cancel}</span>
          </button>
          <button ref={writeRef} type="button" className="btn primary" onClick={confirmSave} disabled={saving || loading || previewing} aria-busy={saving || undefined} autoFocus>
            <CheckIcon aria-hidden="true" />
            <span>{saving ? pack.saving : pack.write}</span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function SaveDialogs() {
  const { pack } = useI18n()
  const resetAsk = useEditor((state) => state.resetAsk)
  const closeAsk = useEditor((state) => state.closeAsk)
  const closeForUpdate = useEditor((state) => state.closeForUpdate)
  const clearAsk = useEditor((state) => state.clearAsk)
  const confirmReset = useEditor((state) => state.confirmReset)
  const resetSome = useEditor((state) => state.resetOnly !== null)
  const dismissReset = useEditor((state) => state.dismissReset)
  const confirmClose = useEditor((state) => state.confirmClose)
  const dismissClose = useEditor((state) => state.dismissClose)
  const reloadAsk = useEditor((state) => state.reloadAsk)
  const confirmReload = useEditor((state) => state.confirmReload)
  const dismissReload = useEditor((state) => state.dismissReload)
  const confirmClear = useEditor((state) => state.confirmClear)
  const dismissClear = useEditor((state) => state.dismissClear)
  const removeAsk = useEditor((state) => state.removeAsk)
  const confirmRemove = useEditor((state) => state.confirmRemove)
  const dismissRemove = useEditor((state) => state.dismissRemove)
  const clearDirty = useEditor((state) => state.clearAsk && dirtyFolders(state).size > 0)
  const [skipClearAsk, setSkipClearAsk] = useState(false)
  const closeFolderAsk = useEditor((state) => state.closeFolderAsk)
  const confirmCloseFolder = useEditor((state) => state.confirmCloseFolder)
  const dismissCloseFolder = useEditor((state) => state.dismissCloseFolder)
  return (
    <>
      <Dialog open={closeFolderAsk !== null} onOpenChange={(open) => { if (!open) dismissCloseFolder() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askFolderTitle}</DialogTitle>
            <DialogDescription>{pack.askFolderBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissCloseFolder} autoFocus>
              <span>{pack.cancel}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmCloseFolder}>
              <CloseIcon aria-hidden="true" />
              <span>{pack.closeFolder}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removeAsk !== null} onOpenChange={(open) => { if (!open) dismissRemove() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askRemoveTitle}</DialogTitle>
            <DialogDescription>{pack.askRemoveBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissRemove} autoFocus>
              <span>{pack.cancel}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmRemove}>
              <TrashIcon aria-hidden="true" />
              <span>{pack.askRemoveConfirm}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={resetAsk} onOpenChange={(open) => { if (!open) dismissReset() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{resetSome ? pack.askResetSomeTitle : pack.askResetTitle}</DialogTitle>
            <DialogDescription>{pack.askResetBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissReset}>
              <span>{pack.keepChanges}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmReset} autoFocus>
              <RestoreIcon aria-hidden="true" />
              <span>{resetSome ? pack.reset : pack.undoAll}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={clearAsk}
        onOpenChange={(open) => {
          if (open) return
          setSkipClearAsk(false)
          dismissClear()
        }}
      >
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askClearTitle}</DialogTitle>
            <DialogDescription>{clearDirty ? pack.askClearDirtyBody : pack.askClearBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {!clearDirty && (
              <label className="ask-skip">
                <input type="checkbox" checked={skipClearAsk} onChange={(event) => setSkipClearAsk(event.target.checked)} />
                <span>{pack.askClearSkip}</span>
              </label>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSkipClearAsk(false)
                dismissClear()
              }}
            >
              <span>{pack.cancel}</span>
            </button>
            <button
              type="button"
              className="btn danger"
              autoFocus
              onClick={() => {
                confirmClear(skipClearAsk)
                setSkipClearAsk(false)
              }}
            >
              <TrashIcon aria-hidden="true" />
              <span>{pack.clear}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={closeAsk} onOpenChange={(open) => { if (!open) dismissClose() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{closeForUpdate ? pack.askUpdateTitle : pack.askCloseTitle}</DialogTitle>
            <DialogDescription>{pack.askCloseBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissClose} autoFocus>
              <span>{pack.stay}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmClose}>
              <CloseIcon aria-hidden="true" />
              <span>{closeForUpdate ? pack.updateInstall : pack.close}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={reloadAsk} onOpenChange={(open) => { if (!open) dismissReload() }}>
        <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="">
          <DialogHeader>
            <DialogTitle>{pack.askReloadTitle}</DialogTitle>
            <DialogDescription>{pack.askReloadBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="btn" onClick={dismissReload} autoFocus>
              <span>{pack.stay}</span>
            </button>
            <button type="button" className="btn danger" onClick={confirmReload}>
              <ReloadIcon aria-hidden="true" />
              <span>{pack.askReloadConfirm}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SaveDialog />
    </>
  )
}

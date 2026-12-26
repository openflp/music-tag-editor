import { useEffect, useRef, useState } from 'react'
import { coverFromFile, languagePackFromFile, plainTextFromFile, takeDrop, textDropField, type DropMode, type TextDropField } from '@/features/editor/lib/drop'
import { isFolderDrop } from '@/features/editor/lib/recent-folders'
import { useEditorBindings, settingsOpen } from '@/features/editor/lib/use-bindings'
import { useEditor, rememberOpened } from '@/features/editor/model/store'
import { isLocked } from '@/features/editor/model/helpers'
import { MetadataForm } from '@/widgets/metadata-form/MetadataForm'
import { Player } from '@/widgets/player/Player'
import { TrackHeader, SaveDialogs, WriteOverlay } from '@/widgets/save-bar/SaveBar'
import { Toaster } from '@/components/ui/toast'
import { useWriteErrorsToast } from '@/widgets/save-bar/WriteErrorsToast'
import { useFolderWatch } from '@/features/editor/lib/use-folder-watch'
import { TrackSidebar } from '@/widgets/track-sidebar/TrackSidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useQuickPick } from '@/widgets/chrome/quick-pick'
import { CommandPalette, DragOverlay, EmptyStage, SidebarResizer, TitleBar } from '@/widgets/chrome/Chrome'
import { EditMenu } from '@/widgets/chrome/edit-menu'
import {
  readPlayerOpen,
  readSidebarOpen,
  readSidebarWidth,
  writePlayerOpen,
  writeSidebarOpen,
  writeSidebarWidth
} from '@/widgets/chrome/sidebar-layout'
import { loadAppSettings } from '@/features/settings/app-settings'
import { shortcutMatches, syncShortcuts } from '@/features/settings/prefs'
import { getPack, saveLanguagePack, setLocale, syncLocale } from '@/shared/i18n'
import { openNewPicker } from '@/widgets/chrome/new-picker'

// Сообщения об ошибках при перетаскивании файлов в окно. Текст задан по-русски как ключ: notify() переводит его
// через словарь в @/shared/i18n (dropNoTrack, errCoverImage, errText, pathFail, errFormat).
const MSG = {
  pickTrack: 'Сначала выберите трек',
  badCover: 'Обложка должна быть изображением',
  badText: 'Некорректный текст',
  noPath: 'Не удалось получить путь к файлу',
  badFormat: 'Формат файла не поддерживается'
} as const

/**
 * Определяет по данным перетаскивания, является ли оно файловым, а также режим сброса:
 * «library» (добавление в библиотеку), «cover» (обложка), «pack» (языковой пакет .json), «comment» или «lyrics»
 * (текстовый файл в поле открытой вкладки).
 * Режим выбирается по MIME-типам всех перетаскиваемых файлов; count — число файлов.
 */
function dropInfo(data: DataTransfer | null, y: number): { files: boolean; mode: DropMode; count: number } {
  if (!data) return { files: false, mode: 'library', count: 0 }
  const types = Array.from(data.types)
  const files = !types.length || types.includes('Files')
  const items = Array.from(data.items ?? []).filter((item) => item.kind === 'file')
  const mime = items.map((item) => item.type)
  let mode: DropMode = 'library'
  if (mime.length && mime.every((type) => type.startsWith('image/'))) mode = 'cover'
  else if (mime.length && mime.every((type) => type === 'application/json')) mode = 'pack'
  else if (mime.length && mime.every((type) => type === 'text/plain')) mode = textDropField(y, window.innerHeight)
  return { files, mode, count: items.length }
}

// Переход из стартового окна в редактор: стартовое окно гаснет (HERO_OUT_MS), затем редактор выезжает.
const HERO_OUT_MS = 170
const EDITOR_IN_MS = 520

type StagePhase = 'empty' | 'leaving' | 'editor'

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Корневой компонент приложения: заголовок окна, боковая панель, редактор, плеер,
 * диалоги и командная палитра. Здесь же обрабатывается перетаскивание файлов в окно.
 */
export function App() {
  useFolderWatch()
  useWriteErrorsToast()
  useEditorBindings()
  const loading = useEditor((state) => state.loading)
  const hasTracks = useEditor((state) => state.tracks.length > 0)
  const openRecentFolder = useEditor((state) => state.openRecentFolder)
  const [dropMode, setDropMode] = useState<DropMode | null>(null)
  const [dropCount, setDropCount] = useState(0)
  const [palette, setPalette] = useState(false)
  // openQuickPick() можно вызвать откуда угодно: палитра откроется сама.
  const quickPick = useQuickPick()
  useEffect(() => {
    if (quickPick) setPalette(true)
  }, [quickPick])
  const [sidebar, setSidebar] = useState(readSidebarWidth)
  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen)
  const [playerOpen, setPlayerOpen] = useState(readPlayerOpen)
  const [phase, setPhase] = useState<StagePhase>(hasTracks ? 'editor' : 'empty')
  const [opening, setOpening] = useState(false)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const stageTimers = useRef<number[]>([])

  // Плавный переход «стартовое окно → редактор». Обратно (список очищен) стартовое окно просто появляется.
  useEffect(() => {
    const clear = () => {
      stageTimers.current.forEach((timer) => window.clearTimeout(timer))
      stageTimers.current = []
    }
    if (!hasTracks) {
      clear()
      setPhase('empty')
      setOpening(false)
      return
    }
    if (phaseRef.current !== 'empty') return
    if (prefersReducedMotion()) {
      setPhase('editor')
      return
    }
    clear()
    setPhase('leaving')
    stageTimers.current = [
      window.setTimeout(() => {
        setPhase('editor')
        setOpening(true)
      }, HERO_OUT_MS),
      window.setTimeout(() => setOpening(false), HERO_OUT_MS + EDITOR_IN_MS)
    ]
  }, [hasTracks])

  useEffect(
    () => () => {
      stageTimers.current.forEach((timer) => window.clearTimeout(timer))
    },
    []
  )

  // Первичная инициализация: локаль, сочетания клавиш и настройки приложения.
  useEffect(() => {
    syncLocale()
    syncShortcuts()
    void loadAppSettings()
  }, [])

  // Сохранение состояния интерфейса (боковая панель, плеер, ширина панели).
  useEffect(() => {
    writeSidebarOpen(sidebarOpen)
  }, [sidebarOpen])

  useEffect(() => {
    writePlayerOpen(playerOpen)
  }, [playerOpen])


  useEffect(() => {
    writeSidebarWidth(sidebar)
  }, [sidebar])

  // Команда воспроизведения автоматически открывает плеер.
  const playCommand = useEditor((state) => state.playCommand)
  useEffect(() => {
    if (playCommand?.type === 'play') setPlayerOpen(true)
  }, [playCommand])

  // Глобальные сочетания клавиш: командная палитра и «Новое».
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // под настройками палитра и «Новое» не открываются: их команды меняют список
      if (settingsOpen() && (shortcutMatches('palette', event) || shortcutMatches('new', event))) {
        event.preventDefault()
        return
      }
      if (shortcutMatches('palette', event)) {
        event.preventDefault()
        setPalette((open) => !open)
        return
      }
      // «Новое»: выбор файлов или папки в командной палитре.
      if (shortcutMatches('new', event)) {
        event.preventDefault()
        if (!event.repeat) openNewPicker(getPack())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Команды нативного меню (macOS), изменяющие локальное состояние App.
  useEffect(() => {
    const onCommand = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : null
      if (detail === 'palette') setPalette((open) => !open)
      if (detail === 'toggleSidebar') setSidebarOpen((open) => !open)
      if (detail === 'togglePlayer') setPlayerOpen((open) => !open)
    }
    window.addEventListener('mte-command', onCommand)
    return () => window.removeEventListener('mte-command', onCommand)
  }, [])

  // Системные кнопки окна лежат поверх оверлея перетаскивания: на время его показа прячем их.
  const dragging = dropMode !== null
  useEffect(() => {
    window.musicTagEditor?.setWindowButtonsHidden(dragging)
  }, [dragging])

  // Обработка перетаскивания: оверлей, сброс файлов и вывод собственных треков в ОС.
  useEffect(() => {
    const hide = () => {
      setDropMode(null)
      setDropCount(0)
    }
    // Перетаскивание собственных треков за пределы окна выполняет ОС (startDrag), при этом событие
    // dragend в рендерер не поступает. Поэтому такое перетаскивание помечается флагом: оверлей не
    // отображается, а событие drop не обрабатывается.
    let selfDrag = false
    const clearSelf = () => {
      selfDrag = false
    }
    const onStart = (event: DragEvent) => {
      const target = event.target
      const row = target instanceof Element ? target.closest('.track-row') : null
      if (!(row instanceof HTMLElement)) return
      // выделение текста мышью в поле имени не должно уносить файл
      if (row.querySelector('.rename-input')) {
        event.preventDefault()
        return
      }
      const path = row.dataset.path
      if (!path) return
      event.preventDefault()
      const state = useEditor.getState()
      const group = state.selected.includes(path) ? state.listOrder.filter((item) => state.selected.includes(item)) : []
      window.musicTagEditor?.dragFiles(group.length ? group : [path])
      selfDrag = true
      hide()
    }
    const onDragOver = (event: DragEvent) => {
      if (selfDrag) return
      // во время записи перетаскивание не принимается и зона сброса не показывается
      if (isLocked(useEditor.getState())) {
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
        hide()
        return
      }
      const info = dropInfo(event.dataTransfer, event.clientY)
      // Перетаскивание не является файловым (текст в поле ввода, выделение в нём и т. п.):
      // обработка остаётся за браузером.
      if (!info.files) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
      setDropMode((prev) => (prev === info.mode ? prev : info.mode))
      setDropCount((prev) => (prev === info.count ? prev : info.count))
    }
    const onLeave = (event: DragEvent) => {
      // При выходе за границу окна у dragleave relatedTarget === null
      // (этот признак надёжнее сравнения координат).
      if (event.relatedTarget !== null) return
      selfDrag = false
      hide()
    }
    const onDrop = (event: DragEvent) => {
      if (selfDrag) {
        event.preventDefault()
        selfDrag = false
        hide()
        return
      }
      const files = event.dataTransfer?.files
      if (!files?.length) {
        hide()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      // половину окна учитываем только для одних текстовых файлов: при смешанном сбросе зон на экране нет
      const { mode } = dropInfo(event.dataTransfer, event.clientY)
      hide()
      if (isLocked(useEditor.getState())) {
        hide()
        return
      }
      // Папки узнаём по самой системе, а не по имени: «Vol.1» и «Dr. Dre» тоже папки (аудит P5).
      // Читать items можно только синхронно, внутри обработчика.
      const folders = new Set<string>()
      for (const item of Array.from(event.dataTransfer?.items ?? [])) {
        const entry = item.webkitGetAsEntry?.()
        if (entry?.isDirectory) folders.add(entry.name)
      }
      void handleDrop(files, mode === 'lyrics' ? 'lyrics' : 'comment', folders)
    }
    const handleDrop = async (files: FileList, field: TextDropField, directories: ReadonlySet<string>) => {
      const dropped = takeDrop(files, directories)
      const notify = (text: string) => useEditor.getState().notify({ kind: 'err', text })
      const hasOpenTrack = () => {
        const state = useEditor.getState()
        return state.tracks.some((track) => state.selected.includes(track.path) && !track.error)
      }
      // Сначала добавляются файлы библиотеки, чтобы обложка или комментарий, перенесённые вместе с треками,
      // применялись к только что добавленному выделению.
      const before = useEditor.getState().tracks.length
      if (dropped.library.length) {
        const folders = dropped.library.filter((item) => isFolderDrop(item))
        await useEditor.getState().addPaths(dropped.library)
        rememberOpened(folders)
      }
      const gained = useEditor.getState().tracks.slice(before).filter((track) => !track.error).map((track) => track.path)
      const gainedOk = gained.length > 0
      // То же, что кнопка «Загрузить пакет» в настройках: сохранить пакет и сразу выбрать его язык.
      const packFile = dropped.packs[0]
      if (packFile) {
        try {
          const saved = saveLanguagePack(await languagePackFromFile(packFile))
          setLocale(`pack:${saved.id}`)
        } catch {
          notify(getPack().settingsPackBad)
        }
      }
      const image = dropped.images[0]
      const text = dropped.texts[0]
      if (image || text) {
        // P35: картинка или текст, брошенные вместе с треками, идут добавленным, а не прежнему выделению
        if (gainedOk) useEditor.setState({ selected: gained, anchor: gained[0], focus: gained[0] })
        if (!hasOpenTrack()) notify(MSG.pickTrack)
        else {
          if (image) {
            try {
              useEditor.getState().setCover(await coverFromFile(image))
            } catch (error: unknown) {
              notify(error instanceof Error ? error.message : MSG.badCover)
            }
          }
          if (text) {
            try {
              useEditor.getState().setField(field, await plainTextFromFile(text, field))
            } catch (error: unknown) {
              notify(error instanceof Error ? error.message : MSG.badText)
            }
          }
        }
      }
      if (!dropped.library.length && !dropped.images.length && !dropped.texts.length && !dropped.packs.length) {
        if (dropped.missedPath) notify(MSG.noPath)
        else if (dropped.missedKind) notify(MSG.badFormat)
      } else if (gainedOk && dropped.missedKind) notify(MSG.badFormat)
      else if (gainedOk && dropped.missedPath) notify(MSG.noPath)
    }
    document.addEventListener('dragstart', onStart, true)
    document.addEventListener('dragend', hide)
    document.addEventListener('dragover', onDragOver)
    document.addEventListener('dragleave', onLeave)
    document.addEventListener('drop', onDrop)
    // После нативного перетаскивания страница не получает mousemove до его завершения,
    // поэтому первое движение мыши сбрасывает флаг собственного перетаскивания.
    document.addEventListener('mousemove', clearSelf, true)
    window.addEventListener('blur', hide)
    return () => {
      document.removeEventListener('dragstart', onStart, true)
      document.removeEventListener('dragend', hide)
      document.removeEventListener('dragover', onDragOver)
      document.removeEventListener('dragleave', onLeave)
      document.removeEventListener('drop', onDrop)
      document.removeEventListener('mousemove', clearSelf, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  return (
    <TooltipProvider delayDuration={300}>
      <div className={dropMode ? 'shell over' : 'shell'}>
        <TitleBar
          onPalette={() => setPalette(true)}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          playerOpen={playerOpen}
          onTogglePlayer={() => setPlayerOpen((open) => !open)}
        />
        <div className={sidebarOpen ? 'workspace' : 'workspace sidebar-closed'}>
          <TrackSidebar loading={loading} collapsed={!sidebarOpen} onPalette={() => setPalette(true)} />
          <SidebarResizer width={sidebar} onWidth={setSidebar} onOpenChange={setSidebarOpen} collapsed={!sidebarOpen} />
          <div className={`${playerOpen ? 'editor player-on' : 'editor'}${opening ? ' is-opening' : ''}`}>
            {phase === 'editor' ? (
              <>
                <TrackHeader />
                <MetadataForm />
              </>
            ) : (
              <EmptyStage
                leaving={phase === 'leaving'}
                onOpenRecent={(path) => void openRecentFolder(path)}
              />
            )}
            <Player hidden={!playerOpen} />
            <SaveDialogs />
            <Toaster />
          </div>
        </div>
        <DragOverlay mode={dropMode} count={dropCount} />
        <WriteOverlay />
        <EditMenu />
        <CommandPalette open={palette} onClose={() => setPalette(false)} />
      </div>
    </TooltipProvider>
  )
}
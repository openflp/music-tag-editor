import { dirname, join, parse, relative, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { copyFile, readFile, stat, writeFile } from 'node:fs/promises'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, screen, session, shell, utilityProcess, type UtilityProcess } from 'electron'
import { packFor, type LocaleId } from '@shared/i18n'
import { parseLanguagePack } from '@shared/language-pack'
import { IPC, MAX_COVER_BYTES, MAX_FILES_CAP, MAX_FILES_UNLIMITED, REPOSITORY_URL, type AppSettings, type CoverArt, type HistoryMap, type MenuCommand, type NativeShortcuts, type TrackSnapshot, type WriteJob, type WriteResult, type WriteState } from '@shared/types'
import { readStoredRhythm } from '../services/rhythm'
import { WINDOW_COLORS, TITLEBAR_OVERLAY_HEIGHT, WINDOW_MIN_HEIGHT, WINDOW_MIN_WIDTH } from '@shared/titlebar'
import { installMediaProtocol, registerMediaScheme } from './media'
import { attachTitlebar } from './titlebar'
import { copyFileList, copyPlainText } from '../services/clipboard'
import { readTracks } from '../services/library'
import { createEfficiency, supportsEfficiency } from '../services/efficiency'
import { readAppSettings, readBounds, readFileLimit, readHistory, pushHistory, writeAppSettings, writeBounds } from '../services/settings'
import { restoreWindow } from '../services/window-state'
import { createQueue, runWriteSession, WriterNotStarted } from '../services/write-session'
import { coverKey, readCoverOnly, readTrack, writeTrack } from '../services/tag-io'
import { runJobs } from '../services/run-jobs'
import { createFolderWatch } from '../services/watch'
import { renameEntry } from '../services/rename'
import { createWriteControl, type WriteControl } from '../services/write-control'
import { saveFolderCovers } from '../services/export-files'
import { exportZip } from '../services/zip-export'
import { buildCsv, buildM3u, buildTxt } from '@shared/export-lists'
import { fetchVersions } from '../services/updates'
import { createAutoUpdate, supportsAutoUpdate } from '../services/auto-update'
import { createLog } from '../services/log'
import { cacheDirs, pendingUpdateDir, removeDir, totalSize } from '../services/cache'
import electronUpdater from 'electron-updater'
import { assertAccelerator, assertAppSettings, assertAudioFilePath, assertCloseConfirm, assertCoverInput, assertDirectoryPath, assertDragFiles, assertLinkUrl, assertListExport, assertPathList, assertReleaseTag, assertReleasesUrl, assertRepositoryUrl, assertStringPath, assertTextExport, assertWriteJob, assertWriteJobs, extensionForMime, isAudioPath, isImagePath, issueReportUrl, mimeFromImagePath } from '../services/validate'

const here = dirname(fileURLToPath(import.meta.url))

const log = createLog(join(app.getPath('logs'), 'main.log'), app.getPath('home'))
// всё, что службы пишут в консоль об ошибках, попадает и в файл
for (const level of ['warn', 'error'] as const) {
  const print = console[level].bind(console)
  console[level] = (...parts: unknown[]) => {
    print(...parts)
    log[level](...parts)
  }
}
process.on('uncaughtExceptionMonitor', (error) => log.error('Uncaught', error))

const DRAG_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

const DRAG_COVER_SIDE = 64

let fallbackDragImage: Electron.NativeImage | null = null

// Запасная иконка (у трека нет обложки или её не удалось прочитать): иконка приложения, затем DRAG_PNG.
function fallbackDragIcon(): Electron.NativeImage {
  if (fallbackDragImage && !fallbackDragImage.isEmpty()) return fallbackDragImage
  const file = resolveAppIcon('icon.png')
  const fromApp = file ? nativeImage.createFromPath(file) : nativeImage.createEmpty()
  const base = fromApp.isEmpty() ? nativeImage.createFromBuffer(DRAG_PNG) : fromApp
  const icon = base.resize({ width: 48, height: 48 })
  if (icon.isEmpty()) throw new Error('Пустая иконка перетаскивания')
  fallbackDragImage = icon
  return icon
}

// Иконка под курсором — обложка перетаскиваемого трека (из файла), с сохранением пропорций.
// nativeImage читает только PNG и JPEG: для остальных форматов и треков без обложки берётся запасная иконка.
function dragIcon(filePath: string): Electron.NativeImage {
  try {
    const cover = readCoverOnly(filePath)
    if (cover && cover.dataBase64) {
      const image = nativeImage.createFromBuffer(Buffer.from(cover.dataBase64, 'base64'))
      if (!image.isEmpty()) {
        const { width, height } = image.getSize()
        const scale = DRAG_COVER_SIDE / Math.max(width, height)
        const icon = image.resize({
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale))
        })
        if (!icon.isEmpty()) return icon
      }
    }
  } catch (error) {
    console.error('drag cover failed', error)
  }
  return fallbackDragIcon()
}

function resolveAppIcon(file: string): string | undefined {
  const candidates = [
    join(here, '../../src/renderer/public', file),
    join(app.getAppPath(), 'out/renderer', file)
  ]
  return candidates.find((candidate) => existsSync(candidate))
}
let win: BrowserWindow | null = null
let crashDialog = false
// Язык без выбора пользователя: файл установщика, иначе английский. Дальше его задаёт renderer через IPC.setLocale.
function readInstallerLocale(): LocaleId | null {
  if (!app.isPackaged) return null
  try {
    const value = readFileSync(join(dirname(process.execPath), 'install-locale.txt'), 'utf8').trim()
    return value === 'ru' || value === 'en' ? value : null
  } catch {
    return null
  }
}

const installerLocale = readInstallerLocale()
let locale: LocaleId = installerLocale ?? 'en'
let allowClose = false
let quitting = false // идёт выход из приложения (Cmd+Q / app.quit)
let pendingQuit = false // закрытие окна прервано подтверждением; после него надо дойти до выхода
let installRequested = false // окно закрывают ради установки обновления
let hardwareLive = true
let lowMemoryLive = false

try {
  const startup = readAppSettings()
  hardwareLive = startup.hardwareAcceleration
  lowMemoryLive = startup.lowMemory
} catch (error) {
  console.error(error)
}
if (!hardwareLive) app.disableHardwareAcceleration()
if (lowMemoryLive) {
  // Режим экономии памяти. Переключатели Chromium читаются при запуске, поэтому смена настройки требует перезапуска.
  // Звуковой сервис живёт внутри основного процесса (минус отдельный процесс), V8 чаще собирает мусор в молодом поколении.
  app.commandLine.appendSwitch('disable-features', 'AudioServiceOutOfProcess,SpareRendererForSitePerProcess')
  app.commandLine.appendSwitch('js-flags', '--max-semi-space-size=1 --max-lazy')
}

// Пути из командной строки: пункты «Открыть с помощью» и «Открыть папку» в Проводнике.
// Принимаются только существующие папки и аудиофайлы поддерживаемых форматов (та же проверка, что у IPC).
function launchPathsFrom(argv: string[], cwd: string): string[] {
  const args = process.defaultApp ? argv.slice(2) : argv.slice(1)
  const found: string[] = []
  for (const arg of args) {
    if (!arg || arg.startsWith('-') || arg.includes('\0')) continue
    const full = resolve(cwd, arg)
    try {
      const info = statSync(full)
      if (info.isDirectory() || (info.isFile() && isAudioPath(full))) found.push(full)
    } catch {
      continue
    }
    if (found.length >= MAX_FILES_CAP) break
  }
  return found
}

let launchPaths: string[] = launchPathsFrom(process.argv, process.cwd())

// Renderer сообщает о готовности первым вызовом IPC.launchPaths; до этого и во время перезагрузки пути копятся.
let rendererReady = false

function deliverPaths(paths: string[]): void {
  if (paths.length === 0) return
  if (!win || !rendererReady || win.webContents.isLoading()) {
    launchPaths = [...launchPaths, ...paths]
    return
  }
  win.webContents.send(IPC.openPaths, paths)
}

// Повышенный токен (запуск от администратора) не получает перетаскивание из обычного Проводника.
// fltmc завершается успешно только с правами администратора. Результат запоминается на сессию.
let elevated: Promise<boolean> | null = null

function detectElevated(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false)
  elevated ??= new Promise((done) => {
    execFile('fltmc', { windowsHide: true, timeout: 4000 }, (error) => done(!error))
  })
  return elevated
}

let windowMaximized = false

function rememberBounds(): void {
  if (!win || !readAppSettings().restoreBounds) return
  // getNormalBounds: размер и место до разворачивания (и до сворачивания), а не «на весь экран»
  const bounds = win.getNormalBounds()
  // у свёрнутого окна isMaximized() даёт false, поэтому берём состояние, в котором его свернули
  const maximized = win.isMinimized() ? windowMaximized : win.isMaximized()
  writeBounds({ ...bounds, maximized })
}

let windowButtonsHidden = false

function windowColors() {
  return nativeTheme.shouldUseDarkColors ? WINDOW_COLORS.dark : WINDOW_COLORS.light
}

// Фон кнопок прозрачный: сквозь него видна страница. Пока тащат файлы, значки сливаются с фоном.
function overlayColors() {
  const colors = windowColors()
  return { color: '#00000000', symbolColor: windowButtonsHidden ? colors.content : colors.symbol }
}

// Фон окна и значки системных кнопок под текущую тему. Фон кнопок прозрачный: сквозь него видна страница.
function paintWindow(): void {
  if (!win || win.isDestroyed()) return
  win.setBackgroundColor(windowColors().panel)
  if (process.platform !== 'win32') return
  win.setTitleBarOverlay(overlayColors())
}

nativeTheme.on('updated', paintWindow)

// Масштаб меняет только содержимое и высоту системных кнопок. Размер окна и его минимум остаются прежними.
function applyScale(scale: number): void {
  if (!win || win.isDestroyed()) return
  const zoom = scale / 100
  win.webContents.setZoomFactor(zoom)
  if (process.platform === 'darwin') win.setWindowButtonPosition({ x: 14, y: Math.round((TITLEBAR_OVERLAY_HEIGHT * zoom - 12) / 2) })
  paintWindow()
}

function applyLiveSettings(settings: AppSettings): void {
  try {
    app.setLoginItemSettings({ openAtLogin: false })
  } catch (error) {
    console.error(error)
  }
  session.defaultSession.setSpellCheckerEnabled(false)
  if (!win) return
  nativeTheme.themeSource = settings.theme
  if (Math.abs(win.webContents.getZoomFactor() - settings.uiScale / 100) > 0.001) applyScale(settings.uiScale)
  win.setAlwaysOnTop(settings.alwaysOnTop)
  win.webContents.setBackgroundThrottling(settings.backgroundThrottling)
  updateEfficiency()
}

const setEfficiency = createEfficiency(() => app.getAppMetrics())

function updateEfficiency(): void {
  if (!supportsEfficiency() || !win || win.isDestroyed()) return
  const idle = (win.isMinimized() || !win.isVisible()) && !win.webContents.isCurrentlyAudible()
  setEfficiency(idle && readAppSettings().efficiencyMode)
}

function lockPageZoom(contents: Electron.WebContents): void {
  // Масштаб задаётся только настройкой: щипок и Ctrl+колесо его не меняют. Клавиши обрабатывает окно и пишет в настройку.
  const reset = () => {
    const zoom = readAppSettings().uiScale / 100
    if (contents.isDestroyed() || contents.getZoomFactor() === zoom) return
    contents.setZoomFactor(zoom)
  }
  reset()
  void contents.setVisualZoomLevelLimits(1, 1).catch(() => undefined)
  contents.on('zoom-changed', reset)
}

function L() {
  return packFor(locale)
}

let accelerators: NativeShortcuts = {
  open: 'CmdOrCtrl+O',
  folder: 'CmdOrCtrl+Shift+O',
  openFile: 'CmdOrCtrl+Enter',
  formatBadges: 'CmdOrCtrl+Shift+F',
  save: 'CmdOrCtrl+S',
  undo: 'CmdOrCtrl+Z',
  redo: 'CmdOrCtrl+Y',
  reveal: 'CmdOrCtrl+Shift+E',
  undoAll: 'CmdOrCtrl+Alt+Z',
  copyPath: 'CmdOrCtrl+Shift+C',
  fileBack: process.platform === 'darwin' ? '' : 'Alt+Left',
  fileForward: process.platform === 'darwin' ? '' : 'Alt+Right'
}

function sendMenu(command: MenuCommand): void {
  win?.webContents.send(IPC.menu, command)
}

function macTemplate(text: ReturnType<typeof L>): Electron.MenuItemConstructorOptions[] {
  const sep: Electron.MenuItemConstructorOptions = { type: 'separator' }
  // Шорткаты, которых main не знает (палитра, настройки...), живут в renderer: здесь только подписи.
  const cmd = (label: string, command: MenuCommand, accelerator?: string): Electron.MenuItemConstructorOptions => ({
    label,
    accelerator: accelerator || undefined,
    click: () => sendMenu(command)
  })
  return [
    { role: 'appMenu' },
    {
      label: text.file,
      submenu: [
        cmd(text.openFiles, 'open', accelerators.open),
        cmd(text.openFolder, 'folder', accelerators.folder),
        sep,
        cmd(text.writeTags, 'save', accelerators.save),
        cmd(text.refresh, 'refresh'),
        sep,
        cmd(text.revealFile, 'reveal', accelerators.reveal),
        cmd(text.openFile, 'openFile', accelerators.openFile),
        sep,
        cmd(text.removeOne, 'remove'),
        cmd(text.clearList, 'clear'),
        sep,
        { role: 'close' }
      ]
    },
    {
      label: text.edit,
      submenu: [
        cmd(text.undo, 'undo', accelerators.undo),
        cmd(text.redo, 'redo', accelerators.redo),
        cmd(text.undoAll, 'undoAll', accelerators.undoAll),
        sep,
        cmd(text.copyPath, 'copyPath', accelerators.copyPath),
        sep,
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: text.view,
      submenu: [
        cmd(text.searchCommands, 'palette'),
        cmd(text.settings, 'settings'),
        sep,
        // TODO: подпись «показать/скрыть» зависит от состояния renderer — нужен отдельный IPC
        cmd(text.showList, 'toggleSidebar'),
        cmd(text.showPlayer, 'togglePlayer'),
        cmd(text.settingsFormatBadges, 'formatBadges', accelerators.formatBadges),
        cmd(text.play, 'play'),
        sep,
        cmd(text.prevFile, 'prev'),
        cmd(text.nextFile, 'next'),
        cmd(text.fileBack, 'fileBack', accelerators.fileBack),
        cmd(text.fileForward, 'fileForward', accelerators.fileForward),
        sep,
        {
          label: text.sections,
          submenu: [
            cmd(text.tabMain, 'tab:main'),
            cmd(text.tabInfo, 'tab:detail'),
            cmd(text.tabFile, 'tab:file')
          ]
        },
        sep,
        { role: 'togglefullscreen' },
        { label: text.zoomIn, click: () => sendMenu('zoomIn') },
        { label: text.zoomOut, click: () => sendMenu('zoomOut') },
        { label: text.zoomReset, click: () => sendMenu('zoomReset') },
        sep,
        cmd(text.nativeReload, 'reload'),
        { role: 'toggleDevTools', label: text.nativeDevtools }
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        cmd(text.settingsShortcuts, 'helpShortcuts'),
        cmd(text.about, 'about'),
        { label: text.github, click: () => void shell.openExternal(REPOSITORY_URL) },
        { label: text.crashReport, click: () => void shell.openExternal(issueReportUrl('', text.crashTitle)) }
      ]
    }
  ]
}

function buildMenu(): void {
  const text = L()
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate(macTemplate(text)))
    return
  }
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: text.file,
      submenu: [
        { label: text.nativeOpen, accelerator: accelerators.open || undefined, click: () => sendMenu('open') },
        { label: text.openFolder, accelerator: accelerators.folder || undefined, click: () => sendMenu('folder') },
        { label: text.openFile, accelerator: accelerators.openFile || undefined, click: () => sendMenu('openFile') },
        { label: text.revealFile, accelerator: accelerators.reveal || undefined, click: () => sendMenu('reveal') },
        { label: text.settingsFormatBadges, accelerator: accelerators.formatBadges || undefined, click: () => sendMenu('formatBadges') },
        { label: text.play, click: () => sendMenu('play') },
        { type: 'separator' },
        { label: text.writeTags, accelerator: accelerators.save || undefined, click: () => sendMenu('save') },
        { type: 'separator' },
        { label: text.nativeUndo, accelerator: accelerators.undo || undefined, click: () => sendMenu('undo') },
        { label: text.nativeRedo, accelerator: accelerators.redo || undefined, click: () => sendMenu('redo') },
        { label: text.undoAll, accelerator: accelerators.undoAll || undefined, click: () => sendMenu('undoAll') },
        { label: text.copyPath, accelerator: accelerators.copyPath || undefined, click: () => sendMenu('copyPath') },
        { label: text.nativePrev, click: () => sendMenu('prev') },
        { label: text.nativeNext, click: () => sendMenu('next') },
        { label: text.fileBack, accelerator: accelerators.fileBack || undefined, click: () => sendMenu('fileBack') },
        { label: text.fileForward, accelerator: accelerators.fileForward || undefined, click: () => sendMenu('fileForward') },
        { type: 'separator' },
        { label: text.nativeQuit, click: () => sendMenu('quit') }
      ]
    },
    {
      label: text.view,
      submenu: [
        { label: text.nativeReload, click: () => sendMenu('reload') },
        { role: 'toggleDevTools', label: text.nativeDevtools }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function installCsp(): void {
  const dev = Boolean(process.env.ELECTRON_RENDERER_URL)
  // В dev Vite вставляет inline-преамбулу React Refresh. В сборке воркеры
  // могут подниматься через blob, а стили дописываются в <style>.
  const policy = dev
    ? "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://github.com https://*.githubusercontent.com; font-src 'self' data:; media-src media: data:; connect-src 'self' media: ws: http://localhost:*"
    : "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob: https://github.com https://*.githubusercontent.com; font-src 'self' data:; media-src media: data:; connect-src 'self' media:; object-src 'none'; base-uri 'self'; frame-src 'none'"
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [policy]
      }
    })
  })
}

// Без окна процесс бесполезен и держит блокировку второго экземпляра: показываем причину и выходим.
function failStartup(error: unknown): void {
  console.error('Window failed', error)
  dialog.showErrorBox('Music Tag Editor', error instanceof Error ? (error.stack ?? error.message) : String(error))
  win?.destroy()
  app.exit(1)
}

function openWindow(): void {
  createWindow().catch(failStartup)
}

async function createWindow(): Promise<void> {
  allowClose = false
  const appSettings = readAppSettings()
  const saved = appSettings.restoreBounds ? readBounds() : undefined
  const primary = screen.getPrimaryDisplay()
  const areas = [primary, ...screen.getAllDisplays().filter((display) => display.id !== primary.id)].map((display) => display.workArea)
  const restored = restoreWindow(saved, areas, { defaultWidth: 1120, defaultHeight: 700, minWidth: WINDOW_MIN_WIDTH, minHeight: WINDOW_MIN_HEIGHT })
  windowMaximized = restored.maximized
  nativeTheme.themeSource = appSettings.theme
  const windowIcon = resolveAppIcon(process.platform === 'win32' ? 'icon.ico' : 'icon.png')
  if (process.platform === 'darwin') {
    const dockIcon = resolveAppIcon('icon.png')
    if (dockIcon) app.dock?.setIcon(dockIcon)
  }
  win = new BrowserWindow({
    icon: windowIcon,
    width: restored.width,
    height: restored.height,
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    x: restored.x,
    y: restored.y,
    show: false,
    backgroundColor: windowColors().panel,
    // macOS: frame:false убирает светофор, поэтому там frame:true + скрытый заголовок
    frame: process.platform === 'darwin',
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: Math.round((TITLEBAR_OVERLAY_HEIGHT - 12) / 2) } } : {}),
    titleBarOverlay:
      process.platform === 'win32'
        ? {
            // прозрачный фон: кнопки окна рисует ОС поверх страницы, и непрозрачный цвет не затемняется оверлеем диалога
            color: '#00000000',
            symbolColor: windowColors().symbol,
            height: TITLEBAR_OVERLAY_HEIGHT
          }
        : false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: appSettings.backgroundThrottling,
      additionalArguments: installerLocale ? [`--mte-locale=${installerLocale}`] : [],
      spellcheck: false,
      zoomFactor: appSettings.uiScale / 100
    }
  })
  win.setAlwaysOnTop(appSettings.alwaysOnTop)
  lockPageZoom(win.webContents)
  // Chromium помнит масштаб по адресу страницы, поэтому после каждой загрузки ставим свой.
  win.webContents.on('did-finish-load', () => applyScale(readAppSettings().uiScale))
  win.on('maximize', () => {
    windowMaximized = true
  })
  win.on('unmaximize', () => {
    windowMaximized = false
  })
  try {
    await attachTitlebar(win, overlayColors)
    applyScale(appSettings.uiScale)
  } catch (error) {
    console.error('Titlebar failed', error)
  }
  // Разворачиваем прямо перед показом: maximize() сам показывает окно, и до отрисовки оно было бы пустым.
  win.once('ready-to-show', () => {
    if (restored.maximized) win?.maximize()
    win?.show()
  })
  const announceFullScreen = (on: boolean) => {
    if (win && !win.isDestroyed()) win.webContents.send(IPC.fullScreenChanged, on)
  }
  win.on('enter-full-screen', () => announceFullScreen(true))
  win.on('leave-full-screen', () => announceFullScreen(false))
  win.on('minimize', updateEfficiency)
  win.on('restore', updateEfficiency)
  win.on('show', updateEfficiency)
  win.on('hide', updateEfficiency)
  win.webContents.on('audio-state-changed', updateEfficiency)
  win.on('closed', () => {
    win = null
  })
  win.on('close', (event) => {
    if (!win) return
    const pageReady = !win.webContents.isLoading() && !win.webContents.isCrashed()
    if (allowClose) {
      rememberBounds()
      return
    }
    event.preventDefault()
    if (!pageReady) {
      // спросить некого, но начатая запись должна закончиться
      const exiting = quitting
      quitting = false
      dropPausedWrites()
      void writes.idle().then(() => {
        allowClose = true
        if (exiting) app.quit()
        else win?.close()
      })
      return
    }
    pendingQuit = quitting
    quitting = false
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    win.webContents.send(IPC.closeQuery, installRequested)
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('did-start-loading', () => {
    rendererReady = false
    // вопрос о закрытии пропал вместе со страницей
    installRequested = false
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('render-process-gone', (_event, details) => {
    if (!win || details.reason === 'clean-exit') return
    // продолжить паузу будет некому: иначе очередь записи зависнет
    dropPausedWrites()
    if (crashDialog) return
    crashDialog = true
    const text = L()
    const body = `${details.reason}\nexit ${details.exitCode}`
    void dialog
      .showMessageBox(win, {
        type: 'error',
        title: text.crashTitle,
        message: text.crashTitle,
        detail: `${text.crashLead}\n\n${body}`,
        buttons: [text.crashReload, text.crashReport],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      .then(async (result) => {
        if (result.response === 1) await shell.openExternal(issueReportUrl(body, text.crashTitle))
        if (!win?.isDestroyed()) win?.webContents.reload()
      })
      .finally(() => {
        crashDialog = false
      })
  })
  const loading = process.env.ELECTRON_RENDERER_URL ? win.loadURL(process.env.ELECTRON_RENDERER_URL) : win.loadFile(join(here, '../renderer/index.html'))
  loading.catch((error: { code?: string }) => {
    // ERR_ABORTED — загрузку прервала перезагрузка, это не сбой.
    if (error.code !== 'ERR_ABORTED') failStartup(error)
  })
}

const writes = createQueue()
const folderWatch = createFolderWatch((dir) => {
  if (win && !win.isDestroyed()) win.webContents.send(IPC.dirsChanged, dir)
})
/** Идущие и ждущие очереди записи тегов. */
const writeControls = new Set<WriteControl>()

const writeState = (value: unknown): WriteState => (value === 'pause' || value === 'stop' ? value : 'run')

/** Окно закрывают или перезагружают: продолжить паузу будет некому, остаток отменяется. */
function dropPausedWrites(): void {
  for (const control of writeControls) if (control.state() === 'pause') control.set('stop')
}

function writeWithUtility(jobs: WriteJob[], control: WriteControl): Promise<WriteResult[]> {
  let child: UtilityProcess
  try {
    child = utilityProcess.fork(join(here, 'writer.js'), [], { serviceName: 'tag-writer', stdio: 'pipe' })
  } catch (error) {
    return Promise.reject(new WriterNotStarted(error instanceof Error ? error.message : 'fork failed'))
  }
  return runWriteSession(child, jobs, ({ current, total, path }) => win?.webContents.send(IPC.progress, { current, total, path }), undefined, control)
}

async function writeAll(jobs: WriteJob[], control: WriteControl): Promise<WriteResult[]> {
  try {
    return await writeWithUtility(jobs, control)
  } catch (error) {
    if (!(error instanceof WriterNotStarted)) throw error
    console.error('Utility writer unavailable, writing in main', error)
    const results: WriteResult[] = []
    await runJobs(jobs, (event) => win?.webContents.send(IPC.progress, event), (result) => {
      results.push(result)
      if (!result.ok && result.code !== 'cancelled') {
        win?.webContents.send(IPC.progress, { current: results.length, total: jobs.length, path: result.path, failed: result })
      }
    }, undefined, () => control.gate())
    return results
  }
}

type ReaderRequest = { kind: 'read'; inputs: string[]; limit: number } | { kind: 'details'; paths: string[] } | { kind: 'covers'; paths: string[] }
type CoverItem = { path: string; cover: CoverArt | null }

/** Процесс чтения не запустился: только тогда безопасно читать в main. */
class ReaderNotStarted extends Error {}

class ReadCancelled extends Error {
  constructor() {
    super('cancelled')
    this.name = 'ReadCancelled'
  }
}

let readEpoch = 0
const readers = new Set<{ kind: ReaderRequest['kind']; cancel: () => void }>()

function cancelTagReads(): void {
  readEpoch += 1
  for (const reader of readers) {
    if (reader.kind === 'read') reader.cancel()
  }
}

// Читаем теги в отдельном процессе (как запись): taglib синхронный и на тысячах файлов
// иначе вешает main — а с ним окно и перетаскивание.
function readWithUtility(request: ReaderRequest, onBatch: (tracks: TrackSnapshot[]) => void, onCovers?: (items: CoverItem[]) => void, onTruncated?: () => void): Promise<void> {
  const workerPath = join(here, 'writer.js')
  return new Promise((resolve, reject) => {
    let child: UtilityProcess | undefined
    let settled = false
    let cancelled = false
    let ready = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (failure?: Error) => {
      // упавший на файле процесс нельзя подменять чтением в main: там тот же файл уронит всё приложение
      const error = failure && !ready && !(failure instanceof ReadCancelled) ? new ReaderNotStarted(failure.message) : failure
      if (settled) return
      settled = true
      readers.delete(entry)
      clearTimeout(timer)
      child?.kill()
      if (error) reject(error)
      else resolve()
    }
    const entry = {
      kind: request.kind,
      cancel: () => {
        cancelled = true
        finish(new ReadCancelled())
      }
    }
    // срок отсчитывается от последнего сообщения: долгое чтение большой библиотеки не обрывается
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => finish(new Error('Чтение заняло слишком много времени')), 10 * 60 * 1000)
    }
    try {
      child = utilityProcess.fork(workerPath, [], { serviceName: 'tag-reader', stdio: 'pipe' })
    } catch (error) {
      reject(new ReaderNotStarted(error instanceof Error ? error.message : 'Не удалось прочитать файлы'))
      return
    }
    readers.add(entry)
    arm()
    child.on('message', (message: { type?: string; tracks?: TrackSnapshot[]; items?: CoverItem[]; message?: string; truncated?: boolean }) => {
      if (cancelled || settled) return
      arm()
      if (message?.type === 'ready') ready = true
      else if (message?.type === 'batch' && Array.isArray(message.tracks)) onBatch(message.tracks)
      else if (message?.type === 'covers' && Array.isArray(message.items)) onCovers?.(message.items)
      else if (message?.type === 'done') {
        if (message.truncated) onTruncated?.()
        finish()
      }
      else if (message?.type === 'error') finish(new Error(message.message || 'Не удалось прочитать файлы'))
    })
    child.once('exit', () => {
      if (cancelled || settled) return
      finish(new Error('Процесс чтения остановился'))
    })
    child.postMessage(request)
  })
}

// id чтений, упёршихся в лимит файлов; renderer забирает признак после ответа readTags
const truncatedReads = new Set<string>()

async function readAll(inputs: string[], onBatch: (tracks: TrackSnapshot[]) => void, onTruncated: () => void, limit: number): Promise<void> {
  const epoch = readEpoch
  const cancelled = () => epoch !== readEpoch
  let started = false
  try {
    await readWithUtility({ kind: 'read', inputs, limit }, (tracks) => {
      if (cancelled()) return
      started = true
      onBatch(tracks)
    }, undefined, onTruncated)
  } catch (error) {
    if (cancelled() || error instanceof ReadCancelled) return
    // уже что-то отдали — повторять нельзя, иначе пойдут дубли
    if (started || !(error instanceof ReaderNotStarted)) throw error
    console.error('Utility reader unavailable, reading in main', error)
    await readTracks(inputs, (tracks) => {
      if (!cancelled()) onBatch(tracks)
    }, { lite: true, cancelled, limit, onTruncated })
  }
}

// до стольких файлов быстрее и проще прочитать прямо в main, чем поднимать процесс
const DETAILS_INLINE = 6
const COVERS_INLINE = 3

async function isSameFile(source: string, target: string): Promise<boolean> {
  if (resolve(source) === resolve(target)) return true
  try {
    const [left, right] = await Promise.all([stat(source), stat(target)])
    return left.dev === right.dev && left.ino === right.ino
  } catch {
    return false
  }
}

async function existingDirectory(payload: unknown): Promise<string> {
  const dir = assertDirectoryPath(payload)
  try {
    const info = await stat(dir)
    if (!info.isDirectory()) throw new Error('Папка не найдена')
  } catch (error) {
    if (error instanceof Error && error.message === 'Папка не найдена') throw error
    throw new Error('Папка не найдена')
  }
  return dir
}

async function existingAudioFile(payload: unknown): Promise<string> {
  const filePath = assertAudioFilePath(payload)
  try {
    const info = await stat(filePath)
    if (!info.isFile()) throw new Error('Файл не найден')
  } catch (error) {
    if (error instanceof Error && error.message === 'Файл не найден') throw error
    throw new Error('Файл не найден')
  }
  return filePath
}

function registerIpc(): void {
  ipcMain.handle(IPC.renamePath, async (_event, payload: unknown, name: unknown, kind: unknown) => {
    const from = assertStringPath(payload)
    const next = assertStringPath(name)
    // в очереди записи: переименование не должно попасть в середину записи тегов
    return writes.run(async () => {
      folderWatch.release(from)
      const result = await renameEntry(from, next, kind === 'folder' ? 'folder' : 'track')
      if (!result.ok) folderWatch.restore()
      return result
    })
  })

  ipcMain.handle(IPC.missingPaths, async (_event, payload: unknown) => {
    const paths = assertPathList(payload, MAX_FILES_CAP)
    const found = await Promise.all(paths.map((path) => stat(path).then(() => null, (error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? path : null))))
    return found.filter((path) => path !== null)
  })

  ipcMain.on(IPC.watchDirs, (_event, deep: unknown, shallow: unknown) => {
    folderWatch.set(assertPathList(deep, MAX_FILES_CAP), assertPathList(shallow, MAX_FILES_CAP))
  })

  ipcMain.handle(IPC.openFiles, async () => {
    const result = await dialog.showOpenDialog(win!, {
      title: L().dialogOpenFiles,
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: L().filterMusic, extensions: ['mp3', 'wav', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'aif', 'aiff', 'wma'] }]
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle(IPC.openFolder, async () => {
    const result = await dialog.showOpenDialog(win!, {
      title: L().dialogOpenFolder,
      properties: ['openDirectory']
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle(IPC.pickFolder, async () => {
    const result = await dialog.showOpenDialog(win!, {
      title: L().dialogDest,
      properties: ['openDirectory']
    })
    if (result.canceled) return null
    return result.filePaths[0] ?? null
  })

  // Кнопки окна рисует ОС поверх страницы, z-index их не перекрывает: пока виден оверлей перетаскивания, прячем их.
  ipcMain.on(IPC.windowButtonsHidden, (_event, hidden: unknown) => {
    if (!win || typeof hidden !== 'boolean') return
    if (process.platform === 'darwin') win.setWindowButtonVisibility(!hidden)
    windowButtonsHidden = hidden
    paintWindow()
  })
  ipcMain.on(IPC.cancelRead, () => {
    cancelTagReads()
  })

  ipcMain.handle(IPC.readTags, async (event, payload: unknown, options: unknown) => {
    // настройка «Максимум файлов» ограничивает список, а не число путей в запросе
    const inputs = assertPathList(payload, MAX_FILES_CAP)
    const opts = options && typeof options === 'object' ? (options as { stream?: unknown; id?: unknown; all?: unknown }) : {}
    // all: перечитываются файлы, уже стоящие в списке
    const limit = opts.all === true ? MAX_FILES_UNLIMITED : readFileLimit()
    const stream = opts.stream === true
    const streamId = typeof opts.id === 'string' && opts.id.length > 0 && opts.id.length <= 64 ? opts.id : ''
    const collected: TrackSnapshot[] = []
    await readAll(inputs, (tracks) => {
      // В потоковом режиме треки уходят только пачками, итоговый массив пуст: иначе после загрузки тысячи треков
      // копируются в ответ целиком, и main (а с ним окно и перетаскивание) на это время замирает.
      if (stream) {
        if (!event.sender.isDestroyed()) event.sender.send(IPC.trackBatch, tracks)
        return
      }
      for (const track of tracks) collected.push(track)
    }, () => {
      if (streamId) truncatedReads.add(streamId)
    }, limit)
    // Ответ invoke может прийти в окно раньше последних пачек (это разные каналы). Конец потока отправляется
    // тем же каналом, что и пачки, поэтому приходит строго после них: по нему renderer понимает, что дождался всех.
    if (stream && !event.sender.isDestroyed()) event.sender.send(IPC.trackEnd, streamId)
    return collected
  })

  ipcMain.handle(IPC.takeTruncated, (_event, id: unknown) => typeof id === 'string' && truncatedReads.delete(id))

  // полные обложки по требованию: для миниатюр видимых строк и для показа выбранного трека
  ipcMain.handle(IPC.readCovers, async (_event, payload: unknown): Promise<CoverItem[]> => {
    const paths = assertPathList(payload, MAX_FILES_CAP)
    if (paths.length <= COVERS_INLINE) return paths.map((path) => ({ path, cover: readCoverOnly(path) }))
    const collected: CoverItem[] = []
    try {
      await readWithUtility(
        { kind: 'covers', paths },
        () => undefined,
        (items) => {
          for (const item of items) collected.push(item)
        }
      )
    } catch (error) {
      if (collected.length || !(error instanceof ReaderNotStarted)) throw error
      console.error('Utility reader unavailable, reading covers in main', error)
      return paths.map((path) => ({ path, cover: readCoverOnly(path) }))
    }
    return collected
  })

  // полные сведения (facts, encoder, tagTypes…) — только для выбранных треков, по запросу
  ipcMain.handle(IPC.readDetails, async (_event, payload: unknown) => {
    const paths = assertPathList(payload, MAX_FILES_CAP)
    if (paths.length <= DETAILS_INLINE) return paths.map((filePath) => readTrack(filePath, false, 'none'))
    const collected: TrackSnapshot[] = []
    try {
      await readWithUtility({ kind: 'details', paths }, (tracks) => {
        for (const track of tracks) collected.push(track)
      })
    } catch (error) {
      if (collected.length || !(error instanceof ReaderNotStarted)) throw error
      console.error('Utility reader unavailable, reading details in main', error)
      return paths.map((filePath) => readTrack(filePath, false, 'none'))
    }
    return collected
  })

  ipcMain.handle(IPC.readRhythm, async (_event, payload: unknown) => readStoredRhythm(assertAudioFilePath(payload)))

  ipcMain.handle(IPC.writeTags, async (_event, payload: unknown, state: unknown) => {
    const { jobs, rejected } = assertWriteJobs(payload)
    // путь задаёт только main; имя берётся исходное, даже если файл пишется через временное
    if (readAppSettings().backupBeforeWrite) for (const job of jobs) job.backupPath = `${job.path}.bak`
    const control = createWriteControl(writeState(state))
    writeControls.add(control)
    try {
      return await writes.run(async () => [...(jobs.length ? await writeAll(jobs, control) : []), ...rejected])
    } finally {
      writeControls.delete(control)
    }
  })

  ipcMain.handle(IPC.writeControl, (_event, state: unknown) => {
    for (const control of writeControls) control.set(writeState(state))
  })

  ipcMain.handle(IPC.openCover, async () => {
    const result = await dialog.showOpenDialog(win!, {
      title: L().dialogCover,
      properties: ['openFile'],
      filters: [{ name: L().filterImages, extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
    })
    if (result.canceled || !result.filePaths[0]) return null
    const filePath = result.filePaths[0]
    if (!isImagePath(filePath)) throw new Error('Нужен файл изображения')
    const data = await readFile(filePath)
    if (data.byteLength > MAX_COVER_BYTES) throw new Error('Обложка больше 8 МБ')
    return { mime: mimeFromImagePath(filePath), bytes: data.byteLength, dataBase64: data.toString('base64'), key: coverKey(data) }
  })

  ipcMain.handle(IPC.saveCover, async (_event, payload: unknown) => {
    const cover = assertCoverInput(payload)
    const ext = extensionForMime(cover.mime)
    const result = await dialog.showSaveDialog(win!, {
      title: L().dialogSaveCover,
      defaultPath: `cover.${ext}`,
      filters: [{ name: L().filterImage, extensions: [ext] }]
    })
    if (result.canceled || !result.filePath) return false
    await writeFile(result.filePath, Buffer.from(cover.dataBase64, 'base64'))
    return true
  })

  ipcMain.handle(IPC.saveList, async (_event, payload: unknown) => {
    const { kind, rows } = assertListExport(payload)
    const result = await dialog.showSaveDialog(win!, {
      title: L().dialogExport,
      defaultPath: kind === 'm3u8' ? 'playlist.m3u8' : `tracks.${kind}`,
      filters: [{ name: kind.toUpperCase(), extensions: [kind] }]
    })
    if (result.canceled || !result.filePath) return false
    const base = dirname(result.filePath)
    await writeFile(result.filePath, kind === 'csv' ? buildCsv(rows) : kind === 'txt' ? buildTxt(rows) : buildM3u(rows, (path) => relative(base, path)), 'utf8')
    return true
  })

  ipcMain.handle(IPC.saveZip, async (_event, payload: unknown) => {
    const item = (payload ?? {}) as { rows?: unknown; options?: Record<string, unknown> }
    const { rows } = assertListExport({ kind: 'm3u8', rows: item.rows })
    for (const row of rows) assertAudioFilePath(row.path)
    const result = await dialog.showSaveDialog(win!, {
      title: L().dialogExport,
      defaultPath: 'music.zip',
      filters: [{ name: 'ZIP', extensions: ['zip'] }]
    })
    if (result.canceled || !result.filePath) return null
    const target = result.filePath
    const options = { folders: item.options?.folders === true, images: item.options?.images === true, playlist: item.options?.playlist === true,
      roots: Array.isArray(item.options?.roots) ? item.options.roots.filter((root): root is string => typeof root === 'string').slice(0, 1000) : [] }
    // в очереди записи: не читать файл, который сейчас переименовывается
    return writes.run(() => exportZip(target, rows, options))
  })

  ipcMain.handle(IPC.saveFolderCovers, async (_event, payload: unknown, name: unknown) => {
    // в очереди записи: не читать файл, который сейчас переименовывается
    const paths = assertPathList(payload, MAX_FILES_CAP).map(assertAudioFilePath)
    return writes.run(() => saveFolderCovers(paths, readCoverOnly, ['cover', 'folder', 'front'].find((value) => value === name)))
  })

  ipcMain.handle(IPC.saveText, async (_event, payload: unknown) => {
    const file = assertTextExport(payload)
    const result = await dialog.showSaveDialog(win!, {
      title: L().dialogExport,
      defaultPath: file.name,
      filters: [{ name: L().filterText, extensions: ['txt'] }]
    })
    if (result.canceled || !result.filePath) return false
    await writeFile(result.filePath, file.text, 'utf8')
    return true
  })

  ipcMain.handle(IPC.saveCopy, async (_event, payload: unknown) => {
    const job = assertWriteJob(payload)
    const parsed = parse(job.path)
    const result = await dialog.showSaveDialog(win!, {
      title: L().dialogCopy,
      defaultPath: join(parsed.dir, `${parsed.name} (${L().copySuffix})${parsed.ext}`),
      filters: [{ name: parsed.ext.slice(1).toUpperCase() || L().filterAudio, extensions: [parsed.ext.replace('.', '') || '*'] }]
    })
    if (result.canceled || !result.filePath) return { path: job.path, ok: false, code: 'cancelled', error: 'Сохранение отменено' }
    const target = result.filePath
    if (await isSameFile(job.path, target)) return { path: job.path, ok: false, code: 'invalid', error: 'Выберите другое имя: это исходный файл' }
    const written = await writes.run(() => writeTrack({ path: job.path, targetPath: target, patch: job.patch, cover: job.cover, rhythm: job.rhythm }, { copy: true }))
    return { ...written, path: job.path }
  })

  // Асинхронный send из preload: рендерер не ждёт ответа и не зависает на время перетаскивания.
  ipcMain.on(IPC.dragFiles, (event, payload: unknown) => {
    try {
      const files = assertDragFiles(payload)
      if (!files.length) return
      event.sender.startDrag({ file: files[0], files, icon: dragIcon(files[0]) })
    } catch (error) {
      console.error('startDrag failed', error)
    }
  })

  ipcMain.handle(IPC.copyFiles, async (_event, payload: unknown) => {
    const files = assertDragFiles(payload)
    if (!files.length) throw new Error('Не удалось скопировать файл')
    await copyFileList(files)
  })

  ipcMain.handle(IPC.copyText, async (_event, payload: unknown) => {
    if (typeof payload !== 'string') throw new Error('Некорректный текст')
    await copyPlainText(payload)
  })

  ipcMain.handle(IPC.revealPath, async (_event, payload: unknown) => {
    shell.showItemInFolder(await existingAudioFile(payload))
  })

  ipcMain.handle(IPC.revealDir, async (_event, payload: unknown) => {
    const dir = await existingDirectory(payload)
    shell.showItemInFolder(dir)
  })

  ipcMain.handle(IPC.openPath, async (_event, payload: unknown) => {
    const error = await shell.openPath(await existingAudioFile(payload))
    if (error) throw new Error('Не удалось открыть файл')
  })

  ipcMain.handle(IPC.openDir, async (_event, payload: unknown) => {
    const error = await shell.openPath(await existingDirectory(payload))
    if (error) throw new Error('Не удалось открыть папку')
  })

  ipcMain.handle(IPC.openRepository, async (_event, payload: unknown) => {
    await shell.openExternal(assertRepositoryUrl(payload))
  })

  ipcMain.handle(IPC.openReleases, async (_event, payload: unknown) => {
    await shell.openExternal(assertReleasesUrl(payload))
  })

  ipcMain.handle(IPC.openRelease, async (_event, payload: unknown) => {
    await shell.openExternal(assertReleaseTag(payload))
  })

  ipcMain.handle(IPC.openLink, async (_event, payload: unknown) => {
    await shell.openExternal(assertLinkUrl(payload))
  })

  ipcMain.handle(IPC.appVersion, () => app.getVersion())

  ipcMain.handle(IPC.launchPaths, () => {
    rendererReady = true
    const paths = launchPaths
    launchPaths = []
    return paths
  })

  ipcMain.handle(IPC.elevated, () => detectElevated())

  ipcMain.handle(IPC.checkUpdates, async () => {
    try {
      const versions = await fetchVersions()
      log.info('Update check', `current=${app.getVersion()}`, `latest=${versions[0]?.version ?? 'none'}`)
      return { current: app.getVersion(), versions }
    } catch (error) {
      console.error('Update check failed', error)
      throw error
    }
  })
  // скачанное обновление не трогаем, пока оно качается или ждёт установки
  const pendingUpdate = (): string | null => {
    const { status } = autoUpdate.state()
    if (status === 'downloading' || status === 'ready' || status === 'installing') return null
    return pendingUpdateDir(process.platform, process.env, app.getPath('home'))
  }
  const cacheBytes = (): Promise<number> => totalSize(cacheDirs(app.getPath('sessionData'), pendingUpdate()))
  ipcMain.handle(IPC.cacheSize, () => cacheBytes())
  ipcMain.handle(IPC.cacheClear, async () => {
    try {
      const before = await cacheBytes()
      // кэш Chromium чистится его же средствами: файлы открыты, удалять их напрямую нельзя
      await session.defaultSession.clearCache()
      await session.defaultSession.clearCodeCaches({})
      await session.defaultSession.clearStorageData({ storages: ['shadercache', 'cachestorage'] })
      const pending = pendingUpdate()
      if (pending) await removeDir(pending)
      const size = await cacheBytes()
      log.info('Cache cleared', `before=${before}`, `after=${size}`)
      return { size, freed: Math.max(0, before - size) }
    } catch (error) {
      console.error('Cache clear failed', error)
      throw error
    }
  })
  ipcMain.handle(IPC.readLogs, () => log.tail())
  ipcMain.handle(IPC.openLogs, () => {
    // файл должен существовать, иначе показывать нечего
    log.info('Logs opened')
    shell.showItemInFolder(log.file)
  })

  const updateSupported = supportsAutoUpdate(app.isPackaged, process.platform, process.env)
  log.info('Start', app.getVersion(), process.platform, process.arch, `packaged=${app.isPackaged}`, `autoUpdate=${updateSupported}`)
  const autoUpdate = createAutoUpdate({
    supported: updateSupported,
    log,
    load: () => electronUpdater.autoUpdater,
    onState: (state) => {
      if (state.status !== 'downloading' || state.percent % 25 === 0) log.info('Update state', JSON.stringify(state))
      if (win && !win.isDestroyed()) win.webContents.send(IPC.updateChanged, state)
    }
  })
  ipcMain.handle(IPC.updateState, () => autoUpdate.state())
  ipcMain.handle(IPC.updateDownload, () => {
    void autoUpdate.download()
  })
  ipcMain.handle(IPC.updateCancel, () => autoUpdate.cancel())
  // Сначала обычное закрытие окна с вопросом о несохранённом, установщик запускается только в closeConfirm.
  ipcMain.handle(IPC.updateInstall, () => {
    if (autoUpdate.state().status !== 'ready' || !win || win.webContents.isLoading() || win.webContents.isCrashed()) return
    installRequested = true
    win.close()
  })
  ipcMain.handle(IPC.closeCancel, () => {
    installRequested = false
    pendingQuit = false
  })

  ipcMain.handle(IPC.openIssues, async (_event, payload: unknown) => {
    await shell.openExternal(issueReportUrl(payload, L().crashTitle))
  })

  ipcMain.handle(IPC.reloadWindow, (event) => {
    dropPausedWrites()
    if (!event.sender.isDestroyed()) event.sender.reload()
  })

  ipcMain.handle(IPC.setFullScreen, (_event, on: unknown) => {
    if (typeof on !== 'boolean') throw new Error('Некорректное значение')
    win?.setFullScreen(on)
    return win?.isFullScreen() ?? false
  })
  ipcMain.handle(IPC.isFullScreen, () => win?.isFullScreen() ?? false)

  ipcMain.handle(IPC.closeConfirm, async (_event, payload: unknown) => {
    assertCloseConfirm(payload)
    // начатая запись заканчивается до выхода
    dropPausedWrites()
    await writes.idle()
    allowClose = true
    if (installRequested) {
      installRequested = false
      pendingQuit = false
      // не запустился установщик: окно остаётся и снова спрашивает перед закрытием
      if (!autoUpdate.install()) allowClose = false
    } else if (pendingQuit) {
      pendingQuit = false
      app.quit()
    } else win?.close()
  })
  ipcMain.handle(IPC.setShortcuts, (_event, payload: unknown) => {
    if (!payload || typeof payload !== 'object') throw new Error('Некорректное сочетание')
    const item = payload as Record<string, unknown>
    accelerators = {
      open: assertAccelerator(item.open),
      folder: assertAccelerator(item.folder),
      openFile: assertAccelerator(item.openFile),
      formatBadges: assertAccelerator(item.formatBadges),
      save: assertAccelerator(item.save),
      undo: assertAccelerator(item.undo),
      redo: assertAccelerator(item.redo),
      reveal: assertAccelerator(item.reveal),
      undoAll: assertAccelerator(item.undoAll),
      copyPath: assertAccelerator(item.copyPath),
      fileBack: assertAccelerator(item.fileBack),
      fileForward: assertAccelerator(item.fileForward)
    }
    buildMenu()
  })

  ipcMain.handle(IPC.setLocale, (_event, payload: unknown) => {
    locale = payload === 'ru' ? 'ru' : 'en'
    buildMenu()
  })
  ipcMain.handle(IPC.getAppSettings, () => ({ settings: readAppSettings(), hardwareAccelerationLive: hardwareLive, lowMemoryLive, efficiencySupported: supportsEfficiency() }))
  ipcMain.handle(IPC.setAppSettings, (_event, payload: unknown) => {
    const settings = writeAppSettings(assertAppSettings(payload))
    applyLiveSettings(settings)
    return { settings, hardwareAccelerationLive: hardwareLive, lowMemoryLive, efficiencySupported: supportsEfficiency() }
  })
  ipcMain.handle(IPC.loadLanguagePack, async () => {
    const picked = await dialog.showOpenDialog({
      title: L().settingsPackLoad,
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (picked.canceled || !picked.filePaths[0]) return null
    const filePath = picked.filePaths[0]
    const info = await stat(filePath)
    if (!info.isFile() || info.size > 200_000) throw new Error('Некорректный языковой пакет')
    try {
      return parseLanguagePack(JSON.parse(await readFile(filePath, 'utf8')))
    } catch {
      throw new Error('Некорректный языковой пакет')
    }
  })
  ipcMain.handle(IPC.historyGet, () => readHistory())
  ipcMain.handle(IPC.historyPush, (_event, payload: Partial<HistoryMap>) => {
    if (!payload || typeof payload !== 'object') throw new Error('Некорректная история')
    return pushHistory(payload)
  })
}

registerMediaScheme()

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    // Окна может ещё не быть (первый запуск не закончился): пути всё равно сохраняются до его готовности.
    deliverPaths(launchPathsFrom(argv, workingDirectory))
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  app.whenReady().then(() => {
    installCsp()
    installMediaProtocol()
    buildMenu()
    registerIpc()
    applyLiveSettings(readAppSettings())
    void detectElevated()
    openWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) openWindow()
    })
  })
  app.on('before-quit', () => {
    quitting = true
  })
  // macOS: приложение живёт без окон, окно возвращает activate
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

export {}
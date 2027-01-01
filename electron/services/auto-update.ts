import { CancellationToken } from 'electron-updater'
import type { UpdateState } from '@shared/update'

/** Часть autoUpdater из electron-updater, которой пользуется сервис: так его можно проверить без Electron. */
export interface UpdaterLike {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  allowDowngrade: boolean
  logger: unknown
  on(event: 'download-progress', listener: (info: { percent: number }) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  checkForUpdates(): Promise<{ isUpdateAvailable: boolean; updateInfo: { version: string } } | null>
  downloadUpdate(token: CancellationToken): Promise<unknown>
  quitAndInstall(isSilent: boolean, isForceRunAfter: boolean): void
}

/** Скачивание из приложения есть только в установленной Windows-версии и в AppImage. */
export function supportsAutoUpdate(packaged: boolean, platform: NodeJS.Platform, env: NodeJS.ProcessEnv): boolean {
  return packaged && (platform === 'win32' || (platform === 'linux' && Boolean(env.APPIMAGE)))
}

export function createAutoUpdate(options: {
  supported: boolean
  load: () => UpdaterLike
  onState: (state: UpdateState) => void
  log?: { info(message: unknown): void; warn(message: unknown): void; error(message: unknown): void }
}) {
  let state: UpdateState = { status: options.supported ? 'idle' : 'unsupported' }
  let updater: UpdaterLike | null = null
  let token: CancellationToken | null = null
  // electron-updater отдаёт прежнее обещание, пока отменённое скачивание не завершилось: новое ждёт его конца.
  let pending: Promise<void> = Promise.resolve()

  function set(next: UpdateState): void {
    state = next
    options.onState(next)
  }

  function prepare(): UpdaterLike {
    if (updater) return updater
    const created = options.load()
    created.autoDownload = false
    created.autoInstallOnAppQuit = false
    created.allowPrerelease = false
    created.allowDowngrade = false
    // свои шаги electron-updater (адреса, имена файлов, причина отказа) идут в тот же журнал
    if (options.log) created.logger = options.log
    created.on('download-progress', ({ percent }) => {
      if (state.status !== 'downloading' || token?.cancelled) return
      const whole = Math.max(0, Math.min(100, Math.floor(percent)))
      if (whole !== state.percent) set({ status: 'downloading', percent: whole })
    })
    // Без слушателя событие error уронило бы процесс; сама ошибка приходит и отклонённым обещанием.
    created.on('error', (error) => {
      console.error('Update failed', error)
      if (state.status === 'installing') set({ status: 'error' })
    })
    updater = created
    return created
  }

  async function run(own: CancellationToken): Promise<void> {
    try {
      const target = prepare()
      const found = await target.checkForUpdates()
      if (own.cancelled) return
      if (!found?.isUpdateAvailable) {
        // кнопка «Скачать» видна, только когда на GitHub есть версия новее: молча вернуться назад нельзя
        console.error('Update download: no newer version in the update feed', found?.updateInfo.version ?? '')
        return set({ status: 'error' })
      }
      await target.downloadUpdate(own)
      if (!own.cancelled) set({ status: 'ready', version: found.updateInfo.version })
    } catch (error) {
      if (own.cancelled) return
      console.error('Update download failed', error)
      set({ status: 'error' })
    }
  }

  return {
    state: (): UpdateState => state,
    download(): Promise<void> {
      if (state.status !== 'idle' && state.status !== 'error') return pending
      const own = new CancellationToken()
      token = own
      set({ status: 'downloading', percent: 0 })
      pending = pending.then(() => (own.cancelled ? undefined : run(own)))
      return pending
    },
    cancel(): void {
      if (state.status !== 'downloading') return
      token?.cancel()
      set({ status: 'idle' })
    },
    /**
     * Вызывать только когда окно уже разрешено закрыть: установщик запускается раньше выхода из приложения.
     * Установка тихая (мастер с выбором языка не нужен), после неё приложение запускается снова.
     * false — установка не началась.
     */
    install(): boolean {
      if (state.status !== 'ready' || !updater) return false
      set({ status: 'installing', version: state.version })
      try {
        updater.quitAndInstall(true, true)
      } catch (error) {
        console.error('Update install failed', error)
        set({ status: 'error' })
      }
      // событие error во время запуска установщика тоже меняет состояние
      return (state as UpdateState).status === 'installing'
    }
  }
}

import { describe, expect, it, vi } from 'vitest'
import { createAutoUpdate, supportsAutoUpdate, type UpdaterLike } from '../electron/services/auto-update'
import type { UpdateState } from '@shared/update'

function setup(download: UpdaterLike['downloadUpdate'], available = true) {
  const states: UpdateState[] = []
  const updater: UpdaterLike = {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowPrerelease: true,
    allowDowngrade: true,
    logger: null,
    on: () => undefined,
    checkForUpdates: async () => ({ isUpdateAvailable: available, updateInfo: { version: '0.2.1' } }),
    downloadUpdate: download,
    quitAndInstall: vi.fn()
  }
  const service = createAutoUpdate({ supported: true, load: () => updater, onState: (state) => states.push(state) })
  return { service, states, updater }
}

describe('auto update', () => {
  it('is supported only in the installed Windows build and AppImage', () => {
    expect(supportsAutoUpdate(true, 'win32', {})).toBe(true)
    expect(supportsAutoUpdate(true, 'linux', { APPIMAGE: '/a.AppImage' })).toBe(true)
    expect(supportsAutoUpdate(true, 'linux', {})).toBe(false)
    expect(supportsAutoUpdate(true, 'darwin', {})).toBe(false)
    expect(supportsAutoUpdate(false, 'win32', {})).toBe(false)
  })

  it('downloads only on request and never installs by itself', async () => {
    const { service, states, updater } = setup(async () => [])
    await service.download()
    expect(states.at(-1)).toEqual({ status: 'ready', version: '0.2.1' })
    expect(updater.autoDownload).toBe(false)
    expect(updater.autoInstallOnAppQuit).toBe(false)
  })

  it('reports an update feed without a newer version', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const download = vi.fn(async () => [])
    const { service } = setup(download, false)
    await service.download()
    expect(service.state()).toEqual({ status: 'error' })
    expect(download).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('reports a failure and allows a retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const download = vi.fn(async () => []).mockRejectedValueOnce(new Error('offline'))
    const { service } = setup(download)
    await service.download()
    expect(service.state()).toEqual({ status: 'error' })
    await service.download()
    expect(service.state().status).toBe('ready')
    vi.restoreAllMocks()
  })

  it('installs silently and only a downloaded update', async () => {
    const { service, updater } = setup(async () => [])
    expect(service.install()).toBe(false)
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
    await service.download()
    expect(service.install()).toBe(true)
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true)
  })

  it('reports an installer that did not start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { service, updater } = setup(async () => [])
    await service.download()
    vi.mocked(updater.quitAndInstall).mockImplementation(() => {
      throw new Error('denied')
    })
    expect(service.install()).toBe(false)
    expect(service.state()).toEqual({ status: 'error' })
    vi.restoreAllMocks()
  })

  it('stays idle after cancel', async () => {
    let finish: () => void = () => undefined
    const { service } = setup(() => new Promise<void>((resolve) => (finish = resolve)))
    const running = service.download()
    await new Promise((resolve) => setTimeout(resolve))
    service.cancel()
    finish()
    await running
    expect(service.state()).toEqual({ status: 'idle' })
  })
})

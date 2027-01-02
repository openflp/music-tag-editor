import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test'
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'

type Launch = (names: string[]) => Promise<{ page: Page; files: string[] }>

// Свежий userData всегда открывается на английском, поэтому подписи в тестах английские.
/** Каждый тест получает свои копии файлов и свой userData: настройки и история не переходят между запусками. */
export const test = base.extend<{ launch: Launch }>({
  launch: async ({}, use) => {
    const dir = await mkdtemp(join(tmpdir(), 'mte-e2e-'))
    let app: ElectronApplication | undefined
    await use(async (names) => {
      const music = join(dir, 'music')
      await mkdir(music)
      const files = await Promise.all(
        names.map(async (name, index) => {
          const target = join(music, `${index + 1}-${name}`)
          await copyFile(resolve('tests/fixtures', name), target)
          return target
        })
      )
      app = await _electron.launch({
        // песочница Chromium недоступна под root и на раннерах Ubuntu
        args: [
          ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
          `--user-data-dir=${join(dir, 'profile')}`,
          resolve('out/main/index.js'),
          ...files
        ]
      })
      return { page: await app.firstWindow(), files }
    })
    // close() остановился бы на вопросе о несохранённых изменениях, если тест упал до записи
    if (app) {
      const child = app.process()
      const exited = child.exitCode === null ? new Promise((done) => child.once('exit', done)) : Promise.resolve()
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
      await exited
    }
    // Windows отпускает файлы профиля не сразу после выхода приложения (EBUSY): повторяем удаление.
    // Если файл всё ещё занят, временная папка остаётся, но тест из-за уборки не падает.
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch((error) => console.warn(error.message))
  }
})

/** Один файл записывается сразу, для нескольких приложение сначала показывает окно подтверждения. */
export async function save(page: Page, { confirm = false } = {}): Promise<void> {
  await page.getByRole('button', { name: 'Write tags', exact: true }).click()
  if (confirm) await page.getByRole('button', { name: 'Write', exact: true }).click()
}

export const tags = async (path: string) => (await parseFile(path)).common

export { expect }

import { expect, save, tags, test } from './app'

test('изменённое название записывается в файл', async ({ launch }) => {
  const { page, files } = await launch(['mp3.mp3'])
  const title = page.getByLabel('Title', { exact: true })
  await title.fill('E2E название')
  await title.press('Tab')
  await save(page)
  await expect.poll(async () => (await tags(files[0])).title).toBe('E2E название')
})

test('уведомление закрывается крестиком', async ({ launch }) => {
  const { page } = await launch(['mp3.mp3'])
  const title = page.getByLabel('Title', { exact: true })
  await title.fill('Тост')
  await title.press('Tab')
  await save(page)
  const toast = page.locator('[data-slot="toast"]').filter({ hasText: 'Done' })
  await expect(toast).toBeVisible()
  await toast.hover()
  await toast.locator('[data-slot="toast-close"]').click()
  await expect(toast).toHaveCount(0)
})

test('исполнитель для нескольких выбранных файлов записывается в каждый', async ({ launch }) => {
  const { page, files } = await launch(['mp3.mp3', 'sample.flac'])
  await page.getByRole('treeitem', { name: /1-mp3\.mp3/ }).click()
  await page.getByRole('treeitem', { name: /2-sample\.flac/ }).click({ modifiers: ['ControlOrMeta'] })
  const artist = page.getByLabel('Artist', { exact: true })
  await artist.fill('E2E исполнитель')
  await artist.press('Tab')
  await save(page, { confirm: true })
  for (const file of files) await expect.poll(async () => (await tags(file)).artist).toBe('E2E исполнитель')
})

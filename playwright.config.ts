import { defineConfig } from '@playwright/test'

// Запускают собранное приложение из out/: перед прогоном нужен npm run build.
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: { trace: 'retain-on-failure' }
})

import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@shared': resolve('shared')
    }
  },
  test: {
    environment: 'node',
    // пакет electron при импорте скачивает бинарник, если его нет; тестам он не нужен
    env: { ELECTRON_OVERRIDE_DIST_PATH: 'not-used-in-tests' },
    include: ['tests/**/*.test.ts'],
    globals: true
  }
})

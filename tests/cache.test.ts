import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cacheDirs, removeDir, totalSize } from '../electron/services/cache'

describe('cache', () => {
  it('counts and removes only cache folders', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mte-cache-'))
    mkdirSync(join(root, 'Cache', 'inner'), { recursive: true })
    mkdirSync(join(root, 'Local Storage'))
    writeFileSync(join(root, 'Cache', 'inner', 'a'), 'abcd')
    writeFileSync(join(root, 'Local Storage', 'prefs'), 'keep')
    const dirs = cacheDirs(root, null)
    expect(await totalSize(dirs)).toBe(4)
    await Promise.all(dirs.map(removeDir))
    expect(await totalSize(dirs)).toBe(0)
    expect(await totalSize([join(root, 'Local Storage')])).toBe(4)
    rmSync(root, { recursive: true, force: true })
  })
})

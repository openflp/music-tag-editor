import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createLog } from '../electron/services/log'

describe('log', () => {
  it('hides the home folder and rotates a full file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mte-log-'))
    const log = createLog(join(dir, 'main.log'), '/home/user', 10)
    log.error('failed at %s', '/home/user/Music')
    expect(readFileSync(log.file, 'utf8')).toContain('[error] failed at ~/Music')
    log.info('next')
    expect(readFileSync(join(dir, 'main.old.log'), 'utf8')).toContain('~/Music')
    expect(readFileSync(log.file, 'utf8')).toContain('[info] next')
    expect(log.tail(1_000)).toContain('[info] next')
    rmSync(dir, { recursive: true, force: true })
  })
})

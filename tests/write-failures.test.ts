// Сбои диска посреди записи: файловая система подменяется только там, где нужно вызвать отказ.
import * as real from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const fault = vi.hoisted(() => ({
  log: [] as string[],
  copy: null as null | ((from: string, to: string) => Promise<void>),
  rename: null as null | ((from: string, to: string) => void),
  readdir: null as null | ((dir: string) => void)
}))

vi.mock('node:fs/promises', async (load) => {
  const fs = await load<typeof import('node:fs/promises')>()
  return {
    ...fs,
    copyFile: async (from: string, to: string, mode?: number) => {
      await fault.copy?.(from, to)
      return fs.copyFile(from, to, mode)
    },
    rename: async (from: string, to: string) => {
      fault.rename?.(from, to)
      fault.log.push('rename')
      return fs.rename(from, to)
    },
    readdir: async (dir: string, options?: never) => {
      fault.readdir?.(dir)
      return fs.readdir(dir, options)
    },
    open: async (path: string, flags?: string) => {
      const handle = await fs.open(path, flags)
      const sync = handle.sync.bind(handle)
      handle.sync = async () => {
        fault.log.push('sync')
        await sync()
      }
      return handle
    }
  }
})

import { writeTrack } from '../electron/services/tag-io'
import { runJobs } from '../electron/services/run-jobs'
import { readTracks } from '../electron/services/library'
import type { WriteResult } from '../shared/types'

const temps: string[] = []
async function folder(): Promise<string> {
  const dir = await real.mkdtemp(join(tmpdir(), 'mte-fail-'))
  temps.push(dir)
  return dir
}
async function track(dir: string, name: string): Promise<string> {
  const path = join(dir, name)
  await real.writeFile(path, await real.readFile(resolve('tests/fixtures/mp3.mp3')))
  return path
}
beforeEach(() => {
  fault.log.length = 0
  fault.copy = null
  fault.rename = null
  fault.readdir = null
})
afterAll(async () => {
  for (const dir of temps) await real.rm(dir, { recursive: true, force: true })
})

describe('сбои записи', () => {
  it('данные сбрасываются на диск раньше, чем заменяют оригинал', async () => {
    const path = await track(await folder(), 'a.mp3')
    expect((await writeTrack({ path, patch: { title: 'New' } })).ok).toBe(true)
    expect(fault.log).toEqual(['sync', 'rename'])
  })

  it('файл с жёсткой ссылкой восстанавливается, если запись поверх оборвалась', async () => {
    const dir = await folder()
    const path = await track(dir, 'a.mp3')
    await real.link(path, join(dir, 'b.mp3'))
    const before = await real.readFile(path)
    fault.copy = async (from, to) => {
      if (to !== path || !from.endsWith('.tmp')) return
      await real.writeFile(path, 'обрывок')
      throw Object.assign(new Error('no space'), { code: 'ENOSPC' })
    }
    expect((await writeTrack({ path, patch: { title: 'New' } })).ok).toBe(false)
    expect((await real.readFile(path)).equals(before)).toBe(true)
    expect((await real.readdir(dir)).sort()).toEqual(['a.mp3', 'b.mp3'])
  })

  it('обмен именами откатывается, если второй файл занят', async () => {
    const dir = await folder()
    const a = await track(dir, 'a.mp3')
    const b = await track(dir, 'b.mp3')
    fault.rename = (from) => {
      if (from === b) throw Object.assign(new Error('busy'), { code: 'EBUSY' })
    }
    const results: WriteResult[] = []
    await runJobs([{ path: a, targetPath: b, patch: {} }, { path: b, targetPath: a, patch: {} }], () => undefined, (result) => results.push(result))
    expect(results.map((item) => item.ok)).toEqual([false, false])
    expect((await real.readdir(dir)).sort()).toEqual(['a.mp3', 'b.mp3'])
  })

  it('недоступная папка показывается ошибкой, а не пустым списком', async () => {
    const dir = await folder()
    fault.readdir = () => {
      throw Object.assign(new Error('denied'), { code: 'EACCES' })
    }
    const tracks = await readTracks([dir])
    expect(tracks.map((item) => item.error)).toEqual(['Нет доступа к папке'])
  })
})

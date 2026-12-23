import { mkdtemp, lstat, readFile, readlink, rename, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildJobs, type PlanState, type PlanTrack } from '@shared/plan'
import { cleanName, sanitizeFileStem } from '@shared/filename'
import { buildCsv, buildM3u } from '@shared/export-lists'
import { emptyTags } from '@shared/types'
import { recoverParked } from '../electron/services/run-jobs'

const track = (path: string): PlanTrack => ({ path, original: emptyTags(), draft: emptyTags(), originalCover: null, draftCover: null })

const state = (done: string[] = []): PlanState => ({
  applyAll: { artist: false, album: false, albumArtist: false, genre: false, year: false, comment: true },
  applyValues: { ...emptyTags(), comment: 'Part %n%' },
  applyCover: false,
  sharedCover: null,
  fileName: { mask: '', directory: '', platform: 'linux', seed: 1, all: false, selected: ['/m/a.mp3'], done }
})

describe('аудит 14–15: %n% в полях «для всех»', () => {
  const tracks = [track('/m/a.mp3'), track('/m/b.mp3')]

  it('номер получают и невыбранные файлы', () => {
    const jobs = buildJobs(tracks, state())
    expect(jobs.map((job) => job.patch.comment).sort()).toEqual(['Part 1', 'Part 2'])
  })

  it('после переименования в тег не уходит буквальное %n%', () => {
    const jobs = buildJobs(tracks, state(['/m/a.mp3', '/m/b.mp3']))
    expect(jobs.map((job) => job.patch.comment).sort()).toEqual(['Part 1', 'Part 2'])
    expect(jobs.filter((job) => job.targetPath).length).toBe(0)
  })
})

describe('аудит 20: имена устройств Windows', () => {
  it('получают подчёркивание, обычные имена не меняются', () => {
    expect(sanitizeFileStem('CON')).toBe('CON_')
    expect(sanitizeFileStem('aux.live')).toBe('aux_.live')
    expect(sanitizeFileStem('Console')).toBe('Console')
  })
})

describe('аудит 19: обрыв обмена именами', () => {
  it('возвращает прежнее имя', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mte-'))
    const path = join(dir, 'a.mp3')
    const temp = join(dir, 'swap-1.mp3')
    await writeFile(path, 'a')
    await rename(path, temp)
    const result = await recoverParked({ path, patch: {} }, temp, 'стоп')
    expect(result.savedPath).toBe(undefined)
    expect(await readFile(path, 'utf8')).toBe('a')
  })

  it('если имя занято, сообщает временное', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mte-'))
    const path = join(dir, 'a.mp3')
    const temp = join(dir, 'swap-1.mp3')
    await writeFile(path, 'b')
    await writeFile(temp, 'a')
    expect((await recoverParked({ path, patch: {} }, temp, 'стоп')).savedPath).toBe(temp)
  })
})

describe('операторы в любых местах', () => {
  const plan = (directory: string): PlanState => ({
    applyAll: { artist: false, album: false, albumArtist: false, genre: false, year: false, comment: false },
    applyValues: emptyTags(),
    applyCover: false,
    sharedCover: null,
    fileName: { mask: '', directory, platform: 'linux', all: true }
  })
  const item = (): PlanTrack => ({ ...track('/m/a.mp3'), draft: { ...emptyTags(), artist: 'AC/DC', subtitle: '%artist% live' } })

  it('раскрываются в дополнительных тегах', () => {
    expect(buildJobs([item()], plan(''))[0]!.patch.subtitle).toBe('AC/DC live')
  })

  it('раскрываются в пути папки; «/» из тега не создаёт подпапку', () => {
    expect(buildJobs([item()], plan('%artist%'))[0]!.targetPath).toBe('/m/AC DC/a.mp3')
    expect(buildJobs([item()], plan('/out/%album%'))[0]!.targetPath).toBe('/out/_/a.mp3')
  })
})

describe('экспорт', () => {
  it('очистка имени', () => {
    expect(cleanName('Ёлка Щука', ['translit', 'spaces', 'lower'])).toBe('elka_shchuka')
    expect(cleanName('A B')).toBe('A B')
  })

  it('плейлист и таблица', () => {
    const row = { path: '/m/a/1.mp3', title: 'T', artist: '=A', album: 'x "y"', albumArtist: '', genre: '', year: '', trackNumber: '' }
    expect(buildM3u([row], (path) => path.slice(3))).toBe('#EXTM3U\n#EXTINF:-1,=A - T\na/1.mp3\n')
    expect(buildCsv([row])).toMatch(`"'=A","x ""y"""`)
  })
})

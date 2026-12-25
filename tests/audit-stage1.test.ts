import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shuffleNumbers } from '@shared/filename'
import { buildJobs, type PlanState, type PlanTrack } from '@shared/plan'
import { emptyTags, type TrackTags } from '@shared/types'
import { placeNew, removeStaleTemps } from '../electron/services/tag-io'

const track = (path: string, original: Partial<TrackTags>, draft: Partial<TrackTags> = {}): PlanTrack => {
  const tags = { ...emptyTags(), ...original }
  return { path, original: tags, draft: { ...tags, ...draft }, originalCover: null, draftCover: null }
}
const state = (patch: Partial<PlanState> = {}): PlanState => ({
  applyAll: { artist: false, album: false, albumArtist: false, genre: false, year: false, comment: false },
  applyValues: emptyTags(),
  applyCover: false,
  sharedCover: null,
  fileName: { mask: '', directory: '', all: false, selected: [], seed: 1, platform: 'linux' },
  ...patch
})

describe('P19: операторы в нетронутых тегах', () => {
  it('не создают заданий и не переименовывают', () => {
    expect(buildJobs([track('/m/a.mp3', { title: 'A', comment: 'см. %title% и %n%' })], state())).toEqual([])
  })
  it('раскрываются в изменённом поле', () => {
    const jobs = buildJobs([track('/m/a.mp3', { title: 'A' }, { comment: '= %title%' })], state())
    expect(jobs[0]?.patch).toEqual({ comment: '= A' })
  })
  it('соседнее нетронутое поле остаётся как есть', () => {
    const jobs = buildJobs([track('/m/a.mp3', { title: 'A', comment: '%title%' }, { genre: 'rock' })], state())
    expect(jobs[0]?.patch).toEqual({ genre: 'rock' })
  })
})

describe('P36: номера по порядку списка', () => {
  it('без перемешивания идут по порядку', () => {
    expect(shuffleNumbers(['c', 'a', 'b'], 1)).toEqual({ c: '1', a: '2', b: '3' })
  })
})

describe('P23 и P24: файлы на диске', () => {
  const noLink = async () => {
    throw Object.assign(new Error('no links'), { code: 'EPERM' })
  }
  it('копия сбрасывается на диск; при ошибке сброса источник цел', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mte-'))
    const [from, to] = [join(dir, 'from'), join(dir, 'to')]
    await writeFile(from, 'x')
    await expect(placeNew(from, to, noLink, async () => { throw new Error('flush') })).rejects.toThrow('flush')
    expect(await readdir(dir)).toEqual(['from'])
    const flushed: string[] = []
    await placeNew(from, to, noLink, async (path) => { flushed.push(path) })
    expect(flushed).toEqual([to])
    expect(await readFile(to, 'utf8')).toBe('x')
    await rm(dir, { recursive: true })
  })
  it('убирает только старые .mte-*.tmp', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mte-'))
    const names = ['.mte-0123456789abcdef.tmp', 'swap-0123.mp3', 'backup-1.mp3', 'song.mp3']
    for (const name of names) await writeFile(join(dir, name), 'x')
    await removeStaleTemps(dir)
    expect((await readdir(dir)).length).toBe(4)
    await removeStaleTemps(dir, Date.now() + 2 * 60 * 60 * 1000)
    expect((await readdir(dir)).sort()).toEqual(names.slice(1).sort())
    await rm(dir, { recursive: true })
  })
})

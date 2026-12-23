import { applyMask, orderWrites, resolveTarget, shuffleNumbers } from '@shared/filename'
import { emptyTags, type WriteJob } from '@shared/types'

describe('filename mask', () => {
  const tags = { ...emptyTags(), artist: 'Группа', title: 'Ночь', trackNumber: 3, year: 2020 }

  it('keeps the original name when the mask is empty', () => {
    expect(resolveTarget('C:/music/a.mp3', tags, { mask: '', directory: '' })).toBeNull()
  })

  it('builds a name from tokens and drops empty edges', () => {
    expect(applyMask('%track% - %artist% - %title%', tags, 'C:/music/a.mp3')).toBe('03 - Группа - Ночь')
    expect(resolveTarget('C:/music/a.mp3', tags, { mask: '%artist% - %title%', directory: '' })).toBe('C:/music/Группа - Ночь.mp3')
  })

  it('leaves other files alone when the mask is not for everyone', () => {
    expect(resolveTarget('C:/music/a.mp3', tags, { mask: '%title%', directory: '', all: false, selected: [] })).toBeNull()
    expect(resolveTarget('C:/music/a.mp3', tags, { mask: '%title%', directory: '', all: false, selected: ['C:/music/a.mp3'] })).toBe('C:/music/Ночь.mp3')
  })

  it('moves into another folder without renaming', () => {
    expect(resolveTarget('C:/music/a.mp3', tags, { mask: '', directory: 'D:/out' })).toBe('D:/out/a.mp3')
  })

  it('places the number token where it stands', () => {
    expect(applyMask('(%n%) %title%', tags, 'C:/music/a.mp3', '12')).toBe('(12) Ночь')
  })

  it('assigns a stable unique number to each path', () => {
    const first = shuffleNumbers(['a', 'b', 'c'], 4)
    expect(Object.values(first).sort()).toEqual(['1', '2', '3'])
    expect(shuffleNumbers(['a', 'b', 'c'], 4)).toEqual(first)
  })

  it('starts numbering and pads when asked', () => {
    expect(Object.values(shuffleNumbers(['a', 'b'], 1, { start: 5, width: 3 })).sort()).toEqual(['005', '006'])
  })

  it('replaces a custom token', () => {
    expect(applyMask('%label% %title%', tags, 'C:/music/a.mp3', undefined, { label: 'Live' })).toBe('Live Ночь')
  })

  it('leaves a switched-off token in the name', () => {
    expect(resolveTarget('C:/music/a.mp3', tags, { mask: '%artist% - %title%', directory: '', off: ['artist'] })).toBe('C:/music/%artist% - Ночь.mp3')
  })

  it('strips characters a file name cannot contain', () => {
    expect(applyMask('%title%', { ...tags, title: 'a/b:c' }, 'C:/music/a.mp3')).toBe('a b c')
  })

  it('writes a chain of renames from the free name first', () => {
    const jobs: WriteJob[] = [
      { path: 'C:/music/a.mp3', patch: {}, targetPath: 'C:/music/b.mp3' },
      { path: 'C:/music/b.mp3', patch: {}, targetPath: 'C:/music/c.mp3' }
    ]
    expect(orderWrites(jobs).ready.map((job) => job.path)).toEqual(['C:/music/b.mp3', 'C:/music/a.mp3'])
  })

  it('blocks files that would receive the same name', () => {
    const jobs: WriteJob[] = [
      { path: 'C:/music/a.mp3', patch: {}, targetPath: 'C:/music/c.mp3' },
      { path: 'C:/music/b.mp3', patch: {}, targetPath: 'C:/music/c.mp3' }
    ]
    expect(orderWrites(jobs).ready).toHaveLength(0)
    expect(orderWrites(jobs).blocked).toHaveLength(2)
  })
})

describe('orderWrites at scale', () => {
  // Прежняя реализация (O(n²)) как эталон: порядок результата не должен измениться.
  const keyOf = (path: string, platform: string) => {
    const norm = path.replaceAll('\\', '/')
    return platform === 'linux' ? norm : norm.toLowerCase()
  }
  function reference(jobs: WriteJob[], platform: string): { ready: WriteJob[]; swaps: WriteJob[]; blocked: WriteJob[] } {
    const destOf = (job: WriteJob) => keyOf(job.targetPath ?? job.path, platform)
    const counts = new Map<string, number>()
    for (const job of jobs) counts.set(destOf(job), (counts.get(destOf(job)) ?? 0) + 1)
    const unique: WriteJob[] = []
    const blocked: WriteJob[] = []
    for (const job of jobs) {
      if ((counts.get(destOf(job)) ?? 0) > 1) blocked.push(job)
      else unique.push(job)
    }
    const ready: WriteJob[] = []
    const pending = [...unique]
    const swaps: WriteJob[] = []
    while (pending.length) {
      const sources = new Set(pending.map((job) => keyOf(job.path, platform)))
      const index = pending.findIndex((job) => {
        const dest = destOf(job)
        return dest === keyOf(job.path, platform) || !sources.has(dest)
      })
      if (index < 0) {
        swaps.push(...pending)
        break
      }
      const [next] = pending.splice(index, 1)
      ready.push(next!)
    }
    return { ready, swaps, blocked }
  }

  function seeded(seed: number): () => number {
    let value = seed
    return () => {
      value = (value * 1664525 + 1013904223) % 4294967296
      return value / 4294967296
    }
  }

  it('matches the reference on random chains, cycles and duplicates', () => {
    for (let trial = 0; trial < 1500; trial += 1) {
      const random = seeded(trial + 1)
      const count = 1 + Math.floor(random() * 12)
      const platform = trial % 3 === 0 ? 'linux' : 'win32'
      const name = (index: number) => `C:/m/${index % 2 ? 'A' : 'a'}${index}.mp3`
      const jobs: WriteJob[] = Array.from({ length: count }, (_, index) => {
        const target = random() < 0.6 ? undefined : name(Math.floor(random() * (count + 2)))
        return { path: name(index), patch: {}, ...(target ? { targetPath: target } : {}) }
      })
      const expected = reference(jobs, platform)
      const actual = orderWrites(jobs, platform)
      expect(actual.ready.map((job) => job.path)).toEqual(expected.ready.map((job) => job.path))
      expect(actual.swaps.map((job) => job.path)).toEqual(expected.swaps.map((job) => job.path))
      expect(actual.blocked.map((job) => job.path)).toEqual(expected.blocked.map((job) => job.path))
    }
  })

  it('handles thousands of files fast', () => {
    const jobs: WriteJob[] = Array.from({ length: 6000 }, (_, index) => ({ path: `C:/m/Track ${index}.mp3`, patch: {} }))
    const started = performance.now()
    const result = orderWrites(jobs)
    expect(result.ready).toHaveLength(6000)
    expect(performance.now() - started).toBeLessThan(200)
  })
})

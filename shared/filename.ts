import type { TrackTags, WriteJob } from './types'

export interface FileNamePlan {
  /** Файлы, уже переименованные по этому плану: повторная запись их не трогает. */
  done?: readonly string[]
  mask: string
  directory: string
  clean?: readonly NameClean[]
  platform?: string
  seed?: number
  numbers?: Record<string, string>
  fixed?: Record<string, string>
  all?: boolean
  selected?: string[]
  start?: number
  width?: number
  tokens?: Record<string, string>
  off?: readonly string[]
}

export interface FileParts {
  dir: string
  stem: string
  ext: string
}

export const NAME_TOKENS = [
  { token: '%artist%', label: 'Исполнитель' },
  { token: '%title%', label: 'Название' },
  { token: '%album%', label: 'Альбом' },
  { token: '%albumartist%', label: 'Исполнитель альбома' },
  { token: '%year%', label: 'Год' },
  { token: '%track%', label: 'Номер' },
  { token: '%disc%', label: 'Диск' },
  { token: '%genre%', label: 'Жанр' },
  { token: '%filename%', label: 'Имя файла' },
  { token: '%n%', label: 'Номер' }
] as const

const TOKEN_VALUE: Record<string, (tags: TrackTags, file: FileParts) => string> = {
  title: (tags) => tags.title,
  artist: (tags) => tags.artist,
  album: (tags) => tags.album,
  albumartist: (tags) => tags.albumArtist,
  genre: (tags) => tags.genre,
  year: (tags) => (tags.year == null ? '' : String(tags.year)),
  track: (tags) => (tags.trackNumber == null ? '' : String(tags.trackNumber).padStart(2, '0')),
  disc: (tags) => (tags.discNumber == null ? '' : String(tags.discNumber)),
  filename: (_tags, file) => file.stem
}

export function fileParts(filePath: string): FileParts {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  const dir = slash >= 0 ? filePath.slice(0, slash) : ''
  const base = slash >= 0 ? filePath.slice(slash + 1) : filePath
  const dot = base.lastIndexOf('.')
  const ext = dot > 0 ? base.slice(dot) : ''
  const stem = dot > 0 ? base.slice(0, dot) : base
  return { dir, stem, ext }
}

export function fileName(filePath: string): string {
  const file = fileParts(filePath)
  return `${file.stem}${file.ext}`
}

export function sameFilePath(a: string, b: string, platform = 'win32'): boolean {
  const left = a.replaceAll('\\', '/')
  const right = b.replaceAll('\\', '/')
  return platform === 'linux' ? left === right : left.toLowerCase() === right.toLowerCase()
}

export function joinPath(dir: string, name: string): string {
  if (!dir) return name
  if (dir.endsWith('/') || dir.endsWith('\\')) return dir + name
  const sep = dir.includes('\\') ? '\\' : '/'
  return dir + sep + name
}

export function sanitizeFileStem(value: string): string {
  return value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    // имена устройств Windows зарезервированы и с расширением; отсеиваем везде, чтобы файлы переносились
    .replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?= *(\.|$))/i, '$1_')
}

export function hasNumberToken(value: string): boolean {
  return /%n%/i.test(value)
}

export function putNumber(value: string, number: string): string {
  return value.replace(/%n%/gi, number)
}

function replaceTokens(value: string, replacer: (name: string) => string | undefined): string {
  return value.replace(/%([a-z][a-z0-9]*)%/gi, (all, key: string) => replacer(key.toLowerCase()) ?? all)
}

export function expandOperators(value: string, tags: TrackTags, sourcePath: string, number?: string, tokens?: Record<string, string>, emptyNumber = false, off?: readonly string[]): string {
  if (!value.includes('%')) return value
  const file = fileParts(sourcePath)
  const blocked = off?.length ? new Set(off) : null
  const rawOf = (name: string): string | undefined => {
    if (blocked?.has(name)) return undefined
    if (name === 'n') return number ?? (emptyNumber ? '' : undefined)
    if (tokens && Object.prototype.hasOwnProperty.call(tokens, name)) return tokens[name] ?? ''
    const token = TOKEN_VALUE[name]
    return token ? token(tags, file) : undefined
  }
  const resolve = (name: string, stack: string[]): string | undefined => {
    if (stack.includes(name) || stack.length > 4) return undefined
    const raw = rawOf(name)
    if (raw === undefined) return undefined
    return replaceTokens(raw, (key) => resolve(key, [...stack, name]))
  }
  return replaceTokens(value, (name) => resolve(name, []))
}

export const LIST_ORDER_SEED = 1

export function shuffleNumbers(paths: string[], seed: number, options?: { start?: number; width?: number }): Record<string, string> {
  const list = [...paths]
  let state = seed >>> 0 || 1
  // исходное значение seed — номера по порядку списка; случайный порядок только после «перемешать»
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let index = seed === LIST_ORDER_SEED ? 0 : list.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(next() * (index + 1))
    const item = list[index]
    list[index] = list[swap]
    list[swap] = item
  }
  const start = Math.max(0, Math.min(9999, options?.start ?? 1))
  const auto = String(Math.max(list.length + start - 1, 1)).length
  const width = options?.width && options.width > 0 ? Math.min(6, options.width) : auto
  const numbers: Record<string, string> = {}
  list.forEach((path, index) => {
    numbers[path] = String(start + index).padStart(width, '0')
  })
  return numbers
}

export function applyMask(mask: string, tags: TrackTags, sourcePath: string, number?: string, tokens?: Record<string, string>, off?: readonly string[]): string {
  const file = fileParts(sourcePath)
  const replaced = expandOperators(mask, tags, sourcePath, number, tokens, true, off)
  let stem = sanitizeFileStem(replaced)
  if (file.ext && stem.toLowerCase().endsWith(file.ext.toLowerCase())) stem = sanitizeFileStem(stem.slice(0, -file.ext.length))
  return stem || file.stem
}

export function insertMask(mask: string, token: string): string {
  if (!mask.trim()) return token
  if (mask.endsWith(' ') || mask.endsWith('-')) return `${mask}${token}`
  return `${mask} ${token}`
}

const isAbsolute = (path: string): boolean => /^([a-z]:)?[\\/]|^[a-z]:$/i.test(path)

// Операторы в пути раскрываются по частям: «/» из тега (AC/DC) не должен создавать лишнюю папку.
function expandDirectory(directory: string, tags: TrackTags, sourcePath: string, plan: FileNamePlan): string {
  if (!directory.includes('%')) return directory
  const number = plan.numbers?.[sourcePath]
  return directory
    .split(/([\\/])/)
    .map((part) => (part.includes('%') ? sanitizeFileStem(expandOperators(part, tags, sourcePath, number, plan.tokens, true, plan.off)) || '_' : part))
    .join('')
}

export type NameClean = 'spaces' | 'lower' | 'translit'

const CYRILLIC = 'а:a б:b в:v г:g д:d е:e ё:e ж:zh з:z и:i й:y к:k л:l м:m н:n о:o п:p р:r с:s т:t у:u ф:f х:kh ц:ts ч:ch ш:sh щ:shch ъ: ы:y ь: э:e ю:yu я:ya'
const LATIN = new Map(CYRILLIC.split(' ').map((pair) => pair.split(':') as [string, string]))

export function cleanName(stem: string, clean: readonly NameClean[] = []): string {
  let next = stem
  if (clean.includes('translit')) {
    next = next.replace(/[а-яё]/gi, (char) => {
      const latin = LATIN.get(char.toLowerCase()) ?? char
      return char === char.toLowerCase() ? latin : latin.charAt(0).toUpperCase() + latin.slice(1)
    })
  }
  if (clean.includes('lower')) next = next.toLowerCase()
  if (clean.includes('spaces')) next = next.replace(/\s+/g, '_')
  return next || stem
}

export function resolveTarget(sourcePath: string, tags: TrackTags, plan?: FileNamePlan): string | null {
  if (!plan || plan.done?.includes(sourcePath)) return null
  if (plan.all === false && !(plan.selected ?? []).includes(sourcePath)) return null
  const mask = plan.mask.trim()
  const directory = plan.directory.trim()
  const clean = plan.clean ?? []
  if (!mask && !directory && !clean.length) return null
  const file = fileParts(sourcePath)
  const number = plan.numbers?.[sourcePath]
  const stem = cleanName(mask ? applyMask(mask, tags, sourcePath, number, plan.tokens, plan.off) : file.stem, clean)
  // относительный путь («%artist%/%album%») считается от папки самого файла
  const expanded = expandDirectory(directory, tags, sourcePath, plan)
  const dir = !expanded ? file.dir : isAbsolute(expanded) ? expanded : joinPath(file.dir, expanded)
  const target = joinPath(dir, `${stem}${file.ext}`)
  // смена только регистра имени — тоже переименование
  if (sameFilePath(target, sourcePath, plan.platform) && `${stem}${file.ext}` === `${file.stem}${file.ext}`) return null
  return target
}

function pathKey(filePath: string, platform: string): string {
  const slash = filePath.replaceAll('\\', '/')
  return platform === 'linux' ? slash : slash.toLowerCase()
}

export function orderWrites(jobs: WriteJob[], platform = 'win32'): { ready: WriteJob[]; swaps: WriteJob[]; blocked: WriteJob[] } {
  const destOf = (job: WriteJob) => pathKey(job.targetPath ?? job.path, platform)
  const dests = jobs.map(destOf)
  const counts = new Map<string, number>()
  for (const dest of dests) counts.set(dest, (counts.get(dest) ?? 0) + 1)
  const unique: WriteJob[] = []
  const uniqueDest: string[] = []
  const blocked: WriteJob[] = []
  jobs.forEach((job, at) => {
    if ((counts.get(dests[at]!) ?? 0) > 1) blocked.push(job)
    else {
      unique.push(job)
      uniqueDest.push(dests[at]!)
    }
  })
  // Файл можно писать, если он не переименовывается или его новое имя не совпадает с именем ещё не записанного файла.
  // Раньше на каждом шаге заново собирался набор всех имён (O(n²): секунды на тысячах файлов). Теперь набор ведётся
  // счётчиком, а освободившиеся файлы берутся из кучи в исходном порядке: результат тот же, работа почти линейная.
  const sources = unique.map((job) => pathKey(job.path, platform))
  const pendingSources = new Map<string, number>()
  for (const source of sources) pendingSources.set(source, (pendingSources.get(source) ?? 0) + 1)
  const waiting = new Map<string, number[]>()
  const heap: number[] = []
  const push = (value: number) => {
    heap.push(value)
    let child = heap.length - 1
    while (child > 0) {
      const parent = (child - 1) >> 1
      if (heap[parent]! <= heap[child]!) break
      ;[heap[parent], heap[child]] = [heap[child]!, heap[parent]!]
      child = parent
    }
  }
  const pop = (): number => {
    const top = heap[0]!
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let parent = 0
      for (;;) {
        const left = parent * 2 + 1
        const right = left + 1
        let smallest = parent
        if (left < heap.length && heap[left]! < heap[smallest]!) smallest = left
        if (right < heap.length && heap[right]! < heap[smallest]!) smallest = right
        if (smallest === parent) break
        ;[heap[parent], heap[smallest]] = [heap[smallest]!, heap[parent]!]
        parent = smallest
      }
    }
    return top
  }
  unique.forEach((_, at) => {
    const dest = uniqueDest[at]!
    if (dest === sources[at] || !pendingSources.has(dest)) push(at)
    else {
      const list = waiting.get(dest)
      if (list) list.push(at)
      else waiting.set(dest, [at])
    }
  })
  const ready: WriteJob[] = []
  const done = new Array<boolean>(unique.length).fill(false)
  while (heap.length) {
    const at = pop()
    done[at] = true
    ready.push(unique[at]!)
    const source = sources[at]!
    const left = (pendingSources.get(source) ?? 0) - 1
    if (left > 0) pendingSources.set(source, left)
    else {
      pendingSources.delete(source)
      for (const waiter of waiting.get(source) ?? []) push(waiter)
      waiting.delete(source)
    }
  }
  // Имена уникальны, поэтому неразобранными остаются только замкнутые обмены.
  const swaps = unique.filter((_, at) => !done[at])
  return { ready, swaps, blocked }
}

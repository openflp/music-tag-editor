import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Процесс чтения/записи (utilityProcess) не умеет `import { app } from 'electron'`: падает на старте,
// и чтение молча уходит в main, где вешает окно. Поэтому в графе импортов writer.ts нет electron и
// модулей, которые его тянут (settings.ts, validate.ts, updates.ts, clipboard.ts).
const FORBIDDEN = [/from\s+['"]electron['"]/, /from\s+['"]\.{1,2}\/(?:services\/)?(?:settings|validate|updates|clipboard)['"]/]

function code(file: string): string {
  return readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

function graph(entry: string): string[] {
  const seen = new Set<string>()
  const queue = [resolve(entry)]
  while (queue.length) {
    const file = queue.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    const source = code(file)
    for (const match of source.matchAll(/(?:import|export)\s[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const base = resolve(dirname(file), match[1])
      const found = [`${base}.ts`, `${base}.tsx`].find((candidate) => existsSync(candidate))
      if (found) queue.push(found)
    }
  }
  return [...seen]
}

describe('process reader/writer', () => {
  it('does not import electron or modules that depend on it', () => {
    const files = graph('electron/main/writer.ts')
    expect(files.length).toBeGreaterThan(3)
    for (const file of files) {
      const source = code(file)
      for (const pattern of FORBIDDEN) expect(source, file).not.toMatch(pattern)
    }
  })
})

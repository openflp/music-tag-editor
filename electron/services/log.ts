import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { format } from 'node:util'

const LIMIT = 1_000_000

export type LogLevel = 'info' | 'warn' | 'error'

/** Журнал в одном файле; при переполнении прежний переименовывается в *.old.log. Домашняя папка скрывается. */
export function createLog(file: string, home: string, limit = LIMIT) {
  function write(level: LogLevel, ...parts: unknown[]): void {
    try {
      mkdirSync(dirname(file), { recursive: true })
      if (existsSync(file) && statSync(file).size > limit) renameSync(file, file.replace(/\.log$/, '.old.log'))
      const text = format(...parts)
      const safe = home ? text.split(home).join('~') : text
      appendFileSync(file, `${new Date().toISOString()} [${level}] ${safe}\n`)
    } catch {
      // журнал не должен ронять приложение
    }
  }
  return {
    file,
    info: (...parts: unknown[]) => write('info', ...parts),
    warn: (...parts: unknown[]) => write('warn', ...parts),
    error: (...parts: unknown[]) => write('error', ...parts)
  }
}

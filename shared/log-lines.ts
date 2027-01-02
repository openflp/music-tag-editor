// Разбор журнала для вкладки «Логи»: строки с уровнем записи и фрагментами для подсветки.
export type LogLevel = 'info' | 'warn' | 'error'

export type LogTokenKind = 'time' | 'level' | 'string' | 'path' | 'number' | 'stack' | 'text'

export interface LogToken {
  kind: LogTokenKind
  text: string
}

export interface LogLine {
  /** Строки без своей отметки времени (стек ошибки) наследуют уровень записи. */
  level: LogLevel
  tokens: LogToken[]
}

const HEAD = /^(\d{4}-\d\d-\d\dT[\d:.]+Z)( )(\[(info|warn|error)\])(.*)$/
const STACK = /^\s+at /
// строки в кавычках; пути и ссылки; числа и версии
const PARTS = /((?<![\p{L}\d])(?:'[^']*'|"[^"]*"))|((?:https?:\/\/|file:\/\/|~[\\/]|[A-Za-z]:\\|(?<![\p{L}\d.])\/(?=[\p{L}\d._-]+\/))[^\s'"()]*)|((?<![\p{L}\d_])\d+(?:\.\d+)*(?![\p{L}\d_]))/gu

function highlight(message: string): LogToken[] {
  const tokens: LogToken[] = []
  let from = 0
  for (const match of message.matchAll(PARTS)) {
    if (match.index > from) tokens.push({ kind: 'text', text: message.slice(from, match.index) })
    tokens.push({ kind: match[1] ? 'string' : match[2] ? 'path' : 'number', text: match[0] })
    from = match.index + match[0].length
  }
  if (from < message.length) tokens.push({ kind: 'text', text: message.slice(from) })
  return tokens
}

/** Отметка журнала (ISO, UTC) в местном времени: «2027-01-01 14:05:09». */
export function localTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
}

export function parseLog(text: string): LogLine[] {
  const rows = text.split(/\r?\n/)
  // перевод строки в конце файла не даёт пустую нумерованную строку
  if (rows.at(-1) === '') rows.pop()
  let level: LogLevel = 'info'
  return rows.map((row) => {
    const head = HEAD.exec(row)
    if (head) {
      const [, time = '', space = '', tag = '', name, rest = ''] = head
      level = name as LogLevel
      return { level, tokens: [{ kind: 'time', text: time }, { kind: 'text', text: space }, { kind: 'level', text: tag }, ...highlight(rest)] }
    }
    return { level, tokens: STACK.test(row) ? [{ kind: 'stack', text: row }] : highlight(row) }
  })
}

import { FadeText } from '@/shared/ui/fade-text'
// Строки предпросмотра изменений в окне записи (разбор «было → стало» и подсветка).

// Строка изменения вида «Поле: было → стало». Пустое значение (—, ∅, «пусто») = поля не было / его убрали.
const DIFF_ARROW = /\s*(?:→|⟶|=>|->)\s*/

const DIFF_EMPTY = new Set(['', '—', '–', '-', '∅', 'пусто', '(пусто)', 'empty', '(empty)'])

type DiffLine = { label: string; from: string; to: string }

function parseDiffLine(line: string): DiffLine | null {
  const parts = line.split(DIFF_ARROW)
  if (parts.length !== 2) return null
  const head = parts[0]
  // подпись — только если до двоеточия идёт текст, а не время вроде «3:45»
  const match = head.match(/^(\D[^:→]{0,39}):\s*(.*)$/)
  const label = match ? match[1].trim() : ''
  const from = (match ? match[2] : head).trim()
  const to = parts[1].trim()
  const clean = (value: string) => (DIFF_EMPTY.has(value.toLowerCase()) ? '' : value)
  const result = { label, from: clean(from), to: clean(to) }
  return result.from || result.to ? result : null
}

export function SaveLine({ line, needle }: { line: string; needle: string }) {
  const diff = parseDiffLine(line)
  if (!diff) {
    const sign = /^\+\s/.test(line) ? ' add' : /^[-−–]\s/.test(line) ? ' del' : ''
    return (
      <li className={`save-line${sign}`}>
        <FadeText>
          <Marked text={line} needle={needle} />
        </FadeText>
      </li>
    )
  }
  return (
    <li className={diff.label ? 'save-line diff' : 'save-line diff solo'}>
      {diff.label ? (
        <span className="diff-label" title={diff.label}>
          <Marked text={diff.label} needle={needle} />
        </span>
      ) : null}
      <span className="diff-values">
        {diff.from ? (
          <del className="diff-old">
            <FadeText>
              <Marked text={diff.from} needle={needle} />
            </FadeText>
          </del>
        ) : null}
        {diff.from && diff.to ? (
          <span className="diff-arrow" aria-hidden="true">
            →
          </span>
        ) : null}
        {diff.to ? (
          <ins className="diff-new">
            <FadeText>
              <Marked text={diff.to} needle={needle} />
            </FadeText>
          </ins>
        ) : null}
      </span>
    </li>
  )
}

// Текст с подсветкой совпадений поиска (тот же .settings-mark, что в поиске окна настроек).
// soft: точки переноса <wbr> после _ - . и пробела: длинные имена файлов не рвутся посреди слова.
export function Marked({ text, needle, soft = false }: { text: string; needle: string; soft?: boolean }) {
  const lower = text.toLowerCase()
  const parts: { value: string; hit: boolean }[] = []
  if (needle && lower.length === text.length) {
    let from = 0
    for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
      if (at > from) parts.push({ value: text.slice(from, at), hit: false })
      parts.push({ value: text.slice(at, at + needle.length), hit: true })
      from = at + needle.length
    }
    if (from < text.length) parts.push({ value: text.slice(from), hit: false })
  }
  if (!parts.length) parts.push({ value: text, hit: false })
  const body = (value: string) =>
    soft
      ? value.split(/(?<=[_\-. ])/).map((piece, index) => (
          <span key={index}>
            {piece}
            <wbr />
          </span>
        ))
      : value
  return (
    <>
      {parts.map((part, index) =>
        part.hit ? (
          <mark key={index} className="settings-mark">
            {body(part.value)}
          </mark>
        ) : (
          <span key={index}>{body(part.value)}</span>
        )
      )}
    </>
  )
}

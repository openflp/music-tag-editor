export type ListKind = 'm3u8' | 'csv' | 'txt'

export type ListRow = {
  path: string
  title: string
  artist: string
  album: string
  albumArtist: string
  genre: string
  year: string
  trackNumber: string
}

const COLUMNS = ['path', 'title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'trackNumber'] as const

const oneLine = (value: string): string => value.replace(/[\r\n]+/g, ' ')

/** relative: путь файла относительно папки, в которую сохраняют плейлист. */
export function buildM3u(rows: ListRow[], relative: (path: string) => string): string {
  const lines = rows.flatMap((row) => {
    const name = [row.artist, row.title].filter(Boolean).join(' - ') || relative(row.path)
    return [`#EXTINF:-1,${oneLine(name)}`, relative(row.path)]
  })
  return ['#EXTM3U', ...lines, ''].join('\n')
}

export function buildCsv(rows: ListRow[]): string {
  // значение из тега не должно стать формулой в Excel
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`
  const lines = rows.map((row) => COLUMNS.map((column) => cell(row[column])).join(','))
  return `\uFEFF${[COLUMNS.join(','), ...lines].join('\r\n')}\r\n`
}

export function buildTxt(rows: ListRow[]): string {
  const lines = rows.map((row, index) => `${index + 1}. ${oneLine([row.artist, row.title].filter(Boolean).join(' - ') || (row.path.split(/[\\/]/).pop() ?? ''))}`)
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

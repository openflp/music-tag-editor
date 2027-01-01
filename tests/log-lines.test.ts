import { describe, expect, it } from 'vitest'
import { parseLog } from '../shared/log-lines'

const time = '2027-01-01T10:00:00.000Z'

describe('parseLog', () => {
  it('splits an entry into highlighted parts without losing text', () => {
    const row = `${time} [warn] Can't read '~/Music/a b.mp3' at ~/Music, code 13`
    const [line] = parseLog(`${row}\n`)
    expect(line?.level).toBe('warn')
    expect(line?.tokens.map((token) => token.text).join('')).toBe(row)
    expect(line?.tokens.filter((token) => token.kind !== 'text').map((token) => token.kind)).toEqual(['time', 'level', 'string', 'path', 'number'])
  })

  it('keeps the level of the entry on stack lines', () => {
    const lines = parseLog(`${time} [error] Uncaught Error: boom\r\n    at run (file:///app/main.js:1:2)\r\n${time} [info] next`)
    expect(lines.map((line) => line.level)).toEqual(['error', 'error', 'info'])
    expect(lines[1]?.tokens[0]?.kind).toBe('stack')
  })

  it('returns nothing for an empty log', () => {
    expect(parseLog('')).toEqual([])
  })
})

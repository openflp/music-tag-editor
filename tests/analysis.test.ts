import { readFileSync } from 'node:fs'
import { browserEssentiaWasm } from '../electron/essentia-wasm'
import { centsFromHz, displayKey, formatDetune, initialKeyOf, partsOf, roundBpm, sliceWindow } from '@shared/analysis'
import { camelotOf } from '@shared/key'

describe('audio slice', () => {
  it('keeps short files and takes the middle of long ones', () => {
    expect(sliceWindow(0)).toEqual({ startSec: 0, lengthSec: 0 })
    expect(sliceWindow(45)).toEqual({ startSec: 0, lengthSec: 45 })
    expect(sliceWindow(80)).toEqual({ startSec: 0, lengthSec: 80 })
    expect(sliceWindow(180)).toEqual({ startSec: 52.5, lengthSec: 75 })
  })

  it('rounds bpm to one decimal', () => {
    expect(roundBpm(127.96)).toBe(128)
    expect(roundBpm(120.44)).toBe(120.4)
    expect(roundBpm(0)).toBe(0)
  })

  it('maps sharps and flats to Camelot', () => {
    expect(partsOf('F# minor')).toEqual({ key: 'F#', scale: 'minor' })
    expect(partsOf('Bb')).toEqual({ key: 'Bb', scale: 'major' })
    expect(partsOf('D♭m')).toEqual({ key: 'Db', scale: 'minor' })
    expect(initialKeyOf('F#', 'minor')).toBe('F#m')
    expect(camelotOf(initialKeyOf('F#', 'minor'))).toBe('11A')
    expect(camelotOf(initialKeyOf('Bb', 'major'))).toBe('6B')
    expect(camelotOf('8A')).toBe('8A')
    expect(displayKey('C')).toBe('C major')
    expect(displayKey('Am')).toBe('A minor')
    expect(displayKey('F# minor')).toBe('F# minor')
    expect(displayKey('Bb')).toBe('Bb major')
    expect(camelotOf(displayKey('C'))).toBe('8B')
  })
})

describe('detune', () => {
  const hz = (cents: number) => 440 * 2 ** (cents / 1200)

  it('converts the reference frequency to cents', () => {
    expect(centsFromHz(440)).toBe(0)
    expect(centsFromHz(hz(12))).toBe(12)
    expect(centsFromHz(hz(-30))).toBe(-30)
  })

  it('folds the offset into a half-tone window', () => {
    // оценка строя определена с точностью до полутона: +57 — это −43
    expect(centsFromHz(hz(57))).toBe(-43)
    expect(centsFromHz(hz(100))).toBe(0)
    expect(centsFromHz(hz(-60))).toBe(40)
    expect(centsFromHz(hz(50))).toBe(-50)
    expect(centsFromHz(hz(-50))).toBe(-50)
  })

  it('rejects values that are not a frequency', () => {
    expect(centsFromHz(0)).toBeNull()
    expect(centsFromHz(-440)).toBeNull()
    expect(centsFromHz(Number.NaN)).toBeNull()
  })

  it('formats the offset with sign and reference pitch', () => {
    expect(formatDetune(0)).toBe('0 ¢ (A = 440.0 Hz)')
    expect(formatDetune(12)).toBe('+12 ¢ (A = 443.1 Hz)')
    expect(formatDetune(-30)).toBe('−30 ¢ (A = 432.4 Hz)')
    expect(formatDetune(null)).toBe('')
    expect(formatDetune(undefined)).toBe('')
  })
})

describe('essentia wasm glue', () => {
  it('drops the node loader so a module worker can boot', () => {
    const source = readFileSync('node_modules/essentia.js/dist/essentia-wasm.es.js', 'utf8')
    const browser = browserEssentiaWasm(source)
    expect(browser).toContain('ENVIRONMENT_IS_WORKER=typeof WorkerGlobalScope!=="undefined"')
    expect(browser).toContain('ENVIRONMENT_IS_NODE=false')
    expect(browser).not.toContain('require(')
    expect(browser).toContain('data:application/octet-stream;base64,AGFzbQ')
  })
})

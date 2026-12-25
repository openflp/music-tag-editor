import Essentia from 'essentia.js/dist/essentia.js-core.es.js'
import { EssentiaWASM } from 'essentia.js/dist/essentia-wasm.es.js'
import essentiaWasmUrl from 'essentia.js/dist/essentia-wasm.web.wasm?url'
import { camelotOf } from '@shared/key'
import { centsFromHz, initialKeyOf, snapBpm, type AnalysisResult } from '@shared/analysis'

interface RequestMessage {
  id: number
  samples: Float32Array
  /** tuning — только расстройка (темп и тональность уже известны из тегов) */
  mode?: 'full' | 'tuning'
}

type Detected = Pick<AnalysisResult, 'bpm' | 'key' | 'scale' | 'camelot'> & { detune: number | null }

interface VectorFloat {
  delete?: () => void
}

interface OkMessage {
  id: number
  ok: true
  result: Detected | { detune: number | null }
}

interface ErrMessage {
  id: number
  ok: false
  error: string
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RequestMessage>) => void) | null
  postMessage: (message: OkMessage | ErrMessage) => void
}

// Отдельный .wasm нужен сборке electron-builder (asarUnpack). Алгоритм поднимается из ESM-модуля.
void essentiaWasmUrl

function release(value: VectorFloat | undefined): void {
  value?.delete?.()
}

/**
 * RhythmExtractor2013 отдаёт bpm как оценку по распределению интервалов между долями — отсюда 139.9
 * вместо 140. Точнее подогнать прямую по самим отметкам долей: время_доли = t0 + k · период.
 * Номер доли k берём округлением, поэтому пропущенные доли подгонку не ломают.
 */
function refineBpm(estimate: number, ticks: ArrayLike<number>): number {
  if (!(estimate > 0) || ticks.length < 16) return estimate
  const period = 60 / estimate
  const first = ticks[0]
  let sx = 0
  let sy = 0
  let sxx = 0
  let sxy = 0
  const n = ticks.length
  for (let i = 0; i < n; i += 1) {
    const x = Math.round((ticks[i] - first) / period)
    const y = ticks[i]
    sx += x
    sy += y
    sxx += x * x
    sxy += x * y
  }
  const denom = n * sxx - sx * sx
  if (denom === 0) return estimate
  const slope = (n * sxy - sx * sy) / denom
  const fitted = 60 / slope
  // подгонка должна лишь уточнять оценку: расхождение больше 2% — это уже другой темп, не верим ей
  return Number.isFinite(fitted) && Math.abs(fitted - estimate) / estimate < 0.02 ? fitted : estimate
}

let engine: Promise<Essentia> | null = null

function wasmEngine(): Promise<Essentia> {
  if (!engine) {
    engine = (async () => {
      if (EssentiaWASM.ready) await EssentiaWASM.ready
      return new Essentia(EssentiaWASM)
    })().catch((error: unknown) => {
      engine = null // неудачная инициализация не кешируется
      throw error
    })
  }
  return engine
}

/** Расстройка не должна ронять анализ темпа и тональности: при сбое просто нет значения. */
function measureDetune(essentia: Essentia, vector: VectorFloat): number | null {
  try {
    const tuning = essentia.TuningFrequencyExtractor(vector)
    const frames = tuning.tuningFrequency ? essentia.vectorToArray(tuning.tuningFrequency) : []
    release(tuning.tuningFrequency)
    // оценка накопительная: итоговое значение — последнее
    return frames.length ? centsFromHz(frames[frames.length - 1]) : null
  } catch (error) {
    console.error('Tuning', error)
    return null
  }
}

async function analyzeTuning(samples: Float32Array): Promise<{ detune: number | null }> {
  if (samples.length < 2) throw new Error('Слишком короткий фрагмент')
  const essentia = await wasmEngine()
  const vector = essentia.arrayToVector(samples)
  try {
    return { detune: measureDetune(essentia, vector) }
  } finally {
    release(vector)
  }
}

async function analyze(samples: Float32Array): Promise<Detected> {
  if (samples.length < 2) throw new Error('Слишком короткий фрагмент')
  const essentia = await wasmEngine()
  const vector = essentia.arrayToVector(samples)
  try {
    const rhythm = essentia.RhythmExtractor2013(vector)
    const tonal = essentia.KeyExtractor(vector)
    const ticks = rhythm.ticks ? essentia.vectorToArray(rhythm.ticks) : []
    const bpm = snapBpm(refineBpm(rhythm.bpm, ticks))
    const key = String(tonal.key ?? '').trim()
    const scale = String(tonal.scale ?? '').toLowerCase() === 'minor' ? 'minor' : 'major'
    release(rhythm.ticks)
    release(rhythm.estimates)
    release(rhythm.bpmIntervals)
    if (!bpm || !key) throw new Error('Не удалось определить темп и тональность')
    return { bpm, key, scale, camelot: camelotOf(initialKeyOf(key, scale)), detune: measureDetune(essentia, vector) }
  } finally {
    release(vector)
  }
}

let chain = Promise.resolve()

scope.onmessage = (event) => {
  const { id, samples, mode } = event.data
  chain = chain.then(async () => {
    try {
      scope.postMessage({ id, ok: true, result: mode === 'tuning' ? await analyzeTuning(samples) : await analyze(samples) })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось определить темп и тональность'
      scope.postMessage({ id, ok: false, error: message })
    }
  })
}
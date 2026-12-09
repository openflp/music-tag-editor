import type { AnalysisResult } from '@shared/analysis'

type WorkerResult = Pick<AnalysisResult, 'bpm' | 'key' | 'scale' | 'camelot'> & { detune: number | null }

interface TuningResult {
  detune: number | null
}

interface OkMessage {
  id: number
  ok: true
  result: WorkerResult | TuningResult
}

interface ErrMessage {
  id: number
  ok: false
  error: string
}

let worker: Worker | null = null
let seq = 0

function client(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
  }
  return worker
}

function post<T>(samples: Float32Array, mode: 'full' | 'tuning'): Promise<T> {
  const id = ++seq
  const current = client()
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<OkMessage | ErrMessage>) => {
      if (event.data.id !== id) return
      current.removeEventListener('message', onMessage)
      if (event.data.ok) resolve(event.data.result as T)
      else reject(new Error(event.data.error))
    }
    current.addEventListener('message', onMessage)
    current.postMessage({ id, samples, mode }, [samples.buffer])
  })
}

export function analyzeSamples(samples: Float32Array): Promise<WorkerResult> {
  return post<WorkerResult>(samples, 'full')
}

/** Только расстройка: для файлов, у которых темп и тональность уже записаны в теги. */
export function measureTuning(samples: Float32Array): Promise<TuningResult> {
  return post<TuningResult>(samples, 'tuning')
}

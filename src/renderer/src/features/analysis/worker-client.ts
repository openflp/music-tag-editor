import type { AnalysisResult } from '@shared/analysis'
import { isLowMemory } from '@/features/settings/app-settings'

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
let active = 0

// Режим экономии: WebAssembly essentia держит заметный объём памяти, пока жив worker, поэтому после
// последней задачи worker останавливается. Следующий анализ создаст его заново.
function releaseWorker(): void {
  active -= 1
  if (active > 0 || !isLowMemory() || !worker) return
  worker.terminate()
  worker = null
}

function client(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
  }
  return worker
}

function post<T>(samples: Float32Array, mode: 'full' | 'tuning'): Promise<T> {
  const id = ++seq
  const current = client()
  active += 1
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<OkMessage | ErrMessage>) => {
      if (event.data.id !== id) return
      current.removeEventListener('message', onMessage)
      releaseWorker()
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

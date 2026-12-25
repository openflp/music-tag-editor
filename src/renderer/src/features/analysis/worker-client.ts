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

type Pending = { resolve: (result: unknown) => void; reject: (error: Error) => void }

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, Pending>()

// Режим экономии: WebAssembly essentia держит заметный объём памяти, пока жив worker, поэтому после
// последней задачи worker останавливается. Следующий анализ создаст его заново.
function releaseWorker(): void {
  if (pending.size > 0 || !isLowMemory() || !worker) return
  worker.terminate()
  worker = null
}

/** Упавший или не загрузившийся worker: ожидающие задачи отклоняются, следующая создаст новый. */
function drop(failed: Worker): void {
  if (worker !== failed) return
  failed.terminate()
  worker = null
  const waiting = [...pending.values()]
  pending.clear()
  for (const task of waiting) task.reject(new Error('Analysis worker failed'))
}

function client(): Worker {
  if (worker) return worker
  const next = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
  next.addEventListener('message', (event: MessageEvent<OkMessage | ErrMessage>) => {
    const task = pending.get(event.data.id)
    if (!task) return
    pending.delete(event.data.id)
    releaseWorker()
    if (event.data.ok) task.resolve(event.data.result)
    else task.reject(new Error(event.data.error))
  })
  next.addEventListener('error', () => drop(next))
  next.addEventListener('messageerror', () => drop(next))
  worker = next
  return next
}

function post<T>(samples: Float32Array, mode: 'full' | 'tuning'): Promise<T> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    const current = client()
    pending.set(id, { resolve: resolve as (result: unknown) => void, reject })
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

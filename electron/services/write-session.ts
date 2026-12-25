import type { ProgressEvent, WriteJob, WriteResult } from '@shared/types'
import { recoverParked } from './run-jobs'
import type { WriteControl } from './write-control'

export interface WriterChild {
  on(event: 'message', listener: (message: WriterMessage) => void): unknown
  once(event: 'exit', listener: (code: number) => void): unknown
  postMessage(message: unknown): void
  kill(): unknown
}

export type WriterMessage =
  | { type: 'progress'; current: number; total: number; path: string }
  | { type: 'result'; result: WriteResult }
  | { type: 'parked'; path: string; temp: string }
  | { type: 'paused' }
  | { type: 'done' }

/** Писатель не начал ни одного файла: пакет можно безопасно записать другим способом. */
export class WriterNotStarted extends Error {}

/**
 * Один пакет записи в отдельном процессе. Если процесс упал или завис на середине, уже готовые результаты
 * сохраняются, а остальные файлы помечаются ошибкой: повторная запись всего пакета их испортила бы.
 */
export function runWriteSession(
  child: WriterChild,
  jobs: WriteJob[],
  onProgress: (event: { current: number; total: number; path: string }) => void,
  idleMs = 10 * 60 * 1000,
  control?: WriteControl
): Promise<WriteResult[]> {
  return new Promise((resolve, reject) => {
    const results: WriteResult[] = []
    const parked = new Map<string, string>()
    let started = false
    let last = { current: 0, total: jobs.length }
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let unsubscribe: (() => void) | undefined
    const finish = (failure?: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      unsubscribe?.()
      child.kill()
      if (failure && !started) {
        reject(new WriterNotStarted(failure))
        return
      }
      const known = new Set(results.map((item) => item.path))
      const reason = failure ?? 'Нет ответа о записи'
      const rest = async () => {
        // по очереди: восстановление одного имени влияет на следующее
        for (const job of jobs) {
          if (known.has(job.path)) continue
          const temp = parked.get(job.path)
          results.push(temp ? await recoverParked(job, temp, reason) : { path: job.path, ok: false, code: 'unknown', error: reason })
        }
        return results
      }
      rest().then(resolve, reject)
    }
    // срок отсчитывается от последнего сообщения, а не от начала пакета
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => finish('Запись заняла слишком много времени'), idleMs)
    }
    child.on('message', (message) => {
      if (settled) return
      arm()
      if (message.type === 'progress') {
        started = true
        last = { current: message.current, total: message.total }
        onProgress(message)
      } else if (message.type === 'paused') clearTimeout(timer) // пауза — не зависание
      else if (message.type === 'parked') parked.set(message.path, message.temp)
      else if (message.type === 'result') {
        results.push(message.result)
        const { ok, code, path } = message.result
        if (!ok && code !== 'cancelled') onProgress({ ...last, path, failed: message.result } as ProgressEvent)
      }
      else if (message.type === 'done') finish()
    })
    child.once('exit', () => finish('Процесс записи остановился'))
    arm()
    child.postMessage({ jobs, control: control?.state() ?? 'run' })
    unsubscribe = control?.subscribe((state) => {
      child.postMessage({ control: state })
      if (state !== 'pause') arm()
    })
  })
}

/** Все записи на диск идут по одной: две параллельные правки одного файла затирали бы друг друга. */
export function createQueue(): { run<T>(task: () => Promise<T>): Promise<T>; idle(): Promise<void> } {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const next = tail.then(task)
      tail = next.catch(() => undefined)
      return next
    },
    async idle(): Promise<void> {
      await tail
    }
  }
}

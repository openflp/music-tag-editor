import { parentPort } from 'node:worker_threads'
import { clampMaxFiles, type WriteJob, type WriteResult, type WriteState } from '@shared/types'
import { createWriteControl } from '../services/write-control'
import { readTrack, readCoverOnly } from '../services/tag-io'
import { runJobs } from '../services/run-jobs'
import { readTracks } from '../services/library'

interface UtilityPort {
  on(event: 'message', listener: (event: { data: unknown }) => void): void
  postMessage(message: unknown): void
}

const utility = (process as NodeJS.Process & { parentPort?: UtilityPort }).parentPort

function emit(message: unknown): void {
  if (utility) {
    utility.postMessage(message)
    return
  }
  parentPort?.postMessage(message)
}

let control = createWriteControl()

async function run(jobs: WriteJob[]): Promise<void> {
  await runJobs(jobs, (event) => emit({ type: 'progress', ...event }), (result) => emit({ type: 'result', result }), (path, temp) => emit({ type: 'parked', path, temp }), () => control.gate(() => emit({ type: 'paused' })))
  emit({ type: 'done' })
}

// Чтение тегов — в этом же процессе, что и запись: синхронный taglib не блокирует main/окно.
async function runRead(inputs: string[], limit: number): Promise<void> {
  try {
    let truncated = false
    await readTracks(inputs, (tracks) => emit({ type: 'batch', tracks }), { lite: true, limit, onTruncated: () => { truncated = true } })
    emit({ type: 'done', truncated })
  } catch (error) {
    emit({ type: 'error', message: error instanceof Error ? error.message : 'Не удалось прочитать файлы' })
  }
}

function runDetails(paths: string[]): void {
  try {
    const step = 24
    for (let index = 0; index < paths.length; index += step) {
      emit({ type: 'batch', tracks: paths.slice(index, index + step).map((filePath) => readTrack(filePath, false, 'none')) })
    }
    emit({ type: 'done' })
  } catch (error) {
    emit({ type: 'error', message: error instanceof Error ? error.message : 'Не удалось прочитать файлы' })
  }
}

function runCovers(paths: string[]): void {
  try {
    const step = 6
    for (let index = 0; index < paths.length; index += step) {
      emit({ type: 'covers', items: paths.slice(index, index + step).map((path) => ({ path, cover: readCoverOnly(path) })) })
    }
    emit({ type: 'done' })
  } catch (error) {
    emit({ type: 'error', message: error instanceof Error ? error.message : 'Не удалось прочитать обложки' })
  }
}

function unwrap(payload: unknown): unknown {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    const inner = (payload as { data?: unknown }).data
    if (inner && typeof inner === 'object' && ('jobs' in inner || 'kind' in inner || 'control' in inner)) return inner
  }
  return payload
}

function accept(payload: unknown): void {
  const data = unwrap(payload) as { jobs?: WriteJob[]; control?: WriteState; kind?: string; inputs?: unknown; paths?: unknown } | null
  if (data?.kind === 'read' && Array.isArray(data.inputs)) {
    const limit = clampMaxFiles((data as { limit?: unknown }).limit)
    void runRead(data.inputs.filter((item): item is string => typeof item === 'string'), limit)
    return
  }
  if (data?.kind === 'details' && Array.isArray(data.paths)) {
    runDetails(data.paths.filter((item): item is string => typeof item === 'string'))
    return
  }
  if (data?.kind === 'covers' && Array.isArray(data.paths)) {
    runCovers(data.paths.filter((item): item is string => typeof item === 'string'))
    return
  }
  const jobs = data?.jobs
  if (!jobs && data?.control) {
    control.set(data.control)
    return
  }
  if (!Array.isArray(jobs)) {
    emit({ type: 'done' })
    return
  }
  control = createWriteControl(data?.control)
  void run(jobs)
}

emit({ type: 'ready' })

if (utility) {
  utility.on('message', (event) => accept(event.data))
} else {
  parentPort?.on('message', (data) => accept(data))
}

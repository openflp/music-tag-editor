import { rename } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, extname, join } from 'node:path'
import type { WriteJob, WriteResult } from '@shared/types'
import { orderWrites } from '@shared/filename'
import { pathExists, writeTrack } from './tag-io'

export type Park = (path: string, temp: string) => void

/** Процесс записи оборвался посреди обмена: вернуть прежнее имя или сообщить, где лежит файл. */
export async function recoverParked(job: WriteJob, temp: string, reason: string): Promise<WriteResult> {
  const failed: WriteResult = { path: job.path, ok: false, code: 'unknown', error: reason }
  if (await pathExists(temp)) {
    if (!(await pathExists(job.path)) && (await rename(temp, job.path).then(() => true, () => false))) return failed
    return { ...failed, savedPath: temp }
  }
  // временного имени уже нет: файл успели записать под новым (или ещё не переименовали)
  if (!(await pathExists(job.path)) && job.targetPath && (await pathExists(job.targetPath))) return { ...failed, savedPath: job.targetPath }
  return failed
}

/**
 * Обмен именами (A ↔ B): сначала все участники уходят под временные имена и освобождают свои,
 * затем каждый пишется под новым. Если файл записать не удалось, ему возвращается прежнее имя.
 */
async function writeSwap(jobs: WriteJob[], emit: (result: WriteResult) => void, park: Park): Promise<void> {
  const parked: { job: WriteJob; temp: string }[] = []
  try {
    for (const job of jobs) {
      // расширение сохраняется: по нему определяется формат; имя видно, чтобы его можно было найти после обрыва
      const temp = join(dirname(job.path), `swap-${randomBytes(4).toString('hex')}${extname(job.path)}`)
      // сообщаем до переименования: если процесс оборвётся, main знает, где искать файл
      park(job.path, temp)
      await rename(job.path, temp)
      parked.push({ job, temp })
    }
  } catch {
    for (const { job, temp } of parked) await rename(temp, job.path).catch(() => undefined)
    for (const job of jobs) emit({ path: job.path, ok: false, code: 'locked', error: 'Файл занят другой программой' })
    return
  }
  for (const { job, temp } of parked) {
    const result = await writeTrack({ ...job, path: temp })
    let savedPath = result.savedPath
    if (!savedPath) {
      // прежнее имя мог уже занять другой участник обмена: тогда файл остаётся под временным
      const restored = !(await pathExists(job.path)) && (await rename(temp, job.path).then(() => true, () => false))
      if (!restored) savedPath = temp
    }
    emit({ ...result, path: job.path, ...(savedPath ? { savedPath } : {}) })
  }
}

export async function runJobs(
  jobs: WriteJob[],
  onProgress: (event: { current: number; total: number; path: string }) => void,
  emit: (result: WriteResult) => void,
  park: Park = () => undefined,
  gate: () => Promise<boolean> = () => Promise.resolve(true)
): Promise<void> {
  const planned = orderWrites(jobs, process.platform)
  const total = jobs.length
  let current = 0
  const step = (path: string) => onProgress({ current: (current += 1), total, path })
  const cancel = (job: WriteJob) => emit({ path: job.path, ok: false, code: 'cancelled', error: 'Сохранение отменено' })
  for (const job of planned.ready) {
    if (!(await gate())) {
      cancel(job)
      continue
    }
    step(job.path)
    emit(await writeTrack(job))
  }
  // обмен именами неделим: пауза и отмена действуют только до его начала
  if (planned.swaps.length) {
    if (await gate()) {
      for (const job of planned.swaps) step(job.path)
      await writeSwap(planned.swaps, emit, park)
    } else planned.swaps.forEach(cancel)
  }
  for (const job of planned.blocked) {
    step(job.path)
    emit({ path: job.path, ok: false, code: 'invalid', error: 'Несколько файлов получают одно имя' })
  }
}

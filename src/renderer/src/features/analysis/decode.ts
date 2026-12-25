import { ANALYSIS_RATE, sliceWindow } from '@shared/analysis'
import { mediaTrackUrl } from '@shared/media'

// Пока список пролистывают, файлы не читаются.
const PAUSE_MS = 400

let tail: Promise<unknown> = Promise.resolve()

/** Декодирует по одному файлу за раз. Отменённая задача не читает файл и не занимает очередь. */
export async function withSamples<T>(filePath: string, signal: AbortSignal, job: (samples: Float32Array) => Promise<T>): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
  const run = tail.then(async () => {
    signal.throwIfAborted()
    const bytes = await readAudioBytes(filePath, signal)
    signal.throwIfAborted()
    const samples = await monoSlice(bytes)
    signal.throwIfAborted()
    return job(samples)
  })
  tail = run.catch(() => undefined)
  return run
}

async function readAudioBytes(filePath: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(mediaTrackUrl(filePath), { signal })
  if (!response.ok) throw new Error('Не удалось прочитать аудио')
  return response.arrayBuffer()
}

async function monoSlice(bytes: ArrayBuffer): Promise<Float32Array> {
  const probe = new OfflineAudioContext(1, 1, ANALYSIS_RATE)
  const decoded = await probe.decodeAudioData(bytes)
  const { startSec, lengthSec } = sliceWindow(decoded.duration)
  if (lengthSec <= 0) throw new Error('Пустой аудиофайл')
  const frames = Math.max(1, Math.round(lengthSec * ANALYSIS_RATE))
  const render = new OfflineAudioContext(1, frames, ANALYSIS_RATE)
  const source = render.createBufferSource()
  source.buffer = decoded
  source.connect(render.destination)
  source.start(0, startSec, lengthSec)
  const mixed = await render.startRendering()
  return new Float32Array(mixed.getChannelData(0))
}

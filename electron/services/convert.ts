import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { dirname, extname, basename, join } from 'node:path'

export type ConvertFormat = 'mp3' | 'm4a' | 'opus' | 'ogg' | 'flac' | 'wav'
export type ConvertResult = { done: number; failed: number; missing: boolean }

const CODEC: Record<ConvertFormat, string> = { mp3: 'libmp3lame', m4a: 'aac', opus: 'libopus', ogg: 'libvorbis', flac: 'flac', wav: 'pcm_s16le' }
export const CONVERT_FORMATS = Object.keys(CODEC) as ConvertFormat[]

export function convertArgs(source: string, target: string, format: ConvertFormat, bitrate: number): string[] {
  // у ogg/opus теги лежат в аудиопотоке, а не в контейнере
  const meta = /\.(ogg|oga|opus)$/i.test(source) ? '0:s:a:0' : '0'
  const cover = format === 'mp3' || format === 'm4a' || format === 'flac'
  const lossy = format !== 'flac' && format !== 'wav'
  return [
    '-nostdin', '-v', 'error', '-n', '-i', source,
    '-map', '0:a:0',
    ...(cover ? ['-map', '0:v?', '-c:v', 'copy', '-disposition:v', 'attached_pic'] : []),
    '-map_metadata', meta,
    '-map_chapters', '-1',
    '-c:a', CODEC[format],
    ...(lossy ? ['-b:a', `${bitrate}k`] : []),
    target
  ]
}

// существующие файлы не перезаписываются: «имя (1).mp3»
function freeTarget(source: string, format: ConvertFormat): string {
  const stem = join(dirname(source), basename(source, extname(source)))
  let target = `${stem}.${format}`
  for (let index = 1; existsSync(target); index++) target = `${stem} (${index}).${format}`
  return target
}

export async function convertFiles(paths: string[], format: ConvertFormat, bitrate: number, ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg'): Promise<ConvertResult> {
  let done = 0
  let failed = 0
  for (const source of paths) {
    const target = freeTarget(source, format)
    const code = await new Promise<string | number>((resolve) => {
      execFile(ffmpeg, convertArgs(source, target, format, bitrate), { windowsHide: true, maxBuffer: 1024 * 1024 }, (error) => resolve(error ? (error.code ?? 1) : 0))
    })
    if (code === 'ENOENT') return { done, failed: paths.length - done, missing: true }
    if (code === 0) done++
    else {
      failed++
      await rm(target, { force: true })
    }
  }
  return { done, failed, missing: false }
}

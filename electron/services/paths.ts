import { extname } from 'node:path'
import { AUDIO_EXTENSIONS, IMAGE_EXTENSIONS } from '@shared/types'

// Чистые функции без electron и настроек: этот модуль подключается и в процессе чтения/записи (writer.js).
// Утилитный процесс не умеет `import { app } from 'electron'` и падает на старте, поэтому сюда нельзя тянуть
// validate.ts (он зависит от settings.ts → electron).

const AUDIO = new Set<string>(AUDIO_EXTENSIONS)
const IMAGES = new Set<string>(IMAGE_EXTENSIONS)

export class InputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InputError'
  }
}

export function extensionOf(filePath: string): string {
  return extname(filePath).toLowerCase()
}

export function isAudioPath(filePath: string): boolean {
  return AUDIO.has(extensionOf(filePath))
}

export function isImagePath(filePath: string): boolean {
  return IMAGES.has(extensionOf(filePath))
}

// Единственный источник звука плеера: обёртка над howler.js.
//
// Howler складывает вызовы во время загрузки и перемотки во внутреннюю очередь, которая может зависнуть
// (например, pause() на уже остановленном звуке не шлёт событие и очередь дальше не идёт).
// Поэтому здесь хранится желаемое состояние (играть, позиция, громкость), а в Howl оно передаётся,
// только когда он готов его принять.
import { Howl, Howler } from 'howler'
import { mediaTrackUrl } from '@shared/media'

// Electron не требует «разблокировки» звука жестом, пул заранее созданных элементов не нужен.
Howler.autoUnlock = false

const RETRY_MS = 30

// Приватные поля howler 2.2.4: публичного способа узнать их нет.
type HowlInternals = { _playLock: boolean; _sounds: { _id: number }[] }
type HowlerInternals = { _html5AudioPool: unknown[] }

export type SoundHandlers = {
  load: (durationMs: number) => void
  end: () => void
  loadError: () => void
  playError: () => void
}

/** Общая громкость плеера: ползунок и выключение звука. Затухания задаются отдельно через setFade. */
export function setOutput(level: number, muted: boolean): void {
  Howler.volume(Math.min(1, Math.max(0, level)))
  Howler.mute(muted)
}

function formatOf(filePath: string): string {
  const ext = filePath.slice(filePath.lastIndexOf('.') + 1).toLowerCase()
  return ext === 'wave' ? 'wav' : ext
}

export class PlayerSound {
  handlers: SoundHandlers | null = null
  path = ''

  private howl: Howl | null = null
  private id = 0
  private loaded = false
  private wanted = false
  private fade = 0
  private pendingSeek: number | null = null
  private resuming = false
  private timer = 0
  private readyListeners = new Set<() => void>()

  /** true, если воспроизведение не запрошено (пауза, конец трека или нет файла). */
  get paused(): boolean {
    return !this.wanted
  }

  /** Длительность в секундах; 0, пока файл не загружен. */
  get duration(): number {
    const value = this.howl && this.loaded ? this.howl.duration() : 0
    return Number.isFinite(value) ? value : 0
  }

  /** Позиция в секундах. */
  get position(): number {
    if (this.pendingSeek != null) return this.pendingSeek
    if (!this.howl || !this.loaded) return 0
    const value = this.howl.seek(this.id)
    return typeof value === 'number' ? value : 0
  }

  load(filePath: string): void {
    if (filePath === this.path && this.howl) return
    this.unload()
    this.path = filePath
    // События приходят отложенно, поэтому события уже выгруженного трека отсеиваются.
    const current = () => this.howl === howl
    const howl: Howl = new Howl({
      src: [mediaTrackUrl(filePath)],
      format: [formatOf(filePath)],
      // HTML5-режим читает файл потоком: не декодирует его целиком в память.
      html5: true,
      preload: true,
      volume: this.fade,
      onload: () => {
        if (!current()) return
        this.loaded = true
        this.id = (howl as unknown as HowlInternals)._sounds[0]!._id
        this.handlers?.load(Math.round(this.duration * 1000))
        this.sync()
        for (const listener of [...this.readyListeners]) listener()
        this.readyListeners.clear()
      },
      onseek: () => {
        if (!current()) return
        this.resuming = false
        this.sync()
      },
      onend: () => {
        if (!current()) return
        this.wanted = false
        this.handlers?.end()
      },
      onloaderror: (_id, code) => {
        // 1 = MEDIA_ERR_ABORTED: загрузку прервали сами.
        if (!current() || code === 1) return
        this.wanted = false
        this.handlers?.loadError()
      },
      onplayerror: () => {
        if (!current()) return
        this.wanted = false
        this.handlers?.playError()
      }
    })
    this.howl = howl
  }

  unload(): void {
    window.clearTimeout(this.timer)
    this.timer = 0
    const howl = this.howl
    this.howl = null
    this.path = ''
    this.id = 0
    this.loaded = false
    this.wanted = false
    this.resuming = false
    this.pendingSeek = null
    this.readyListeners.clear()
    if (!howl) return
    howl.unload()
    // Howler переиспользует <audio> из пула вместе с оставшимися на нём слушателями,
    // и при быстрой смене трека старый Howl мог бы запустить новый. Каждому треку нужен свой элемент.
    ;(Howler as unknown as HowlerInternals)._html5AudioPool.length = 0
  }

  /** Вызывает listener, когда файл готов к воспроизведению. Возвращает отмену. */
  whenReady(listener: () => void): () => void {
    if (this.loaded) listener()
    else this.readyListeners.add(listener)
    return () => {
      this.readyListeners.delete(listener)
    }
  }

  play(): void {
    if (!this.howl) return
    this.wanted = true
    this.sync()
  }

  pause(): void {
    this.wanted = false
    this.sync()
  }

  seek(seconds: number): void {
    this.pendingSeek = Math.max(0, seconds)
    this.sync()
  }

  /** Множитель затухания 0..1 поверх общей громкости. */
  setFade(value: number): void {
    this.fade = value
    if (this.available()) this.howl!.volume(value)
    else if (this.loaded) this.retry()
  }

  private available(): boolean {
    const howl = this.howl
    return Boolean(howl && this.loaded && howl.state() === 'loaded' && !(howl as unknown as HowlInternals)._playLock)
  }

  private retry(): void {
    if (this.timer) return
    this.timer = window.setTimeout(() => {
      this.timer = 0
      this.sync()
    }, RETRY_MS)
  }

  private sync(): void {
    const howl = this.howl
    if (!howl || !this.loaded) return
    // После перемотки на ходу howler сам возобновляет звук чуть позже: до этого команды не отправляем.
    if (this.resuming || !this.available()) {
      this.retry()
      return
    }
    howl.volume(this.fade)
    if (this.pendingSeek != null) {
      // Howler округляет длительность вверх до 0.1 с, отсюда запас у конца файла.
      const target = Math.min(this.pendingSeek, Math.max(0, this.duration - 0.15))
      this.pendingSeek = null
      this.resuming = howl.playing(this.id)
      howl.seek(target, this.id)
      this.retry()
      return
    }
    const active = howl.playing(this.id)
    if (this.wanted && !active) howl.play(this.id)
    else if (!this.wanted && active) howl.pause(this.id)
  }
}

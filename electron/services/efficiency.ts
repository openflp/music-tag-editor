// Режим эффективности Windows 11 (EcoQoS и низкий приоритет), как одноимённая команда в диспетчере задач.
// Включается для процессов приложения, пока окно свёрнуто или скрыто и ничего не звучит.
import { createRequire } from 'node:module'
import { getPriority, constants, release, setPriority } from 'node:os'

const PROCESS_SET_INFORMATION = 0x0200
const PROCESS_POWER_THROTTLING = 4 // PROCESS_INFORMATION_CLASS::ProcessPowerThrottling
const EXECUTION_SPEED = 0x1

export type Throttle = (pid: number, on: boolean) => boolean
export type ProcessInfo = { pid: number; name?: string }

/** Windows 11 начинается со сборки 22000. */
export function supportsEfficiency(platform: string = process.platform, version: string = release()): boolean {
  return platform === 'win32' && Number(version.split('.')[2]) >= 22000
}

/** Запись тегов не замедляем, звуковой сервис тоже: иначе возможны щелчки. */
export function efficiencyTargets(list: readonly ProcessInfo[]): number[] {
  return list.filter((item) => item.name !== 'tag-writer' && item.name !== 'Audio Service').map((item) => item.pid)
}

function loadThrottle(): Throttle {
  const koffi = createRequire(import.meta.url)('koffi')
  const kernel32 = koffi.load('kernel32.dll')
  const state = koffi.struct('POWER_THROTTLING_STATE', { Version: 'uint32', ControlMask: 'uint32', StateMask: 'uint32' })
  const open = kernel32.func('void * __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)')
  const set = kernel32.func('int __stdcall SetProcessInformation(void *process, int kind, POWER_THROTTLING_STATE *info, uint32 size)')
  const close = kernel32.func('int __stdcall CloseHandle(void *handle)')
  const size = koffi.sizeof(state)
  return (pid, on) => {
    const handle = open(PROCESS_SET_INFORMATION, 0, pid)
    if (!handle) return false
    try {
      // ControlMask = 0 возвращает управление системе.
      const mask = on ? EXECUTION_SPEED : 0
      return set(handle, PROCESS_POWER_THROTTLING, { Version: 1, ControlMask: mask, StateMask: mask }, size) !== 0
    } finally {
      close(handle)
    }
  }
}

const priorities = { get: getPriority, set: setPriority }

export function createEfficiency(list: () => readonly ProcessInfo[], load: () => Throttle = loadThrottle, priority = priorities) {
  let throttle: Throttle | undefined
  const saved = new Map<number, number>() // pid -> приоритет до включения

  return (on: boolean): void => {
    try {
      if (on) {
        throttle ??= load()
        for (const pid of efficiencyTargets(list())) {
          if (saved.has(pid)) continue
          try {
            const before = priority.get(pid)
            throttle(pid, true)
            priority.set(pid, constants.priority.PRIORITY_LOW)
            saved.set(pid, before)
          } catch (error) {
            console.error(error) // процесс мог уже завершиться
          }
        }
      } else {
        const alive = new Set(list().map((item) => item.pid))
        for (const [pid, before] of saved) {
          if (!alive.has(pid)) continue
          try {
            throttle?.(pid, false)
            priority.set(pid, before)
          } catch (error) {
            console.error(error)
          }
        }
        saved.clear()
      }
    } catch (error) {
      console.error('Efficiency mode unavailable', error)
    }
  }
}

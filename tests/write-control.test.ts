import { describe, expect, it } from 'vitest'
import { createWriteControl } from '../electron/services/write-control'
import { runJobs } from '../electron/services/run-jobs'
import { runWriteSession, type WriterChild, type WriterMessage } from '../electron/services/write-session'

describe('write control', () => {
  it('holds the gate while paused and releases it on resume', async () => {
    const control = createWriteControl('pause')
    let waited = false
    const gate = control.gate(() => {
      waited = true
      setImmediate(() => control.set('run'))
    })
    await expect(gate).resolves.toBe(true)
    expect(waited).toBe(true)
  })

  it('cancel is final and releases a paused gate', async () => {
    const control = createWriteControl('pause')
    await expect(control.gate(() => setImmediate(() => control.set('stop')))).resolves.toBe(false)
    control.set('run')
    expect(control.state()).toBe('stop')
  })
})

describe('cancel and pause of a write batch', () => {
  const jobs = [{ path: '/no/a.mp3', patch: {} }, { path: '/no/b.mp3', patch: {} }]

  it('reports every remaining file as cancelled without writing it', async () => {
    const codes: (string | undefined)[] = []
    await runJobs(jobs, () => undefined, (result) => codes.push(result.code), undefined, () => Promise.resolve(false))
    expect(codes).toEqual(['cancelled', 'cancelled'])
  })

  it('does not treat a pause as a hung writer', async () => {
    const control = createWriteControl()
    let send: (message: WriterMessage) => void = () => undefined
    let killed = false
    const child: WriterChild = {
      on: (_event, listener) => { send = listener },
      once: () => undefined,
      postMessage: () => undefined,
      kill: () => { killed = true }
    }
    const done = runWriteSession(child, [], () => undefined, 20, control)
    control.set('pause')
    send({ type: 'paused' })
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(killed).toBe(false)
    control.set('run')
    send({ type: 'done' })
    await expect(done).resolves.toEqual([])
  })
})

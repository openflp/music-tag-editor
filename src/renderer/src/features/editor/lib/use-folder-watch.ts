// Изменения на диске сразу видны в боковой панели.
import { useEffect } from 'react'
import { currentWriteEpoch, useEditor } from '@/features/editor/model/store'
import { inDir, isLocked } from '@/features/editor/model/helpers'

const DELAY_MS = 500

function looseDirs(): string {
  const { tracks, folders } = useEditor.getState()
  const dirs = new Set<string>()
  for (const { path } of tracks) {
    if (folders.some((folder) => inDir(path, folder))) continue
    const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    if (slash > 0) dirs.add(path.slice(0, slash + 1))
  }
  return [...dirs].sort().join('\n')
}

export function useFolderWatch(): void {
  const folders = useEditor((state) => state.folders)
  const tracks = useEditor((state) => state.tracks)

  useEffect(() => {
    const loose = looseDirs()
    window.musicTagEditor?.watchDirs([...folders], loose ? loose.split('\n') : [])
  }, [folders, tracks])

  useEffect(() => {
    const pending = new Set<string>()
    let timer: number | undefined
    let running = false
    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void sync(), DELAY_MS)
    }
    const sync = async () => {
      const state = useEditor.getState()
      // во время чтения и записи подождать: событие не теряется
      if (running || state.loading || isLocked(state)) return schedule()
      running = true
      const changed = [...pending]
      pending.clear()
      const epoch = currentWriteEpoch()
      try {
        await state.refreshSource(changed, true)
        // пока читали, файлы записали или переименовали, и чтение отброшено: повторяем, чтобы не потерять изменения
        if (currentWriteEpoch() !== epoch) {
          for (const dir of useEditor.getState().folders) pending.add(dir)
          schedule()
        }
        await useEditor.getState().checkLoose()
      } finally {
        running = false
      }
    }
    const stop = window.musicTagEditor?.onDirsChanged((dir) => {
      pending.add(dir)
      schedule()
    })
    return () => {
      window.clearTimeout(timer)
      stop?.()
    }
  }, [])
}

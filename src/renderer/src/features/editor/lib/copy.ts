import { useEditor } from '@/features/editor/model/store'

let busy = false

export function pathsToCopy(anchor?: string): string[] {
  const state = useEditor.getState()
  const group = Boolean(anchor && state.selected.includes(anchor) && state.selected.length > 1)
  const wanted = anchor && !group ? [anchor] : state.selected
  const wantedSet = new Set(wanted)
  const order = state.listOrder.length ? state.listOrder : state.tracks.map((track) => track.path)
  const ranked = order.filter((path) => wantedSet.has(path))
  const placed = new Set(ranked)
  const rest = wanted.filter((path) => !placed.has(path))
  return [...ranked, ...rest]
}

export async function copyTracks(kind: 'files' | 'paths', anchor?: string): Promise<void> {
  const api = window.musicTagEditor
  // отсутствующие на диске файлы не копируются
  const gone = new Set(useEditor.getState().tracks.filter((track) => track.missing).map((track) => track.path))
  const paths = pathsToCopy(anchor).filter((path) => !gone.has(path))
  if (!paths.length || !api || busy) return
  busy = true
  const notify = useEditor.getState().notify
  try {
    if (kind === 'files') await api.copyFiles(paths)
    else await api.copyText(paths.join('\n'))
    const text = kind === 'files'
      ? paths.length > 1 ? 'Файлы скопированы' : 'Файл скопирован'
      : paths.length > 1 ? 'Пути скопированы' : 'Путь скопирован'
    notify({ kind: 'ok', text })
  } catch {
    notify({ kind: 'err', text: kind === 'files' ? 'Не удалось скопировать файл' : paths.length > 1 ? 'Не удалось скопировать пути' : 'Не удалось скопировать путь' })
  } finally {
    busy = false
  }
}

export async function copySourceDir(): Promise<void> {
  const dir = useEditor.getState().sourceDir
  if (!dir) return
  await copyPlain(dir, 'Путь скопирован', 'Не удалось скопировать путь')
}

export async function copyAllPaths(): Promise<void> {
  const state = useEditor.getState()
  const paths = state.listOrder.length ? state.listOrder : state.tracks.map((track) => track.path)
  if (!paths.length) return
  await copyPlain(paths.join('\n'), paths.length > 1 ? 'Пути скопированы' : 'Путь скопирован', 'Не удалось скопировать пути')
}

export async function copyPlain(text: string, ok: string, fail: string): Promise<void> {
  const api = window.musicTagEditor
  if (!text || !api || busy) return
  busy = true
  const notify = useEditor.getState().notify
  try {
    await api.copyText(text)
    notify({ kind: 'ok', text: ok })
  } catch {
    notify({ kind: 'err', text: fail })
  } finally {
    busy = false
  }
}

/** Путь произвольной папки дерева в буфер обмена. */
export async function copyFolderPath(path: string): Promise<void> {
  if (!path) return
  await copyPlain(path, 'Путь скопирован', 'Не удалось скопировать путь')
}

/** Открыть произвольную папку дерева в проводнике. */
export async function openFolderPath(path: string): Promise<void> {
  const api = window.musicTagEditor
  if (!path || !api) return
  try {
    await api.openDir(path)
  } catch (error) {
    useEditor.getState().notify({ kind: 'err', text: error instanceof Error && error.message ? error.message : 'Не удалось открыть папку' })
  }
}

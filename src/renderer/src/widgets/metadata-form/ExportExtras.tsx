// Вкладка «Экспорт»: шаблоны, очистка имён, обложки в папки, плейлист и таблица.
import { useState } from 'react'
import type { ListRow } from '@shared/export-lists'
import { Input } from '@/components/ui/input'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'

type Template = { name: string; mask: string; directory: string }

const KEY = 'export-templates'

function loadTemplates(): Template[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((item) => typeof item?.name === 'string' && typeof item.mask === 'string' && typeof item.directory === 'string') : []
  } catch {
    return []
  }
}

// выбранные файлы, а если выбран один или ни одного — все
function exportTracks() {
  const { tracks, selected } = useEditor.getState()
  const picked = new Set(selected)
  return tracks.filter((track) => !track.error && (picked.size < 2 || picked.has(track.path)))
}

export function ExportExtras() {
  const { locale } = useI18n()
  const ru = String(locale).startsWith('ru')
  const t = (a: string, b: string) => (ru ? a : b)
  const fileMask = useEditor((state) => state.fileMask)
  const fileDir = useEditor((state) => state.fileDir)
  const clean = useEditor((state) => state.fileClean)
  const saving = useEditor((state) => state.saving)
  const empty = useEditor((state) => state.tracks.length === 0)
  const setFileMask = useEditor((state) => state.setFileMask)
  const setFileDir = useEditor((state) => state.setFileDir)
  const toggleClean = useEditor((state) => state.toggleClean)
  const notify = useEditor((state) => state.notify)
  const [templates, setTemplates] = useState(loadTemplates)
  const [name, setName] = useState('')

  const store = (next: Template[]) => {
    setTemplates(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      notify({ kind: 'err', text: t('Не удалось сохранить шаблон', 'Could not save the template') })
    }
  }

  const run = async (action: () => Promise<string | null>) => {
    try {
      const text = await action()
      if (text) notify({ kind: 'ok', text })
    } catch {
      notify({ kind: 'err', text: t('Экспорт не удался', 'Export failed') })
    }
  }

  const list = (kind: 'm3u8' | 'csv') =>
    run(async () => {
      const rows: ListRow[] = exportTracks().map(({ path, original }) => ({
        path,
        title: original.title,
        artist: original.artist,
        album: original.album,
        albumArtist: original.albumArtist,
        genre: original.genre,
        year: String(original.year ?? ''),
        trackNumber: String(original.trackNumber ?? '')
      }))
      return (await window.musicTagEditor.saveList(kind, rows)) ? t('Файл сохранён', 'File saved') : null
    })

  const covers = () =>
    run(async () => {
      const { saved, skipped } = await window.musicTagEditor.saveFolderCovers(exportTracks().map((track) => track.path))
      return t(`Обложек сохранено: ${saved}, папок пропущено: ${skipped}`, `Covers saved: ${saved}, folders skipped: ${skipped}`)
    })

  const options = [
    ['spaces', t('Пробелы → _', 'Spaces → _')],
    ['lower', t('Строчные буквы', 'Lowercase')],
    ['translit', t('Транслит', 'Transliterate')]
  ] as const

  return (
    <div className="export-extras">
      <div className="export-row">
        {templates.map((item) => (
          <span key={item.name} className="export-template">
            <button type="button" className="btn" disabled={saving} title={`${item.mask} · ${item.directory}`} onClick={() => { setFileMask(item.mask); setFileDir(item.directory) }}>
              {item.name}
            </button>
            <button type="button" className="btn" aria-label={t(`Удалить шаблон ${item.name}`, `Delete template ${item.name}`)} onClick={() => store(templates.filter((other) => other !== item))}>×</button>
          </span>
        ))}
        <div className="fld">
          <Input variant="bare" value={name} placeholder={t('Название шаблона', 'Template name')} aria-label={t('Название шаблона', 'Template name')} onChange={(event) => setName(event.target.value)} />
        </div>
        <button
          type="button"
          className="btn"
          disabled={!name.trim() || !(fileMask || fileDir)}
          onClick={() => {
            store([...templates.filter((item) => item.name !== name.trim()), { name: name.trim(), mask: fileMask, directory: fileDir }])
            setName('')
          }}
        >
          {t('Сохранить шаблон', 'Save template')}
        </button>
      </div>
      <div className="export-row">
        {options.map(([id, label]) => (
          <label key={id} className="ask-skip">
            <input type="checkbox" checked={clean.includes(id)} disabled={saving} onChange={() => toggleClean(id)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <div className="export-row">
        <button type="button" className="btn" disabled={saving || empty} onClick={() => void covers()}>{t('Сохранить cover в папки', 'Save cover to folders')}</button>
        <button type="button" className="btn" disabled={empty} onClick={() => void list('m3u8')}>{t('Плейлист .m3u8', 'Playlist .m3u8')}</button>
        <button type="button" className="btn" disabled={empty} onClick={() => void list('csv')}>{t('Таблица .csv', 'Table .csv')}</button>
      </div>
    </div>
  )
}

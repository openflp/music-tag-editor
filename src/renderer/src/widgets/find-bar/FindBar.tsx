// Поиск по странице редактора (Ctrl+F).
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { ChevronDownIcon, ChevronUpIcon, CloseIcon } from '@/shared/ui/icons'
import { clearMarks, findMatches, mark, reveal, SKIP, type Match } from './search'

/** В диалогах, палитре команд и настройках есть своя строка поиска: там Ctrl+F наш поиск не открывает. */
// Не считаются: скрытый оверлей записи (role="dialog" висит в DOM всегда, но inert) и уведомления (у них тоже role="dialog").
const DIALOGS = '[role="dialog"]:not([data-state="closed"], [inert], [data-slot="toast"]), [role="alertdialog"]:not([data-slot="toast"]), .settings-window[data-state="open"]'
/** Открытое меню или список забирает Esc себе. */
const MENUS = '[data-slot="dropdown-menu-content"], [data-slot="context-menu-content"], [data-slot="menubar-content"], [data-slot="select-content"]'
// Совпадает с --dur-2: столько длится исчезновение.
const FADE_MS = 180

export function FindBar() {
  const { pack } = useI18n()
  const [state, setState] = useState<'hidden' | 'open' | 'closing'>('hidden')
  const open = state === 'open'
  const close = () => setState('closing')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState({ total: 0, current: 0 })
  const input = useRef<HTMLInputElement>(null)
  const matches = useRef<Match[]>([])
  const current = useRef(0)

  const show = (index: number, scroll: boolean) => {
    const total = matches.current.length
    current.current = total ? (index + total) % total : 0
    mark(matches.current, current.current)
    if (scroll && total) reveal(matches.current[current.current]!)
    setFound((old) => (old.total === total && old.current === current.current ? old : { total, current: current.current }))
  }

  // повторное открытие во время исчезновения: поле уже смонтировано, autoFocus не сработает
  useEffect(() => {
    if (open) input.current?.select()
  }, [open])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // переименование, меню и диалоги сами обрабатывают Esc
        if (!open || document.querySelector(`${DIALOGS}, ${MENUS}`)) return
        if (event.target instanceof Element && event.target.closest('.rename-input')) return
        // закрывается только поиск: выделение нескольких файлов остаётся
        event.preventDefault()
        event.stopPropagation()
        setState('closing')
        return
      }
      // по физической клавише: работает и в русской раскладке
      if (event.code !== 'KeyF' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      if (document.querySelector(DIALOGS)) return
      event.preventDefault()
      setState('open')
      input.current?.select()
    }
    // capture: Esc нужно получить раньше горячих клавиш редактора
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  // по таймеру, а не по animationend: окошко уберётся, даже если анимация не сыграла
  useEffect(() => {
    if (state !== 'closing') return
    const timer = window.setTimeout(() => setState('hidden'), FADE_MS)
    return () => window.clearTimeout(timer)
  }, [state])

  useEffect(() => {
    const page = document.querySelector('.editor')
    if (!open || !page) return
    const search = (index: number, scroll: boolean) => {
      matches.current = findMatches(page, query)
      show(index, scroll)
    }
    search(0, true)
    // страница меняется (другой файл, вкладка, набор текста): пересчитываем без прокрутки
    let frame = 0
    const refresh = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => search(current.current, false))
    }
    const outside = (node: Node) => !(node instanceof Element ? node : node.parentElement)?.closest(SKIP)
    // плеер обновляется постоянно: его изменения не повод искать заново
    const observer = new MutationObserver((records) => {
      if (records.some((record) => outside(record.target))) refresh()
    })
    observer.observe(page, { subtree: true, childList: true, characterData: true })
    page.addEventListener('input', refresh)
    // значения полей меняются свойством, без мутаций DOM (другой трек, отмена): следим за состоянием
    const offStore = useEditor.subscribe(refresh)
    return () => {
      cancelAnimationFrame(frame)
      offStore()
      observer.disconnect()
      page.removeEventListener('input', refresh)
      clearMarks()
    }
  }, [open, query])

  if (state === 'hidden') return null
  const step = (by: number) => show(current.current + by, true)

  return (
    <div className="find-bar" role="search" data-state={state} inert={!open}>
      <input
        ref={input}
        autoFocus
        spellCheck={false}
        aria-label={pack.findPlaceholder}
        placeholder={pack.findPlaceholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
          }
        }}
      />
      <small role="status">{query ? `${found.total ? found.current + 1 : 0}/${found.total}` : ''}</small>
      <button type="button" className="icon-btn" aria-label={pack.findPrev} disabled={!found.total} onClick={() => step(-1)}><ChevronUpIcon /></button>
      <button type="button" className="icon-btn" aria-label={pack.findNext} disabled={!found.total} onClick={() => step(1)}><ChevronDownIcon /></button>
      <button type="button" className="icon-btn x-round" aria-label={pack.close} onClick={close}><CloseIcon /></button>
    </div>
  )
}

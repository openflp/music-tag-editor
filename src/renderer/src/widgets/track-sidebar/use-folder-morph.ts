import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useEditor } from '@/features/editor/model/store'
import { measureFades } from '@/shared/ui/fade-text'
import { ROW, toggledOne, type Row } from './list-model'
import { rowGhost } from './row-ghost'

// Раскрытие и сворачивание папки: содержимое выезжает из-под строки папки (или уезжает под неё),
// строки ниже едут вместе с его нижним краем. Высота строк не меняется, поэтому текст не сплющивается.

const MOVE_MS = 170
// размытие уезжающего блока — как у сворачиваемых блоков «Основное» (.settings-collapse)
const BLUR = 'blur(6px)'
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'

type Snapshot = { ids: string[]; rows: Map<string, { top: number; node: HTMLElement }> }

export function useFolderMorph({ view, listRef, windowRef, orderRef, sync }: {
  view: string
  listRef: RefObject<HTMLDivElement | null>
  windowRef: RefObject<HTMLUListElement | null>
  orderRef: RefObject<readonly Row[]>
  sync: () => void
}): void {
  const snapshot = useRef<Snapshot | null>(null)
  const stage = useRef<'sync' | 'play'>('sync')
  const running = useRef<Animation[]>([])
  const ghosts = useRef<HTMLElement[]>([])
  const hiddenRows = useRef<HTMLElement[]>([])
  const viewRef = useRef(view)
  viewRef.current = view
  const [, setPass] = useState(0)

  const reveal = () => {
    for (const row of hiddenRows.current) row.style.visibility = ''
    hiddenRows.current = []
  }

  const clear = () => {
    reveal()
    for (const run of running.current) run.cancel()
    for (const ghost of ghosts.current) ghost.remove()
    running.current = []
    ghosts.current = []
  }

  // Снимок снимается в момент переключения папки, пока в DOM ещё старые строки.
  useLayoutEffect(
    () =>
      useEditor.subscribe((state, previous) => {
        if (viewRef.current !== 'tree' || state.closed === previous.closed || !toggledOne(previous.closed, state.closed)) return
        const win = windowRef.current
        if (!win) return
        const rows: Snapshot['rows'] = new Map()
        for (const el of win.querySelectorAll<HTMLElement>('li [data-row-id]')) {
          const node = el.closest('li')
          if (node && el.dataset.rowId) rows.set(el.dataset.rowId, { top: node.getBoundingClientRect().top, node })
        }
        clear()
        stage.current = 'sync'
        snapshot.current = { ids: (orderRef.current ?? []).map((row) => row.id), rows }
      }),
    []
  )

  useEffect(() => clear, [])

  useLayoutEffect(() => {
    const shot = snapshot.current
    const list = listRef.current
    const win = windowRef.current
    const canvas = win?.parentElement
    if (!shot || !list || !win || !canvas) return

    if (stage.current === 'sync') {
      // Строки ниже могли ещё не отрисоваться: сначала обновляем окно, играем после этого коммита.
      stage.current = 'play'
      sync()
      setPass((pass) => pass + 1)
      return
    }

    snapshot.current = null
    stage.current = 'sync'
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ids = (orderRef.current ?? []).map((row) => row.id)
    const before = new Set(shot.ids)
    const after = new Set(ids)
    const opening = ids.length > shot.ids.length
    const full = opening ? ids : shot.ids
    const other = opening ? before : after
    const first = full.findIndex((id) => !other.has(id))
    if (first < 1) return
    const anchor = full[first - 1]!
    const at = ids.indexOf(anchor)
    if (at < 0) return
    let count = 0
    while (first + count < full.length && !other.has(full[first + count]!)) count += 1

    const origin = canvas.getBoundingClientRect().top
    const topOf = (index: number) => origin + index * ROW
    const blockTop = topOf(at + 1)
    const space = list.getBoundingClientRect().bottom - blockTop
    // Только целые строки: копии уходящих строк не обрезаются снизу, и при дробной высоте
    // последняя из них наезжала бы на строки, которые подъезжают следом.
    const height = Math.min(count * ROW, Math.max(1, Math.ceil(space / ROW)) * ROW)
    const capped = count * ROW > height
    // сдвиг самой папки (прокрутку у нижнего края поджимает браузер)
    const drift = (shot.rows.get(anchor)?.top ?? topOf(at)) - topOf(at)

    const play = (el: Element, frames: Keyframe[]) => {
      const run = el.animate(frames, { duration: MOVE_MS, easing: EASE, fill: 'backwards' })
      running.current.push(run)
      return run
    }
    const slide = (el: Element, from: number, to = 0) => {
      if (from !== to) play(el, [{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }])
    }
    // FadeText измеряет новые строки позже, и затемнение справа появлялось уже после анимации.
    measureFades(win)

    // Окно под строкой папки: всё, что выходит за него, обрезает раскладка. Анимированный clip-path
    // мог отставать от движения, и тогда строки и их линии заезжали на саму папку.
    let box: HTMLDivElement | null = null
    const clipBox = (): HTMLDivElement => {
      if (box) return box
      const made = document.createElement('div')
      box = made
      Object.assign(made.style, { position: 'absolute', left: '0', right: '0', top: `${blockTop - origin}px`, height: `${height}px`, overflow: 'hidden', pointerEvents: 'none' })
      canvas.append(made)
      ghosts.current.push(made)
      // окно едет вместе со строкой папки, если прокрутку поджало
      slide(made, drift)
      // Окно убирается и настоящие строки показываются одним действием: иначе на кадр они накладываются
      // друг на друга, и полупрозрачные направляющие линии вспыхивают ярче.
      play(made, [{ opacity: 1 }, { opacity: 1 }]).onfinish = () => {
        made.remove()
        reveal()
      }
      return made
    }
    const ghost = (node: HTMLElement, parent: HTMLElement, top: number) => {
      const copy = rowGhost(node, parent, top)
      ghosts.current.push(copy)
      return copy
    }
    // Копия въезжает в окно или выезжает из него и удаляется по окончании.
    const move = (copy: HTMLElement, from: number, to: number) => {
      play(copy, [{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }]).onfinish = () => copy.remove()
    }

    for (const node of win.querySelectorAll<HTMLElement>(':scope > li')) {
      const id = node.querySelector<HTMLElement>('[data-row-id]')?.dataset.rowId
      const index = id ? ids.indexOf(id) : -1
      if (!id || index < 0) continue
      if (index <= at) slide(node, drift)
      else if (opening && index < first + count) {
        const offset = (index - first) * ROW
        if (offset >= height) continue
        // Из-под папки выезжает копия, сама строка до конца анимации прозрачна.
        play(ghost(node, clipBox(), offset), [{ translate: `0 ${-height}px` }, { translate: '0 0' }])
        node.style.visibility = 'hidden'
        hiddenRows.current.push(node)
      } else {
        const old = shot.rows.get(id)
        // Ограничиваем только ход самого блока: сдвиг прокрутки (drift) добавляется сверху, как у копий.
        const moved = old ? old.top - topOf(index) - drift : opening ? -height : height
        slide(node, Math.max(-height, Math.min(height, moved)) + drift)
      }
    }

    for (const [id, old] of shot.rows) {
      const index = shot.ids.indexOf(id)
      if (index < first) continue
      if (!opening && index < first + count) {
        const offset = (index - first) * ROW
        if (offset >= height) continue
        const copy = ghost(old.node, clipBox(), offset)
        play(copy, [{ translate: '0 0' }, { translate: `0 ${-height}px` }])
        // Линии гаснут раньше, чем заканчивается сворачивание: в конце плавного хода строки уже почти стоят,
        // и чёткие линии, пропадающие вместе с копией, выглядели как мигание.
        running.current.push(copy.animate([{ opacity: getComputedStyle(copy, '::before').opacity }, { opacity: 0 }], { duration: MOVE_MS * 0.4, fill: 'forwards', pseudoElement: '::before' }))
        // Размывается только содержимое строки: направляющие линии (li::before) не размываются.
        // При раскрытии эффекта нет: появление из прозрачности выглядело как мигание.
        const content = copy.querySelector('.track-clip')
        if (content) play(content, [{ filter: 'blur(0px)', opacity: 1 }, { filter: BLUR, opacity: 0 }])
      } else if (opening && capped && after.has(id)) {
        // Папка больше экрана: прежние нижние строки уезжают вниз за край, а не пропадают разом.
        move(ghost(old.node, canvas, old.top - origin), 0, height - drift)
      }
    }
  })
}

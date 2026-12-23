// Сворачиваемые и переставляемые разделы вкладок «Информация», «Теги» и «Экспорт».
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Collapse } from '@/shared/ui/collapse'
import { ChevronRightIcon, GripIcon } from '@/shared/ui/icons'
import { useI18n } from '@/shared/i18n'

interface Options<T extends string> {
  ids: readonly T[]
  /** `mte.<name>.order` и `mte.<name>.closed` в localStorage */
  name: string
}

function readIds<T extends string>(key: string, ids: readonly T[]): T[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(raw)) return []
    return [...new Set(raw.filter((id): id is T => ids.includes(id as T)))]
  } catch {
    return []
  }
}

function store(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage can be unavailable */
  }
}

export function useSections<T extends string>({ ids, name }: Options<T>) {
  const orderKey = `mte.${name}.order`
  const closedKey = `mte.${name}.closed`
  // Свой MIME, а не text/plain: иначе при отпускании над полем ввода туда вставился бы id раздела,
  // а App.dropInfo по пустому/чужому набору types не примет перетаскивание за файловое.
  const mime = `application/x-mte-${name}-section`
  const [order, setOrder] = useState<T[]>(() => {
    const saved = readIds(orderKey, ids)
    return [...saved, ...ids.filter((id) => !saved.includes(id))]
  })
  const [closed, setClosed] = useState<T[]>(() => readIds(closedKey, ids))
  const [dragId, setDragId] = useState<T | null>(null)
  const [overId, setOverId] = useState<T | null>(null)
  const [settle, setSettle] = useState(0)
  useEffect(() => store(orderKey, order), [orderKey, order])
  useEffect(() => store(closedKey, closed), [closedKey, closed])
  // после перестановки с клавиатуры DOM-узел раздела переезжает и теряет фокус: возвращаем его на ручку
  const refocus = useRef<T | null>(null)
  useLayoutEffect(() => {
    const id = refocus.current
    if (!id) return
    refocus.current = null
    document.querySelector<HTMLElement>(`[data-section-grip="${name}:${id}"]`)?.focus()
  }, [name, order])

  const place = (from: T, to: T) => {
    setOrder((current) => {
      if (from === to || !current.includes(from) || !current.includes(to)) return current
      const next = current.filter((id) => id !== from)
      next.splice(current.indexOf(to), 0, from)
      return next
    })
  }
  const endDrag = () => {
    setDragId(null)
    setOverId(null)
  }

  return {
    name,
    mime,
    order,
    closed,
    dragId,
    overId,
    settle,
    refocus,
    place,
    endDrag,
    setDragId,
    setOverId,
    isOpen: (id: T) => !closed.includes(id),
    toggle: (id: T) => setClosed((now) => (now.includes(id) ? now.filter((item) => item !== id) : [...now, id])),
    expandAll: () => setClosed([]),
    collapseAll: () => setClosed([...ids]),
    resetOrder: () => setOrder([...ids]),
    bumpSettle: () => setSettle((value) => value + 1)
  }
}

export function Section<T extends string>({ id, title, sections, children }: { id: T; title: string; sections: ReturnType<typeof useSections<T>>; children: ReactNode }) {
  const { pack } = useI18n()
  const { name, mime, order, dragId, overId, refocus, place, endDrag, setDragId, setOverId } = sections
  const open = sections.isOpen(id)
  // линия показывает, куда встанет раздел: при переносе вверх — над целью, вниз — под ней
  const overClass = dragId && overId === id && dragId !== id ? (order.indexOf(dragId) > order.indexOf(id) ? 'over-before' : 'over-after') : ''
  return (
    <section
      data-section={id}
      className={['info-section', dragId === id ? 'dragging' : '', overClass].filter(Boolean).join(' ')}
      onDragOver={(event) => {
        if (!dragId || !event.dataTransfer.types.includes(mime)) return
        event.preventDefault()
        // preload (window dragover) выставляет dropEffect = 'copy' для любого драга и при
        // effectAllowed = 'move' отменял бы drop. Не даём событию дойти до window.
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
        if (overId !== id) setOverId(id)
      }}
      onDrop={(event) => {
        if (!dragId || !event.dataTransfer.types.includes(mime)) return
        event.preventDefault()
        event.stopPropagation()
        place(dragId, id)
        endDrag()
      }}
    >
      <div className="info-section-head">
        <button type="button" className="info-section-toggle" aria-expanded={open} onClick={() => sections.toggle(id)}>
          <ChevronRightIcon className={open ? 'info-chevron open' : 'info-chevron'} />
          <span>{title}</span>
        </button>
        <button
          type="button"
          className="info-grip"
          data-section-grip={`${name}:${id}`}
          draggable
          aria-label={pack.infoMoveSection}
          onDragStart={(event) => {
            event.stopPropagation()
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData(mime, id)
            const host = event.currentTarget.closest('.info-section')
            if (host) event.dataTransfer.setDragImage(host, 20, 16)
            // состояние ставим после снимка drag-образа, иначе он снимется уже с .dragging (opacity .45)
            window.setTimeout(() => setDragId(id), 0)
          }}
          onDragEnd={endDrag}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            const next = order[order.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)]
            if (!next) return
            refocus.current = id
            place(id, next)
          }}
        >
          <GripIcon />
        </button>
      </div>
      <Collapse open={open} innerClassName="info-section-body" onSettled={sections.bumpSettle}>
        {children}
      </Collapse>
    </section>
  )
}

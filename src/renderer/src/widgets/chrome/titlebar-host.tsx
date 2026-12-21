// Хосты в регионах заголовка окна: создание и размещение React-кнопок внутри custom-electron-titlebar.
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { TITLEBAR_CENTER_ID, TITLEBAR_LEFT_ID, TITLEBAR_RIGHT_ID, ensureTitlebarRegions } from '@shared/titlebar'

type Placement = 'after-icon' | 'after-menu' | 'before-controls' | 'center' | 'sidebar-end'

function titlebarRoot(): HTMLElement | null {
  const bar = document.querySelector('.cet-titlebar')
  if (!(bar instanceof HTMLElement)) return null
  ensureTitlebarRegions(bar)
  return bar
}

function ensureHost(id: string, placement: Placement): HTMLElement | null {
  const existing = document.getElementById(id)
  if (existing) return existing
  if (!titlebarRoot()) return null
  const host = document.createElement('div')
  host.id = id
  // Вид списка (дерево / список) лежит в правом регионе: он последний в DOM, а области -webkit-app-region
  // пересчитываются в порядке DOM (позже стоящий drag перекрывает раньше стоящий no-drag). Если оставить кнопку
  // в левом регионе, drag-прямоугольник центральной колонки (она идёт после левой) перекрывает её, и клик
  // превращается в перетаскивание окна. Позиция у кнопки fixed, так что её место определяет CSS, а не регион.
  if (placement === 'sidebar-end') {
    const right = document.getElementById(TITLEBAR_RIGHT_ID)
    if (!(right instanceof HTMLElement)) return null
    right.append(host)
    return host
  }
  if (placement === 'center') {
    const center = document.getElementById(TITLEBAR_CENTER_ID)
    if (!(center instanceof HTMLElement)) return null
    center.append(host)
    return host
  }
  if (placement === 'before-controls') {
    const right = document.getElementById(TITLEBAR_RIGHT_ID)
    if (!(right instanceof HTMLElement)) return null
    const controls = right.querySelector('.cet-window-controls')
    if (controls) controls.before(host)
    else right.append(host)
    return host
  }
  const left = document.getElementById(TITLEBAR_LEFT_ID)
  if (!(left instanceof HTMLElement)) return null
  const menu = placement === 'after-menu' ? document.getElementById('mte-titlebar-menu-host') : null
  if (menu) {
    menu.after(host)
    return host
  }
  const icon = left.querySelector('.cet-icon, .window-appicon')
  if (icon) icon.after(host)
  else left.append(host)
  return host
}

export function TitlebarHost({ id, placement, children }: { id: string; placement: Placement; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    let cancelled = false
    const attach = () => {
      if (cancelled) return false
      const next = ensureHost(id, placement)
      if (!next) return false
      setHost(next)
      return true
    }
    if (attach()) {
      return () => {
        cancelled = true
      }
    }
    const observer = new MutationObserver(() => {
      if (attach()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [id, placement])
  if (!host) return null
  return createPortal(children, host)
}

// cet создаёт .cet-titlebar асинхронно (DOMContentLoaded), а эффекты React могут сработать раньше:
// ждём появления панели, а не выходим молча.
export function whenTitlebar(run: (bar: HTMLElement) => (() => void) | void): () => void {
  let cleanup: (() => void) | void
  let observer: MutationObserver | null = null
  const attempt = (): boolean => {
    const bar = document.querySelector('.cet-titlebar')
    if (!(bar instanceof HTMLElement)) return false
    cleanup = run(bar)
    return true
  }
  if (!attempt()) {
    observer = new MutationObserver(() => {
      if (attempt()) {
        observer?.disconnect()
        observer = null
      }
    })
    observer.observe(document.documentElement, { childList: true, subtree: true })
  }
  return () => {
    observer?.disconnect()
    cleanup?.()
  }
}

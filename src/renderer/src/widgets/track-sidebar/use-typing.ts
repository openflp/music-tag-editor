import { useEffect, useState } from 'react'

const isField = (el: Element | null): boolean =>
  el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit'].includes(el.type)))

/** true, пока курсор стоит в текстовом поле. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let down = false
    let timer = 0
    // Пока кнопка мыши зажата, состояние не меняем: иначе строки переедут между pointerdown и click.
    const later = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (!down) setTyping(isField(document.activeElement))
      }, 0)
    }
    const press = () => {
      down = true
    }
    const release = () => {
      down = false
      later()
    }
    const events = [['pointerdown', press], ['pointerup', release], ['pointercancel', release], ['dragend', release], ['focusin', later], ['focusout', later]] as const
    for (const [name, handler] of events) document.addEventListener(name, handler, true)
    window.addEventListener('blur', release)
    return () => {
      window.clearTimeout(timer)
      for (const [name, handler] of events) document.removeEventListener(name, handler, true)
      window.removeEventListener('blur', release)
    }
  }, [])
  return typing
}

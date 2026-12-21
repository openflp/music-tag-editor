import { isMac } from './platform'

type OutsideEvent = { detail: { originalEvent: Event }; preventDefault: () => void }

/** Меню, которые открываются поверх поповера с поиском: правка (undo/redo/вырезать…), контекстные и выпадающие меню. */
const MENU_SELECTOR = '.menu-edit, [data-slot="dropdown-menu-content"], [data-slot="context-menu-content"]'

/**
 * onInteractOutside для поповеров со строкой поиска (история undo/redo, история значений поля).
 * Поповер не закрывается, когда пользователь открывает другое меню:
 * — нажатие правой кнопкой (в том числе по самому полю поиска, где открывается меню правки);
 * — фокус ушёл в открывшееся меню.
 * Обычный клик мимо и Escape закрывают поповер как раньше.
 */
export function keepOpenForMenus(event: OutsideEvent): void {
  const original = event.detail.originalEvent
  if (original instanceof PointerEvent || original instanceof MouseEvent) {
    const secondary = original.button === 2 || (isMac && original.button === 0 && original.ctrlKey)
    if (secondary) event.preventDefault()
    return
  }
  if (original instanceof FocusEvent && original.target instanceof Element && original.target.closest(MENU_SELECTOR)) {
    event.preventDefault()
  }
}

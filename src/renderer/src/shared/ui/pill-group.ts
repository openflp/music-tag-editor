// Таблетка под кнопками группы (.pill-group). Скользит только между кнопками: при первом наведении появляется сразу на месте,
// при уходе курсора гаснет там же, где была.
export function movePill(group: HTMLElement, target: EventTarget) {
  const button = target instanceof Element ? target.closest('button') : null
  // события из порталов (меню истории) тоже всплывают сюда: берём только кнопки самой группы
  if (!button || button.disabled || !group.contains(button)) return
  group.toggleAttribute('data-slide', group.hasAttribute('data-on'))
  group.style.setProperty('--pill-x', `${button.offsetLeft - 2}px`)
  group.setAttribute('data-on', '')
}

export function hidePill(group: HTMLElement) {
  group.removeAttribute('data-on')
  group.removeAttribute('data-slide')
}

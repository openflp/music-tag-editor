/** Совпадение: кусок текста на странице или поле ввода, в значении которого есть запрос. */
export type Match = Range | HTMLInputElement | HTMLTextAreaElement

const isField = (node: Node): node is HTMLInputElement | HTMLTextAreaElement =>
  node instanceof HTMLTextAreaElement || (node instanceof HTMLInputElement && ['text', 'search', 'url', ''].includes(node.type))

// Не страница: плеер, сами окошки и уведомления.
export const SKIP = '.player, .find-bar, .zoom-bubble, [data-slot="toast-viewport"]'

export function findMatches(root: Element, query: string): Match[] {
  const needle = query.toLocaleLowerCase()
  if (!needle) return []
  const matches: Match[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node instanceof Element ? node : node.parentElement
    if (!element?.checkVisibility() || element.closest(`[inert], ${SKIP}`)) continue
    if (isField(node)) {
      if (node.value.toLocaleLowerCase().includes(needle)) matches.push(node)
    } else if (node instanceof Text && !element.closest('textarea')) {
      const text = node.data.toLocaleLowerCase()
      for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) {
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + needle.length)
        matches.push(range)
      }
    }
  }
  return matches
}

export function clearMarks(): void {
  CSS.highlights.delete('find')
  CSS.highlights.delete('find-current')
  for (const node of document.querySelectorAll('[data-find]')) node.removeAttribute('data-find')
}

export function mark(matches: Match[], current: number): void {
  clearMarks()
  const ranges: Range[] = []
  matches.forEach((match, index) => {
    if (!(match instanceof Range)) match.setAttribute('data-find', index === current ? 'current' : '')
    else if (index === current) CSS.highlights.set('find-current', new Highlight(match))
    else ranges.push(match)
  })
  CSS.highlights.set('find', new Highlight(...ranges))
}

export function reveal(match: Match): void {
  const element = match instanceof Range ? match.startContainer.parentElement : match
  element?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

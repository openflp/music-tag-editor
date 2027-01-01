import { canRedoHistory, canUndoHistory, newHistory, recordEdit, recordRedo, recordUndo, syncHistory, type EditHistory } from './edit-history'

export type EditActions = {
  undo: () => void
  redo: () => void
  cut: () => void
  copy: () => void
  paste: () => void
  remove: () => void
  selectAll: () => void
  canUndo: boolean
  canRedo: boolean
  canCut: boolean
  canCopy: boolean
  canPaste: boolean
  canRemove: boolean
  canSelectAll: boolean
  /** Текст нельзя менять: в меню только «Копировать» и «Выделить всё». */
  readOnly?: boolean
}

const TEXT = new Set(['text', 'search', 'url', 'tel', 'password', 'email', 'number'])

function command(name: string, value?: string): void {
  document.execCommand(name, false, value)
}

// История отката по каждому полю (см. edit-history.ts). Ведётся на лету по событиям ввода.
const histories = new WeakMap<HTMLElement, EditHistory>()

function valueOf(el: HTMLElement): string {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.innerHTML
}

function historyOf(el: HTMLElement): EditHistory {
  const now = valueOf(el)
  const known = histories.get(el)
  const next = known ? syncHistory(known, now) : newHistory(now)
  if (next !== known) histories.set(el, next)
  return next
}

if (typeof document !== 'undefined') {
  // До первой правки запоминаем исходное значение, чтобы было с чем сравнивать.
  document.addEventListener('focusin', (event) => {
    if (event.target instanceof HTMLElement) historyOf(event.target)
  }, true)
  document.addEventListener('input', (event) => {
    const el = event.target
    if (!(el instanceof HTMLElement)) return
    const known = histories.get(el)
    const now = valueOf(el)
    const type = (event as InputEvent).inputType
    if (!known) {
      // фокуса до первого ввода не было (редко): исходного значения нет, считаем правкой от пустого
      histories.set(el, recordEdit(newHistory(''), now))
      return
    }
    histories.set(el, type === 'historyUndo' ? recordUndo(known, now) : type === 'historyRedo' ? recordRedo(known, now) : recordEdit(known, now))
  }, true)
}

/** Действия, одинаковые для обычных и форматируемых полей: фокус и команда браузера. */
function commandActions(focus: () => void) {
  const run = (name: string) => () => {
    focus()
    command(name)
  }
  return { undo: run('undo'), redo: run('redo'), cut: run('cut'), copy: run('copy'), remove: run('delete') }
}

function inputActions(el: HTMLInputElement | HTMLTextAreaElement): EditActions {
  const readOnly = el.readOnly
  const start = el.selectionStart ?? 0
  const end = el.selectionEnd ?? 0
  const direction = el.selectionDirection ?? 'none'
  const picked = end > start
  const history = historyOf(el)
  // В поле пароля браузер не даёт копировать и вырезать.
  const secret = el instanceof HTMLInputElement && el.type === 'password'
  const focus = () => {
    el.focus()
    el.setSelectionRange(start, end, direction)
  }
  return {
    readOnly,
    canUndo: !readOnly && canUndoHistory(history),
    canRedo: !readOnly && canRedoHistory(history),
    canCut: picked && !readOnly && !secret,
    canCopy: picked && !secret,
    canPaste: !readOnly,
    canRemove: picked && !readOnly,
    // Уже выделено всё: «Выделить всё» ничего не изменит.
    canSelectAll: el.value.length > 0 && !(start === 0 && end === el.value.length),
    ...commandActions(focus),
    paste: () => {
      focus()
      void navigator.clipboard.readText().then((text) => {
        focus()
        if (text) command('insertText', text)
      }).catch(() => {
        focus()
        command('paste')
      })
    },
    selectAll: () => {
      const apply = () => {
        el.focus({ preventScroll: true })
        const end = el.value.length
        try {
          el.setSelectionRange(0, end)
        } catch {
          el.select()
        }
      }
      apply()
      requestAnimationFrame(apply)
    }
  }
}

function richActions(el: HTMLElement): EditActions {
  const selection = window.getSelection()
  const picked = Boolean(selection && !selection.isCollapsed && el.contains(selection.anchorNode))
  const focus = () => el.focus()
  const history = historyOf(el)
  const text = el.textContent ?? ''
  return {
    canUndo: canUndoHistory(history),
    canRedo: canRedoHistory(history),
    canCut: picked,
    canCopy: picked,
    canPaste: true,
    canRemove: picked,
    canSelectAll: text.length > 0 && !(picked && (selection?.toString().length ?? 0) >= text.length),
    ...commandActions(focus),
    paste: () => {
      focus()
      command('paste')
    },
    selectAll: () => {
      const apply = () => {
        focus()
        command('selectAll')
      }
      apply()
      requestAnimationFrame(apply)
    }
  }
}

/** Нередактируемый текст (журнал): копируется то, что было выделено в момент вызова меню. */
function staticActions(el: HTMLElement): EditActions {
  const selection = window.getSelection()
  const range = selection && !selection.isCollapsed && el.contains(selection.anchorNode) && el.contains(selection.focusNode)
    ? selection.getRangeAt(0).cloneRange()
    : null
  const select = (next: Range) => {
    el.focus({ preventScroll: true })
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(next)
  }
  const none = () => {}
  return {
    readOnly: true,
    undo: none, redo: none, cut: none, paste: none, remove: none,
    canUndo: false, canRedo: false, canCut: false, canPaste: false, canRemove: false,
    canCopy: range !== null,
    canSelectAll: (el.textContent ?? '').length > 0,
    copy: () => {
      if (!range) return
      select(range)
      command('copy')
    },
    selectAll: () => {
      const all = document.createRange()
      all.selectNodeContents(el)
      select(all)
      requestAnimationFrame(() => select(all))
    }
  }
}

export type EditHit = { actions: EditActions; field: HTMLElement }

export function editHitFrom(target: EventTarget | null): EditHit | null {
  let field: HTMLInputElement | HTMLTextAreaElement | null = null
  let rich: HTMLElement | null = null
  let node: Node | null = target instanceof Node ? target : null
  while (node) {
    if (node instanceof HTMLElement) {
      if (!field && (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement)) {
        const type = node instanceof HTMLInputElement ? (node.type || 'text').toLowerCase() : 'text'
        if (node instanceof HTMLTextAreaElement || TEXT.has(type)) field = node
      }
      if (!rich && node.isContentEditable && node.getAttribute('contenteditable') !== 'false') rich = node
    }
    node = node.parentNode
  }
  if (field) return field.disabled ? null : { actions: inputActions(field), field }
  if (rich) return { actions: richActions(rich), field: rich }
  const plain = target instanceof Node ? (target instanceof Element ? target : target.parentElement)?.closest<HTMLElement>('[data-readonly-text]') : null
  if (plain) return { actions: staticActions(plain), field: plain }
  return null
}

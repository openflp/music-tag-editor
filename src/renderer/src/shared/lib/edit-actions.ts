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
}

const hosts = new WeakMap<HTMLElement, () => EditActions>()
const TEXT = new Set(['text', 'search', 'url', 'tel', 'password', 'email', 'number'])

export function registerEditHost(el: HTMLElement, get: () => EditActions): () => void {
  hosts.set(el, get)
  return () => {
    hosts.delete(el)
  }
}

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
    canUndo: !readOnly && canUndoHistory(history),
    canRedo: !readOnly && canRedoHistory(history),
    canCut: picked && !readOnly && !secret,
    canCopy: picked && !secret,
    canPaste: !readOnly,
    canRemove: picked && !readOnly,
    // Уже выделено всё: «Выделить всё» ничего не изменит.
    canSelectAll: el.value.length > 0 && !(start === 0 && end === el.value.length),
    undo: () => {
      focus()
      command('undo')
    },
    redo: () => {
      focus()
      command('redo')
    },
    cut: () => {
      focus()
      command('cut')
    },
    copy: () => {
      focus()
      command('copy')
    },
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
    remove: () => {
      focus()
      command('delete')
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
    undo: () => {
      focus()
      command('undo')
    },
    redo: () => {
      focus()
      command('redo')
    },
    cut: () => {
      focus()
      command('cut')
    },
    copy: () => {
      focus()
      command('copy')
    },
    paste: () => {
      focus()
      command('paste')
    },
    remove: () => {
      focus()
      command('delete')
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

export type EditHit = { actions: EditActions; field: HTMLElement }

export function editHitFrom(target: EventTarget | null): EditHit | null {
  let field: HTMLInputElement | HTMLTextAreaElement | null = null
  let rich: HTMLElement | null = null
  let node: Node | null = target instanceof Node ? target : null
  while (node) {
    if (node instanceof HTMLElement) {
      const host = hosts.get(node)
      if (host) return { actions: host(), field: node }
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
  return null
}

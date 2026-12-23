import * as React from "react"
import { cn } from "cn"

/** Тень по краям поля: показывается только с той стороны, где текст уходит за границу.
 *  Прокрутка внутри <input> не создаёт scroll-timeline, поэтому состояние считается в JS
 *  и передаётся в CSS через data-fade-l / data-fade-r (см. «ТЕНЬ ПО КРАЮ У INPUT» в styles/20-preview.css). */
function updateFade(el: HTMLInputElement) {
  const max = el.scrollWidth - el.clientWidth
  const left = max > 1 && el.scrollLeft > 1
  const right = max > 1 && el.scrollLeft < max - 1
  const l = left ? "true" : "false"
  const r = right ? "true" : "false"
  if (el.dataset.fadeL !== l) el.dataset.fadeL = l
  if (el.dataset.fadeR !== r) el.dataset.fadeR = r
}

function Input({ className, variant, type, ref, ...props }: React.ComponentProps<"input"> & { variant?: "bare" })  {
  const innerRef = React.useRef<HTMLInputElement | null>(null)

  const setRef = React.useCallback(
    (node: HTMLInputElement | null) => {
      innerRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = node
    },
    [ref]
  )

  // Значение могло измениться программно: пересчитываем после каждой отрисовки.
  React.useEffect(() => {
    if (innerRef.current) updateFade(innerRef.current)
  })

  React.useEffect(() => {
    const el = innerRef.current
    if (!el) return

    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      // Каретка и выделение сдвигают scrollLeft уже после события, поэтому читаем в следующем кадре.
      frame = requestAnimationFrame(() => updateFade(el))
    }

    const onSelectionChange = () => {
      if (document.activeElement === el) schedule()
    }

    const events = ["scroll", "input", "keydown", "keyup", "select", "focus", "blur", "pointerdown", "pointermove", "pointerup"] as const
    for (const name of events) el.addEventListener(name, schedule, { passive: true })
    document.addEventListener("selectionchange", onSelectionChange)

    const observer = new ResizeObserver(schedule)
    observer.observe(el)

    schedule()

    return () => {
      cancelAnimationFrame(frame)
      for (const name of events) el.removeEventListener(name, schedule)
      document.removeEventListener("selectionchange", onSelectionChange)
      observer.disconnect()
    }
  }, [])

  return (
    <input
      ref={setRef}
      type={type}
      data-slot="input"
      data-fade-l="false"
      data-fade-r="false"
      className={variant === "bare" ? className : cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
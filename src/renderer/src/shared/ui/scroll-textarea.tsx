// Многострочное поле с нашим ползунком и нашей ручкой растягивания вместо системных.
import { useRef, type ComponentProps, type PointerEvent, type RefObject } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { ResizeIcon } from '@/shared/ui/icons'

const MIN_HEIGHT = 32

export function ScrollTextarea(props: Omit<ComponentProps<'textarea'>, 'ref' | 'value'> & { value: string }) {
  const drag = useRef<{ y: number; height: number } | null>(null)

  const start = (field: HTMLTextAreaElement | null) => (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0 || !field) return
    event.preventDefault() // фокус и выделение в поле не меняются, как у системной ручки
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { y: event.clientY, height: field.offsetHeight }
  }
  const stop = () => {
    drag.current = null
  }

  return (
    // watch={value}: при вводе размер поля не меняется, ползунок надо пересчитать по тексту
    <AxisScroll className="scroll-area" watch={props.value}>
      {(body) => {
        const ref = body as unknown as RefObject<HTMLTextAreaElement | null>
        return (
          <>
            <Textarea variant="bare" {...props} ref={ref} />
            <span
              className="scroll-area-resize"
              aria-hidden="true"
              onPointerDown={(event) => start(ref.current)(event)}
              onPointerMove={(event) => {
                if (!drag.current || !ref.current) return
                ref.current.style.height = `${Math.max(MIN_HEIGHT, drag.current.height + event.clientY - drag.current.y)}px`
              }}
              onPointerUp={stop}
              onLostPointerCapture={stop}
            >
              <ResizeIcon />
            </span>
          </>
        )
      }}
    </AxisScroll>
  )
}

// Отдельный виджет: группа кнопок toolbar в «пилюле» со скользящей подсветкой под курсором или фокусом.
import type { ReactNode } from 'react'
import { hidePill, movePill } from './pill-group'

export function ToolbarGroup({ children }: { children: ReactNode }) {
  return (
    <div
      className="pill-group toolbar-group"
      role="group"
      onPointerOver={(event) => movePill(event.currentTarget, event.target)}
      onPointerLeave={(event) => hidePill(event.currentTarget)}
      onFocus={(event) => { if (event.target.matches(':focus-visible')) movePill(event.currentTarget, event.target) }}
      onBlur={(event) => hidePill(event.currentTarget)}
    >
      {children}
    </div>
  )
}

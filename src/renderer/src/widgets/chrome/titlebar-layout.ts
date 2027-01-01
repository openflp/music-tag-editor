// Раскладка заголовка окна: позиция названия файла, оверлей меню, подавление лишних перерисовок.
import { useEffect } from 'react'
import { TITLEBAR_CENTER_ID, TITLEBAR_RIGHT_ID } from '@shared/titlebar'
import { getAppSettings, subscribeAppSettings } from '@/features/settings/app-settings'
import { isFullScreen, subscribeFullScreen } from '@/shared/lib/fullscreen'
import { snapPx } from '@/shared/lib/snap'
import { whenTitlebar } from './titlebar-host'

const OVERLAY_FLOOR_PX = 138

const OVERLAY_MAX_PX = 400

type OverlayApi = {
  visible: boolean
  getTitlebarAreaRect: () => { x: number; width: number }
  addEventListener: (type: 'geometrychange', listener: () => void) => void
  removeEventListener: (type: 'geometrychange', listener: () => void) => void
}

// Ширину системных кнопок справа считаем один раз и обновляем только при реальном изменении геометрии окна
// (resize / geometrychange). Раньше CSS брал её из env(titlebar-area-*) на каждом пересчёте стилей, а при
// потере и возврате фокуса Chromium на мгновение отдаёт другие значения, и правая группа
// (sidebar / player / настройки) дёргалась. Явная --mte-overlay-width перекрывает env() в styles.css.
export function useStableOverlay(): void {
  useEffect(() => whenTitlebar((bar) => {
    const overlay = (navigator as Navigator & { windowControlsOverlay?: OverlayApi }).windowControlsOverlay
    let last = -1
    let frame = 0
    const apply = (value: number) => {
      if (value === last) return
      last = value
      bar.style.setProperty('--mte-overlay-width', `${value}px`)
    }
    // null — значение сейчас ненадёжно (нет фокуса, выброс): ничего не меняем.
    const read = (force: boolean): number | null => {
      // во время смены фокуса значения ненадёжны: пропускаем, пока окно не в фокусе
      if (!force && !document.hasFocus()) return null
      // В полноэкранном режиме системных кнопок справа нет: место под них не резервируем.
      if (isFullScreen()) return 0
      // Системные кнопки не масштабируются: в CSS-пикселях их ширина обратна масштабу. Без деления
      // при 150% под них резервировалось в полтора раза больше места, и правая группа съезжала влево.
      const zoom = getAppSettings().settings.uiScale / 100
      const floor = bar.classList.contains('cet-windows') ? OVERLAY_FLOOR_PX / zoom : 0
      let value = floor
      if (overlay?.visible) {
        const rect = overlay.getTitlebarAreaRect()
        const width = window.innerWidth - rect.x - rect.width
        if (!(rect.width > 0) || width < 0 || width > OVERLAY_MAX_PX) return null
        value = Math.max(width, floor)
      }
      // Вверх: правая группа не должна залезать под системные кнопки даже на долю пикселя.
      return snapPx(value, (px) => Math.ceil(px - 0.01))
    }
    // Разворот окна и диалог дают промежуточные прямоугольники overlay. Значение принимается,
    // только если оно совпало в двух кадрах подряд при неизменной ширине окна.
    const schedule = () => {
      cancelAnimationFrame(frame)
      const width = window.innerWidth
      frame = requestAnimationFrame(() => {
        const first = read(false)
        if (first === null) return
        frame = requestAnimationFrame(() => {
          if (window.innerWidth !== width) return
          const second = read(false)
          if (second !== null && second === first) apply(second)
        })
      })
    }
    const initial = read(true)
    if (initial !== null) apply(initial)
    window.addEventListener('resize', schedule)
    overlay?.addEventListener('geometrychange', schedule)
    const offSettings = subscribeAppSettings(schedule)
    // Вход и выход из fullscreen: при входе резерв снимается сразу, не дожидаясь двух устоявшихся кадров;
    // при выходе значение придёт обычным путём (geometrychange / resize).
    const offFullScreen = subscribeFullScreen(() => {
      if (isFullScreen()) {
        cancelAnimationFrame(frame)
        apply(0)
        return
      }
      schedule()
    })
    return () => {
      cancelAnimationFrame(frame)
      offFullScreen()
      offSettings()
      window.removeEventListener('resize', schedule)
      overlay?.removeEventListener('geometrychange', schedule)
    }
  }), [])
}

// Кнопка меню стоит на одной вертикали с иконками «Новый» и «Поиск». Позиция не задаётся числом, а измеряется:
// расчёт по отступам в CSS на Windows при 150% расходился с тем, что на экране. Цель считается от .workspace и
// отступов, а не по самой иконке: sidebar и его содержимое при сворачивании и открытии едут.
export function useMenuAlign(): void {
  useEffect(() => whenTitlebar((bar) => {
    let frame = 0
    const align = (): void => {
      frame = 0
      const left = bar.querySelector('#mte-titlebar-left')
      const menu = bar.querySelector('#mte-titlebar-menu-host svg')
      const workspace = document.querySelector('.workspace')
      const sidebar = document.querySelector('.sidebar')
      const button = document.querySelector('.sidebar-new')
      const icon = button?.querySelector('svg')
      if (!(left instanceof HTMLElement) || !menu || !workspace || !sidebar || !button || !icon) return
      const px = (value: string): number => Number.parseFloat(value) || 0
      const target =
        workspace.getBoundingClientRect().left +
        px(getComputedStyle(document.documentElement).getPropertyValue('--editor-gap')) +
        px(getComputedStyle(sidebar).paddingLeft) +
        px(getComputedStyle(button).paddingLeft) +
        px(getComputedStyle(icon).width) / 2
      const box = menu.getBoundingClientRect()
      const delta = target - (box.left + box.width / 2)
      observer.disconnect()
      if (Math.abs(delta) < 0.25) return
      const nudge = px(left.style.getPropertyValue('--mte-menu-nudge'))
      left.style.setProperty('--mte-menu-nudge', `${nudge + delta}px`)
    }
    const schedule = (): void => {
      if (!frame) frame = requestAnimationFrame(align)
    }
    // Кнопка меню и sidebar появляются позже заголовка: ждём их, после первого замера наблюдатель не нужен.
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', schedule)
    const offSettings = subscribeAppSettings(schedule)
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      offSettings()
      window.removeEventListener('resize', schedule)
    }
  }), [])
}

export const TITLE_HOST_ID = 'mte-titlebar-title-host'

const TITLE_GAP_PX = 8

// Заголовок файла стоит у левого края редактора, а не по центру колонки. Край редактора зависит от ширины
// sidebar (resizer, сворачивание с анимацией), поэтому позиция считается по геометрии: ResizeObserver на
// .editor срабатывает на каждом кадре анимации и при перетаскивании разделителя.
// Позиция НЕ зависит от длины имени: левый край неподвижен (слева его не пускают кнопки меню и навигации),
// справа ширину ограничивает группа кнопок панелей, а всё, что не влезло, уходит в затухание (FadeText).
// Раньше длинное имя сдвигало заголовок влево, на кнопки sidebar.
export function useTitleAnchor(): void {
  useEffect(() => whenTitlebar((bar) => {
    let frame = 0
    const place = () => {
      frame = 0
      const host = document.getElementById(TITLE_HOST_ID)
      const center = document.getElementById(TITLEBAR_CENTER_ID)
      const editor = document.querySelector('.editor')
      if (!(host instanceof HTMLElement) || !(center instanceof HTMLElement)) return
      const head = editor instanceof HTMLElement ? editor.querySelector('.track-head') : null
      const pad = head instanceof HTMLElement ? Number.parseFloat(getComputedStyle(head).paddingLeft) : Number.NaN
      const inset = Number.isFinite(pad) ? pad : 16
      const nav = document.getElementById('mte-titlebar-nav-host')
      const panels = document.getElementById('mte-titlebar-panels-host')
      const right = document.getElementById(TITLEBAR_RIGHT_ID)
      const floor = nav ? nav.getBoundingClientRect().right + TITLE_GAP_PX : 0
      const wanted = editor instanceof HTMLElement ? editor.getBoundingClientRect().left + inset : floor
      const limit = (panels ?? right)?.getBoundingClientRect().left ?? window.innerWidth
      const x = Math.max(floor, wanted)
      host.style.left = `${snapPx(x - center.getBoundingClientRect().left)}px`
      // Правый край задаётся отдельно от левого: затухание стоит у кнопок справа и не едет вместе с названием.
      host.style.right = `${snapPx(center.getBoundingClientRect().right - limit + TITLE_GAP_PX)}px`
      host.dataset.placed = ''
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    const observer = new ResizeObserver(schedule)
    let watched: (Element | null)[] = []
    const watch = () => {
      const next = [document.querySelector('.editor'), document.getElementById('mte-titlebar-nav-host'), document.getElementById('mte-titlebar-panels-host'), document.getElementById(TITLE_HOST_ID), document.getElementById(TITLEBAR_RIGHT_ID)]
      // Мутации DOM идут постоянно (виртуальные списки): наблюдателя трогаем, только если нужные узлы появились или заменились.
      if (next.length === watched.length && next.every((node, index) => node === watched[index])) return
      watched = next
      observer.disconnect()
      observer.observe(bar)
      for (const node of next) {
        if (node) observer.observe(node)
      }
      schedule()
    }
    watch()
    // Хосты и .editor создаются позже.
    const mutations = new MutationObserver(watch)
    mutations.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      mutations.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }), [])
}

// При потере фокуса окна cet-titlebar вешает на заголовок класс .inactive, а Chromium заново считает :focus-visible
// у последней нажатой кнопки: кнопки окна и правая группа мигают. Вид заголовка не должен зависеть от фокуса окна:
// гасим .inactive сразу при появлении (MutationObserver срабатывает до отрисовки кадра) и снимаем фокус с
// кнопки заголовка, когда окно его теряет.
export function useCalmTitlebar(): void {
  useEffect(() => whenTitlebar((bar) => {
    const calm = () => {
      if (bar.classList.contains('inactive')) bar.classList.remove('inactive')
    }
    calm()
    const observer = new MutationObserver(calm)
    observer.observe(bar, { attributes: true, attributeFilter: ['class'] })
    const onBlur = () => {
      const active = document.activeElement
      if (active instanceof HTMLElement && bar.contains(active)) active.blur()
    }
    window.addEventListener('blur', onBlur)
    return () => {
      observer.disconnect()
      window.removeEventListener('blur', onBlur)
    }
  }), [])
}

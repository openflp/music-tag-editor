import { useLayoutEffect, useState } from 'react'
import { isLinux } from '@/shared/lib/platform'
import { CopySwapIcons, useCopied } from '@/shared/ui/copy-swap'
import { createPortal } from 'react-dom'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Hint } from '@/components/ui/tooltip'
import { CopyIcon, FileIcon, FolderOutIcon, MoreIcon, TrashIcon } from '@/shared/ui/icons'
import { copyTracks } from '@/features/editor/lib/copy'
import { currentTrackPath } from '@/features/editor/model/helpers'
import { selectionTracks, useEditor } from '@/features/editor/model/store'
import { useI18n } from '@/shared/i18n'
import { ToolbarGroup } from '@/shared/ui/toolbar-group'

export const TOOLBAR_SLOT_ID = 'mte-toolbar-slot'

export interface ToolbarAction {
  label: string
  Icon: typeof CopyIcon
  disabled?: boolean
  /** Опасное действие (красный пункт меню) */
  destructive?: boolean
  /** Кнопка прямо в toolbar; остальные действия — остальные — в меню «…» */
  hot?: boolean
  /** Пункт меню «…» с подменю выбора; run у такого пункта не вызывается */
  items?: ToolbarAction[]
  /** Копирование возвращает true при успехе: тогда кнопка в toolbar показывает галочку */
  run: () => void | Promise<boolean>
}

const FALLBACK_BUTTON_PX = 24
const FALLBACK_GAP_PX = 4

// Сколько кнопок «hot» помещается в слот: место под них = ширина слота минус закреплённые кнопки и кнопка «…».
// Не поместившиеся кнопки не переносятся на вторую строку, а уходят в меню «…».
function fitHot(host: HTMLElement, hotCount: number, hasRest: boolean, pinned: number): number {
  if (hotCount === 0) return 0
  const style = getComputedStyle(host)
  const gapValue = Number.parseFloat(style.columnGap)
  const gap = Number.isFinite(gapValue) ? gapValue : FALLBACK_GAP_PX
  const sample = host.querySelector<HTMLElement>('[data-toolbar-hot], [data-toolbar-more]')
  const button = sample && sample.offsetWidth > 0 ? sample.offsetWidth : FALLBACK_BUTTON_PX
  // 4px: внутренние поля пилюли вокруг кнопок
  const width = host.clientWidth - 4 - pinned * (button + gap)
  const all = hotCount * button + (hotCount - 1) * gap
  if (all <= width && !hasRest) return hotCount
  // «…» занимает кнопку и зазор перед собой
  const room = width - button - gap
  if (all + gap + button <= width) return hotCount
  return Math.max(0, Math.min(hotCount, Math.floor((room + gap) / (button + gap))))
}

// «Показать в папке» и «Открыть»: общие для всех вкладок, всегда видны кнопками и никогда не уходят в «…».
// Доступны, когда есть текущий файл (как пункты меню «Файл»), а не только когда в списке ровно один трек.
function usePinnedActions(): ToolbarAction[] {
  const { pack } = useI18n()
  const hasCurrent = useEditor((state) => currentTrackPath(state) !== null)
  const reveal = useEditor((state) => state.revealCurrent)
  const open = useEditor((state) => state.openCurrent)
  return [
    { label: pack.revealFile, Icon: FolderOutIcon, disabled: !hasCurrent, run: () => void reveal() },
    { label: pack.openFile, Icon: FileIcon, disabled: !hasCurrent, run: () => void open() }
  ]
}

// Действия над выбранными файлами: раньше жили в меню «…» заголовка окна, теперь в общем меню «…» toolbar.
function useFileActions(): ToolbarAction[] {
  const { pack } = useI18n()
  const picked = useEditor(selectionTracks)
  const saving = useEditor((state) => state.saving)
  const remove = useEditor((state) => state.remove)
  const removeSelected = useEditor((state) => state.removeSelected)
  const many = picked.length > 1
  const off = saving || picked.length === 0
  return [
    ...(isLinux ? [] : [{ label: many ? pack.copyFiles : pack.copyFile, Icon: CopyIcon, disabled: off, run: () => void copyTracks('files') }]),
    { label: many ? pack.copyPaths : pack.copyPath, Icon: CopyIcon, disabled: off, run: () => void copyTracks('paths') },
    {
      label: many ? pack.removeMany : pack.removeOne,
      Icon: TrashIcon,
      disabled: off,
      destructive: true,
      run: () => {
        if (many) removeSelected()
        else if (picked[0]) remove(picked[0].path)
      }
    }
  ]
}

// Копирование с той же сменой значка на галочку, что и на вкладке «Информация» (.copy-swap).
function CopyToolbarButton({ label, disabled, run }: Pick<ToolbarAction, 'label' | 'disabled' | 'run'>) {
  const { pack } = useI18n()
  const [copied, flash] = useCopied()
  return (
    <Hint label={copied ? pack.copied : label}>
      <button
        type="button"
        className={copied ? 'icon-btn copy-swap copied' : 'icon-btn copy-swap'}
        data-toolbar-hot=""
        aria-label={copied ? pack.copied : label}
        disabled={disabled}
        onClick={() => void Promise.resolve(run()).then((ok) => { if (ok) flash() })}
      >
        <CopySwapIcons />
      </button>
    </Hint>
  )
}

// Действия активной вкладки, перенесённые в toolbar редактора
export function ToolbarActions({ actions }: { actions: ToolbarAction[] }) {
  const { pack } = useI18n()
  const allFileActions = useFileActions()
  const pinned = usePinnedActions()
  const pinnedLabels = new Set(pinned.map((action) => action.label))
  // Вкладка не может повторить закреплённые действия: они уже стоят кнопками.
  const own = actions.filter((action) => !pinnedLabels.has(action.label))
  const [host, setHost] = useState<HTMLElement | null>(null)
  const hot = own.filter((action) => action.hot)
  const rest = own.filter((action) => !action.hot)
  const [visible, setVisible] = useState(hot.length)
  useLayoutEffect(() => setHost(document.getElementById(TOOLBAR_SLOT_ID)))
  const hotCount = hot.length
  // Меню «…» есть всегда: в нём общие действия над файлами.
  const hasRest = true
  useLayoutEffect(() => {
    if (!host) return
    const update = () => setVisible((prev) => {
      const next = fitHot(host, hotCount, hasRest, pinned.length)
      return prev === next ? prev : next
    })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(host)
    return () => observer.disconnect()
  }, [host, hotCount, hasRest, pinned.length])
  if (!host) return null
  const shown = Math.min(visible, hotCount)
  const buttons = [...hot.slice(0, shown), ...pinned]
  // В меню только то, чего нет среди кнопок; повтор одного действия в меню тоже отбрасывается.
  const taken = new Set(buttons.map((action) => action.label))
  const unique = (list: ToolbarAction[]) => list.filter((action) => !taken.has(action.label) && (taken.add(action.label), true))
  const menu = unique([...hot.slice(shown), ...rest])
  const fileActions = unique(allFileActions)
  return createPortal(
    <ToolbarGroup>
      {buttons.map(({ label, Icon, disabled, run }) => Icon === CopyIcon ? (
        <CopyToolbarButton key={label} label={label} disabled={disabled} run={run} />
      ) : (
        <Hint key={label} label={label}>
          <button type="button" className="icon-btn" data-toolbar-hot="" aria-label={label} disabled={disabled} onClick={run}>
            <Icon />
          </button>
        </Hint>
      ))}
      <DropdownMenu>
        <Hint label={pack.menuMore}>
          <DropdownMenuTrigger asChild>
            <button type="button" className="icon-btn" data-toolbar-more="" aria-label={pack.menuMore}>
              <MoreIcon />
            </button>
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent align="start" sideOffset={4}>
          {menu.map(({ label, Icon, disabled, run, items }) => items ? (
            <DropdownMenuSub key={label}>
              <DropdownMenuSubTrigger disabled={disabled}>
                <Icon />
                {label}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {items.map((item) => (
                  <DropdownMenuItem key={item.label} disabled={item.disabled} onSelect={item.run}>
                    <item.Icon />
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : (
            <DropdownMenuItem key={label} disabled={disabled} onSelect={run}>
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
          {menu.length > 0 ? <DropdownMenuSeparator /> : null}
          {fileActions.map(({ label, Icon, disabled, destructive, run }) => (
            <DropdownMenuItem key={label} variant={destructive ? 'destructive' : 'default'} disabled={disabled} onSelect={run}>
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </ToolbarGroup>,
    host
  )
}

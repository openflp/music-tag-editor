// Строка папки в дереве, её контекстное меню и цепочка компактных сегментов.
import { type CSSProperties, type ReactNode } from 'react'
import { copyFolderPath, openFolderPath } from '@/features/editor/lib/copy'
import { useEditor } from '@/features/editor/model/store'
import { buildRows, type FolderSegment } from '@/features/editor/lib/folders'
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import { Hint } from '@/components/ui/tooltip'
import { FadeText } from '@/shared/ui/fade-text'
import { ChevronRightIcon, CloseIcon, CopyIcon, FolderIcon, PencilIcon } from '@/shared/ui/icons'
import { useI18n } from '@/shared/i18n'
import { Row, indentOf } from './list-model'
import { guideStyle } from './TrackRow'
import { RenameInput, focusRenameInput } from './RenameInput'

// Атрибуты, по которым onContextMenu списка находит папку под курсором (меню общее на весь список, см. ниже).
function folderAttrs(row: Extract<Row, { kind: 'folder' }>, part: FolderSegment, open: boolean, closable: boolean): Record<string, string> {
  // data-folder-toggle: что сворачивает пункт меню. У любого сегмента цепочки это самая глубокая папка строки (row.dir),
  // у сегмента остаются только собственные путь и имя для «показать в проводнике» и «копировать путь».
  const attrs: Record<string, string> = {
    'data-folder-dir': part.dir,
    'data-folder-path': part.path,
    'data-folder-name': part.name,
    'data-folder-open': open ? '1' : '0',
    'data-folder-toggle': row.dir
  }
  if (closable && part.dir === row.dir) attrs['data-folder-closable'] = '1'
  return attrs
}

// Сегмент компактной цепочки («folder 1 / folder 2 / folder 3»). Цепочка — это одна строка, у которой раскрыта
// или свёрнута самая глубокая папка (в ней лежат файлы или несколько подпапок, промежуточные папки пусты).
// Поэтому клик по любому сегменту работает как клик по всей строке: раскрывает цепочку и показывает файлы, либо
// сворачивает её. Раньше клик по среднему сегменту сворачивал именно его: хвост цепочки пропадал из названия,
// а файлы не показывались. Отдельным у сегмента остаётся контекстное меню (путь и имя этой папки).
function FolderPart({
  part,
  last,
  row,
  closable
}: {
  part: FolderSegment
  last: boolean
  row: Extract<Row, { kind: 'folder' }>
  closable: boolean
}) {
  const picked = useEditor((state) => Boolean(part.path) && state.pickedFolder === part.path)
  if (row.segments.length === 1) return <>{part.name}</>
  return (
    <>
      <span className="folder-seg" data-picked={picked ? '' : undefined} {...folderAttrs(row, part, row.open, closable)}>
        {part.name}
      </span>
      {last ? null : <span className="folder-sep" aria-hidden="true">/</span>}
    </>
  )
}

// Контекстное меню папки (и любого сегмента компактной цепочки): раскрыть или свернуть, показать в проводнике,
// скопировать путь, для корня ещё и закрыть папку.
// toggleDir — папка, которую сворачивает пункт меню: для сегмента цепочки это самая глубокая папка строки, а не сам сегмент.
export type FolderTarget = { dir: string; toggleDir: string; path: string; name: string; open: boolean; closable: boolean }

export function FolderMenuContent({ target }: { target: FolderTarget | null }) {
  const toggle = useEditor((state) => state.toggleFolder)
  const close = useEditor((state) => state.requestCloseFolder)
  const { pack } = useI18n()
  const setRenaming = useEditor((state) => state.setRenaming)
  if (!target) return null
  return (
    <ContextMenuContent onCloseAutoFocus={focusRenameInput}>
      <ContextMenuItem onSelect={() => toggle(target.toggleDir)}>
        <ChevronRightIcon />
        {target.open ? pack.collapseFolder : pack.expandFolder}
      </ContextMenuItem>
      {target.path ? (
        <>
          <ContextMenuItem onSelect={() => setRenaming(target.path)}>
            <PencilIcon />
            {pack.rename}
            <span className="menu-key">F2</span>
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void openFolderPath(target.path)}>
            <FolderIcon />
            {pack.folderInExplorer}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => void copyFolderPath(target.path)}>
            <CopyIcon />
            {pack.copyFolderPath}
          </ContextMenuItem>
        </>
      ) : null}
      {target.closable ? (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onSelect={() => close(target.dir)}>
            <CloseIcon />
            {pack.closeFolder}
          </ContextMenuItem>
        </>
      ) : null}
    </ContextMenuContent>
  )
}

// Действия строки папки (обновить, сортировка и фильтры, закрыть) видны только при наведении на строку или фокусе в ней.
// Они лежат поверх правого края строки, а имя папки при этом освобождает им место (--folder-actions-w): строка не прыгает.
export function FolderRow({
  row,
  dirty,
  tools,
  toolCount,
  lit,
  leaving,
  entering,
  loading,
  stuck,
  item,
  renaming
}: {
  row: Extract<Row, { kind: 'folder' }>
  dirty: boolean
  tools: ReactNode
  toolCount: number
  lit: number
  leaving: boolean
  entering: boolean
  loading: boolean
  /** Строка прикреплена к верху списка: клик прокручивает к папке (по шевронy ещё и сворачивает её). */
  stuck?: (toggleToo: boolean) => void
  /** Место папки в дереве. У прикреплённой копии не задано: она скрыта от вспомогательных технологий. */
  item?: { level: number; pos: number; size: number; tabIndex: number }
  renaming?: string | null
}) {
  const toggle = useEditor((state) => state.toggleFolder)
  const close = useEditor((state) => state.requestCloseFolder)
  const { pack } = useI18n()
  const closable = row.root
  const buttons = (row.root ? toolCount : 0) + (closable ? 1 : 0)
  const style = {
    paddingLeft: indentOf(row.depth),
    '--folder-actions-w': `${buttons ? buttons * 24 + (buttons - 1) * 2 + 6 : 0}px`
  } as CSSProperties
  const edited = renaming ? row.segments.find((part) => part.path === renaming) : undefined
  const motionClass = leaving ? ' track-out' : entering ? ' track-in' : ''
  return (
    <li
      className={`folder-item${motionClass}`}
      role="presentation"
      style={guideStyle(row.depth, lit)}
      data-lit={lit >= 0 ? '' : undefined}
      aria-hidden={leaving ? true : undefined}
      inert={leaving ? true : undefined}
    >
      <div className="track-clip">
        <div className="folder-row" style={style} {...folderAttrs(row, row.segments.at(-1)!, row.open, closable)}>
          {edited ? (
            <div className="folder-toggle" data-open={row.open}>
              <span className="folder-lead">
                <ChevronRightIcon className="folder-chev" />
              </span>
              <RenameInput kind="folder" path={edited.path} name={edited.name} />
            </div>
          ) : (
          <button type="button" className="folder-toggle" aria-expanded={row.open}
            // Папку с файлами можно вынести за окно (App: onStart). Пустую не тянем.
            draggable={row.count > 0}
            data-drag-dir={row.dir}
            data-loading={loading ? '' : undefined}
            tabIndex={stuck ? -1 : item?.tabIndex}
            role={item ? 'treeitem' : undefined}
            aria-level={item?.level}
            aria-posinset={item?.pos}
            aria-setsize={item?.size}
            data-row-id={item ? row.id : undefined}
            onClick={(event) => {
              const target = event.target instanceof Element ? event.target : null
              const path = target?.closest('.folder-seg')?.getAttribute('data-folder-path')
              if (path) {
                useEditor.getState().setPickedFolder(path)
                // промежуточная папка только выбирается; последняя ещё и раскрывает или сворачивает строку
                if (path !== row.segments.at(-1)!.path) return
              }
              if (stuck) stuck(Boolean(target?.closest('.folder-lead')))
              else toggle(row.dir)
            }}
          >
            <span className="folder-lead icon-swap">
              <ChevronRightIcon className="folder-chev" />
              {/* Обёртка нужна замене значков: у самого спиннера transform занят вращением. */}
              <span className="folder-spin">
                <span className="list-spinner" role={loading ? 'status' : undefined} aria-label={loading ? pack.reading : undefined} aria-hidden={loading ? undefined : true} />
              </span>
            </span>
            {/* Точка несохранённых правок слева от имени и с той же анимацией, что у файлов (.head-dirty). */}
            <span className={dirty ? 'head-dirty on' : 'head-dirty'}>
              <span>
                <span className="dirty" role={dirty ? 'img' : undefined} aria-label={dirty ? pack.dirty : undefined} aria-hidden={dirty ? undefined : true} />
              </span>
            </span>
            <FadeText className={row.segments.length > 1 ? 'folder-name compact' : 'folder-name'}>
              {row.segments.map((part, index) => (
                <FolderPart key={part.dir} part={part} last={index === row.segments.length - 1} row={row} closable={closable} />
              ))}
            </FadeText>
          </button>
          )}
          {buttons ? (
            <div className="folder-actions">
              {row.root ? tools : null}
              {closable ? (
                <Hint label={pack.closeFolder} align="end">
                  <button type="button" className="icon-btn x-round" aria-label={`${pack.closeFolder}: ${row.name}`} onClick={() => close(row.dir)}>
                    <CloseIcon />
                  </button>
                </Hint>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  )
}

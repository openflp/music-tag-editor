import { forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from 'react'
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowsShuffle,
  IconFilter,
  IconHelp,
  IconPlayerStopFilled,
  IconCut,
  IconDeviceDesktop,
  IconDisc,
  IconFileDownload,
  IconHash,
  IconHeadphones,
  IconHourglass,
  IconLanguage,
  IconPhoto,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconPlayerSkipForwardFilled,
  IconRepeat,
  IconRepeatOnce,
  IconSelector,
  IconSortAscendingLetters,
  IconTextCaption,
  IconUpload,
  IconVolume,
  IconVolumeOff
} from '@tabler/icons-react'
import { CODICONS, type CodiconName } from './codicons'

/**
 * Иконки приложения — единственный источник иконок для всего интерфейса, включая titlebar.
 *  - Основной набор — Codicons (Microsoft, CC BY 4.0): сетка 16px, заливка. На 16px контуры ложатся ровно
 *    на пиксели, поэтому иконки чёткие. Пути лежат в ./codicons.ts (сгенерированы из @vscode/codicons).
 *  - Дополнительный — Tabler: только то, чего в Codicons нет (перемешать, повтор, ножницы, песочные часы…).
 *    Контур Tabler пересчитывается так, чтобы на экране он был 1px при любом размере, как штрих Codicons.
 *    Раньше на 16px он был 1,33px (2 в сетке 24px), и линии размывались.
 * Размер по умолчанию 16px: дробные размеры (14, 15px) масштабируют 16-пиксельную сетку и размывают иконку.
 */

type SvgProps = Omit<SVGProps<SVGSVGElement>, 'ref' | 'stroke'>
export type AppIconProps = SvgProps & { size?: number | string; stroke?: number | string }
type AppIcon = ForwardRefExoticComponent<AppIconProps & RefAttributes<SVGSVGElement>>

/** Толщина контура Tabler на экране, px (как штрих Codicons). */
const STROKE_PX = 1

/** Контур Tabler задан в сетке 24px и масштабируется вместе с иконкой: пересчёт даёт ровно STROKE_PX на экране. */
function strokeFor(size: number): number {
  return Number.isFinite(size) && size > 0 ? (STROKE_PX * 24) / size : 1.5
}

function codicon(name: CodiconName, defaultSize = 16): AppIcon {
  const data: { box?: string; paths: readonly { d: string; evenOdd?: true }[] } = CODICONS[name]
  const Glyph = forwardRef<SVGSVGElement, AppIconProps>(function Glyph({ size = defaultSize, stroke: _stroke, className, ...props }, ref) {
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox={data.box ?? '0 0 16 16'}
        fill="currentColor"
        className={className ? `cd-icon ${className}` : 'cd-icon'}
        aria-hidden="true"
        {...props}
      >
        {data.paths.map((path, index) => (
          <path key={index} d={path.d} fillRule={path.evenOdd ? 'evenodd' : undefined} clipRule={path.evenOdd ? 'evenodd' : undefined} />
        ))}
      </svg>
    )
  })
  Glyph.displayName = `Codicon(${name})`
  return Glyph
}

type TablerGlyph = typeof IconDisc

/** Обёртка Tabler с контуром 1px на экране; нужна и разделам, целиком сделанным на Tabler (настройки). */
/** fixedStroke: для залитых иконок (…Filled) контур не нужен — передаётся 0. */
export function tablerIcon(Glyph: TablerGlyph, defaultSize = 16, fixedStroke?: number): AppIcon {
  const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(function AppIcon({ size = defaultSize, stroke, ...props }, ref) {
    const width = stroke ?? fixedStroke ?? strokeFor(Number(size))
    return <Glyph ref={ref} size={size} stroke={width} aria-hidden="true" {...(props as object)} />
  })
  AppIcon.displayName = Glyph.displayName
  return AppIcon
}

// ── Файлы и папки ──
export const FileIcon = codicon('file')
export const FilePlusIcon = codicon('new-file')
export const FolderIcon = codicon('folder')
export const FolderOpenIcon = codicon('folder-opened')
export const FolderOutIcon = codicon('folder-opened')
export const OpenExternalIcon = codicon('link-external')
export const DownloadIcon = codicon('download')
export const UploadIcon = tablerIcon(IconUpload, 32)
export const ImportIcon = tablerIcon(IconUpload)
export const SampleIcon = tablerIcon(IconFileDownload)

// ── Музыка и теги ──
export const NoteIcon = codicon('music')
export const DiscIcon = tablerIcon(IconDisc)

/** Одиночная восьмая нота в сетке Tabler (24px, скруглённые концы): ни в Codicons, ни в Tabler такой нет. */
export const EighthNoteIcon = forwardRef<SVGSVGElement, AppIconProps>(function EighthNoteIcon(
  { size = 16, stroke, color = 'currentColor', ...props },
  ref
) {
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={stroke ?? strokeFor(Number(size))}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="8" cy="18" r="3" />
      <path d="M11 18V4q1 5 7 7" />
    </svg>
  )
})

export const ArtistIcon = codicon('person')
export const NumberIcon = tablerIcon(IconHash)
export const ImageIcon = codicon('file-media')
/** Обложка трека: Tabler (фото), как было до перехода на Codicons. */
export const CoverIcon = tablerIcon(IconPhoto)
export const BadgeIcon = codicon('tag')
export const NotesIcon = codicon('note')
export const LyricsIcon = tablerIcon(IconTextCaption)
export const HeadphonesIcon = tablerIcon(IconHeadphones)

// ── Действия ──
export const PlusIcon = codicon('add')
export const SearchIcon = codicon('search')
export const FilterIcon = tablerIcon(IconFilter)
export const RefreshIcon = codicon('refresh')
export const ReloadIcon = codicon('debug-restart')
export const ClearResultsIcon = codicon('circle-slash')
export const ClearListIcon = codicon('clear-all')
export const TrashIcon = codicon('trash')
export const CopyIcon = codicon('copy')
export const CutIcon = tablerIcon(IconCut)
export const PasteIcon = codicon('clippy')
export const SelectAllIcon = codicon('list-selection')
export const UndoIcon = tablerIcon(IconArrowBackUp)
export const RedoIcon = tablerIcon(IconArrowForwardUp)
export const RestoreIcon = codicon('history')
export const PencilIcon = codicon('edit')
export const EyeIcon = codicon('eye')
export const EyeOffIcon = codicon('eye-closed')
export const PinIcon = codicon('pin')
export const UnpinIcon = codicon('unpin')
export const QuitIcon = codicon('sign-out')
export const ExpandIcon = codicon('screen-full')
export const ShrinkIcon = codicon('screen-normal')
export const GripIcon = codicon('gripper')

// ── Сортировка и вид ──
export const SortNameIcon = tablerIcon(IconSortAscendingLetters)
export const CreatedIcon = codicon('calendar')
export const ModifiedIcon = codicon('clockface')
export const DurationIcon = tablerIcon(IconHourglass)
export const OrderIcon = codicon('list-ordered')
export const ViewListIcon = codicon('list-flat')
export const ViewTreeIcon = codicon('list-tree')
export const SectionsIcon = codicon('list-tree')
export const LayoutIcon = codicon('layout')
export const MenuIcon = codicon('menu')

// ── Навигация ──
export const ChevronUpIcon = codicon('chevron-up')
export const ChevronDownIcon = codicon('chevron-down')
export const ChevronRightIcon = codicon('chevron-right')
export const YearPrevIcon = codicon('chevron-left')
export const YearNextIcon = codicon('chevron-right')
export const ArrowLeftIcon = codicon('arrow-left')
export const ArrowRightIcon = codicon('arrow-right')
export const MoreIcon = codicon('ellipsis')
export const ComboIcon = tablerIcon(IconSelector)

// ── Состояния ──
export const CheckIcon = codicon('check')
export const CircleCheckIcon = codicon('pass')
export const AlertIcon = codicon('warning')
export const TriangleAlertIcon = AlertIcon
export const OctagonXIcon = codicon('error')
export const InfoIcon = codicon('info')
export const HelpIcon = tablerIcon(IconHelp)
export const CloseIcon = codicon('close')
export const XIcon = CloseIcon
export const Loader2Icon = codicon('loading')

// ── Воспроизведение в меню и палитре (Codicons) ──
export const PlayIcon = codicon('play')
export const PauseIcon = codicon('debug-pause')
export const StopIcon = tablerIcon(IconPlayerStopFilled, 16, 0)

// ── Плеер: целиком на Tabler (залитые кнопки транспорта, как было изначально) ──
export const PlayerPlayIcon = tablerIcon(IconPlayerPlayFilled, 16, 0)
export const PlayerPauseIcon = tablerIcon(IconPlayerPauseFilled, 16, 0)
export const SkipPrevIcon = tablerIcon(IconPlayerSkipBackFilled, 18, 0)
export const SkipNextIcon = tablerIcon(IconPlayerSkipForwardFilled, 18, 0)
export const ShuffleIcon = tablerIcon(IconArrowsShuffle)
export const RepeatIcon = tablerIcon(IconRepeat)
export const RepeatOneIcon = tablerIcon(IconRepeatOnce)
export const VolumeIcon = tablerIcon(IconVolume)
export const VolumeOffIcon = tablerIcon(IconVolumeOff)

// ── Настройки и приложение ──
export const SettingsIcon = codicon('gear')
export const KeyboardIcon = codicon('record-keys')
export const LanguageIcon = tablerIcon(IconLanguage)
export const BracesIcon = codicon('json')
export const DesktopIcon = tablerIcon(IconDeviceDesktop)
export const RocketIcon = codicon('rocket')
export const BugIcon = codicon('bug')
export const GithubIcon = codicon('github-inverted')

/** Обновление и стоп лежат друг на друге и перетекают, а не сменяются кадром. */
export function RefreshStopIcon({ stop }: { stop: boolean }) {
  return (
    <span className={stop ? 'icon-swap is-stop' : 'icon-swap'}>
      <RefreshIcon />
      <StopIcon />
    </span>
  )
}

// ── Переключатели панелей: вид зависит от состояния (off — панель скрыта) ──
type ToggleProps = AppIconProps & { off?: boolean }

const SidebarOn = codicon('layout-sidebar-left')
const SidebarOff = codicon('layout-sidebar-left-off')
const RightOn = codicon('layout-sidebar-right')
const RightOff = codicon('layout-sidebar-right-off')
const PanelOn = codicon('layout-panel')
const PanelOff = codicon('layout-panel-off')

export function SidebarIcon({ off = false, ...props }: ToggleProps) {
  return off ? <SidebarOff {...props} /> : <SidebarOn {...props} />
}

export function RightPanelIcon({ off = false, ...props }: ToggleProps) {
  return off ? <RightOff {...props} /> : <RightOn {...props} />
}

export function PlayerToggleIcon({ off = false, ...props }: ToggleProps) {
  return off ? <PanelOff {...props} /> : <PanelOn {...props} />
}

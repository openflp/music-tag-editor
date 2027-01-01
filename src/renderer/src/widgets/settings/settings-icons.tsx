// Иконки окна настроек: Tabler, кроме поиска и кнопок шапки окна (сбросить, развернуть, закрыть) — те из Codicons,
// как в остальном интерфейсе (см. shared/ui/icons). Названия совпадают с общими.
import {
  IconBraces,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconDeviceDesktop,
  IconDots,
  IconExternalLink,
  IconFileDownload,
  IconHeadphones,
  IconKeyboard,
  IconFileText,
  IconPalette,
  IconLanguage,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUpload,
  IconX
} from '@tabler/icons-react'
import { tablerIcon } from '@/shared/ui/icons'

// Codicons: поиск и кнопки шапки окна.
export { CloseIcon as HeadCloseIcon, ExpandIcon, RestoreIcon, SearchIcon, ShrinkIcon } from '@/shared/ui/icons'

export const BracesIcon = tablerIcon(IconBraces)
export const CheckIcon = tablerIcon(IconCheck)
export const CloseIcon = tablerIcon(IconX)
export const ExportIcon = tablerIcon(IconFileDownload)
export const DesktopIcon = tablerIcon(IconDeviceDesktop)
export const HeadphonesIcon = tablerIcon(IconHeadphones)
export const ImportIcon = tablerIcon(IconUpload)
export const LogsIcon = tablerIcon(IconFileText)
export const KeyboardIcon = tablerIcon(IconKeyboard)
export const LanguageIcon = tablerIcon(IconLanguage)
export const MoreIcon = tablerIcon(IconDots)
export const OpenExternalIcon = tablerIcon(IconExternalLink)
export const PaletteIcon = tablerIcon(IconPalette)
export const PencilIcon = tablerIcon(IconPencil)
export const PlusIcon = tablerIcon(IconPlus)
export const RefreshIcon = tablerIcon(IconRefresh)
export const SampleIcon = tablerIcon(IconFileDownload)
export const TrashIcon = tablerIcon(IconTrash)
export const YearNextIcon = tablerIcon(IconChevronRight)
export const YearPrevIcon = tablerIcon(IconChevronLeft)

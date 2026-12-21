import { useEditor } from '@/features/editor/model/store'
import { SHEET_TABS, useSheetTab } from '@/features/editor/lib/sheet-tab'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { CheckIcon, ChevronDownIcon } from '@/shared/ui/icons'
import { useI18n } from '@/shared/i18n'

export function SheetSelect() {
  const { pack } = useI18n()
  const [tab, setTab] = useSheetTab()
  const hasTracks = useEditor((state) => state.tracks.length > 0)
  const labels = { main: pack.tabMain, detail: pack.tabInfo, file: pack.tabFile }
  if (!hasTracks) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" role="combobox" className="sheet-select" aria-label={pack.tabs}>
          <span>{labels[tab]}</span>
          <ChevronDownIcon />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4}>
        {SHEET_TABS.map((id) => (
          <DropdownMenuItem key={id} onSelect={() => setTab(id)}>
            <CheckIcon style={{ opacity: id === tab ? 1 : 0 }} />
            {labels[id]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

import { useEffect } from 'react'
import { safeMode } from '@/app/safe-mode'
import { isStartScreen, useEditor } from '@/features/editor/model/store'
import { TrackTitle } from '@/widgets/save-bar/SaveBar'
import { useLayoutPickerSync } from './layout-picker'
import { isMac } from '@/shared/lib/platform'
import { useI18n } from '@/shared/i18n'
import { AboutHost, SettingsHost } from './titlebar-dialogs'
import { FileHistoryNav, LayoutButton, PlayerToggle, SettingsButton, SidebarToggle, SidebarViewSwitch } from './titlebar-buttons'
import { IconMenu } from './titlebar-menus'
import { TITLE_HOST_ID, useCalmTitlebar, useMenuAlign, useStableOverlay, useTitleAnchor } from './titlebar-layout'
import { TitlebarHost } from './titlebar-host'
import { ZoomBubble } from './zoom-bubble'
import { syncZoomVar } from '@/features/settings/zoom'

// Пути из командной строки: пункты «Открыть с помощью» и «Открыть папку» в Проводнике. Первый запуск забирает
// накопленные main пути, повторный запуск присылает их событием. Открываются тем же addPaths, что и перетаскивание.
function useLaunchPaths(): void {
  const addPaths = useEditor((state) => state.addPaths)
  useEffect(() => {
    const api = window.musicTagEditor
    if (!api) return
    // Без флага «жив»: в dev StrictMode монтирует эффект дважды, и первый вызов забирает пути.
    void api
      .takeLaunchPaths()
      .then((paths) => {
        if (paths.length) void addPaths(paths)
      })
      .catch(() => undefined)
    const off = api.onOpenPaths((paths) => {
      if (paths.length) void addPaths(paths)
    })
    return off
  }, [addPaths])
}

// Запуск от администратора: перетаскивание из обычного Проводника не работает. Одно предупреждение за сессию.
let elevatedNoticeShown = false

function useElevatedNotice(): void {
  const notify = useEditor((state) => state.notify)
  const { pack } = useI18n()
  useEffect(() => {
    if (elevatedNoticeShown) return
    elevatedNoticeShown = true
    void window.musicTagEditor
      ?.isElevated()
      .then((yes) => {
        if (yes) notify({ kind: 'err', text: pack.adminDragWarn })
      })
      .catch(() => undefined)
  }, [notify, pack])
}

// О безопасном режиме сообщаем один раз за запуск.
let safeNoticeShown = false

function useSafeModeNotice(): void {
  const notify = useEditor((state) => state.notify)
  const { pack } = useI18n()
  useEffect(() => {
    if (!safeMode || safeNoticeShown) return
    safeNoticeShown = true
    notify({ kind: 'ok', text: pack.safeModeOn })
  }, [notify, pack])
}

export function TitleBar({
  onPalette,
  sidebarOpen,
  onToggleSidebar,
  playerOpen,
  onTogglePlayer
}: {
  onPalette: () => void
  sidebarOpen: boolean
  onToggleSidebar: () => void
  playerOpen: boolean
  onTogglePlayer: () => void
}) {
  useLayoutPickerSync(sidebarOpen, playerOpen)
  useStableOverlay()
  useCalmTitlebar()
  useTitleAnchor()
  useMenuAlign()
  useElevatedNotice()
  useSafeModeNotice()
  useLaunchPaths()
  useEffect(() => syncZoomVar(), [])
  // На стартовом экране переключатель «список / дерево» не нужен: списка ещё нет.
  const startScreen = useEditor(isStartScreen)
  const viewOpen = sidebarOpen && !startScreen
  return (
    <>
      {/* macOS: меню нативное (main/buildMenu), в окне его нет */}
      {isMac ? null : (
        <TitlebarHost id="mte-titlebar-menu-host" placement="after-icon">
          <IconMenu onPalette={onPalette} sidebarOpen={sidebarOpen} onToggleSidebar={onToggleSidebar} playerOpen={playerOpen} onTogglePlayer={onTogglePlayer} />
        </TitlebarHost>
      )}
      {/* Левая группа над списком файлов: меню, кнопка sidebar и история файлов. Стрелок нет на стартовом экране — файлов ещё нет. */}
      <TitlebarHost id="mte-titlebar-nav-host" placement="after-menu">
        <SidebarToggle open={sidebarOpen} onToggle={onToggleSidebar} />
        {startScreen ? null : <FileHistoryNav />}
      </TitlebarHost>
      {/* Правый край зоны сайдбара: вид списка. При скрытом сайдбаре гаснет. */}
      <TitlebarHost id="mte-titlebar-view-host" placement="sidebar-end">
        <div className="titlebar-view" data-open={viewOpen ? 'true' : 'false'} aria-hidden={viewOpen ? undefined : true} inert={viewOpen ? undefined : true}>
          <SidebarViewSwitch />
        </div>
      </TitlebarHost>
      {/* Центр: название выбранного файла. */}
      <TitlebarHost id={TITLE_HOST_ID} placement="center">
        <TrackTitle />
      </TitlebarHost>
      {/* Правая группа: настроить интерфейс, плеер (переключатели панелей рядом, как в VS Code). */}
      <TitlebarHost id="mte-titlebar-panels-host" placement="before-controls">
        <LayoutButton />
        <PlayerToggle open={playerOpen} onToggle={onTogglePlayer} />
        <SettingsButton />
      </TitlebarHost>
      <SettingsHost />
      <AboutHost />
      <ZoomBubble />
    </>
  )
}

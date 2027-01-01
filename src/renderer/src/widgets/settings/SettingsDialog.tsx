import { Picker } from '@/shared/ui/picker'
import { SettingsRow } from './settings-ui'
import { UI_SCALES, type ThemeChoice } from '@shared/types'
import { FONTS, setFont, useFont, type FontId } from '@/shared/lib/font'
import { Input } from '@/components/ui/input'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { MAX_FILES, MAX_FILES_CAP, MAX_FILES_UNLIMITED } from '@shared/types'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Hint } from '@/components/ui/tooltip'
import { useEditor } from '@/features/editor/model/store'
import { setAppSetting, useAppSettings } from '@/features/settings/app-settings'
import { PRESETS, useExportPrefs } from '@/features/settings/export-prefs'
import {
  SHORTCUTS,
  EDITABLE_SHORTCUTS,
  isReservedChord,
  chordFromEvent,
  formatChord,
  resetShortcuts,
  setConfirmClearLoad,
  setConfirmClose,
  setConfirmReset,
  setConfirmWrite,
  setRememberVolume,
  setShortcut,
  setShowFormatBadges,
  setShowPreview,
  setSmoothPlayback,
  shortcutConflicts,
  shortcutOf,
  usePrefs,
  type ShortcutId
} from '@/features/settings/prefs'
import { languagePacks, useI18n } from '@/shared/i18n'
import { AxisScroll } from '@/shared/ui/axis-scroll'
import { FadeText } from '@/shared/ui/fade-text'
import { HeadCloseIcon, ExpandIcon, RestoreIcon, SearchIcon, ShrinkIcon } from './settings-icons'
import { ClearCacheRow } from './clear-cache-row'
import { ExportPage } from './export-page'
import { LogsPage } from './logs-page'
import { LanguagePage } from './language-page'
import { OperatorsPage } from './operators-page'
import {
  LABEL,
  NAV_META,
  SEARCH_DELAY,
  SECTION_IDS,
  SIDE_MAX,
  SIDE_MIN,
  readStoredSection,
  sectionItems,
  writeStoredSection,
  type SettingsSection
} from './settings-model'
import { FindContext, Hl, SettingsGroup, SettleContext, StepRow, SwitchRow } from './settings-ui'
import { ShortcutsPage } from './shortcuts-page'
import { UpdatePage } from './update-page'

export type { SettingsSection }

function keepSelect(event: { preventDefault: () => void; target: EventTarget | null }) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('[data-slot="select-content"], [data-slot="dropdown-menu-content"], .hist-menu')) event.preventDefault()
}

export function SettingsDialog({ open, onClose, section: requested }: { open: boolean; onClose: () => void; section?: SettingsSection }) {
  const { pack } = useI18n()
  const prefs = usePrefs()
  const app = useAppSettings()
  const font = useFont()
  const { templates } = useExportPrefs()
  const notify = useEditor((state) => state.notify)
  const shortcutsChanged = SHORTCUTS.some((item) => shortcutOf(item.id) !== item.def)
  const [query, setQuery] = useState('')
  const [applied, setApplied] = useState('')
  const [section, setSection] = useState<SettingsSection>(() => requested ?? readStoredSection())
  const [capture, setCapture] = useState<ShortcutId | null>(null)
  const [conflict, setConflict] = useState<{ id: ShortcutId; chord: string; others: ShortcutId[] } | null>(null)
  const [confirmShortcutReset, setConfirmShortcutReset] = useState(false)
  const [settle, setSettle] = useState(0)
  const bumpSettle = useCallback(() => setSettle((count) => count + 1), [])
  const [maximized, setMaximized] = useState(false)
  // иконка «развернуть/вернуть» анимируется только после первого переключения, а не при открытии окна
  const [toggled, setToggled] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const widthRef = useRef(220)
  // число, которое вернётся при повторном включении ограничения
  const lastLimit = useRef(MAX_FILES)
  const [side, setSide] = useState(220)
  const sheetRef = useRef<CSSStyleSheet | null>(null)
  const packs = languagePacks()

  const toggleMax = () => {
    setToggled(true)
    setMaximized((prev) => !prev)
  }

  const typed = query.trim().toLowerCase()
  const needle = applied
  const shortcutWords = EDITABLE_SHORTCUTS.map((item) => `${String(pack[LABEL[item.id]])} ${shortcutOf(item.id)}`).join('\n')
  const tokenWords = prefs.tokens.map((item) => `${item.name} ${item.value}`).join('\n')
  const templateWords = templates.map((item) => `${item.name}\n${item.mask}\n${item.directory}`).join('\n')
  const sections = useMemo(() => {
    const rows: { id: SettingsSection; title: string; items: string[] }[] = [
      { id: 'system', title: pack.settingsSystem, items: sectionItems('system', pack, []) },
      { id: 'appearance', title: pack.settingsAppearance, items: sectionItems('appearance', pack, []) },
      { id: 'language', title: pack.language, items: sectionItems('language', pack, packs.map((item) => item.name)) },
      { id: 'shortcuts', title: pack.settingsShortcuts, items: sectionItems('shortcuts', pack, shortcutWords.split('\n')) },
      { id: 'writing', title: pack.settingsWriting, items: sectionItems('writing', pack, []) },
      { id: 'operators', title: pack.settingsOperators, items: sectionItems('operators', pack, tokenWords ? tokenWords.split('\n') : []) },
      { id: 'export', title: pack.export, items: sectionItems('export', pack, [...PRESETS.flatMap((item) => [item.name, item.mask]), ...(templateWords ? templateWords.split('\n') : [])]) },
      { id: 'playback', title: pack.settingsPlayback, items: sectionItems('playback', pack, []) },
      { id: 'updates', title: pack.settingsUpdates, items: sectionItems('updates', pack, []) },
      { id: 'logs', title: pack.settingsLogs, items: sectionItems('logs', pack, []) }
    ]
    const counted = rows.map((row) => ({ id: row.id, title: row.title, count: needle ? row.items.filter((item) => item.toLowerCase().includes(needle)).length : 0 }))
    if (!needle) return counted
    return counted.filter((row) => row.count > 0)
  }, [needle, pack, packs, shortcutWords, tokenWords, templateWords])

  // Поиск запускается с небольшой задержкой после ввода.
  // Очистка поля применяется сразу.
  useEffect(() => {
    if (!typed) {
      setApplied('')
      return
    }
    const timer = window.setTimeout(() => setApplied(typed), SEARCH_DELAY)
    return () => window.clearTimeout(timer)
  }, [typed])

  useEffect(() => {
    if (!open) {
      setCapture(null)
      setConflict(null)
      return
    }
    setQuery('')
    setApplied('')
    // Явно запрошенная секция (справка, сочетание клавиш) побеждает; иначе — последняя открытая.
    setSection(requested ?? readStoredSection())
  }, [open, requested])

  // Запоминаем вкладку только при обычном выборе: поиск временно подменяет секцию и память не трогает.
  useEffect(() => {
    if (open && !needle) writeStoredSection(section)
  }, [open, section, needle])

  useEffect(() => {
    if (!sections.length) return
    if (!sections.some((item) => item.id === section)) setSection(sections[0].id)
  }, [section, sections])

  useEffect(() => {
    if (!capture) return
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setCapture(null)
        return
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return
      const chord = chordFromEvent(event)
      if (!chord) return
      if (isReservedChord(chord)) {
        setCapture(null)
        notify({ kind: 'err', text: pack.settingsShortcutReserved })
        return
      }
      const others = shortcutConflicts(capture, chord)
      setCapture(null)
      if (others.length) {
        setConflict({ id: capture, chord, others })
        return
      }
      setShortcut(capture, chord)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capture, notify, pack])

  useEffect(() => {
    if (!open || capture) return
    const onFind = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return
      if (event.code !== 'KeyF') return
      event.preventDefault()
      event.stopPropagation()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    window.addEventListener('keydown', onFind, true)
    return () => window.removeEventListener('keydown', onFind, true)
  }, [open, capture])

  useEffect(() => {
    return () => {
      const sheet = sheetRef.current
      if (!sheet) return
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet)
      sheetRef.current = null
    }
  }, [])

  const paint = (width: number) => {
    if (!sheetRef.current) {
      const sheet = new CSSStyleSheet()
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      sheetRef.current = sheet
    }
    sheetRef.current.replaceSync(`.settings-window{--settings-side:${width}px}`)
  }

  const applySide = (raw: number) => {
    const width = Math.max(SIDE_MIN, Math.min(SIDE_MAX, raw))
    widthRef.current = width
    setSide(width)
    paint(width)
  }

  const onResizeKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16
    let next: number
    if (event.key === 'ArrowLeft') next = widthRef.current - step
    else if (event.key === 'ArrowRight') next = widthRef.current + step
    else if (event.key === 'Home') next = SIDE_MIN
    else if (event.key === 'End') next = SIDE_MAX
    else return
    event.preventDefault()
    event.stopPropagation()
    applySide(next)
  }

  const onResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const startX = event.clientX
    const start = widthRef.current
    event.currentTarget.setPointerCapture(event.pointerId)
    const move = (next: PointerEvent) => applySide(start + next.clientX - startX)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onNavKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(event.key) || sections.length === 0) return
    event.preventDefault()
    const index = Math.max(0, sections.findIndex((item) => item.id === section))
    let next = index
    if (event.key === 'ArrowDown') next = (index + 1) % sections.length
    else if (event.key === 'ArrowUp') next = (index - 1 + sections.length) % sections.length
    else if (event.key === 'Home') next = 0
    else next = sections.length - 1
    const id = sections[next].id
    setSection(id)
    requestAnimationFrame(() => document.getElementById(`settings-tab-${id}`)?.focus())
  }

  const hardwarePending = app.settings.hardwareAcceleration !== app.hardwareAccelerationLive
  const lowMemoryPending = app.settings.lowMemory !== app.lowMemoryLive
  const title = sections.length > 0 ? sections.find((item) => item.id === section)?.title ?? '' : pack.settings

  return (
    <FindContext.Provider value={needle}>
    <SettleContext.Provider value={bumpSettle}>
    <Dialog open={open} onOpenChange={(next) => { if (!next && !conflict && !confirmShortcutReset) onClose() }}>
      <DialogContent
        className={maximized ? 'settings-window is-max' : 'settings-window'}
        overlayClassName="scrim-settings"
        data-no-track-nav=""
        showCloseButton={false}
        onPointerDownOutside={keepSelect}
        onFocusOutside={keepSelect}
      >
        <DialogDescription className="sr-only">{pack.settingsNote}</DialogDescription>
        <div className="st-shell">
          <aside className="st-side">
            <span className="st-side-title">{pack.settings}</span>
            <label className="st-search">
              <SearchIcon />
              <Input variant="bare" ref={searchRef} value={query} placeholder={pack.settingsSearch} aria-label={pack.settingsSearch} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <AxisScroll className="st-nav-scroll" shade watch={sections.map((item) => item.id).join(' ')}>
              {(ref) => (
                <div ref={ref} className="cmd-scroll-body st-nav" role="tablist" aria-orientation="vertical" aria-label={pack.settings} onKeyDown={onNavKey}>
                  {sections.map((item, index) => {
                    const { icon: NavIcon, group } = NAV_META[item.id]
                    const split = index > 0 && NAV_META[sections[index - 1].id].group !== group
                    return (
                      <Fragment key={item.id}>
                        {split ? <div className="st-nav-sep" role="presentation" /> : null}
                        <button
                          id={`settings-tab-${item.id}`}
                          type="button"
                          role="tab"
                          aria-selected={section === item.id}
                          aria-controls="settings-panel"
                          tabIndex={section === item.id ? 0 : -1}
                          className={section === item.id ? 'st-tab on' : 'st-tab'}
                          onClick={() => setSection(item.id)}
                        >
                          <NavIcon className="st-tab-icon" />
                          <FadeText className="st-tab-title"><Hl text={item.title} /></FadeText>
                          {needle ? <span className="st-count">{item.count}</span> : null}
                        </button>
                      </Fragment>
                    )
                  })}
                </div>
              )}
            </AxisScroll>
          </aside>
          <div
            className="st-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={pack.listWidth}
            aria-valuemin={SIDE_MIN}
            aria-valuemax={SIDE_MAX}
            aria-valuenow={side}
            tabIndex={0}
            onPointerDown={onResize}
            onKeyDown={onResizeKey}
          />
          <div className="st-main" id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${section}`}>
            <header
              className="st-head"
              onDoubleClick={(event) => {
                if (event.target instanceof Element && event.target.closest('button')) return
                toggleMax()
              }}
            >
              <DialogTitle asChild>
                <h3 className="st-head-title">
                  <Hl text={title} />
                  {needle && sections.length > 0 ? ` · ${pack.settingsResults}` : ''}
                </h3>
              </DialogTitle>
              <span className="st-head-actions">
                {section === 'shortcuts' && sections.length > 0 ? (
                  <Hint label={pack.settingsShortcutReset}>
                    <button type="button" className="icon-btn" aria-label={pack.settingsShortcutReset} disabled={!shortcutsChanged} onClick={() => setConfirmShortcutReset(true)}>
                      <RestoreIcon />
                    </button>
                  </Hint>
                ) : null}
                <Hint label={maximized ? pack.settingsMaximizeBack : pack.settingsMaximize}>
                  <button
                    type="button"
                    className="icon-btn st-max"
                    aria-label={maximized ? pack.settingsMaximizeBack : pack.settingsMaximize}
                    aria-pressed={maximized}
                    data-toggled={toggled || undefined}
                    onClick={toggleMax}
                  >
                    {maximized ? <ShrinkIcon key="back" /> : <ExpandIcon key="max" />}
                  </button>
                </Hint>
                <button type="button" className="icon-btn" aria-label={pack.close} onClick={onClose}>
                  <HeadCloseIcon />
                </button>
              </span>
            </header>
            {sections.length === 0 ? (
              <div className="st-empty">
                <span className="cmd-empty-title">{pack.noResults}</span>
                <span className="cmd-empty-hint">{pack.noResultsHint}</span>
              </div>
            ) : (
              <AxisScroll className="st-scroll" shade watch={`${section}:${settle}`}>
                {(ref) => (
                  <div ref={ref} className="cmd-scroll-body st-body">
                    {section === 'language' ? <LanguagePage /> : null}
                    {section === 'shortcuts' ? <ShortcutsPage capture={capture} onCapture={setCapture} /> : null}
                    {section === 'operators' ? <OperatorsPage /> : null}
                    {section === 'writing' ? (
                      <section className="st-page">
                        <SettingsGroup>
                          <SwitchRow title={pack.settingsConfirmWrite} hint={pack.settingsConfirmWriteHint} on={prefs.confirmWrite} onChange={setConfirmWrite} />
                          <SwitchRow title={pack.settingsConfirmReset} hint={pack.settingsConfirmResetHint} on={prefs.confirmReset} onChange={setConfirmReset} />
                          <SwitchRow title={pack.settingsConfirmClear} hint={pack.settingsConfirmClearHint} on={prefs.confirmClearLoad} onChange={setConfirmClearLoad} />
                          <SwitchRow title={pack.settingsConfirmClose} hint={pack.settingsConfirmCloseHint} on={prefs.confirmClose} onChange={setConfirmClose} />
                          <SwitchRow title={pack.settingsBackup} hint={pack.settingsBackupHint} on={app.settings.backupBeforeWrite} onChange={(next) => setAppSetting('backupBeforeWrite', next)} />
                        </SettingsGroup>
                      </section>
                    ) : null}
                    {section === 'playback' ? (
                      <section className="st-page">
                        <SettingsGroup>
                          <SwitchRow
                            title={pack.settingsThrottle}
                            hint={pack.settingsThrottleHint}
                            on={app.settings.backgroundThrottling}
                            onChange={(next) => setAppSetting('backgroundThrottling', next)}
                          />
                          <SwitchRow title={pack.settingsSmooth} hint={pack.settingsSmoothHint} on={prefs.smoothPlayback} onChange={setSmoothPlayback} />
                          <SwitchRow title={pack.settingsRememberVolume} hint={pack.settingsRememberVolumeHint} on={prefs.rememberVolume} onChange={setRememberVolume} />
                        </SettingsGroup>
                      </section>
                    ) : null}
                    {section === 'appearance' ? (
                      <section className="st-page">
                        <SettingsGroup>
                          <SettingsRow title={pack.settingsTheme}>
                            <span className="st-select">
                              <Picker
                                label={pack.settingsTheme}
                                value={app.settings.theme}
                                align="end"
                                items={[
                                  { value: 'system', label: pack.themeSystem },
                                  { value: 'light', label: pack.themeLight },
                                  { value: 'dark', label: pack.themeDark }
                                ]}
                                onChange={(value) => setAppSetting('theme', value as ThemeChoice)}
                              />
                            </span>
                          </SettingsRow>
                          <SettingsRow title={pack.settingsFont}>
                            <span className="st-select">
                              <Picker
                                label={pack.settingsFont}
                                value={font}
                                align="end"
                                items={FONTS.map((item) => ({ value: item.id, label: item.name || pack.fontSystem }))}
                                onChange={(value) => setFont(value as FontId)}
                              />
                            </span>
                          </SettingsRow>
                          <SettingsRow title={pack.settingsScale}>
                            <span className="st-select">
                              <Picker
                                label={pack.settingsScale}
                                value={String(app.settings.uiScale)}
                                align="end"
                                items={UI_SCALES.map((value) => ({ value: String(value), label: `${value}%` }))}
                                onChange={(value) => setAppSetting('uiScale', Number(value))}
                              />
                            </span>
                          </SettingsRow>
                        </SettingsGroup>
                      </section>
                    ) : null}
                    {section === 'system' ? (
                      <section className="st-page">
                        <SettingsGroup title={pack.settingsWindow}>
                          <SwitchRow title={pack.settingsOnTop} hint={pack.settingsOnTopHint} on={app.settings.alwaysOnTop} onChange={(next) => setAppSetting('alwaysOnTop', next)} />
                          <SwitchRow title={pack.settingsRestore} hint={pack.settingsRestoreHint} on={app.settings.restoreBounds} onChange={(next) => setAppSetting('restoreBounds', next)} />
                        </SettingsGroup>
                        <SettingsGroup title={pack.settingsFileList}>
                          <SwitchRow title={pack.settingsFormatBadges} hint={pack.settingsFormatBadgesHint} on={prefs.showFormatBadges} onChange={setShowFormatBadges} />
                          <SwitchRow title={pack.settingsPreview} hint={pack.settingsPreviewHint} on={prefs.showPreview} onChange={setShowPreview} />
                          <SwitchRow
                            title={pack.settingsLimitFiles}
                            hint={pack.settingsLimitFilesHint}
                            on={app.settings.maxFiles !== MAX_FILES_UNLIMITED}
                            onChange={(on) => {
                              if (!on) lastLimit.current = app.settings.maxFiles
                              setAppSetting('maxFiles', on ? lastLimit.current : MAX_FILES_UNLIMITED)
                            }}
                          />
                          {app.settings.maxFiles !== MAX_FILES_UNLIMITED ? (
                            <StepRow
                              label={pack.settingsMaxFiles}
                              hint={pack.settingsMaxFilesHint}
                              wide
                              value={app.settings.maxFiles}
                              min={1}
                              max={MAX_FILES_CAP}
                              onChange={(next) => setAppSetting('maxFiles', next)}
                            />
                          ) : null}
                        </SettingsGroup>
                        <SettingsGroup title={pack.settingsPerformance}>
                          <SwitchRow
                            title={pack.settingsHardware}
                            hint={hardwarePending ? pack.settingsHardwareRestart : pack.settingsHardwareHint}
                            on={app.settings.hardwareAcceleration}
                            onChange={(next) => setAppSetting('hardwareAcceleration', next)}
                          />
                          {app.efficiencySupported ? (
                            <SwitchRow
                              title={pack.settingsEfficiency}
                              hint={pack.settingsEfficiencyHint}
                              on={app.settings.efficiencyMode}
                              onChange={(next) => setAppSetting('efficiencyMode', next)}
                            />
                          ) : null}
                          <SwitchRow
                            title={pack.settingsLowMemory}
                            hint={lowMemoryPending ? pack.settingsLowMemoryRestart : pack.settingsLowMemoryHint}
                            on={app.settings.lowMemory}
                            onChange={(next) => setAppSetting('lowMemory', next)}
                          />
                          <ClearCacheRow />
                        </SettingsGroup>
                      </section>
                    ) : null}
                    {section === 'updates' ? <UpdatePage /> : null}
                    {section === 'logs' ? <LogsPage /> : null}
                    {section === 'export' ? <ExportPage /> : null}
                  </div>
                )}
              </AxisScroll>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={conflict !== null} onOpenChange={(next) => { if (!next) setConflict(null) }}>
      <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{pack.settingsShortcutConflict}</DialogTitle>
          <DialogDescription>
            {conflict
              ? pack.settingsShortcutConflictBody(
                  formatChord(conflict.chord),
                  conflict.others.map((id) => String(pack[LABEL[id]])).join(', ')
                )
              : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button type="button" className="btn" onClick={() => setConflict(null)}>
            <span>{pack.cancel}</span>
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              if (!conflict) return
              setShortcut(conflict.id, conflict.chord)
              setConflict(null)
            }}
          >
            <span>{pack.settingsShortcutReplace}</span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={confirmShortcutReset} onOpenChange={setConfirmShortcutReset}>
      <DialogContent className="ask-dialog" size="md" closeLabel={pack.close} data-no-track-nav="" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{pack.settingsShortcutResetTitle}</DialogTitle>
          <DialogDescription>{pack.settingsShortcutResetBody}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button type="button" className="btn" onClick={() => setConfirmShortcutReset(false)}>
            <span>{pack.cancel}</span>
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              resetShortcuts()
              setConfirmShortcutReset(false)
              notify({ kind: 'ok', text: pack.settingsShortcutsReset })
            }}
          >
            <span>{pack.settingsShortcutReset}</span>
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </SettleContext.Provider>
    </FindContext.Provider>
  )
}

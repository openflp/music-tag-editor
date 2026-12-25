import type { Pack } from '@shared/i18n'
import { EDITABLE_SHORTCUTS, formatChord, useShortcut, type ShortcutId } from '@/features/settings/prefs'
import { useI18n } from '@/shared/i18n'
import { Hl, SettingsGroup } from './settings-ui'
import { LABEL, SHORTCUT_GROUPS } from './settings-model'

function ShortcutRow({ id, capture, onCapture }: { id: ShortcutId; capture: ShortcutId | null; onCapture: (id: ShortcutId | null) => void }) {
  const { pack } = useI18n()
  const chord = useShortcut(id)
  const live = capture === id
  return (
    <div className="st-row st-compact">
      <span className="st-copy">
        <span className="st-title"><b><Hl text={String(pack[LABEL[id]])} /></b></span>
      </span>
      <button type="button" className={live ? 'st-key on' : 'st-key'} onClick={() => onCapture(live ? null : id)}>
        {live ? pack.settingsPressKeys : formatChord(chord) || pack.settingsNone}
      </button>
    </div>
  )
}

/** Сочетания клавиш по разделам меню: «Файл», «Правка», «Вид», «Окно», «Справка». */
export function ShortcutsPage({ capture, onCapture }: { capture: ShortcutId | null; onCapture: (id: ShortcutId | null) => void }) {
  const { pack } = useI18n()
  const known = new Set<ShortcutId>(EDITABLE_SHORTCUTS.map((item) => item.id))
  const placed = new Set<ShortcutId>()
  const groups = SHORTCUT_GROUPS.map((group) => ({ title: group.title, ids: group.ids.filter((id) => known.has(id)) }))
  for (const group of groups) for (const id of group.ids) placed.add(id)
  // сочетания, не вошедшие ни в один раздел, не теряются
  const rest = EDITABLE_SHORTCUTS.map((item) => item.id).filter((id) => !placed.has(id))
  if (rest.length) groups[groups.length - 1].ids.push(...rest)
  const titles: Record<(typeof SHORTCUT_GROUPS)[number]['title'], keyof Pack> = { file: 'file', edit: 'edit', view: 'view', window: 'window', help: 'help' }
  return (
    <section className="st-page">
      {groups.filter((group) => group.ids.length > 0).map((group) => (
        <SettingsGroup key={group.title} title={String(pack[titles[group.title]])}>
          {group.ids.map((id) => (
            <ShortcutRow key={id} id={id} capture={capture} onCapture={onCapture} />
          ))}
        </SettingsGroup>
      ))}
    </section>
  )
}

# Аудит: дубли в коде и стилях

**Проект:** Music Tag Editor
**Дата:** 23.12.2026
**Как искали:** скрипт по одинаковым блокам, именам функций и CSS-правилам в `src`, `shared`, `electron`, затем ручной просмотр основных совпадений. Дубли с разными именами и разным оформлением могли не найтись. Таблицы описывают состояние до исправлений, итог в разделе «Что сделано».

Пути ниже даны от `src/renderer/src/`.

## Код

| № | Что повторяется | Где | Единое место | Приоритет |
|---|---|---|---|---|
| 1 | Вычисление текущего файла (focus → anchor → selected) | `titlebar-menus.tsx` (дважды), `palette-commands.tsx`, `use-bindings.ts` | уже есть `currentTrackPath` в `model/helpers.ts` | Высокий |
| 2 | `TrackVm` → вход плана (`toView`) | `track-sidebar/list-model.ts`, `chrome/CommandPalette.tsx` | уже есть `planOf` в `model/helpers.ts` | Высокий |
| 3 | Кнопка «Копировать» со сменой значка | `info-pane.tsx` (`CopyButton`), `toolbar-actions.tsx`, `SidebarStatus.tsx` | `shared/ui/copy-button.tsx` | Высокий |
| 4 | Секции: порядок, свёрнутые, перетаскивание, хранение в `localStorage` | `ExportPane.tsx`, `TagTable.tsx`, частично `info-pane.tsx` | хук `useSections(ключи, список)` | Высокий, самый крупный |
| 5 | Названия полей тегов | `model/helpers.ts`: `stepLabel` и `previewWords`; похожий список `FIELD_LABEL` в `shared/plan.ts` | одна функция `fieldLabels(pack)` | Средний |
| 6 | Действия правки (undo, cut, copy, remove…) | `shared/lib/edit-actions.ts`: `inputActions` и `richActions` | общая основа; `paste` и `selectAll` остаются разными | Средний |
| 7 | Список ключей состояния для кэшей и истории | `model/selectors.ts` (`PLAN_INPUT_KEYS`), `model/helpers.ts` (`HISTORY_KEYS`, `BULK_KEYS`) | один базовый список и добавки к нему | Средний: при новом поле легко забыть один из списков |
| 8 | Начальные значения массовых правок | `model/store.ts`: начальное состояние и `clear` | `...emptyBulk()` | Средний |
| 9 | Подписи «Развернуть все» / «Свернуть все» строками в коде | `ExportPane.tsx`, `TagTable.tsx`, `info-pane.tsx` | ключи в `shared/i18n.ts` | Низкий |
| 14 | `samePaths` (сравнение списков путей) | `model/helpers.ts`, `track-sidebar/list-model.ts` | оставить одну в `model/helpers.ts` | Низкий |

## Стили

Пути от `app/`. Повторно объявлены 33 селектора из 1312. Часть из них это намеренные переопределения и стили поверх библиотеки (`cet.css`).

| № | Что | Где | Что сделать | Приоритет |
|---|---|---|---|---|
| 10 | Шапка редактора с toolbar переопределяется по нескольку раз: `height`, `min-height`, `gap`, `flex` | `styles/20-preview.css` (строки 202–270), `styles/23-editor-spacing.css` | собрать в один блок с итоговыми значениями | Высокий |
| 11 | `.player-seek` объявлен трижды в двух файлах | `styles/19-layout-final.css`, `styles/14-ui-overrides.css` | свести в `styles/10-player.css` | Средний |
| 12 | `.editor .sheet > .sheet-tabs` в трёх файлах | `14-ui-overrides.css`, `21-tabs-pill.css`, `23-editor-spacing.css` | свести в один файл | Средний |
| 13 | Одинаковые тела правил | `.cmd-mark`/`.hist-mark`/`.folder-lead`; две кнопки titlebar в `02-titlebar.css` | объединить селекторы | Низкий |

## Неиспользуемое

- `components/ui/sonner.tsx` нигде не импортируется: уведомления идут через `toast.tsx`. Можно удалить вместе с зависимостью `sonner`, если она есть только ради него.

## Не считать дублями

- `Collapse` в `settings-ui.tsx` это обёртка над общим `shared/ui/collapse.tsx`.
- `pathKey` в `model/helpers.ts` и `shared/filename.ts` берут платформу из разных источников.

## Порядок работы

1. №1, №2, №14 и удаление `sonner`: замены на уже существующий код.
2. №3, №5, №8.
3. №4.
4. Стили (№10–13), с визуальной проверкой после каждого шага: порядок правил влияет на результат.

## Что сделано

Закрыты пункты 1–14 и неиспользуемый `sonner`.

| Пункт | Решение |
|---|---|
| 1, 2, 14 | Используются `currentTrackPath`, `planOf`, `samePaths` из `model/helpers.ts` |
| 3 | `shared/ui/copy-swap.tsx`: общий значок и срок показа галочки. Разметка кнопок осталась своя |
| 4 | `widgets/metadata-form/sections.tsx`: `useSections` и `Section` для всех трёх вкладок |
| 5 | `shared/field-labels.ts` |
| 6 | `commandActions` в `edit-actions.ts` |
| 7 | `PLAN_BULK_KEYS`: новое поле массовых правок добавляется в один список |
| 8 | `...emptyBulk()` |
| 9 | Ключи `expandAll`, `collapseAll`, `resetSectionOrder` в `shared/i18n.ts` |
| 10–13 | Правила объединены, перекрытые объявления удалены. `.player-seek` собран в `19-layout-final.css`, а не в `10-player.css`: так сохраняется порядок каскада |

Изменения в поведении: вкладки «Экспорт», «Теги» и «Информация» теперь переставляют разделы одинаково. На «Экспорте» после перестановки с клавиатуры фокус остаётся на ручке, а при перетаскивании задаётся `dropEffect = 'move'`.

Проверка: разделы и значок копирования отрисованы в headless Chromium (клавиатура, перетаскивание, сворачивание, сохранение после перезагрузки); вычисленные стили объединённых правил до и после совпали на тестовой разметке при ширине 300–1000 px (состояния наведения не сравнивались). **Не запускались** приложение в Electron и `npm run typecheck` с настоящими типами зависимостей.

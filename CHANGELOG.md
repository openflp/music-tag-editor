# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Removed

- Конвертер форматов: FFmpeg больше не используется. Переименование, списки, обложки и ZIP остались.
- Редактор Monaco: комментарий и текст песни теперь всегда обычные текстовые поля; зависимость `monaco-editor` удалена.

### Added

- Окно записи тегов: вид «дерево папок / список»; у файла и папки кнопки «отменить изменения» и «не записывать».
- Вкладка «Настройки → Оформление»: тема, шрифт интерфейса и масштаб окна (80–150 %).
- Светлая тема и выбор на вкладке «Оформление»: как в системе (по умолчанию), светлая, тёмная. Смена темы анимирована.
- Языковой пакет (`.json`) можно перетащить в окно: он загружается и сразу выбирается.

### Fixed

- Кнопки справа в заголовке окна не сдвигаются при смене масштаба.
- Анализ темпа и тональности не запускается при пролистывании списка, не читает файлы длиннее 20 минут и не зависает после сбоя.
- Для AIFF и WMA показывается, что плеер и анализ их не поддерживают.
- Повреждённый файл настроек больше не мешает запуску.
- Копирование большого числа файлов в Windows; на macOS копируются сами файлы.
- Языковой пакет переводит и те надписи, что были зашиты в код: вкладку экспорта и конвертера, дополнительные теги, сообщения об ошибках. Образец пакета нужно сохранить заново, чтобы увидеть новые ключи.
- Выбор языкового пакета (например `zh-cn`) больше не роняет интерфейс с `Invalid language tag`.
- Drag and drop: системные кнопки окна больше не видны поверх оверлея перетаскивания (Windows и macOS).
- Дерево папок: при сворачивании папки с выбранным файлом активная направляющая больше не уезжает вверх вместе со строками.
- Sidebar: раскрытие папки, после которого список начинает прокручиваться вниз, больше не включает тень у верхнего края.
- Ползунок прокрутки в низкой области не выходит за пределы своей дорожки.
- Запись тегов: после сбоя процесса записи пакет не пишется повторно; маска имени и ручные номера не применяются второй раз; дробный BPM записывается целым; правки во время записи не теряются.
- Замена и удаление обложки сохраняют остальные картинки; несколько исполнителей и жанров показываются через «; » и не теряются.
- Записи на диск идут по очереди; процесс записи завершается после пакета; «Сохранить копию» не меняет оригинал; перезагрузка окна спрашивает о несохранённых правках.
- Лимит текста песни поднят с 8000 до 100 000 символов.

### Added

- Экспорт в ZIP-архив: все или выбранные треки, с сохранением структуры папок или в одной папке, по желанию с картинками из папок и плейлистом M3U8. Берутся файлы с диска, несохранённые правки в архив не попадают. Новая зависимость `yazl`.
- Режим эффективности Windows 11 (настройки, раздел «Система»): пока окно свёрнуто или скрыто и музыка не играет, приложение получает EcoQoS и низкий приоритет; запись тегов и звуковой сервис не замедляются. По умолчанию выключен. Новая зависимость `koffi`.
- Комментарий и текст песни: свой ползунок прокрутки и своя ручка растягивания вместо системных.
- README: пометка, что на macOS приложение не тестируется.
- Левая панель скрывается перетаскиванием: если тянуть разделитель дальше минимальной ширины (ещё на 40 px), панель закрывается с обычной анимацией. Пока кнопка мыши зажата, жест не обрывается: если повести разделитель обратно, панель снова показывается. Курсор остаётся `col-resize` на всё время перетаскивания, прежняя минимальная ширина сохраняется для повторного открытия.

### Changed

- Звук плеера переведён с тега `<audio>` на howler.js (HTML5-режим): загрузка, воспроизведение, пауза, перемотка, громкость и события конца и ошибок идут через него. В CSP для `media-src` добавлен `data:`, его использует howler при выгрузке трека.

- Крупные файлы разбиты на модули, поведение не менялось. `styles.css` теперь точка входа с `@import` (порядок импортов равен порядку каскада), правила лежат в `src/renderer/src/app/styles/` по разделам интерфейса. `SaveBar.tsx`, `TrackSidebar.tsx`, `Chrome.tsx`, `titlebar.tsx`, `Player.tsx` и `store.ts` разнесены по файлам своих каталогов (`SaveBar.tsx`, `Chrome.tsx` и `store.ts` остались публичными точками входа с реэкспортами, импорты в остальном коде не менялись).

- Максимальная ширина списка слева увеличена: 350 → 560 px.
- Меню «…» перенесено из titlebar в toolbar редактора. Действия «Копировать файл / путь» и «Убрать из списка» добавлены в существующее меню «…» toolbar, «Показать в папке» и «Открыть» не дублируются (они уже есть кнопками на каждой вкладке, в том числе на вкладке «Файл»).

- Дерево папок: залипающие папки (sticky scroll как в VS Code). При прокрутке внутри папки её строка и строки родителей (до 4) остаются сверху списка; конец содержимого выталкивает папку вверх. Клик по залипшей папке прокручивает к ней, клик по шеврону ещё и сворачивает её.
- Вид «список»: сверху показаны число файлов и кнопка «Очистить». Массовые правки, нумерация, отмена и запись в этом виде действуют на все файлы списка, а в виде «дерево» — по-прежнему в пределах папки текущего файла (`grouped` в хранилище). При смене вида применённые ко всем значения переходят в черновики файлов, история отмены сбрасывается, шаблон имени переносится.
- Дерево папок: «компактные папки» как в VS Code. Цепочка раскрытых папок без файлов и с единственной подпапкой показывается одной строкой (`resources / models / samples`). Корни не склеиваются; свёрнутая папка обрывает цепочку. Клик по имени сегмента сворачивает именно его папку.
- Дерево папок: контекстное меню папки и любого сегмента цепочки (развернуть или свернуть, папка в проводнике, копировать путь, для корня закрыть папку).
- Sidebar: отступ вложенности увеличен до 20 px (`--tree-indent`), строки больше не перекрывают направляющую от шеврона. Анимации шевронов, строк, переключателя вида и открытия панели переработаны; отступ кнопки вида списка в titlebar от верхнего края увеличен до 6 px.
- Переключатель «дерево / список» перенесён из сайдбара в titlebar, к правому краю зоны сайдбара; при скрытом сайдбаре он гаснет. Вид хранится в общем `features/editor/lib/side-view.ts`.
- Дерево папок: направляющая вложенности, ведущая к выбранному файлу, подсвечена (`--line-active`).
- Голубой акцентный цвет (оттенок 210°, расщеплённая комплементарная схема вместе с `--danger` 0° и `--ok` ≈152°): `--accent`, `--link`, фокус и выделение в редакторе комментариев.
- Settings window rebuilt: the sidebar now fills the whole window height (`#191919`), and the content area (`#1f1f1f`) has its own title bar with the name of the current tab, the maximize button and the close button. The separate window title bar is removed.
- Settings: the window title "Settings" sits at the top of the sidebar, sidebar items have 18 px side margins, the search field is 30 px (`#252525`), the selected tab is 35 px (`#3b3b3b`), and the sidebar is separated from the content by a `#303030` line. Content blocks have no dividers or card outlines.
- Settings sidebar: icons on every tab, tabs split into three groups by separators, rounded-rectangle search field and tabs (12 px). Fixed the missing vertical line between the sidebar and the content.

### Fixed

- Анимации кнопок обновить / фильтры / очистить: кнопки строки папки появляются и уходят по одной, согласованно с именем и счётчиком (раньше блок кнопок ехал целиком, а имя и счётчик двигались невпопад); замена «обновить ↔ стоп» идёт ступенями, без двух полупрозрачных значков одновременно; индикатор чтения раскрывается по ширине вместо вставки кадром; кнопки панели плоского списка появляются по очереди; у `.icon-btn` плавно меняются фон, цвет и состояние disabled.

- Сайдбар в режиме «дерево»: убраны верхняя линия разделения у списка и линия под прикреплёнными папками, тень осталась. В режиме «список» линия на месте.

- Дерево: клик по любому сегменту компактной цепочки («folder 1 / folder 2 / folder 3») раскрывает или сворачивает всю строку и показывает файлы. Раньше клик по среднему сегменту сворачивал именно его, хвост цепочки пропадал из названия, а файлы не показывались. Контекстное меню сегмента по-прежнему даёт путь и имя именно этой папки, а пункт «Свернуть / Раскрыть» действует на всю строку.

- Дерево: переработаны прикреплённые (sticky) папки. Состав цепочки обновляется синхронно в том же кадре, что и прокрутка (раньше слот отставал от окна строк и мигал), выталкивание концом содержимого применяется напрямую к DOM без перерисовки React на каждый пиксель, контейнер смонтирован всегда, у конца списка цепочка не пропадает.

- Дерево: линии вложенности показываются только при наведении на сайдбар (или фокусе внутри него).

- Дерево: точка несохранённых правок у папки стоит слева от имени и появляется с той же анимацией, что у файлов.
- Дерево: при глубокой вложенности появляется горизонтальный скроллбар (ширина считается по глубине и длине имён папок), прикреплённые папки прокручиваются вместе с содержимым. Максимум прикреплённых папок увеличен с 4 до 6, но не больше трети высоты списка.

- Titlebar: переключатель «дерево / список» снова нажимается. Раньше длинное имя файла в заголовке окна заходило на кнопку, а его drag-область (`-webkit-app-region`) перекрывала no-drag кнопки, и клик двигал окно. Кнопка теперь лежит в последнем по DOM регионе заголовка.
- Длинное имя файла больше не сдвигает заголовок и не выходит за границы: название стоит в titlebar с неподвижным левым краем у края редактора, справа ограничено группой кнопок панелей и затухает (FadeText).

## [0.1.1] - 2026-12-13

### Added

- File preview in the sidebar: hold the pointer over a file for about a second and a card with the cover, title, artist, album, format, duration, bitrate, sample rate, size and the full path (long paths wrap at the folder separators) appears. A neighbouring file is shown faster (about 0.25 s). The card hides on scroll, click, drag, key press and when the pointer leaves the list.
- Tooltips for the buttons on the Updates page (Check, Open releases, Open release and the version links).

### Changed

- The application icon is now drawn in the accent colour (taken from the repository).
- Settings → Updates: the status icon is removed from the card; the state is shown by the title and the colour of the card.
- Check on the Updates page: repeated clicks no longer start extra checks. A click while a check is running is ignored, the spinner stays for at least 0.6 s, and the button is inactive for 4 s after a check (its tooltip says so). After a failed check the main process rejects new attempts for 15 s instead of asking GitHub again.
- Menu checkboxes and radio items no longer reserve a column on the right. The tick follows the label of a checked item, and the keyboard shortcut stays at the right edge, aligned with the other items.

### Fixed

- The undo and redo history menu (right click on the buttons) is as wide as its content, up to 380 px, so longer step names fit.

## [0.1.0] - 2026-12-11

First public release.

### Added

- Smooth transition from the start window to the editor: the start window fades out, then the header and the form slide in. Disabled with the system "reduce motion" setting.
- Animation for dropdown menus, the menu bar, submenus, context menus and select lists (fade, a small shift from the anchor side and a slight scale). Disabled with "reduce motion".
- A spinner is shown in the comment and lyrics fields while the Monaco editor is loading on the first open of the tab (it stays until the editor draws its first frame, so there is no empty frame in between).
- Player: the setting "Smooth start and stop" (Settings → Playback, on by default). When off, play, pause and track switching react almost instantly (a 30 ms ramp is kept against clicks) instead of fading over 0.4 s.
- Low memory mode (Settings → Application, applied after a restart): plain text boxes instead of Monaco for the comment and lyrics, the analysis worker is stopped when it finishes, smaller cover caches, and a lighter Chromium configuration. In a test it saves about 20% of memory.
- Detune (tuning offset from A = 440 Hz, in cents) in the Rhythm section of the Information tab. Shown for a single track, not written to tags.
- Screenshot and a detailed description of features, safe writing, shortcuts and privacy in the English and Russian README.
- Windows installer page with checkboxes for the Explorer context menu entries (audio files and folders) and for the desktop and Start menu shortcuts.
- A value of 0 for the "Maximum files" setting now means no limit, and the input field is wider.
- macOS disk image and Debian package builds in the release workflow.
- English and Russian README, contributing guide, security policy and issue and pull request templates.

### Changed

- Smaller installer: only the packages the main process loads at run time (`electron-store`, `music-metadata`, `node-taglib-sharp`, `custom-electron-titlebar`) stay in `dependencies`. Everything the renderer needs is already bundled by Vite and moved to `devDependencies`, so it is no longer packed into `app.asar` a second time (`app.asar` went from about 256 MB to about 42 MB). Checked on a packaged build: tags are read and written, analysis, settings and the Monaco chunk work.
- The strings for expanding and collapsing sections in the Information tab and the "could not refresh the list" message moved into the language packs (they were hard-coded, so custom language packs could not translate them).
- New script `npm run lint:css`; the CI pipeline and CONTRIBUTING use it. Documentation: screenshot refreshed, architecture notes updated (analysis, low memory mode, undo bursts, dependencies, animations).
- Removed the unused `RhythmBar` component.
- Settings → Updates is rebuilt: a status card (not checked yet, checking, up to date, newer version available, error) with the current version, the time of the last check and context buttons (the newest version is opened with one button), and a list of releases with version, date and badges instead of a table.
- The Monaco editor is now loaded as a separate chunk only when the Comment or Lyrics tab is opened, which lowers memory use at startup for everyone (about 30 MB less when idle in a test).
- Error notifications no longer disappear on a timer: they stay until closed with the cross (no timer bar either). The same error shown again replaces the previous notification instead of stacking. Success and update notifications still expire.
- The copyright holder in the license, `package.json` and the installer is now Open FLP.
- Buttons in the language pack toolbar use deterministic text centering, which fixes shifted labels in packaged builds.
- The README and architecture notes are now written in English with Russian translations.

### Fixed

- Menu bar mode: with one menu open (for example File), hovering another one (Edit) closed the whole menu instead of switching to it. The menu that was closing treated the focus moving to the neighbour as a click outside. Moving between menus of the same bar no longer closes it.
- The Monaco loading spinner flashed for a moment on every switch between tabs. It is now shown only while the editor loads for the first time.
- Text in buttons (for example "Check" and "Open releases" in the settings) sat 1–3 px below the centre and shifted at different screen scales. The label was trimmed to cap height with `text-box` and moved by a fixed `top: 1px`, which was tuned for one button size and one scale (the Languages page already needed its own override). The label is now a line as high as the button's inner area, with no `text-box` and no `top` offset, so every `.btn` is centred the same way. Buttons with another height set `--btn-h`.
- Settings: the "Maximum files" stepper had a different width from the select below it (138 px against 132 px). Both now use one `--settings-control-w` width.
- Typing lag in the fields of the Main tab and in other text fields (file name mask, folder, numbers) with long file lists. On every keystroke the editor took a full snapshot of the drafts of all files and recalculated the labels of all undo and redo steps for the top bar, so the cost grew with the list size. Now a series of typing in one field is a single undo step (a pause of more than 1.2 s or another action starts a new one), and the step labels are calculated only when the history menu is opened. With 1500 files the input handler time dropped from about 35 ms to about 11 ms per keystroke (from 41 to 15 ms with all files selected), and long tasks while typing almost disappeared.
- Windows installer: the Explorer context menu entries ("Open with Music Tag Editor", "Open folder with Music Tag Editor") now use a separate `icon.ico` shipped in the `resources` folder instead of icon index 0 of the exe, so the entries get the application icon.
- Refreshing the list when the source folder is gone or unavailable (deleted, unplugged drive, offline network share) no longer wipes the list and unsaved edits and no longer adds a fake row named after the folder. The list stays as it is, an error is shown, and the files reappear on the next refresh once the folder is back.
- Save status panel (`side-status`): after a write that ended with an error it kept showing "Writing N of N" with a half-filled progress bar instead of the result ("File was not written"). A late progress event from the global listener restored the progress after the write had finished; it is now applied only while saving.

### Security

- Updated `cross-spawn` to 7.1.2, `minimatch` to 11.0.12 and replaced the vulnerable `glob` 7 and `rimraf` 2 dependencies in the build toolchain.

### Removed

- Obsolete audit notes, the fix plan, the roadmap and one-off helper scripts.

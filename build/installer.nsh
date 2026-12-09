; Дополнения установщика NSIS (electron-builder: nsis.include).
;
;  1. Шаг «Язык приложения»: выбор записывается в install-locale.txt рядом с exe, main читает его при запуске
;     (electron/main/index.ts, readInstallerLocale). Без выбора установщика язык английский.
;  2. Пункты контекстного меню Проводника, без fileAssociations (иначе программа стала бы приложением по умолчанию):
;       «Открыть с помощью Music Tag Editor»        для аудиофайлов (форматы из AUDIO_EXTENSIONS, shared/types.ts)
;       «Открыть папку с помощью Music Tag Editor»  для папки и для фона папки
;     Путь приходит аргументом командной строки (electron/main/index.ts, launchPathsFrom).
;  3. Страница «Дополнительные задачи» с галочками: пункт меню для файлов, пункт меню для папок, ярлыки на рабочем
;     столе и в меню «Пуск». При обновлении и тихой установке страницы нет: берутся прежние значения из реестра.
;  4. Снятие пунктов при удалении.
;
; Файл в UTF-8 с BOM: русские строки читает Unicode-сборка NSIS. Папка build/ должна попадать в репозиторий.

!ifndef BUILD_UNINSTALLER
  Var MteLocale
  Var MteRadioRu
  Var MteRadioEn
  Var MteChkFile
  Var MteChkDir
  Var MteChkDesktop
  Var MteChkStart
  Var MteOptFile
  Var MteOptDir
  Var MteOptDesktop
  Var MteOptStart
  Var MteUsePage
!endif

!include LogicLib.nsh
!include nsDialogs.nsh

; --- язык по умолчанию: прежний выбор при обновлении, иначе язык интерфейса Windows ---

!macro customInit
  StrCpy $MteLocale "en"
  StrCpy $MteOptFile 1
  StrCpy $MteOptDir 1
  StrCpy $MteOptDesktop 1
  StrCpy $MteOptStart 1
  StrCpy $MteUsePage 0
  System::Call 'kernel32::GetUserDefaultUILanguage() i.r0'
  ${If} $0 = 1049
    StrCpy $MteLocale "ru"
  ${EndIf}
  ClearErrors
  FileOpen $0 "$INSTDIR\install-locale.txt" r
  ${IfNot} ${Errors}
    FileRead $0 $1 2
    FileClose $0
    ${If} $1 == "ru"
    ${OrIf} $1 == "en"
      StrCpy $MteLocale $1
    ${EndIf}
  ${EndIf}
!macroend

; --- страница выбора языка (на месте приветствия: в мастере оно не нужно) ---

!macro customWelcomePage
  Page custom MteLangPageCreate MteLangPageLeave

  Function MteLangPageCreate
    !insertmacro MUI_HEADER_TEXT "Язык приложения / Application language" "Язык можно сменить позже в настройках. / You can change it later in Settings."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 20u "Выберите язык Music Tag Editor.$\r$\nChoose the language of Music Tag Editor."
    Pop $0
    ${NSD_CreateRadioButton} 12u 34u 100% 12u "Русский"
    Pop $MteRadioRu
    ${NSD_AddStyle} $MteRadioRu ${WS_GROUP}
    ${NSD_CreateRadioButton} 12u 52u 100% 12u "English"
    Pop $MteRadioEn
    ${If} $MteLocale == "ru"
      ${NSD_Check} $MteRadioRu
    ${Else}
      ${NSD_Check} $MteRadioEn
    ${EndIf}
    nsDialogs::Show
  FunctionEnd

  Function MteLangPageLeave
    ${NSD_GetState} $MteRadioRu $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $MteLocale "ru"
    ${Else}
      StrCpy $MteLocale "en"
    ${EndIf}
  FunctionEnd
!macroend

; --- страница «Дополнительные задачи»: галочки (после выбора папки, перед установкой) ---

!macro customPageAfterChangeDir
  Page custom MteTasksPageCreate MteTasksPageLeave

  Function MteTasksPageCreate
    ; обновление и тихая установка идут без вопросов, значения берутся из реестра (customInstall)
    ${If} ${isUpdated}
    ${OrIf} ${Silent}
      Abort
    ${EndIf}
    ${If} $MteLocale == "ru"
      !insertmacro MUI_HEADER_TEXT "Дополнительные задачи" "Отметьте, что нужно добавить."
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Additional tasks" "Select what to add."
    ${EndIf}
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${If} $MteLocale == "ru"
      ${NSD_CreateLabel} 0 0 100% 20u "Выберите дополнительные действия установщика."
      Pop $0
      ${NSD_CreateCheckbox} 12u 28u 100% 12u "Пункт «Открыть с помощью Music Tag Editor» в меню аудиофайлов"
      Pop $MteChkFile
      ${NSD_CreateCheckbox} 12u 46u 100% 12u "Пункт «Открыть папку с помощью Music Tag Editor» в меню папок"
      Pop $MteChkDir
      ${NSD_CreateCheckbox} 12u 64u 100% 12u "Ярлык на рабочем столе"
      Pop $MteChkDesktop
      ${NSD_CreateCheckbox} 12u 82u 100% 12u "Ярлык в меню «Пуск»"
      Pop $MteChkStart
    ${Else}
      ${NSD_CreateLabel} 0 0 100% 20u "Choose what the installer should add."
      Pop $0
      ${NSD_CreateCheckbox} 12u 28u 100% 12u "'Open with Music Tag Editor' in the context menu of audio files"
      Pop $MteChkFile
      ${NSD_CreateCheckbox} 12u 46u 100% 12u "'Open folder with Music Tag Editor' in the context menu of folders"
      Pop $MteChkDir
      ${NSD_CreateCheckbox} 12u 64u 100% 12u "Desktop shortcut"
      Pop $MteChkDesktop
      ${NSD_CreateCheckbox} 12u 82u 100% 12u "Start menu shortcut"
      Pop $MteChkStart
    ${EndIf}
    ${If} $MteOptFile == 1
      ${NSD_Check} $MteChkFile
    ${EndIf}
    ${If} $MteOptDir == 1
      ${NSD_Check} $MteChkDir
    ${EndIf}
    ${If} $MteOptDesktop == 1
      ${NSD_Check} $MteChkDesktop
    ${EndIf}
    ${If} $MteOptStart == 1
      ${NSD_Check} $MteChkStart
    ${EndIf}
    StrCpy $MteUsePage 1
    nsDialogs::Show
  FunctionEnd

  Function MteTasksPageLeave
    ${NSD_GetState} $MteChkFile $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $MteOptFile 1
    ${Else}
      StrCpy $MteOptFile 0
    ${EndIf}
    ${NSD_GetState} $MteChkDir $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $MteOptDir 1
    ${Else}
      StrCpy $MteOptDir 0
    ${EndIf}
    ${NSD_GetState} $MteChkDesktop $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $MteOptDesktop 1
    ${Else}
      StrCpy $MteOptDesktop 0
    ${EndIf}
    ${NSD_GetState} $MteChkStart $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $MteOptStart 1
    ${Else}
      StrCpy $MteOptStart 0
    ${EndIf}
  FunctionEnd
!macroend

; --- пункты контекстного меню ---
; Значок пункта берётся из отдельного icon.ico (extraResources, $INSTDIR\resources), а не из ресурса exe по индексу 0:
; так значок не зависит от того, как электрон-сборка упаковала ресурсы exe.

!macro mteFileVerb ROOT EXT
  WriteRegStr ${ROOT} "Software\Classes\SystemFileAssociations\${EXT}\shell\MusicTagEditor" "" "$1"
  WriteRegStr ${ROOT} "Software\Classes\SystemFileAssociations\${EXT}\shell\MusicTagEditor" "Icon" '"$INSTDIR\resources\icon.ico"'
  WriteRegStr ${ROOT} "Software\Classes\SystemFileAssociations\${EXT}\shell\MusicTagEditor\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro mteShellAddFiles ROOT
  !insertmacro mteFileVerb ${ROOT} ".mp3"
  !insertmacro mteFileVerb ${ROOT} ".wav"
  !insertmacro mteFileVerb ${ROOT} ".ogg"
  !insertmacro mteFileVerb ${ROOT} ".oga"
  !insertmacro mteFileVerb ${ROOT} ".opus"
  !insertmacro mteFileVerb ${ROOT} ".flac"
  !insertmacro mteFileVerb ${ROOT} ".m4a"
  !insertmacro mteFileVerb ${ROOT} ".aac"
  !insertmacro mteFileVerb ${ROOT} ".aif"
  !insertmacro mteFileVerb ${ROOT} ".aiff"
  !insertmacro mteFileVerb ${ROOT} ".wma"
!macroend

!macro mteShellAddFolders ROOT
  WriteRegStr ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor" "" "$2"
  WriteRegStr ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor" "Icon" '"$INSTDIR\resources\icon.ico"'
  WriteRegStr ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor" "" "$2"
  WriteRegStr ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor" "Icon" '"$INSTDIR\resources\icon.ico"'
  WriteRegStr ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%V"'
!macroend

!macro mteLoadOpt VAR NAME
  ClearErrors
  ReadRegDWORD $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "${NAME}"
  ${If} ${Errors}
    StrCpy ${VAR} 1
  ${Else}
    StrCpy ${VAR} $0
  ${EndIf}
!macroend

!macro mteSaveOpt VAR NAME
  ${If} ${VAR} == 1
    WriteRegDWORD SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "${NAME}" 1
  ${Else}
    WriteRegDWORD SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" "${NAME}" 0
  ${EndIf}
!macroend

!macro mteShellRemove ROOT
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.mp3\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.wav\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.ogg\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.oga\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.opus\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.flac\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.m4a\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.aac\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.aif\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.aiff\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\SystemFileAssociations\.wma\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor"
  DeleteRegKey ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor"
!macroend

!macro customInstall
  Push $0
  Push $1
  Push $2

  FileOpen $0 "$INSTDIR\install-locale.txt" w
  FileWrite $0 "$MteLocale"
  FileClose $0

  ${If} $MteLocale == "ru"
    StrCpy $1 "Открыть с помощью Music Tag Editor"
    StrCpy $2 "Открыть папку с помощью Music Tag Editor"
  ${Else}
    StrCpy $1 "Open with Music Tag Editor"
    StrCpy $2 "Open folder with Music Tag Editor"
  ${EndIf}

  ; страницы не было (обновление, тихая установка): прежние значения из реестра, по умолчанию всё включено
  ${If} $MteUsePage != 1
    !insertmacro mteLoadOpt $MteOptFile "MteMenuFile"
    !insertmacro mteLoadOpt $MteOptDir "MteMenuFolder"
    !insertmacro mteLoadOpt $MteOptDesktop "MteShortcutDesktop"
    !insertmacro mteLoadOpt $MteOptStart "MteShortcutStart"
  ${EndIf}
  !insertmacro mteSaveOpt $MteOptFile "MteMenuFile"
  !insertmacro mteSaveOpt $MteOptDir "MteMenuFolder"
  !insertmacro mteSaveOpt $MteOptDesktop "MteShortcutDesktop"
  !insertmacro mteSaveOpt $MteOptStart "MteShortcutStart"

  ; контекстное меню: то, что снято с галочки, не создаётся, а прежнее (при обновлении) убирается
  ${If} $installMode == "all"
    !insertmacro mteShellRemove HKLM
    ${If} $MteOptFile == 1
      !insertmacro mteShellAddFiles HKLM
    ${EndIf}
    ${If} $MteOptDir == 1
      !insertmacro mteShellAddFolders HKLM
    ${EndIf}
  ${Else}
    !insertmacro mteShellRemove HKCU
    ${If} $MteOptFile == 1
      !insertmacro mteShellAddFiles HKCU
    ${EndIf}
    ${If} $MteOptDir == 1
      !insertmacro mteShellAddFolders HKCU
    ${EndIf}
  ${EndIf}

  ; ярлыки создаёт electron-builder; снятые с галочки удаляются сразу после него
  ${If} $MteOptDesktop != 1
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${EndIf}
  ${If} $MteOptStart != 1
    WinShell::UninstShortcut "$newStartMenuLink"
    Delete "$newStartMenuLink"
    StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}

  Pop $2
  Pop $1
  Pop $0
!macroend

!macro customUnInstall
  ${If} $installMode == "all"
    !insertmacro mteShellRemove HKLM
  ${Else}
    !insertmacro mteShellRemove HKCU
  ${EndIf}
!macroend

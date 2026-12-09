; Дополнения установщика NSIS (electron-builder: nsis.include).
;
;  1. Шаг «Язык приложения»: выбор записывается в install-locale.txt рядом с exe, main читает его при запуске
;     (electron/main/index.ts, readInstallerLocale). Без выбора установщика язык английский.
;  2. Пункты контекстного меню Проводника, без fileAssociations (иначе программа стала бы приложением по умолчанию):
;       «Открыть с помощью Music Tag Editor»        для аудиофайлов (форматы из AUDIO_EXTENSIONS, shared/types.ts)
;       «Открыть папку с помощью Music Tag Editor»  для папки и для фона папки
;     Путь приходит аргументом командной строки (electron/main/index.ts, launchPathsFrom).
;  3. Снятие пунктов при удалении.
;
; Файл в UTF-8 с BOM: русские строки читает Unicode-сборка NSIS. Папка build/ должна попадать в репозиторий.

!ifndef BUILD_UNINSTALLER
  Var MteLocale
  Var MteRadioRu
  Var MteRadioEn
!endif

!include LogicLib.nsh
!include nsDialogs.nsh

; --- язык по умолчанию: прежний выбор при обновлении, иначе язык интерфейса Windows ---

!macro customInit
  StrCpy $MteLocale "en"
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

; --- пункты контекстного меню ---

!macro mteFileVerb ROOT EXT
  WriteRegStr ${ROOT} "Software\Classes\SystemFileAssociations\${EXT}\shell\MusicTagEditor" "" "$1"
  WriteRegStr ${ROOT} "Software\Classes\SystemFileAssociations\${EXT}\shell\MusicTagEditor" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr ${ROOT} "Software\Classes\SystemFileAssociations\${EXT}\shell\MusicTagEditor\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro mteShellAdd ROOT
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
  WriteRegStr ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor" "" "$2"
  WriteRegStr ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr ${ROOT} "Software\Classes\Directory\shell\MusicTagEditor\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor" "" "$2"
  WriteRegStr ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor" "Icon" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr ${ROOT} "Software\Classes\Directory\Background\shell\MusicTagEditor\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%V"'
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

  ${If} $installMode == "all"
    !insertmacro mteShellAdd HKLM
  ${Else}
    !insertmacro mteShellAdd HKCU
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

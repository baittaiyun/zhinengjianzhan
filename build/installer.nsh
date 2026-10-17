; Windows 按图标路径缓存图标，旧版装过的电脑会一直显示旧图标。
; 快捷方式改用安装目录里的 icon.ico，路径变了就会重新读图标。
!macro jzRelinkIcon LINK
  ${if} ${FileExists} "${LINK}"
    CreateShortCut "${LINK}" "$appExe" "" "$INSTDIR\resources\resources\icon.ico" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
  ${endif}
!macroend

!macro customInstall
  ${if} ${FileExists} "$INSTDIR\resources\resources\icon.ico"
    !insertmacro jzRelinkIcon "$newDesktopLink"
    !insertmacro jzRelinkIcon "$newStartMenuLink"
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  ${endif}
!macroend

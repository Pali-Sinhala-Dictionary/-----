; Windows installer hooks (Tauri NSIS) - tauri.conf.json -> bundle.windows.nsis.installerHooks
; The app name under the icon is now the Sinhala name (productName). Windows sees that as a new
; program, so before installing we silently uninstall the same app installed under its old names
; (PSED / PSU / Pali-Sinhala Dictionary). Only one copy then remains. User settings are kept:
; the identifier is unchanged and a silent uninstall does not delete app data.
; (ASCII only in this file.)

!macro DPSD_REMOVE_OLD ROOT NAME
  Push $R0
  Push $R1
  ReadRegStr $R0 ${ROOT} "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}" "UninstallString"
  ${If} $R0 != ""
    DetailPrint "Removing the old version (${NAME})..."
    ExecWait '$R0 /S'
    ; the NSIS uninstaller re-launches itself from TEMP, so wait until its registry key is gone
    StrCpy $R1 0
    ${Do}
      ReadRegStr $R0 ${ROOT} "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}" "UninstallString"
      ${If} $R0 == ""
        ${ExitDo}
      ${EndIf}
      Sleep 500
      IntOp $R1 $R1 + 1
    ${LoopUntil} $R1 >= 40
  ${EndIf}
  Pop $R1
  Pop $R0
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro DPSD_REMOVE_OLD HKCU "PSED"
  !insertmacro DPSD_REMOVE_OLD HKLM "PSED"
  !insertmacro DPSD_REMOVE_OLD HKCU "PSU"
  !insertmacro DPSD_REMOVE_OLD HKLM "PSU"
  !insertmacro DPSD_REMOVE_OLD HKCU "Pali-Sinhala Dictionary"
  !insertmacro DPSD_REMOVE_OLD HKLM "Pali-Sinhala Dictionary"
!macroend

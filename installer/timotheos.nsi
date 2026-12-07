; SPDX-License-Identifier: AGPL-3.0-or-later
; Copyright (C) 2026 Edmund P. Valdez
; NSIS installer for Timotheos (Windows x64) with silent in-app auto-update support (/S)

Unicode True
!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "0.6.177"
!endif
!ifndef SRC_DIR
  !define SRC_DIR "..\dist\Timotheos-win32-x64"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\out-win\Timotheos_${VERSION}_Windows_x64-setup.exe"
!endif

Name "Timotheos ${VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Timotheos"
InstallDirRegKey HKCU "Software\Timotheos" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Timotheos.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch Timotheos"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Timotheos" SecMain
  SetOutPath "$INSTDIR"
  SetOverwrite on

  ; During silent in-app updates (/S), wait briefly for the running Timotheos.exe to exit and release file locks
  IfSilent 0 wait_done
    StrCpy $0 0
    wait_loop:
      Sleep 600
      ClearErrors
      FileOpen $1 "$INSTDIR\Timotheos.exe" a
      IfErrors retry_wait
        FileClose $1
        Goto wait_done
      retry_wait:
      IntOp $0 $0 + 1
      IntCmp $0 25 wait_done wait_loop wait_done
    wait_done:

  File /r "${SRC_DIR}\*.*"

  WriteRegStr HKCU "Software\Timotheos" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Timotheos" "Version" "${VERSION}"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Start Menu & Desktop shortcuts
  CreateDirectory "$SMPROGRAMS\Timotheos"
  CreateShortcut "$SMPROGRAMS\Timotheos\Timotheos.lnk" "$INSTDIR\Timotheos.exe" "" "$INSTDIR\Timotheos.exe" 0
  CreateShortcut "$SMPROGRAMS\Timotheos\Uninstall Timotheos.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\Timotheos.lnk" "$INSTDIR\Timotheos.exe" "" "$INSTDIR\Timotheos.exe" 0

  ; Add/Remove Programs registration
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "DisplayName" "Timotheos"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "Publisher" "Edmund P. Valdez"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "DisplayIcon" "$INSTDIR\Timotheos.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos" "NoRepair" 1

  ; Automatically relaunch Timotheos after a silent in-app update
  IfSilent 0 no_relaunch
    Exec '"$INSTDIR\Timotheos.exe"'
  no_relaunch:
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\Timotheos.lnk"
  Delete "$SMPROGRAMS\Timotheos\Timotheos.lnk"
  Delete "$SMPROGRAMS\Timotheos\Uninstall Timotheos.lnk"
  RMDir "$SMPROGRAMS\Timotheos"

  RMDir /r "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Timotheos"
  DeleteRegKey HKCU "Software\Timotheos"
SectionEnd

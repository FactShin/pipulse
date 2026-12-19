Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include nsDialogs.nsh
Name "PiPulse"
OutFile "../dist/PiPulse-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\PiPulse"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "pipulse.ico"
UninstallIcon "pipulse.ico"
!define MUI_ICON "pipulse.ico"
!define MUI_UNICON "pipulse.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to PiPulse"
!define MUI_WELCOMEPAGE_TEXT "Keep an eye on your Pi-hole from a browser, phone or dedicated display.$\r$\n$\r$\nThis will install a local dashboard and Start menu shortcuts for your Windows account. It will not change your Pi-hole settings."
!insertmacro MUI_PAGE_WELCOME
Var Auto
Var Host
Var StartCheck
Var HostText
Page custom SetupOptions ReadOptions
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\PiPulse.exe"
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchDashboard
!define MUI_FINISHPAGE_RUN_TEXT "Open PiPulse"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function LaunchDashboard
 Exec '"$INSTDIR\PiPulse.exe" -state "$INSTDIR\pair.key"'
FunctionEnd

Function .onInit
 StrCpy $Host "http://pi.hole"
 StrCpy $Auto 0
 IfFileExists "$INSTDIR\host.txt" 0 +4
 FileOpen $0 "$INSTDIR\host.txt" r
 FileRead $0 $Host
 FileClose $0
 IfFileExists "$SMSTARTUP\PiPulse.lnk" 0 +2
 StrCpy $Auto 1
FunctionEnd

Function SetupOptions
 !insertmacro MUI_HEADER_TEXT "Connect Pi-hole" "Set the dashboard host and startup preference."
 nsDialogs::Create 1018
 Pop $0
 ${NSD_CreateLabel} 0 8u 100% 12u "Pi-hole v6 address"
 Pop $0
 ${NSD_CreateText} 0 24u 100% 14u "$Host"
 Pop $HostText
 ${NSD_CreateLabel} 0 46u 100% 20u "Use the full web address without /admin. If pi.hole does not resolve, enter the Pi-hole IP address with http:// or https://."
 Pop $0
 ${NSD_CreateCheckbox} 0 82u 100% 14u "Start PiPulse in the background when I sign in"
 Pop $StartCheck
 ${NSD_SetState} $StartCheck $Auto
 ${NSD_CreateLabel} 0 105u 100% 30u "Open the dashboard at http://127.0.0.1:8731/ or from Start. Phone sharing is optional in Settings."
 Pop $0
 nsDialogs::Show
FunctionEnd
Function ReadOptions
 ${NSD_GetText} $HostText $Host
 ${NSD_GetState} $StartCheck $Auto
 StrCpy $0 $Host 7
 StrCpy $1 $Host 8
 ${If} $0 != "http://"
 ${AndIf} $1 != "https://"
 MessageBox MB_OK "Include http:// or https:// in the web address."
 Abort
 ${EndIf}
FunctionEnd
!macro StopLocal
 ${If} ${FileExists} "$INSTDIR\PiPulse.exe"
 System::Call 'Kernel32::SetEnvironmentVariable(t "PIPULSE_SETUP_BIN", t "$INSTDIR\PiPulse.exe")'
 nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -WindowStyle Hidden -Command "Get-Process -Name PiPulse -ErrorAction SilentlyContinue | Where-Object { $$_.Path -eq $$env:PIPULSE_SETUP_BIN } | Stop-Process -Force"'
 Pop $0
 ${EndIf}
!macroend
Section
 !insertmacro StopLocal
 SetOutPath "$INSTDIR"
 File "../dist/PiPulse.exe"
 File "../README.md"
 File "../NOTICES.txt"
 FileOpen $0 "$INSTDIR\host.txt" w
 FileWrite $0 "$Host"
 FileClose $0
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateDirectory "$SMPROGRAMS\PiPulse"
 CreateShortcut "$SMPROGRAMS\PiPulse\PiPulse.lnk" "$INSTDIR\PiPulse.exe" '-state "$INSTDIR\pair.key"'
 CreateShortcut "$SMPROGRAMS\PiPulse\PiPulse Display.lnk" "$INSTDIR\PiPulse.exe" '-state "$INSTDIR\pair.key" -display'
 CreateShortcut "$SMPROGRAMS\PiPulse\Uninstall PiPulse.lnk" "$INSTDIR\Uninstall.exe"
 Delete "$SMSTARTUP\PiPulse.lnk"
 ${If} $Auto = 1
 CreateShortcut "$SMSTARTUP\PiPulse.lnk" "$INSTDIR\PiPulse.exe" '-state "$INSTDIR\pair.key" -open=false'
 ${EndIf}
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiPulse" "DisplayName" "PiPulse"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiPulse" "DisplayIcon" "$INSTDIR\PiPulse.exe"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiPulse" "DisplayVersion" "1.0.0"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiPulse" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
 !insertmacro StopLocal
 Delete "$SMSTARTUP\PiPulse.lnk"
 Delete "$SMPROGRAMS\PiPulse\PiPulse.lnk"
 Delete "$SMPROGRAMS\PiPulse\PiPulse Display.lnk"
 Delete "$SMPROGRAMS\PiPulse\Uninstall PiPulse.lnk"
 RMDir "$SMPROGRAMS\PiPulse"
 Delete "$INSTDIR\PiPulse.exe"
 Delete "$INSTDIR\host.txt"
 Delete "$INSTDIR\pair.key"
 Delete "$INSTDIR\README.md"
 Delete "$INSTDIR\NOTICES.txt"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PiPulse"
SectionEnd

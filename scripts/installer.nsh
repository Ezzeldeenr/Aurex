!include "nsDialogs.nsh"
BrandingText "Aurex Wealth & Finance — Powered by KIT AXIS"

!ifndef BUILD_UNINSTALLER
Var AurexRoleDialog
Var AurexRadioMaster
Var AurexRadioClient
Var AurexIsClient

!macro customPageAfterChangeDir
  Page custom AurexRolePageCreate AurexRolePageLeave
!macroend

Function AurexRolePageCreate
  nsDialogs::Create 1018
  Pop $AurexRoleDialog
  ${If} $AurexRoleDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 28u "اختر نوع التثبيت ودور هذا الجهاز في منظومة Aurex:"
  Pop $0

  ${NSD_CreateRadioButton} 10u 34u 95% 20u "جهاز رئيسي (Master Host) — يستضيف قاعدة البيانات والربط التلقائي للموبايل عبر Tailscale"
  Pop $AurexRadioMaster
  ${NSD_Check} $AurexRadioMaster

  ${NSD_CreateRadioButton} 10u 62u 95% 20u "جهاز فرعي (Client Workstation) — محطة عمل تابعة تتزامن تلقائياً مع الجهاز الرئيسي"
  Pop $AurexRadioClient

  ${NSD_CreateLabel} 10u 92u 95% 32u "ملاحظة: سيتم تثبيت Tailscale تلقائياً في الخلفية إن لم يكن مثبتاً لتمكين الربط الفوري مع الأندرويد والآيفون."
  Pop $0

  nsDialogs::Show
FunctionEnd

Function AurexRolePageLeave
  ${NSD_GetState} $AurexRadioClient $AurexIsClient
FunctionEnd
!endif

!macro customInstall
  ${If} $AurexIsClient == ${BST_CHECKED}
    FileOpen $0 "$INSTDIR\aurex_client_mode.flag" w
    FileWrite $0 "client"
    FileClose $0

    FileOpen $0 "$INSTDIR\aurex_install_role.json" w
    FileWrite $0 '{"role":"client"}'
    FileClose $0
  ${Else}
    Delete "$INSTDIR\aurex_client_mode.flag"

    FileOpen $0 "$INSTDIR\aurex_install_role.json" w
    FileWrite $0 '{"role":"main_server"}'
    FileClose $0
  ${EndIf}

  ; Auto-install Tailscale silently if not already installed (exact VitaCore behavior)
  IfFileExists "$PROGRAMFILES64\Tailscale\tailscale.exe" tailscale_done 0
    IfFileExists "$PROGRAMFILES\Tailscale\tailscale.exe" tailscale_done 0
      IfFileExists "$INSTDIR\resources\installers\tailscale-setup-1.104.7.exe" 0 tailscale_done
        DetailPrint "Installing Tailscale for Aurex zero-IP mobile sync..."
        ExecWait '"$INSTDIR\resources\installers\tailscale-setup-1.104.7.exe" /quiet /norestart'
  tailscale_done:
!macroend

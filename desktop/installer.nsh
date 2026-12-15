!macro NSIS_HOOK_PREINSTALL
  ${If} ${FileExists} "$INSTDIR\portable.flag"
  ${OrIf} ${FileExists} "$INSTDIR\UserData\*.*"
    MessageBox MB_OK|MB_ICONSTOP "这里已有便携版或用户数据。请重新运行安装程序，选择其他目录。" /SD IDOK
    Abort
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Never allow unattended data deletion, including /DELETEAPPDATA.
  ${If} $DeleteAppDataCheckboxState = 1
    StrCpy $DeleteAppDataCheckboxState 0
    ${IfNot} ${Silent}
    ${AndIf} $UpdateMode != 1
    ${AndIf} $PassiveMode != 1
      MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONEXCLAMATION "永久删除本机标准版的所有档案、历史记录、设置和缓存？此操作无法撤销。选择否将仅卸载程序。" IDNO keepData
      StrCpy $DeleteAppDataCheckboxState 1
      keepData:
    ${EndIf}
  ${EndIf}
!macroend

; "Abrir no Termo" no menu de contexto do Explorador (pasta, fundo da pasta e unidade).
; Instalação por usuário: as chaves ficam no HKCU. No Windows 11 aparece em "Mostrar mais opções".
!macro TERMO_CONTEXT_MENU KEY
  WriteRegStr HKCU "Software\Classes\${KEY}\shell\Termo" "" "Abrir no Termo"
  WriteRegStr HKCU "Software\Classes\${KEY}\shell\Termo" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe"
  WriteRegStr HKCU "Software\Classes\${KEY}\shell\Termo\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" open "%V"'
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro TERMO_CONTEXT_MENU "Directory"
  !insertmacro TERMO_CONTEXT_MENU "Directory\Background"
  !insertmacro TERMO_CONTEXT_MENU "Drive"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey HKCU "Software\Classes\Directory\shell\Termo"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\Termo"
  DeleteRegKey HKCU "Software\Classes\Drive\shell\Termo"
!macroend

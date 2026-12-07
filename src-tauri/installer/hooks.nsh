; Extra steps for the Windows installer. Tauri runs these macros at the marked points.
; Silent installs (/S) take the default of each question, which is "no".

; The first and last pages. Tauri's own finish page already offers a desktop shortcut and a
; button to open the app, so these only change the words around them.
!define MUI_WELCOMEPAGE_TITLE "Install Kensa"
!define MUI_WELCOMEPAGE_TEXT "Kensa is a review desk for GitLab and GitHub. It puts the review requests waiting on you in one list, with the risky files first.$\r$\n$\r$\nSetup takes a few seconds and does not need administrator rights."
!define MUI_FINISHPAGE_TITLE "Kensa is installed"
!define MUI_FINISHPAGE_TEXT "Connect GitLab or GitHub on first launch and your review requests load right away.$\r$\n$\r$\nKensa updates itself, so you will not need this installer again."
!define MUI_FINISHPAGE_RUN_TEXT "Open Kensa now"
!define MUI_FINISHPAGE_LINK "See what is new in this version"
!define MUI_FINISHPAGE_LINK_LOCATION "https://github.com/Kars1996/kensa/releases"

!macro NSIS_HOOK_PREINSTALL
  ; Kensa works with local repositories through the user's own Git.
  nsExec::ExecToStack 'git --version'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_YESNO|MB_ICONINFORMATION "Kensa needs Git to work with your local repositories, and Git was not found on this computer.$\r$\n$\r$\nOpen the Git download page now? You can finish installing Kensa first and add Git afterwards." /SD IDNO IDNO kensa_skip_git
      ExecShell "open" "https://git-scm.com/download/win"
    kensa_skip_git:
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  MessageBox MB_YESNO|MB_ICONQUESTION "Start Kensa when you sign in to Windows?$\r$\n$\r$\nIt then has your review requests ready before you open it. You can change this later in Settings." /SD IDNO IDNO kensa_skip_autostart
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" '"$INSTDIR\${MAINBINARYNAME}.exe" --autostart'
  kensa_skip_autostart:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Take back what the installer added.
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
!macroend

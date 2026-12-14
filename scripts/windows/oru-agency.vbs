' Starts the Oru agency node in WSL with no window, at Windows logon (see scripts/windows/README.md).
' Does nothing after 10 Jan 2027.
If Date > DateSerial(2027, 1, 10) Then WScript.Quit
CreateObject("WScript.Shell").Run "wsl.exe -d Ubuntu -- bash -lc ""cd ~/oru-app && bash scripts/node/keep-agency-up.sh 20270111""", 0, False

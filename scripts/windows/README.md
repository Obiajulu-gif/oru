# Start the agency node at Windows logon

`oru-agency.vbs` starts `scripts/node/keep-agency-up.sh` in WSL with no window. The keeper starts the
Fiber node, gateway and tunnel, restarts them if any part stops, and stops restarting after 10 Jan 2027.

Registered as the scheduled task **Oru agency node** (trigger: at logon, ends 10 Jan 2027).

- Log: `~/oru-node/keeper.log` in WSL.
- Run now: `Start-ScheduledTask -TaskName "Oru agency node"`
- Remove: `Unregister-ScheduledTask -TaskName "Oru agency node" -Confirm:$false`
- WSL keeps its own copy in `~/oru-app/scripts/node/`; copy changed scripts there.

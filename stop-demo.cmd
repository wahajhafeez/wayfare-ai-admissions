@echo off
rem Stops what start-demo.cmd started. Docker containers keep running (pnpm run db:down stops them).
for %%T in ("Wayfare API" "Wayfare worker" "Wayfare web" "Wayfare ngrok") do taskkill /fi "WINDOWTITLE eq %%~T*" /t /f >nul 2>&1
echo Wayfare demo stopped.
pause

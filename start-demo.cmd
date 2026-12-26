@echo off
rem Wayfare demo: starts the database, API, worker and web app on this PC and opens an ngrok link.
rem Run by double-click from the repo root. Docker Desktop must be running. Stop with stop-demo.cmd.
rem ngrok needs an authtoken (ngrok config add-authtoken …) and a current agent (ngrok update) — the free plan
rem shows visitors a one-time warning page and the link changes on every start.
setlocal
cd /d "%~dp0"
if not exist demo-logs mkdir demo-logs
del /q demo-url.txt 2>nul

where pnpm >nul 2>&1 || (echo pnpm was not found on PATH. & pause & exit /b 1)
where ngrok >nul 2>&1 || (echo ngrok was not found on PATH. Add its folder to PATH or copy ngrok.exe here. & pause & exit /b 1)

rem The web app uses port 3217. Stop if something else already has it, so ngrok never shares another project.
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 3217 -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (echo Port 3217 is already in use by another program. Close it or run stop-demo.cmd, then try again. & pause & exit /b 1)

echo [1/5] Starting Postgres + MinIO (Docker)...
call pnpm run db:up > demo-logs\db.log 2>&1
if errorlevel 1 (echo Docker step failed. Is Docker Desktop running? See demo-logs\db.log & pause & exit /b 1)

echo [2/5] Building shared contracts and applying migrations...
call pnpm run build:shared > demo-logs\build.log 2>&1
if errorlevel 1 (echo Shared build failed. See demo-logs\build.log & pause & exit /b 1)
call pnpm run db:migrate >> demo-logs\build.log 2>&1
if errorlevel 1 (echo Migrations failed. See demo-logs\build.log & pause & exit /b 1)
rem Compiled builds, not watch mode: two TypeScript watchers plus Docker ran this PC out of memory.
call pnpm --filter @wayfare/backend run build >> demo-logs\build.log 2>&1
if errorlevel 1 (echo API build failed. See demo-logs\build.log & pause & exit /b 1)

echo [3/5] Building the web app (1-2 minutes, needs internet for fonts)...
call pnpm --filter @wayfare/frontend run build >> demo-logs\build.log 2>&1
if errorlevel 1 (echo Web build failed. See demo-logs\build.log & pause & exit /b 1)

echo [4/5] Starting API, worker and web app (minimised windows)...
start "Wayfare API" /min cmd /c "pnpm --filter @wayfare/backend run start:prod > demo-logs\api.log 2>&1"
start "Wayfare worker" /min cmd /c "pnpm --filter @wayfare/backend run start:worker:prod > demo-logs\worker.log 2>&1"
start "Wayfare web" /min cmd /c "pnpm --filter @wayfare/frontend exec next start -p 3217 > demo-logs\web.log 2>&1"

echo [5/5] Opening the ngrok tunnel to the web app only (the API is not exposed)...
start "Wayfare ngrok" /min ngrok http 3217 --log demo-logs\ngrok.log
timeout /t 20 /nobreak >nul
rem If the tunnel did not come up, put ngrok's own reason in demo-url.txt (e.g. "agent version too old": run  ngrok update).
powershell -NoProfile -Command "try { (Invoke-RestMethod http://127.0.0.1:4040/api/tunnels).tunnels[0].public_url } catch { $e = Select-String -Path demo-logs\ngrok.log -Pattern 'lvl=(crit|eror)' | Select-Object -Last 1; 'ngrok did not start: ' + ($(if ($e) { $e.Line -replace '^.*err=', '' } else { 'see demo-logs\ngrok.log' })) }" > demo-url.txt

echo.
echo Share this link:
type demo-url.txt
echo.
echo Local: http://localhost:3217   API health: http://localhost:4000/api/v1/health
echo Logs are in demo-logs\. Run stop-demo.cmd when you are done.
pause

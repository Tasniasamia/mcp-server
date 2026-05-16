@echo off
cd /d "%~dp0"
if not exist token.json (
  echo.
  echo token.json nai — prothome Google login lagbe.
  echo Browser e URL khulbe; sharintasnia1@gmail.com diye allow korun.
  echo.
  node get-token.js
  if not exist token.json (
    echo token.json save hoyni. Abar try korun.
    pause
    exit /b 1
  )
)
echo.
echo Golang Journey theke notun Doc banano hocche...
node create-golang-summary.js
echo.
pause

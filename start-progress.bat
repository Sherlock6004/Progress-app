@echo off
cd /d "%~dp0"

if not exist node_modules (
  echo Bagimliliklar yukleniyor...
  call npm install
)

call npm run dev -- --open
pause
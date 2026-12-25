@echo off

start "MediMind Backend" cmd /k "cd /d %~dp0backend && call venv\Scripts\activate.bat && python -m uvicorn main:app --reload"

start "MediMind Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

timeout /t 10
start http://localhost:3000
@echo off
title ROMS final - Docker
cd /d "%~dp0.."
echo [1/2] Kiem tra Docker Desktop...
docker ps >nul 2>&1
if %errorlevel% neq 0 (
  echo Docker Desktop chua chay. Hay mo Docker Desktop roi chay lai file nay.
  pause
  exit /b 1
)
if not exist .env (
  echo Chua co file .env. Hay chay: copy .env.example .env  roi dien JWT_SECRET.
  pause
  exit /b 1
)
echo [2/2] docker compose up -d --build
docker compose up -d --build
if %errorlevel% equ 0 (
  echo   - Web ROMS:        http://localhost:3000
  echo   - API docs:        http://localhost:3000/swagger-ui.html
  echo   - Actuator health: http://localhost:3000/actuator/health
)
pause

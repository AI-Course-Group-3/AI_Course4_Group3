@echo off
cd /d "%~dp0.."
docker compose down
echo Da dung ROMS final. Du lieu van giu trong volume roms-data (xoa han: docker compose down -v).
pause

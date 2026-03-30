@echo off
color 0A
echo ==========================================
echo    GeoSR Studio - Local Server
echo ==========================================
echo.
echo Opening browser in 2 seconds...
timeout /t 2 /nobreak > NUL
start http://localhost:8080
echo.
echo Server is running! Do NOT close this window.
echo Press Ctrl+C to stop the server when done.
echo.
python -m http.server 8080
pause
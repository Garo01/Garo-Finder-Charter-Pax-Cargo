@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title GARO Finder - servidor local

REM ---- 1) buscar Python (py launcher, python o python3) ----
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY where python3 >nul 2>nul && set "PY=python3"
if not defined PY (
  echo.
  echo  [ERROR] No se encontro Python en este equipo.
  echo  Instalalo desde https://www.python.org/downloads/  ^(marca "Add python.exe to PATH"^)
  echo  y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

REM ---- 2) buscar un puerto libre a partir del 8501 ----
set /a PORT=8501
:findport
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul
if %errorlevel%==0 (
  set /a PORT+=1
  if %PORT% LSS 8520 goto findport
)

echo.
echo  GARO Finder - servidor local en http://127.0.0.1:%PORT%/
echo    Pax / Carga : http://127.0.0.1:%PORT%/paxcargo.html
echo    Charter     : http://127.0.0.1:%PORT%/index.html
echo.
echo  Deja esta ventana ABIERTA mientras uses la herramienta. Cierra la ventana para detener el servidor.
echo.

REM ---- 3) abrir el navegador un par de segundos despues ----
start "" cmd /c "timeout /t 2 >nul & start "" http://127.0.0.1:%PORT%/paxcargo.html"

%PY% -m http.server %PORT% --bind 127.0.0.1
pause

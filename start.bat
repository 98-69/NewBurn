@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo   初燃 - 本地预览
echo   这个窗口是本地服务器，关掉它就停了。
echo   浏览器会自动打开，如果没打开就手动访问 http://localhost:8000
echo.

start "" http://localhost:8000/index.html

where python >nul 2>nul
if %errorlevel%==0 (
    python -m http.server 8000
    goto :done
)

where py >nul 2>nul
if %errorlevel%==0 (
    py -m http.server 8000
    goto :done
)

echo 没有找到 Python。
echo 请改用 VS Code：右键 index.html - Open with Live Server
pause
:done

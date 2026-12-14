@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8768
echo 正在启动本地静态服务：http://127.0.0.1:%PORT%/
echo 关闭工作台：回到本窗口按 Ctrl + C

where python >nul 2>nul
if %errorlevel%==0 goto USE_PYTHON
where py >nul 2>nul
if %errorlevel%==0 goto USE_PY_LAUNCHER
echo 未找到 Python 3，请先安装 Python 3 并加入 PATH。
pause
exit /b 1

:USE_PYTHON
start "" "http://127.0.0.1:%PORT%/"
python -m http.server %PORT% --bind 127.0.0.1
goto END

:USE_PY_LAUNCHER
start "" "http://127.0.0.1:%PORT%/"
py -3 -m http.server %PORT% --bind 127.0.0.1

:END
if errorlevel 1 (
  echo 启动失败，请检查端口 %PORT% 是否被占用。
  pause
)

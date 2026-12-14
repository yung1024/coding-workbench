#!/bin/zsh
# 通用编码工作台 · macOS 一键启动（纯本地静态服务）
cd "$(dirname "$0")" || exit 1
PORT=8768
echo "正在启动本地静态服务：http://127.0.0.1:${PORT}/"
echo "关闭工作台：回到本窗口按 Ctrl + C"

python3 -m http.server "${PORT}" --bind 127.0.0.1 &
SERVER_PID=$!
trap 'kill "${SERVER_PID}" 2>/dev/null; exit 0' INT TERM

sleep 1
open "http://127.0.0.1:${PORT}/"
wait "${SERVER_PID}"

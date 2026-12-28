#!/usr/bin/env bash
# Vô Hạn Thế Hệ N - Antigravity · Âm thầm đảm bảo proxy đang chạy (bản tương đương start-proxy.ps1; trên macOS thường do launchd quản lý, script này chỉ để dự phòng thủ công)
set -u

KIT="$(cd "$(dirname "$0")" && pwd)"
CLI="$KIT/bin/agarmor.mjs"

NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] && [ -f "$CLI" ] || exit 0

ST="$("$NODE_BIN" "$CLI" divert status --json 2>/dev/null || true)"
case "$ST" in
  *'"listening": true'*|*'"listening":true'*) exit 0 ;;
esac

mkdir -p "$KIT/logs"
echo "$(date '+%Y-%m-%dT%H:%M:%S') Proxy chưa chạy, đang khởi động lại" >>"$KIT/logs/autostart.log"
"$NODE_BIN" "$CLI" divert start >>"$KIT/logs/autostart.log" 2>&1

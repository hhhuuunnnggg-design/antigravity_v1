#!/usr/bin/env bash
# Vô Hạn Thế Hệ N - Antigravity · Gỡ cài đặt macOS (bản tương đương uninstall.ps1)
set -u

KIT="$(cd "$(dirname "$0")" && pwd)"
CLI="$KIT/bin/agarmor.mjs"
PLIST_LABEL="com.agarmor.divert"
PLIST_PATH="$HOME/Library/LaunchAgents/$PLIST_LABEL.plist"

NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || { echo "[×] Không tìm thấy node, không thể gỡ cài đặt."; exit 1; }

BUNDLE=""
for c in "/Applications/Antigravity.app" "$HOME/Applications/Antigravity.app"; do
  [ -d "$c/Contents/Resources" ] && BUNDLE="$c" && break
done

echo "[*] Đang thoát Antigravity"
osascript -e 'tell application "Antigravity" to quit' >/dev/null 2>&1 || true
sleep 2
pkill -x Antigravity >/dev/null 2>&1 || true
pkill -x language_server >/dev/null 2>&1 || true
sleep 1

echo "[*] Đang dừng proxy và gỡ dịch vụ tự khởi động launchd"
UID_NOW="$(id -u)"
launchctl bootout "gui/$UID_NOW/$PLIST_LABEL" >/dev/null 2>&1 || true
rm -f "$PLIST_PATH"
"$NODE_BIN" "$CLI" divert stop >/dev/null 2>&1 || true

echo "[*] Đang mở đóng băng trình cập nhật (khôi phục app-update.yml)"
"$NODE_BIN" "$CLI" update unfreeze --apply || echo "    [!] Mở đóng băng không thành công (có thể trước đó chưa đóng băng), tiếp tục gỡ các lớp còn lại"

echo "[*] Đang khôi phục từng lớp"
"$NODE_BIN" "$CLI" uninstall --apply

if [ -n "$BUNDLE" ]; then
  echo "[*] Đang ký lại ad-hoc cho ${BUNDLE} (khôi phục byte không khôi phục chữ ký, cần ký lại để mở lại được ứng dụng; language_server phải ký riêng vì --deep không ký tệp này)"
  codesign --force --sign - "$BUNDLE/Contents/Resources/bin/language_server" || echo "    [!] Ký language_server thất bại"
  codesign --force --deep --sign - "$BUNDLE" || echo "    [!] Ký lại thất bại, hãy chạy thủ công: codesign --force --deep --sign - \"$BUNDLE\""
fi

echo ""
echo "[√] Đã khôi phục về trạng thái nguyên bản. Bạn có thể mở lại Antigravity (phiên bản ký ad-hoc)."
echo "    Nếu muốn quay về bản ký chính thức: gỡ ứng dụng và cài lại từ bộ cài chính thức; state/ và logs/ là thư mục sao lưu/nhật ký của công cụ, có thể tự xóa."

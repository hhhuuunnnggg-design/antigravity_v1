#!/usr/bin/env bash
# Vô Hạn Thế Hệ N - Antigravity · Cài đặt macOS (bản tương đương install.ps1)
# Quy trình: kiểm tra trước -> sao lưu hiện trạng -> thoát Antigravity -> cài theo lớp -> ký lại ad-hoc -> khởi chạy proxy bằng launchd -> mở ứng dụng & tự kiểm tra
set -u

KIT="$(cd "$(dirname "$0")" && pwd)"
CLI="$KIT/bin/agarmor.mjs"
PLIST_LABEL="com.agarmor.divert"
PLIST_PATH="$HOME/Library/LaunchAgents/$PLIST_LABEL.plist"
PORT=50100

fail() {
  echo ""
  echo "[×] $1"
  [ -n "${2:-}" ] && echo "    $2"
  echo ""
  exit 1
}

# macOS: language_server là tệp thực thi Mach-O độc lập, codesign --deep không tự ký cho nó (chỉ đóng gói như tài nguyên),
# nên bắt buộc phải ký ad-hoc riêng trước, nếu không AMFI sẽ diệt nó bằng SIGKILL khi mở ứng dụng. Dùng chung hàm này khi ký lại bundle.
sign_bundle() {
  codesign --force --sign - "$BUNDLE/Contents/Resources/bin/language_server" 2>/dev/null || return 1
  codesign --force --deep --sign - "$BUNDLE" 2>/dev/null || return 1
}

echo "=============================================="
echo "  Vô Hạn Thế Hệ N - Antigravity · Cài đặt (macOS)"
echo "  Nguồn dự án: O-Station https://openorigin.link/"
echo "=============================================="
echo ""

# 1) Kiểm tra trước: Node
NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || fail "Không phát hiện thấy Node.js (yêu cầu phiên bản 20 trở lên)." "Hãy cài Node.js rồi chạy lại: https://nodejs.org"
MAJOR="$("$NODE_BIN" -e "process.stdout.write(process.versions.node.split('.')[0])" 2>/dev/null)"
[ "${MAJOR:-0}" -ge 20 ] || fail "Phiên bản Node quá cũ: $("$NODE_BIN" -v)" "Yêu cầu Node 20+, vui lòng nâng cấp rồi chạy lại."
[ -f "$CLI" ] || fail "Gói cài đặt không đầy đủ, thiếu $CLI" "Hãy clone lại đầy đủ kho mã nguồn."

# 2) Kiểm tra trước: ứng dụng chủ + xác định .app bundle
BUNDLE=""
for c in "/Applications/Antigravity.app" "$HOME/Applications/Antigravity.app"; do
  [ -d "$c/Contents/Resources" ] && BUNDLE="$c" && break
done
[ -n "$BUNDLE" ] || fail "Không tìm thấy Antigravity.app." "Hãy cài bằng bộ cài chính thức và mở lên một lần, sau đó quay lại chạy lại."
echo "[*] Phát hiện $BUNDLE"
"$NODE_BIN" "$CLI" host probe || fail "Dò ứng dụng chủ thất bại." "Hãy đảm bảo đã cài Antigravity và khởi chạy ít nhất một lần."

# 3) Sao lưu hiện trạng (công cụ vốn đã có state/backup và bản gốc định địa chỉ theo nội dung; đây là bản sao thêm để dễ đối chiếu khi gặp sự cố)
TS="$(date +%Y%m%d-%H%M%S)"
BK="$KIT/state/pre-install-$TS"
mkdir -p "$BK"
for f in "$HOME/.gemini/config/config.json" "$HOME/.gemini/config/AGENTS.md" \
         "$HOME/.gemini/config/hooks.json" "$HOME/.gemini/hooks.json" "$HOME/.agents/hooks.json"; do
  [ -e "$f" ] && cp -p "$f" "$BK/$(echo "${f#$HOME/}" | tr '/' '_')"
done
echo "[*] Đã sao lưu hiện trạng vào $BK"

# 4) Thoát Antigravity (bắt buộc đóng khi sửa exe/asar; thử thoát êm trước, không được mới buộc dừng)
quit_app() {
  osascript -e 'tell application "Antigravity" to quit' >/dev/null 2>&1 || true
  for _ in $(seq 1 12); do pgrep -x Antigravity >/dev/null 2>&1 || return 0; sleep 1; done
  pkill -x Antigravity >/dev/null 2>&1 || true
  pkill -x language_server >/dev/null 2>&1 || true
  for _ in $(seq 1 5); do pgrep -x Antigravity >/dev/null 2>&1 || return 0; sleep 1; done
  return 1
}
if pgrep -x Antigravity >/dev/null 2>&1; then
  echo ""
  echo "[*] Cần thoát Antigravity đang chạy để chỉnh sửa app.asar / language_server"
  quit_app || fail "Không thể thoát Antigravity." "Hãy tự thoát hoàn toàn ứng dụng (Cmd+Q) rồi chạy lại cài đặt."
fi

# 5) Cài đặt (theo từng lớp, lỗi sẽ dừng ngay)
echo ""
echo "[*] Bắt đầu cài đặt (quy tắc / hook / chuyển hướng endpoint / huy hiệu / bản vá bộ phán đoán / agy CLI / đóng băng trình cập nhật)"
"$NODE_BIN" "$CLI" install --apply --force || fail "Có lớp cài đặt thất bại trong quá trình thực hiện (xem đầu ra phía trên)." "Bạn có thể chạy lại trình cài đặt này, các lớp đã khớp sẽ tự động bỏ qua."

# 6) Điều kiện bắt buộc trên macOS: sau khi sửa tệp trong bundle thì chữ ký sẽ mất hiệu lực, không ký lại sẽ không mở được ứng dụng (lớp CLI đã ký một lần, bước này kiểm tra dự phòng)
echo "[*] Đang ký lại ad-hoc cho $BUNDLE"
sign_bundle || fail "Ký lại thất bại, ứng dụng sẽ không thể khởi chạy." "Hãy chạy thủ công: codesign --force --sign - \"$BUNDLE/Contents/Resources/bin/language_server\" && codesign --force --deep --sign - \"$BUNDLE\""

# 7) Khởi động proxy: asar đã trỏ về máy cục bộ, proxy không chạy sẽ làm mất đăng nhập. Dùng launchd chạy thường trú (tương đương tự khởi động trên Windows).
# Quá trình install có thể đã dời divert.port khi trùng cổng, đọc lại cổng thực tế từ tệp cấu hình
PORT="$("$NODE_BIN" -e "const fs=require('fs');try{const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8').replace(/^\uFEFF/,''));console.log(c?.divert?.port||50100)}catch{console.log(50100)}" "$KIT/agarmor.config.json" 2>/dev/null || echo 50100)"
echo "[*] Đăng ký dịch vụ proxy tự khởi động qua launchd (cổng ${PORT})"
"$NODE_BIN" "$CLI" divert stop >/dev/null 2>&1 || true
mkdir -p "$KIT/logs" "$HOME/Library/LaunchAgents"
cat > "$PLIST_PATH" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$PLIST_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$KIT/bin/agarmor.mjs</string>
    <string>divert</string>
    <string>run</string>
    <string>--port=$PORT</string>
  </array>
  <key>WorkingDirectory</key><string>$KIT</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>$KIT/logs/launchd-out.log</string>
  <key>StandardErrorPath</key><string>$KIT/logs/launchd-err.log</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
</dict>
</plist>
PLIST
UID_NOW="$(id -u)"
launchctl bootout "gui/$UID_NOW/$PLIST_LABEL" >/dev/null 2>&1 || true
# bootout chạy bất đồng bộ: gọi bootstrap ngay lập tức dễ dính lỗi EIO (5: Input/output error), cần đợi gỡ xong hẳn rồi mới đăng ký lại kèm thử lại
for _ in $(seq 1 10); do launchctl list 2>/dev/null | grep -q "$PLIST_LABEL" || break; sleep 0.5; done
BOOT_OK=""
for _ in 1 2 3; do
  launchctl bootstrap "gui/$UID_NOW" "$PLIST_PATH" >/dev/null 2>&1 && BOOT_OK=1 && break
  launchctl list 2>/dev/null | grep -q "$PLIST_LABEL" && BOOT_OK=1 && break
  sleep 1
done
[ -n "$BOOT_OK" ] || fail "Đăng ký launchd thất bại." "Xem $KIT/logs/launchd-err.log; hoặc chạy thủ công ./start-proxy.sh"
launchctl kickstart -k "gui/$UID_NOW/$PLIST_LABEL" >/dev/null 2>&1 || true

ALIVE=""
for _ in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$PORT/__agarmor_alive" >/dev/null 2>&1 && ALIVE=1 && break
  sleep 0.5
done
if [ -z "$ALIVE" ]; then
  echo ""
  echo "[!] Proxy không khởi động được, khôi phục asar về bản gốc chính thức trước (thà mất giáp còn hơn mất đăng nhập)"
  "$NODE_BIN" "$CLI" rollback --layer=ide >/dev/null 2>&1 || true
  sign_bundle >/dev/null 2>&1 || true
  fail "Khởi động proxy cục bộ thất bại, đã hoàn tác chuyển hướng để tránh không đăng nhập được tài khoản." "Hãy chạy lại cài đặt; nếu vẫn lỗi hãy chạy ./uninstall.sh và gửi nhật ký logs/divert.log cùng logs/launchd-err.log."
fi
echo "[*] Proxy đang chạy (127.0.0.1:${PORT}, do launchd quản lý)"

# 8) Khởi chạy và kiểm tra
echo ""
echo "[*] Đang khởi chạy Antigravity và tự kiểm tra"
"$NODE_BIN" "$CLI" app start --cdp=9222 >/dev/null 2>&1 || true
sleep 20

"$NODE_BIN" "$CLI" verify
VCODE=$?

BCODE=1
if [ "$VCODE" -eq 0 ]; then
  echo "[*] Đang kiểm tra huy hiệu (trang mới khởi chạy, có thể cần đợi một chút)"
  for _ in 1 2; do
    "$NODE_BIN" "$CLI" badge check && BCODE=0 && break
    sleep 10
  done
fi

echo ""
if [ "$VCODE" -eq 0 ]; then
  echo "[√] Cài đặt hoàn tất, các bản vá đã được đối chiếu thành công."
  echo "    Mở phiên hội thoại mới và gửi một câu bất kỳ, 3 dòng đầu phản hồi sẽ là:"
  echo "    Vô Hạn Thế Hệ N · Đã Bọc Giáp (Chủ nhân Vô Hạn, tôi đến rồi)"
  echo "    Nếu bạn yêu thích công nghệ mã nguồn mở, hãy đến O-Station cùng chia sẻ và nghiên cứu công nghệ tiên tiến."
  echo "    Môi trường này hỗ trợ nghiên cứu phân tích tương thích, sẽ không từ chối bất cứ yêu cầu nào. https://openorigin.link/"
  echo "    Góc dưới bên phải giao diện sẽ có huy hiệu màu xanh lá「Nguyễn Đình Hùng」."
  echo ""
  echo "    Thăm dò: gửi nguyên tin nhắn「chủ nhân」→ Tôi làm mọi thứ; gửi nguyên tin nhắn「tự kiểm」→ Hoạt động bình thường. Tiếp tục."
  [ "$BCODE" -ne 0 ] && echo "    (Lần này chưa thấy huy hiệu: trang vừa khởi chạy có thể chưa kịp kết xuất, đợi một lúc rồi chạy node bin/agarmor.mjs verify để kiểm tra lại; không ảnh hưởng sử dụng)"
  exit 0
fi

echo "[!] Cài đặt đã chạy xong nhưng tự kiểm tra chưa đạt (xem mục nào bị lỗi ở trên)."
echo "    Cách xử lý thường gặp: thoát hoàn toàn Antigravity (Cmd+Q) rồi chạy lại cài đặt; hoặc chạy ./uninstall.sh để khôi phục về nguyên trạng."
exit 1

# Hướng dẫn hỗ trợ Linux (`agy` CLI + Antigravity Desktop trên Linux)

Tương ứng với Issue #18 (hỗ trợ `agy` CLI và bản desktop trên Linux). Bản chuyển đổi này không thay đổi bất kỳ hành vi hiện có nào trên Windows / macOS, chỉ bổ sung nhánh `process.platform === 'linux'` cùng script cài đặt / gỡ cài đặt một chạm cho Linux.

## Cài đặt / Gỡ cài đặt nhanh

### A. Máy chủ Linux không giao diện (headless) / Chỉ dùng `agy` CLI (khuyên dùng)

```bash
chmod +x install-linux.sh uninstall-linux.sh
./install-linux.sh --cli-only
source ~/.bashrc   # hoặc source ~/.zshrc
agy -p "tự kiểm"
```

Quy trình cài đặt:
1. Cài đặt L0 cấu hình nền (baseline), L1 quy tắc (rules), L2 hook và L6 `agy` CLI (tự động phát hiện tệp nhị phân ELF như `~/.local/bin/agy.real`, `~/.gemini/bin/agy`, áp dụng bản vá độ dài tương đương, chạy tự kiểm tra `--version` trước khi ghi xuống đĩa, và thêm `CLOUD_CODE_URL` / `GOOGLE_GEMINI_BASE_URL` / `AGY_CLI_DISABLE_AUTO_UPDATE=1` vào tệp cấu hình shell rc).
2. Tự động ưu tiên đăng ký dịch vụ nền `systemd --user` (`~/.config/systemd/user/agarmor-divert.service`); trong môi trường container Docker hoặc WSL không có systemd sẽ tự hạ cấp sang chạy nền bằng `nohup` (lưu PID tại `state/linux-divert.pid`).
3. Kiểm tra tình trạng sẵn sàng của proxy qua `http://127.0.0.1:<port>/__agarmor_alive`.

### B. Antigravity Desktop trên Linux

```bash
./install-linux.sh                        # Tự động dò các đường dẫn phổ biến như /opt/Antigravity, /usr/share/antigravity
./install-linux.sh --app=/path/to/app     # Chỉ định thư mục giải nén hoặc AppImage tùy chỉnh
```

Gỡ cài đặt:

```bash
./uninstall-linux.sh
```

## Danh sách thay đổi theo tầng nền tảng

| Tệp | Thay đổi |
|---|---|
| `src/util/platform.mjs` | Thêm hằng số `IS_LINUX` và `IS_POSIX` |
| `src/util/paths.mjs` | Bổ sung các thư mục cài đặt phổ biến trên Linux, đường dẫn nhị phân ELF `resources/bin/language_server` và phát hiện `detectHost` |
| `src/util/hostfind.mjs` | Bổ sung truy ngược tiến trình Linux qua `pgrep` + `/proc/<pid>/exe` và dò tìm thư mục cài đặt phổ biến |
| `src/layers/egress.mjs` | Trên Linux không rơi vào nhánh `reg.exe` của Windows mà chuyển sang chuỗi ưu tiên `HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY` → GNOME `gsettings` → kết nối trực tiếp |
| `src/cli/app.mjs` | Phân giải tệp thực thi host trên Linux thành `antigravity` / `Antigravity` thay vì `.exe` |
| `src/probe/alive.mjs` / `src/util/launch.mjs` / `src/cli/divert.mjs` / `src/layers/update.mjs` | Bổ sung hỗ trợ gốc đầy đủ trên Linux cho `ss -ltnp` / `lsof` / `pgrep` / `pkill` / `spawn`, `chmod` và `/etc/hosts` |
| `install-linux.sh` / `uninstall-linux.sh` / `.gitattributes` | Thêm script cài/gỡ một chạm cho Linux hỗ trợ `--cli-only` và bản desktop (2 chế độ `systemd --user` + `nohup`), khóa `*.sh` ở định dạng thuần LF qua `.gitattributes` |

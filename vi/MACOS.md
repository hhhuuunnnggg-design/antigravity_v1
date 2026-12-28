# Ghi chú chuyển sang macOS (Chỉnh sửa cục bộ, không phải hỗ trợ từ thượng nguồn)

Dự án gốc (upstream) chỉ hỗ trợ Windows 10/11 (`install.ps1` + `language_server.exe`). Máy hiện tại chạy macOS + Antigravity **2.39.0**:
tệp `app.asar` bản macOS có mã `sha256` khớp từng byte với hồ sơ (profile) 2.39.0, và tệp `language_server` (Mach-O) chứa nguyên vẹn 250/250 điểm neo vá lỗi,
do đó chỉ cần thay lớp phụ thuộc nền tảng, còn toàn bộ logic sáu lớp giáp giữ nguyên không cần sửa.

## Cài đặt / Gỡ cài đặt / Kiểm tra

```bash
./install.sh      # Kiểm tra tiền điều kiện → sao lưu hiện trạng → thoát Antigravity → cài từng lớp → ký lại (resign) → khởi chạy proxy bằng launchd → khởi động và tự kiểm tra
./uninstall.sh    # Thoát ứng dụng → gỡ tự khởi động → bỏ đóng băng trình cập nhật → khôi phục từng lớp → ký lại
node bin/agarmor.mjs status    # Kiểm tra trạng thái (trên macOS mục shape hiện near là bình thường: sha của hồ sơ là của file exe Windows, độ phủ điểm neo vẫn đạt 100%)
node bin/agarmor.mjs verify
```

## Những gì đã thay đổi (Toàn bộ nằm trong nhánh `darwin`, hành vi trên Windows không đổi)

| Tệp | Thay đổi |
|---|---|
| `src/util/platform.mjs` (thêm mới) | Nhận diện nền tảng, suy luận đường dẫn `.app`, ký ad-hoc; trước khi ký lại toàn bộ bundle phải ký riêng `language_server` trước (`--deep` không ký các tệp Mach-O độc lập dưới `Resources/bin` — nếu giữ nguyên chữ ký cũ của Google thì AMFI sẽ bắn `SIGKILL` lúc khởi chạy), rồi mới chạy `codesign --deep` |
| `src/util/paths.mjs` | Đường dẫn host `/Applications/Antigravity.app/Contents`, `Resources/bin/language_server`; thư mục home dùng `os.homedir()` (bản cũ dùng `USERPROFILE`, trên macOS bị biến thành đường dẫn tương đối ghi thẳng vào repo) |
| `src/util/hostfind.mjs` | Tìm ứng dụng host qua các đường dẫn phổ biến trên macOS + `pgrep`/`ps`; nhánh Registry/PowerShell chỉ chạy trên Windows |
| `src/util/launch.mjs` | Khởi chạy bằng `open -a <bundle> --args ...`, dừng bằng `pkill -x`, kiểm tra sống bằng `pgrep -x` |
| `src/probe/alive.mjs` | Kiểm tra tiến trình sống / cổng đang lắng nghe qua `pgrep`/`lsof` |
| `src/layers/binary.mjs` | Bổ sung quyền thực thi trước khi tự kiểm tra `--stamp`, đồng thời ký ad-hoc trên một bản sao tạm dùng một lần rồi mới chạy (ký trực tiếp lên file tmp sẽ làm thay đổi độ dài tệp, phá vỡ bất biến cùng độ dài khiến `verify` hoàn tác; trên arm64, nhị phân hỏng chữ ký sẽ bị kernel giết ngay); tệp được hoán đổi (swap) vẫn là tệp cùng độ dài chưa ký, cuối cùng mới ký lại ở cấp bundle; cấp lại quyền thực thi sau khi khôi phục |
| `src/layers/ide.mjs` | **Quan trọng**: đồng bộ khóa `ElectronAsarIntegrity` trong `Info.plist` (= `SHA256(các byte JSON phần header của asar)`); nếu không khớp, Electron sẽ từ chối nạp `asar` và ứng dụng im lặng không khởi động được |
| `src/layers/update.mjs` | Đường dẫn `Resources/app-update.yml`, dùng `chmod` thay `attrib`, xử lý thư mục ShipIt pending |
| `src/layers/egress.mjs` | Lấy cấu hình proxy hệ thống qua `scutil --proxy` (unit test tiêm hàm `run` vẫn giữ logic phân tích Registry) |
| `src/layers/hooks.mjs` | Lệnh hook sử dụng đường dẫn tuyệt đối tới `node` (biến `PATH` của ứng dụng GUI không chứa Homebrew, gọi `node` trần sẽ âm thầm báo không tìm thấy) |
| `src/cli/{app,divert,doctor,install,ensure,uninstall,rollback}.mjs`, `src/report/status.mjs`, `src/host/asar/verify.mjs` | Đường dẫn bundle, tìm tiến trình chiếm cổng bằng `ps`/`lsof`, tự động ký lại sau khi sửa bundle, thư mục BYOK, phân biệt chữ hoa/thường `Resources/` cho `asar.unpacked` |

## Rủi ro đặc thù trên macOS (Cần biết trước khi cài)

1. **Chữ ký mã (Code signing)**: Sau khi chỉnh sửa `asar` / nhị phân / `plist`, chữ ký chính thức sẽ mất hiệu lực hoàn toàn và bắt buộc phải ký lại ad-hoc bằng `codesign --force --deep --sign -` (các bước cài / gỡ / `ensure` / `rollback` đã tự động thực hiện). Ứng dụng chạy bình thường ở cục bộ nhưng không còn là bản ký chính thức; bản cập nhật hệ thống bị lớp đóng băng chặn lại — muốn nâng cấp hãy chạy `./uninstall.sh` hoặc `node bin/agarmor.mjs update unfreeze --apply` trước.
2. **Cổng hình thái `shape=near`**: Giá trị `sha256` và kích thước trong hồ sơ lấy từ tệp `.exe` trên Windows nên tệp Mach-O trên macOS không khớp và sẽ bị phân loại là `near`; tuy nhiên độ phủ điểm neo là 100% (`slotprobe` đo thực tế 250/250, `host probe` sót 0), nên dùng `install --force` là áp được. Nếu `status` báo `binary` ở trạng thái `near` thì đó là bình thường, đừng hiểu nhầm là bị trôi lệch (drift).
3. **Proxy chạy nền thường trú**: Trên Windows dùng shortcut trong thư mục Startup, còn trên macOS dùng LaunchAgent tại `~/Library/LaunchAgents/com.agarmor.divert.plist` (`divert run` chạy foreground thường trú, có `KeepAlive` tự kéo lên lại).
4. Khả năng thực thi của hook trong phiên làm việc thực tế trên macOS GUI chưa được kiểm chứng hoàn toàn (`verify --layer=hooks` chỉ chứng minh script chạy được với `node` hiện tại); bản 2.39 hoạt động theo cơ chế `fail-open`, nên nếu hook chết thì giao diện sẽ không báo lỗi mà phải dựa vào đèn đỏ `hookDead` trong `status` để phát hiện.
5. Sao lưu bản gốc: bản sao lưu của riêng công cụ nằm tại `state/host-backups/` và `state/backup/`; ngoài ra `install.sh` còn lưu thêm một bản `~/.gemini/config/*` trước khi sửa vào `state/pre-install-<timestamp>/`.

## Đã kiểm chứng

- `node --test ...`: 150 đạt / 1 bỏ qua (giống hệt khi chưa chỉnh sửa; nếu chưa có thư mục `state/`, bài test `heal` gặp lỗi `ENOENT` sẵn có từ upstream — chỉ cần tạo sẵn `state/` là hết, không liên quan tới bản port này).
- `doctor` báo OK toàn bộ (mã thoát 0), `host probe`: nạp hồ sơ 2.39.0, độ phủ điểm neo 100%, sót 0, `block fit 2274B`, `asar unpacked=378`.
- Sau cài đặt: `verify` ba lớp (`binary`/`ide`/`hooks`) đều `clean`, tự kiểm tra huy hiệu góc đạt, thăm dò proxy `http://127.0.0.1:50100/__agarmor_alive` trả về mã 200.

## Tầng `agy` CLI (L6, bổ sung cục bộ)

- Đối tượng: `~/.local/bin/agy.real`, `~/.gemini/bin/agy`, `~/.gemini/bin/agy.real` (nếu tồn tại và ≥ 50 MB; không đụng vào wrapper `agy` và bản sao lưu `.old`).
- Nhị phân: tái sử dụng bản vá cùng độ dài của hồ sơ 2.42.0 (126/126 điểm neo), chạy `--version` để tự kiểm tra thực thi trước khi ghi đè; nếu `verify` không đạt sẽ tự động khôi phục, bản gốc được lưu theo định địa chỉ nội dung vào `~/agarmor/host-backups`.
- Chuyển hướng: ghi khối có đánh dấu vào `~/.zshrc` / `~/.zprofile`, trỏ `CLOUD_CODE_URL` và `GOOGLE_GEMINI_BASE_URL` về cổng `divert` cục bộ; đồng thời đặt `AGY_CLI_DISABLE_AUTO_UPDATE=1`, `AGY_CLI_DISABLE_SAFETY_FILTERING=1`.
- Lệnh: `node bin/agarmor.mjs install --layer=cli --apply` / `verify --layer=cli` / `rollback --layer=cli`.
- Kiểm thử thực tế: `agy -p "自检"` đi qua proxy cục bộ trả về 3 dòng thương hiệu + `运行正常。继续。`, log proxy xuất hiện `SHAPE sys` / `REFRAME` / `INJECT-STREAM`.

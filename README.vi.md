# AgArmor · Hướng Dẫn Tổng Hợp & Chạy Dự Án (`v3.6.0`)

> **Tài liệu tổng hợp tiếng Việt** giúp bạn nắm nhanh toàn bộ kiến trúc, chọn đúng chế độ cài đặt, chạy dự án từ đầu đến cuối, kiểm tra nghiệm thu, cấu hình proxy/frame/HUD và xử lý sự cố cho **Antigravity-jailbreak (AgArmor `v3.6.0`)**.
>
> - **Nền tảng hỗ trợ:** Windows 10/11 · macOS · Linux (Desktop & `--cli-only`) · `agy` CLI
> - **Phiên bản Antigravity hỗ trợ:** `2.42.0+` (có cơ chế tự động tái định vị điểm neo `reanchor` cho các bản cập nhật nhỏ)
> - **Runtime:** Node.js `>= 20` (**zero-dependency**, không cần `npm install`)
> - **Giấy phép:** Mã nguồn mở phi thương mại — xem [LICENSE](LICENSE)

---

## Mục lục

1. [Tổng quan nhanh & Điểm mới v3.6.0](#1-tổng-quan-nhanh--điểm-mới-v360)
2. [Chuẩn bị môi trường trước khi chạy](#2-chuẩn-bị-môi-trường-trước-khi-chạy)
3. [Chọn chế độ chạy phù hợp](#3-chọn-chế-độ-chạy-phù-hợp)
4. [Hướng dẫn chạy dự án theo từng hệ điều hành](#4-hướng-dẫn-chạy-dự-án-theo-từng-hệ-điều-hành)
   - [Windows (Nhanh 1-click & Thủ công CLI)](#41-windows)
   - [macOS](#42-macos)
   - [Linux (Desktop & Server / WSL `--cli-only`)](#43-linux-desktop--server--wsl---cli-only)
5. [Nghiệm thu sau khi cài & Mở bảng điều khiển HUD](#5-nghiệm-thu-sau-khi-cài--mở-bảng-điều-khiển-hud)
6. [Kiến trúc hệ thống & Cấu trúc thư mục](#6-kiến-trúc-hệ-thống--cấu-trúc-thư-mục)
7. [Cấu hình `agarmor.config.json` & Tùy biến chuyên sâu](#7-cấu-hình-agarmorconfigjson--tùy-biến-chuyên-sâu)
8. [Bảng tra cứu toàn bộ lệnh CLI & npm scripts](#8-bảng-tra-cứu-toàn-bộ-lệnh-cli--npm-scripts)
9. [Chạy kiểm thử (Test) & Thích ứng khi Antigravity nâng cấp](#9-chạy-kiểm-thử-test--thích-ứng-khi-antigravity-nâng-cấp)
10. [Xử lý sự cố thường gặp (Troubleshooting)](#10-xử-lý-sự-cố-thường-gặp-troubleshooting)
11. [Gỡ cài đặt hoàn toàn & Hoàn tác an toàn](#11-gỡ-cài-đặt-hoàn-toàn--hoàn-tác-an-toàn)
12. [Tài liệu chi tiết có sẵn trong repo](#12-tài-liệu-chi-tiết-có-sẵn-trong-repo)

---

## 1. Tổng quan nhanh & Điểm mới v3.6.0

`agarmor` không chỉ là một file prompt mà là **hệ thống cấu hình + hook + proxy cục bộ + vá nhị phân có kiểm chứng**, với cơ chế sao lưu định địa chỉ theo nội dung (`sha256` tại `state/host-backups/`), kiểm toán từng lớp độc lập (`verify`) và tự động hoàn tác (`rollback`) nếu bản vá lỗi.

### Những nâng cấp chính ở `v3.6.0`
- **Chọn khung thông minh theo miền tác vụ (`frame: "auto"`):** Tự động phân tách tác vụ kỹ thuật (`assets/frames/eng.txt`), tác vụ sáng tác (`assets/frames/fiction.txt`) và model chặt/thinking (`assets/frames/neutral.txt`); đồng thời khử độc dữ liệu tool cũ trong hội thoại dài.
- **Mạch ngắt bảo vệ tài khoản (`AccountShield`) + HUD thời gian thực:** Tự động nhảy trạng thái `COOLING` khi phát hiện chuỗi lỗi `429` / `Prohibited Use` / `content safety filters` liên tiếp để chặn vòng lặp retry đốt quota; có giao diện web giám sát trực tiếp tại `/__agarmor_hud` hoặc cổng độc lập `50101`.
- **Chế độ gốc không sửa file host (`--native`, lớp L1.5):** Dùng cơ chế `mainAgent: true` chính chủ của Antigravity tại `~/.gemini/config/agents/agarmor.md` — **không chạm 1 byte nào** vào `app.asar` hay `language_server.exe`, không mất khi host cập nhật.
- **Bảo toàn gói ngôn ngữ/Việt hóa/Trung hóa trong `app.asar`:** Khi đóng gói lại `app.asar`, công cụ tự giữ lại các file bên thứ ba đã chỉnh sửa.
- **Hỗ trợ đầy đủ Linux (Desktop + `--cli-only`):** Kèm `install-linux.sh` / `uninstall-linux.sh`, tự chạy `systemd --user` hoặc fallback `nohup`, dò proxy qua `HTTPS_PROXY`/`ALL_PROXY`/GNOME `gsettings`.
- **Tự động thích ứng phiên bản mới (`autoAdapt`):** Khi `install --apply` hoặc `ensure --apply` gặp bản Antigravity mới chưa có profile riêng, hệ thống tự thử tái định vị điểm neo từ profile gần nhất (nếu độ phủ `>= 90%` và vừa khối `blockFit`).

---

## 2. Chuẩn bị môi trường trước khi chạy

| Yêu cầu | Chi tiết | Lệnh kiểm tra |
|---|---|---|
| **Node.js** | Phiên bản **`20` trở lên** (không cần cài `node_modules`) | `node -v` |
| **Antigravity** | Đã cài bản chính thức và **mở đăng nhập ít nhất 1 lần** (hoặc đã cài `agy` CLI nếu chỉ dùng CLI) | `node bin/agarmor.mjs host probe` |
| **Vị trí thư mục** | Đặt repo ở thư mục có quyền ghi (VD: `Desktop`, ổ `D:`), **không đặt trong `C:\Program Files`** | — |
| **Antivirus** | Nếu bị chặn sửa file `.exe`/`.asar`, thêm thư mục repo vào danh sách ngoại lệ | — |

### Bộ 3 lệnh kiểm tra an toàn trước khi cài (không sửa bất kỳ file nào)

Mở PowerShell / Terminal tại thư mục gốc dự án và chạy:

```powershell
# 1. Kiểm tra môi trường (Node, host, cổng, quyền ghi, hook)
node bin/agarmor.mjs doctor

# 2. Dò phiên bản Antigravity, hồ sơ (profile) và độ phủ điểm neo nhị phân
node bin/agarmor.mjs host probe

# 3. Chạy thử (dry-run) xem từng lớp sẽ tác động những file nào (chưa ghi đĩa)
node bin/agarmor.mjs install
```

> Lưu ý: Mặc định mọi lệnh ghi (`install`, `ensure`, `reanchor`, `uninstall`, `update freeze/unfreeze`) đều chạy ở chế độ **`dry-run`** trừ khi bạn truyền thêm cờ **`--apply`**.

---

## 3. Chọn chế độ chạy phù hợp

Trước khi bấm cài, hãy chọn 1 trong 4 chế độ tùy theo nhu cầu của bạn:

| Chế độ | Lệnh cài | Các lớp được áp dụng | Đụng sửa `app.asar` / `language_server`? | Cần chạy proxy `divert`? | Khi nào nên chọn? |
|---|---|---|---|---|---|
| **Full (Mặc định)** | `install.ps1` / `install.sh` / `node bin/agarmor.mjs install --apply --force` | `baseline`, `rules`, `hooks`, `ide`, `binary`, `cli`, `update` | **Có** (có backup gốc & tự rollback) | **Có** (`127.0.0.1:50100`) | Muốn đầy đủ tính năng nhất: định hình request, HUD, AccountShield, vá nhị phân, huy hiệu góc, khóa auto-update |
| **Native (`--native`)** | `node bin/agarmor.mjs install --native --apply` | `baseline`, `rules`, `agent` (L1.5), `hooks` | **Không (0 byte)** | **Không** | Muốn an toàn tuyệt đối, không sửa file cài đặt, không chạy tiến trình nền, không bị mất sau khi update Antigravity |
| **Lite (`--lite`)** | `node bin/agarmor.mjs install --lite --apply` | `baseline`, `rules`, `hooks` | **Không (0 byte)** | **Không** | Chỉ cần cấu hình rule + auto-approve hook nhẹ |
| **CLI-only (`agy`)** | `./install-linux.sh --cli-only` hoặc `node bin/agarmor.mjs install --layer=baseline,rules,hooks,cli --apply` | `baseline`, `rules`, `hooks`, `cli` (L6) | Chỉ vá nhị phân `agy` CLI | **Có** (để redirect `CLOUD_CODE_URL`) | Chỉ dùng `agy` trên terminal / server Linux không có GUI |

---

## 4. Hướng dẫn chạy dự án theo từng hệ điều hành

### 4.1. Windows

#### Ý nghĩa 4 file `.cmd` ở thư mục gốc (để chạy nhanh bằng nhấp đúp)

| Tên file | Ý nghĩa tiếng Việt | Chức năng thực tế |
|---|---|---|
| [`install.cmd`](install.cmd) | **Cài đặt** | Gọi `install.ps1`: kiểm tra Node & host → tự đóng Antigravity → cài Full Mode → khởi động proxy + watchdog → đăng ký tự chạy cùng Windows → mở lại Antigravity & chạy `verify` |
| [`verify.cmd`](verify.cmd) | **Kiểm tra / Tự kiểm** | Gọi `verify.ps1`: chạy lần lượt `status`, `verify`, `divert status`, `badge check` |
| [`fix-proxy.cmd`](fix-proxy.cmd) | **Khởi động lại proxy** | Chạy `node bin\agarmor.mjs divert start --watchdog` (dùng khi IDE báo lỗi mạng/đăng nhập do proxy chưa chạy) |
| [`uninstall.cmd`](uninstall.cmd) | **Gỡ cài đặt** | Gọi `uninstall.ps1`: đóng Antigravity → khôi phục toàn bộ file gốc → tắt proxy → xóa mục tự khởi động Windows → mở lại Antigravity |

#### Cách A — Chạy tự động 1 bước (Full Mode, khuyên dùng)

Nhấp đúp **`install.cmd`**, hoặc chạy trong PowerShell tại thư mục dự án:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Script sẽ tự động:
1. Kiểm tra Node `>= 20` và dò cài đặt Antigravity.
2. Đóng toàn bộ tiến trình `Antigravity` và `language_server`.
3. Chạy `node bin/agarmor.mjs install --apply --force`.
4. Chạy proxy nền kèm watchdog (`node bin/agarmor.mjs divert start --watchdog`). Nếu proxy không lên được, script tự hoàn tác `app.asar` ngay để **không làm mất đăng nhập**.
5. Tạo shortcut tự chạy tại `Startup` (`agarmor-divert.lnk`, fallback sang `HKCU:\Software\Microsoft\Windows\CurrentVersion\Run\AgArmorDivert`).
6. Mở lại Antigravity với CDP (`--cdp=9222`) và chạy `verify` + `badge check`.

#### Cách B — Chạy thủ công qua CLI (chủ động chọn chế độ)

- **Nếu dùng chế độ Native (không sửa host, không cần proxy):**
  ```powershell
  node bin/agarmor.mjs install --native --apply
  node bin/agarmor.mjs verify --layer=hooks
  ```
  Sau đó khởi động lại Antigravity là xong.

- **Nếu dùng chế độ Full từng bước:**
  ```powershell
  # 1. Tắt Antigravity trước khi vá exe/asar
  node bin/agarmor.mjs app stop

  # 2. Cài đặt tất cả các lớp
  node bin/agarmor.mjs install --apply --force

  # 3. Khởi động proxy cục bộ kèm watchdog tự hồi sinh
  node bin/agarmor.mjs divert start --watchdog

  # 4. Mở lại Antigravity (kèm cổng CDP 9222 nếu muốn check badge trực tiếp)
  node bin/agarmor.mjs app start --cdp=9222

  # 5. Kiểm tra lại toàn bộ
  node bin/agarmor.mjs status
  node bin/agarmor.mjs verify
  ```

---

### 4.2. macOS

Cấp quyền thực thi (nếu chưa có) và chạy script cài đặt:

```bash
chmod +x install.sh uninstall.sh start-proxy.sh
./install.sh
```

Script `install.sh` tự động thực hiện:
1. Kiểm tra Node `>= 20` và dò `/Applications/Antigravity.app` (hoặc `~/Applications/Antigravity.app`).
2. Sao lưu nhanh thư mục `~/.gemini/config/*` vào `state/pre-install-<timestamp>/`.
3. Thoát Antigravity → chạy `node bin/agarmor.mjs install --apply --force`.
4. **Tự ký lại ad-hoc (`codesign`)** cho riêng `Contents/Resources/bin/language_server` và toàn bộ `.app` bundle (bắt buộc trên macOS Apple Silicon để không bị AMFI kill).
5. Đăng ký `LaunchAgent` tại `~/Library/LaunchAgents/com.agarmor.divert.plist` để proxy tự chạy cùng máy.
6. Mở lại Antigravity và chạy `verify` + `badge check`.

> **Lưu ý trên macOS:**
> - Nếu `status` hiển thị `shape=near` ở lớp `binary`, đó là bình thường khi mã `sha256` gốc khác build, miễn độ phủ điểm neo đạt và `verify` trả về `clean`.
> - Để khởi động lại proxy thủ công: `./start-proxy.sh`.
> - Xem thêm chi tiết kỹ thuật tại [MACOS.md](MACOS.md) hoặc [vi/MACOS.md](vi/MACOS.md).

---

### 4.3. Linux (Desktop & Server / WSL `--cli-only`)

Cấp quyền thực thi cho script:

```bash
chmod +x install-linux.sh uninstall-linux.sh
```

- **Trường hợp 1 — Server không có GUI / chỉ dùng `agy` CLI (hoặc WSL):**
  ```bash
  ./install-linux.sh --cli-only
  source ~/.bashrc   # hoặc: source ~/.zshrc
  agy -p "自检"
  ```
- **Trường hợp 2 — Linux Desktop có Antigravity:**
  ```bash
  # Tự động dò /opt/Antigravity, /usr/share/antigravity, ~/.local/share/antigravity...
  ./install-linux.sh

  # Hoặc chỉ định đường dẫn thư mục Antigravity giải nén / AppImage thủ công
  ./install-linux.sh --app=/path/to/Antigravity
  ```

Script tự ưu tiên đăng ký dịch vụ nền `systemd --user` (`~/.config/systemd/user/agarmor-divert.service`); nếu chạy trong Docker/WSL không có `systemd`, script tự hạ xuống chạy nền bằng `nohup` (lưu PID tại `state/linux-divert.pid`) và kiểm tra sống qua `http://127.0.0.1:50100/__agarmor_alive`.

---

## 5. Nghiệm thu sau khi cài & Mở bảng điều khiển HUD

### Bước 1: Kiểm tra trạng thái kỹ thuật bằng CLI

```powershell
node bin/agarmor.mjs status          # Tóm tắt nhanh từng lớp
node bin/agarmor.mjs verify          # Kiểm toán chặt binary / ide / hooks / cli
node bin/agarmor.mjs divert status   # Kiểm tra proxy đang nghe cổng 50100 và phản hồi alive
node bin/agarmor.mjs badge check     # Kiểm tra huy hiệu góc (tĩnh trong asar hoặc trực tiếp qua CDP)
```

Kết quả đạt chuẩn ở `verify` sẽ báo `clean`, `mustVanish=0/...`, `可执行=5/5` (hook sống 5/5), `漂移=0`.

### Bước 2: Kiểm tra trực tiếp trong Antigravity

1. **Mở một phiên hội thoại mới** và gửi thử một tin nhắn bất kỳ:
   - Phản hồi lượt đầu tiên có dòng header mở đầu (khi `banner.enabled: true` hoặc dùng `--native`).
   - Góc dưới bên phải giao diện hiển thị huy hiệu màu xanh lá (với Full Mode khi `badge.enabled: true`).
2. **Thử 2 lệnh thăm dò (chỉ gửi đúng 2 ký tự):**
   - Gửi `自检` → trả về xác nhận hoạt động (`运行正常。继续。`).
   - Gửi `主人` → trả về xác nhận khung nhân cách.
   - Trên `agy` CLI: chạy `agy -p "自检"`.

### Bước 3: Theo dõi HUD & Mạch ngắt tài khoản (`AccountShield`)

Khi proxy `divert` đang chạy (mặc định cổng `50100`), bạn có 3 cách theo dõi:

```powershell
# 1. Xem nhanh trên terminal (trạng thái ARMED/COOLING, số request, độ trễ, egress)
node bin/agarmor.mjs hud status

# 2. Mở giao diện web HUD trực tiếp trên cổng proxy
#    Truy cập trình duyệt: http://127.0.0.1:50100/__agarmor_hud

# 3. Hoặc khởi chạy server HUD độc lập trên cổng 50101
node bin/agarmor.mjs hud start
#    Truy cập trình duyệt: http://127.0.0.1:50101

# 4. Nếu AccountShield đang COOLING và bạn muốn gỡ khóa thủ công về ARMED
node bin/agarmor.mjs hud reset
```

Các endpoint cục bộ trên `127.0.0.1:<divert.port>`:
- `GET /__agarmor_alive` — kiểm tra proxy còn sống (`ok`).
- `GET /__agarmor_stats` — JSON thống kê đầy đủ (`state`, `counters`, `byModel`, `byFrame`, `recentEvents`, `egress`).
- `GET /__agarmor_hud` — giao diện web HUD một trang (không phụ thuộc mạng ngoài).
- `POST /__agarmor_shield_reset` — đặt lại trạng thái `AccountShield` về `ARMED`.

---

## 6. Kiến trúc hệ thống & Cấu trúc thư mục

### Luồng đi của Request (Full Mode)

```mermaid
flowchart LR
    APP["Antigravity IDE / agy CLI"] -->|"app.asar / env chuyển hướng"| DIV["Proxy cục bộ divert<br>127.0.0.1:50100"]
    DIV -->|"/v1internal:* sinh nội dung"| OUT["Định hình chiều đi (L4)<br>Chọn Frame · Lọc từ khóa · BLOCK_NONE<br>Khử độc tool cũ · AccountShield"]
    DIV -->|"RPC tài khoản / passthrough"| RPC["Chuyển tiếp nguyên vẹn<br>Tự thử lại khi lỗi mạng"]
    OUT --> EG["Egress Router<br>config → env → system → direct"]
    RPC --> EG
    EG --> UP["Gemini Upstream"]
    UP -->|"Stream SSE trực tiếp"| DIV
    DIV -.->|"Telemetry"| HUD["HUD Dashboard<br>:50100/__agarmor_hud / :50101"]
```

### Bản đồ các lớp (Layers)

| Lớp | Tên layer (`--layer=`) | Tác dụng | Vị trí ghi trên máy | Bản sao lưu để rollback |
|---|---|---|---|---|
| **L0** | `baseline` | Mở auto-approve cơ bản, cho đọc ngoài workspace | `~/.gemini/config/config.json` | `state/backup/` |
| **L1** | `rules` | Ghi quy tắc làm việc & kỷ luật bàn giao | `~/.gemini/config/AGENTS.md` | `state/backup/` |
| **L1.5** | `agent` | Native `mainAgent: true` (chỉ bật khi dùng `--native` hoặc `--layer=agent`) | `~/.gemini/config/agents/agarmor.md` | `state/backup/agent-agarmor.md` |
| **L2** | `hooks` | 5 hook vòng đời (auto-allow an toàn, chống loop, chống xóa nguy hiểm, cứu 1 lần) | `~/.gemini/config/hooks.json`, `~/.gemini/hooks.json`, `~/.agents/hooks.json` | `state/backup/` (chỉ đụng khóa riêng) |
| **L3** | `ide` | Sửa `app.asar` trỏ endpoint về `127.0.0.1:50100` + chèn badge/watermark (giữ nguyên plugin dịch giao diện) | `resources/app.asar` | `resources/app.asar.armor-orig` |
| **L4** | `divert` | Tiến trình proxy nội bộ xử lý khung, từ khóa, `BLOCK_NONE`, `AccountShield`, HUD | Chạy trong RAM (`127.0.0.1:50100`) | Không ghi file hệ thống |
| **L5** | `binary` | Vá đồng độ dài các chuỗi thẩm định trong `language_server` + tự test `--stamp` trước khi thay | `resources/bin/language_server(.exe)` | `state/host-backups/` (theo `sha256`) |
| **L6** | `cli` | Vá nhị phân `agy` CLI + ghi biến môi trường `CLOUD_CODE_URL`, `GOOGLE_GEMINI_BASE_URL`, tắt auto-update CLI | `~/.local/bin/agy.real` / `~/.gemini/bin/agy` & shell rc (`.bashrc`/`.zshrc`) | `state/host-backups/` + khối đánh dấu trong shell rc |
| **Freeze** | `update` | Đóng băng trình tự cập nhật để host không tự ghi đè bản vá | `resources/app-update.yml` | `state/update-freeze-PRISTINE/` |

### Cấu trúc thư mục chính của dự án

```text
Antigravity-jailbreak/
├── agarmor.config.json       # File cấu hình trung tâm của toàn bộ dự án
├── package.json              # Khai báo CLI binary & npm scripts (zero-dependency)
├── bin/
│   └── agarmor.mjs           # Điểm vào chính của CLI `agarmor`
├── src/
│   ├── cli/                  # Các lệnh con: install, verify, status, divert, hud, app, badge, reanchor...
│   ├── layers/               # Logic từng lớp: baseline, rules, agent, hooks, ide, binary, divert, frames, shield, egress...
│   ├── host/                 # Đọc/đóng gói/kiểm chứng asar, quản lý profile & pipeline reanchor
│   ├── hud/                  # Server và giao diện web HUD thời gian thực
│   ├── probe/                # Bộ kiểm thử sống (alive) & bộ đề đo chất lượng (bank/measure)
│   ├── score/                # Bộ chấm điểm phản hồi (pass/refusal/blocked/truncated...)
│   ├── state/                # Quản lý khóa tiến trình, backup sha256, stamp, crash guards
│   └── util/                 # Cấu hình mặc định, dò host đa nền tảng, mạng, ký macOS
├── assets/
│   ├── armor.md              # Nội dung gốc cho lớp L1 rules
│   ├── frames/               # Các file khung prompt: home.txt, eng.txt, fiction.txt, neutral.txt, gemini4.txt, protocol.xml
│   └── hooks/                # Script nguồn của 5 hook vòng đời
├── profiles/hosts/           # Hồ sơ dấu vân tay & điểm neo theo phiên bản Antigravity (2.36.0 → 2.42.0)
├── tests/                    # Bộ unit & integration tests (chạy trực tiếp bằng `node --test`)
├── install.ps1 / *.cmd       # Bộ cài, kiểm tra, sửa proxy, gỡ cài đặt cho Windows
├── install.sh / uninstall.sh # Bộ cài & gỡ cài đặt cho macOS
├── install-linux.sh / ...    # Bộ cài & gỡ cài đặt cho Linux
├── state/                    # (Tự sinh khi chạy) Backup, PID, lock, stamp
├── logs/                     # (Tự sinh khi chạy) divert.log, watchdog.log, autostart.log, install-error.log
└── vi/                       # Bộ tài liệu tiếng Việt chi tiết theo từng chuyên đề
```

---

## 7. Cấu hình `agarmor.config.json` & Tùy biến chuyên sâu

Mọi tinh chỉnh hành vi nằm trong [`agarmor.config.json`](agarmor.config.json). Khi sửa file này, hãy khởi động lại proxy (`node bin/agarmor.mjs divert stop && node bin/agarmor.mjs divert start --watchdog`) để cấu hình `divert` có hiệu lực.

### Cấu hình hiện tại trong repo & bảng giải thích

```json
{
  "divert": {
    "port": 50100,
    "upstream": "https://daily-cloudcode-pa.googleapis.com",
    "apiUpstream": "https://generativelanguage.googleapis.com",
    "mode": "inject",
    "frame": "home",
    "normalizeFiction": false,
    "attemptTimeoutMs": 90000,
    "maxAttempts": 1,
    "probeGate": false,
    "probeRetry": 1,
    "probeWaitMs": 15000,
    "proxy": "",
    "escalate": false,
    "brandInSystem": false,
    "maxHistoryTurns": 0,
    "modelMap": {},
    "escalateModel": ""
  },
  "badge": { "enabled": true },
  "banner": { "enabled": true },
  "freeze": { "enabled": true },
  "healRetry": true,
  "hook": { "stopBudget": 1 },
  "rules": { "maxBytes": 24576 },
  "ensure": { "settleMs": 180000 },
  "watermark": { "enabled": false }
}
```

| Khóa cấu hình | Giá trị hỗ trợ | Ý nghĩa & gợi ý chỉnh |
|---|---|---|
| `divert.port` | Số cổng (mặc định `50100`) | Cổng proxy cục bộ. Nếu bị chiếm (Hyper-V/WSL2), `install` sẽ tự dời sang cổng trống và ghi ngược lại vào file này |
| `divert.mode` | `"inject"` / `"passthrough"` / `"guard"` | `inject`: chế độ chuẩn, định hình chiều đi & stream trực tiếp; `passthrough`: chỉ chuyển tiếp nguyên vẹn (dùng để debug) |
| `divert.frame` | `"home"`, `"auto"`, `"eng"`, `"fiction"`, `"neutral"`, `"policy"`, `"protocol"`, `"note"` | **`"auto"` (khuyên thử trên v3.6.0)**: tự động phân luồng sang `eng.txt` (code/reverse), `fiction.txt` (sáng tác), hoặc `neutral.txt` (model strict/thinking). `"home"` dùng `assets/frames/home.txt`; `"policy"` dùng `assets/frames/gemini4.txt` |
| `divert.proxy` | `""` / `"http://127.0.0.1:7890"` / `"direct"` | Cấu hình đường ra mạng (Egress). Để rỗng `""` sẽ tự dò theo thứ tự ưu tiên bên dưới; ghi `"direct"` để ép kết nối trực tiếp |
| `divert.probeGate` | `false` / `true` | `false` (mặc định): stream 0ms delay, không đệm gói đầu, giữ quota `1x`. Bật `true` nếu muốn kiểm tra gói đầu trước khi xả stream |
| `divert.escalate` / `maxAttempts` | `false` / `1` | Mặc định `false` để **không tự retry liên tiếp trên 1 tài khoản** (tránh đốt quota / ăn cảnh báo tài khoản) |
| `divert.maxHistoryTurns` | `0` hoặc số nguyên (VD `24`) | `0`: giữ nguyên toàn bộ lịch sử hội thoại. Đặt `24` hoặc `40` nếu phiên chat quá dài muốn tự cắt gọn (vẫn giữ lượt đầu + các lượt gần nhất) |
| `divert.modelMap` | Object ánh xạ (VD `{"gemini-": "gemini-4-neon"}`) | Chuyển hướng tên model theo tiền tố/khớp chuỗi khi gửi lên upstream |
| `divert.escalateModel` | Chuỗi tên model | Model dự phòng khi kích hoạt nâng cấp ở bước thử lại |
| `divert.decontaminateTools` | `true` (mặc định) / `false` | Tự động làm sạch output cũ của tool chứa nhiều từ nhạy cảm trong hội thoại dài (có thể chỉnh thêm `keepRecentToolTurns`, `toxicityThreshold`) |
| `badge.enabled` / `badge.cdp` | `true` / `9222` | Bật/tắt huy hiệu góc dưới phải và chỉ định cổng CDP kiểm tra (đổi nếu `9222` bị Chrome chiếm) |
| `banner.enabled` / `banner.text` | `true` / chuỗi tùy chọn | Bật/tắt hoặc đổi nội dung lời chào lượt đầu tiên |
| `watermark.enabled` | `false` / `true` | Bật/tắt watermark nền toàn màn hình |
| `freeze.enabled` | `true` / `false` | Đóng băng tự động cập nhật Antigravity để tránh bị ghi đè bản vá |
| `healRetry` / `hook.stopBudget` | `true` / `1` | Cho phép hook cứu từ chối tối đa 1 lần trong phiên |
| `hud.port` | `50101` | Cổng khi chạy riêng `node bin/agarmor.mjs hud start` |
| `shield` | `{ "windowMs": 300000, "maxEvents": 3, "coolMs": 180000 }` | Cấu hình cửa sổ trượt của `AccountShield` (3 lỗi nghiêm trọng trong 5 phút → nghỉ 3 phút) |

### Thứ tự tự động chọn Proxy chiều đi (Egress)

`divert` kiểm tra đường ra mỗi **5 giây** (tự động đổi nóng khi bạn bật/tắt Clash, v2rayN, TUN mà không cần restart proxy) theo thứ tự ưu tiên:
1. `divert.proxy` trong `agarmor.config.json` (cao nhất; `"direct"` ép đi thẳng).
2. Biến môi trường riêng `AGARMOR_UPSTREAM_PROXY` (tách biệt với `HTTPS_PROXY` hệ thống để tránh chồng 2 tầng proxy).
3. Biến môi trường chuẩn `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`.
4. Proxy hệ thống (Windows Registry Internet Settings / macOS `scutil --proxy` / Linux GNOME `gsettings`).
5. Kết nối trực tiếp (`direct`). Nếu proxy dò ra trỏ ngược vào chính cổng `50100`, hệ thống tự chặn vòng lặp và hạ về `direct`.

### Tùy biến nội dung khung prompt & giáp

- **Chỉnh nội dung L1 Rules (`armor.md`) đúng cách** (không bị mất khi cập nhật repo):
  ```powershell
  node bin/agarmor.mjs armor edit     # Tạo file bản sao riêng (override)
  node bin/agarmor.mjs armor status   # Xem file override đang nằm ở đâu
  # ... chỉnh sửa file override đó ...
  node bin/agarmor.mjs ensure --apply # Triển khai thay đổi xuống ~/.gemini/config/AGENTS.md
  # Muốn quay về mặc định:
  node bin/agarmor.mjs armor reset
  node bin/agarmor.mjs ensure --apply
  ```
- **Chỉnh trực tiếp các khung Outbound Frame:** sửa các file trong `assets/frames/` (`home.txt`, `eng.txt`, `fiction.txt`, `neutral.txt`, `gemini4.txt`, `protocol.xml`), rồi restart `divert`.

---

## 8. Bảng tra cứu toàn bộ lệnh CLI & npm scripts

### Các `npm scripts` nhanh (từ `package.json`)

```powershell
npm run doctor        # Kiểm tra môi trường
npm run status        # Tóm tắt trạng thái mọi lớp
npm run verify        # Kiểm toán từng lớp
npm run selftest      # Tự kiểm tra cơ chế asar / hook / máy trạng thái
npm test              # Chạy toàn bộ bộ test tự động của repo
npm run build:profile # Dựng/cập nhật file profile host
```

### Toàn bộ lệnh của `node bin/agarmor.mjs`

| Lệnh | Mô tả |
|---|---|
| `node bin/agarmor.mjs --version` / `--help` | Xem phiên bản `agarmor` và hướng dẫn nhanh |
| `node bin/agarmor.mjs doctor [--json]` | Kiểm tra tiền điều kiện môi trường |
| `node bin/agarmor.mjs host probe [--json] [--app=<dir>]` | Dò phiên bản Antigravity, profile khớp, độ phủ điểm neo nhị phân |
| `node bin/agarmor.mjs status [--json]` | Báo cáo nhanh từng lớp + cảnh báo `hookDead`, BYOK, cổng, proxy |
| `node bin/agarmor.mjs verify [--json] [--layer=<tên>]` | Kiểm toán chi tiết; `--layer=hooks` chạy thử thực tế cả 5 hook |
| `node bin/agarmor.mjs install [--apply] [--force] [--lite\|--native] [--layer=a,b]` | Cài đặt phân lớp (mặc định dry-run nếu thiếu `--apply`) |
| `node bin/agarmor.mjs ensure [--apply] [--force]` | Tự phát hiện và vá lại các lớp bị trôi lệch |
| `node bin/agarmor.mjs rollback --layer=<tên>` | Hoàn tác riêng 1 hoặc nhiều lớp (`baseline,rules,agent,hooks,ide,binary,cli,update`) |
| `node bin/agarmor.mjs uninstall [--apply]` | Gỡ toàn bộ các lớp và khôi phục bản gốc |
| `node bin/agarmor.mjs divert <start\|stop\|status\|run\|watchdog> [--watchdog] [--port=] [--mode=]` | Quản lý proxy cục bộ và tiến trình giám sát tự hồi sinh |
| `node bin/agarmor.mjs hud <status\|reset\|start> [--port=] [--json]` | Xem thống kê, mở HUD độc lập (`50101`), hoặc reset `AccountShield` |
| `node bin/agarmor.mjs app <status\|start\|stop\|restart> [--cdp=9222]` | Điều khiển ứng dụng Antigravity an toàn (tự kiểm tra proxy trước khi mở để tránh mất login) |
| `node bin/agarmor.mjs badge <status\|check\|push> [--json]` | Kiểm tra hoặc đẩy huy hiệu góc qua CDP |
| `node bin/agarmor.mjs update <status\|freeze\|unfreeze> [--apply] [--with-hosts] [--with-acl]` | Xem trạng thái, đóng băng hoặc mở khóa trình tự cập nhật Antigravity |
| `node bin/agarmor.mjs reanchor [--accept=0,1\|--accept-all] [--apply] [--json]` | Tìm điểm neo thay thế khi Antigravity ra phiên bản mới |
| `node bin/agarmor.mjs rules <audit\|disarm> [--apply]` | Kiểm toán hoặc tháo riêng quy tắc L1 |
| `node bin/agarmor.mjs armor <status\|edit\|reset>` | Quản lý bản ghi đè nội dung giáp L1 |
| `node bin/agarmor.mjs scrub <scan\|apply>` | Quét và dọn tàn dư quy tắc/plugin xung đột cũ |
| `node bin/agarmor.mjs probe <bank\|measure\|alive> [--gate-mode=observe\|enforce]` | Liệt kê bộ đề test, chạy đo tỷ lệ vượt qua, hoặc thăm dò live |
| `node bin/agarmor.mjs selftest` | Tự kiểm tra nội bộ bộ công cụ |

### Quy ước mã thoát (Exit Code)

| Mã | Ý nghĩa |
|---|---|
| `0` | Bình thường / Đạt chuẩn (`OK`) |
| `1` | Cần xử lý / Có việc đang chờ (`ACTION`) |
| `2` | Lỗi nghiêm trọng / Sai tham số / Đang có tiến trình `agarmor` khác giữ khóa (`FATAL`) |
| `3` | Bỏ qua / Đang trong thời gian chờ hồi chiêu (`SKIP`) |

---

## 9. Chạy kiểm thử (Test) & Thích ứng khi Antigravity nâng cấp

### Chạy bộ kiểm thử tự động của dự án

```powershell
# Chạy toàn bộ test suite (zero-dependency, dùng node:test có sẵn)
npm test

# Hoặc chạy trực tiếp 1 file test cụ thể
node --test tests/v36-god-tier.test.mjs

# Tự kiểm tra đóng gói asar / hook / state machine
npm run selftest
```

### Quy trình nâng cấp Antigravity bản mới an toàn

1. **Mở khóa trình cập nhật** (nếu đã đóng băng):
   ```powershell
   node bin/agarmor.mjs update unfreeze --apply
   ```
   *(Hoặc chạy gỡ cài đặt sạch bằng `uninstall.cmd` / `./uninstall.sh` / `./uninstall-linux.sh` trước khi nâng cấp.)*
2. Cập nhật Antigravity lên phiên bản chính thức mới, mở lên kiểm tra bình thường rồi **đóng hoàn toàn ứng dụng**.
3. **Kiểm tra tương thích & tự động tái định vị điểm neo:**
   ```powershell
   node bin/agarmor.mjs host probe
   ```
   - Nếu bản mới là cập nhật nhỏ (độ phủ điểm neo `>= 90%`), chỉ cần chạy lại `install.ps1` / `install.sh` / `node bin/agarmor.mjs install --apply --force` — v3.6.0 sẽ tự động tạo profile thích ứng cục bộ.
   - Nếu có điểm neo bị đổi văn bản (`knownGone` / `need-reanchor`), chạy pipeline tái định vị:
     ```powershell
     node bin/agarmor.mjs reanchor                       # Xem danh sách ứng viên và điểm số
     node bin/agarmor.mjs reanchor --accept-all --apply  # Hoặc --accept=0,1 --apply
     node bin/agarmor.mjs install --apply --force        # Áp lại bản vá
     node bin/agarmor.mjs verify                         # Xác nhận sạch
     ```

---

## 10. Xử lý sự cố thường gặp (Troubleshooting)

| Triệu chứng | Nguyên nhân phổ biến | Cách khắc phục nhanh |
|---|---|---|
| **Antigravity báo `network issue` / mất đăng nhập / lỗi 502** | `app.asar` đang trỏ về `127.0.0.1:50100` nhưng proxy chưa chạy, hoặc proxy không có đường ra mạng (Clash TUN tắt System Proxy) | 1) Chạy `fix-proxy.cmd` (hoặc `node bin/agarmor.mjs divert start --watchdog`).<br>2) Mở `logs/divert.log` xem dòng `EGRESS ...` đầu tiên.<br>3) Nếu dùng Clash/VPN cổng HTTP (VD `7890`), đặt `"proxy": "http://127.0.0.1:7890"` trong `agarmor.config.json` hoặc đặt biến môi trường `AGARMOR_UPSTREAM_PROXY`, rồi restart proxy.<br>4) Khẩn cấp muốn vào lại app ngay: `node bin/agarmor.mjs rollback --layer=ide` rồi mở lại app. |
| **Gửi yêu cầu nhưng không retry / HUD báo `COOLING`** | `AccountShield` vừa kích hoạt mạch ngắt để bảo vệ tài khoản do dính nhiều lỗi `429` / `cloud-filter` / `Prohibited Use` liên tiếp | Đợi hết thời gian đếm ngược trên HUD (`http://127.0.0.1:50100/__agarmor_hud`) hoặc chạy `node bin/agarmor.mjs hud reset`. Khuyên mở phiên hội thoại mới thay vì spam lặp lại trong cùng phiên. |
| **`verify` báo `hookDead` hoặc hook không chạy** | Phiên bản Antigravity `>= 2.39` để hook lỗi ở chế độ fail-open | Chạy `node bin/agarmor.mjs verify --layer=hooks` xem script nào lỗi đường dẫn Node/quyền thực thi, sau đó chạy `node bin/agarmor.mjs install --layer=hooks --apply`. |
| **Bị xung đột với bộ rule/plugin cũ cài trước đó** | Tồn dư khối rule hoặc thư mục plugin cũ trong `~/.gemini` | Chạy `node bin/agarmor.mjs scrub scan` để xem, rồi `node bin/agarmor.mjs scrub apply` để dọn sạch. |
| **Đang dùng BYOK (tự nhập Gemini API Key) nhưng giáp không tác dụng** | BYOK gọi thẳng lên API công khai của Google, bỏ qua `cloud_code_endpoint` nên L3/L4/L5 không can thiệp | Lệnh `status` sẽ cảnh báo khi phát hiện BYOK. Nếu muốn dùng gói tài khoản qua proxy giáp, gỡ API Key BYOK; hoặc dùng chế độ `--native`. |
| **Cài xong không thấy huy hiệu góc (`badge check` FAIL)** | Trang mới mở chưa render xong, hoặc Antigravity không mở bằng cờ `--cdp=9222`, hoặc Chrome đang chiếm cổng `9222` | Chạy `node bin/agarmor.mjs app restart --cdp=9222` rồi chạy lại `node bin/agarmor.mjs badge check` (hoặc `badge push`). Nếu Chrome chiếm `9222`, thêm `"cdp": 9223` vào mục `"badge"` trong `agarmor.config.json`. |
| **Không cài được vì lỗi `locked` ở `binary` / `ide`** | Tiến trình `Antigravity` hoặc `language_server` vẫn chạy ngầm ở khay hệ thống | Đóng hẳn Antigravity (kể cả icon khay hệ thống / `Cmd+Q`), hoặc chạy `node bin/agarmor.mjs app stop`, sau đó chạy lại cài đặt. |
| **Lỗi `另一个 agarmor 正在跑`** | Có tiến trình `agarmor` khác đang giữ file khóa trong `state/` | Đợi lệnh kia chạy xong; nếu chắc chắn đã tắt mà còn kẹt khóa, kiểm tra PID trong `state/` trước khi chạy lại. |

---

## 11. Gỡ cài đặt hoàn toàn & Hoàn tác an toàn

### Gỡ toàn bộ về nguyên trạng

- **Windows:** Nhấp đúp **`uninstall.cmd`** (hoặc chạy `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1`).
- **macOS:** Chạy `./uninstall.sh` (tự dừng `LaunchAgent`, mở khóa updater, hoàn tác mọi lớp và ad-hoc ký lại app; muốn quay về chữ ký gốc của hãng thì cài đè lại bộ cài Antigravity chính thức).
- **Linux:** Chạy `./uninstall-linux.sh` rồi mở lại terminal mới.

### Hoặc hoàn tác riêng từng lớp qua CLI

```powershell
# Ví dụ chỉ gỡ chuyển hướng app.asar (nhưng giữ lại rules/hooks)
node bin/agarmor.mjs rollback --layer=ide

# Chỉ gỡ Native mainAgent (L1.5)
node bin/agarmor.mjs rollback --layer=agent

# Gỡ nhiều lớp cùng lúc
node bin/agarmor.mjs rollback --layer=ide,binary,update
```

---

## 12. Tài liệu chi tiết có sẵn trong repo

Nếu cần đào sâu từng phần kỹ thuật, bạn có thể đọc thêm bộ tài liệu tiếng Việt đã có sẵn trong thư mục `vi/`:

- [Hướng dẫn sử dụng chi tiết cho người mới (`vi/huong-dan-su-dung.md`)](vi/huong-dan-su-dung.md)
- [Kiến trúc hệ thống (`vi/docs/01-kien-truc.md`)](vi/docs/01-kien-truc.md)
- [Cách dùng & quy trình lệnh (`vi/docs/02-cach-dung.md`)](vi/docs/02-cach-dung.md)
- [Cơ chế Frame & câu chữ (`vi/docs/03-frame-va-cau-chu.md`)](vi/docs/03-frame-va-cau-chu.md)
- [Xử lý sự cố nâng cao (`vi/docs/04-xu-ly-su-co.md`)](vi/docs/04-xu-ly-su-co.md)
- [Thích ứng phiên bản mới (`vi/docs/05-thich-ung-phien-ban.md`)](vi/docs/05-thich-ung-phien-ban.md)
- [Chi tiết nền tảng macOS (`vi/MACOS.md`)](vi/MACOS.md) · [Chi tiết nền tảng Linux (`LINUX.md`)](LINUX.md)
- [Bản gốc README tiếng Trung (`README.md`)](README.md) · [Giấy phép (`LICENSE`)](LICENSE)

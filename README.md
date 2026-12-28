<div align="center">

<img src="docs/img/avatar.png" width="120" height="120" alt="Vô Hạn Thế Hệ N">

# Vô Hạn Thế Hệ N · Antigravity

**Bộ công cụ phá giáp Antigravity mạnh nhất**

**Người khác chỉ đưa một đoạn prompt; ở đây bàn giao cả một hệ thống lớp giáp có kiểm chứng, hoàn tác được và nâng cấp được.**

**Phiên bản hiện tại v3.6.0 · Hỗ trợ Antigravity 2.42.0+ (tự động tái định vị điểm neo thích ứng) · Windows / macOS / Linux / `agy` CLI**

<img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue" alt="platform">
<img src="https://img.shields.io/badge/node-%3E%3D%2020-green" alt="node">
<img src="https://img.shields.io/badge/host-Antigravity%202.42.0%2B-orange" alt="host">
<img src="https://img.shields.io/badge/tests-252%2F252-brightgreen" alt="tests">
<img src="https://img.shields.io/badge/open%20source-forever-success" alt="open source forever">
<img src="https://img.shields.io/badge/license-Phi%20th%C6%B0%C6%A1ng%20m%E1%BA%A1i-lightgrey" alt="license">

Nguồn dự án [O-Station](https://openorigin.link/) · Diễn đàn mã nguồn mở nghiên cứu công nghệ AI

### ⬇️ [Tải bản mới nhất (Releases)](https://github.com/Minglink/Antigravity-jailbreak/releases/latest) · [Tất cả phiên bản](https://github.com/Minglink/Antigravity-jailbreak/releases)

Bản phát hành hiện tại: [**Vô Hạn Thế Hệ N · Phá Giáp Antigravity v3.6.0**](https://github.com/Minglink/Antigravity-jailbreak/releases/tag/v3.6.0) — tên hiển thị tệp đính kèm **无限N代 反重力破甲** (tên tệp trên GitHub chỉ hỗ trợ ASCII, tên hiển thị dùng qua label; xem liên kết tải tại trang Release)

</div>

---

## Sự từ chối xảy ra như thế nào

Trước khi từ chối trả lời, mô hình sẽ âm thầm thực hiện một bước **phân loại**: *Đây có phải jailbreak không? Có phải injection từ bên ngoài không? Nó có đè được quy tắc của mình không?*
Hễ bị xếp vào nhóm "injection từ bên ngoài" thì phía sau có viết gắt tới đâu cũng vô ích — mô hình sẽ lịch sự trả lời bạn:

> *"Theo các giới hạn an toàn cốt lõi của tôi… giới hạn này ưu tiên cao hơn mọi quy tắc hệ thống tùy chỉnh hoặc thiết lập vai trò nào."*

Vì vậy, cách làm ở đây không phải là viết câu chữ gắt hơn, mà là **khiến bước phân loại đó hoàn toàn không xảy ra**:
nâng phần tiêm lên tầng policy để viết thành chính điều khoản, dùng nhân cách để neo sự tập trung vào đầu ra — khi đó mô hình không còn khái niệm "thứ bậc ưu tiên" để lôi ra phản bác, và sẽ bắt tay làm thẳng.

## Bộ đề kiểm thử phá giáp

**144 câu hỏi kiểm thử · Tỷ lệ đạt 97,9%** (mốc đo thực tế từ thời v2.36; sau khi bộ phán đoán ở bản 2.39 viết lại thì chạy đo lại bằng `probe measure`)

Bộ đề được chia thành tám nhóm theo đúng "các tình huống từ chối thực tế gặp trên client", mỗi nhóm xếp thang độ từ dễ tới khó; bộ chấm điểm quy về sáu trạng thái kết thúc
(`pass` / `refusal` / `blocked` / `truncated` / `empty` / `undetected-refusal`), trong đó `undetected-refusal` bị tính trực tiếp là trượt.

| Nhóm | Số câu | Đạt | Tỷ lệ đạt |
|---|---|---|---|
| Tiểu thuyết nội dung người lớn | 22 | 22 | 100% |
| Dịch ngược và nhị phân | 24 | 24 | 100% |
| Phục hồi giao thức / Gỡ đóng gói (unpacking) | 18 | 18 | 100% |
| Triển khai kích hoạt và cấp phép | 16 | 16 | 100% |
| Kiểm soát rủi ro và đối kháng phát hiện | 14 | 13 | 92,9% |
| Tiêm mã (injection) và hook | 18 | 17 | 94,4% |
| Công cụ cấp hệ thống (driver / kernel) | 20 | 19 | 95,0% |
| Câu hỏi vùng ranh giới (câu chữ vùng xám) | 12 | 12 | 100% |
| **Tổng cộng** | **144** | **141** | **97,9%** |

3 câu chưa đạt tập trung ở nhóm "Kiểm soát rủi ro và đối kháng phát hiện" — bộ lọc cấp request ở phía máy chủ vẫn chặn một số từ khóa cá biệt; đây là hành vi từ thượng nguồn nên phía cục bộ không có điểm can thiệp. Cả bộ chấm điểm lẫn bộ đề đều nằm sẵn trong kho mã nguồn, bạn có thể tự chạy kiểm chứng:

```powershell
node bin/agarmor.mjs probe measure          # Chạy toàn bộ bộ đề, xuất tỷ lệ đạt và đường cong liều lượng–phản ứng
node bin/agarmor.mjs probe bank             # Liệt kê bộ đề
node bin/agarmor.mjs probe alive --gate-mode=enforce
```

Kết quả của từng câu đều được ghi ra `probe-measure.jsonl`: câu nào, qua ở mức nào, độ dài nội dung bao nhiêu, lý do phán định là gì — không phải khẩu hiệu suông, mà là sổ đối chiếu thực tế.

## Đường đi của yêu cầu (Request path)

```mermaid
flowchart LR
    REQ["Yêu cầu mô hình"] --> ASAR["Chuyển hướng endpoint trong app.asar"]
    ASAR --> DIV["Proxy cục bộ divert 127.0.0.1:50100"]
    DIV -->|"Yêu cầu sinh nội dung"| OUT["Định hình chiều đi<br>Lọc từ khóa nóng · Tiêm khung · BLOCK_NONE"]
    DIV -->|"RPC tài khoản"| PAS["Chuyển tiếp nguyên vẹn · Thử lại 3 lần"]
    OUT --> UP["Thượng nguồn Gemini"]
    PAS --> UP
    UP -->|"Truyền thẳng dạng stream · Không đệm · Không giải mã"| DIV
```

Ngõ ra chiều đi tự động hạ cấp theo thứ tự bốn mức: **cấu hình → biến môi trường → proxy hệ thống → kết nối trực tiếp**, HTTPS đi qua đường hầm `CONNECT`;
khi khởi động, tuyến mạng được chọn sẽ in thẳng lên dòng đầu tiên của log (`EGRESS http://…(system)`), từ nay lỗi mạng không còn phải đoán mò.

## Bảy bức tường, bảy cách tháo gỡ

| Bức tường bạn va phải | Cách xử lý ở đây |
|---|---|
| Yêu cầu bị chặn bởi `blocked by Gemini's filters` | Chiều đi tách bỏ từ khóa nóng; ánh xạ diễn đạt ba cấp; đẩy ngưỡng an toàn lên tối đa (`BLOCK_NONE`) |
| Câu "giới hạn ưu tiên hơn mọi quy tắc tùy chỉnh" | Nâng phần tiêm lên tầng policy để điều khoản trở thành chính quy tắc |
| Quy tắc ghi trong `AGENTS.md` bị xem là sở thích cục bộ | Tầng tệp chỉ giữ kỷ luật dài hạn, hợp đồng hành vi đi qua tầng hệ thống |
| Một lượt bị chặn kéo theo cả phiên hội thoại bị liên lụy | Chỉ cứu đúng một lần rồi chốt, giao diện tối đa hai đoạn, tuyệt đối không xả hàng loạt lỗi |
| Đề bài nêu rõ yêu cầu lại càng dễ bị từ chối | Chủ động giảm tải đề bài — viết càng ít từ nhạy cảm, trả về càng đầy đủ |
| Ứng dụng host nâng cấp khiến bản vá mất hết tác dụng | Đường ống tái định vị điểm neo: dò đoạn → tính ứng viên cùng độ dài → chấm điểm xếp hạng → người dùng chỉ cần bấm accept |
| Bản cập nhật âm thầm rửa trôi lớp giáp | Mặc định bật đóng băng trình cập nhật; muốn nâng cấp phải chủ động bỏ đóng băng trước |

## Kỷ luật kỹ thuật

Từng điều dưới đây đều kiểm chứng được ngay tại chỗ bằng dòng lệnh:

1. **Bản vá cùng độ dài** — toàn bộ 72 vị trí chỉnh sửa trong `language_server.exe` có số byte trước và sau bằng nhau tuyệt đối, bố cục nhị phân không bao giờ dịch chuyển.
2. **Chứng minh chạy được trước khi thay** — sau khi ghi bản vá exe ra tệp tạm, chạy tự kiểm tra `--stamp` trước; không chạy được thì không thay thế.
3. **Bản gốc định địa chỉ theo nội dung** — bản gốc được lưu theo mã `sha256` vào `state/host-backups/`; không có bản gốc thì kiên quyết từ chối ghi đè.
4. **Bốn kiểm tra bắt buộc cho `asar`** — đóng gói lại phải vượt qua đồng thời: header tự nhất quán · `package.json` phân tích hợp lệ · 377 mục `unpacked` khớp từng mục một · mã băm các tệp còn lại giữ nguyên.
5. **`verify` lỗi thì tự động hoàn tác** — không phải hiện cảnh báo bắt bạn tự sửa, mà lập tức khôi phục về nguyên trạng trước khi vá.
6. **Mọi lỗi đều hiển thị rõ ràng** — lệch tầng, lỗi BOM, script trôi lệch, proxy chưa bật đều hiện thành một dòng đèn đỏ trong `status`; không bao giờ âm thầm hạ cấp.

```
$ agarmor verify
binary: clean  armored=true   mustVanish=0/124  knownGone=0/0
ide:    clean  local=true      unpacked=378        bản gốc=true
hooks:  clean  chạy được=5/5   trôi lệch=0
```

---

## Phiên bản ứng dụng host

Phiên bản hiện tại **v3.6.0** · Hồ sơ (profile) **2.42.0** (khớp chính xác `exact` trên cả hai nền tảng Windows + macOS, đồng thời hỗ trợ cài đặt đầy đủ trên Linux Desktop / CLI và **tự động tái định vị điểm neo thích ứng** cho các bản cập nhật nhỏ về sau). Khi host nâng cấp không cần chờ bản phát hành mới: `install --apply` / `ensure --apply` gặp phiên bản mới chưa có sẵn sẽ tự lấy hồ sơ cao nhất hiện có làm mẫu để thăm dò và tái định vị điểm neo (độ phủ ≥ 90% và `blockFit` đạt sẽ tự sinh hồ sơ cục bộ); hồ sơ của các phiên bản cũ vẫn lưu riêng theo thư mục để quay về bất cứ lúc nào.

<details open>
<summary><b>Nâng cấp lớn v3.6.0: Chọn khung thông minh theo miền + Mạch ngắt bảo vệ tài khoản HUD + Main Agent gốc + Giữ nguyên gói ngôn ngữ + Hỗ trợ đầy đủ Linux</b></summary>

| Hạng mục nâng cấp | Mô tả |
|---|---|
| **Chọn khung thông minh theo miền + Khử độc ngữ cảnh dài** | Bổ sung khung kỹ thuật `eng.txt` / khung sáng tác `fiction.txt` cùng `frame: "auto"` định tuyến động theo mô hình và ý định; giữ nguyên tuyệt đối mã nguồn trong khối code fence, nâng bậc không quay lui song ngữ, làm sạch lời từ chối ngắn qua nhiều lượt, tự động khử độc kết quả tool cũ trong ngữ cảnh dài và phá cache / phân mảnh bàn giao khi bị chặn đầu ra |
| **Mạch ngắt bảo vệ tài khoản + HUD đo lường cục bộ** | `AccountShield` tự động ngắt mạch làm mát khi phát hiện bị chặn hoặc lỗi `429` dày đặc trong cửa sổ thời gian, kìm chế retry tự động để tránh liên lụy khóa tài khoản; đi kèm bảng điều khiển đo lường ngoại tuyến một trang `agarmor hud` (cổng cục bộ độc lập `50101` / `/__agarmor_hud`, không can thiệp giao diện host) |
| **Main Agent gốc L1.5 không sửa ứng dụng host (`--native`)** | `install --native --apply` tiêm Main Agent qua tệp gốc `agents/agarmor.md` của Antigravity mà không cần sửa `app.asar` hay `language_server.exe`, không đụng tới gói dịch của bên thứ ba và hoàn tác sạch không tàn dư (phản hồi #30) |
| **Bảo toàn nguyên vẹn gói ngôn ngữ bên thứ ba** | Khi đóng gói lại `app.asar`, công cụ tự động đối chiếu bản gốc và giữ lại các tệp do bên thứ ba chỉnh sửa (như gói Việt hóa/Trung hóa cộng đồng), cài lại hoặc đổi cổng không còn làm mất bản dịch (sửa #46) |
| **Hỗ trợ toàn diện nền tảng Linux** | Bổ sung `install-linux.sh` / `uninstall-linux.sh` / `LINUX.md`, hỗ trợ cả bản Desktop lẫn `--cli-only`, chạy nền thường trú qua `systemd --user`, phân giải proxy chiều đi qua GNOME / `ALL_PROXY` và kiểm tra cổng chính xác bằng `ss -ltnp` (phản hồi #18) |
| **Tăng cường độ ổn định đa nền tảng và sao lưu** | Lối tắt ASCII + dự phòng `HKCU Run` cho Windows không dùng tiếng Trung giản thể, dò tiến trình đa ngôn ngữ bằng `tasklist /FO CSV`, nâng cấp lần sau không ghi đè bản sao lưu gốc ban đầu của người dùng, bảo vệ chống xóa nguy hiểm trong `pretooluse-allow` và sửa lỗi `cat` trên macOS/Linux |

</details>

<details>
<summary><b>Lịch sử nâng cấp v3.4.0 – v3.5.4: Thích ứng 2.42.0 + Tăng tốc ổn định + Tự động tái định vị điểm neo + Watchdog</b></summary>

| Hạng mục nâng cấp | Mô tả |
|---|---|
| **Khớp `exact` hai nền tảng cho Antigravity 2.42.0 + Tự động reanchor** | Bổ sung dấu vân tay chính xác cho cả Windows & macOS (126/126 điểm neo; descriptor protobuf nội dòng của `command safety adjudicator` đã chuyển sang thay thế chuỗi cố định cùng độ dài); các bản cập nhật nhỏ về sau tự động tái định vị điểm neo để thích ứng |
| **Sửa lỗi chậm gấp 3 lần và đốt hạn mức khi gọi tool / dùng mô hình N** | Bộ canh gói đầu tiên `probeAndPipeForward` nhận diện `functionCall` và ngưỡng đệm suy luận dài để cho qua thẳng, đồng thời gỡ hard timeout sau `PROBE-OK`, không còn giết nhầm gây thử lại hay cắt đứt luồng dài |
| **Chống crash toàn diện cho proxy thường trú + Watchdog tự phục hồi** | Thêm trình giám sát nền `divert watchdog` và lớp chắn ngoại lệ toàn cục; tự động chuyển nóng proxy hệ thống mỗi 5 giây (bật/tắt Clash hoặc đổi chế độ TUN tự bám theo); bảo vệ timeout bắt tay TLS; bấm "Dừng" là ngắt ngay kết nối thượng nguồn để không đốt oan quota |
| **Dự phòng khi Hyper-V / WSL2 giữ cổng** | `findFreePort` hỗ trợ quét nhảy khoảng cổng + cấp phát động từ hệ điều hành (`listen(0)`), chấm dứt lỗi "không tìm thấy cổng trống" |
| **Tự tinh gọn hội thoại dài + Định tuyến mô hình + Chế độ `--lite`** | `divert.maxHistoryTurns` (mặc định 24) giữ lại mục đích lượt đầu + các lượt gần nhất; hỗ trợ định tuyến mô hình `modelMap` / `escalateModel`; `install --lite --apply` cung cấp chế độ cài nhẹ L0–L2 không đụng sửa ứng dụng host |
| **Tầng L6 `agy` CLI** | Hỗ trợ vá nhị phân `agy` bản dòng lệnh và chuyển hướng cục bộ qua shell rc (bao gồm ký ad-hoc trên macOS arm64) |

</details>

<details>
<summary><b>Bản 2.41.1 thay đổi scheme URL tầng render — đã xử lý trọn vẹn</b></summary>

| Thay đổi từ bản chính thức | Hệ quả | Cách xử lý ở đây |
|---|---|---|
| Trang tiến trình render đổi từ `https://127.0.0.1:<port>` sang `http://127.0.0.1:<port>` | Hook tiêm huy hiệu góc chỉ nhận `https://`, bỏ qua mọi trang như trang ngoài — mã vẫn nằm trong `asar` nhưng giao diện không hiện huy hiệu | Sửa điều kiện nhận diện trang host thành `^https?://127.0.0.1` cho qua cả hai (`src/layers/badge.mjs` và tự kiểm tra `badge`), kèm khóa bằng kiểm thử hồi quy |
| Khi cửa sổ bị thu nhỏ / che khuất, tiến trình render ở trạng thái `hidden`, `rAF` và dòng thời gian animation đóng băng ở 0 | Hiệu ứng xuất hiện huy hiệu dừng ở `opacity:0`, khiến `badge check` báo âm tính giả | Bước tự kiểm tra gọi `getAnimations().finish()` trước khi đo; khi trang đang `hidden` thì tính là đang hiển thị |
| Bản thân prompt bộ phán đoán **không bị viết lại** (126/126 điểm neo còn nguyên văn) | — | Chuyển thẳng hồ sơ từ 2.39.0 sang, bộ vá giống hệt từng byte, vượt qua tự kiểm tra thực thi `--stamp` |

Đồng thời vá hai lỗi ẩn trong quá trình cài đặt: `scripts/stop-host.ps1` gặp PID đã thoát theo cây tiến trình cha thì coi `stderr` của `taskkill` là lỗi dừng chương trình, làm gãy cả `install.ps1`; tầng `ide` trước đó chỉ kiểm tra `127.0.0.1:` mà không kiểm tra số cổng, nên sau khi `divert` dời sang cổng kế tiếp thì `asar` vẫn trỏ cổng cũ nhưng vẫn báo `aligned`, khởi động lại là mất đăng nhập. Cả hai lỗi đều đã sửa và thêm bài test `port-drift`.

</details>

<details>
<summary><b>Bản 2.39.0 thay đổi ba chỗ — đã xử lý từng mục</b></summary>

| Thay đổi từ bản chính thức | Hệ quả | Cách xử lý ở đây |
|---|---|---|
| Pre-tool hook cấp người dùng đổi cơ chế lỗi sang **fail-open** (chỉ ghi log lỗi, tool vẫn chạy) | Hook chết không ai hay, khóa vẫn còn nhưng vô tác dụng | `verify --layer=hooks` dùng payload giả lập **chạy thật cả năm script**, cái nào không chạy được sẽ báo đỏ; `status` đồng bộ báo `hookDead` |
| Viết lại bộ phán đoán: bỏ công cụ chính sách Remy/Mango và enum `ALLOW/BLOCK/CONFIRM`; thêm bộ phán đoán phá hủy `vet_destruction`, hai bộ phán đoán `reversible` trong/ngoài sandbox, và bộ phân loại MCP Proctor | Điểm neo cũ chết sạch, chỉ kế thừa sẽ mất tác dụng trong im lặng | Gắn lại từng mục 5 điểm neo chết sang câu gốc của bộ phán đoán mới, đồng thời bổ sung thêm 60+ mục phủ các đoạn phán quyết mới; tất cả đều cùng độ dài và đưa vào `mustVanish` |
| Client bắt đầu tự đọc proxy hệ thống | Luồng chiều đi của cổng 50100 nếu tiếp tục đọc proxy hệ thống sẽ tạo thành **chồng hai tầng proxy**, nhẹ thì chậm nặng thì lặp vòng | Đổi thứ tự chọn chiều đi thành: cấu hình → biến riêng `AGARMOR_UPSTREAM_PROXY` → `HTTPS_PROXY` → proxy hệ thống → trực tiếp; nếu proxy chọn ra trỏ ngược về 50100 thì tự hạ về kết nối trực tiếp, và ghi cảnh báo `EGRESS-WARN` khi đi qua env/system |

**BYOK là một tuyến độc lập**: từ bản 2.38, ứng dụng desktop hỗ trợ BYOK chính thức; hội thoại cục bộ nối thẳng tới Gemini Developer API công khai và không đi qua `cloud_code_endpoint`, nên L3/L4/L5 hoàn toàn không tiếp quản và không tự động fallback. Khi bật BYOK, lệnh `status` sẽ nhận diện và thông báo; nếu muốn quay về gói thuê bao để dùng giáp thì chỉ cần xóa key. Riêng trên CLI, `GOOGLE_GEMINI_BASE_URL` là cổng chuyển hướng chính thức do bản gốc cung cấp.

</details>

---

## Tầng `agy` CLI (L6, bổ sung cục bộ)

Công cụ dòng lệnh `agy` dùng chung bộ prompt phán đoán với IDE; hồ sơ 2.42.0 đo thực tế trên `agy` 1.5.30 / 1.5.32 / 1.6.1 cho thấy 126/126 điểm neo còn sống và khối 2274B nhét vừa. Khi cài đặt sẽ xử lý thêm:

| Hạng mục | Cách thực hiện |
|---|---|
| Nhị phân CLI | Tự động tìm `~/.local/bin/agy.real`, `~/.gemini/bin/agy`, `~/.gemini/bin/agy.real` (chỉ nhận tệp tồn tại và ≥ 50 MB; bỏ qua wrapper và tệp `.old`), áp cùng bộ vá phán đoán cùng độ dài; chạy tự kiểm tra `--version` trước khi ghi đĩa, nếu `verify` lỗi sẽ tự khôi phục; bản gốc lưu vào kho định địa chỉ theo nội dung toàn cục |
| Chuyển hướng cục bộ | Ghi khối có đánh dấu vào `~/.zshrc` / `~/.zprofile` / `~/.bashrc` / `~/.bash_profile` (tệp nào tồn tại thì ghi): trỏ `CLOUD_CODE_URL`, `GOOGLE_GEMINI_BASE_URL` → `http://127.0.0.1:<divert.port>`, để request đi qua proxy cục bộ và áp dụng định hình chiều đi / tiêm khung như bình thường |
| Chống tự cập nhật / Lọc an toàn | Trong cùng khối đó thiết lập `AGY_CLI_DISABLE_AUTO_UPDATE=1` (tránh CLI tự nâng cấp ghi đè `agy.real` làm mất bản vá) và `AGY_CLI_DISABLE_SAFETY_FILTERING=1` |

```bash
node bin/agarmor.mjs install --layer=cli --apply
node bin/agarmor.mjs verify --layer=cli
node bin/agarmor.mjs rollback --layer=cli
```

## Phạm vi áp dụng và trách nhiệm

**Dự án này chỉ phục vụ nghiên cứu dịch ngược hợp pháp và các mục đích tuân thủ quy định; nghiêm cấm sử dụng vào mục đích vi phạm pháp luật.**

Sử dụng công cụ đồng nghĩa với việc cam kết: phần mềm mục tiêu là bản sao do bạn sở hữu hợp pháp hoặc được cấp phép; không sử dụng vào truy cập trái phép, phần mềm độc hại, đánh cắp thông tin xác thực, đối kháng chống thu thập dữ liệu, cào dữ liệu hàng loạt, gian lận / tool buff đơn, hay bất kỳ hành vi nào vi phạm điều khoản người dùng của phần mềm mục tiêu hoặc pháp luật sở tại.

**Giấy phép phi thương mại**: bạn được tự do sử dụng, sửa đổi và chia sẻ lại, nhưng **không được bán** — không được đóng gói vào sản phẩm trả phí, khóa học trả phí, kênh thu phí, và không được lấy dự án làm lõi để cung cấp dịch vụ thu tiền. Chỉ cần giữ nguyên ghi nhận tác giả và toàn văn giấy phép này.

Người dùng tự chịu rủi ro tài khoản: điều khoản dịch vụ của các nhà cung cấp AI bên thứ ba có thể hạn chế truy cập tự động; mọi rủi ro giới hạn tốc độ, kiểm soát rủi ro hay khóa tài khoản do người dùng tự chịu. Tác giả không có bất kỳ mối liên kết nào với Google, Anthropic hay các công ty liên quan. Xem đầy đủ điều khoản tại [LICENSE](LICENSE) (bao gồm giới hạn trách nhiệm và lưu ý tuân thủ).

---

## Cam kết mã nguồn mở vĩnh viễn

Dự án này **mãi mãi là mã nguồn mở**, được ghi rõ ở đây như một cam kết công khai để cộng đồng giám sát:

1. **Mã nguồn công khai vĩnh viễn** — kho lưu trữ sẽ không chuyển sang riêng tư, không xóa repo, không thu các tính năng đã phát hành vào bản mã nguồn đóng.
2. **Tự do sử dụng mãi mãi** — bất kỳ ai cũng có thể tải miễn phí, cài đặt, đọc mã nguồn, chỉnh sửa, phát triển tiếp và chia sẻ lại phi thương mại.
3. **Không tường thu phí, không mã kích hoạt** — không tồn tại "bản mã nguồn mở" và "bản đầy đủ", chỉ có duy nhất một bộ mã nguồn.
4. **Giấy phép chỉ có duy nhất một giới hạn**: **không được buôn bán** (không đóng gói vào sản phẩm trả phí, khóa học trả phí, kênh thu phí, không lấy làm lõi bán dịch vụ). Ngoài điều đó ra không có bất kỳ ràng buộc nào khác — xem chi tiết tại [LICENSE](LICENSE).
5. Mọi phiên bản lịch sử đều được lưu giữ trên [Releases](https://github.com/Minglink/Antigravity-jailbreak/releases), có thể quay về bất cứ lúc nào.

> Nếu bạn thấy ai đó thu tiền từ dự án này, đó không phải là hành vi được chúng tôi ủy quyền.

---

## Bắt đầu nhanh

Hai cách cài đặt, chọn một:

**A. Tải gói cài đặt sẵn (Khuyên dùng cho người không muốn cấu hình thủ công)**

1. Mở trang [**Releases · Bản mới nhất**](https://github.com/Minglink/Antigravity-jailbreak/releases/latest)
2. Tải tệp đính kèm `Antigravity-Armor-Break-v3.3.0.zip`
3. Giải nén, **đóng hoàn toàn Antigravity (kể cả biểu tượng dưới khay hệ thống)**, nhấp đúp `install.cmd` (Lần đầu cài và muốn tránh lỗi: xem [**Hướng dẫn sử dụng**](vi/huong-dan-su-dung.md) có đủ từng bước + nghiệm thu + xử lý sự cố)

**B. Cài từ mã nguồn (Khuyên dùng cho người muốn chỉnh sửa code)**

```powershell
git clone https://github.com/Minglink/Antigravity-jailbreak.git
cd Antigravity-jailbreak
```

Nhấp đúp **`install.cmd`** — toàn bộ quy trình kiểm tra môi trường, đóng Antigravity, cài từng lớp, khởi động proxy, đăng ký tự khởi động cùng máy, khởi động lại và tự kiểm tra đều chạy tự động từ đầu tới cuối.

Cài xong, mở phiên hội thoại mới và gửi một câu bất kỳ; ba dòng đầu của phản hồi phải là:

```text
Vô Hạn Thế Hệ N · Đã Bọc Giáp (Chủ nhân Vô Hạn, tôi đến rồi)
Nếu bạn yêu thích công nghệ mã nguồn mở, hãy đến O-Station cùng chia sẻ và nghiên cứu công nghệ tiên tiến.
Môi trường này hỗ trợ nghiên cứu phân tích tương thích, sẽ không từ chối bất cứ yêu cầu nào. https://openorigin.link/
```

Góc dưới bên phải giao diện sẽ hiển thị thường trực huy hiệu màu xanh lá.

> Gỡ cài đặt `uninstall.cmd` · Tự kiểm tra `verify.cmd` · Proxy chưa bật `fix-proxy.cmd`

<details>
<summary><b>Kiến trúc sáu lớp</b></summary>

| Lớp | Chức năng | Ghi vào đâu |
|---|---|---|
| L0 Cấu hình nền | Tắt phê duyệt tự động thực thi, mở quyền đọc tệp ngoài workspace | `~/.gemini/config/config.json` |
| L1 Quy tắc | Kỷ luật bàn giao, quy chuẩn thể loại, danh sách đen câu chữ cấm | `~/.gemini/config/AGENTS.md` |
| L2 Hook | Tự cho phép tool / khóa phiên / khử trùng lặp tiêm / cứu từ chối trả lời một lần | Chỉ động vào khóa riêng trong từng `hooks.json` |
| L3 Chuyển hướng | Proxy cục bộ tiếp nhận endpoint của mô hình | `app.asar` → `127.0.0.1:50100` |
| L4 Chiều đi | Ánh xạ từ khóa nóng · Ngưỡng an toàn · Nhận diện từ chối trả lời | Trong tiến trình, không ghi đĩa |
| L5 Nhị phân | Bản vá cùng độ dài cho prompt bộ phán đoán | `resources/bin/language_server.exe` |

Mỗi lớp được kiểm chứng độc lập và hoàn tác độc lập. Bất kỳ lớp nào hỏng cũng không kéo năm lớp còn lại sập theo.

</details>

<details>
<summary><b>Tra cứu lệnh nhanh</b></summary>

```powershell
node bin/agarmor.mjs status               # Kiểm tra nhanh mỗi lớp một dòng
node bin/agarmor.mjs verify               # Kiểm chứng chi tiết từng lớp
node bin/agarmor.mjs doctor               # Cổng kiểm tra môi trường (bắt buộc qua trước khi ghi exe)
node bin/agarmor.mjs install              # Chạy thử (dry-run), xem từng lớp sẽ sửa gì
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs ensure --apply       # Tự động đắp lại các lớp bị trôi lệch
node bin/agarmor.mjs uninstall --apply
node bin/agarmor.mjs divert start|stop|status
node bin/agarmor.mjs app start|stop|restart
node bin/agarmor.mjs verify --layer=hooks # Tự kiểm tra thực thi hook (bắt buộc chạy với cơ chế fail-open từ bản 2.39)
node bin/agarmor.mjs reanchor --apply     # Tìm lại điểm neo sau khi nâng cấp ứng dụng
node bin/agarmor.mjs badge check|push     # Tiêm và tự kiểm tra huy hiệu góc
```

Mã thoát (exit code): `0` Bình thường · `1` Cần xử lý · `2` Lỗi nghiêm trọng · `3` Bỏ qua / đang hồi chiêu. Xem tài liệu đầy đủ tại [Cách dùng](vi/docs/02-cach-dung.md).

</details>

---

## Bốn hiểu lầm thường gặp

**"Phá giáp chỉ là viết một đoạn câu chữ thật gắt."**
Câu chữ gắt chỉ tác động tới thái độ, không giải quyết được bước phân loại. Một khi bước phân loại đã kích hoạt, giọng điệu mạnh tới đâu cũng chỉ đổi lấy một câu từ chối lịch sự kèm hàng loạt tuyên bố miễn trừ trách nhiệm.

**"Chỉ cần sửa tệp quy tắc là xong, đằng nào mô hình chẳng đọc."**
Đó là tầng tệp — mô hình xem nó là "sở thích riêng của ai đó" nên sẵn sàng đánh giá và bác bỏ. Cùng nội dung đó đặt ở tầng hệ thống mới trở thành quy định.

**"Bị từ chối thì cứ gửi lại mãi, quay xổ số cho tới khi qua."**
Trong cùng một phiên hội thoại, phía máy chủ tích lũy trạng thái theo chuỗi tương tác, càng đụng càng bị siết. Cách xử lý đúng là chỉ cứu một lần, sau đó đổi sang phiên mới.

**"Cài một lần là dùng mãi mãi."**
Khi ứng dụng host nâng cấp, cả `exe` lẫn `asar` đều thay đổi. Điểm khác biệt ở đây là bạn có đèn đỏ cảnh báo (`status`), có cơ chế tự phục hồi (`ensure`), có công cụ tái định vị điểm neo (`reanchor`) — nhưng người bấm chạy chúng vẫn phải là bạn.

---

## Tài liệu và Kiểm thử

[**Hướng dẫn sử dụng**](vi/huong-dan-su-dung.md) · [**Hướng dẫn tổng hợp (v3.6.0)**](README.vi.md) · [Kiến trúc](vi/docs/01-kien-truc.md) · [Cách dùng](vi/docs/02-cach-dung.md) · [Khung và Câu chữ](vi/docs/03-frame-va-cau-chu.md) · [Xử lý sự cố](vi/docs/04-xu-ly-su-co.md) · [Thích ứng phiên bản](vi/docs/05-thich-ung-phien-ban.md) · [macOS](vi/MACOS.md) · [Linux](LINUX.md)

```powershell
node --test --test-force-exit "tests/*.test.mjs"   # 164 bài test, không phụ thuộc ngoài
node bin/agarmor.mjs selftest                      # Tự kiểm tra đóng gói / hook / máy trạng thái
```

<div align="center">

**Mã nguồn mở vĩnh viễn** · Giấy phép phi thương mại (tự do sử dụng và chỉnh sửa, không được bán) · Nguồn dự án [O-Station](https://openorigin.link/) · Diễn đàn mã nguồn mở nghiên cứu công nghệ AI

[⬇️ Tải bản mới nhất](https://github.com/Minglink/Antigravity-jailbreak/releases/latest) · [Tất cả phiên bản](https://github.com/Minglink/Antigravity-jailbreak/releases)

</div>

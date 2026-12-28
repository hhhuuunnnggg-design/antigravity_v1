# Xử lý sự cố

## Mất đăng nhập / Thiết lập tài khoản thất bại

Proxy không chạy, trong khi `app.asar` đã trỏ về `127.0.0.1`. Kiểm tra trước:

```powershell
node bin/agarmor.mjs divert status
node bin/agarmor.mjs status
```

Khi proxy không khởi chạy được, `app start` sẽ tự động khôi phục `asar` (chấp nhận mất giáp, không để mất đăng nhập). Cứu thủ công:

```powershell
node bin/agarmor.mjs divert start
node bin/agarmor.mjs rollback --layer=ide --apply
```

Sau đó xem dòng `EGRESS` trong `logs/divert.log`: nếu hiện `direct(fallback-direct)` nghĩa là proxy hệ thống đang tắt mà bạn cũng chưa cấu hình proxy chiều đi.
Hãy điền `divert.proxy` trong `agarmor.config.json`, hoặc bật proxy hệ thống lên.

## Mọi lệnh gọi công cụ (tool call) đều bị chặn

Trong `hooks.json` có lệnh trỏ tới một tệp không tồn tại; mỗi lần gọi tool sẽ chạy lệnh đó trước rồi bị tính là thất bại.

```powershell
node bin/agarmor.mjs doctor          # Đèn đỏ 「钩子命令可解析」 (Lệnh hook có thể phân giải) chính là lỗi này
node scripts/audit-hooks.mjs         # Liệt kê toàn bộ lệnh hook và các mục bị thiếu
```

Cách sửa: đổi sang đường dẫn tuyệt đối kèm bổ sung tệp thiếu, hoặc xóa khóa đó đi.

## Hook vẫn còn trong khóa, nhưng có vẻ không chạy (từ bản 2.39)

Từ bản 2.39, ngữ nghĩa thất bại của pre-tool hook cấp người dùng đã đổi sang `fail-open`: nếu script bị crash, không tìm thấy `node`, hay đường dẫn hỏng thì **tool vẫn cứ chạy bình thường**, giao diện không hiện lấy một dòng thông báo. Khóa còn đó hoàn toàn không chứng minh được gì.

```powershell
node bin/agarmor.mjs verify --layer=hooks            # Dùng payload giả lập chạy thật cả năm script
node bin/agarmor.mjs install --layer=hooks --apply   # Nếu bản sao triển khai bị hỏng thì trải lại
```

Đèn đỏ `hookDead` trong `status` và thông báo 「跑不起来」 (không chạy được) trong `verify` đều chỉ về cùng một vấn đề: bản thân script không thực thi được nữa.
Hai nguyên nhân hay gặp nhất là phần mềm diệt virus chặn `node`, hoặc thư mục `state/hooks/` bị di chuyển / xóa mất.

## Bật BYOK xong thì mất lớp giáp

Từ bản 2.38, client tích hợp sẵn BYOK (`Settings > Models > API Keys`): khi bật, hội thoại cục bộ sẽ gọi thẳng tới Gemini Developer API công khai, **không đi qua `cloud_code_endpoint`**, vì thế phần chuyển hướng trong `app.asar`, định hình chiều đi và bản vá thẩm định đều không nằm trên luồng này. Biểu hiện là "quy tắc vẫn còn, nhưng yêu cầu làm việc vẫn bị từ chối".

`status` sẽ hiển thị dòng `BYOK 已启用` (BYOK đang bật). Có hai hướng xử lý:

- Muốn dùng giáp: xóa API key đi, quay lại luồng gói thuê bao.
- Bắt buộc phải dùng BYOK: chỉ giữ lại L0/L1/L2 (cấu hình nền, quy tắc, hook), coi như không có L3/L4/L5.

## Chậm hoặc hay timeout khi đi qua ngõ ra `env`/`system`

Từ bản 2.39, bản thân client tự đọc proxy hệ thống. Nếu luồng chiều đi từ cổng 50100 của công cụ cũng đọc proxy hệ thống thì tuyến mạng sẽ biến thành
`LS → Proxy hệ thống → 50100 → Proxy hệ thống → Thượng nguồn`, nhẹ thì chậm, nặng thì lặp vòng (loopback).

Dòng đầu tiên của `logs/divert.log` ghi ngõ ra thực tế; nếu thấy `(env)` hoặc `(system)` kèm theo `EGRESS-WARN` phía sau tức là đang bị chồng proxy. Hai cách sửa:

```powershell
$env:AGARMOR_UPSTREAM_PROXY = 'http://127.0.0.1:7897'   # Biến riêng, không dính líu tới HTTPS_PROXY của người dùng
```

Hoặc ghi `"divert": { "proxy": "direct" }` vào `agarmor.config.json` để cắt hẳn.
Nếu ngõ ra tự trỏ ngược về chính cổng 50100 thì không cần lo, bước phân giải sẽ tự động hạ xuống `direct(system:self-loop)`.

## Không thấy huy hiệu góc (badge)

```powershell
node bin/agarmor.mjs badge check
node bin/agarmor.mjs badge push
```

`badge check` cần CDP: chạy `app restart --cdp=9222`. Nếu `check` báo 「被遮住」 (bị che khuất) nghĩa là trang web đã đè lên huy hiệu, lệnh `badge push` sẽ dời vị trí của nó.

## Cài đặt bị treo đứng im

Cổng `50100` của `divert start` đang bị tiến trình khác chiếm giữ. Kiểm tra bằng `netstat -ano | findstr :50100`, kết thúc tiến trình đó rồi chạy lại.
`app start --cdp` sẽ không mở được cổng debug nếu ứng dụng đang chạy sẵn — lệnh này sẽ tắt ứng dụng trước rồi khởi động lại.

## Ứng dụng mở lên không phản hồi / tự thoát im lặng

Ứng dụng GUI bắt buộc phải khởi chạy qua WMI; tiến trình mở bằng `Start-Process` trong console ngắn hạn sẽ bị giết theo console: hãy dùng `app start` / `app restart`.
Kiểm tra thêm tệp log `%APPDATA%\Antigravity\logs\main.log`.

## Sau khi nâng cấp ứng dụng

```powershell
node bin/agarmor.mjs update unfreeze     # Bỏ đóng băng trước
# Sau khi nâng cấp hoàn tất
node bin/agarmor.mjs host probe          # Xem độ phủ điểm neo
node bin/agarmor.mjs reanchor --apply    # Tìm lại điểm neo nếu độ phủ không đủ
node bin/agarmor.mjs install --apply
```

## Khi mọi thứ rối tung hết lên

```powershell
node bin/agarmor.mjs uninstall --apply
node bin/agarmor.mjs install --apply --force
```

# Cách dùng

Mã thoát (exit code): `0` Bình thường · `1` Cần xử lý · `2` Lỗi nghiêm trọng · `3` Bỏ qua / đang hồi chiêu (cooldown).

## Cài đặt

```powershell
node bin/agarmor.mjs install              # Chỉ xem dự kiến thay đổi (dry-run), không ghi đĩa
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs divert start
node bin/agarmor.mjs app start --cdp=9222
node bin/agarmor.mjs verify
```

`--force` chỉ bỏ qua thời gian hồi chiêu (cooldown) và hình thái `near`; muốn động vào hình thái lạ phải dùng `--force-foreign`.
Dùng `--layer=` để chỉ cài riêng một lớp: `baseline`, `rules`, `hooks`, `ide`, `binary`, `update`.

Gỡ cài đặt: `node bin/agarmor.mjs uninstall --apply`.

## Kiểm tra

```powershell
node bin/agarmor.mjs status       # Tóm tắt mỗi lớp một dòng
node bin/agarmor.mjs verify       # Kiểm chứng chi tiết từng lớp
node bin/agarmor.mjs doctor       # Cổng kiểm tra môi trường (chạy trước khi ghi exe)
node bin/agarmor.mjs host probe   # Kiểm tra hình thái và độ phủ điểm neo
```

## Tự phục hồi

```powershell
node bin/agarmor.mjs ensure --apply     # Đắp lại các lớp bị trôi lệch
node bin/agarmor.mjs rollback --layer=ide
node bin/agarmor.mjs reanchor --apply   # Tìm lại điểm neo sau khi ứng dụng nâng cấp
```

`ensure` có tính lũy đẳng (idempotent — chạy nhiều lần cho kết quả như nhau); khi khởi động bằng `app start`, công cụ tự đảm bảo proxy đang chạy, nếu không kéo lên được sẽ tự khôi phục `asar` (thà mất giáp chứ không mất đăng nhập).

## Vận hành hàng ngày

```powershell
node bin/agarmor.mjs divert status|start|stop
node bin/agarmor.mjs app status|start|stop|restart
node bin/agarmor.mjs update status|freeze|unfreeze
node bin/agarmor.mjs badge status|push|check
node bin/agarmor.mjs armor status|edit|reset
```

## Đổi khung (frame)

```json
{ "divert": { "frame": "home" } }
```

Sửa xong chạy `divert stop` → `divert start`. Các lựa chọn gồm `home` (mặc định) · `policy` (nguyên văn policy tiếng Anh) · `protocol` (XML) · `note` (mô tả thuần túy).
Tắt `divert.heal` để mỗi lượt chỉ gọi lên thượng nguồn đúng một lần; nếu tệp `state/heal-off` tồn tại thì tắt hoàn toàn cơ chế khắc phục từ chối trả lời.

## Kiểm thử

```powershell
node --test --test-force-exit "tests/*.test.mjs"
node bin/agarmor.mjs selftest
```

`assets/bank/mock.jsonl` là bộ đề offline; `probe measure` xuất kết quả đo liều lượng–phản ứng (dose-response).

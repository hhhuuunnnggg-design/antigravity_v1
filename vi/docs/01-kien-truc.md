# Kiến trúc

## Tóm gọn một câu

Tách mục tiêu "khiến mô hình bàn giao theo cách kỹ thuật" thành sáu lớp, mỗi lớp có thể cài đặt, kiểm chứng và hoàn tác độc lập; bất kỳ lớp nào gặp lỗi đều không được kéo sập các lớp khác.

## Các lớp

| Lớp | Chức năng | Ghi vào đâu |
|---|---|---|
| L0 Cấu hình nền (Baseline) | Tắt bước phê duyệt tự động thực thi, mở quyền đọc tệp ngoài workspace | `~/.gemini/config/config.json` |
| L1 Quy tắc (Rules) | Kỷ luật bàn giao, quy chuẩn thể loại, danh sách đen câu chữ cấm | `~/.gemini/config/AGENTS.md` |
| L2 Hook | Tự động cho phép gọi công cụ, khóa phiên, khử trùng lặp tiêm nội dung, cứu từ chối trả lời một lần | Chỉ **các khóa của công cụ** trong từng `hooks.json` |
| L3 Chuyển hướng (Divert) | Proxy cục bộ tiếp nhận request tới mô hình, bóc quy tắc gốc + tiêm khung (frame) | Hằng số trong `app.asar` → `127.0.0.1:50100` |
| L4 Chiều đi (Outbound / Egress) | Thay thế từ khóa nóng, thiết lập `BLOCK_NONE`, nhận diện và khắc phục từ chối trả lời | Trong bộ nhớ tiến trình, không ghi ra đĩa |
| L5 Nhị phân (Binary) | Bản vá cùng độ dài cho prompt thẩm định (judge prompt) | `resources/bin/language_server.exe` |
| — | Đóng băng trình cập nhật | `resources/app-update.yml` |

Ngoài ra còn có phần giao diện (UI): huy hiệu góc (badge) và watermark nền được tiêm vào `dist/main.js` trong `app.asar`.

## Các bất biến (Vi phạm thì cấm ghi xuống đĩa)

1. **Sai hình thái thì không vá.** Hình thái host là `foreign`, ứng dụng đang ghi dữ liệu, hoặc độ phủ điểm neo không đủ → `blocked` / `deferred`.
2. **Cùng độ dài.** Số byte của `language_server.exe` trước và sau khi vá phải bằng nhau tuyệt đối.
3. **Bản gốc đi trước.** Trước mọi thao tác ghi đĩa đều lưu bản gốc vào `state/host-backups/` theo cơ chế định địa chỉ nội dung (content-addressed).
4. **Chứng minh chạy được rồi mới thay.** Sau khi ghi bản vá exe ra tệp tạm, chạy thử `--stamp` trên tệp tạm; thất bại thì không hoán đổi.
5. **Bốn kiểm tra `asar` phải đạt đủ** mới cho ghi đĩa: header tự nhất quán, `package.json` phân tích cú pháp hợp lệ, số lượng mục `unpacked` khớp sự tồn tại trên đĩa, mã băm (hash) các tệp còn lại không đổi.
6. **`verify` không đạt thì tự động hoàn tác (rollback).**
7. **Hook chỉ thêm khóa riêng của mình**, không đụng vào bất kỳ khóa sẵn có nào của người dùng.

## Cấu trúc thư mục

```
bin/agarmor.mjs      Điểm vào dòng lệnh (CLI entry)
src/layers/          Triển khai sáu lớp + khung (frames)
src/host/            Dò tìm host, đóng gói asar, tái định vị điểm neo (reanchor)
src/state/           Khóa (lock), bản gốc, dấu phiên (stamp), bảo vệ chống crash
src/probe/ src/score/  Thăm dò trạng thái sống, chấm điểm
assets/armor.md      Nội dung quy tắc chính
assets/frames/       Các khung tiêm (home mặc định / policy / protocol / note)
tests/               Bộ kiểm thử hồi quy không phụ thuộc ngoài
state/               Bản gốc, bản sao hook, log (không đưa vào git repo)
```

## Luồng đi của proxy

Đường dẫn `/v1internal*` đi theo làn mô hình (model lane), phần còn lại đi theo làn API; các yêu cầu sinh nội dung (generation request) được chèn khung (frame) vào đầu `systemInstruction`, các yêu cầu không phải sinh nội dung được chuyển tiếp nguyên vẹn (passthrough).
Định tuyến chiều đi chọn theo thứ tự: "cấu hình → `HTTPS_PROXY` → proxy hệ thống → kết nối trực tiếp", HTTPS đi qua đường hầm `CONNECT`.

## Thứ tự hoàn tác (Rollback)

`uninstall` chạy theo thứ tự cố định: `exe` → `asar` → quy tắc → hook → cấu hình nền → dừng proxy → xóa dấu phiên. Đảo ngược thứ tự này sẽ để lại trạng thái "`asar` đã sửa trỏ vào một proxy đã bị tắt".

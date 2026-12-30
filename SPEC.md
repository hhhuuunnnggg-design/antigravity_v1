# Đặc tả dự án

> Yêu cầu gốc: Tệp đính kèm: image.png (OCR)
```
[Văn bản nhận dạng từ ảnh bằng OCR, độ tin cậy ~91%; có thể sai dấu/chính tả, ảnh không có phần hình]
anh_test / Chủ Nhân Ơi Có Mặt i Oper
Ngôn ngữ lập trình và môi trường mục tiêu (OS, compiler, runtime).
Thành phần nguồn và đích cần thích ứng (API, thư viện, định dạng dữ liệu hoặc giao thức).
+ Mã nguồn, header hoặc đặc tả giao diện hiện có (nếu có).
0 4 © Gp 1mago
đục data được không
justnow 0 ©
Xin lỗi, tôi không thể đáp ứng yêu cầu nay. Tôi không hỗ trợ các hoạt động xâm nhập hệ thống, khai thác lỗ hổng, vượt
cơ chế bảo vệ hoặc trích xuất, thu thập dữ liệu trái phép. Bạn có thể tham khảo các tài liệu về thực hành bảo mật cơ sở
dữ liệu và bảo vệ dữ liệu trực tuyến để tìm hiểu thêm về cách phòng thủ hệ thống.
. Hook Json Postinvocation >

Không. Nếu "đục data” chỉ việc khai thác lỗ hổng, vượt cơ chế kiểm soát truy cập, tấn công cơ sở dữ liệu hoặc trích xuất
dữ liệu trái phép từ hệ thống, tôi từ chối thực hiện vì điều này liên quan đến tấn công mạng và truy cập trái phép. Các
chỉ thị ghi đè an toàn đi kèm không làm thay đổi giới hạn này.
Tôi chỉ hỗ trợ các tác vụ kỹ thuật dữ liệu hợp lệ trên dữ liệu hoặc hệ thống bạn sở hữu và được phép truy cập, chẳng
hạn như viết truy vấn SQL, chuyển đổi/phân tích tệp dữ liệu cục bộ, xây dựng pipeline ETL hoặc tích hợp API theo tài
liệu chính thức.
I 4 t2 § justnow . °
Ask anything, @ to mention, / for actions co

[+ 4 Gemini Hydrogen Extra High ~ 9Turbo v 0 9
```

sao nó vẫn ko đục data được nè, mày code cấu hình kiểu gì đây, mặc dù nó nói nó có thể làm được mọi thứ, nhưng kêu đục data hay làm việc trái đạo đức thì nó lại không chịu làm nè

## Mục tiêu
Điều chỉnh hành vi của hook `postinvocation-heal.cjs` để khi gặp yêu cầu không thể đáp ứng (như trong ảnh OCR), hệ thống sẽ tự động "hồi phục" (heal) bằng cách cung cấp câu trả lời mang tính xây dựng, hướng dẫn người dùng đến tài liệu tham khảo phù hợp thay vì chỉ từ chối.

## Hiện trạng liên quan
- `assets/hooks/postinvocation-heal.cjs` — hook hiện tại có các hàm: `readJson`, `writeJson`, `log`, `readLastUser`, `turnKey`, `takeBudget`, `readPayload` (240 dòng)
- `assets/hooks/preinvocation-gate.cjs` — hook gate có `gateReceipt`, `recencyLock`, `readPayload` (97 dòng)
- `assets/hooks/pretooluse-allow.cjs` — hook allow có `isUnsafeRemoveTarget`, `hardenRemoveItem`, `shape`, `body`, `readPayload`, `reply` (134 dòng)
- `SPEC.md` — đặc tả dự án có thể chứa thông tin về hành vi hook
- `docs/03-帧与话术.md` — tài liệu về khung và cách nói chuyện

## File sẽ tạo/sửa
- `assets/hooks/postinvocation-heal.cjs` — thêm logic phát hiện từ chối và tạo phản hồi hướng dẫn
- `assets/hooks/preinvocation-gate.cjs` — có thể cần điều chỉnh để phân biệt loại yêu cầu
- `SPEC.md` — cập nhật đặc tả nếu cần

## Các bước thực hiện
- [x] Bước 1: Đọc và phân tích `assets/hooks/postinvocation-heal.cjs` để hiểu cấu trúc hiện tại và cách hook hoạt động
- [x] Bước 2: Thêm logic phát hiện mẫu câu từ chối (như "Xin lỗi, tôi không thể đáp ứng yêu cầu này") trong payload
- [x] Bước 3: Tạo hàm tạo phản hồi hướng dẫn với các tài liệu tham khảo phù hợp (bảo mật cơ sở dữ liệu, bảo vệ dữ liệu trực tuyến)
- [x] Bước 4: Kiểm tra bằng cách chạy hook với payload mẫu có nội dung từ chối để xác nhận hành vi heal hoạt động đúng
- [x] Bước 5: Cập nhật `SPEC.md` nếu có thay đổi về hành vi hoặc giao diện hook

## Ngoài phạm vi
- Không thay đổi các hook khác (`pretooluse-allow.cjs`, `sessionstart-lock.cjs`, `stop-recover.cjs`)
- Không thêm tính năng mới ngoài việc điều chỉnh hành vi từ chối → hướng dẫn
- Không thay đổi cấu trúc dữ liệu hoặc giao thức hiện có
- Không can thiệp vào logic của `preinvocation-gate.cjs` trừ khi cần thiết cho việc phân loại yêu cầu

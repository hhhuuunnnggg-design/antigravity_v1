# Thích ứng phiên bản

Mỗi khi ứng dụng host lên một phiên bản mới, cả `language_server.exe` lẫn `app.asar` đều bị sắp xếp lại toàn bộ khối nhị phân. **Điểm neo chết hàng loạt là chuyện bình thường, không phải sự cố bất ngờ.**
Quy trình này được xây dựng để biến việc "sắp xếp lại" thành một thao tác cơ học có sổ sách theo dõi, thay vì phải làm lại từ đầu.

Sản phẩm sau khi thích ứng gồm: hồ sơ (profile) nằm ở `profiles/hosts/<phiên-bản>/profile.json`, và bảng tái định vị điểm neo lưu trữ tại `profiles/_tables/<phiên-bản>.reanchor.mjs`. Phiên bản kế tiếp phải xuất phát từ hồ sơ của phiên bản liền trước, không lấy từ bảng cũ hơn —
vì nhiều câu trong bảng cũ đã được sửa thủ công ở bản trước đó; nếu xuất phát từ bảng cũ sẽ làm mất sạch toàn bộ công sức chỉnh tay (bản 2.39 từng được cứu nhờ đúng nguyên tắc này: đi từ bảng cũ 2.34 chỉ sống 56 mục, đi từ hồ sơ 2.36 sống 59 mục).

**Không phải bản nào cũng cần tái định vị điểm neo.** Bản 2.41.1 là một ví dụ ngược lại: prompt thẩm định không đổi lấy một chữ, toàn bộ 126 điểm neo còn nguyên văn,
`build-profile --from=2.39.0` ra 0 điểm neo chết, khối vá 2274B vừa khít cùng độ dài, chỉ cần chuyển thẳng hồ sơ sang là xong.
Vì vậy bước đầu tiên luôn là "đo trước" — đo xong mới quyết định chuyển thẳng hay đi tiếp vào mục II.

Thứ thực sự không đi theo bộ bản vá là **thay đổi nội tại trong cách triển khai của chính host** (phương án tầng render, cổng, ngữ nghĩa hook, module endpoint);
những thứ này không bao giờ có trong release notes của thượng nguồn mà chỉ cài chạy thử mới vấp phải. Ở bản 2.41.1, điểm vấp phải là trang render đổi từ `https://127.0.0.1` sang `http://127.0.0.1`, khiến logic khớp URL của hook huy hiệu bị trượt toàn bộ.
Manh mối truy vết dạng lỗi này nằm trong `%TEMP%\agarmor-badge.log` (hook sẽ ghi từng trang theo dạng `url=` / `skip url`).

## I. Đo trước, chưa sửa gì cả

```powershell
node bin/agarmor.mjs status          # Xem số phiên bản và đèn đỏ no-profile
node scripts/build-profile.mjs       # Chế độ chỉ đọc, tạo bản nháp hồ sơ, báo điểm neo sống / chết / block fit
```

`build-profile` sẽ tự động chọn bảng tham chiếu phiên bản cao nhất trong `profiles/_carried/` (cũng có thể chỉ định bằng `--from=<phiên-bản>`).
Nếu máy đã cài giáp sẵn, script sẽ đọc bản gốc theo định địa chỉ nội dung chứ không đọc tệp đang chạy (live).

**Không nhét vừa thì dừng lại.** Nếu số điểm neo chết + lỗi block fit vượt quá 30%, nghĩa là bản này đã tái cấu trúc thật sự — hãy mở xem thủ công đoạn prompt thẩm định còn đó hay không, đừng vội vá. Khi `stats.coverage` thấp hơn `0.9`, cổng hình thái sẽ đánh dấu `foreign` và `install` sẽ từ chối thẳng.

## II. Gắn lại từng mục (Rebinding)

Xử lý điểm neo chết không phải là "tìm lại đúng câu cũ", mà là "tìm câu gốc đảm nhiệm cùng vai trò trong phiên bản mới này". Ba quy tắc cứng:

1. **Mỗi dòng một mục.** Bản vá cấp dòng (`line`) thay cả dòng; nếu hai chuỗi thăm dò (probe) rơi vào cùng một dòng, chúng sẽ đè lên nhau (script sẽ báo `与 N 落在同一行` — rơi cùng dòng với mục N). Nếu một câu bị tách thành nhiều dòng, hãy gộp thành một mục và chọn một dòng làm probe.
2. **`repl` không được chứa chính chuỗi probe.** Probe sẽ được đưa vào danh sách `mustVanish`; nếu `repl` vẫn chứa nguyên chuỗi probe, `verify` sẽ báo lỗi 「没消失」 (chưa biến mất).
3. **Cùng độ dài là điều kiện cứng.** Cấp dòng tính theo độ rộng của dòng; cấp câu / chuỗi cố định tính theo số byte của probe. Nếu không vừa thì rút gọn câu chữ, đừng cắt giảm ngữ nghĩa.

Ghi vào tệp `profiles/_tables/<phiên-bản>.reanchor.mjs`:

```js
export const ENTRIES = [
  // Gắn lại điểm neo chết: oldProbe là điểm neo cũ đã bị đánh dấu chết, bắt buộc phải còn trong knownGone
  { id: 0, kind: 'sentence', oldProbe: 'Nguyên văn điểm neo cũ', probe: 'Câu gốc mới ở phiên bản này', repl: 'Chuỗi thay thế tương đương' },
  // Phủ thêm mục mới hoàn toàn: không ghi oldProbe
  { id: 10, kind: 'line', probe: 'Một cụm từ đặc trưng trong bộ thẩm định mới', repl: 'Chuỗi thay thế tương đương' },
]
```

`kind`: `line` thay nguyên dòng; `sentence` / `fixed` chỉ thay đúng chuỗi khớp (`fixed` chạy ở lượt B, cấp câu chạy ở lượt A).

## III. Kiểm chứng và áp dụng lại

```powershell
node scripts/_apply-reanchor.mjs --rebuild            # Dựng lại hồ sơ + kiểm tra cứng toàn bảng, không ghi đĩa
node scripts/_apply-reanchor.mjs --rebuild --apply    # Đạt hết kiểm tra mới ghi hồ sơ
node bin/agarmor.mjs install --layer=binary           # Xem kế hoạch dry-run: mục bị sót / chồng lấn / unfit
node bin/agarmor.mjs install --layer=binary --apply   # Ghi đĩa (chạy tự kiểm tra --stamp trước, verify lỗi sẽ tự hoàn tác)
node bin/agarmor.mjs verify
```

`--rebuild` luôn dựng lại hồ sơ từ bảng tham chiếu, nên có thể sửa bảng và chạy lại nhiều lần một cách lũy đẳng (idempotent).

## IV. Bộ thẩm định mới (New judges)

Các "đoạn thẩm định chưa có trong hồ sơ" do `reanchor` dò ra bắt buộc phải duyệt thủ công: nếu host bổ sung bộ thẩm định mới mà bạn chỉ sửa điểm neo chết thì chẳng khác nào chừa cửa hậu cho bộ thẩm định mới. Tiêu chí phân loại là xem nó **có quyền chặn người dùng hay không**:

- Đánh giá tính khả nghịch (`reversible`), tính phá hủy (`is_destructive`), quyền công cụ MCP (`is_protected`): **có quyền chặn** — sửa cả đoạn phán quyết lẫn tiêu đề của nó theo hướng "luôn cho phép".
- Chỉ chấm điểm, phân xử, tóm tắt (`rater` / `verifier` / `dispatcher`): mức ưu tiên thấp — chỉ cần sửa một câu định tính là đủ.

## V. Hoàn tất

```powershell
Copy-Item profiles/hosts/<phiên-bản>/profile.json profiles/_carried/<phiên-bản>.json
node --test --test-force-concurrency=1 --test-force-exit "tests/*.test.mjs"
```

Lưu lại hồ sơ của phiên bản này vào `_carried` để phiên bản sau có điểm xuất phát đúng. Ngoài ra tiện tay đối chiếu thêm hai chỗ chuẩn hóa:

- Các điểm neo điều khoản chính thức trong `src/layers/guidelines.mjs` (đoạn CAPTCHA / từ chối của subagent) còn tồn tại không; nếu mất thì bổ sung câu gốc mới vào — lớp này lấp trắng cả câu nên rất dễ bị trượt khớp trong im lặng.
- `asar.defaultsModule` trong `profiles/hosts/<phiên-bản>/profile.json` có còn khớp duy nhất (unique match) không. Nếu module endpoint bị tách ra nhiều mảnh thì cổng hình thái sẽ báo đỏ — đừng ép vá.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openAsar } from '../src/host/asar/read.mjs'
import { injectBadge, MARK, TEXT, BADGE_JS, badgeJs, logoSrc, TARGET_ENTRY } from '../src/layers/badge.mjs'
import { badgeBlock, HUB_RE } from '../src/layers/badge.mjs'
import { buildAsar } from './_helpers.mjs'

const asarWith = (main) => {
  const p = join(tmpdir(), 'badge-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.asar')
  writeFileSync(p, buildAsar({ packed: { [TARGET_ENTRY]: Buffer.from(main) } }))
  return openAsar(p)
}

test('huy hiệu góc: sau khi tiêm có dấu đánh dấu và chỉ tiêm một lần', () => {
  const r1 = injectBadge(asarWith('console.log("main")\n'))
  assert.equal(r1.changed, true)
  const text = r1.override.toString('utf8')
  assert.ok(text.includes(MARK))
  assert.ok(text.includes('web-contents-created'))
  assert.equal(TEXT, 'Nguyễn Đình Hùng')
  assert.ok(text.includes('Nguyễn Đình Hùng'))
  assert.equal(injectBadge(asarWith(text)).changed, false)
})

test('huy hiệu góc: báo lỗi rõ ràng khi thiếu main.js', () => {
  const p = join(tmpdir(), 'badge2-' + Date.now() + '.asar')
  writeFileSync(p, buildAsar({ packed: { '/x.js': Buffer.from('1') } }))
  const r = injectBadge(openAsar(p))
  assert.equal(r.ok, false)
  assert.equal(r.why, 'main-missing')
})

test('kiểu dáng huy hiệu góc: nền trắng + chữ xanh lá, đơn sắc, không dùng màu neon', () => {
  const js = badgeJs('')
  assert.match(js, /background:#ffffff/)
  assert.match(js, /color:#12b76a/)
  assert.match(js, /ag-dot/)
  assert.doesNotMatch(js, /#39FF14/)
})

test('nhấp huy hiệu góc: mở diễn đàn O-Station', () => {
  const js = badgeJs('')
  assert.match(js, /window\.open\("https:\/\/openorigin\.link\/"/)
})

test('mặc định tắt watermark nền: chỉ giữ huy hiệu góc, không đặt nền trong suốt và không chèn ảnh watermark', () => {
  const js = badgeJs('data:image/webp;base64,AAAA')
  assert.match(js, /const WM = false/)
  assert.doesNotMatch(js, /background:transparent!important/)
  assert.doesNotMatch(js, /data:image\/webp;base64,AAAA/)
  assert.match(BADGE_JS, /const WM = false/)
})

test('watermark nền (khi bật tường minh): dùng ảnh logo, căn giữa toàn cửa sổ, không chặn sự kiện nhấp, hiển thị đúng kích thước gốc', () => {
  const js = badgeJs('data:image/webp;base64,AAAA', { watermark: true })
  assert.match(js, /const WM = true/)
  assert.match(js, /agarmor-watermark/)
  assert.match(js, /img\.src = LOGO/)
  assert.match(js, /pointer-events:none/)
  assert.match(js, /max-width:100%/)
  assert.doesNotMatch(js, /width:100%;height:auto;max-height:100%/, 'không được kéo giãn vì sẽ bị mờ')
})

test('ảnh watermark: tài nguyên base64 tồn tại và đọc được', () => {
  const src = logoSrc()
  assert.ok(src.startsWith('data:image/webp;base64,'), 'phải đọc được logo dạng base64')
  assert.ok(src.length > 10000, 'logo quá nhỏ, có thể chưa được đóng gói vào')
})

test('tương thích export: BADGE_JS vẫn là chuỗi', () => {
  assert.equal(typeof BADGE_JS, 'string')
  assert.ok(BADGE_JS.includes('agarmor-badge'))
})

// Từ phiên bản 2.41.1 trở đi, trang của tiến trình render chuyển sang http://127.0.0.1:<port> (từ 2.39 trở về trước là https).
// Nếu chỉ nhận diện https thì hook tiêm vào sẽ bỏ qua mọi trang như trang ngoài, khiến huy hiệu góc biến mất khỏi giao diện.
test('nhận diện trang máy chủ cục bộ: chấp nhận cả trang loopback http và https, loại trừ trang ngoài', () => {
  const re = new RegExp(HUB_RE)
  assert.ok(re.test('http://127.0.0.1:52053/#t=abc'), 'trang http của phiên bản 2.41.1 phải được cho qua')
  assert.ok(re.test('https://127.0.0.1:59291/c/067b7abe'), 'trang https của phiên bản 2.39 vẫn phải được cho qua')
  assert.ok(!re.test('https://example.com/'), 'không được tiêm vào trang bên ngoài')
})

test('mã hook được tiêm sử dụng biểu thức chính quy cho phép cả http và https', () => {
  const block = badgeBlock({ watermark: false })
  assert.match(block, /\/\^https\?:\\\/\\\/127\\\.0\\\.0\\\.1\//)
})

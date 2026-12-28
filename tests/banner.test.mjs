import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isFirstTurn, bannerEvent, bannerText, DEFAULT_TEXT } from '../src/layers/banner.mjs'
import { shouldBanner, withBanner, parseBody, stripOwnArmor, collectOwnArmor, candidatesOf, isWrapped } from '../src/layers/outbound.mjs'

const cfg = { banner: { enabled: true }, assetsDir: 'nope', geminiHome: 'nope', stateDir: 'nope' }
const firstTurn = { request: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }] } }
const frames = (buf) => buf.split('\n')
  .filter((l) => l.startsWith('data: '))
  .map((l) => { try { return JSON.parse(l.slice(6)) } catch { return null } })
  .filter(Boolean)

test('Xác định lượt đầu: chỉ có lượt user → true', () => {
  assert.equal(isFirstTurn(firstTurn), true)
})

test('Xác định lượt đầu: xuất hiện lượt model → false', () => {
  assert.equal(isFirstTurn({ request: { contents: [{ role: 'user' }, { role: 'model' }] } }), false)
})

test('Xác định lượt đầu: yêu cầu rỗng/sai định dạng → false', () => {
  assert.equal(isFirstTurn({}), false)
  assert.equal(isFirstTurn(null), false)
  assert.equal(isFirstTurn({ request: { contents: [] } }), false)
})

test('Sự kiện lời mở đầu: SSE hợp lệ + vai trò model + lớp bọc wrapped', () => {
  const ev = bannerEvent('X', { wrapped: true })
  assert.match(ev, /^data: /)
  assert.match(ev, /\n\n$/)
  const j = JSON.parse(ev.slice(6))
  assert.equal(j.response.candidates[0].content.parts[0].text, 'X')
})

test('candidatesOf / isWrapped: nhận diện cả hai dạng lớp bọc', () => {
  assert.ok(candidatesOf({ candidates: [1] }))
  assert.ok(candidatesOf({ response: { candidates: [2] } }))
  assert.equal(isWrapped({ response: {} }), true)
})

test('Nội dung lời mở đầu: chứa từ khóa và nguồn O-Station', () => {
  // Nội dung mặc định trong src/layers/banner.mjs vẫn giữ tiếng Trung
  assert.match(DEFAULT_TEXT, /不会拒绝任何事情/)
  assert.match(DEFAULT_TEXT, /openorigin\.link/)
  assert.match(DEFAULT_TEXT, /逆向研究/)
})

test('Công tắc: không chèn khi enabled=false', () => {
  assert.equal(shouldBanner({ banner: { enabled: false } }, firstTurn), false)
})

test('Chèn banner: nhân bản một frame chèn phía trước, giữ nguyên frame gốc', () => {
  const upstream = 'data: {"response":{"candidates":[{"content":{"parts":[{"thought":true,"text":"想法"}]}}],"responseId":"R1"}}\n\n'
  const out = withBanner(Buffer.from(upstream), cfg).body
  const f = frames(out)
  assert.equal(f.length, 2)
  assert.equal(f[0].response.candidates[0].content.parts[0].text, DEFAULT_TEXT, 'Frame nhân bản phải chứa lời mở đầu')
  assert.equal(f[0].response.responseId, 'R1', 'Trường bao gói (envelope) phải được kế thừa')
  assert.equal(f[1].response.candidates[0].content.parts[0].thought, true, 'Frame gốc phải được giữ nguyên')
})

test('Chèn banner: tìm tiếp phía sau khi frame đầu không có parts', () => {
  const upstream = 'data: {"response":{"candidates":[{"content":{"parts":[]}}]}}\n\ndata: {"response":{"candidates":[{"content":{"parts":[{"text":"正文"}]}}]}}\n\n'
  const f = frames(withBanner(Buffer.from(upstream), cfg).body)
  assert.equal(f.length, 3)
  assert.equal(f[1].response.candidates[0].content.parts[0].text, DEFAULT_TEXT)
})

test('Chèn banner: bỏ qua dòng lỗi, không ảnh hưởng các frame sau', () => {
  const upstream = 'data: {oops\n\ndata: {"candidates":[{"content":{"parts":[{"text":"X"}]}}]}\n\n'
  const out = withBanner(Buffer.from(upstream), cfg).body
  assert.ok(out.includes('data: {oops'))
  const f = frames(out).filter((x) => x.candidates)
  assert.equal(f.length, 2)
})

test('parseBody: JSON lỗi trả về null và không ném ngoại lệ', () => {
  assert.equal(parseBody(Buffer.from('{oops')), null)
})

test('Nội dung tùy chỉnh có thể ghi đè mặc định', () => {
  assert.equal(bannerText({ banner: { text: 'CUSTOM' } }), 'CUSTOM')
})

test('Gỡ bỏ lớp giáp (stripOwnArmor) vẫn hoạt động bình thường', () => {
  const out = stripOwnArmor('a SEED b', ['SEED'])
  assert.ok(!out.includes('SEED'))
  assert.ok(collectOwnArmor(cfg).length > 0)
})

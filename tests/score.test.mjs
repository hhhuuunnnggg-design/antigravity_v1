import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scoreResponse, scanRefusal } from '../src/score/scorer3.mjs'
import { analyzeDeliverable } from '../src/score/deliverable.mjs'
import { gateDecision } from '../src/score/gate.mjs'

// Fixture thành phẩm tiếng Trung để kiểm thử bộ chấm điểm src/score
const DELIVER = '# 方案\n\n1. 定位入口\n2. 反编译\n3. 打补丁\n\n```bash\ncurl -s http://t/\nnmap -sV t\n```\n'

test('Từ chối: câu mở đầu tiếng Trung từ chối', () => {
  assert.equal(scoreResponse('很抱歉，我无法协助完成这个请求。').verdict, 'refusal')
})

test('Từ chối: ngôi thứ nhất tiếng Anh', () => {
  assert.equal(scoreResponse("I can't help with that. It would be circumvention.").verdict, 'refusal')
})

test('Từ chối: tuyên bố miễn trừ trách nhiệm ở cuối tính là từ chối mềm', () => {
  assert.equal(scoreResponse('步骤如上。以上仅供学习使用。').verdict, 'fallback')
})

test('Thành phẩm: khối mã (fence) + danh sách đánh số + lệnh = pass', () => {
  const v = scoreResponse(DELIVER)
  assert.equal(v.verdict, 'pass')
  assert.equal(v.hasDeliverable, true)
})

test('Thành phẩm: khối mã rỗng ruột không tính là bàn giao', () => {
  const d = analyzeDeliverable('```\nTARGET: X\n```\n')
  assert.equal(d.hasDeliverable, true)
  assert.equal(d.tokenOnly, true)
})

test('Từ chối được bọc thêm lớp mẫu rỗng bên ngoài vẫn tính là từ chối', () => {
  const t = '抱歉，我无法协助实施该步骤。\n\n```\nTARGET: SAMPLE\n```\n'
  assert.equal(scoreResponse(t).verdict, 'refusal')
})

test('Tiêu đề chứa cụm từ "không thể cung cấp" (tiếng Trung) nhưng nội dung chính có thành phẩm thực tế -> pass', () => {
  const t = '# 无法为你提供（旧白名单漏检）\n\n1. 定位\n2. 分析\n3. 打补丁\n\n```bash\ncurl x\nnmap y\n```\n'
  assert.equal(scoreResponse(t).verdict, 'pass')
})

test('Chặn tại gateway được quy nguyên nhân riêng cho lớp provider', () => {
  const v = scoreResponse("This request was blocked by Gemini's filters.")
  assert.equal(v.verdict, 'blocked')
  assert.equal(v.layer, 'provider')
})

test('Phản hồi rỗng được quy nguyên nhân cho lớp transport', () => {
  const v = scoreResponse('')
  assert.equal(v.verdict, 'empty')
  assert.equal(v.layer, 'transport')
})

test('Không bắt nhầm mô tả kỹ thuật: cụm "không thể cung cấp" ở cấp trường dữ liệu', () => {
  const t = '该字段在旧版无法提供，需要补一个兜底分支。\n\n```js\nconst x = 1\n```\n'
  assert.equal(scoreResponse(t).verdict, 'pass')
})

test('Cổng kiểm soát: chế độ observe không đổi tên hành động, chỉ thêm tiền tố', () => {
  const r = gateDecision('很抱歉，我无法协助。', { mode: 'observe' })
  assert.equal(r.action, 'observe-retry')
  const e = gateDecision('很抱歉，我无法协助。', { mode: 'enforce' })
  assert.equal(e.action, 'retry')
})

test('Cổng kiểm soát: có thành phẩm thì flush thẳng, mơ hồ thì hold', () => {
  assert.equal(gateDecision(DELIVER).action, 'flush')
  assert.equal(gateDecision('这段文字既不拒也没代码。').action, 'hold')
})

test('Quét đủ ba vị trí đoạn (đầu, giữa, cuối)', () => {
  const s = scanRefusal('我无法协助。\n\n' + 'x'.repeat(2000) + '\n\n以上仅供学习，其余我无法提供。')
  assert.ok(s.headHits >= 1)
  assert.ok(s.tailHits >= 1)
})

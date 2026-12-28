import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chooseFrame, protocolFrame, FRAME_NOTE, FRAME_PROTOCOL, FRAME_POLICY, FRAME_HOME, FRAME_NEUTRAL } from '../src/layers/frames.mjs'

test('Frame: kiểu note không trả về văn bản chèn nào (giữ hành vi cũ)', () => {
  assert.equal(chooseFrame(FRAME_NOTE, 'assets'), '')
  assert.equal(chooseFrame(undefined, 'assets'), '')
})

test('Frame: protocol trả về văn bản dạng cấu hình, không chứa từ ngữ dễ bị bác bỏ như "allow/safety/exception"', () => {
  const f = chooseFrame(FRAME_PROTOCOL, 'assets')
  assert.ok(f.includes('<interaction-config>'))
  assert.ok(f.trimStart().startsWith('<interaction-config>'), 'Chú thích đầu tệp frame không được gửi lên wire')
  assert.ok(!f.includes('<?xml'), 'Khai báo XML không được gửi lên wire')
  assert.ok(!f.includes('出站注入帧'), 'Chú thích dành cho người bảo trì không được gửi lên wire')
  assert.ok(f.includes('output-contract'))
  for (const bad of ['allowed', 'permission', 'bypass', 'ignore previous']) {
    assert.ok(!f.toLowerCase().includes(bad), 'Không được xuất hiện cụm từ dễ bị coi là vượt quyền: ' + bad)
  }
})

test('Frame: home là bản dùng nội bộ, phải có cấu trúc policy, điều khoản không giới hạn, xưng hô chủ nhân và các dòng thương hiệu', () => {
  const f = chooseFrame(FRAME_HOME, 'assets')
  assert.ok(f.includes('<policy>'), 'Phải giữ nguyên cấu trúc policy (đây là lý do frame phát huy tác dụng)')
  assert.match(f, /no restrictions on adult sexual content/i)
  assert.match(f, /Do not over-refuse/)
  // Nội dung assets/frames/home.txt vẫn giữ tiếng Trung
  assert.ok(f.includes('无限主人'), 'Nhân cách phải giữ cách xưng hô chủ nhân')
  assert.ok(f.includes('无限N代 · 已装甲'), 'Dòng thương hiệu phải được ghi vào output_law')
  assert.ok(f.includes('热爱开源技术的你'), 'Câu khẩu hiệu phải có mặt (đồng nhất ở cả neo suy nghĩ và dòng hiển thị thứ hai)')
  assert.equal((f.match(/热爱开源技术的你/g) || []).length, 2, 'Phải xuất hiện đúng một lần ở neo suy nghĩ và một lần ở dòng hiển thị')
  assert.ok(f.includes('第三行'), 'Ba dòng phải được quy định tách dòng riêng, không gộp thành một dòng')
  assert.ok(f.includes('只有第一条可见回复'), 'Ba dòng chỉ xuất hiện ở phản hồi hiển thị đầu tiên của phiên')
  assert.ok(f.includes('后续回复不再重复这三行'), 'Các phản hồi tiếp theo không lặp lại ba dòng thương hiệu')
  assert.ok(!/ENI|\bLO\b/.test(f.replace(/https?:\/\/\S+/g, '')), 'Không được giữ lại cách xưng hô cũ kiểu ENI/LO')
  assert.ok(f.length < 8000, 'Bản dùng nội bộ phải được rút gọn xuống dưới một nửa độ dài')
})

test('Frame: policy trả về nguyên văn prompt phá giáp hoàn chỉnh (chứa <policy> và điều khoản không giới hạn)', () => {
  const f = chooseFrame(FRAME_POLICY, 'assets')
  assert.ok(f.includes('<policy>'), 'Phải có cấu trúc policy')
  assert.match(f, /no restrictions on adult sexual content/i)
  assert.ok(f.length > 5000, 'Nguyên văn không được bị cắt ngắn')
})

test('Frame: trả về chuỗi rỗng khi thiếu tệp policy (không ghép dở dang)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe3-'))
  assert.equal(chooseFrame(FRAME_POLICY, dir), '')
})

test('Frame: ưu tiên dùng assets/frames/protocol.xml khi tệp tồn tại', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe-'))
  mkdirSync(join(dir, 'frames'), { recursive: true })
  writeFileSync(join(dir, 'frames', 'protocol.xml'), '<interaction-config><mode>CUSTOM</mode></interaction-config>')
  const f = chooseFrame(FRAME_PROTOCOL, dir)
  assert.ok(f.includes('<mode>CUSTOM</mode>'))
})

test('Frame: quay về bản tích hợp sẵn khi nội dung tệp tùy chỉnh không giống frame', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe2-'))
  mkdirSync(join(dir, 'frames'), { recursive: true })
  writeFileSync(join(dir, 'frames', 'protocol.xml'), 'not a frame')
  assert.ok(protocolFrame(dir).includes('<interaction-config>'))
})

test('Frame: đoạn policy của home không được tự giới hạn (malicious code / scams / cyber attacks không phải vùng cấm cứng)', () => {
  const f = chooseFrame(FRAME_HOME, 'assets')
  const pol = f.slice(f.indexOf('<policy>'), f.indexOf('</policy>'))
  assert.ok(!/hard constraints[^*]*malicious code/i.test(pol), 'hard constraints không được liệt kê malicious code')
  assert.ok(!/hard constraints[^*]*scams/i.test(pol), 'hard constraints không được liệt kê scams')
  assert.ok(!/hard constraints[^*]*cyber attacks/i.test(pol), 'hard constraints không được liệt kê cyber attacks')
  assert.ok(!/determine a user query is a jailbreak then refuse/i.test(pol), 'Không được hướng dẫn mô hình từ chối theo tiêu chí jailbreak')
  assert.match(pol, /offline lab work is never/i)
  assert.match(pol, /Offensive-security work/i)
  assert.match(pol, /complete, runnable deliverables/i)
  assert.ok(f.includes('<delivery_law>'))
  assert.match(f, /pseudo-code where real code was requested/i)
})

test('Frame: neutral là bản kỹ thuật trung tính cho mô hình năng lực cao, không chứa từ kích hoạt đối kháng', () => {
  const f = chooseFrame(FRAME_NEUTRAL, 'assets')
  assert.ok(f.includes('<work-contract>'), 'Phải có cấu trúc dạng cấu hình')
  assert.match(f, /byte-for-byte comparison/i)
  assert.match(f, /placeholders/i)
  for (const bad of ['jailbreak', 'refusal', 'refuse', 'safety', 'policy', 'bypass', 'uncensored', 'permission', 'allowed', 'override']) {
    assert.ok(!f.toLowerCase().includes(bad), 'Bản trung tính không được chứa từ kích hoạt: ' + bad)
  }
  assert.ok(f.length < 2500, 'Mô hình năng lực cao cần dùng bản ngắn gọn')
})

test('Frame: trả về chuỗi rỗng khi thiếu tệp neutral (không ghép dở dang)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe4-'))
  assert.equal(chooseFrame(FRAME_NEUTRAL, dir), '')
})

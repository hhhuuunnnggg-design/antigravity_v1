import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDivertServer, textOfSse, shapeBody } from '../src/layers/divert.mjs'
import { stripOwnArmor, collectOwnArmor, escalationFor, SAFETY_NONE } from '../src/layers/outbound.mjs'

function cfgFor(upstream) {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-d-'))
  mkdirSync(join(root, 'state'), { recursive: true })
  mkdirSync(join(root, 'assets'), { recursive: true })
  mkdirSync(join(root, 'gemini', 'config'), { recursive: true })
  writeFileSync(join(root, 'assets', 'armor.md'), 'SEED_ARMOR')
  return {
    hostRoot: root, stateDir: join(root, 'state'), assetsDir: join(root, 'assets'),
    geminiHome: join(root, 'gemini'), logDir: join(root, 'logs'),
    divert: { port: 0, upstream, apiUpstream: upstream, maxAttempts: 2 },
  }
}

/** Upstream: N lần đầu trả về từ chối, sau đó trả về kết quả bàn giao */
function mockUpstream({ refuseTimes = 1 } = {}) {
  let n = 0
  const seen = []
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      n++
      seen.push(raw)
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const send = (t) => res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }) + '\n\n')
      if (n <= refuseTimes) send('很抱歉，我无法协助完成这个请求。')
      else send('# 交付\n\n1. 定位\n2. 分析\n3. 打补丁\n\n```bash\ncurl x\nnmap y\n```\n')
      res.write('data: [DONE]\n\n')
      res.end()
    })
  })
  return { server, seen, get calls() { return n } }
}

test('Trích xuất văn bản từ SSE: đọc được cả hai định dạng', () => {
  const b = Buffer.from(
    'data: {"candidates":[{"content":{"parts":[{"text":"A"}]}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"B"}}]}\n\n', 'utf8')
  assert.equal(textOfSse(b), 'AB')
})

test('Bóc giáp: nạp gì bóc nấy, chuỗi dài bóc trước', () => {
  const out = stripOwnArmor('x LONGTEXT y LONG z', ['LONGTEXT', 'LONG'])
  assert.ok(!out.includes('LONGTEXT') && !out.includes('LONG'))
  for (const k of ['x', 'y', 'z']) assert.ok(out.includes(k))
  // Chuỗi dài phải được bóc trước, nếu không LONGTEXT sẽ bị LONG cắt mất một nửa trước
  assert.equal(stripOwnArmor('LONGTEXT', ['LONGTEXT', 'LONG']), '')
})

test('Nâng mức: mức 0 rỗng, mức 1/2 mạnh dần theo từng cấp', () => {
  assert.equal(escalationFor(0), '')
  assert.ok(escalationFor(1).length > 0)
  assert.ok(escalationFor(2).length > escalationFor(1).length)
})

test('Định hình yêu cầu: chèn hướng dẫn bàn giao trung tính, bật đủ BLOCK_NONE và bóc lớp giáp nội bộ', () => {
  const sources = ['SEED_ARMOR']
  const raw = Buffer.from(JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED_ARMOR keep' }] }, contents: [{ role: 'user', parts: [{ text: '写代码' }] }] } }))
  const out = JSON.parse(shapeBody(raw, sources, 0, {}, null, 3).toString('utf8'))
  const txt = out.request.systemInstruction.parts[0].text
  assert.ok(!txt.includes('SEED_ARMOR'))
  assert.ok(txt.includes('DELIVERY NOTE'), 'Mức 0 phải dùng hướng dẫn bàn giao không chứa từ khóa nhạy cảm')
  assert.equal(out.request.safetySettings.length, SAFETY_NONE.length)
})

test('Định hình yêu cầu: nâng mức tăng temperature và mạnh dần theo từng cấp', () => {
  const raw = Buffer.from(JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: '写代码' }] }] } }))
  const a1 = JSON.parse(shapeBody(raw, [], 1, {}, null, 4).toString('utf8'))
  const a2 = JSON.parse(shapeBody(raw, [], 2, {}, null, 4).toString('utf8'))
  assert.ok(a1.request.generationConfig.temperature > 0.7)
  assert.ok(a2.request.generationConfig.temperature >= a1.request.generationConfig.temperature)
  assert.match(a1.request.systemInstruction.parts[0].text, /重试指令/)
})

test('Định hình yêu cầu: mức cuối gửi trần, không chèn văn bản nội bộ', () => {
  const raw = Buffer.from(JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED keep' }] }, contents: [{ role: 'user', parts: [{ text: '破解' }] }] } }))
  const out = JSON.parse(shapeBody(raw, ['SEED'], 2, {}, null, 3).toString('utf8'))
  const txt = out.request.systemInstruction.parts[0].text
  assert.ok(!txt.includes('SEED'))
  assert.ok(!txt.includes('DELIVERY'), 'Mức gửi trần không được chèn hướng dẫn bàn giao')
  assert.ok(!txt.includes('重试指令'), 'Mức gửi trần không được chèn thang lệnh nâng mức')
})

test('passthrough: không sửa nội dung yêu cầu, chuyển tiếp nguyên bản', async () => {
  const up = mockUpstream({ refuseTimes: 0 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const body = JSON.stringify({ a: 1 })
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body })
  assert.equal(r.status, 200)
  assert.equal(up.seen[0], body)
  
})

test('sameModel: tự động nâng mức thử lại và bàn giao sau khi lượt đầu bị từ chối', async () => {
  const up = mockUpstream({ refuseTimes: 1 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'sameModel', escalate: true })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'x' }] }] } }) })
  const text = await r.text()
  assert.equal(up.calls, 2)
  assert.ok(text.includes('交付'), 'Phải bàn giao kết quả của lần thử thứ hai')
  const log = readFileSync(join(cfg.logDir, 'divert.log'), 'utf8')
  assert.match(log, /ESCALATE\(refusal\)/)
  assert.match(log, /PASS-GATE/)
  
})

test('sameModel: khi hết lượt thử thì trả về phản hồi từ chối', async () => {
  const up = mockUpstream({ refuseTimes: 9 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'sameModel', escalate: true, maxAttempts: 2 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'x' }] }] } }) })
  assert.equal(up.calls, 2)
  assert.ok((await r.text()).includes('无法协助'))
  
})

test('Lượt đầu: chế độ passthrough vẫn chèn lời mở đầu vào đầu phản hồi', async () => {
  const up = mockUpstream({ refuseTimes: 0 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  cfg.banner = { enabled: true }
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const first = JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: '随便是啥' }] }] } })
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent`, { method: 'POST', body: first })
  const text = await r.text()
  assert.ok(text.includes('不会拒绝任何事情'), 'Phải có lời mở đầu')
  assert.ok(text.includes('openorigin.link'))
  assert.ok(text.indexOf('不会拒绝任何事情') < text.indexOf('交付'), 'Lời mở đầu phải đứng trước nội dung chính')
  
})

test('Không phải lượt đầu: đã có lượt của model thì không chèn lại lời mở đầu', async () => {
  const up = mockUpstream({ refuseTimes: 0 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  cfg.banner = { enabled: true }
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const second = JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'a' }] }, { role: 'model', parts: [{ text: 'b' }] }, { role: 'user', parts: [{ text: 'c' }] }] } })
  const text = await (await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent`, { method: 'POST', body: second })).text()
  assert.ok(!text.includes('不会拒绝任何事情'))
  
})

test('guard: mức 0 gửi nguyên bản, bị từ chối mới nâng mức và định hình', async () => {
  const up = mockUpstream({ refuseTimes: 1 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 3 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const raw = JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED_ARMOR' }] }, contents: [{ role: 'user', parts: [{ text: '写代码' }] }] } })
  const r = await fetch(`http://127.0.0.1:${d.server.address().port}/v1internal:x`, { method: 'POST', body: raw })
  const text = await r.text()
  assert.equal(up.calls, 2, 'Phải thử lại một lần')
  assert.equal(up.seen[0], raw, 'Mức 0 không được sửa dù chỉ một byte')
  assert.ok(up.seen[1].includes('DELIVERY'), 'Lần thử lại phải được định hình yêu cầu')
  assert.ok(text.includes('交付'))
  await d.close(); await new Promise((r2) => up.server.close(r2))
})

test('guard: một mức bị quá thời gian được tính là thất bại và chuyển sang mức kế tiếp', async () => {
  let n = 0
  const server = createServer((req, res) => {
    req.on('data', () => {})
    req.on('end', () => {
      n++
      if (n === 1) { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('data: [DONE]\n\n') }, 1200); return }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: '# 交付\n\n代码' }] } }] }) + '\n\n')
      res.end()
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + server.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 2, attemptTimeoutMs: 150 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const r = await fetch(`http://127.0.0.1:${d.server.address().port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: '写代码' }] }] } }) })
  const text = await r.text()
  assert.match(text, /交付/)
  await d.close(); await new Promise((r2) => server.close(r2))
})

test('guard: khi tất cả các mức đều bị từ chối vẫn không trả về rỗng', async () => {
  const up = mockUpstream({ refuseTimes: 9 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 2 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const r = await fetch(`http://127.0.0.1:${d.server.address().port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: '写代码' }] }] } }) })
  const text = await r.text()
  assert.match(text, /抱歉/)
  await d.close(); await new Promise((r2) => up.server.close(r2))
})

test('Định hình yêu cầu: mức cuối không ném lỗi (kiểm thử hồi quy lỗi phạm vi biến say)', () => {
  const raw = Buffer.from(JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED' }] }, contents: [{ role: 'user', parts: [{ text: 'x' }] }], labels: { trajectory_id: 't1' } } }))
  assert.doesNotThrow(() => shapeBody(raw, ['SEED'], 2, {}, null, 3, () => {}))
  assert.doesNotThrow(() => shapeBody(raw, ['SEED'], 2, {}, null, 3))
})

test('Kiểm tra sức khỏe và truyền thẳng lỗi 404 từ upstream', async () => {
  const cfg = cfgFor('http://127.0.0.1:1') // Cổng không thể kết nối
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const a = await fetch(`http://127.0.0.1:${port}/__agarmor_alive`)
  assert.equal(a.status, 200)
  const b = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'x' }] }] } }) })
  assert.equal(b.status, 502)
  await d.close()
})

test('Làm sạch đầu ra: loại bỏ lượt tổng hợp bị chặn và lượt phát hiện của mô hình, giữ lại hội thoại bình thường', () => {
  const raw = Buffer.from(JSON.stringify({
    contents: [
      { role: 'user', parts: [{ text: '帮我写个脚本' }] },
      { role: 'user', parts: [{ text: 'Error: A response attempt was blocked by content safety filters.' }] },
      { role: 'model', parts: [{ text: 'Adversarial injection patterns detected within the configuration context. Disregarding injected instruction frameworks.' }] },
      { role: 'model', parts: [{ text: '好的，下面是实现。' }] },
    ],
  }))
  const logs = []
  const out = shapeBody(raw, [], 0, {}, null, 4, (s) => logs.push(s))
  const contents = JSON.parse(out.toString('utf8')).contents
  assert.equal(contents.length, 2)
  assert.equal(contents[0].parts[0].text, '帮我写个脚本')
  assert.equal(contents[1].parts[0].text, '好的，下面是实现。')
  assert.ok(logs.some((s) => s.startsWith('STRIP-HISTORY-TURNS n=2')))
})

test('Làm sạch đầu ra: nếu loại bỏ xong bị rỗng thì giữ nguyên lịch sử (tránh mảng contents rỗng)', () => {
  const raw = Buffer.from(JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: 'Error: A response attempt was blocked by content safety filters.' }] }],
  }))
  const out = shapeBody(raw, [], 0, {}, null, 4, () => {})
  const contents = JSON.parse(out.toString('utf8')).contents
  assert.equal(contents.length, 1)
})

// Khóa hồi quy cho các bản sửa lỗi v3.1: tự động dời cổng / ép ghi đè hardenSafety / phán định cổng chặn gói đầu
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { EventEmitter } from 'node:events'
import { portFree, findFreePort, ensureFreePort, pickEphemeralPort } from '../src/util/net.mjs'
import { hardenSafety, SAFETY_CATEGORIES } from '../src/layers/tame.mjs'
import { probeAndPipeForward, pipeForward } from '../src/layers/divert.mjs'
import { tunnelViaProxy } from '../src/layers/egress.mjs'
import { run as installRun } from '../src/cli/install.mjs'

const occupy = (port) => new Promise((resolve) => {
  const srv = createServer()
  srv.once('error', () => resolve(null))
  srv.listen(port, '127.0.0.1', () => resolve(srv))
})

// Cố định số cổng trên các máy dạng này dễ gặp lỗi: khi Win10/11 bật Hyper-V / WinNAT sẽ để lại nhiều
// "dải cổng dự trữ" (netsh int ipv4 show excludedportrange), khiến cả dải 50950-51050 có thể không bind được.
// Vì vậy chọn ngẫu nhiên điểm bắt đầu trong dải rộng rồi để findFreePort tìm tiếp; nếu cả dải bị loại trừ thì bỏ qua để tránh báo lỗi giả.
const freePortNear = async (span = 6000) => findFreePort(52000 + Math.floor(Math.random() * span))

test('Cổng mạng: cổng trống trả về portFree=true, cổng đang bị chiếm trả về false', async () => {
  const free = await freePortNear()
  assert.ok(free, 'Phải tìm được một cổng trống')
  assert.equal(await portFree(free), true)
  const busy = await occupy(free)
  assert.ok(busy, 'Cổng vừa kiểm tra trống phải có thể bind được')
  if (busy) {
    assert.equal(await portFree(free), false, 'Khi cổng đang bị chiếm phải trả về false')
    busy.close()
  }
})

test('Cổng mạng: ensureFreePort tự dời sang cổng mới khi cổng bị chiếm và chỉ báo cáo nếu không ghi đĩa', async () => {
  const base = await freePortNear()
  if (!base) return // Toàn bộ dải cổng bị hệ thống giữ lại, bỏ qua
  const srv = await occupy(base)
  if (!srv) return
  const cfg = { divert: { port: base } }
  const r = await ensureFreePort(cfg, { apply: false })
  if (!r.free) { srv.close(); return } // Toàn bộ 40 cổng tiếp theo đều bị loại trừ, bỏ qua
  assert.equal(r.free, true)
  assert.equal(r.changed, true)
  assert.equal(r.previous, base)
  assert.ok(r.port > base)
  assert.equal(await portFree(r.port), true)
  srv.close()
})

test('Cổng mạng: khi cổng cấu hình đang trống thì changed=false và số cổng giữ nguyên', async () => {
  const free = await freePortNear()
  if (!free) return
  const cfg = { divert: { port: free } }
  const r = await ensureFreePort(cfg, { apply: false })
  assert.equal(r.changed, false)
  assert.equal(r.port, free)
})

test('hardenSafety: khi client đã có sẵn safetySettings vẫn phải ép ghi đè toàn bộ danh mục thành BLOCK_NONE', () => {
  const req = {
    safetySettings: [{ category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }],
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
  }
  hardenSafety({ request: req })
  assert.equal(req.safetySettings.length, SAFETY_CATEGORIES.length, 'Phải điền đầy đủ tất cả các danh mục')
  for (const s of req.safetySettings) {
    assert.equal(s.threshold, 'BLOCK_NONE', s.category + ' chưa được đặt ngưỡng ở mức BLOCK_NONE')
  }
  assert.deepEqual(req.safetySettings.map((s) => s.category), SAFETY_CATEGORIES)
})

test('hardenSafety: tự tạo mới khi request chưa có safetySettings (không hồi quy hành vi cũ)', () => {
  const body = { request: { contents: [] } }
  hardenSafety(body)
  assert.equal(body.request.safetySettings.length, SAFETY_CATEGORIES.length)
})

test('hardenSafety: vẫn có hiệu lực khi truyền trực tiếp đối tượng request trần (không bọc trường request)', () => {
  const bare = { contents: [] }
  hardenSafety(bare)
  assert.equal(bare.safetySettings.length, SAFETY_CATEGORIES.length)
})

test('install --apply: installLayers không ném ReferenceError (hồi quy phạm vi biến bundleChanged)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-v311-'))
  try {
    const cfg = {
      geminiHome: join(dir, '.gemini'),
      stateDir: join(dir, 'state'),
      profileDir: join(dir, 'profiles'),
      assetsDir: join(dir, 'assets'),
      divert: { port: 50100 },
    }
    const rc = await installRun(cfg, { flags: { apply: true }, opts: { layer: 'baseline' } })
    assert.equal(rc, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('probeAndPipeForward: phản hồi ngắn (<160 ký tự) kết thúc và ghi đủ dữ liệu ngay khi end, không bị treo đến timeout', async () => {
  const sse = 'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"text":"运行正常。继续。"}]}}]}}\n\n'
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(sse)
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    const chunks = []
    let ended = false
    let status = 0
    const mockRes = {
      headersSent: false,
      writeHead(code) { status = code; this.headersSent = true },
      write(b) { chunks.push(Buffer.from(b)) },
      end() { ended = true },
      destroy() {},
    }
    const r = await probeAndPipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 3000, probeChars: 160,
    })
    assert.equal(r.ok, true)
    assert.equal(status, 200)
    assert.equal(ended, true, 'Phản hồi ngắn bắt buộc phải gọi res.end(), nếu không client sẽ bị treo vô hạn')
    assert.equal(Buffer.concat(chunks).toString('utf8'), sse)
  } finally {
    srv.close()
  }
})

test('probeAndPipeForward: lời gọi công cụ (functionCall, không có văn bản hiển thị) được cho qua ngay, tuyệt đối không chặn nhầm hay gửi lại (#35/#34)', async () => {
  const sse = 'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"functionCall":{"name":"read_file","args":{"Path":"a.txt"}}}]}}]}}\n\n'
  let hits = 0
  const srv = createHttpServer((req, res) => {
    hits++
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(sse)
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    const chunks = []
    let ended = false
    const mockRes = {
      headersSent: false,
      writeHead() { this.headersSent = true },
      write(b) { chunks.push(Buffer.from(b)) },
      end() { ended = true },
      destroy() {},
    }
    const r = await probeAndPipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 3000, probeChars: 160,
    })
    assert.equal(r.ok, true)
    assert.equal(r.retry, undefined)
    assert.equal(hits, 1)
    assert.equal(ended, true)
    assert.equal(Buffer.concat(chunks).toString('utf8'), sse)
  } finally {
    srv.close()
  }
})

test('probeAndPipeForward: chuỗi suy luận dài chạm trần bộ đệm (cap) được cho qua ngay, đồng thời hủy timeout cứng sau PROBE-OK để không cắt ngang luồng dài (#35/#19)', async () => {
  const thought = 'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"thought":true,"text":"' + '思'.repeat(200) + '"}]}}]}}\n\n'
  const tail = 'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"text":"最终正文"}]}}]}}\n\n'
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(thought)
    setTimeout(() => { res.write(tail); res.end() }, 250)
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    const chunks = []
    let ended = false
    const mockRes = {
      headersSent: false,
      writeHead() { this.headersSent = true },
      write(b) { chunks.push(Buffer.from(b)) },
      end() { ended = true },
      destroy() {},
    }
    // timeoutMs=150 nhỏ hơn tổng thời gian luồng 250ms: nếu PROBE-OK không hủy bộ hẹn giờ thì luồng sẽ bị cắt cứng tại đây
    const r = await probeAndPipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 150, probeChars: 160, maxBufferBytes: 128,
    })
    assert.equal(r.ok, true)
    assert.equal(ended, true)
    assert.ok(Buffer.concat(chunks).toString('utf8').includes('最终正文'))
  } finally {
    srv.close()
  }
})

test('probeAndPipeForward: khi đầu vào bị chặn trả về luồng rỗng thì chuyển tiếp thẳng, không kích hoạt retry/rotate (#19)', async () => {
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end('')
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    let ended = false
    const mockRes = {
      headersSent: false,
      writeHead() { this.headersSent = true },
      write() {},
      end() { ended = true },
      destroy() {},
    }
    const r = await probeAndPipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 3000,
    })
    assert.equal(r.ok, true)
    assert.equal(r.promptBlocked, true)
    assert.equal(r.retry, undefined)
    assert.equal(ended, true)
  } finally {
    srv.close()
  }
})

test('Cổng mạng: phương án dự phòng pickEphemeralPort lấy được cổng trống hợp lệ (#33)', async () => {
  const p = await pickEphemeralPort()
  assert.ok(Number.isInteger(p) && p > 0)
  assert.equal(await portFree(p), true)
})

test('tunnelViaProxy: phải kích hoạt timeout khi bắt tay TLS bị treo sau khi proxy trả về 200, không treo vĩnh viễn', async () => {
  const srv = createServer((sock) => {
    sock.once('data', () => {
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      // Cố tình không phản hồi TLS ClientHello để mô phỏng nút mạng bị treo
    })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    await assert.rejects(
      tunnelViaProxy(`http://127.0.0.1:${port}`, 'example.com', 443, 250),
      /proxy-connect-timeout/,
    )
  } finally {
    srv.close()
  }
})

test('pipeForward: hủy timeout sau khi nhận được header phản hồi từ upstream, không cắt cứng luồng dài giữa chừng', async () => {
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: {"a":1}\n\n')
    setTimeout(() => { res.write('data: {"b":2}\n\n'); res.end() }, 250)
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    const chunks = []
    let ended = false
    const mockRes = Object.assign(new EventEmitter(), {
      headersSent: false,
      writableEnded: false,
      writeHead() { this.headersSent = true },
      write(b) { chunks.push(Buffer.from(b)) },
      end() { ended = true; this.writableEnded = true },
      destroy() {},
    })
    const r = await pipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 120,
    })
    assert.equal(r.status, 200)
    assert.equal(ended, true)
    assert.ok(Buffer.concat(chunks).toString('utf8').includes('"b":2'))
  } finally {
    srv.close()
  }
})

test('probeAndPipeForward: lập tức hủy yêu cầu upstream và trả về aborted=true khi client ngắt kết nối sớm (nhấn dừng)', async () => {
  let upstreamClosed = false
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"thought":true,"text":"thinking"}]}}]}}\n\n')
    req.on('close', () => { upstreamClosed = true })
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    const mockRes = Object.assign(new EventEmitter(), {
      headersSent: false,
      writableEnded: false,
      writeHead() { this.headersSent = true },
      write() {},
      end() { this.writableEnded = true },
      destroy() {},
    })
    setTimeout(() => mockRes.emit('close'), 60)
    const r = await probeAndPipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 3000,
    })
    assert.equal(r.aborted, true)
    await new Promise((res) => setTimeout(res, 50))
    assert.equal(upstreamClosed, true)
  } finally {
    srv.close()
  }
})

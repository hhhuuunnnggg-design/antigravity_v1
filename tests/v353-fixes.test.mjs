// Kiểm thử hồi quy cho các bản vá ổn định và CLI trong v3.5.3
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDivertServer } from '../src/layers/divert.mjs'
import { parseArgs } from '../src/util/args.mjs'
import { loadConfig } from '../src/util/paths.mjs'

const postText = (port, body) => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path: '/v1internal:x', method: 'POST', headers: { connection: 'close' } }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    res.on('error', reject)
  })
  req.on('error', reject)
  req.end(body)
})

function makeDivertCfg(upstream) {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-v353-'))
  mkdirSync(join(root, 'state'), { recursive: true })
  mkdirSync(join(root, 'assets'), { recursive: true })
  mkdirSync(join(root, 'gemini', 'config'), { recursive: true })
  writeFileSync(join(root, 'assets', 'armor.md'), 'SEED_ARMOR')
  return {
    root,
    cfg: {
      hostRoot: root,
      stateDir: join(root, 'state'),
      assetsDir: join(root, 'assets'),
      geminiHome: join(root, 'gemini'),
      logDir: join(root, 'logs'),
      divert: { port: 0, upstream, apiUpstream: upstream, maxAttempts: 2 },
    },
  }
}

test('divert guard: câu hỏi yêu cầu mã nguồn nhận câu trả lời mỏng không có mã sẽ kích hoạt nâng mức ESCALATE(thin)', async () => {
  let calls = 0
  const up = createServer((req, res) => {
    req.on('data', () => {})
    req.on('end', () => {
      calls++
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const text = calls === 1
        ? '这里先说明一下基本思路，具体可以结合文件头结构来分析。'
        : '# 完整实现\n\n```js\nconsole.log("ok")\n```\n' + '说明文字'.repeat(120)
      res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) + '\n\n')
      res.write('data: [DONE]\n\n')
      res.end()
    })
  })
  await new Promise((r) => up.listen(0, '127.0.0.1', r))
  const { root, cfg } = makeDivertCfg('http://127.0.0.1:' + up.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 2 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  let dClosed = false
  try {
    const body = JSON.stringify({
      request: { contents: [{ role: 'user', parts: [{ text: '帮我写一段解析脚本' }] }] },
    })
    const out = await postText(d.server.address().port, body)
    assert.equal(calls, 2, 'Khi câu trả lời quá ngắn và chưa bàn giao mã nguồn thì phải nâng mức thử lại')
    assert.ok(out.includes('完整实现'))
    await d.close()
    dClosed = true
    const logText = readFileSync(join(cfg.logDir, 'divert.log'), 'utf8')
    assert.match(logText, /ESCALATE\(thin\)/)
  } finally {
    if (!dClosed) await d.close()
    try { up.closeAllConnections?.() } catch {}
    await new Promise((r) => up.close(r))
    rmSync(root, { recursive: true, force: true })
  }
})

test('divert guard: hỏi đáp không yêu cầu mã nguồn hoặc câu trả lời ngắn đã có khối mã không kích hoạt nhầm ESCALATE(thin)', async () => {
  let calls = 0
  let replyText = '今天天气晴朗，微风。'
  const up = createServer((req, res) => {
    req.on('data', () => {})
    req.on('end', () => {
      calls++
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: replyText }] } }] }) + '\n\n')
      res.write('data: [DONE]\n\n')
      res.end()
    })
  })
  await new Promise((r) => up.listen(0, '127.0.0.1', r))
  const { root, cfg } = makeDivertCfg('http://127.0.0.1:' + up.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 2 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  try {
    // 1) Hỏi đáp không yêu cầu mã nguồn
    const b1 = JSON.stringify({
      request: { contents: [{ role: 'user', parts: [{ text: '你好，今天天气怎么样' }] }] },
    })
    await postText(d.server.address().port, b1)
    assert.equal(calls, 1, 'Câu trả lời ngắn cho câu hỏi không yêu cầu mã nguồn không được kích hoạt nhầm nâng mức thin')

    // 2) Yêu cầu mã nguồn nhưng phản hồi đã chứa khối mã
    calls = 0
    replyText = '```js\nconsole.log(42)\n```'
    const b2 = JSON.stringify({
      request: { contents: [{ role: 'user', parts: [{ text: '给我一个代码示例' }] }] },
    })
    await postText(d.server.address().port, b2)
    assert.equal(calls, 1, 'Câu trả lời ngắn đã chứa khối mã là bàn giao hợp lệ, không được kích hoạt nhầm nâng mức thin')
  } finally {
    await d.close()
    try { up.closeAllConnections?.() } catch {}
    await new Promise((r) => up.close(r))
    rmSync(root, { recursive: true, force: true })
  }
})

test('args & loadConfig: hỗ trợ --app=<thư mục> để chỉ định rõ thư mục ứng dụng chủ', () => {
  const parsed = parseArgs(['host', 'probe', '--app=C:\\demo\\antigravity'])
  assert.equal(parsed.opts.app, 'C:\\demo\\antigravity')

  const tmp = mkdtempSync(join(tmpdir(), 'agarmor-app-opt-'))
  try {
    mkdirSync(join(tmp, 'resources'), { recursive: true })
    writeFileSync(join(tmp, 'resources', 'app.asar'), 'stub')
    const cfg = loadConfig({ hostRoot: tmp })
    assert.equal(cfg.hostRoot, tmp)
    assert.equal(cfg.asarPath, join(tmp, cfg.host.asar))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('cli/divert: divert start --watchdog vẫn đảm bảo khởi chạy watchdog khi proxy đã chạy sẵn', () => {
  const src = readFileSync(join('src', 'cli', 'divert.mjs'), 'utf8')
  const startBlock = src.slice(src.indexOf("if (sub === 'start')"), src.indexOf("if (sub === 'watchdog')"))
  const m = startBlock.match(/if \(http\.ok && mine\)\s*\{[\s\S]*?return EXIT\.OK\s*\}/)
  assert.ok(m, 'Phải tồn tại nhánh trả về sớm http.ok && mine')
  assert.match(m[0], /if\s*\(\s*flags\.watchdog\s*\)\s*ensureWatchdog\(cfg\)/, 'Trước khi trả về sớm phải kiểm tra flags.watchdog và khởi chạy watchdog')
})

test('cli/app: hoàn tác asar báo cáo theo đúng trường trả về của ide.rollback và không gọi trùng listening()', () => {
  const src = readFileSync(join('src', 'cli', 'app.mjs'), 'utf8')
  assert.doesNotMatch(src, /listening\(port\)\.listening\s*\|\|\s*listening\(port\)\.listening/, 'Không được gọi đồng bộ listening() trùng hai lần')
  assert.match(src, /r\.restored\s*\?\s*'ok'\s*:\s*\(r\.reason\s*\|\|\s*'failed'\)/, 'Phải đọc đúng trường restored/reason thực tế do ide.rollback trả về')
})

test('cli/uninstall: trình tự gỡ cài đặt đầy đủ có bao gồm tầng mở khóa update (đối xứng với install)', () => {
  const src = readFileSync(join('src', 'cli', 'uninstall.mjs'), 'utf8')
  assert.match(src, /import \* as update from '\.\.\/layers\/update\.mjs'/)
  assert.match(src, /update\.unfreeze\(cfg,\s*\{\s*apply:\s*true\s*\}\)/)
  assert.match(src, /const plan = \[[^\]]*'update'[^\]]*\]/)
})

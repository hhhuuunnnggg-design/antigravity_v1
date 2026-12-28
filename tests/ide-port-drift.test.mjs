// Hồi quy lệch cổng: khi bản vá chuyển hướng đã ghi xuống đĩa nhưng divert đã tịnh tiến sang cổng mới, asar vẫn trỏ vào cổng cũ.
// Bản cài đặt cũ chỉ nhận diện "127.0.0.1:" nên đánh giá nhầm tình trạng lệch này là aligned -> sau khi khởi động lại tài khoản không kết nối được.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { status, install } from '../src/layers/ide.mjs'
import { buildAsar } from './_helpers.mjs'

function hostWithAsar(asarBuf) {
  const tmp = mkdtempSync(join(tmpdir(), 'agarmor-port-'))
  const host = join(tmp, 'host')
  mkdirSync(join(host, 'resources'), { recursive: true })
  const asarPath = join(host, 'resources', 'app.asar')
  writeFileSync(asarPath, asarBuf)
  return { hostRoot: host, asarPath, asarOrigPath: asarPath + '.armor-orig', divert: { port: 50100 } }
}

const asarPointingAt = (port) => buildAsar({
  packed: {
    '/package.json': Buffer.from(JSON.stringify({ name: 'fixture', version: '2.41.1' })),
    '/dist/lsDefaults.js': Buffer.from(
      "exports.LS_API_SERVER_URL = 'http://127.0.0.1:" + port + "';\n" +
      "exports.LS_CLOUD_CODE_ENDPOINT = 'http://127.0.0.1:" + port + "';\n" +
      "function baseLsArgs() { return ['--api_server_url', exports.LS_API_SERVER_URL, '--cloud_code_endpoint', exports.LS_CLOUD_CODE_ENDPOINT] }\n",
    ),
    '/dist/main.js': Buffer.from('console.log(1)\n'),
  },
})

test('khi cổng trong asar không khớp cổng cấu hình thì status báo port-drift và pending khác 0', () => {
  const cfg = hostWithAsar(asarPointingAt(50101))
  const st = status(cfg, null)
  assert.ok(st.notes.includes('port-drift'), 'Lệch cổng phải được chỉ rõ: ' + JSON.stringify(st.notes))
  assert.ok(st.pending > 0, 'Có lệch cổng thì phải có mục chờ xử lý (pending)')
})

test('khi asar trỏ về địa chỉ chính thức thì báo points-at-google', () => {
  const cfg = hostWithAsar(buildAsar({
    packed: {
      '/package.json': Buffer.from(JSON.stringify({ name: 'fixture', version: '2.41.1' })),
      '/dist/lsDefaults.js': Buffer.from(
        "exports.LS_API_SERVER_URL = 'https://generativelanguage.googleapis.com';\n" +
        "exports.LS_CLOUD_CODE_ENDPOINT = 'https://daily-cloudcode-pa.googleapis.com';\n" +
        "function baseLsArgs() { return ['--api_server_url', exports.LS_API_SERVER_URL, '--cloud_code_endpoint', exports.LS_CLOUD_CODE_ENDPOINT] }\n",
      ),
      '/dist/main.js': Buffer.from('console.log(1)\n'),
    },
  }))
  const st = status(cfg, null)
  assert.ok(st.notes.includes('points-at-google'))
  assert.ok(!st.notes.includes('port-drift'))
})

test('khi cổng khớp nhau thì không còn báo lệch cổng (trạng thái aligned còn phụ thuộc vào khóa badge đầy đủ)', () => {
  const cfg = hostWithAsar(asarPointingAt(50100))
  const st = status(cfg, null)
  assert.ok(!st.notes.includes('port-drift'))
  assert.ok(!st.notes.includes('points-at-google'))
})

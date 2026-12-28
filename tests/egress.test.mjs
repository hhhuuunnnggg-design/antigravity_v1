import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseProxyUrl, resolveEgress, systemProxy, describeEgress, isSelfProxy, egressRisk, DIRECT, PRIVATE_ENV } from '../src/layers/egress.mjs'

test('parseProxyUrl: nhận host:port và URL có giao thức, từ chối socks/PAC', () => {
  assert.deepEqual(parseProxyUrl('127.0.0.1:7897'), { kind: 'http', url: 'http://127.0.0.1:7897' })
  assert.deepEqual(parseProxyUrl('http://127.0.0.1:7890'), { kind: 'http', url: 'http://127.0.0.1:7890' })
  assert.deepEqual(parseProxyUrl('https://proxy.local:8443'), { kind: 'http', url: 'https://proxy.local:8443' })
  assert.equal(parseProxyUrl('socks5://127.0.0.1:7891'), null)
  assert.equal(parseProxyUrl(''), null)
  assert.equal(parseProxyUrl(null), null)
  assert.equal(parseProxyUrl('127.0.0.1'), null, 'Thiếu cổng thì không hợp lệ')
})

test('systemProxy: ProxyEnable=0 (chế độ TUN tắt proxy hệ thống) phải trả về null', () => {
  const run = () => 'HKEY_CURRENT_USER\\...\\Internet Settings\n    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    127.0.0.1:7897\n'
  assert.equal(systemProxy({ run }), null)
})

test('systemProxy: đọc ProxyServer khi ProxyEnable=1', () => {
  const run = () => 'HKEY_CURRENT_USER\\...\\Internet Settings\n    ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:7897\n'
  assert.deepEqual(systemProxy({ run }), { kind: 'http', url: 'http://127.0.0.1:7897' })
})

test('systemProxy: nhận dạng được ProxyServer dạng http=...;https=...', () => {
  const run = () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    http=127.0.0.1:7890;https=127.0.0.1:7891\n'
  assert.deepEqual(systemProxy({ run }), { kind: 'http', url: 'http://127.0.0.1:7891' })
})

test('systemProxy: không ném ngoại lệ khi lệnh reg thất bại', () => {
  const run = () => { throw new Error('no reg') }
  assert.equal(systemProxy({ run }), null)
})

test('Thứ tự ưu tiên resolveEgress: cấu hình > biến riêng > HTTPS_PROXY > proxy hệ thống > kết nối trực tiếp', () => {
  const env = { HTTPS_PROXY: 'http://env:8080' }
  const sys = { run: () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    sys:9090\n' }

  const byCfg = resolveEgress({ divert: { proxy: 'http://cfg:1234' } }, env, sys)
  assert.equal(byCfg.url, 'http://cfg:1234')
  assert.equal(byCfg.why, 'config')

  const byPrivate = resolveEgress({ divert: {} }, { [PRIVATE_ENV]: 'http://priv:7777', HTTPS_PROXY: 'http://env:8080' }, sys)
  assert.equal(byPrivate.url, 'http://priv:7777')
  assert.equal(byPrivate.why, 'private-env', 'Biến môi trường riêng phải ưu tiên hơn HTTPS_PROXY của người dùng')

  const byEnv = resolveEgress({ divert: {} }, env, sys)
  assert.equal(byEnv.url, 'http://env:8080')
  assert.equal(byEnv.why, 'env')

  const bySys = resolveEgress({ divert: {} }, {}, sys)
  assert.equal(bySys.url, 'http://sys:9090')
  assert.equal(bySys.why, 'system')

  const none = resolveEgress({ divert: {} }, {}, { run: () => 'ProxyEnable    REG_DWORD    0x0\n' })
  assert.equal(none.kind, 'direct')
  assert.equal(none.why, 'fallback-direct')
})

test('isSelfProxy: trỏ vào chính cổng 50100 của mình bị coi là tự vòng lặp (loopback)', () => {
  assert.equal(isSelfProxy({ url: 'http://127.0.0.1:50100' }), true)
  assert.equal(isSelfProxy({ url: 'http://localhost:50100' }), true)
  assert.equal(isSelfProxy({ url: 'http://127.0.0.1:7897' }), false)
  assert.equal(isSelfProxy({ url: 'http://example.com:50100' }), false)
  assert.equal(isSelfProxy({ url: '' }), false)
})

test('resolveEgress: hạ xuống kết nối trực tiếp khi proxy trỏ ngược về chính mình để tránh vòng lặp', () => {
  const sys = { run: () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:50100\n' }
  const r = resolveEgress({ divert: {} }, {}, sys)
  assert.equal(r.kind, 'direct')
  assert.equal(r.why, 'system:self-loop')

  const r2 = resolveEgress({ divert: {} }, { HTTPS_PROXY: 'http://127.0.0.1:50100' }, { run: () => '' })
  assert.equal(r2.kind, 'direct')
})

test('egressRisk: cảnh báo nguy cơ chồng proxy khi dùng env/system, không cảnh báo với config/biến riêng', () => {
  // Thông báo cảnh báo từ src/layers/egress.mjs vẫn xuất tiếng Trung
  assert.match(egressRisk({ kind: 'http', url: 'http://sys:1', why: 'system' }), /叠车/)
  assert.match(egressRisk({ kind: 'http', url: 'http://env:1', why: 'env' }), /叠车/)
  assert.equal(egressRisk({ kind: 'http', url: 'http://p:1', why: 'private-env' }), '')
  assert.equal(egressRisk({ kind: 'http', url: 'http://c:1', why: 'config' }), '')
  assert.equal(egressRisk({ ...DIRECT, why: 'fallback-direct' }), '')
})

test('resolveEgress: cấu hình direct tường minh không bị biến môi trường ghi đè', () => {
  const r = resolveEgress({ divert: { proxy: 'direct' } }, { HTTPS_PROXY: 'http://env:8080' }, { run: () => '' })
  assert.deepEqual({ ...r }, { ...DIRECT, why: 'config:direct' })
})

test('describeEgress: định dạng rõ đường đi đầu ra để đọc nhanh trong log', () => {
  assert.equal(describeEgress({ kind: 'direct', url: '', why: 'fallback-direct' }), 'direct(fallback-direct)')
  assert.equal(describeEgress({ kind: 'http', url: 'http://127.0.0.1:7897', why: 'system' }), 'http://127.0.0.1:7897(system)')
})

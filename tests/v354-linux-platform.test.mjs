// Kiểm thử hồi quy v3.5.4: lớp trừu tượng nền tảng Linux, dò đường dẫn host, proxy GNOME/biến môi trường và script cài đặt
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { IS_WIN, IS_MAC, IS_LINUX, IS_POSIX } from '../src/util/platform.mjs'
import { linuxCommonRoots } from '../src/util/hostfind.mjs'
import { parseGnomeProxy, resolveEgress } from '../src/layers/egress.mjs'

test('platform: các hằng số IS_LINUX và IS_POSIX nhất quán với process.platform', () => {
  assert.equal(IS_LINUX, process.platform === 'linux')
  assert.equal(IS_POSIX, !IS_WIN)
  assert.equal([IS_WIN, IS_MAC, IS_LINUX].filter(Boolean).length <= 1, true)
})

test('hostfind: linuxCommonRoots bao gồm các đường dẫn cài đặt desktop và thư mục người dùng phổ biến', () => {
  const roots = linuxCommonRoots('/home/tester')
  assert.ok(roots.includes('/opt/Antigravity'))
  assert.ok(roots.includes('/usr/share/antigravity'))
  assert.ok(roots.some((r) => r.replace(/\\/g, '/').includes('/home/tester/.local/share/antigravity')))
})

test('egress: parseGnomeProxy chỉ trả về HTTP proxy hợp lệ ở chế độ manual', () => {
  assert.deepEqual(parseGnomeProxy("'manual'", "'127.0.0.1'", '7890'), { kind: 'http', url: 'http://127.0.0.1:7890' })
  assert.equal(parseGnomeProxy("'none'", "'127.0.0.1'", '7890'), null)
  assert.equal(parseGnomeProxy("'auto'", "'127.0.0.1'", '7890'), null)
  assert.equal(parseGnomeProxy("'manual'", "''", '0'), null)
})

test('egress: resolveEgress hỗ trợ ALL_PROXY phổ biến trên Linux (chỉ HTTP/HTTPS), từ chối socks để hạ về kết nối trực tiếp', () => {
  const r1 = resolveEgress({ divert: {} }, { ALL_PROXY: 'http://127.0.0.1:7897' }, { run: () => '' })
  assert.equal(r1.kind, 'http')
  assert.equal(r1.url, 'http://127.0.0.1:7897')
  assert.equal(r1.why, 'env')

  const r2 = resolveEgress({ divert: {} }, { ALL_PROXY: 'socks5://127.0.0.1:7891' }, { run: () => '' })
  assert.equal(r2.kind, 'direct')
})

test('linux scripts: .gitattributes khóa *.sh ở định dạng LF, script cài/gỡ bao phủ --cli-only / systemd / nohup', () => {
  const attrs = readFileSync('.gitattributes', 'utf8')
  assert.match(attrs, /^\*\.sh\s+text\s+eol=lf$/m, '.gitattributes phải khóa *.sh ở định dạng LF để tránh bị chuyển sang CRLF khi checkout trên Windows')
  for (const name of ['install-linux.sh', 'uninstall-linux.sh']) {
    const raw = readFileSync(name, 'utf8')
    assert.ok(raw.startsWith('#!/usr/bin/env bash\n'), `${name} phải bắt đầu bằng shebang kết thúc bởi LF`)
    assert.equal(raw.includes('\r'), false, `${name} tuyệt đối không được chứa CRLF (trên Linux sẽ báo lỗi /usr/bin/env: bash\\r: No such file)`)
  }
  const inst = readFileSync('install-linux.sh', 'utf8')
  assert.match(inst, /--cli-only/)
  assert.match(inst, /systemd\/user/)
  assert.match(inst, /nohup/)
  assert.match(inst, /__agarmor_alive/)
})

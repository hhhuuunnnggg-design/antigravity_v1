import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergeDeep, DEFAULTS } from '../src/util/paths.mjs'

test('mergeDeep: hợp nhất sâu đối tượng lồng nhau, thay thế toàn bộ mảng', () => {
  const base = { a: 1, n: { x: 1, y: 2 }, arr: [1, 2] }
  const over = { n: { y: 9, z: 3 }, arr: [7] }
  const out = mergeDeep(base, over)
  assert.equal(out.a, 1)
  assert.deepEqual(out.n, { x: 1, y: 9, z: 3 }, 'Các khóa mặc định không được bị cấu hình người dùng làm mất')
  assert.deepEqual(out.arr, [7], 'Mảng phải được thay thế toàn bộ')
})

test('mergeDeep: trả về nguyên bản base khi over không phải đối tượng', () => {
  assert.deepEqual(mergeDeep({ a: 1 }, null), { a: 1 })
  assert.deepEqual(mergeDeep({ a: 1 }, [1]), { a: 1 })
})

test('Cấu hình: chỉ ghi divert.port vẫn phải giữ lại upstream / apiUpstream', () => {
  // Tái hiện tối giản lỗi mất đăng nhập: hợp nhất nông sẽ ghi đè toàn bộ divert,
  // khiến upstream=undefined và proxy ghép mọi yêu cầu thành undefined/path → Invalid URL → 502.
  const out = mergeDeep(DEFAULTS, { divert: { port: 50999 } })
  assert.equal(out.divert.port, 50999)
  assert.equal(out.divert.upstream, DEFAULTS.divert.upstream)
  assert.equal(out.divert.apiUpstream, DEFAULTS.divert.apiUpstream)
  assert.ok(/^https:\/\//.test(out.divert.upstream))
})

test('Cấu hình: các endpoint trong agarmor.config.json của kho mã phải là URL hợp lệ', () => {
  const raw = JSON.parse(readFileSync('agarmor.config.json', 'utf8'))
  const out = mergeDeep(DEFAULTS, raw)
  for (const key of ['upstream', 'apiUpstream']) {
    assert.ok(/^https?:\/\/[^/]+/.test(String(out.divert[key])), key + ' phải là URL hợp lệ, thực tế: ' + out.divert[key])
    assert.ok(!/undefined/.test(String(out.divert[key])), key + ' không được chứa undefined')
  }
})

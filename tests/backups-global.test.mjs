// Khóa hồi quy bản vá v3.1.1: kho bản gốc có thể tìm lại xuyên thư mục (đổi thư mục kit khi gỡ cài đặt vẫn khôi phục được)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveOriginal, originalKeyFor, getOriginal, listOriginals, globalBackupDir, restoreOriginal } from '../src/state/backups.mjs'

// Dùng thư mục cô lập để tránh kiểm thử ghi bản gốc rác vào kho toàn cục thật (%LOCALAPPDATA%\\agarmor\\host-backups)
const TEST_STORE = mkdtempSync(join(tmpdir(), 'agarmor-store-'))
process.env.AGARMOR_BACKUP_DIR = TEST_STORE

const mkCfg = () => {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-bk-'))
  const backupDir = join(root, 'state', 'host-backups')
  mkdirSync(backupDir, { recursive: true })
  return { root, backupDir }
}

test('kho bản gốc: mặc định trỏ tới thư mục cấp người dùng (trong kiểm thử được cô lập bởi AGARMOR_BACKUP_DIR)', () => {
  // Tiến trình kiểm thử đã được cô lập sang thư mục tạm, ở đây xác minh hợp đồng "ghi đè có hiệu lực"
  assert.ok(process.env.AGARMOR_BACKUP_DIR, 'kiểm thử phải thiết lập AGARMOR_BACKUP_DIR để cô lập')
  assert.equal(globalBackupDir(), process.env.AGARMOR_BACKUP_DIR)
})

test('kho bản gốc: bản gốc lưu từ thư mục A vẫn có thể được thư mục B (cfg khác) tìm thấy và khôi phục', () => {
  const cfgA = mkCfg()
  const cfgB = mkCfg()
  // Kịch bản thực tế: đường dẫn exe giống nhau (trong Program Files), chỉ khác thư mục kit / state
  const hostDir = mkdtempSync(join(tmpdir(), 'agarmor-host-'))
  const exe = join(hostDir, 'language_server.exe')
  const orig = Buffer.from('ORIGINAL-BINARY-CONTENT-' + Date.now())
  writeFileSync(exe, orig)

  // Thư mục A lưu bản gốc khi cài đặt
  saveOriginal(cfgA, exe, orig, { why: 'test' })

  // Thư mục B (kit hoàn toàn mới) phải tìm lại được bản gốc theo cùng đường dẫn
  const key = originalKeyFor(cfgB, exe)
  assert.ok(key, 'thư mục B phải thấy được bản gốc do thư mục A lưu (khớp theo đường dẫn tệp)')
  const got = getOriginal(cfgB, key)
  assert.equal(got.buf.toString(), orig.toString())

  // Mô phỏng gỡ cài đặt từ thư mục B: khôi phục exe đã bọc giáp về bản gốc
  writeFileSync(exe, 'ARMORED-CONTENT')
  const r = restoreOriginal(cfgB, exe)
  assert.ok(r, 'thư mục B phải thực hiện khôi phục được')
  assert.equal(readFileSync(exe).toString(), orig.toString(), 'tệp exe phải đã trở về bản gốc')
})

test('kho bản gốc: listOriginals khử trùng lặp xuyên kho, không đếm trùng', () => {
  const cfg = mkCfg()
  const f = join(cfg.root, 'x.exe')
  const buf = Buffer.from('DEDUPE-' + Date.now())
  writeFileSync(f, buf)
  saveOriginal(cfg, f, buf)
  const list = listOriginals(cfg)
  const keys = list.map((m) => m.key)
  assert.equal(new Set(keys).size, keys.length, 'không được có key trùng lặp')
  assert.ok(keys.length >= 1)
})

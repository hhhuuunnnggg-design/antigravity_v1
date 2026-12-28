// Bốn kiểm tra bắt buộc đối với tệp `app.asar` sau khi đóng gói lại (phải đạt cả 4 mới cho phép ghi đè):
//  1) Header và `dataStart` tự nhất quán (không vượt quá kích thước tệp)
//  2) Đọc lại `/package.json` phân tích được JSON và phiên bản khớp với bản gốc
//  3) Số lượng mục `unpacked` khớp bản gốc và từng tệp đều tồn tại trên đĩa
//  4) Ngoại trừ các module nằm trong `overrides`, toàn bộ tệp đóng gói còn lại có mã băm SHA-256 giống hệt bản gốc
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from '../../util/fs.mjs'
import { openAsar, readEntry } from './read.mjs'

/**
 * Kiểm chứng tệp ASAR vừa đóng gói lại so với bản gốc.
 * @param {object} original - Đối tượng ASAR gốc
 * @param {string} packedPath - Đường dẫn tệp ASAR mới đóng gói
 * @param {{ host?: string|null, hostRoot?: string|null, overrides?: Map, expectVersion?: string|null }} [opts]
 */
export function verifyPacked(original, packedPath, { host = null, hostRoot = null, overrides = new Map(), expectVersion = null } = {}) {
  const root = host || hostRoot
  const reasons = []
  const out = { ok: false, reasons }

  let packed
  try { packed = openAsar(packedPath) } catch (e) { reasons.push('open-failed:' + e.message); return out }
  out.stats = { packed: packed.packed.length, unpacked: packed.unpacked.length }

  // 1) Kiểm tra header tự nhất quán và dataStart không vượt biên
  if (packed.dataStart >= packed.size) reasons.push('dataStart-out-of-range')

  // 2) Kiểm tra /package.json và phiên bản
  const pkgBuf = readEntry(packed, '/package.json')
  let version = null
  if (!pkgBuf) reasons.push('package.json-missing')
  else {
    try { version = JSON.parse(pkgBuf.toString('utf8')).version ?? null } catch { reasons.push('package.json-unparsable') }
  }
  if (expectVersion && version && version !== expectVersion) reasons.push('version-changed:' + version)
  out.version = version

  // 3) Kiểm tra số lượng và sự tồn tại trên đĩa của các mục unpacked
  if (packed.unpacked.length !== original.unpacked.length) {
    reasons.push('unpacked-count:' + packed.unpacked.length + '/' + original.unpacked.length)
  }
  const missingOnDisk = []
  for (const e of packed.unpacked) {
    // macOS dùng Resources/ (chữ R hoa), Windows/Linux dùng resources/ -> kiểm tra cả hai để an toàn trên hệ thống tệp phân biệt hoa/thường
    const cands = root
      ? ['Resources', 'resources'].map((d) => join(root, d, 'app.asar.unpacked', ...e.path.split('/').filter(Boolean)))
      : []
    const p = cands.find((c) => existsSync(c)) || cands[0] || null
    if (!p) { missingOnDisk.push(e.path); continue }
    if (!existsSync(p)) missingOnDisk.push(e.path)
  }
  if (missingOnDisk.length) reasons.push('unpacked-missing-on-disk:' + missingOnDisk.length)
  out.missingOnDisk = missingOnDisk.slice(0, 10)

  // 4) Kiểm tra từng byte các tệp không nằm trong overrides phải giống hệt bản gốc
  let mismatch = 0
  for (const e of original.packed) {
    if (overrides.has(e.path)) continue
    const before = readEntry(original, e.path)
    const after = readEntry(packed, e.path)
    if (!after || !before) { mismatch++; continue }
    if (sha256(before) !== sha256(after)) mismatch++
  }
  if (mismatch) reasons.push('bytes-changed:' + mismatch)
  out.mismatch = mismatch

  // Kiểm tra tổng số mục không bị thừa hoặc thiếu
  if (packed.entries.length !== original.entries.length) {
    reasons.push('entry-count:' + packed.entries.length + '/' + original.entries.length)
  }

  out.ok = reasons.length === 0
  return out
}

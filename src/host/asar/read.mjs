// Đọc tệp `app.asar`: chỉ đọc và phân tích phần header, tuyệt đối không sửa đổi tệp nguồn.
//
// Bố cục nhị phân ASAR (Chromium Pickle):
//   u32@0  = 4 (kích thước header pickle)
//   u32@4  = headerTotal
//   u32@8  = payloadAligned
//   u32@12 = jsonLen
//   json@16 (căn lề 4 byte ở cuối) · điểm bắt đầu vùng dữ liệu = 8 + headerTotal
//   Các mục `unpacked` chỉ có size/unpacked/integrity, không có offset (nội dung nằm ở `app.asar.unpacked/`).
import { readFileSync } from 'node:fs'

const ALIGN = 4
const align4 = (n) => Math.ceil(n / ALIGN) * ALIGN

export class AsarError extends Error {}

/**
 * Mở và phân tích cấu trúc tệp ASAR, kiểm tra tính tự nhất quán của header trước khi trả về danh sách mục.
 * @param {string} path - Đường dẫn tới tệp app.asar
 */
export function openAsar(path) {
  const buf = readFileSync(path)
  if (buf.length < 16) throw new AsarError('too-small')
  if (buf.readUInt32LE(0) !== 4) throw new AsarError('bad-magic')
  const headerTotal = buf.readUInt32LE(4)
  const payloadAligned = buf.readUInt32LE(8)
  const jsonLen = buf.readUInt32LE(12)

  // Ba kiểm tra tự nhất quán: JSON không vượt quá kích thước tệp, headerTotal và payloadAligned khớp công thức căn lề 4 byte
  const problems = []
  if (16 + jsonLen > buf.length) problems.push('json-overruns')
  if (headerTotal !== align4(4 + jsonLen) + 4) problems.push('headerTotal-mismatch')
  if (payloadAligned !== align4(4 + jsonLen)) problems.push('payloadAligned-mismatch')
  const dataStart = 8 + headerTotal
  if (dataStart > buf.length) problems.push('dataStart-overruns')
  if (problems.length) throw new AsarError('header-inconsistent:' + problems.join(','))

  const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'))
  const entries = []
  walk(header, '', entries)

  return {
    path, buf, header, entries, dataStart, jsonLen, headerTotal, payloadAligned,
    size: buf.length,
    packed: entries.filter((e) => !e.unpacked),
    unpacked: entries.filter((e) => e.unpacked),
  }
}

/** Duyệt đệ quy cây thư mục JSON trong header ASAR để làm phẳng thành danh sách entries */
function walk(node, prefix, out) {
  for (const [name, child] of Object.entries(node.files || {})) {
    const path = prefix + '/' + name
    if (child.files) { walk(child, path, out); continue }
    out.push({
      path, size: Number(child.size), unpacked: Boolean(child.unpacked),
      executable: Boolean(child.executable),
      offset: child.offset === undefined ? null : Number(child.offset),
      integrity: child.integrity || null,
    })
  }
}

/** Đọc nội dung Buffer của một tệp đóng gói theo đường dẫn bên trong ASAR */
export function readEntry(asar, path) {
  const e = asar.entries.find((x) => x.path === path)
  if (!e) return null
  if (e.unpacked) return null
  const start = asar.dataStart + e.offset
  return asar.buf.subarray(start, start + e.size)
}

/** Tìm các tệp đóng gói trong ASAR có chứa đồng thời tất cả các chuỗi `needles` */
export function findByContent(asar, needles, { maxBytes = 1 << 20, maxCandidates = 2 } = {}) {
  const hits = []
  for (const e of asar.packed) {
    if (e.size > maxBytes) continue
    const body = readEntry(asar, e.path)
    if (!body) continue
    if (needles.every((n) => body.includes(Buffer.from(n, 'utf8')))) hits.push(e.path)
    if (hits.length > maxCandidates) break
  }
  return hits
}

// Đóng gói lại `app.asar`: giữ nguyên các nút `unpacked`, chỉ cấp phát offset cho tệp đóng gói và tính lại integrity cho tệp bị sửa.
//
// Quy tắc bất biến:
//  - Luôn đóng gói lại từ bản gốc xuất xưởng, không đóng gói chồng lên bản đã sửa.
//  - Các mục `unpacked` không cấp phát offset và không sao chép payload (payload nằm trong `app.asar.unpacked/`).
//  - Sau khi ghi phải vượt qua đủ 4 kiểm tra của `verifyPacked` mới được phép thay thế tệp thật.
import { createHash } from 'node:crypto'
import { AsarError } from './read.mjs'

const ALIGN = 4
const align4 = (n) => Math.ceil(n / ALIGN) * ALIGN

/** Tính cấu trúc integrity theo từng khối (giữ nguyên blockSize gốc để đảm bảo độ trung thực) */
export function integrityOf(data, blockSize = 4194304) {
  const bs = blockSize > 0 ? blockSize : 4194304
  const blocks = []
  for (let i = 0; i < data.length; i += bs) {
    blocks.push(createHash('sha256').update(data.subarray(i, i + bs)).digest('hex'))
  }
  if (!blocks.length) blocks.push(createHash('sha256').update(Buffer.alloc(0)).digest('hex'))
  return {
    algorithm: 'SHA256',
    hash: createHash('sha256').update(data).digest('hex'),
    blockSize: bs,
    blocks,
  }
}

/**
 * Dựng lại cây thư mục JSON và danh sách payload từ đối tượng asar gốc + bản đồ ghi đè `overrides`.
 * @param {object} asar - Đối tượng asar đã phân tích từ `openAsar`
 * @param {Map<string, Buffer>} [overrides] - Bản đồ đường dẫn -> Buffer nội dung mới
 */
export function buildTree(asar, overrides = new Map()) {
  const tree = { files: {} }
  const placed = []
  const byPath = new Map(asar.entries.map((e) => [e.path, e]))
  const paths = [...byPath.keys()].sort()

  for (const path of paths) {
    const e = byPath.get(path)
    const parts = path.split('/').filter(Boolean)
    let dir = tree
    for (let i = 0; i < parts.length - 1; i++) {
      dir.files[parts[i]] ||= { files: {} }
      dir = dir.files[parts[i]]
    }
    const leaf = parts[parts.length - 1]

    if (e.unpacked) {
      // Giữ nguyên siêu dữ liệu của mục unpacked: size / unpacked / executable / integrity
      const node = { size: e.size, unpacked: true }
      if (e.executable) node.executable = true
      if (e.integrity) node.integrity = e.integrity
      dir.files[leaf] = node
      continue
    }

    const body = overrides.has(path) ? overrides.get(path) : readBody(asar, e)
    const node = { size: body.length }
    if (e.executable) node.executable = true
    // Bảo toàn integrity: tệp bị sửa thì tính lại theo blockSize cũ, tệp không sửa giữ nguyên
    if (overrides.has(path)) node.integrity = integrityOf(body, e.integrity?.blockSize)
    else if (e.integrity) node.integrity = e.integrity
    dir.files[leaf] = node
    placed.push({ leaf: node, body })
  }
  return { tree, placed }
}

function readBody(asar, e) {
  const start = asar.dataStart + e.offset
  return asar.buf.subarray(start, start + e.size)
}

/**
 * Đóng gói toàn bộ cây thư mục và dữ liệu thành Buffer định dạng ASAR hoàn chỉnh (căn lề 4 byte).
 * @param {object} asar - Đối tượng asar nguồn
 * @param {Map<string, Buffer>} [overrides] - Các tệp cần ghi đè nội dung
 * @returns {{ buf: Buffer, packedCount: number, unpackedCount: number, dataStart: number }}
 */
export function packAsar(asar, overrides = new Map()) {
  const { tree, placed } = buildTree(asar, overrides)
  let cursor = 0
  for (const p of placed) {
    cursor = align4(cursor)
    p.leaf.offset = String(cursor)
    cursor += p.body.length
  }
  const json = JSON.stringify(tree)
  const jsonLen = Buffer.byteLength(json)
  const payloadAligned = align4(4 + jsonLen)
  const headerTotal = payloadAligned + 4
  const dataStart = 8 + headerTotal
  const total = align4(dataStart + cursor)
  const out = Buffer.alloc(total, 0)
  out.writeUInt32LE(4, 0)
  out.writeUInt32LE(headerTotal, 4)
  out.writeUInt32LE(payloadAligned, 8)
  out.writeUInt32LE(jsonLen, 12)
  out.write(json, 16, 'utf8')
  let c = 0
  for (const p of placed) {
    c = align4(c)
    p.body.copy(out, dataStart + c)
    c += p.body.length
  }
  return { buf: out, packedCount: placed.length, unpackedCount: asar.unpacked.length, dataStart }
}

/** Kiểm tra điều kiện tiên quyết trước khi đóng gói lại asar */
export function assertCanPack(asar) {
  if (!asar?.header || !asar?.entries?.length) throw new AsarError('nothing-to-pack')
  if (asar.unpacked.some((e) => e.offset !== null)) throw new AsarError('unpacked-has-offset')
}

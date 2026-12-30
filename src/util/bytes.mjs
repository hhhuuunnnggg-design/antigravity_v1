// Tiện ích xử lý byte: triển khai duy nhất cho cơ chế vá đồng độ dài (equal-length patching).
//
// Ba quy tắc bất biến:
//  - Mọi chuỗi thay thế phải có độ dài byte <= chuỗi gốc; phần dư được đệm bằng dấu cách (0x20) để giữ nguyên kích thước tệp và cấu trúc PE/Mach-O/ELF.
//  - Điểm neo cấp câu (substring) KHÔNG được chứa ký tự xuống dòng (tránh làm phẳng cấu trúc đoạn); chuỗi có xuống dòng phải đi theo chế độ cấp dòng (line).
//  - Tất cả các chỉnh sửa sau khi sắp xếp không được chồng lấn: đoạn nằm gọn bên trong sẽ bị loại bỏ (dropped), đoạn giao nhau một phần sẽ bị cắt gọn (clipped) và thống kê đầy đủ.

/** Mã ASCII của ký tự khoảng trắng dùng để đệm đồng độ dài */
export const SPACE = 0x20
/** Mã ASCII của ký tự xuống dòng (\n) */
export const NL = 0x0a

/**
 * Tạo Buffer thay thế có độ dài byte bằng đúng chuỗi tìm kiếm (đệm khoảng trắng ở cuối).
 * Trả về null nếu chuỗi thay thế dài hơn chuỗi gốc.
 * @param {string} find - Chuỗi gốc cần thay
 * @param {string} repl - Chuỗi thay thế
 * @returns {Buffer|null}
 */
export function equalLength(find, repl) {
  const f = Buffer.from(find, 'utf8')
  const r = Buffer.from(repl, 'utf8')
  if (r.length > f.length) return null
  return Buffer.concat([r, Buffer.alloc(f.length - r.length, SPACE)])
}

/**
 * Tìm biên [đầu dòng, cuối dòng] bao quanh vị trí byte `at` trong Buffer.
 * @param {Buffer} buf - Buffer nhị phân nguồn
 * @param {number} at - Vị trí byte nằm trong dòng
 * @returns {[number, number]} Cặp chỉ số [start, end]
 */
export function hasControlBytes(buf, from, to) {
  for (let i = from; i < to; i++) {
    const c = buf[i]
    if (c === 0x09 || c === 0x0d) continue
    if (c < 0x20 || c === 0x7f) return true
  }
  return false
}

export function lineBounds(buf, at) {
  let a = at
  while (a > 0 && buf[a - 1] !== NL) a--
  let b = at
  while (b < buf.length && buf[b] !== NL) b++
  return [a, b]
}

/**
 * Đếm số lần xuất hiện (cho phép gối đầu từng byte) của chuỗi `needle` trong Buffer.
 * @param {Buffer} buf - Buffer nguồn
 * @param {string} needle - Chuỗi cần đếm
 * @returns {number}
 */
export function countOccurrences(buf, needle) {
  const b = Buffer.from(needle, 'utf8')
  let i = 0, n = 0
  for (;;) { const k = buf.indexOf(b, i); if (k < 0) break; n++; i = k + 1 }
  return n
}

/**
 * Thu thập danh sách các chỉnh sửa dự kiến (chưa ghi vào Buffer).
 * @param {Buffer} buf - Buffer nhị phân gốc
 * @param {Array<{probe: string, repl: string}>} entries - Danh sách mẫu cần vá
 * @param {{ mode?: 'substring'|'line', maxLine?: number }} [opts] - Chế độ khớp và giới hạn độ dài dòng
 * @returns {{ edits: Array, skipped: number, reasons: string[] }}
 */
export function collectEdits(buf, entries, { mode = 'substring', maxLine = 1400 } = {}) {
  const edits = []
  const reasons = []
  let skipped = 0
  for (const [idx, e] of (entries || []).entries()) {
    const probe = String(e.probe ?? '')
    if (!probe) { skipped++; reasons.push('empty-probe'); continue }
    const repl = String(e.repl ?? '')
    const hasNewline = probe.includes('\n')
    if (mode === 'substring' && hasNewline) {
      // Điểm neo cấp câu chứa ký tự xuống dòng: đệm khoảng trắng sẽ nuốt mất \n, bỏ qua và ghi nhận lý do
      skipped++
      reasons.push('probe-has-newline:' + probe.slice(0, 24))
      continue
    }
    const pbuf = Buffer.from(probe, 'utf8')
    const rbytes = Buffer.byteLength(repl, 'utf8')
    let i = 0
    for (;;) {
      const k = buf.indexOf(pbuf, i)
      if (k < 0) break
      i = k + 1
      if (mode === 'line') {
        const [a, b] = lineBounds(buf, k)
        // Dòng nhị phân (chứa byte điều khiển ngoài tab/xuống dòng): thay đúng đoạn probe,
        // nếu thay cả dòng sẽ nuốt mất descriptor protobuf và làm hỏng tệp thực thi.
        const binaryLine = hasControlBytes(buf, a, b)
        if (b - a > maxLine || binaryLine) {
          // Dòng quá dài / nhị phân: chỉ thay đúng đoạn probe nếu vừa
          if (rbytes > pbuf.length) {
            skipped++
            reasons.push(binaryLine ? 'line-binary' : 'line-too-long')
            continue
          }
          edits.push({ from: k, to: k + pbuf.length, repl, entry: idx })
        } else {
          if (rbytes > b - a) { skipped++; reasons.push('line-fit'); continue }
          edits.push({ from: a, to: b, repl, entry: idx })
        }
      } else {
        if (rbytes > pbuf.length) { skipped++; reasons.push('fit'); continue }
        edits.push({ from: k, to: k + pbuf.length, repl, entry: idx })
      }
    }
  }
  return { edits, skipped, reasons }
}

/**
 * Giải quyết xung đột chồng lấn giữa các vùng chỉnh sửa.
 * - Nếu vùng sau nằm hoàn toàn trong vùng trước: loại bỏ vùng sau (dropped).
 * - Nếu giao nhau một phần: cắt ngắn vùng trước tới điểm bắt đầu của vùng sau (clipped).
 * @param {Array<{from: number, to: number, repl: string}>} edits - Danh sách chỉnh sửa
 * @returns {{ edits: Array, dropped: number, clipped: number }}
 */
export function resolveOverlaps(edits) {
  const sorted = [...edits].sort((a, b) => a.from - b.from || a.to - b.to)
  const out = []
  let dropped = 0
  let clipped = 0
  for (const e of sorted) {
    const prev = out[out.length - 1]
    if (!prev) { out.push({ ...e }); continue }
    if (e.from >= prev.to) { out.push({ ...e }); continue }
    // Có giao nhau
    if (e.to <= prev.to) { dropped++; continue }        // Nằm gọn bên trong vùng trước
    prev.to = e.from                                  // Cắt gọn vùng trước
    clipped++
    if (prev.to - prev.from < 1) { out.pop(); dropped++ }
    out.push({ ...e })
    // Sau khi cắt gọn có thể không đủ chỗ cho repl, bước applyEdits sẽ kiểm tra lại
  }
  return { edits: out, dropped, clipped }
}

/**
 * Áp dụng danh sách chỉnh sửa lên bản sao của Buffer (không làm biến đổi Buffer đầu vào).
 * Các mục không đủ chỗ sẽ được giữ nguyên và đếm vào `unfit`.
 * @param {Buffer} buf - Buffer gốc
 * @param {Array<{from: number, to: number, repl: string}>} edits - Danh sách chỉnh sửa đã giải quyết chồng lấn
 * @returns {{ out: Buffer, applied: number, unfit: number }}
 */
export function applyEdits(buf, edits) {
  const out = Buffer.from(buf)
  let applied = 0
  let unfit = 0
  for (const e of edits) {
    const span = e.to - e.from
    const r = Buffer.from(e.repl, 'utf8')
    if (r.length > span) { unfit++; continue }
    Buffer.concat([r, Buffer.alloc(span - r.length, SPACE)]).copy(out, e.from)
    applied++
  }
  return { out, applied, unfit }
}

/**
 * So sánh hai Buffer cùng độ dài và trả về các khoảng byte khác nhau.
 * @param {Buffer} a - Buffer trước khi sửa
 * @param {Buffer} b - Buffer sau khi sửa
 * @returns {{ sameLength: boolean, ranges: Array<[number, number]>, bytes: number, span: [number, number]|null }}
 */
export function diffRanges(a, b) {
  if (a.length !== b.length) return { sameLength: false, ranges: [], bytes: 0, span: null }
  const ranges = []
  let i = 0
  while (i < a.length) {
    if (a[i] !== b[i]) {
      const s = i
      while (i < a.length && a[i] !== b[i]) i++
      ranges.push([s, i])
    } else i++
  }
  const bytes = ranges.reduce((n, [s, e]) => n + (e - s), 0)
  return { sameLength: true, ranges, bytes, span: ranges.length ? [ranges[0][0], ranges[ranges.length - 1][1]] : null }
}

/**
 * Kiểm tra xem mọi khoảng byte thay đổi có nằm hoàn toàn trong kế hoạch `edits` hay không.
 * @param {{ ranges: Array<[number, number]> }} diff - Kết quả từ diffRanges
 * @param {Array<{from: number, to: number}>} edits - Danh sách vùng dự kiến sửa
 * @returns {Array<[number, number]>} Danh sách các khoảng thay đổi nằm ngoài kế hoạch
 */
export function changesWithin(diff, edits) {
  const outside = []
  for (const [s, e] of diff.ranges) {
    const covered = edits.some((ed) => s >= ed.from && e <= ed.to)
    if (!covered) outside.push([s, e])
  }
  return outside
}

// Quản lý điểm neo (anchors): định vị, kiểm tra khớp, kiểm tra đồng độ dài, lập kế hoạch 3 lượt và giải quyết chồng lấn.
//
// Thứ tự 3 lượt đã được kiểm chứng thực tế, không được gộp chung:
//   Lượt A: Vá nguyên khối (blockReplacement) + vá cấp câu (sentencePatches) — giải quyết chồng lấn nội bộ trước.
//   Lượt B: Vá chuỗi cố định (fixedPatches) — định vị lại trên kết quả sau lượt A.
//   Lượt C: Vá cấp dòng (linePatches) — định vị lại trên kết quả sau A+B vì biên dòng có thể đã thay đổi.
import { applyEdits, collectEdits, countOccurrences, equalLength, resolveOverlaps } from '../util/bytes.mjs'

/** Đếm số lần xuất hiện của một chuỗi điểm neo trong Buffer */
export function anchorStats(buf, probe) {
  const hits = countOccurrences(buf, probe)
  return { probe: String(probe || '').slice(0, 48), hits }
}

/**
 * Kiểm tra khối thay thế lớn (`blockReplacement`) có tìm thấy đủ neo đầu/cuối và đủ chỗ chứa chuỗi thay thế hay không.
 * @param {Buffer} buf - Buffer nhị phân gốc
 * @param {{ startAnchor: string, endAnchor: string, replacement: string }} block
 * @returns {{ ok: boolean, why?: string, span?: number, need?: number, from?: number, to?: number }}
 */
export function blockFit(buf, block) {
  if (!block?.startAnchor || !block?.endAnchor || !block?.replacement) return { ok: false, why: 'block-incomplete' }
  const s = buf.indexOf(Buffer.from(block.startAnchor, 'utf8'))
  const e0 = buf.indexOf(Buffer.from(block.endAnchor, 'utf8'))
  if (s < 0) return { ok: false, why: 'start-anchor-missing' }
  if (e0 < s) return { ok: false, why: 'end-anchor-missing' }
  const end = e0 + Buffer.byteLength(block.endAnchor, 'utf8')
  const span = end - s
  const fit = equalLength(buf.subarray(s, end).toString('utf8'), block.replacement)
  if (!fit) return { ok: false, why: 'too-long', span, need: Buffer.byteLength(block.replacement, 'utf8') }
  return { ok: true, span, from: s, to: end }
}

/**
 * Lập kế hoạch toàn bộ các chỉnh sửa nhị phân theo 3 lượt (chỉ tính toán, chưa ghi đĩa).
 * Trả về danh sách `edits`, báo cáo chi tiết `report` và thống kê độ phủ điểm neo.
 * @param {Buffer} buf - Buffer nhị phân gốc
 * @param {object} profile - Hồ sơ phiên bản host
 */
export function planEdits(buf, profile) {
  const maxLine = profile?.binary?.maxLine ?? 1400
  const report = {
    block: { ok: false, why: 'none' },
    sentences: 0, sentenceSkipped: 0, sentenceReasons: [],
    fixed: 0, fixedSkipped: 0, line: 0, lineSkipped: 0,
    overlapsDropped: 0, overlapsClipped: 0,
    misses: [],
  }
  const totalEntries =
    (profile?.blockReplacement ? 1 : 0) +
    (profile?.sentencePatches?.length || 0) +
    (profile?.fixedPatches?.length || 0) +
    (profile?.linePatches?.length || 0)

  // Lượt A: khối lớn + cấp câu
  const a = []
  if (profile?.blockReplacement) {
    const bf = blockFit(buf, profile.blockReplacement)
    report.block = bf
    if (bf.ok) a.push({ from: bf.from, to: bf.to, repl: profile.blockReplacement.replacement })
  }
  const sentences = collectEdits(buf, profile?.sentencePatches || [], { mode: 'substring' })
  for (const e of sentences.edits) e.entry = 1000 + e.entry
  report.sentences = sentences.edits.length
  report.sentenceSkipped = sentences.skipped
  report.sentenceReasons = sentences.reasons
  for (const p of profile?.sentencePatches || []) {
    if (countOccurrences(buf, p.probe) === 0) report.misses.push('sentence:' + String(p.probe).slice(0, 40))
  }
  a.push(...sentences.edits)
  const ra = resolveOverlaps(a)
  report.overlapsDropped += ra.dropped
  report.overlapsClipped += ra.clipped
  const afterA = applyEdits(buf, ra.edits).out

  // Lượt B: chuỗi cố định trên kết quả sau lượt A
  const b = collectEdits(afterA, profile?.fixedPatches || [], { mode: 'substring' })
  for (const e of b.edits) e.entry = 2000 + e.entry
  report.fixed = b.edits.length
  report.fixedSkipped = b.skipped
  for (const p of profile?.fixedPatches || []) {
    if (countOccurrences(afterA, p.probe) === 0) report.misses.push('fixed:' + String(p.probe).slice(0, 40))
  }
  const rb = resolveOverlaps([...b.edits])
  const afterB = applyEdits(afterA, rb.edits).out

  // Lượt C: cấp dòng trên kết quả sau lượt A + B
  const c = collectEdits(afterB, profile?.linePatches || [], { mode: 'line', maxLine })
  for (const e of c.edits) e.entry = 3000 + e.entry
  report.line = c.edits.length
  report.lineSkipped = c.skipped
  for (const p of profile?.linePatches || []) {
    if (countOccurrences(afterB, p.probe) === 0) report.misses.push('line:' + String(p.probe).slice(0, 40))
  }
  const rc = resolveOverlaps(c.edits)

  const edits = [...ra.edits, ...rb.edits, ...rc.edits]
  const final = applyEdits(buf, edits).out

  // Thống kê kết quả từng mục theo 3 nhóm:
  //   covered  — đã tạo được chỉnh sửa trực tiếp
  //   consumed — chuỗi neo đã bị lượt trước thay thế mất (hành vi bình thường của thiết kế đa lượt)
  //   missed   — chuỗi neo vẫn còn nguyên trong kết quả cuối nhưng không vá được (quá dài / lỗi fit)
  const edited = new Set(edits.map((e) => e.entry).filter((x) => x !== undefined))
  const buckets = { covered: 0, consumed: 0, missed: 0 }
  const missedDetail = []
  const classify = (kind, list, base) => {
    for (const [i, p] of (list || []).entries()) {
      if (edited.has(base + i)) { buckets.covered++; continue }
      if (countOccurrences(final, p.probe) === 0) { buckets.consumed++; continue }
      buckets.missed++
      missedDetail.push(kind + ':' + String(p.probe).slice(0, 44))
    }
  }
  classify('sentence', profile?.sentencePatches, 1000)
  classify('fixed', profile?.fixedPatches, 2000)
  classify('line', profile?.linePatches, 3000)
  if (profile?.blockReplacement) {
    if (report.block.ok) buckets.covered++
    else { buckets.missed++; missedDetail.push('block:' + report.block.why) }
  }
  report.buckets = buckets
  report.misses = missedDetail

  const accomplished = buckets.covered + buckets.consumed
  return { edits, report, total: totalEntries, accomplished, covered: buckets.covered, missed: buckets.missed }
}

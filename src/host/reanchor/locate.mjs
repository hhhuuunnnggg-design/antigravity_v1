// Tái định vị điểm neo · Định vị: ưu tiên tìm bằng tiền tố nguyên văn (giữ dấu câu) để khớp duy nhất; nếu không thấy mới dùng khung đã bỏ dấu câu.
import { windows, skeletonOf, rawWindows } from './normalize.mjs'

export const MAX_HITS = 3

function hitsOf(buf, needle, cap = MAX_HITS) {
  const b = Buffer.from(needle, 'utf8')
  const hits = []
  let i = 0
  for (;;) {
    const k = buf.indexOf(b, i)
    if (k < 0) break
    hits.push(k)
    i = k + 1
    if (hits.length > cap) break
  }
  return hits
}

/**
 * Tìm vị trí byte của điểm neo cũ trong Buffer nhị phân mới.
 * @param {Buffer} buf - Buffer nhị phân mới
 * @param {string} probe - Chuỗi điểm neo cũ
 */
export function locate(buf, probe) {
  const tried = []

  // Vòng 1: tìm theo cửa sổ nguyên văn (dài nhất trước), khớp duy nhất 1 vị trí là đạt
  for (const w of rawWindows(probe)) {
    const hits = hitsOf(buf, w)
    if (hits.length === 1) return { ok: true, at: hits[0], window: w, mode: 'raw' }
    tried.push({ window: w, hits: hits.length, mode: 'raw' })
  }

  // Vòng 2: tìm theo khung đã bỏ dấu câu (dự phòng khi câu bị viết lại nhẹ)
  const sk = skeletonOf(probe)
  if (sk) {
    for (const w of windows(sk)) {
      const hits = hitsOf(buf, w)
      if (hits.length === 1) return { ok: true, at: hits[0], window: w, mode: 'skeleton' }
      tried.push({ window: w, hits: hits.length, mode: 'skeleton' })
    }
  }

  const anyHit = tried.filter((t) => t.hits > 0).sort((a, b) => a.hits - b.hits)[0]
  if (anyHit) {
    const positions = hitsOf(buf, anyHit.window, 8)
    return { ok: false, why: 'ambiguous', hits: anyHit.hits, window: anyHit.window, positions }
  }
  return { ok: false, why: 'skeleton-gone', tried: tried.length }
}

// Tái định vị điểm neo · Chuẩn hóa: tách điểm neo cũ thành "khung ổn định" (loại bỏ dấu câu dễ thay đổi giữa các phiên bản).
// Chiến lược cửa sổ: ưu tiên tiền tố (vì phần đầu câu thẩm định thường cố định, phần đuôi hay bị viết lại).
export const MIN_SKELETON = 40

const PUNCT = /[`*_~"'“”‘’]+/g
const SEP = /[,.;:!?()[\]{}<>|\\/—–-]+/g

/** Tạo chuỗi khung ổn định bằng cách loại bỏ dấu câu và chuẩn hóa khoảng trắng */
export function skeletonOf(probe) {
  const base = String(probe || '').replace(PUNCT, '').replace(SEP, ' ').replace(/\s+/g, ' ').trim()
  return base
}

/** Sinh các cửa sổ tìm kiếm từ khung (tiền tố dài -> ngắn + đoạn giữa dự phòng) */
export function windows(skeleton, { maxLen = 120, minLen = MIN_SKELETON } = {}) {
  const s = String(skeleton || '').trim()
  if (!s) return []
  const out = []
  const cap = Math.min(s.length, maxLen)
  // Tiền tố: giảm dần từ độ dài tối đa về minLen theo bước 8 ký tự
  for (let n = cap; n >= minLen; n -= 8) out.push(s.slice(0, n))
  if (cap >= minLen) out.push(s.slice(0, cap))
  // Đoạn giữa dự phòng khi phần đầu câu bị sửa
  if (s.length > maxLen) {
    const words = s.split(' ')
    for (let i = 2; i + 6 < words.length; i += 4) {
      const mid = words.slice(i, i + 10).join(' ')
      if (mid.length >= minLen && mid.length <= maxLen) out.push(mid)
    }
  }
  return [...new Set(out)].filter((w) => w.length >= minLen || w === s)
}

export { PUNCT, SEP }

/**
 * Sinh các cửa sổ nguyên văn (giữ nguyên dấu câu) theo ranh giới từ, từ dài đến ngắn.
 * Dùng ở vòng tìm kiếm đầu tiên vì văn bản gốc trong nhị phân có chứa dấu câu.
 */
export function rawWindows(probe, { maxLen = 140, minLen = 20 } = {}) {
  const s = String(probe || '').replace(/^\**|\**$/g, '').replace(/\s+/g, ' ').trim()
  if (!s) return []
  const words = s.split(' ')
  const out = []
  // Tất cả tiền tố (dài nhất trước)
  for (let n = words.length; n >= 2; n--) {
    const w = words.slice(0, n).join(' ')
    if (w.length < minLen) break
    out.push(w.slice(0, maxLen))
  }
  // Các đoạn trượt ở giữa (vượt qua phần đầu/cuối bị sửa), ưu tiên đoạn dài
  for (let len = Math.min(words.length, 12); len >= 3; len--) {
    for (let i = 1; i + len <= words.length; i++) {
      const w = words.slice(i, i + len).join(' ')
      if (w.length < minLen) continue
      out.push(w.slice(0, maxLen))
    }
  }
  return [...new Set(out)].slice(0, 160)
}

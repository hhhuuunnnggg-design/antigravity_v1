// Phát hiện chế độ BYOK (Bring Your Own Key - chỉ đọc, tín hiệu thông tin).
//
// Từ Antigravity 2.38.0 trở đi, người dùng có thể tự nhập API Key (Settings > Models > API Keys).
// Khi bật BYOK, hội thoại cục bộ gọi thẳng tới Gemini Developer API công khai và KHÔNG đi qua `cloud_code_endpoint`,
// nghĩa là các lớp L3 (asar divert) / L4 (outbound) / L5 (binary) sẽ không can thiệp vào luồng này.
// Module này chỉ phát hiện và thông báo rõ để người dùng biết, không đánh dấu lỗi đỏ.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const NEEDLE = 'byok'
const MAX_FILE = 4 * 1024 * 1024

function hasToken(file) {
  try {
    if (!existsSync(file) || statSync(file).size > MAX_FILE) return false
    return readFileSync(file).includes(Buffer.from(NEEDLE))
  } catch { return false }
}

/**
 * Quét thư mục dữ liệu người dùng của Antigravity để tìm dấu hiệu cấu hình BYOK.
 * @param {string|null} userDataDir - Đường dẫn thư mục User Data của Antigravity
 * @returns {{ detected: boolean, hits: string[] }}
 */
export function detectByok(userDataDir) {
  const hits = []
  if (!userDataDir) return { detected: false, hits }
  const plain = ['app_storage.json', 'Preferences', 'Local State']
  for (const f of plain) if (hasToken(join(userDataDir, f))) hits.push(f)
  const ldb = join(userDataDir, 'Local Storage', 'leveldb')
  try {
    for (const n of readdirSync(ldb)) {
      if (!/\.(log|ldb)$/.test(n)) continue
      if (hasToken(join(ldb, n))) hits.push('Local Storage/leveldb/' + n)
    }
  } catch { /* Bỏ qua nếu thư mục leveldb không tồn tại */ }
  return { detected: hits.length > 0, hits }
}

/** Trả về ghi chú giải thích tác động khi phát hiện BYOK đang bật */
export function byokNote(r) {
  if (!r?.detected) return ''
  return 'BYOK đang bật: hội thoại cục bộ đi thẳng tới Gemini Developer API công khai, không qua proxy cục bộ (L3/L4/L5 không tiếp quản); nếu muốn dùng qua gói tài khoản hãy xóa API key'
}

// Tiện ích hệ thống tệp: mở rộng dấu ~, tính băm SHA, ghi nguyên tử (atomic write), đọc/ghi JSON và tạo thư mục.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

/** Mở rộng tiền tố `~` thành thư mục home của người dùng hiện tại */
export const expand = (p) => String(p || '').replace(/^~(?=$|[\\/])/, homedir())

/** Tính mã băm SHA-256 dạng hex cho Buffer hoặc chuỗi */
export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

/** Tính mã băm SHA-256 của một tệp trên đĩa */
export const sha256File = (p) => sha256(readFileSync(p))

/** Lấy 16 ký tự đầu của mã băm SHA-256 (dùng làm khóa định danh ngắn) */
export const sha16 = (buf) => sha256(buf).slice(0, 16)

/** Tạo thư mục đệ quy nếu chưa tồn tại và trả về chính đường dẫn đó */
export function ensureDir(p) { mkdirSync(p, { recursive: true }); return p }

let tmpSeq = 0
const tmpPathFor = (p) => join(dirname(p), `.${process.pid}.${Date.now()}.${++tmpSeq}.tmp`)

/**
 * Ghi tệp nguyên tử: ghi ra tệp tạm cùng thư mục rồi rename đè lên đích (tránh lỗi khác phân vùng và tránh tệp bị ghi dở).
 * @param {string} p - Đường dẫn tệp đích
 * @param {string|Buffer} data - Nội dung cần ghi
 * @returns {string} Đường dẫn tệp đích
 */
export function atomicWrite(p, data) {
  ensureDir(dirname(p))
  const tmp = tmpPathFor(p)
  writeFileSync(tmp, data)
  try { renameSync(tmp, p) } catch (e) { try { rmSync(tmp, { force: true }) } catch {} ; throw e }
  return p
}

/** Đọc toàn bộ nội dung tệp dạng chuỗi UTF-8 */
export function readText(p) { return readFileSync(p, 'utf8') }

/** Loại bỏ ký tự UTF-8 BOM ở đầu chuỗi (PowerShell 5.1 Set-Content thường tự thêm BOM) */
export const stripBom = (t) => String(t).replace(/^\uFEFF/, '')

/** Đọc và phân tích tệp JSON (tự động bỏ BOM); trả về `fallback` nếu lỗi */
export function readJson(p, fallback = null) {
  try { return JSON.parse(stripBom(readFileSync(p, 'utf8'))) } catch { return fallback }
}

/** Ghi đối tượng ra tệp JSON định dạng đẹp (2 khoảng trắng, không BOM) bằng ghi nguyên tử */
export function writeJson(p, obj) { return atomicWrite(p, JSON.stringify(obj, null, 2) + '\n') }

/**
 * Sao chép tệp nguyên tử: copy sang tệp tạm cùng thư mục đích rồi rename, tự dọn tệp tạm nếu thất bại.
 * @param {string} src - Đường dẫn nguồn
 * @param {string} dst - Đường dẫn đích
 * @returns {string} Đường dẫn đích
 */
export function copyAtomic(src, dst) {
  ensureDir(dirname(dst))
  const tmp = tmpPathFor(dst)
  copyFileSync(src, tmp)
  try { renameSync(tmp, dst) } catch (e) { try { rmSync(tmp, { force: true }) } catch {} ; throw e }
  return dst
}

/** Kiểm tra tệp hoặc thư mục có tồn tại hay không */
export const exists = (p) => existsSync(p)

/** Chuẩn hóa đường dẫn tuyệt đối từ thư mục gốc và đường dẫn tương đối */
export const abs = (root, rel) => resolve(root, rel)

/** Bọc dấu ngoặc kép nếu đường dẫn chứa khoảng trắng (chỉ dùng để hiển thị, không dùng cho lệnh hook) */
export const q = (p) => (/\s/.test(p) ? `"${p}"` : p)

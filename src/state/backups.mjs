// Kho lưu trữ bản gốc định địa chỉ theo nội dung (content-addressed): chỉ lưu bản gốc nguyên bản, tự động khử trùng lặp theo mã băm.
// Quy tắc bất biến: tuyệt đối không lưu tệp đã vá làm bản gốc, nếu không khi hoàn tác sẽ ghi ngược bản vá trở lại.
//
// Bản gốc được lưu tại kho dùng chung cấp người dùng (%LOCALAPPDATA%\agarmor\host-backups hoặc $HOME/agarmor/host-backups)
// để khi người dùng giải nén phiên bản mới sang thư mục khác vẫn tìm lại được bản gốc để gỡ cài đặt sạch sẽ.
// Vẫn hỗ trợ đọc ngược từ thư mục backup cục bộ của bộ cài cũ để tương thích ngược.
import { existsSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { atomicWrite, ensureDir, readJson, sha256, sha16, writeJson } from '../util/fs.mjs'
import { IS_WIN } from '../util/platform.mjs'

/** Chuẩn hóa đường dẫn tệp (trên Windows bỏ qua khác biệt chữ hoa/thường của ổ đĩa và thư mục) */
const normPath = (p) => {
  if (!p) return ''
  const r = resolve(String(p))
  return IS_WIN ? r.toLowerCase() : r
}

/**
 * Trả về đường dẫn thư mục kho bản gốc dùng chung cấp người dùng.
 * Có thể ghi đè qua biến môi trường AGARMOR_BACKUP_DIR (dùng trong unit test để cô lập).
 * @returns {string}
 */
export function globalBackupDir() {
  if (process.env.AGARMOR_BACKUP_DIR) return process.env.AGARMOR_BACKUP_DIR
  const base = process.env.LOCALAPPDATA || process.env.HOME || process.env.USERPROFILE || '.'
  return join(base, 'agarmor', 'host-backups')
}

/** Danh sách các thư mục kho cần tra cứu: ưu tiên kho toàn cục, sau đó tới kho cục bộ của kit hiện tại */
function backupDirs(cfg) {
  const dirs = [globalBackupDir()]
  if (cfg?.backupDir && cfg.backupDir !== dirs[0]) dirs.push(cfg.backupDir)
  return dirs
}

const metaIn = (dir, key) => join(dir, key + '.json')
const bakIn = (dir, key) => join(dir, key + '.bak')

/** Tìm đường dẫn tệp `.bak` tồn tại theo khóa `key` trong các kho */
function findBak(cfg, key) {
  for (const d of backupDirs(cfg)) {
    const p = bakIn(d, key)
    if (existsSync(p)) return p
  }
  return null
}

/**
 * Lưu một bản gốc vào kho toàn cục; khóa `key` là 16 ký tự đầu của SHA-256 nên tự động khử trùng lặp.
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} file - Đường dẫn tệp gốc
 * @param {Buffer} buf - Nội dung nhị phân gốc
 * @param {object} [meta] - Siêu dữ liệu bổ sung
 * @returns {{ key: string, path: string }}
 */
export function saveOriginal(cfg, file, buf, meta = {}) {
  const dir = globalBackupDir()
  ensureDir(dir)
  const key = sha16(buf)
  const bak = bakIn(dir, key)
  if (!existsSync(bak)) atomicWrite(bak, buf)
  writeJson(metaIn(dir, key), {
    key, file, size: buf.length, sha256: sha256(buf), at: new Date().toISOString(), ...meta,
  })
  return { key, path: bak }
}

/**
 * Làm mới bản gốc sau khi host nâng cấp: nếu tệp hiện tại trên đĩa không chứa marker (tức là bản gốc mới từ hãng),
 * tự động lưu bản mới này vào kho để lần hoàn tác sau khôi phục đúng phiên bản mới.
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} file - Đường dẫn tệp cần kiểm tra
 * @param {string} marker - Chuỗi đánh dấu đã vá
 * @returns {{ refreshed: boolean, reason?: string, key?: string }}
 */
export function refreshStaleOriginal(cfg, file, marker) {
  if (!file || !existsSync(file)) return { refreshed: false, reason: 'missing' }
  const buf = readFileSync(file)
  if (buf.includes(Buffer.from(marker, 'utf8'))) return { refreshed: false, reason: 'armored' }
  const key = sha16(buf)
  if (findBak(cfg, key)) return { refreshed: false, reason: 'known-original' }
  saveOriginal(cfg, file, buf, { why: 'refresh-stale' })
  return { refreshed: true, key }
}

/** Tìm đường dẫn tệp `.bak` khớp với nội dung hiện tại của `file` */
export function findOriginalFor(cfg, file) {
  if (!file || !existsSync(file)) return null
  return findBak(cfg, sha16(readFileSync(file)))
}

/** Đọc bản gốc và metadata theo khóa `key` */
export function getOriginal(cfg, key) {
  const p = findBak(cfg, key)
  if (!p) return null
  for (const d of backupDirs(cfg)) {
    const mp = metaIn(d, key)
    if (existsSync(mp)) return { path: p, meta: readJson(mp, null), buf: readFileSync(p) }
  }
  return { path: p, meta: null, buf: readFileSync(p) }
}

/** Liệt kê toàn bộ bản gốc từ cả kho toàn cục và kho cục bộ (khử trùng lặp, sắp xếp mới nhất trước) */
export function listOriginals(cfg) {
  const out = []
  const seen = new Set()
  for (const dir of backupDirs(cfg)) {
    if (!existsSync(dir)) continue
    for (const f of readdirSyncSafe(dir)) {
      if (!f.endsWith('.json')) continue
      const meta = readJson(join(dir, f), null)
      if (!meta || !meta.key) continue
      if (seen.has(meta.key)) continue
      seen.add(meta.key)
      out.push(meta)
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

/** Xóa một bản gốc khỏi tất cả các kho theo khóa `key` */
export function dropOriginal(cfg, key) {
  for (const d of backupDirs(cfg)) {
    rmSync(bakIn(d, key), { force: true })
    rmSync(metaIn(d, key), { force: true })
  }
}

/**
 * Tìm khóa bản gốc mới nhất tương ứng với đường dẫn `file` (chuẩn hóa đường dẫn để không phân biệt hoa/thường trên Windows).
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} file - Đường dẫn tệp cần tìm bản gốc
 * @returns {string|null}
 */
export function originalKeyFor(cfg, file) {
  const want = normPath(file)
  const list = listOriginals(cfg).filter((m) => m.file === file || normPath(m.file) === want)
  return list.length ? list[0].key : null
}

/**
 * Khôi phục tại chỗ tệp `file` về bản gốc (làm mới bản gốc trước nếu phát hiện tệp trên đĩa là bản sạch mới nâng cấp).
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} file - Đường dẫn tệp cần khôi phục
 * @param {string|null} [marker] - Chuỗi đánh dấu đã vá
 * @returns {{ restored: string, key: string }|null}
 */
export function restoreOriginal(cfg, file, marker = null) {
  if (marker) refreshStaleOriginal(cfg, file, marker)
  const key = originalKeyFor(cfg, file)
  if (!key) return null
  const orig = getOriginal(cfg, key)
  if (!orig) return null
  atomicWrite(file, orig.buf)
  return { restored: file, key }
}

/** Kiểm tra xem đã có bản gốc lưu trữ cho tệp `file` hay chưa */
export function hasOriginalFor(cfg, file) {
  return Boolean(originalKeyFor(cfg, file))
}

function readdirSyncSafe(p) { try { return readdirSync(p) } catch { return [] } }

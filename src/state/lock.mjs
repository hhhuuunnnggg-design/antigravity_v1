// Khóa đồng thời (mutex lock): ngăn hai tiến trình agarmor cùng ghi vào tệp của host cùng một lúc.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, ensureDir, readJson } from '../util/fs.mjs'

// Thời gian hết hạn khóa cũ (10 phút) phòng trường hợp tiến trình trước bị tắt đột ngột
const STALE_MS = 10 * 60 * 1000

/**
 * Xin cấp khóa độc quyền cho tiến trình hiện tại.
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} [label] - Tên lệnh đang giữ khóa
 * @returns {{ ok: boolean, path?: string, holder?: object }}
 */
export function acquire(cfg, label = 'run') {
  const dir = ensureDir(join(cfg.stateDir, 'lock'))
  const p = join(dir, 'agarmor.lock')
  const cur = readJson(p, null)
  if (cur) {
    const alive = processAlive(cur.pid)
    const fresh = Date.now() - (cur.at || 0) < STALE_MS
    if (alive && fresh) {
      return { ok: false, holder: cur }
    }
  }
  atomicWrite(p, JSON.stringify({ pid: process.pid, at: Date.now(), label }))
  return { ok: true, path: p }
}

/** Giải phóng khóa tiến trình */
export function release(cfg) {
  try { rmSync(join(cfg.stateDir, 'lock', 'agarmor.lock'), { force: true }) } catch {}
}

/** Kiểm tra PID có còn sống trong hệ điều hành hay không */
function processAlive(pid) {
  if (!pid) return false
  try { process.kill(pid, 0); return true } catch { return false }
}

/** Đọc nội dung thô của tệp khóa hiện tại (dùng để chẩn đoán) */
export function readLockText(cfg) {
  const p = join(cfg.stateDir, 'lock', 'agarmor.lock')
  return existsSync(p) ? readFileSync(p, 'utf8') : null
}

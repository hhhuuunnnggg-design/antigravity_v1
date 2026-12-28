// Bộ bảo vệ chống crash cho tiến trình: mọi ngoại lệ chưa bắt đều được ghi ra tệp log và in cảnh báo, không thoát âm thầm.
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { ensureDir } from '../util/fs.mjs'
import { log } from '../util/log.mjs'

let installed = false

/**
 * Đăng ký listener cho `uncaughtException` và `unhandledRejection` (chỉ cài đặt một lần).
 * @param {object} cfg - Cấu hình hiện tại (chứa stateDir)
 * @param {string} [tag] - Nhãn tên lệnh để đặt tên tệp crash log
 */
export function installCrashGuards(cfg, tag = 'run') {
  if (installed) return
  installed = true
  const file = () => {
    const dir = ensureDir(join(cfg.stateDir, 'logs'))
    return join(dir, tag + '-crash.log')
  }
  process.on('uncaughtException', (e) => {
    try { appendFileSync(file(), `${new Date().toISOString()} uncaught ${e?.stack || e}\n`) } catch {}
    log.error('Ngoại lệ chưa bắt (uncaught):', e?.message || e)
  })
  process.on('unhandledRejection', (e) => {
    try { appendFileSync(file(), `${new Date().toISOString()} rejection ${e?.stack || e}\n`) } catch {}
    log.error('Promise bị từ chối chưa xử lý (rejection):', e?.message || e)
  })
}

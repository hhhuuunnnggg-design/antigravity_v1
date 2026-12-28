// Cửa sổ làm nguội (cooldown) sau khi vá lại: tránh ghi đè liên tục khi verify thất bại.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, ensureDir } from '../util/fs.mjs'

const guardPath = (cfg) => join(cfg.stateDir, 'settle.json')

/** Kích hoạt trạng thái chờ làm nguội cho một lớp cụ thể */
export function arm(cfg, layer, reason) {
  ensureDir(cfg.stateDir)
  atomicWrite(guardPath(cfg), JSON.stringify({ layer, reason, at: Date.now() }))
}

/** Tính thời gian chờ còn lại (ms); trả về 0 nếu đã hết hạn hoặc chưa kích hoạt */
export function remainingMs(cfg) {
  const p = guardPath(cfg)
  if (!existsSync(p)) return 0
  try {
    const g = JSON.parse(readFileSync(p, 'utf8'))
    const left = (cfg.ensure?.settleMs ?? 180000) - (Date.now() - (g.at || 0))
    return left > 0 ? left : 0
  } catch { return 0 }
}

/** Kiểm tra xem hệ thống có đang trong thời gian chờ làm nguội hay không */
export const cooling = (cfg) => remainingMs(cfg) > 0

/** Gỡ bỏ trạng thái chờ làm nguội */
export function disarm(cfg) {
  rmSync(guardPath(cfg), { force: true })
}

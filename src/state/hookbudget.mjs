// Quản lý hạn mức (budget) cho hook Stop: mỗi phiên chỉ cho phép force-continue tối đa N lần để tránh lặp vô hạn đốt quota.
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readJson, writeJson } from '../util/fs.mjs'

// Giới hạn số bản ghi lưu trong tệp hook-budget.json để tránh phình to theo thời gian
const CAP = 200

/**
 * Tiêu thụ 1 lượt trong hạn mức của phiên `sessionKey` và kiểm tra xem còn được phép tiếp tục hay không.
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} sessionKey - Định danh phiên hội thoại
 * @param {number|null} [budget] - Hạn mức tùy chỉnh (mặc định lấy từ cfg.hook.stopBudget)
 * @returns {{ allowed: boolean, used: number, limit: number, key: string }}
 */
export function take(cfg, sessionKey, budget = null) {
  const limit = budget ?? cfg.hook?.stopBudget ?? 3
  const p = join(cfg.stateDir, 'hook-budget.json')
  const store = readJson(p, {}) || {}
  const key = createHash('sha1').update(String(sessionKey || 'default')).digest('hex').slice(0, 12)
  const used = (store[key]?.used || 0) + 1
  store[key] = { used, at: Date.now() }
  // Cắt tỉa bớt các bản ghi cũ nhất nếu vượt quá CAP
  const keys = Object.keys(store)
  if (keys.length > CAP) {
    for (const k of keys.sort((a, b) => (store[a].at || 0) - (store[b].at || 0)).slice(0, keys.length - CAP)) delete store[k]
  }
  writeJson(p, store)
  return { allowed: used <= limit, used, limit, key }
}

/** Đặt lại hạn mức đã dùng của một phiên về 0 */
export function reset(cfg, sessionKey) {
  const p = join(cfg.stateDir, 'hook-budget.json')
  const store = readJson(p, {}) || {}
  const key = createHash('sha1').update(String(sessionKey || 'default')).digest('hex').slice(0, 12)
  delete store[key]
  writeJson(p, store)
}

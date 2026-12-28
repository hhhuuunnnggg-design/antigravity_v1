// Tiện ích dò cổng mạng và tự động dời sang cổng trống.
//
// Bối cảnh: cổng mặc định 50100 trên một số máy có thể bị phần mềm khác chiếm dụng (hoặc nằm trong dải cổng giữ chỗ của Hyper-V/WSL2).
// Nếu không kiểm tra trước khi sửa app.asar, proxy sẽ lỗi EADDRINUSE và làm IDE mất kết nối đăng nhập.
// Giải pháp: kiểm tra cổng trống trước khi ghi app.asar; nếu bận thì tự dời sang cổng trống và ghi lại vào agarmor.config.json (UTF-8 không BOM).
import { createServer } from 'node:net'
import { join } from 'node:path'
import { readJson, writeJson } from './fs.mjs'
import { ROOT } from './paths.mjs'

/**
 * Kiểm tra một cổng TCP có thể bind được ngay lúc này hay không (bind thử rồi đóng ngay).
 * @param {number} port - Số cổng cần kiểm tra
 * @param {string} [host] - Địa chỉ lắng nghe (mặc định 127.0.0.1)
 * @param {number} [timeoutMs] - Thời gian chờ tối đa
 * @returns {Promise<boolean>}
 */
export function portFree(port, host = '127.0.0.1', timeoutMs = 700) {
  return new Promise((resolve) => {
    const srv = createServer()
    let done = false
    const finish = (v) => { if (done) return; done = true; try { srv.close() } catch {} ; resolve(v) }
    const timer = setTimeout(() => finish(false), timeoutMs)
    timer.unref && timer.unref()
    srv.once('error', () => { clearTimeout(timer); finish(false) })
    srv.once('listening', () => { clearTimeout(timer); finish(true) })
    try { srv.listen(port, host) } catch { clearTimeout(timer); finish(false) }
  })
}

/**
 * Nhờ hệ điều hành cấp phát một cổng trống ngẫu nhiên (tránh các dải cổng bị Hyper-V / WSL2 / Docker giữ chỗ).
 * @param {string} [host] - Địa chỉ lắng nghe
 * @param {number} [timeoutMs] - Thời gian chờ tối đa
 * @returns {Promise<number|null>}
 */
export function pickEphemeralPort(host = '127.0.0.1', timeoutMs = 1000) {
  return new Promise((resolve) => {
    const srv = createServer()
    let done = false
    const finish = (v) => { if (done) return; done = true; try { srv.close() } catch {} ; resolve(v) }
    const timer = setTimeout(() => finish(null), timeoutMs)
    timer.unref && timer.unref()
    srv.once('error', () => { clearTimeout(timer); finish(null) })
    srv.once('listening', () => {
      clearTimeout(timer)
      const addr = srv.address()
      finish(addr && typeof addr === 'object' ? addr.port : null)
    })
    try { srv.listen(0, host) } catch { clearTimeout(timer); finish(null) }
  })
}

/**
 * Tìm một cổng trống bắt đầu từ `start`.
 * Nếu gặp dải cổng bị Hyper-V/WSL2 giữ chỗ (ví dụ 50050-50150 đều EACCES), tự nhảy sang các dải cổng dự phòng khác
 * và cuối cùng nhờ OS cấp phát động để không báo lỗi no-free-port oan.
 * @param {number} start - Cổng bắt đầu dò
 * @param {number} [tries] - Số cổng liên tiếp cần thử
 * @param {string} [host] - Địa chỉ lắng nghe
 * @returns {Promise<number|null>}
 */
export async function findFreePort(start, tries = 40, host = '127.0.0.1') {
  for (let p = Number(start); p < Number(start) + tries; p++) {
    if (await portFree(p, host)) return p
  }
  // Nhảy ra khỏi vùng cổng giữ chỗ của Hyper-V/WSL2 để thử các dải phân tán
  const fallbackStarts = [52100, 48100, 55100, 41100, 58100, 39100, 29100]
  for (const base of fallbackStarts) {
    for (let p = base; p < base + 10; p++) {
      if (await portFree(p, host)) return p
    }
  }
  return pickEphemeralPort(host)
}

/**
 * Đảm bảo cổng cho proxy divert luôn khả dụng:
 *  - Nếu cổng cấu hình đang trống -> { port, changed: false, free: true }
 *  - Nếu bị chiếm -> dời sang cổng trống; khi apply=true sẽ ghi cổng mới vào agarmor.config.json (UTF-8 không BOM)
 *  - Nếu không tìm được cổng nào -> { port: null, free: false, error }
 * @param {object} cfg - Đối tượng cấu hình hiện tại
 * @param {{ apply?: boolean, host?: string, configPath?: string|null }} [opts]
 */
export async function ensureFreePort(cfg, { apply = false, host = '127.0.0.1', configPath = null } = {}) {
  const want = Number(cfg.divert?.port ?? 50100)
  if (await portFree(want, host)) return { port: want, changed: false, free: true }
  const next = await findFreePort(want + 1, 40, host)
  if (!next) return { port: null, changed: false, free: false, error: 'no-free-port' }
  if (apply) {
    const p = configPath || join(ROOT, 'agarmor.config.json')
    const existing = readJson(p, {}) || {}
    // Giữ nguyên các khóa tùy chỉnh khác của người dùng (như hud/host), chỉ cập nhật divert.port
    const plain = {
      ...existing,
      divert: { ...(existing.divert || {}), ...(cfg.divert || {}), port: next },
      badge: cfg.badge || existing.badge || { enabled: true },
      banner: cfg.banner || existing.banner || { enabled: true },
      freeze: cfg.freeze || existing.freeze || { enabled: true },
      healRetry: cfg.healRetry ?? existing.healRetry ?? true,
      hook: cfg.hook || existing.hook || { stopBudget: 1 },
      rules: cfg.rules || existing.rules || { maxBytes: 24576 },
      ensure: cfg.ensure || existing.ensure || { settleMs: 180000 },
      watermark: cfg.watermark || existing.watermark || { enabled: false },
    }
    writeJson(p, plain) // atomicWrite ghi UTF-8 không BOM
  }
  return { port: next, changed: true, free: true, previous: want }
}

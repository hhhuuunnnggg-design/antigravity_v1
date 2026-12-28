// Lệnh `app`: khởi động, dừng hoặc khởi động lại ứng dụng Antigravity an toàn.
// Trên Windows phải khởi chạy qua WMI (trong launch.mjs) để tiến trình GUI không bị đóng theo shell ngắn hạn.
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { isRunning, killApp, launchApp } from '../util/launch.mjs'
import { join, dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { status as ideStatus, rollback as ideRollback } from '../layers/ide.mjs'
import { listening } from '../probe/alive.mjs'
import { IS_MAC, IS_LINUX, appBundleOf } from '../util/platform.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BIN = join(HERE, '..', '..', 'bin', 'agarmor.mjs')

/**
 * Cổng kiểm tra tính nhất quán chuyển hướng: khi `app.asar` đang trỏ về cục bộ, proxy `divert` bắt buộc phải đang chạy.
 * Nếu proxy chưa chạy mà mở ứng dụng ngay sẽ gặp lỗi 502 khi khởi tạo tài khoản và bị mất đăng nhập.
 * @param {object} cfg - Cấu hình hiện tại
 * @returns {Promise<{ ok: boolean, note: string }>}
 */
async function ensureDivertAlive(cfg) {
  const st = ideStatus(cfg)
  if (!st.local) return { ok: true, note: 'app.asar chưa chuyển hướng, không cần proxy' }
  const port = cfg.divert?.port ?? 50100
  const alive = () => Boolean(listening(port).listening)
  if (alive()) return { ok: true, note: 'Proxy đang chạy' }

  log.warn(`app.asar đang trỏ về 127.0.0.1:${port} nhưng proxy chưa chạy — tự động khởi động proxy trước khi mở ứng dụng để tránh mất đăng nhập`)
  try {
    const child = spawn(process.execPath, [BIN, 'divert', 'start'], {
      cwd: join(HERE, '..', '..'), detached: true, stdio: 'ignore', windowsHide: true,
    })
    child.unref()
  } catch (e) {
    log.error('Khởi động proxy thất bại: ' + e.message)
  }
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 250))
    if (alive()) return { ok: true, note: 'Đã tự động khởi động proxy' }
  }
  return { ok: false, note: 'Không thể khởi động proxy' }
}

/** Thực thi lệnh con `agarmor app <status|start|stop|restart>` */
export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'status'
  // macOS truyền .app bundle (cho `open -a`), Linux ưu tiên antigravity/Antigravity, Windows truyền .exe
  const exe = IS_MAC
    ? appBundleOf(cfg.hostRoot || '')
    : IS_LINUX
      ? (existsSync(join(cfg.hostRoot || '', 'antigravity'))
          ? join(cfg.hostRoot || '', 'antigravity')
          : join(cfg.hostRoot || '', 'Antigravity'))
      : join(cfg.hostRoot || '', 'Antigravity.exe')

  if (sub === 'status') {
    log.raw('app ' + (isRunning() ? 'đang chạy' : 'chưa chạy'))
    return EXIT.OK
  }
  if (sub === 'stop') {
    killApp()
    log.ok('Đã dừng ứng dụng')
    return EXIT.OK
  }
  if (sub === 'start' || sub === 'restart') {
    // Nếu cần mở cổng CDP mà ứng dụng đang chạy: ở chế độ single-instance, gọi start lần nữa chỉ kích hoạt cửa sổ cũ
    // chứ không mở cổng debug mới, nên bắt buộc phải tắt đi mở lại.
    const wantsCdp = Boolean(opts.cdp)
    const cdpAlive = wantsCdp && Boolean(listening(Number(opts.cdp)).listening)
    if (isRunning() && (sub === 'restart' || (wantsCdp && !cdpAlive))) {
      killApp()
      await new Promise((r) => setTimeout(r, 2500))
    }

    // Kiểm tra cổng nhất quán trước khi mở: thà hoàn tác app.asar về nguyên bản còn hơn để ứng dụng mở lên bị mất đăng nhập
    const g = await ensureDivertAlive(cfg)
    if (!g.ok) {
      log.warn('Không thể khôi phục proxy -> hoàn tác app.asar về bản gốc để bảo toàn đăng nhập')
      try {
        const r = ideRollback(cfg)
        log.warn('Đã hoàn tác app.asar: ' + (r.restored ? 'ok' : (r.reason || 'failed')))
      } catch (e) { log.error('Hoàn tác app.asar thất bại: ' + e.message) }
    } else {
      log.info(g.note)
    }

    const args = opts.cdp ? ['--remote-debugging-port=' + opts.cdp] : []
    const r = launchApp(exe, args)
    log.ok('Đã khởi chạy pid=' + r.pid + (opts.cdp ? ' (CDP ' + opts.cdp + ')' : ''))
    return EXIT.OK
  }
  log.error('Cú pháp: app <status|start|stop|restart>')
  return EXIT.FATAL
}

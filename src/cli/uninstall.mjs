// Lệnh `uninstall`: gỡ cài đặt theo thứ tự cố định để tránh để lại trạng thái app.asar trỏ vào proxy đã tắt:
// binary -> agy-cli -> asar -> update -> rules -> agent -> hooks -> baseline -> dừng proxy -> xóa dấu phiên.
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { clearStamp } from '../state/stamp.mjs'
import { loadProfile } from '../host/profile.mjs'
import { isRunning } from '../util/launch.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import * as agent from '../layers/agent.mjs'
import * as hooks from '../layers/hooks.mjs'
import * as ide from '../layers/ide.mjs'
import * as binary from '../layers/binary.mjs'
import * as cli from '../layers/cli.mjs'
import * as update from '../layers/update.mjs'
import { stopDivert } from './divert.mjs'
import { signAppBundle } from '../util/platform.mjs'

/** Thực thi lệnh `agarmor uninstall [--apply]` */
export async function run(cfg, { flags }) {
  const prof = await loadProfile(cfg)
  const plan = ['binary', 'agy-cli', 'asar', 'update', 'rules', 'agent', 'hooks', 'baseline', 'dừng proxy', 'xóa dấu phiên']
  log.info('Thứ tự gỡ cài đặt: ' + plan.join(' -> '))
  if (!flags.apply) { log.warn('dry-run; thêm --apply để thực thi'); return EXIT.ACTION }

  const appRunning = isRunning()
  if (appRunning) {
    log.warn('Ứng dụng đang chạy: lớp binary có thể bị khóa tệp và báo lỗi thay vì bỏ qua âm thầm')
  }

  const b = binary.rollback(cfg, prof.ok ? prof.profile : null)
  log[b.restored ? 'ok' : 'warn']('binary: ' + (b.restored ? 'đã khôi phục' : b.reason))

  const c = cli.rollback(cfg, prof.ok ? prof.profile : null)
  log.ok('agy-cli: đã khôi phục ' + c.targets.filter((x) => x.restored).length + ' tệp nhị phân, dọn env ở ' + c.env.length + ' tệp rc')

  const a = ide.rollback(cfg)
  log[a.restored ? 'ok' : 'warn']('asar: ' + (a.restored ? 'đã khôi phục' : a.reason))

  const u = cfg.hostRoot ? update.unfreeze(cfg, { apply: true }) : { ok: false, reason: 'host-missing' }
  log[u.ok ? 'ok' : 'warn']('update: ' + (u.ok ? 'đã mở khóa' : u.reason))

  const r = rules.rollback(cfg)
  log[r.restored ? 'ok' : 'warn']('rules: ' + (r.restored ? 'đã khôi phục' : r.reason))

  const ag = agent.rollback(cfg)
  if (ag.restored || ag.reason === 'no-backup, removed') log.ok('agent: ' + (ag.restored ? 'đã khôi phục' : 'đã dọn sạch'))

  const h = hooks.rollback(cfg)
  log.ok('hooks: đã xử lý ' + h.length + ' mục tiêu')

  const bl = baseline.rollback(cfg)
  log[bl.restored ? 'ok' : 'warn']('baseline: ' + (bl.restored ? 'đã khôi phục' : bl.reason))

  await stopDivert(cfg)
  log.ok('divert: đã dừng proxy')

  // macOS: khôi phục byte trong bundle không tự khôi phục chữ ký số -> phải ký lại ad-hoc để ứng dụng mở được
  const s = signAppBundle(cfg)
  if (s.ok) log.ok('sign: đã ký lại ad-hoc ' + s.bundle)
  else if (!s.skipped) log.error('sign: ký lại thất bại: ' + s.err)

  clearStamp(cfg)
  log.ok('Đã xóa dấu phiên')
  log.warn('Cần khởi động lại Antigravity để trở về trạng thái nguyên bản')
  return EXIT.OK
}

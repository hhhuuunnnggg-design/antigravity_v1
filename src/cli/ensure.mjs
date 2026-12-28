// Lệnh `ensure`: tự động phát hiện và vá lại các lớp bị trôi lệch một cách lũy đẳng (idempotent).
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { loadProfile } from '../host/profile.mjs'
import { processRunning } from '../probe/alive.mjs'
import * as binary from '../layers/binary.mjs'
import * as update from '../layers/update.mjs'
import * as scrub from '../layers/scrub.mjs'
import { cooling, remainingMs } from '../state/settle.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import * as hooks from '../layers/hooks.mjs'
import * as ide from '../layers/ide.mjs'
import * as cli from '../layers/cli.mjs'
import { signAppBundle } from '../util/platform.mjs'

const SOFT = { baseline, rules, hooks, cli }

/** Thực thi lệnh `agarmor ensure [--apply] [--force]` */
export function run(cfg, { flags }) {
  const prof = loadProfile(cfg, null, { autoAdapt: Boolean(flags.apply), saveAdapted: Boolean(flags.apply) })
  if (prof.adaptedFrom) log.ok(`profile: tự động tái định vị thích ứng cho ${prof.version} (từ ${prof.adaptedFrom}, độ phủ ${(prof.coverage * 100).toFixed(1)}%)`)
  let worst = EXIT.OK
  let bundleChanged = false
  const rows = []

  if (cooling(cfg) && !flags.force) {
    log.warn(`Đang trong thời gian chờ làm nguội, còn ${Math.ceil(remainingMs(cfg) / 1000)}s (dùng --force để bỏ qua)`)
    return EXIT.SKIP
  }

  // Kiểm tra và tự phục hồi lớp nhị phân (L5)
  if (!prof.ok) {
    log.error('Hồ sơ không khả dụng: ' + prof.error)
    worst = Math.max(worst, EXIT.ACTION)
    rows.push({ layer: 'binary', state: 'blocked:no-profile' })
  } else {
    const st = binary.status(cfg, prof.profile)
    rows.push({ layer: 'binary', state: st.pending ? 'pending:' + st.notes.join(',') : 'aligned' })
    if (st.notes.includes('need-reanchor')) { log.error('blocked: need-reanchor (hình thái foreign, không vá mù)'); worst = Math.max(worst, EXIT.ACTION) }
    else if (st.notes.includes('foreign-armor')) { log.error('blocked: foreign-armor (phát hiện bản vá từ công cụ khác)'); worst = Math.max(worst, EXIT.ACTION) }
    else if (st.pending) {
      if (processRunning('language_server.exe').running && !flags.force) {
        log.warn('binary: deferred (language_server đang giữ tệp exe, hãy thoát ứng dụng rồi chạy lại)')
        worst = Math.max(worst, EXIT.ACTION)
      } else if (!flags.apply) { log.warn('binary: dry-run (cần xử lý ' + st.pending + ' mục)'); worst = Math.max(worst, EXIT.ACTION) }
      else {
        const r = binary.install(cfg, { apply: true, profile: prof.profile, force: Boolean(flags.force) })
        if (r.changed) { log.ok('binary: đã tự phục hồi'); bundleChanged = true } else { log.error('binary: ' + (r.reason || 'không thay đổi')); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Lớp ide (L3): nếu app.asar chưa trỏ về cục bộ hoặc lệch cổng thì đóng gói lại
  {
    const st = ide.status(cfg, prof.ok ? prof.profile : null)
    rows.push({ layer: 'ide', state: st.pending ? 'pending:' + st.notes.join(',') : 'aligned' })
    if (st.pending) {
      if (processRunning('Antigravity.exe').running && !flags.force) {
        log.warn('ide: deferred (ứng dụng đang chạy, dùng --force để bỏ qua)')
        worst = Math.max(worst, EXIT.ACTION)
      } else if (!flags.apply) {
        log.warn('ide: cần xử lý ' + st.notes.join(',') + ' (dry-run)')
        worst = Math.max(worst, EXIT.ACTION)
      } else {
        const r = ide.install(cfg, { apply: true, profile: prof.ok ? prof.profile : null })
        if (r.changed) { log.ok('ide: đã tự phục hồi'); bundleChanged = true } else { log.error('ide: ' + (r.reason || 'không thay đổi')); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Đóng băng trình tự cập nhật
  {
    const st = update.status(cfg)
    rows.push({ layer: 'update', state: st.pending ? 'pending:' + st.notes.join(',') : 'aligned' })
    if (st.pending) {
      if (!flags.apply) { log.warn('update: chờ đóng băng (dry-run)'); worst = Math.max(worst, EXIT.ACTION) }
      else {
        const r = update.freeze(cfg, { apply: true })
        if (r.ok) { log.ok('update: đã đóng băng'); bundleChanged = true }
        else { log.error('update: ' + r.reason); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Dọn dẹp tàn dư từ các công cụ cũ xung đột
  {
    const st = scrub.scan(cfg)
    rows.push({ layer: 'scrub', state: st.pending ? 'pending:' + st.pending : 'aligned' })
    if (st.pending) {
      if (!flags.apply) { log.warn('scrub: chờ dọn ' + st.pending + ' mục (dry-run)'); worst = Math.max(worst, EXIT.ACTION) }
      else {
        const r = scrub.install(cfg, { apply: true })
        if (r.ok) log.ok('scrub: đã dọn ' + st.pending + ' mục')
        else { log.error('scrub: dọn dẹp thất bại'); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Các lớp mềm (baseline, rules, hooks, cli): nếu có sai lệch thì ghi lại
  for (const [name, mod] of Object.entries(SOFT)) {
    const st = mod.status(cfg, {})
    rows.push({ layer: name, state: st.pending ? 'pending:' + st.pending : 'aligned' })
    if (st.pending === 0) continue
    if (!flags.apply) { log.warn(`${name}: chờ xử lý ${st.pending} (dry-run)`); worst = Math.max(worst, EXIT.ACTION); continue }
    mod.install(cfg, { apply: true })
    const after = mod.status(cfg, {})
    if (after.pending) { log.error(`${name}: sau khi vá lại vẫn còn pending ${after.pending}`); worst = Math.max(worst, EXIT.ACTION) }
    else log.ok(`${name}: đã tự phục hồi`)
  }

  if (flags.apply && bundleChanged) {
    const s = signAppBundle(cfg)
    if (s.ok) log.ok('sign: đã ký lại ad-hoc ' + s.bundle)
    else if (!s.skipped) log.error('sign: ký lại thất bại (ứng dụng sẽ không khởi động được): ' + s.err)
  }

  if (flags.json) console.log(JSON.stringify({ applied: Boolean(flags.apply), rows }, null, 2))
  return worst
}

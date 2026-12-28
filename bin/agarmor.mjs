#!/usr/bin/env node
// Điểm vào chính của CLI `agarmor`: phân tích tham số, nạp cấu hình, khóa tiến trình ghi và điều phối lệnh con.
import { join } from 'node:path'
import { loadConfig, ROOT } from '../src/util/paths.mjs'
import { readJson } from '../src/util/fs.mjs'
import { parseArgs, USAGE, EXIT, ArgError } from '../src/util/args.mjs'
import { log } from '../src/util/log.mjs'
import { acquire, release } from '../src/state/lock.mjs'
import { installCrashGuards } from '../src/state/crash.mjs'

// Danh sách các lệnh có thao tác ghi/thay đổi trạng thái hệ thống, bắt buộc phải giữ khóa độc quyền (mutex lock)
const MUTATING = new Set(['install', 'ensure', 'rollback', 'uninstall', 'reanchor'])

/**
 * Hàm điều phối chính của CLI.
 * @param {string[]} argv - Danh sách tham số dòng lệnh (không gồm node và đường dẫn script)
 * @returns {Promise<number>} Mã thoát theo quy ước EXIT
 */
async function main(argv) {
  const { flags, opts, rest: allRest } = parseArgs(argv)
  const cmd = allRest[0]
  const rest = allRest.slice(1)

  // Xử lý cờ --version: đọc phiên bản từ package.json
  if (flags.version) {
    const pkg = readJson(join(ROOT, 'package.json'), {})
    log.raw(`agarmor ${pkg?.version || '0.0.0'}`)
    return EXIT.OK
  }

  // Không có lệnh hoặc có cờ --help: in hướng dẫn sử dụng
  if (!cmd || flags.help) { log.raw(USAGE); return EXIT.OK }

  // Nạp cấu hình hợp nhất (mặc định + agarmor.config.json + dò tìm thư mục host)
  const cfg = loadConfig({ hostRoot: opts.app || null })
  // Cài đặt bộ bảo vệ chống crash để ghi log khi có ngoại lệ chưa bắt
  installCrashGuards(cfg, cmd)

  // Xin khóa tiến trình nếu là lệnh thay đổi dữ liệu để tránh hai tiến trình ghi đè lẫn nhau
  let releaseLock = null
  if (MUTATING.has(cmd)) {
    const got = acquire(cfg, cmd)
    if (!got.ok) { log.error(`Một tiến trình agarmor khác đang chạy (pid ${got.holder?.pid})`); return EXIT.FATAL }
    releaseLock = () => release(cfg)
  }

  try {
    // Nạp động (lazy import) từng module lệnh con để tối ưu thời gian khởi động CLI
    switch (cmd) {
      case 'status': return (await import('../src/cli/status.mjs')).run(cfg, { flags, opts })
      case 'verify': return (await import('../src/cli/verify.mjs')).run(cfg, { flags, opts })
      case 'doctor': return (await import('../src/cli/doctor.mjs')).run(cfg, { flags, opts })
      case 'host': {
        const sub = rest[0] || 'probe'
        if (sub !== 'probe') { log.error('Cú pháp: host <probe>'); return EXIT.FATAL }
        return (await import('../src/cli/host.mjs')).run(cfg, { flags, opts })
      }
      case 'probe': return (await import('../src/cli/probe.mjs')).run(cfg, { flags, opts, rest })
      case 'selftest': return (await import('../src/cli/selftest.mjs')).runSelftest(cfg).then((r) => {
        for (const it of r.results) log.raw(`${it.ok ? 'OK  ' : 'FAIL'} ${it.name}${it.detail ? '  ' + it.detail : ''}`)
        log.raw(r.ok ? '\nselftest PASS' : '\nselftest FAIL')
        return r.ok ? EXIT.OK : EXIT.ACTION
      })
      case 'install': return (await import('../src/cli/install.mjs')).run(cfg, { flags, opts })
      case 'ensure': return (await import('../src/cli/ensure.mjs')).run(cfg, { flags, opts })
      case 'rollback': return (await import('../src/cli/rollback.mjs')).run(cfg, { flags, opts })
      case 'uninstall': return (await import('../src/cli/uninstall.mjs')).run(cfg, { flags, opts })
      case 'reanchor': return (await import('../src/cli/reanchor.mjs')).run(cfg, { flags, opts })
      case 'rules': return (await import('../src/cli/rules.mjs')).run(cfg, { flags, opts, rest })
      case 'armor': return (await import('../src/cli/armor.mjs')).run(cfg, { flags, opts, rest })
      case 'divert': return (await import('../src/cli/divert.mjs')).run(cfg, { flags, opts, rest })
      case 'scrub': return (await import('../src/cli/scrub.mjs')).run(cfg, { flags, opts, rest })
      case 'update': return (await import('../src/cli/update.mjs')).run(cfg, { flags, opts, rest })
      case 'app': return (await import('../src/cli/app.mjs')).run(cfg, { flags, opts, rest })
      case 'badge': return (await import('../src/cli/badge.mjs')).run(cfg, { flags, opts, rest })
      case 'hud': return (await import('../src/cli/hud.mjs')).run(cfg, { flags, opts, rest })
      default:
        log.error('Lệnh không hợp lệ: ' + cmd); log.raw(USAGE); return EXIT.FATAL
    }
  } finally {
    // Luôn giải phóng khóa tiến trình dù lệnh thành công hay ném lỗi
    if (releaseLock) releaseLock()
  }
}

main(process.argv.slice(2))
  .then((code) => { process.exitCode = code ?? EXIT.OK })
  .catch((e) => {
    if (e instanceof ArgError) { log.error(e.message); log.raw(USAGE); process.exitCode = EXIT.FATAL; return }
    log.error(e?.stack || e?.message || String(e))
    process.exitCode = EXIT.FATAL
  })

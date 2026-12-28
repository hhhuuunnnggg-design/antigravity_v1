// Lệnh `rules`: kiểm toán hoặc tháo bỏ tệp quy tắc L1 (`AGENTS.md`).
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { audit, ruleFile, MARKER } from '../layers/rules.mjs'
import { atomicWrite, exists, readText } from '../util/fs.mjs'

/** Thực thi lệnh con `agarmor rules <audit|disarm>` */
export function run(cfg, { flags, rest }) {
  const sub = rest[0] || 'audit'
  if (sub === 'audit') {
    const a = audit(cfg)
    if (flags.json) { console.log(JSON.stringify(a, null, 2)); return EXIT.OK }
    log.raw(JSON.stringify(a, null, 2))
    return EXIT.OK
  }
  if (sub === 'disarm') {
    const p = ruleFile(cfg)
    if (!exists(p)) { log.warn('Tệp quy tắc không tồn tại'); return EXIT.ACTION }
    const t = readText(p)
    if (!t.startsWith(MARKER)) { log.warn('Không có dấu hiệu của agarmor, giữ nguyên không sửa'); return EXIT.OK }
    log.info('Tháo bỏ ' + p + ' (toàn bộ tệp do agarmor ghi, xóa trắng hoặc dùng rollback để khôi phục bản sao lưu)')
    if (!flags.apply) { log.warn('dry-run; thêm --apply để thực thi'); return EXIT.ACTION }
    atomicWrite(p, '')
    log.ok('Đã tháo bỏ quy tắc')
    return EXIT.OK
  }
  log.error('Cú pháp: rules <audit|disarm>')
  return EXIT.FATAL
}

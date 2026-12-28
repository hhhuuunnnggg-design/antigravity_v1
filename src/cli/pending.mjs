// Module giữ chỗ cho các lệnh chưa triển khai (thông báo rõ ràng thay vì giả vờ thành công).
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'

const PLAN = {
  install: 'S2/S3/S4 — Cài đặt phân lớp (mặc định dry-run)',
  ensure: 'S4 — Tự phục hồi lũy đẳng',
  rollback: 'S4 — Hoàn tác từng lớp',
  uninstall: 'S5 — Gỡ cài đặt toàn bộ',
  reanchor: 'S4 — Quy trình tái định vị điểm neo',
  divert: 'S3 — Proxy chuyển hướng cục bộ',
  rules: 'S2 — Lớp quy tắc L1',
  armor: 'S2 — Bản ghi đè nội dung quy tắc L1',
}

export function run(cfg, cmd, { flags }) {
  const stage = PLAN[cmd] || 'Chưa rõ'
  log.warn(`${cmd}: chưa được triển khai (${stage})`)
  log.info('Các lệnh đã sẵn sàng: status / verify / doctor / host probe / probe bank|measure|alive / selftest')
  return flags.json ? console.log(JSON.stringify({ cmd, implemented: false, stage })) : EXIT.ACTION
}

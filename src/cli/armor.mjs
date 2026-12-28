// Lệnh `armor`: quản lý bản ghi đè nội dung quy tắc L1 (bản tùy chỉnh của người dùng được ưu tiên hơn tệp gốc `assets/armor.md`).
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { bodyOf, overridePath } from '../layers/rules.mjs'
import { atomicWrite, exists, readJson, readText, sha256, writeJson } from '../util/fs.mjs'
import { join } from 'node:path'

const stateOf = (cfg) => join(cfg.stateDir, 'armor-override.json')

/** Thực thi lệnh con `agarmor armor <status|edit|reset>` */
export function run(cfg, { rest }) {
  const sub = rest[0] || 'status'
  if (sub === 'status') {
    const b = bodyOf(cfg)
    const st = readJson(stateOf(cfg), null)
    log.raw(`Nguồn đang dùng: ${b.source}  (${Buffer.byteLength(b.text)}B)`)
    log.raw(`Tệp ghi đè:      ${overridePath(cfg)}  (${exists(overridePath(cfg)) ? 'tồn tại' : 'chưa có'})`)
    if (st?.seedHash) log.raw(`Bản gốc thay đổi: ${sha256(readText(join(cfg.assetsDir, 'armor.md'))) === st.seedHash ? 'không' : 'CÓ'}`)
    return EXIT.OK
  }
  if (sub === 'edit') {
    const ov = overridePath(cfg)
    const seed = join(cfg.assetsDir, 'armor.md')
    if (!exists(ov)) atomicWrite(ov, readText(seed))
    writeJson(stateOf(cfg), { customized: true, seedHash: sha256(readText(seed)), at: new Date().toISOString() })
    log.ok('Đã tạo tệp ghi đè: ' + ov)
    log.info('Sau khi chỉnh sửa xong, hãy chạy `ensure --apply` để triển khai xuống AGENTS.md')
    return EXIT.OK
  }
  if (sub === 'reset') {
    const ov = overridePath(cfg)
    if (exists(ov)) atomicWrite(ov, '')
    writeJson(stateOf(cfg), { customized: false, at: new Date().toISOString() })
    log.ok('Đã xóa bản ghi đè, quay về dùng bản gốc mặc định')
    log.info('Chạy `ensure --apply` để đồng bộ lại tệp AGENTS.md đã triển khai')
    return EXIT.OK
  }
  log.error('Cú pháp: armor <status|edit|reset>')
  return EXIT.FATAL
}

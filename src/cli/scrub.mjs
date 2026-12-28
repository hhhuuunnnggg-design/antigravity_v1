// Lệnh `scrub`: quét và dọn dẹp tàn dư từ các công cụ cũ xung đột (khối quy tắc cũ / thư mục plugin xung đột / khóa plugin lỗi thời), đồng thời tiếp quản vị trí quy tắc toàn cục.
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { scan, install, takeoverGeminiMd } from '../layers/scrub.mjs'

/** Thực thi lệnh con `agarmor scrub <scan|apply>` */
export function run(cfg, { flags, rest }) {
  const sub = rest[0] || 'scan'

  if (sub === 'scan') {
    const st = scan(cfg)
    if (flags.json) { console.log(JSON.stringify(st, null, 2)); return st.pending ? EXIT.ACTION : EXIT.OK }
    for (const b of st.ruleBlocks) log.raw(`Khối quy tắc cũ  ${b.tag}  ${b.file}`)
    for (const d of st.conflictDirs) log.raw(`Thư mục xung đột ${d}`)
    for (const k of st.zombieKeys) log.raw(`Khóa plugin thừa ${k}`)
    log.raw(st.pending ? `Cần xử lý ${st.pending} mục` : 'Sạch sẽ')
    return st.pending ? EXIT.ACTION : EXIT.OK
  }

  if (sub === 'apply') {
    const r = install(cfg, { apply: true })
    const t = takeoverGeminiMd(cfg, { apply: true })
    if (!r.ok || !t.ok) return EXIT.ACTION
    log.ok(r.changed ? 'Đã dọn dẹp xong' : 'Không có tàn dư')
    return EXIT.OK
  }

  log.error('Cú pháp: scrub <scan|apply>')
  return EXIT.FATAL
}

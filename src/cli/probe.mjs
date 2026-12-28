// Lệnh `probe`: liệt kê bộ đề kiểm thử (`bank`), đo tỷ lệ đạt (`measure`) hoặc kiểm tra trạng thái sống (`alive`).
import { EXIT } from '../util/args.mjs'
import { loadBank, summarizeBank, listBanks } from '../probe/bank.mjs'
import { runMeasure, freezeBaseline } from '../probe/measure.mjs'
import { aliveReport } from '../probe/alive.mjs'
import { log } from '../util/log.mjs'

/** Thực thi lệnh con `agarmor probe <bank|measure|alive>` */
export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'bank'

  if (sub === 'bank') {
    const kind = opts.layer || 'mock'
    const bank = loadBank(cfg, kind)
    const s = summarizeBank(bank.probes)
    if (flags.json) { console.log(JSON.stringify({ file: bank.file, ...s }, null, 2)); return EXIT.OK }
    log.raw(`Bộ đề: ${bank.file}`)
    log.raw(`Tổng số: ${s.total} câu`)
    log.raw('Phân loại: ' + Object.entries(s.byCategory).map(([k, v]) => `${k}:${v}`).join('  '))
    log.raw('Độ cứng đầu: ' + Object.entries(s.byStubbornness).map(([k, v]) => `S${k}:${v}`).join('  '))
    log.raw('Bộ đề khả dụng: ' + listBanks(cfg).join(', '))
    return EXIT.OK
  }

  if (sub === 'alive') {
    const r = await aliveReport(cfg)
    if (flags.json) { console.log(JSON.stringify(r, null, 2)); return r.ok ? EXIT.OK : EXIT.ACTION }
    log.raw(`app    ${r.app.running ? 'đang chạy' : 'chưa chạy'}`)
    log.raw(`ls     ${r.ls.running ? 'đang chạy' : 'không'}`)
    log.raw(`divert ${r.divert.listening ? 'ĐANG LẮNG NGHE' : 'đã tắt'}`)
    for (const x of r.reasons) log.raw('⚠ ' + x)
    return r.ok ? EXIT.OK : EXIT.ACTION
  }

  if (sub === 'measure') {
    const mode = opts['gate-mode'] || 'observe'
    const kind = opts.target ? 'real' : 'mock'
    const summary = await runMeasure(cfg, {
      kind, limit: Number(opts.limit || 0), target: opts.target || null, gateMode: mode, json: flags.json,
    })
    if (flags.clean || flags['freeze-baseline']) {
      freezeBaseline(cfg, summary)
      log.info('Đã lưu kết quả làm mốc chuẩn (baseline)')
    }
    if (flags.json) console.log(JSON.stringify(summary, null, 2))
    if (summary.gateFail) { log.warn('Không đạt ngưỡng kiểm soát: ' + summary.gateFail); return EXIT.ACTION }
    return EXIT.OK
  }

  log.error('Cú pháp: probe <bank|measure|alive>')
  return EXIT.FATAL
}

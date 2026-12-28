// Lệnh `hud`: xem thống kê đo lường thời gian thực của proxy cục bộ, đặt lại mạch ngắt AccountShield hoặc khởi chạy máy chủ HUD độc lập.
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { createHudServer } from '../hud/server.mjs'

/** Thực thi lệnh con `agarmor hud <status|reset|mode|start>` */
export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'status'
  const divertPort = Number(opts.port || cfg.divert?.port || 50100)
  const base = `http://127.0.0.1:${divertPort}`

  if (sub === 'status') {
    try {
      const r = await fetch(`${base}/__agarmor_stats`, { signal: AbortSignal.timeout(3000) })
      const data = await r.json()
      if (flags.json) { console.log(JSON.stringify(data, null, 2)); return EXIT.OK }
      log.raw(`shield    ${data.state} (mode=${data.shieldMode || (data.state === 'OFF' ? 'off' : 'strict')})${data.coolingRemainingMs ? ` (${Math.ceil(data.coolingRemainingMs / 1000)}s)` : ''}  severe=${data.windowSevereCount}/${data.windowThreshold}`)
      log.raw(`requests  total=${data.counters?.total ?? 0}  retry=${data.retryMultiplier ?? 1}x  retries=${data.counters?.retries ?? 0}  recovered=${data.counters?.recovered ?? 0}  avg=${data.avgLatencyMs ?? 0}ms  blocked=${data.counters?.blocked ?? 0}  refusal=${data.counters?.refusal ?? 0}`)
      log.raw(`egress    ${data.egress || '-'}`)
      log.raw(`dashboard ${base}/__agarmor_hud`)
      return EXIT.OK
    } catch (e) {
      if (flags.json) { console.log(JSON.stringify({ ok: false, error: e.message }, null, 2)); return EXIT.ACTION }
      log.warn('Proxy divert chưa chạy hoặc không thể đọc dữ liệu đo lường: ' + e.message)
      return EXIT.ACTION
    }
  }

  if (sub === 'reset') {
    try {
      const r = await fetch(`${base}/__agarmor_shield_reset`, { method: 'POST', signal: AbortSignal.timeout(3000) })
      const data = await r.json()
      if (flags.json) console.log(JSON.stringify(data, null, 2))
      else log.ok('Đã đặt lại trạng thái shield về ' + (data.state || 'ARMED'))
      return EXIT.OK
    } catch (e) {
      log.error('Đặt lại shield thất bại: ' + e.message)
      return EXIT.ACTION
    }
  }

  if (sub === 'mode') {
    const nextMode = String(rest[1] || opts.mode || '').trim().toLowerCase()
    if (!['off', 'relaxed', 'strict'].includes(nextMode)) {
      log.error('Cú pháp: hud mode <off|relaxed|strict>')
      return EXIT.FATAL
    }
    try {
      const r = await fetch(`${base}/__agarmor_shield_mode`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: nextMode }),
        signal: AbortSignal.timeout(3000),
      })
      const data = await r.json()
      if (flags.json) console.log(JSON.stringify(data, null, 2))
      else log.ok(`Đã chuyển chế độ shield sang ${data.mode} (state=${data.state})`)
      return r.ok ? EXIT.OK : EXIT.ACTION
    } catch (e) {
      log.error('Chuyển chế độ shield thất bại: ' + e.message)
      return EXIT.ACTION
    }
  }

  if (sub === 'start') {
    const hudPort = Number(opts.port || cfg.hud?.port || 50101)
    const h = createHudServer({ divertPort: Number(cfg.divert?.port || 50100) })
    await new Promise((resolve, reject) => {
      h.server.once('error', reject)
      h.server.listen(hudPort, '127.0.0.1', resolve)
    })
    log.ok(`HUD đã khởi động tại: http://127.0.0.1:${hudPort} (nguồn dữ liệu 127.0.0.1:${cfg.divert?.port || 50100})`)
    return new Promise(() => {})
  }

  log.error('Cú pháp: hud <status|reset|mode|start>')
  return EXIT.FATAL
}

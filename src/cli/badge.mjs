// Lệnh `badge`: kiểm tra hoặc đẩy trực tiếp huy hiệu góc qua CDP (Chrome DevTools Protocol).
// Lưu ý: `push` chỉ dùng để hiển thị ngay trên cửa sổ đang mở; bản chính thức vẫn được tiêm bền vững trong `app.asar`.
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { badgeJsFor, MARK, TEXT } from '../layers/badge.mjs'
import { openAsar, readEntry } from '../host/asar/read.mjs'
import { existsSync } from 'node:fs'

const CDP = (cfg) => Number(cfg?.badge?.cdp) || 9222

/**
 * Dò cổng CDP để phân biệt trang của Antigravity (`127.0.0.1`) với trình duyệt khác (như Chrome).
 * @param {object} cfg - Cấu hình hiện tại
 */
export async function probeCdp(cfg) {
  const port = CDP(cfg)
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) })
    const list = await res.json()
    const allPages = Array.isArray(list) ? list.filter((t) => t && t.type === 'page') : []
    // Từ bản 2.41.1 trang dùng http://127.0.0.1:<port>, bản 2.39 trở về trước dùng https -> chấp nhận cả hai
    const hostPages = allPages.filter((t) => /^https?:\/\/127\.0\.0\.1/.test(String(t.url)))
    const foreignPages = allPages.filter((t) => !/^https?:\/\/127\.0\.0\.1/.test(String(t.url)))
    return { open: true, port, hostPages, foreignPages }
  } catch {
    return { open: false, port, hostPages: [], foreignPages: [] }
  }
}

/** Thực thi biểu thức JavaScript trên một trang CDP qua WebSocket */
function evaluate(target, expression) {
  return new Promise((resolve) => {
    let settled = false
    const ws = new WebSocket(target.webSocketDebuggerUrl)
    const done = (v) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { ws.close() } catch {}
      resolve(v)
    }
    const timer = setTimeout(() => done('timeout'), 6000)
    timer.unref?.()
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }))
    ws.onmessage = (m) => { try { const j = JSON.parse(m.data); if (j.id === 1) done(j.result?.result?.value) } catch {} }
    ws.onerror = () => done('ws-error')
    ws.onclose = () => done('ws-closed')
  })
}

/** Thực thi lệnh con `agarmor badge <status|push|check>` */
export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'status'
  const inAsar = existsSync(cfg.asarPath)
    ? (readEntry(openAsar(cfg.asarPath), '/dist/main.js')?.toString('utf8') || '').includes(MARK)
    : false

  if (sub === 'status') {
    const cdp = await probeCdp(cfg)
    const out = { inAsar, cdp: cdp.open ? cdp.port : null, foreignCdp: cdp.open && !cdp.hostPages.length && cdp.foreignPages.length > 0, pages: [] }
    for (const p of cdp.hostPages) {
      out.pages.push({ url: p.url, found: await evaluate(p, `!!document.getElementById('agarmor-badge')`) })
    }
    if (flags.json) { console.log(JSON.stringify(out, null, 2)); return EXIT.OK }
    log.raw('Đã tiêm trong app.asar: ' + (inAsar ? 'Có' : 'Không'))
    if (!cdp.open) log.raw(`CDP chưa mở (để kiểm tra trực tiếp hãy chạy: app restart --cdp=${cdp.port})`)
    else if (out.foreignCdp) log.raw(`Cổng CDP ${cdp.port} đang bị trình duyệt khác chiếm dụng (không phải Antigravity, ví dụ ${String(cdp.foreignPages[0].url || '').slice(0, 60)})`)
    for (const p of out.pages) log.raw(`  ${p.found ? 'Có' : 'Không'}  ${p.url.slice(0, 60)}`)
    return EXIT.OK
  }

  if (sub === 'push') {
    const cdp = await probeCdp(cfg)
    if (!cdp.open) { log.error(`CDP chưa mở: hãy chạy app restart --cdp=${cdp.port} trước`); return EXIT.ACTION }
    if (!cdp.hostPages.length) {
      log.warn(cdp.foreignPages.length
        ? `Cổng CDP ${cdp.port} đang bị trình duyệt khác chiếm dụng, có thể cấu hình badge.cdp trong agarmor.config.json`
        : 'Không có trang nào khả dụng để tiêm huy hiệu')
      return EXIT.ACTION
    }
    for (const p of cdp.hostPages) {
      await evaluate(p, badgeJsFor(cfg))
      const ok = await evaluate(p, `!!document.getElementById('agarmor-badge')`)
      log[ok ? 'ok' : 'warn'](`${ok ? 'Đã tiêm' : 'Sau khi tiêm vẫn không tìm thấy'}  ${p.url.slice(0, 60)}`)
    }
    return EXIT.OK
  }

  if (sub === 'check') {
    const cdp = await probeCdp(cfg)
    const foreignCdp = cdp.open && !cdp.hostPages.length && cdp.foreignPages.length > 0
    const out = { inAsar, cdp: cdp.open ? cdp.port : null, foreignCdp, mode: 'live', pages: [], pass: false }
    for (const p of cdp.hostPages) {
      const raw = await evaluate(p, `(async () => {
        const d0 = document.getElementById('agarmor-badge')
        if (!d0) return JSON.stringify({ has: false })
        await new Promise((r) => setTimeout(r, 700)) // Chờ hiệu ứng xuất hiện kết thúc để đo tọa độ chính xác
        const d = document.getElementById('agarmor-badge')
        if (!d) return JSON.stringify({ has: false, vanished: true })
        // Khi cửa sổ bị thu nhỏ/che khuất, rAF và animation bị đóng băng ở opacity:0 -> kết thúc animation trước khi đo
        try { for (const a of d.getAnimations()) a.finish() } catch {}
        const r = d.getBoundingClientRect(), cs = getComputedStyle(d)
        const inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return JSON.stringify({ has: true, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
                 inside, covered: at !== d && !d.contains(at),
                 visible: cs.visibility === 'visible' && (Number(cs.opacity) > 0.3 || document.visibilityState === 'hidden'),
                 hiddenPage: document.visibilityState === 'hidden', text: d.textContent })
      })()`)
      let parsed = {}
      try { parsed = JSON.parse(raw) } catch { parsed = { err: String(raw) } }
      out.pages.push({ url: p.url, ...parsed })
    }
    if (out.pages.length > 0) {
      out.pass = Boolean(inAsar) &&
        out.pages.every((p) => p.has && p.inside && !p.covered && p.visible && String(p.text || '').trim() === TEXT)
    } else if (!cdp.open || foreignCdp) {
      // Khởi động bình thường không mở CDP hoặc cổng bị Chrome chiếm: nếu đã tiêm trong asar thì cho qua kiểm tra tĩnh
      out.mode = 'static'
      out.pass = Boolean(inAsar)
    }
    if (flags.json) { console.log(JSON.stringify(out, null, 2)); return out.pass ? EXIT.OK : EXIT.ACTION }
    log.raw('Đã tiêm trong app.asar: ' + (inAsar ? 'Có' : 'Không'))
    if (!cdp.open) {
      log.raw(`CDP chưa mở (khởi động thường không mở cổng ${cdp.port}; muốn kiểm tra render trực tiếp hãy chạy app restart --cdp=${cdp.port})`)
    } else if (foreignCdp) {
      log.raw(`Cổng CDP ${cdp.port} đang bị trình duyệt khác chiếm dụng (ví dụ ${String(cdp.foreignPages[0].url || '').slice(0, 50)}; có thể đổi badge.cdp trong agarmor.config.json)`)
    }
    for (const p of out.pages) {
      const state = p.has ? (p.inside && !p.covered && p.visible ? 'Hiển thị tốt' : `Bất thường inside=${p.inside} covered=${p.covered} visible=${p.visible}`) : 'Thiếu'
      log.raw(`  ${state}  ${p.url.slice(0, 60)}${p.rect ? '  rect=' + p.rect.join(',') : ''}`)
    }
    log.raw(out.pass
      ? (out.mode === 'static' ? 'Kiểm tra huy hiệu PASS (kiểm tra tĩnh: đã tiêm trong app.asar; chưa kết nối CDP nên bỏ qua lớp render)' : 'Kiểm tra huy hiệu PASS')
      : 'Kiểm tra huy hiệu FAIL')
    return out.pass ? EXIT.OK : EXIT.ACTION
  }

  log.error('Cú pháp: badge <status|push|check>')
  return EXIT.FATAL
}

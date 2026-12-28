// Huy hiệu góc + watermark nền: tiêm vào tiến trình chính Electron một đoạn mã "chèn UI mỗi khi trang tải xong"
//
// Lý do không đi qua CDP: ứng dụng chủ mặc định không mở cổng 9222, muốn mở phải sửa lối tắt. Tiến trình chính
// đã có sẵn hook web-contents-created / did-finish-load, không cần mở cổng bên ngoài.
//
// Chống mất UI (kinh nghiệm thực tế): nếu chỉ gắn did-finish-load một lần, khi SPA render lại hoặc tải lại trang sẽ bị mất.
// Hiện dùng 4 thời điểm sự kiện + 5 lần polling chèn bù, đồng thời xử lý cả các cửa sổ đã mở trước khi đăng ký hook.
import { readEntry } from '../host/asar/read.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MARK = '/* agarmor-badge v18 */'
export const OLD_MARKS = [
  '/* agarmor-badge v1 */', '/* agarmor-badge v2 */', '/* agarmor-badge v3 */', '/* agarmor-badge v4 */',
  '/* agarmor-badge v5 */', '/* agarmor-badge v6 */', '/* agarmor-badge v7 */', '/* agarmor-badge v8 */',
  '/* agarmor-badge v9 */', '/* agarmor-badge v10 */', '/* agarmor-badge v11 */', '/* agarmor-badge v12 */',
  '/* agarmor-badge v13 */', '/* agarmor-badge v14 */', '/* agarmor-badge v15 */', '/* agarmor-badge v16 */',
  '/* agarmor-badge v17 */', MARK,
]
export const TEXT = 'Nguyễn Đình Hùng'
export const SOURCE = 'https://openorigin.link/'
export const TARGET_ENTRY = '/dist/main.js'
// Từ phiên bản 2.41.1 trở đi, trang tiến trình render là http://127.0.0.1:<port> (bản 2.39 trở về trước là https).
// Nếu chỉ nhận https thì toàn bộ trang sẽ bị bỏ qua — huy hiệu góc sẽ không bao giờ được tiêm vào, nên ở đây cho phép cả hai.
export const HUB_RE = '^https?:\\/\\/127\\.0\\.0\\.1'

const HERE = dirname(fileURLToPath(import.meta.url))
const B64_PATH = join(HERE, '..', '..', 'assets', 'logo-neon-wm.b64')

/** Ảnh watermark nền (base64 webp, nền trong suốt) */
export function logoSrc() {
  if (!existsSync(B64_PATH)) return ''
  return 'data:image/webp;base64,' + readFileSync(B64_PATH, 'utf8').trim()
}

/**
 * Tạo đoạn script tiêm vào tiến trình render.
 * watermark=false chỉ giữ huy hiệu góc: không chèn nút watermark và cũng không đặt nền ứng dụng thành trong suốt
 * (đặt nền trong suốt chỉ để làm lộ watermark; khi tắt watermark bắt buộc phải dừng cùng lúc, tránh chữ bị nổi lên nền cửa sổ).
 */
export const badgeJs = (logoSrcUrl = '', { watermark = false } = {}) => {
  // Style liên quan tới watermark: phần thân watermark + đặt nền ứng dụng thành trong suốt (điều kiện để watermark hiển thị ra)
  const wmCss = watermark
    ? [
      /* Watermark nền: dùng ảnh logo gốc, căn giữa toàn cửa sổ; đặt phía sau nội dung (z=-1) để hiện ra sau khi nền trắng của ứng dụng được làm trong suốt */
      '#agarmor-watermark{position:fixed;left:0;top:0;display:flex;align-items:center;justify-content:center;',
      'pointer-events:none;z-index:-1;user-select:none;transition:none;overflow:hidden}',
      '#agarmor-watermark img{width:auto;max-width:100%;max-height:100%;height:auto;',
      'opacity:.8;image-rendering:-webkit-optimize-contrast}',
      '#agarmor-watermark span{white-space:nowrap;font-family:system-ui,"Segoe UI","Microsoft YaHei",sans-serif;',
      'font-weight:900;font-style:italic;color:#3CFF2E;opacity:.7;',
      'text-shadow:0 0 22px rgba(60,255,46,.75),0 0 60px rgba(60,255,46,.45)}',
      /* Ẩn nền trắng / màu nền panel mặc định của ứng dụng để logo làm nền */
      'html,body{background:transparent!important}',
      '.agy-home{background:transparent!important}',
      /* Ẩn luôn biểu tượng chữ A màu xám mặc định của ứng dụng để nền chỉ giữ lại logo của ta */
      'svg.home-greeting-mark{display:none!important}',
    ].join('')
    : ''

  return `(() => {
  const V = 24
  const WM = ${watermark ? 'true' : 'false'}
  const LOGO = ${JSON.stringify(watermark ? logoSrcUrl : '')}

  // Đặt style và watermark trước chốt kiểm tra phiên bản: khi nâng cấp style vẫn phải cập nhật được vào thẻ style hiện có
  const ensureStyles = () => {
    try {
      let st = document.getElementById('agarmor-badge-style')
      if (!st) {
        st = document.createElement('style')
        st.id = 'agarmor-badge-style'
        document.documentElement.appendChild(st)
      }
      st.textContent = [
        /* Huy hiệu góc: nền trắng + chữ xanh lá, đơn sắc, không dùng màu neon */
        '#agarmor-badge{display:inline-flex;align-items:center;gap:6px;padding:5px 13px;border-radius:999px;white-space:nowrap;',
        'background:#ffffff;color:#12b76a;border:1px solid rgba(18,183,106,.55);',
        'font:700 13px/1.5 system-ui,"Segoe UI",sans-serif;letter-spacing:.6px;cursor:pointer;user-select:none;',
        'box-shadow:0 2px 10px rgba(0,0,0,.16);transition:transform .16s ease,box-shadow .16s ease}',
        '#agarmor-badge:hover{transform:translateY(-1px);box-shadow:0 4px 16px rgba(18,183,106,.35)}',
        '#agarmor-badge .ag-dot{width:6px;height:6px;border-radius:50%;background:#12b76a}',
        ${JSON.stringify(wmCss)}
      ].join('')
    } catch (e) {}
  }
  const ensureWatermark = () => {
    if (!WM) {
      try {
        const old = document.getElementById('agarmor-watermark')
        if (old) old.remove()
      } catch (e) {}
      return
    }
    try {
      let w = document.getElementById('agarmor-watermark')
      if (!w) {
        w = document.createElement('div')
        w.id = 'agarmor-watermark'
        document.documentElement.appendChild(w)
      }
      // Phiên bản không khớp / sai loại nút con (bản cũ có thể để lại span hoặc img) -> dựng lại toàn bộ
      const wantImg = Boolean(LOGO)
      const first = w.firstElementChild
      const ok = w.dataset.v === String(V) && first && ((wantImg && first.tagName === 'IMG') || (!wantImg && first.tagName === 'SPAN'))
      if (ok) return
      w.textContent = ''
      if (wantImg) {
        const img = document.createElement('img')
        img.src = LOGO
        img.alt = ''
        img.draggable = false
        w.appendChild(img)
      } else {
        const s = document.createElement('span')
        s.textContent = '${TEXT}'
        w.appendChild(s)
      }
      w.dataset.v = String(V)
    } catch (e) {}
  }
  ensureStyles()
  ensureWatermark()

  const EXIST = document.getElementById('agarmor-badge')
  if (EXIST && window.__agarmorBadgeV === V) return false
  const d = EXIST || document.createElement('div')
  d.id = 'agarmor-badge'
  d.innerHTML = '<span class="ag-dot"></span><span>${TEXT}</span>'
  d.title = '${TEXT} · ${SOURCE}'
  Object.assign(d.style, {
    position: 'fixed', left: '0px', top: '0px', right: 'auto', bottom: 'auto', zIndex: '2147483001',
  })
  d.onclick = () => { try { window.open(${JSON.stringify(SOURCE)}, '_blank') } catch (e) {} }
  // Gắn vào documentElement thay vì body: màn hình đầu của SPA có thể thay thế toàn bộ nút con của body
  if (!d.isConnected) document.documentElement.appendChild(d)
  window.__agarmorBadgeV = V
  try { d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }) } catch (e) {}

  // Tìm ô nhập liệu: contenteditable / textarea / role=textbox, chọn phần tử ở nửa dưới khung nhìn, gần giữa và có diện tích lớn nhất
  const findAnchor = () => {
    const sel = '[contenteditable="true"], textarea, [role="textbox"]'
    let best = null, bestArea = 0
    const cx = innerWidth / 2
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect()
      if (r.width < 40 || r.height < 8) continue
      if (r.top < innerHeight * 0.45) continue
      if (Math.abs(r.left + r.width / 2 - cx) > innerWidth * 0.35) continue
      const a = r.width * r.height
      if (a > bestArea) { bestArea = a; best = el }
    }
    if (!best) return null
    let card = best, guard = 0
    while (card.parentElement && guard++ < 4) {
      const pr = card.parentElement.getBoundingClientRect()
      if (pr.width > card.getBoundingClientRect().width * 1.05) card = card.parentElement
      else break
    }
    return card
  }

  // Đặt nền toàn màn hình mặc định của ứng dụng thành trong suốt (chỉ chạm phần tử gần phủ kín màn hình, không chạm thẻ card và panel nhỏ)
  const hideAppBackground = () => {
    if (!WM) return
    try {
      const vw = innerWidth, vh = innerHeight
      const mine = document.getElementById('agarmor-watermark')
      // Chạy nhiều lượt: làm trong suốt lớp này thì lớp kế tiếp bên dưới mới lộ ra
      for (let pass = 0; pass < 3; pass++) {
        for (const el of document.querySelectorAll('body, body *')) {
          if (el === mine || (mine && mine.contains(el))) continue
          if (el.dataset.agarmorBg === '1') continue
          const r = el.getBoundingClientRect()
          if (r.width < vw * 0.7 || r.height < vh * 0.7) continue
          const cs = getComputedStyle(el)
          const bg = cs.backgroundColor
          if (bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') continue
          el.style.setProperty('background-color', 'transparent', 'important')
          el.style.setProperty('background-image', 'none', 'important')
          el.dataset.agarmorBg = '1'
        }
      }
      if (document.documentElement) document.documentElement.style.setProperty('background-color', 'transparent', 'important')
    } catch (e) {}
  }

  const place = () => {
    if (!d.isConnected) document.documentElement.appendChild(d) // Gắn lại nếu bị SPA xóa mất
    ensureWatermark()
    hideAppBackground()

    // Căn watermark theo chính giữa **cửa sổ** (nền luôn ở chính giữa cửa sổ, không dịch chuyển theo thanh bên / ô nhập)
    if (WM) {
      const wm = document.getElementById('agarmor-watermark')
      const span = wm && wm.firstElementChild
      if (wm && span) {
        wm.style.left = '0px'
        wm.style.top = '0px'
        wm.style.width = innerWidth + 'px'
        wm.style.height = innerHeight + 'px'
        const size = Math.max(56, Math.min(innerWidth * 0.20, innerHeight * 0.36))
        span.style.fontSize = Math.round(size) + 'px'
      }
    }

    const br = d.getBoundingClientRect()
    const bw = br.width || 72, bh = br.height || 24
    const a = findAnchor()
    let left, top
    if (a) {
      const r = a.getBoundingClientRect()
      left = r.left + r.width / 2 - bw / 2
      top = r.top - bh - 8
    } else {
      left = innerWidth / 2 - bw / 2
      top = innerHeight - bh - 60
    }
    left = Math.max(6, Math.min(left, innerWidth - bw - 6))
    top = Math.max(6, Math.min(top, innerHeight - bh - 6))
    d.style.left = Math.round(left) + 'px'
    d.style.top = Math.round(top) + 'px'
  }

  place()
  requestAnimationFrame(place); setTimeout(place, 240); setTimeout(place, 900)
  if (!window.__agarmorBadgeWatch) {
    window.__agarmorBadgeWatch = 1
    addEventListener('resize', place, { passive: true })
    addEventListener('scroll', place, { passive: true, capture: true })
    try { new ResizeObserver(place).observe(document.body) } catch (e) {}
    try {
      new MutationObserver(() => requestAnimationFrame(place))
        .observe(document.documentElement, { childList: true, subtree: true })
    } catch (e) {}
    setInterval(place, 1200)
  }
})()`
}

/** Tương thích cách gọi cũ (mặc định chỉ giữ huy hiệu góc, không chèn watermark nền) */
export const BADGE_JS = badgeJs('', { watermark: false })

/** Sinh mã theo cấu hình: divert/badge dùng chung một config, watermark mặc định tắt (chỉ bật khi watermark.enabled === true) */
export const badgeJsFor = (cfg) => {
  const wm = cfg?.watermark?.enabled === true
  return badgeJs(wm ? logoSrc() : '', { watermark: wm })
}

/** Phía tiến trình chính: 4 thời điểm sự kiện + polling chèn bù + xử lý các cửa sổ đang mở sẵn */
export function badgeBlock(opts = {}) {
  const wm = opts?.watermark === true
  const js = JSON.stringify(badgeJs(wm ? logoSrc() : '', { ...opts, watermark: wm }))
  const re = "/^https?:\\/\\/127\\.0\\.0\\.1/"
  return [
    MARK,
    'try {',
    "  const { app: _agApp, webContents: _agWcApi } = require('electron')",
    '  const _agDbg = (m) => { try { require("fs").appendFileSync(process.env.AGARMOR_BADGE_DEBUG || require("path").join(require("os").tmpdir(), "agarmor-badge.log"), Date.now() + " " + m + "\\n") } catch (e) {} }',
    '  const _agPut = (_wc) => {',
    '    _agDbg("put called")',
    '    if (!_wc || (_wc.isDestroyed && _wc.isDestroyed())) { _agDbg("skip destroyed"); return }',
    '    const u = (_wc.getURL && _wc.getURL()) || ""',
    '    _agDbg("url=" + u.slice(0, 60))',
    '    if (!' + re + '.test(u)) { _agDbg("skip url"); return }',
    '    _agDbg("injecting")',
    '    const run = () => { try { _wc.executeJavaScript(' + js + ').then(() => _agDbg("resolved")).catch((e) => _agDbg("rejected " + (e && e.message))) } catch (e) { _agDbg("throw " + e.message) } }',
    '    run()',
    '    let n = 0',
    '    const t = setInterval(() => { n++; run(); if (n >= 5) clearInterval(t) }, 1500)',
    '    t.unref && t.unref()',
    '  }',
    '  _agApp.on("web-contents-created", (_e, _wc) => {',
    '    _agDbg("hook fired")',
    '    for (const ev of ["dom-ready", "did-finish-load", "did-navigate", "did-frame-finish-load"]) {',
    '      _wc.on(ev, () => _agPut(_wc))',
    '    }',
    '  })',
    '  _agApp.whenReady().then(() => {',
    '    for (const wc of _agWcApi.getAllWebContents()) _agPut(wc)',
    '  }).catch(() => {})',
    "} catch (e) { console.error('[agarmor-badge]', e && e.message) }",
    '',
  ].join('\n')
}

/** Kiểm tra khối huy hiệu góc đã tiêm có khớp công tắc watermark mong muốn hay không */
export function badgeMatchesWatermark(text, watermark = false) {
  if (!text || !text.includes(MARK)) return false
  const i = text.lastIndexOf(MARK)
  const tail = text.slice(i)
  const want = watermark === true ? 'const WM = true' : 'const WM = false'
  return tail.includes(want)
}

/** Tiêm lũy đẳng: nếu đã là bản hiện tại và khớp công tắc watermark thì bỏ qua (noop); nếu là bản cũ hoặc đổi công tắc thì cắt đuôi cũ rồi nối bản mới */
export function injectBadge(asar, mainPath = TARGET_ENTRY, opts = {}) {
  const src = readEntry(asar, mainPath)
  if (!src) return { ok: false, why: 'main-missing' }
  const text = src.toString('utf8')
  const wantWm = opts?.watermark === true
  if (text.includes(MARK) && badgeMatchesWatermark(text, wantWm)) return { ok: true, changed: false, path: mainPath }

  let base = text
  for (const old of OLD_MARKS) {
    const i = base.lastIndexOf(old)
    if (i >= 0) { base = base.slice(0, i).replace(/\s+$/, '') + '\n'; break }
  }
  return { ok: true, changed: true, path: mainPath, upgraded: base !== text, override: Buffer.from(base + badgeBlock(opts), 'utf8') }
}

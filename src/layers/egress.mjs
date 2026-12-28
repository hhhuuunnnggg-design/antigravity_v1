// Đường đi đầu ra (egress): xác định tuyến mạng khi divert gửi yêu cầu tới máy chủ đích.
//
// Bối cảnh sự cố (cơ chế chẩn đoán từng ghi nhận trên diễn đàn cũng áp dụng cho kho này):
//   Sau khi app.asar đổi `--cloud_code_endpoint` về máy cục bộ, các **yêu cầu tài khoản** như `loadCodeAssist` cũng đi qua proxy này;
//   trước đây proxy chỉ kết nối trực tiếp. Nếu người dùng bật Clash TUN và tắt "System Proxy" của Windows (ProxyEnable=0),
//   kết nối trực tiếp từ Node chưa chắc đi qua TUN -> hết thời gian chờ 15 giây -> lỗi 502 -> ứng dụng kẹt ở bước đổi token OAuth,
//   biểu hiện là "đăng nhập không có mạng". Vì vậy tìm đường ra theo thứ tự "cấu hình -> biến môi trường -> proxy hệ thống -> kết nối trực tiếp" và ghi nhật ký.
import { execFileSync } from 'node:child_process'
import { connect as netConnect } from 'node:net'
import { connect as tlsConnect } from 'node:tls'
import { IS_MAC, IS_WIN, IS_LINUX } from '../util/platform.mjs'

/** Phân tích đầu ra `gsettings` của GNOME (có hoặc không có dấu nháy đơn bao ngoài), chỉ ghép URL proxy khi mode='manual' */
export function parseGnomeProxy(mode, host, port) {
  const unq = (s) => String(s || '').trim().replace(/^'+|'+$/g, '')
  if (unq(mode) !== 'manual') return null
  const h = unq(host)
  const p = Number(unq(port))
  if (!h || !p) return null
  return parseProxyUrl(`http://${h}:${p}`)
}

export const DIRECT = { kind: 'direct', url: '' }

export function parseProxyUrl(raw) {
  if (!raw) return null
  let s = String(raw).trim()
  if (!s) return null
  if (!/^[a-z]+:\/\//i.test(s)) s = 'http://' + s
  try {
    const u = new URL(s)
    if (!/^https?:$/.test(u.protocol)) return null   // Chưa hỗ trợ socks / PAC, trả về null rõ ràng thay vì đoán mò
    if (!u.hostname || !u.port) return null
    return { kind: 'http', url: `${u.protocol}//${u.hostname}:${u.port}` }
  } catch { return null }
}

const defaultExec = (args) => execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, timeout: 3000 })

/** Đọc "proxy hệ thống": Windows đọc Registry Internet Settings, macOS dùng `scutil --proxy`, Linux dùng GNOME `gsettings` (không có desktop thì trả về null). Nếu truyền hàm `run` thì phân tích theo luồng cũ (dùng cho unit test). */
export function systemProxy({ run } = {}) {
  if (!run && IS_MAC) {
    try {
      const out = execFileSync('scutil', ['--proxy'], { encoding: 'utf8', timeout: 3000 })
      const get = (name) => {
        const m = String(out).match(new RegExp('^\\s*' + name + '\\s*:\\s*(.+)$', 'm'))
        return m ? m[1].trim() : ''
      }
      const enabled = get('HTTPSEnable') === '1' || get('HTTPEnable') === '1'
      if (!enabled) return null
      const host = get('HTTPSProxy') || get('HTTPProxy')
      const port = get('HTTPSProxy') ? get('HTTPSPort') : get('HTTPPort')
      if (!host || !port) return null
      return parseProxyUrl(`http://${host}:${port}`)
    } catch { return null }
  }
  if (!run && IS_LINUX) {
    const gget = (schema, key) => {
      try { return execFileSync('gsettings', ['get', schema, key], { encoding: 'utf8', timeout: 2000 }).trim() }
      catch { return '' }
    }
    const mode = gget('org.gnome.system.proxy', 'mode')
    const https = parseGnomeProxy(mode, gget('org.gnome.system.proxy.https', 'host'), gget('org.gnome.system.proxy.https', 'port'))
    if (https) return https
    return parseGnomeProxy(mode, gget('org.gnome.system.proxy.http', 'host'), gget('org.gnome.system.proxy.http', 'port'))
  }
  if (!run && !IS_WIN) return null
  const exec = run || defaultExec
  try {
    const out = exec(['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'])
    const get = (name) => {
      const m = String(out).match(new RegExp(name + '\\s+REG_\\w+\\s+(.+)'))
      return m ? m[1].trim() : ''
    }
    if (get('ProxyEnable') !== '0x1') return null
    const server = get('ProxyServer')
    if (!server) return null
    const part = server.includes('=')
      ? ((server.split(';').find((p) => /^https=/i.test(p)) || server.split(';').find((p) => /^http=/i.test(p)) || '').split('=')[1])
      : server
    return parseProxyUrl(part)
  } catch { return null }
}

/** Biến môi trường đầu ra riêng của agarmor: tách biệt khỏi HTTPS_PROXY của người dùng để tránh chồng proxy */
export const PRIVATE_ENV = 'AGARMOR_UPSTREAM_PROXY'

/** Kiểm tra địa chỉ proxy có đang trỏ vào chính cổng của ta (50100) hay không — nếu trỏ vào chính mình bắt buộc hạ xuống kết nối trực tiếp để tránh vòng lặp */
export function isSelfProxy(p, port = 50100) {
  if (!p?.url) return false
  try {
    const u = new URL(p.url)
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host)) return false
    return Number(u.port || 80) === Number(port)
  } catch { return false }
}

/** Thứ tự ưu tiên: cấu hình tường minh > biến môi trường riêng > HTTPS_PROXY > proxy hệ thống > kết nối trực tiếp (trùng chính mình thì luôn hạ xuống trực tiếp) */
export function resolveEgress(cfg = {}, env = process.env, deps = {}) {
  const port = cfg.divert?.port || 50100
  const explicit = cfg.divert?.proxy
  if (explicit === 'direct' || explicit === false) return { ...DIRECT, why: 'config:direct' }
  const fromCfg = parseProxyUrl(explicit)
  if (fromCfg) return selfGuard({ ...fromCfg, why: 'config' }, port)

  const fromPrivate = parseProxyUrl(env[PRIVATE_ENV])
  if (fromPrivate) return selfGuard({ ...fromPrivate, why: 'private-env' }, port)

  const fromEnv = parseProxyUrl(env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || env.ALL_PROXY || env.all_proxy)
  if (fromEnv) return selfGuard({ ...fromEnv, why: 'env' }, port)

  const fromSys = systemProxy(deps)
  if (fromSys) return selfGuard({ ...fromSys, why: 'system' }, port)

  return { ...DIRECT, why: 'fallback-direct' }
}

function selfGuard(e, port) {
  if (!isSelfProxy(e, port)) return e
  return { ...DIRECT, why: e.why + ':self-loop' }
}

export function describeEgress(e) {
  return e.kind === 'direct' ? `direct(${e.why})` : `${e.url}(${e.why})`
}

/** Cảnh báo nguy cơ chồng proxy: từ bản 2.39 ứng dụng khách tự đọc proxy hệ thống, nếu proxy này cũng đọc theo sẽ thành hai chặng */
export function egressRisk(e) {
  if (e.why === 'env' || e.why === 'system') {
    return `${e.why} 出口可能与客户端自身的系统代理叠车（2.39 起客户端会读系统代理）；不稳就设 ${PRIVATE_ENV} 或 divert.proxy=direct`
  }
  return ''
}

/** Tạo đường hầm TLS tới host:port thông qua HTTP proxy (phương thức CONNECT) */
export function tunnelViaProxy(proxyUrl, host, port, timeoutMs = 20000) {
  const p = new URL(proxyUrl)
  return new Promise((resolve, reject) => {
    const sock = netConnect({ host: p.hostname, port: Number(p.port || 80) })
    let tls = null
    let done = false
    const fail = (e) => {
      if (done) return
      done = true
      clearTimeout(timer)
      try { tls && tls.destroy() } catch {}
      try { sock.destroy() } catch {}
      reject(e)
    }
    const timer = setTimeout(() => fail(new Error('proxy-connect-timeout')), timeoutMs)
    timer.unref && timer.unref()

    sock.on('error', fail)
    sock.on('connect', () => {
      sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Connection: keep-alive\r\n\r\n`)
    })
    let buf = ''
    const onData = (chunk) => {
      buf += chunk.toString('latin1')
      if (!buf.includes('\r\n\r\n')) return
      sock.removeListener('data', onData)
      const line = buf.split('\r\n')[0] || ''
      const m = line.match(/^HTTP\/1\.[01]\s+(\d{3})/)
      const code = m ? Number(m[1]) : 0
      if (code !== 200) { return fail(new Error('proxy-connect-' + (code || 'bad'))) }
      if (done) return
      // Giữ bộ đếm thời gian cho tới khi bắt tay TLS (secureConnect) hoàn tất, tránh bị treo vĩnh viễn khi nút proxy gặp sự cố ở giai đoạn TLS
      tls = tlsConnect({ socket: sock, servername: host })
      tls.on('error', fail)
      tls.once('secureConnect', () => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(tls)
      })
    }
    sock.on('data', onData)
  })
}

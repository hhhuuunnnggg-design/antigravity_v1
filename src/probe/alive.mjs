// Kiểm tra trạng thái sống (liveness probe): xác minh tiến trình host đang chạy, cổng proxy đang lắng nghe và phản hồi HTTP hợp lệ.
import { execFileSync } from 'node:child_process'
import { IS_MAC, IS_LINUX, shortName } from '../util/platform.mjs'

/**
 * Phân tích đầu ra lệnh `tasklist /FO CSV /NH` trên Windows để tránh lỗi nhận diện nhầm
 * thông báo "no tasks" đã bị bản địa hóa theo ngôn ngữ hệ điều hành (Trung/Nhật/Việt/Anh).
 * @param {string} out - Chuỗi stdout từ tasklist
 * @param {string} name - Tên tệp thực thi cần tìm (ví dụ Antigravity.exe)
 * @returns {boolean}
 */
export function parseTasklistCsv(out, name) {
  const prefix = '"' + String(name || '').toLowerCase() + '",'
  return String(out || '').split(/\r?\n/).some((l) => l.trim().toLowerCase().startsWith(prefix))
}

/**
 * Phân tích đầu ra `netstat -ano -p TCP` trên Windows, khớp chính xác cột địa chỉ cục bộ ở trạng thái LISTENING
 * để tránh khớp nhầm chuỗi con (ví dụ :5010 khớp nhầm :50100 hoặc cổng phía remote).
 * @param {string} out - Chuỗi stdout từ netstat
 * @param {number} port - Số cổng cần kiểm tra
 * @returns {{ listening: boolean, line: string|null, pid: number|null }}
 */
export function parseWindowsListening(out, port) {
  const suffix = ':' + Number(port)
  for (const raw of String(out || '').split(/\r?\n/)) {
    const cols = raw.trim().split(/\s+/)
    if (cols.length < 4) continue
    if (!/^TCP$/i.test(cols[0])) continue
    if (!/^LISTENING$/i.test(cols[3])) continue
    if (cols[1].endsWith(suffix)) return { listening: true, line: raw.trim(), pid: Number(cols[4]) || null }
  }
  return { listening: false, line: null, pid: null }
}

/**
 * Phân tích đầu ra `ss -ltnp` trên Linux, khớp chính xác cổng cục bộ và trích xuất PID tiến trình.
 * @param {string} out - Chuỗi stdout từ ss
 * @param {number} port - Số cổng cần kiểm tra
 * @returns {{ listening: boolean, line: string|null, pid: number|null }}
 */
export function parseLinuxListening(out, port) {
  const suffix = ':' + Number(port)
  for (const raw of String(out || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || /^State\b/i.test(line)) continue
    const cols = line.split(/\s+/)
    if (cols.length < 4) continue
    if (!/^LISTEN$/i.test(cols[0])) continue
    const local = cols[3]
    if (local.endsWith(suffix)) {
      const m = line.match(/pid=(\d+)/)
      return { listening: true, line, pid: m ? Number(m[1]) : null }
    }
  }
  return { listening: false, line: null, pid: null }
}

/**
 * Kiểm tra một tiến trình theo tên có đang chạy trên hệ thống hay không.
 * @param {string} name - Tên tiến trình (ví dụ Antigravity.exe)
 * @returns {{ running: boolean, raw?: string, error?: string }}
 */
export function processRunning(name) {
  if (IS_MAC || IS_LINUX) {
    const short = shortName(name)
    try {
      const out = execFileSync('pgrep', ['-x', short], { encoding: 'utf8', timeout: 10000 }).trim()
      if (out) return { running: true, raw: out.split(/\s+/)[0] || '' }
    } catch {}
    if (IS_LINUX) {
      try {
        const out = execFileSync('pgrep', ['-fi', short], { encoding: 'utf8', timeout: 10000 }).trim()
        return { running: Boolean(out), raw: out.split(/\s+/)[0] || '' }
      } catch (e) { return { running: false, error: e.message } }
    }
    return { running: false, raw: '' }
  }
  try {
    const out = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${name}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
    return { running: parseTasklistCsv(out, name), raw: out.split(/\r?\n/)[0] || '' }
  } catch (e) { return { running: false, error: e.message } }
}

/**
 * Kiểm tra một cổng TCP cục bộ có đang ở trạng thái lắng nghe (LISTENING) hay không.
 * @param {number} port - Số cổng cần kiểm tra
 * @returns {{ listening: boolean, line?: string|null, error?: string }}
 */
export function listening(port) {
  if (IS_MAC) {
    try {
      const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8', timeout: 10000 }).trim()
      const pid = out.split(/\s+/).filter(Boolean)[0] || null
      return { listening: Boolean(pid), line: pid ? `pid ${pid}` : null }
    } catch (e) { return { listening: false, error: e.message } }
  }
  if (IS_LINUX) {
    try {
      const out = execFileSync('ss', ['-ltnp'], { encoding: 'utf8', timeout: 10000 })
      const hit = parseLinuxListening(out, port)
      return { listening: hit.listening, line: hit.line }
    } catch {
      try {
        const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8', timeout: 10000 }).trim()
        const pid = out.split(/\s+/).filter(Boolean)[0] || null
        return { listening: Boolean(pid), line: pid ? `pid ${pid}` : null }
      } catch (e) { return { listening: false, error: e.message } }
    }
  }
  try {
    const out = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true })
    const hit = parseWindowsListening(out, port)
    return { listening: hit.listening, line: hit.line }
  } catch (e) { return { listening: false, error: e.message } }
}

/** Gửi một yêu cầu HTTP GET tối thiểu để kiểm tra kênh proxy còn phản hồi (status < 500 là đạt) */
export async function probeHttp(url, { timeoutMs = 8000 } = {}) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'GET', signal: ac.signal })
    return { ok: res.status < 500, status: res.status }
  } catch (e) { return { ok: false, error: e.message } } finally { clearTimeout(t) }
}

/** Tổng hợp báo cáo trạng thái sống của Antigravity, language_server và proxy divert */
export async function aliveReport(cfg) {
  const app = processRunning('Antigravity.exe')
  const ls = processRunning('language_server.exe')
  const divert = listening(cfg.divert?.port ?? 50100)
  const http = divert.listening ? await probeHttp(`http://127.0.0.1:${cfg.divert?.port ?? 50100}/__agarmor_alive`) : { ok: false }
  const reasons = []
  if (!app.running) reasons.push('app-not-running')
  if (!ls.running) reasons.push('ls-not-running')
  if (!divert.listening) reasons.push('divert-not-listening')
  return { app, ls, divert, http, reasons, ok: reasons.length === 0 }
}

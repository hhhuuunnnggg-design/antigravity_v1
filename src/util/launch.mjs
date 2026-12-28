// Khởi chạy và quản lý tiến trình ứng dụng host (Antigravity).
// Lưu ý trên Windows: phải khởi chạy qua WMI (Win32_Process Create) để tiến trình GUI tách khỏi job object của shell ngắn hạn;
// nếu dùng Start-Process trực tiếp trong phiên shell tạm, tiến trình con sẽ bị đóng theo khi shell kết thúc.
// Trên macOS dùng `open -a <bundle> --args ...` qua launchd nên tự động tách khỏi terminal.
import { execFileSync, spawn } from 'node:child_process'
import { IS_MAC, IS_LINUX, shortName } from './platform.mjs'
import { parseTasklistCsv } from '../probe/alive.mjs'

/**
 * Tạo câu lệnh PowerShell gọi Win32_Process Create với chuỗi nháy đơn được escape an toàn
 * (tránh lỗi cú pháp khi đường dẫn chứa dấu nháy đơn như O'Brien).
 * @param {string} exePath - Đường dẫn tệp thực thi
 * @param {string[]} [extraArgs] - Tham số dòng lệnh bổ sung
 * @returns {string}
 */
export function buildPsLaunchCommand(exePath, extraArgs = []) {
  const line = ['"' + exePath + '"', ...extraArgs].join(' ')
  const escaped = line.replace(/'/g, "''")
  return `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${escaped}' }; if ($r.ReturnValue -eq 0) { $r.ProcessId }`
}

/**
 * Khởi chạy ứng dụng Antigravity theo từng nền tảng và trả về PID nếu lấy được.
 * @param {string} exePath - Đường dẫn .exe / .app / binary Linux
 * @param {string[]} [extraArgs] - Tham số truyền thêm (ví dụ --remote-debugging-port=9222)
 * @returns {{ pid: number|null }}
 */
export function launchApp(exePath, extraArgs = []) {
  if (IS_MAC) {
    // exePath có thể là .app bundle hoặc đường dẫn sâu tới Contents/MacOS/Antigravity -> chuẩn hóa về .app
    const i = exePath.indexOf('.app/')
    const bundle = i >= 0 ? exePath.slice(0, i + 4) : exePath
    execFileSync('open', ['-a', bundle, '--args', ...extraArgs], { encoding: 'utf8', timeout: 30000 })
    let pid = null
    try { pid = Number(execFileSync('pgrep', ['-x', 'Antigravity'], { encoding: 'utf8', timeout: 10000 }).trim().split(/\s+/)[0]) || null } catch {}
    return { pid }
  }
  if (IS_LINUX) {
    const child = spawn(exePath, extraArgs, { detached: true, stdio: 'ignore' })
    child.unref()
    return { pid: child.pid || null }
  }
  const args = ['-NoProfile', '-NonInteractive', '-Command', buildPsLaunchCommand(exePath, extraArgs)]
  const out = execFileSync('powershell.exe', args, { encoding: 'utf8', timeout: 30000, windowsHide: true }).trim()
  return { pid: Number(out) || null }
}

/**
 * Kiểm tra tiến trình có đang chạy hay không.
 * @param {string} [name] - Tên tiến trình (mặc định Antigravity.exe)
 * @returns {boolean}
 */
export function isRunning(name = 'Antigravity.exe') {
  if (IS_MAC || IS_LINUX) {
    try {
      const out = execFileSync('pgrep', [IS_LINUX ? '-fi' : '-x', shortName(name)], { encoding: 'utf8', timeout: 10000 }).trim()
      return Boolean(out)
    } catch { return false }
  }
  try {
    const out = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${name}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
    return parseTasklistCsv(out, name)
  } catch { return false }
}

/**
 * Buộc dừng các tiến trình liên quan đến Antigravity.
 * @param {string[]} [names] - Danh sách tên tiến trình cần dừng
 */
export function killApp(names = ['Antigravity.exe', 'language_server.exe']) {
  for (const n of names) {
    if (IS_MAC || IS_LINUX) {
      try { execFileSync('pkill', [IS_LINUX ? '-fi' : '-x', shortName(n)], { stdio: 'ignore' }) } catch {}
    } else {
      try { execFileSync('taskkill', ['/IM', n, '/F'], { stdio: 'ignore', windowsHide: true }) } catch {}
    }
  }
}

// Dò tìm thư mục gốc của ứng dụng host (Antigravity) theo 4 tầng dự phòng.
//
// Thứ tự ưu tiên (từ đáng tin cậy nhất đến dự phòng, mọi ứng viên đều phải qua kiểm tra cấu trúc thư mục):
//  1) Chỉ định tường minh qua --app hoặc biến môi trường AGARMOR_APP
//  2) Truy ngược từ đường dẫn tệp thực thi của tiến trình Antigravity đang chạy
//  3) Các đường dẫn cài đặt phổ biến theo từng hệ điều hành (O(1), không quét toàn ổ đĩa)
//  4) Đọc khóa Uninstall trong Windows Registry (InstallLocation / DisplayIcon)
// Nếu không tìm thấy sẽ trả về null để báo lỗi rõ ràng, tuyệt đối không đoán bừa.
import { existsSync, readdirSync, readlinkSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { IS_MAC, IS_WIN, IS_LINUX, HOME } from './platform.mjs'

/** Danh sách các thư mục cài đặt Antigravity phổ biến trên Linux */
export function linuxCommonRoots(home = HOME) {
  return [
    '/opt/Antigravity',
    '/opt/antigravity',
    '/usr/share/antigravity',
    '/usr/lib/antigravity',
    join(home, '.local', 'share', 'antigravity'),
    join(home, '.local', 'opt', 'antigravity'),
  ]
}

/** Kiểm tra một thư mục có đúng cấu trúc thư mục gốc của Antigravity hay không */
const looksLikeRoot = (dir) => {
  if (!dir || !existsSync(dir)) return false
  return existsSync(join(dir, 'resources', 'app.asar')) || existsSync(join(dir, 'Resources', 'app.asar'))
    || existsSync(join(dir, 'resources', 'app-update.yml')) || existsSync(join(dir, 'Resources', 'app-update.yml'))
}

/** Tầng 2: Dò thư mục gốc từ tiến trình Antigravity đang chạy */
function fromRunningProcess() {
  if (IS_MAC) {
    try {
      const pid = execFileSync('pgrep', ['-x', 'Antigravity'], { encoding: 'utf8', timeout: 15000 }).trim().split(/\s+/)[0]
      if (!pid) return null
      const exe = execFileSync('ps', ['-o', 'comm=', '-p', pid], { encoding: 'utf8', timeout: 15000 }).trim()
      if (!exe) return null
      let dir = join(exe, '..')
      for (let i = 0; i < 4; i++) {
        if (looksLikeRoot(dir)) return dir
        dir = join(dir, '..')
      }
      return null
    } catch { return null }
  }
  if (IS_LINUX) {
    try {
      const pids = execFileSync('pgrep', ['-fi', 'antigravity'], { encoding: 'utf8', timeout: 10000 })
        .trim().split(/\s+/).filter(Boolean)
      for (const pid of pids) {
        let exe = ''
        try { exe = readlinkSync(`/proc/${pid}/exe`) } catch { continue }
        let dir = join(exe, '..')
        for (let i = 0; i < 4; i++) {
          if (looksLikeRoot(dir)) return dir
          dir = join(dir, '..')
        }
      }
      return null
    } catch { return null }
  }
  if (!IS_WIN) return null
  try {
    const ps = [
      "$ErrorActionPreference='SilentlyContinue'",
      "Get-Process -Name Antigravity | Where-Object { $_.Path } | Select-Object -First 1 -ExpandProperty Path",
    ].join('; ')
    const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 15000, windowsHide: true }).trim()
    if (!out) return null
    let dir = join(out, '..')
    for (let i = 0; i < 4; i++) {
      if (looksLikeRoot(dir)) return dir
      dir = join(dir, '..')
    }
  } catch { /* Không có tiến trình hoặc thiếu quyền truy cập */ }
  return null
}

/** Tầng 3: Kiểm tra các đường dẫn cài đặt mặc định phổ biến */
function fromCommonPaths() {
  if (IS_MAC) {
    for (const r of ['/Applications/Antigravity.app/Contents', join(HOME, 'Applications', 'Antigravity.app', 'Contents')]) {
      if (looksLikeRoot(r)) return r
    }
    return null
  }
  if (IS_LINUX) {
    for (const r of linuxCommonRoots()) {
      if (looksLikeRoot(r)) return r
    }
    return null
  }
  const bases = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env['ProgramFiles(x86)']].filter(Boolean)
  const rels = ['Programs\\antigravity', 'Programs\\Antigravity', 'Antigravity', 'Google\\Antigravity']
  for (const b of bases) for (const r of rels) if (looksLikeRoot(join(b, r))) return join(b, r)
  return null
}

/** Tầng 4: Đọc Windows Registry (hoặc /proc trên Linux) để tìm vị trí cài đặt */
function fromRegistry() {
  if (IS_LINUX) {
    try {
      const pids = execFileSync('pgrep', ['-fi', 'antigravity'], { encoding: 'utf8', timeout: 10000 })
        .trim().split(/\s+/).filter(Boolean)
      for (const pid of pids) {
        let exe = ''
        try { exe = readlinkSync(`/proc/${pid}/exe`) } catch { continue }
        let dir = join(exe, '..')
        for (let i = 0; i < 4; i++) {
          if (looksLikeRoot(dir)) return dir
          dir = join(dir, '..')
        }
      }
      return null
    } catch { return null }
  }
  if (!IS_WIN) return null
  const roots = [
    'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
    'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
    'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  ]
  for (const rk of roots) {
    try {
      const ps = [
        "$ErrorActionPreference='SilentlyContinue'",
        `Get-ItemProperty '${rk}' | Where-Object { $_.DisplayName -like '*Antigravity*' } | ForEach-Object { $_.InstallLocation; $_.DisplayIcon }`,
      ].join('; ')
      const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 20000, windowsHide: true })
      for (const line of out.split(/\r?\n/)) {
        let c = line.trim().replace(/^"(.*)"$/, '$1').split(',')[0]
        if (!c) continue
        if (existsSync(c)) {
          // DisplayIcon trỏ tới tệp .exe, còn InstallLocation trỏ tới thư mục
          const dir = c.endsWith('.exe') ? join(c, '..') : c
          if (looksLikeRoot(dir)) return dir
        }
      }
    } catch { /* Nhánh registry này không có dữ liệu */ }
  }
  return null
}

/**
 * Dò tìm thư mục gốc của Antigravity theo thứ tự ưu tiên.
 * @param {{ explicit?: string }} [opts] - Đường dẫn chỉ định thủ công nếu có
 * @returns {{ root: string|null, how: string }}
 */
export function findHostRoot({ explicit = '' } = {}) {
  const tries = [
    ['explicit', () => (looksLikeRoot(explicit) ? explicit : null)],
    ['env', () => (looksLikeRoot(process.env.AGARMOR_APP || '') ? process.env.AGARMOR_APP : null)],
    ['process', fromRunningProcess],
    ['common', fromCommonPaths],
    ['registry', fromRegistry],
  ]
  for (const [how, fn] of tries) {
    try {
      const dir = fn()
      if (dir) return { root: dir, how }
    } catch { /* Thử tầng tiếp theo */ }
  }
  return { root: null, how: 'none' }
}

/** Thông báo lỗi rõ ràng khi không tìm thấy thư mục cài đặt Antigravity */
export function describeMissing() {
  return 'Không tìm thấy thư mục cài đặt Antigravity: hãy mở ứng dụng ít nhất một lần, hoặc chỉ định bằng --app=<thư_mục> / AGARMOR_APP'
}

/** Kiểm tra một đường dẫn có phải thư mục gốc hợp lệ của Antigravity không */
export function looksLikeHost(dir) {
  return looksLikeRoot(dir)
}

/** Liệt kê tất cả các thư mục cài đặt Antigravity khả dụng trên máy */
export function listUsableRoots() {
  if (IS_MAC) {
    if (IS_LINUX) {
      const out = [...linuxCommonRoots()]
      for (const b of ['/opt', '/usr/share', '/usr/lib', join(HOME, '.local', 'share')]) {
        try { for (const n of readdirSync(b)) if (/antigravity/i.test(n)) out.push(join(b, n)) } catch {}
      }
      return [...new Set(out)].filter(looksLikeRoot)
    }
    const out = []
    for (const b of ['/Applications', join(HOME, 'Applications')]) {
      try { for (const n of readdirSync(b)) if (/antigravity\.app$/i.test(n)) out.push(join(b, n, 'Contents')) } catch {}
    }
    return out.filter(looksLikeRoot)
  }
  if (IS_LINUX) {
    const out = [...linuxCommonRoots()]
    for (const b of ['/opt', '/usr/share', '/usr/lib', join(HOME, '.local', 'share')]) {
      try { for (const n of readdirSync(b)) if (/antigravity/i.test(n)) out.push(join(b, n)) } catch {}
    }
    return [...new Set(out)].filter(looksLikeRoot)
  }
  const out = []
  for (const b of [process.env.LOCALAPPDATA, process.env.PROGRAMFILES].filter(Boolean)) {
    try { for (const n of readdirSync(b)) if (/antigravity/i.test(n)) out.push(join(b, n)) } catch {}
  }
  return out.filter(looksLikeRoot)
}

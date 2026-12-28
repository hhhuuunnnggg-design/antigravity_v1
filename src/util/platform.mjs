// Lớp trừu tượng đa nền tảng (Windows / macOS / Linux): gom toàn bộ khác biệt hệ điều hành về một nơi.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

export const IS_MAC = process.platform === 'darwin'
export const IS_WIN = process.platform === 'win32'
export const IS_LINUX = process.platform === 'linux'
export const IS_POSIX = !IS_WIN
export const HOME = homedir()

/** Chuyển tên tiến trình dạng 'Antigravity.exe' -> 'Antigravity' (macOS/Linux không có hậu tố .exe) */
export const shortName = (name) => String(name || '').replace(/\.exe$/i, '')

/** Suy ra đường dẫn `.app` bundle từ thư mục `Contents` (trả nguyên nếu không phải bundle) */
export function appBundleOf(hostRoot) {
  if (!hostRoot) return hostRoot
  return basename(hostRoot) === 'Contents' ? dirname(hostRoot) : hostRoot
}

/**
 * Ký ad-hoc cho một tệp Mach-O đơn lẻ trên macOS (trên Apple Silicon arm64, tệp thực thi mất chữ ký sẽ bị kernel SIGKILL ngay).
 * @param {string} file - Đường dẫn tệp Mach-O
 * @returns {{ ok: boolean, skipped?: boolean, err?: string }}
 */
export function adhocSignFile(file) {
  if (!IS_MAC || !file) return { ok: false, skipped: true }
  try {
    execFileSync('codesign', ['--force', '--sign', '-', file], { stdio: 'ignore', timeout: 120000 })
    return { ok: true }
  } catch (e) {
    return { ok: false, err: e.message }
  }
}

/**
 * Ký lại toàn bộ `.app` bundle trên macOS sau khi sửa `app.asar` / `language_server` / `app-update.yml`.
 * Lưu ý thứ tự: `language_server` là tệp Mach-O độc lập trong `Resources/bin`, lệnh `codesign --deep` không tự ký lại nó;
 * vì vậy phải ký riêng `language_server` trước rồi mới chạy `codesign --deep` cho cả bundle.
 * @param {object} cfg - Cấu hình hiện tại
 * @returns {{ ok: boolean, skipped?: boolean, bundle?: string, err?: string }}
 */
export function signAppBundle(cfg) {
  if (!IS_MAC || !cfg?.hostRoot) return { ok: false, skipped: true }
  const bundle = appBundleOf(cfg.hostRoot)
  if (!bundle.endsWith('.app')) return { ok: false, skipped: true }
  if (!existsSync(join(bundle, 'Contents', 'MacOS'))) return { ok: false, skipped: true }
  if (cfg.binaryPath && existsSync(cfg.binaryPath)) {
    const ls = adhocSignFile(cfg.binaryPath)
    if (!ls.ok) return { ok: false, bundle, err: 'Ký riêng language_server thất bại: ' + ls.err }
  }
  try {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'ignore', timeout: 300000 })
    return { ok: true, bundle }
  } catch (e) {
    return { ok: false, bundle, err: e.message }
  }
}

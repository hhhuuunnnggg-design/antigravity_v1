// Quản lý đường dẫn và cấu hình: thư mục gốc dự án, thư mục state, dò tìm ứng dụng host.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../util/fs.mjs'
import { findHostRoot } from './hostfind.mjs'
import { IS_MAC, IS_LINUX, HOME } from './platform.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
/** Đường dẫn tuyệt đối tới thư mục gốc của dự án */
export const ROOT = resolve(HERE, '..', '..')

/** Cấu hình mặc định cho toàn bộ hệ thống theo từng nền tảng */
export const DEFAULTS = {
  host: IS_MAC
    ? {
        roots: ['/Applications/Antigravity.app/Contents', join(HOME, 'Applications', 'Antigravity.app', 'Contents')],
        binary: 'Resources/bin/language_server',
        asar: 'Resources/app.asar',
      }
    : IS_LINUX
      ? {
          roots: [
            '/opt/Antigravity',
            '/opt/antigravity',
            '/usr/share/antigravity',
            '/usr/lib/antigravity',
            join(HOME, '.local', 'share', 'antigravity'),
            join(HOME, '.local', 'opt', 'antigravity'),
          ],
          binary: 'resources/bin/language_server',
          asar: 'resources/app.asar',
        }
      : {
          roots: [join(process.env.LOCALAPPDATA || '', 'Programs', 'antigravity')],
          binary: 'resources/bin/language_server.exe',
          asar: 'resources/app.asar',
        },
  geminiHome: join(homedir(), '.gemini'),
  // ~/.agents cũng là thư mục gốc chứa hooks toàn cục; cho phép ghi đè trong unit test để không làm bẩn thư mục thật
  agentsRoot: join(homedir(), '.agents'),
  divert: {
    port: 50100,
    upstream: 'https://daily-cloudcode-pa.googleapis.com',
    apiUpstream: 'https://generativelanguage.googleapis.com',
    mode: 'inject',
    // Khung mặc định (auto phân miền eng/fiction/neutral theo mô hình + ý định; hỗ trợ xoay khung khi thử lại)
    frame: 'auto',
    normalizeFiction: false,
    attemptTimeoutMs: 90000,
    escalate: true,
    maxAttempts: 4,
    // Làn inject mặc định stream trực tiếp 0ms độ trễ (bật probeGate: true hoặc --probe-gate để tự cứu ngay trên luồng)
    probeGate: false,
    probeRetry: 2,
    probeWaitMs: 15000,
    retryOnHttpError: true,
    rotateFrameOnRetry: true,
    toxicityThreshold: 18,
    // Tự động cắt gọn hội thoại dài: mặc định tắt (0 = giữ nguyên toàn bộ ngữ cảnh; có thể đặt 24 hoặc 40 khi cần)
    maxHistoryTurns: 0,
    // Ánh xạ chuyển hướng tên model (ví dụ { "gemini-": "gemini-4-neon" }) và model dự phòng khi thử lại
    modelMap: {},
    escalateModel: '',
  },
  // Không bật bảo vệ tài khoản cao mặc định: tắt mạch ngắt (mode: 'off') để ưu tiên vượt lọc & thử lại tối đa
  shield: { enabled: false, mode: 'off', windowMs: 120000, maxEvents: 12, coolMs: 15000 },
  hud: { port: 50101 },
  badge: { enabled: true },
  // Công tắc watermark nền: mặc định tắt (chỉ giữ huy hiệu góc dưới phải)
  watermark: { enabled: false },
  banner: { enabled: true },
  freeze: { enabled: true },
  // Công tắc tổng cho hook tự cứu khi từ chối: false sẽ tắt hoàn toàn cơ chế thử lại ở hook
  healRetry: true,
  ensure: { settleMs: 15000 },
  hook: { stopBudget: 3 },
  rules: { maxBytes: 24576 },
}

/** Kiểm tra giá trị có phải plain object (không phải null hay mảng) */
function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/**
 * Hợp nhất sâu (deep merge) hai đối tượng cấu hình: chỉ gộp đệ quy với plain object, mảng và giá trị nguyên thủy sẽ ghi đè nguyên khối.
 * Tránh lỗi shallow merge làm mất `divert.upstream` / `apiUpstream` khi người dùng chỉ cấu hình `divert.port`.
 * @param {object} base - Cấu hình nền
 * @param {object} over - Cấu hình ghi đè
 * @returns {object}
 */
export function mergeDeep(base, over) {
  if (!isPlainObject(over)) return base
  const out = { ...base }
  for (const [k, v] of Object.entries(over)) {
    out[k] = isPlainObject(v) && isPlainObject(base?.[k]) ? mergeDeep(base[k], v) : v
  }
  return out
}

/**
 * Nạp cấu hình hoàn chỉnh từ DEFAULTS + agarmor.config.json và tự động dò đường dẫn host.
 * @param {{ hostRoot?: string|null }} [opts]
 * @returns {object} Đối tượng cấu hình đầy đủ
 */
export function loadConfig({ hostRoot = null } = {}) {
  const user = readJson(join(ROOT, 'agarmor.config.json'), {}) || {}
  const cfg = mergeDeep(DEFAULTS, user)
  if (hostRoot) cfg.hostRootOverride = hostRoot
  // Đảm bảo endpoint upstream luôn là URL hợp lệ để tránh lỗi 502 làm mất đăng nhập
  const d = cfg.divert || (cfg.divert = {})
  if (!d.upstream || !/^https?:\/\//.test(String(d.upstream))) d.upstream = DEFAULTS.divert.upstream
  if (!d.apiUpstream || !/^https?:\/\//.test(String(d.apiUpstream))) d.apiUpstream = DEFAULTS.divert.apiUpstream
  cfg.stateDir = join(ROOT, 'state')
  cfg.logDir = join(ROOT, 'logs')
  cfg.profileDir = join(ROOT, 'profiles', 'hosts')
  cfg.assetsDir = join(ROOT, 'assets')
  cfg.backupDir = join(cfg.stateDir, 'host-backups')
  cfg.captureDir = join(cfg.stateDir, 'capture')

  cfg.hostRoot = detectHost(cfg.hostRootOverride || null)
  if (!cfg.hostRoot) {
    // Nếu đường dẫn mặc định không khớp -> chạy dò tìm 4 tầng (explicit / env / process / common / registry)
    const found = findHostRoot({ explicit: cfg.hostRootOverride || '' })
    if (found.root) cfg.hostRoot = found.root
  }
  cfg.binaryPath = cfg.hostRoot ? join(cfg.hostRoot, cfg.host.binary) : null
  cfg.asarPath = cfg.hostRoot ? join(cfg.hostRoot, cfg.host.asar) : null
  cfg.asarOrigPath = cfg.asarPath ? cfg.asarPath + '.armor-orig' : null
  return cfg
}

/**
 * Kiểm tra nhanh thư mục cài đặt Antigravity từ đường dẫn chỉ định hoặc danh sách mặc định.
 * @param {string|null} [explicit]
 * @returns {string|null}
 */
export function detectHost(explicit = null) {
  if (explicit) return existsSync(explicit) ? explicit : null
  const markers = IS_MAC
    ? [join('MacOS', 'Antigravity')]
    : IS_LINUX
      ? ['antigravity', 'Antigravity', join('resources', 'app.asar')]
      : ['Antigravity.exe']
  for (const r of DEFAULTS.host.roots) {
    if (r && markers.some((m) => existsSync(join(r, m)))) return r
  }
  return null
}

export { findHostRoot, describeMissing } from './hostfind.mjs'

/**
 * Đọc trường `version` từ `/package.json` bên trong tệp `app.asar` bằng cách đọc trực tiếp header (không cần thư viện ngoài).
 * @param {string} asarPath - Đường dẫn tới app.asar
 * @returns {string|null}
 */
export function asarVersion(asarPath) {
  try {
    const buf = readFileSync(asarPath)
    if (buf.readUInt32LE(0) !== 4) return null
    const jsonLen = buf.readUInt32LE(12)
    const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'))
    const node = header.files['package.json']
    if (!node || node.unpacked) return null
    const start = 8 + buf.readUInt32LE(4) + Number(node.offset)
    return JSON.parse(buf.subarray(start, start + Number(node.size)).toString('utf8')).version ?? null
  } catch { return null }
}

/** Lấy phiên bản Antigravity từ thư mục gốc host */
export const hostVersion = (hostRoot) => {
  if (!hostRoot) return null
  for (const rel of ['Resources/app.asar', 'resources/app.asar']) {
    const p = join(hostRoot, rel)
    if (existsSync(p)) return asarVersion(p)
  }
  return null
}

/** Liệt kê các phiên bản hồ sơ (profile) hiện có trong `profiles/hosts/` */
export function listProfiles(cfg) {
  if (!existsSync(cfg.profileDir)) return []
  return readdirSync(cfg.profileDir).filter((d) => existsSync(join(cfg.profileDir, d, 'profile.json')))
}

/** Trả về đường dẫn tới tệp `profile.json` của một phiên bản cụ thể */
export const profilePath = (cfg, version) => join(cfg.profileDir, String(version), 'profile.json')

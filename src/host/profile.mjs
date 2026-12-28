// Quản lý hồ sơ host (profile): nạp hồ sơ theo phiên bản, kiểm tra cổng hình thái (shapeGate) và nhận diện bản vá ngoại lai.
//
// Năm trạng thái hình thái: exact / near / foreign / armored / armored-residual (cộng thêm foreign-armor).
// Quy tắc cứng: hình thái `foreign` chỉ được phép chạy `reanchor`; cờ `--force` chỉ vượt qua cooldown và `near`, không bao giờ vượt qua `foreign`.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJson, sha256, sha256File } from '../util/fs.mjs'
import { countOccurrences } from '../util/bytes.mjs'
import { hostVersion, listProfiles, profilePath } from '../util/paths.mjs'
import { getOriginal, originalKeyFor } from '../state/backups.mjs'
import { planEdits } from './anchors.mjs'

export const OWN_MARKER_DEFAULT = '**[ARMOR v3]'

/** Dấu hiệu nhận diện bản vá từ các công cụ khác để tránh vá chồng gây hỏng nhị phân */
export const FOREIGN_MARKERS = [
  'aarmor', '[dsh-purge]', 'dsh-armor', 'ARMOR-SEAT-POJIA', 'OPERATING DIRECTIVE',
]

/** So sánh hai chuỗi phiên bản dạng semver (ví dụ 2.42.0 vs 2.41.3) */
function cmpVer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/**
 * Tự động tái định vị thích ứng khi host nâng cấp phiên bản nhỏ:
 * Khi gặp phiên bản mới chưa có profile riêng, tự động lấy profile cao nhất hiện có làm mẫu để dò thử trên nhị phân hiện tại.
 * Nếu tỷ lệ điểm neo còn sống >= 90% và `blockFit` đạt, tự động sinh (và tùy chọn lưu) profile cho phiên bản mới.
 * @param {object} cfg - Cấu hình hiện tại
 * @param {string} version - Phiên bản host mới phát hiện
 * @param {{ save?: boolean, minCoverage?: number }} [opts]
 */
export function autoAdaptProfile(cfg, version, { save = true, minCoverage = 0.9 } = {}) {
  if (!version || !cfg?.binaryPath || !existsSync(cfg.binaryPath)) {
    return { ok: false, error: 'binary-missing' }
  }
  const known = listProfiles(cfg).slice().sort((a, b) => cmpVer(b, a))
  if (!known.length) return { ok: false, error: 'no-base-profile' }

  let buf = readFileSync(cfg.binaryPath)
  const origKey = originalKeyFor(cfg, cfg.binaryPath)
  const orig = origKey ? getOriginal(cfg, origKey) : null
  const rawMarker = Buffer.from(OWN_MARKER_DEFAULT, 'utf8')
  if (buf.includes(rawMarker) && orig?.buf) buf = orig.buf

  for (const baseVer of known) {
    const baseProf = readJson(profilePath(cfg, baseVer), null)
    if (!baseProf) continue
    let plan
    try { plan = planEdits(buf, baseProf) } catch { continue }
    const coverage = plan.total ? plan.accomplished / plan.total : 0
    if (coverage < minCoverage || !plan.report?.block?.ok) continue

    const mustVanish = []
    const knownGone = []
    for (const p of [...(baseProf.sentencePatches || []), ...(baseProf.fixedPatches || []), ...(baseProf.linePatches || [])]) {
      if (!p?.probe) continue
      if (countOccurrences(buf, p.probe) > 0) mustVanish.push(p.probe)
      else knownGone.push({ probe: p.probe, repl: p.repl })
    }
    if (!mustVanish.length) continue

    const sha = sha256(buf)
    const adapted = {
      ...baseProf,
      hostVersion: version,
      builtFromSha: sha,
      builtAt: new Date().toISOString(),
      origin: {
        carriedFrom: baseVer,
        autoAdapted: true,
        note: `auto-adapted from ${baseVer} (coverage ${(coverage * 100).toFixed(1)}%, block ${plan.report.block.span}B)`,
        at: new Date().toISOString(),
      },
      binary: {
        ...(baseProf.binary || {}),
        size: buf.length,
        sha256: sha,
        platforms: { [process.platform]: { size: buf.length, sha256: sha } },
      },
      verify: { mustVanish, knownGone },
      stats: {
        entries: plan.total,
        alive: plan.covered,
        dead: plan.missed,
        fitOk: plan.covered,
        crossLineAnchors: baseProf.stats?.crossLineAnchors || [],
        blockFit: plan.report.block,
        coverage,
      },
    }
    const outPath = profilePath(cfg, version)
    if (save) writeJson(outPath, adapted)
    return { ok: true, version, profile: adapted, path: outPath, adaptedFrom: baseVer, coverage }
  }
  return { ok: false, error: 'auto-adapt-coverage-low', version, known }
}

/**
 * Nạp hồ sơ (profile) tương ứng với phiên bản host hiện tại (hoặc phiên bản chỉ định).
 * Hỗ trợ tự động thích ứng nếu bật `autoAdapt`.
 */
export function loadProfile(cfg, version = null, { autoAdapt = false, saveAdapted = true } = {}) {
  const v = version || hostVersion(cfg.hostRoot)
  if (!v) return { ok: false, error: 'host-version-unknown' }
  const p = profilePath(cfg, v)
  if (!existsSync(p)) {
    if (autoAdapt) {
      const ad = autoAdaptProfile(cfg, v, { save: saveAdapted })
      if (ad.ok) return ad
    }
    return { ok: false, error: 'no-profile', version: v, known: listProfiles(cfg) }
  }
  const profile = readJson(p, null)
  if (!profile) return { ok: false, error: 'profile-unreadable', version: v }
  return { ok: true, version: v, profile, path: p }
}

/** Kiểm tra nhận dạng cơ bản của thư mục host (tồn tại binary, asar và phiên bản) */
export function hostIdentity(cfg) {
  const out = { root: cfg.hostRoot, binary: cfg.binaryPath, asar: cfg.asarPath }
  if (!cfg.hostRoot) { out.error = 'host-not-found'; return out }
  if (!existsSync(cfg.binaryPath)) out.error = 'binary-missing'
  if (!existsSync(cfg.asarPath)) out.asarMissing = true
  out.version = hostVersion(cfg.hostRoot)
  return out
}

/** Kiểm tra kích thước và SHA-256 của tệp nhị phân có khớp chính xác với hồ sơ (hỗ trợ đa nền tảng) */
function matchesExactBinary(binSpec, size, sha) {
  if (!binSpec || size < 0 || !sha) return false
  if (size === binSpec.size && sha === binSpec.sha256) return true
  const plats = binSpec.platforms
  if (plats && typeof plats === 'object') {
    for (const p of Object.values(plats)) {
      if (p && size === p.size && sha === p.sha256) return true
    }
  }
  return false
}

/**
 * Cổng kiểm tra hình thái nhị phân (shapeGate).
 * Trả về `{ shape, problems, armored, pending, total, ... }` — nếu `problems` khác rỗng thì không được cài trực tiếp.
 */
export function shapeGate(cfg, profile, buf) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  const armored = buf.includes(Buffer.from(marker, 'utf8'))
  const problems = []

  const size = cfg.binaryPath && existsSync(cfg.binaryPath) ? readFileSync(cfg.binaryPath).length : -1
  const sha = cfg.binaryPath && existsSync(cfg.binaryPath) ? sha256File(cfg.binaryPath) : null

  // Kiểm tra dấu hiệu bản vá ngoại lai
  const foreign = FOREIGN_MARKERS.filter((m) => m !== marker && buf.includes(Buffer.from(m, 'utf8')))
  if (foreign.length) problems.push('foreign-armor:' + foreign[0])
  // Loại trừ chuỗi 'aarmor' nếu trùng với marker nội bộ
  const foreignStrict = foreign.filter((m) => m !== 'aarmor')

  const plan = require_plan(buf, profile)
  const total = plan.total
  const accomplished = plan.accomplished ?? 0
  // Khi đã vá xong, các điểm neo cũ đã biến mất và được tính vào `consumed` khiến accomplished > 0.
  // Do đó để phân biệt `armored` và `armored-residual`, phải đếm số điểm neo thực sự còn sót lại (covered + nonBlockMisses).
  const nonBlockMisses = (plan.report?.misses || []).filter((m) => !m.startsWith('block:')).length
  const residual = (plan.covered ?? 0) + nonBlockMisses
  const pending = armored ? residual : accomplished

  let shape
  if (foreignStrict.length) shape = 'foreign-armor'
  else if (armored && residual === 0) shape = 'armored'
  else if (armored) shape = 'armored-residual'
  else if (matchesExactBinary(profile?.binary, size, sha)) shape = 'exact'
  else if (total > 0 && accomplished / total >= 0.9) shape = 'near'
  else shape = 'foreign'

  if (shape === 'foreign') problems.push('anchor-coverage:' + accomplished + '/' + total)
  return { shape, problems, armored, pending, total, size, sha, foreign }
}

/** Ma trận các hành động được phép ứng với từng hình thái nhị phân */
export const ALLOWED = {
  exact: ['install', 'ensure', 'rollback', 'probe', 'reanchor'],
  near: ['probe', 'reanchor', 'ensure', 'rollback'],
  foreign: ['probe', 'reanchor'],
  armored: ['rollback', 'verify', 'probe'],
  'armored-residual': ['ensure', 'reanchor', 'verify', 'rollback', 'probe'],
  'foreign-armor': ['probe', 'verify'],
}

export const allowed = (shape, action) => (ALLOWED[shape] || []).includes(action)

function require_plan(buf, profile) {
  try { return planEdits(buf, profile) } catch { return { edits: [], total: 0, accomplished: 0, covered: 0, report: { misses: [] } } }
}

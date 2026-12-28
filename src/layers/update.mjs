// Đóng băng trình cập nhật: trỏ app-update.yml về 127.0.0.1:1 để tự động cập nhật không cài được, tránh lớp bọc giáp bị nâng cấp phiên bản ghi đè mất
//
// Giữ nguyên ba bài học xương máu từ gói tham chiếu:
//  1) PRISTINE chỉ tạo một lần — khi đóng băng lần hai yml đã ở trạng thái đóng băng, nếu sao lưu đè sẽ coi trạng thái đóng băng là bản xuất xưởng khiến không bao giờ gỡ đóng băng được
//  2) Gỡ thuộc tính chỉ đọc trước khi ghi (khóa do lần đóng băng trước tự đặt)
//  3) Đọc lại kiểm chứng sau khi ghi, báo lỗi ngay nếu đóng băng giả
import { cpSync, existsSync, rmSync, unlinkSync, chmodSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { atomicWrite, copyAtomic, readText, sha256 } from '../util/fs.mjs'
import { globalBackupDir } from '../state/backups.mjs'
import { log } from '../util/log.mjs'
import { IS_MAC, IS_WIN, IS_LINUX, HOME } from '../util/platform.mjs'

export const FROZEN_URL = 'http://127.0.0.1:1/manifest/'
const FROZEN_RE = /^url:\s*http:\/\/127\.0\.0\.1/m
const UPDATE_DOMAIN = 'antigravity-hub-auto-updater-974169037036.us-central1.run.app'
const HOSTS_MARK = '# AG-ARMOR freeze'

/** app-update.yml: trên Windows nằm trong resources/, trên macOS nằm trong Resources/; dò cả hai dạng viết hoa/thường */
export const ymlPath = (cfg) => {
  const cands = IS_MAC
    ? [join(cfg.hostRoot || '', 'Resources', 'app-update.yml'), join(cfg.hostRoot || '', 'resources', 'app-update.yml')]
    : [join(cfg.hostRoot || '', 'resources', 'app-update.yml')]
  return cands.find((p) => existsSync(p)) || cands[0]
}
const pristinePath = (cfg) => join(cfg.stateDir, 'update-freeze-PRISTINE', 'app-update.yml.orig')
/** Ảnh chụp toàn cục cấp người dùng: khi giải nén phiên bản mới sang thư mục khác để cài/gỡ vẫn tìm lại được app-update.yml xuất xưởng của ứng dụng chủ này */
export const globalPristinePath = (cfg) => join(
  globalBackupDir(),
  'update-pristine',
  sha256(Buffer.from(ymlPath(cfg).toLowerCase())).slice(0, 16) + '.yml.orig',
)
const siblingPristinePath = (cfg) => ymlPath(cfg) + '.armor-orig'

function findPristine(cfg) {
  for (const p of [pristinePath(cfg), globalPristinePath(cfg), siblingPristinePath(cfg)]) {
    if (!existsSync(p)) continue
    try {
      if (!FROZEN_RE.test(readText(p))) return p
    } catch {}
  }
  return null
}
const pendingDir = (cfg) => IS_MAC
  ? join(HOME, 'Library', 'Caches', 'com.google.antigravity.ShipIt', 'pending')
  : IS_LINUX
    ? join(process.env.XDG_CACHE_HOME || join(HOME, '.cache'), 'antigravity-updater', 'pending')
    : join(process.env.LOCALAPPDATA || '', 'antigravity-updater', 'pending')
const hostsPath = () => (!IS_WIN) ? '/etc/hosts' : join(process.env.WINDIR || 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts')

export function status(cfg) {
  const p = ymlPath(cfg)
  if (!existsSync(p)) return { layer: 'update', pending: 0, frozen: null, notes: ['yml-missing'] }
  const t = readText(p)
  const frozen = FROZEN_RE.test(t)
  const hasPristine = Boolean(findPristine(cfg))
  const want = cfg.freeze?.enabled !== false
  const notes = []
  if (frozen) notes.push('frozen')
  if (!frozen && want) notes.push('should-freeze')
  if (frozen && !hasPristine) notes.push('missing-pristine')
  return { layer: 'update', pending: FROZEN_RE.test(t) === Boolean(want) ? (hasPristine || !want ? 0 : 1) : 1, frozen, hasPristine, notes }
}

function setReadonly(p, ro) {
  if (!IS_WIN) {
    try { chmodSync(p, ro ? 0o444 : 0o644); return true } catch { return false }
  }
  try {
    // Windows: dùng attrib để bật/tắt thuộc tính chỉ đọc (Node không có ngữ nghĩa chmod chỉ đọc trên Windows)
    execFileSync('attrib', [ro ? '+R' : '-R', p], { stdio: 'ignore', windowsHide: true })
    return true
  } catch { return false }
}

export function freeze(cfg, { apply = false, withHosts = false, withAcl = false } = {}) {
  const p = ymlPath(cfg)
  if (!existsSync(p)) { log.error('update: không tìm thấy app-update.yml'); return { ok: false, reason: 'yml-missing' } }

  setReadonly(p, false)
  const orig = readText(p)
  const alreadyFrozen = FROZEN_RE.test(orig)

  // PRISTINE: chỉ tạo khi đang ở "trạng thái chưa đóng băng" và chưa có ảnh chụp, một khi đã tạo tuyệt đối không ghi đè; đồng thời ghi vào kho toàn cục cấp người dùng để tái sử dụng khi nâng cấp khác thư mục
  const pr = pristinePath(cfg)
  const gpr = globalPristinePath(cfg)
  const found = findPristine(cfg)
  if (!found) {
    if (alreadyFrozen) log.warn('update: yml đã ở trạng thái đóng băng, không thể xác định nguyên bản xuất xưởng, bỏ qua bước tạo PRISTINE')
    else {
      log.info('update: tạo ảnh chụp xuất xưởng ' + pr)
      if (apply) {
        copyAtomic(p, pr)
        try { copyAtomic(p, gpr) } catch {}
      }
    }
  } else {
    if (apply && !existsSync(pr)) { try { copyAtomic(found, pr) } catch {} }
    if (apply && !existsSync(gpr)) { try { copyAtomic(found, gpr) } catch {} }
    log.info('update: ảnh chụp xuất xưởng đã tồn tại (giữ nguyên nguồn chuẩn để gỡ đóng băng)')
  }

  const next = orig.replace(/^url:.*$/m, 'url: ' + FROZEN_URL)
  const finalText = next === orig && !/^url:/m.test(orig) ? orig.trimEnd() + '\nurl: ' + FROZEN_URL + '\n' : next
  log.info('update: mục tiêu đóng băng url=' + FROZEN_URL)
  if (!apply) return { ok: true, planned: true }

  atomicWrite(p, finalText)
  const back = readText(p)
  if (!FROZEN_RE.test(back)) { log.error('update: đọc lại kiểm chứng thất bại (có thể đang bị khóa hoặc tự khôi phục)'); return { ok: false, reason: 'readback-failed' } }
  log.ok('update: đọc lại kiểm chứng đạt')
  setReadonly(p, true)

  // Dời gói cài đặt chờ sẵn (pending) đi nơi khác để tránh âm thầm tự cài ở lần sau
  const pend = pendingDir(cfg)
  if (existsSync(pend)) {
    const dst = join(cfg.stateDir, 'update-freeze-pending', String(Date.now()))
    try { copyAtomicDir(pend, dst); rmSync(pend, { recursive: true, force: true }); log.ok('update: đã dời thư mục pending -> ' + dst) } catch (e) { log.warn('update: dời thư mục pending thất bại ' + e.message) }
  }

  if (withHosts) blockUpdateHost({ apply })
  if (withAcl) denyWrite(p, { apply })
  return { ok: true, frozen: true }
}

/** Gia cố tùy chọn: trỏ tên miền cập nhật về 127.0.0.1 trong tệp hosts (cần quyền quản trị, nếu không có chỉ cảnh báo) */
export function blockUpdateHost({ apply = false } = {}) {
  const hosts = hostsPath()
  if (!existsSync(hosts)) { log.warn('update: không tìm thấy tệp hosts, bỏ qua'); return { ok: false, reason: 'no-hosts' } }
  const cur = readText(hosts)
  if (cur.includes(UPDATE_DOMAIN)) { log.info('update: tệp hosts đã có dòng chặn (lũy đẳng)'); return { ok: true, already: true } }
  if (!apply) { log.info('update: chờ ghi hosts -> 127.0.0.1 ' + UPDATE_DOMAIN); return { ok: true, planned: true } }
  try {
    atomicWrite(hosts, cur.trimEnd() + '\n127.0.0.1 ' + UPDATE_DOMAIN + ' ' + HOSTS_MARK + '\n')
    log.ok('update: đã chặn tên miền cập nhật trong tệp hosts')
    return { ok: true, changed: true }
  } catch (e) {
    log.warn('update: ghi tệp hosts thất bại (thường do thiếu quyền quản trị) ' + e.message)
    return { ok: false, reason: 'hosts-denied' }
  }
}

/** Khi gỡ đóng băng sẽ tháo dòng hosts do chính chúng ta thêm vào (chỉ tháo dòng có đánh dấu) */
export function unblockUpdateHost({ apply = false } = {}) {
  const hosts = hostsPath()
  if (!existsSync(hosts)) return { ok: false, reason: 'no-hosts' }
  const cur = readText(hosts)
  if (!cur.includes(HOSTS_MARK)) return { ok: true, already: true }
  if (!apply) { log.info('update: chờ gỡ dòng chặn trong tệp hosts'); return { ok: true, planned: true } }
  try {
    const next = cur.split(/\r?\n/).filter((l) => !l.includes(HOSTS_MARK)).join('\n').trimEnd() + '\n'
    atomicWrite(hosts, next)
    log.ok('update: đã gỡ dòng chặn trong tệp hosts')
    return { ok: true, changed: true }
  } catch (e) { log.warn('update: gỡ dòng hosts thất bại ' + e.message); return { ok: false, reason: 'hosts-denied' } }
}

/** Gia cố tùy chọn: đặt ACL từ chối ghi (cần quyền quản trị), sẽ tháo khi gỡ đóng băng
 *
 * Chỉ từ chối hai quyền "ghi dữ liệu / ghi nối tiếp" (WD/AD), **tuyệt đối không từ chối toàn bộ (W)**: trong W có quyền Synchronize,
 * nếu bị chặn thì Node gọi readFileSync sẽ lỗi EPERM ngay (trong khi PowerShell vẫn đọc được nên rất dễ tưởng không có vấn đề). */
function denyWrite(file, { apply = false } = {}) {
  if (!IS_WIN) return // icacls là cơ chế ACL của Windows, macOS/Linux không áp dụng tầng gia cố này
  const user = process.env.USERNAME || ''
  if (!apply) { log.info('update: chờ thêm ACL từ chối ghi ' + file); return }
  try {
    execFileSync('icacls', [file, '/deny', user + ':(WD)'], { stdio: 'ignore', windowsHide: true })
    execFileSync('icacls', [file, '/deny', user + ':(AD)'], { stdio: 'ignore', windowsHide: true })
    log.ok('update: đã thêm ACL từ chối ghi (' + user + ', chỉ chặn ghi/ghi nối tiếp)')
  } catch (e) { log.warn('update: thêm ACL từ chối ghi thất bại (thường do thiếu quyền quản trị) ' + e.message) }
}

function allowWrite(file) {
  if (!IS_WIN) return
  const user = process.env.USERNAME || ''
  try { execFileSync('icacls', [file, '/remove:d', user], { stdio: 'ignore', windowsHide: true }); log.ok('update: đã gỡ ACL từ chối ghi') } catch { /* vốn không tồn tại */ }
}

export function unfreeze(cfg, { apply = false } = {}) {
  const p = ymlPath(cfg)
  const pr = findPristine(cfg)
  if (!pr) {
    // Ngay cả khi thiếu ảnh chụp xuất xưởng vẫn phải gỡ khóa chỉ đọc/ACL/hosts để tránh để sót khóa không ghi được sau khi gỡ cài đặt
    if (apply && existsSync(p)) {
      setReadonly(p, false)
      allowWrite(p)
      unblockUpdateHost({ apply })
    }
    return { ok: false, reason: 'no-pristine' }
  }
  log.info('update: gỡ đóng băng -> khôi phục nguyên bản xuất xưởng')
  if (!apply) return { ok: true, planned: true }
  setReadonly(p, false)
  allowWrite(p)
  unblockUpdateHost({ apply })
  copyAtomic(pr, p)
  const back = readText(p)
  if (FROZEN_RE.test(back)) { log.error('update: sau khi khôi phục vẫn ở trạng thái đóng băng (ảnh chụp pristine có thể đã lưu nhầm)'); return { ok: false, reason: 'still-frozen' } }
  log.ok('update: đã gỡ đóng băng')
  return { ok: true, frozen: false }
}

function copyAtomicDir(src, dst) {
  cpSync(src, dst, { recursive: true })
}

export function clearPristine(cfg) {
  try { unlinkSync(pristinePath(cfg)) } catch {}
  try { unlinkSync(globalPristinePath(cfg)) } catch {}
}

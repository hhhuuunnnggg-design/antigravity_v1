// Tầng L3 asar: viết lại hằng số + đóng gói lại (luôn tính từ bản gốc .armor-orig)
import { existsSync, readFileSync, renameSync, copyFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, copyAtomic, readText, sha256 } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { IS_MAC, appBundleOf } from '../util/platform.mjs'
import { openAsar, readEntry } from '../host/asar/read.mjs'
import { packAsar, assertCanPack } from '../host/asar/pack.mjs'
import { verifyPacked } from '../host/asar/verify.mjs'
import { locateDefaultsModule, rewriteEndpoints, constantsOf } from '../host/asar/rewrite.mjs'
import { injectBadge, badgeMatchesWatermark, MARK as BADGE_MARK } from './badge.mjs'

const localBase = (cfg) => `http://127.0.0.1:${cfg.divert.port}`

/**
 * Dành riêng cho macOS: kiểm tra toàn vẹn ElectronAsarIntegrity của Electron.
 * Trong Info.plist có ElectronAsarIntegrity['Resources/app.asar'].hash = SHA256(byte phần đầu JSON của asar [16, 16+jsonLen)),
 * nếu không khớp thì Electron sẽ từ chối tải ngay trước khi chạy main.js (độc lập và chạy trước bước kiểm tra chữ ký). Bản build Windows không có bước kiểm tra này,
 * nên tầng ide phía trên không cần và không xử lý; trên macOS bắt buộc phải đồng bộ lại plist khi đóng gói lại, nếu không ứng dụng sẽ âm thầm không khởi động được.
 * Luôn tính sẵn nội dung plist mới và xác nhận việc thay thế có hiệu lực rồi mới ghi asar — nếu không khớp thì hủy cả tầng, không để lại sản phẩm dang dở.
 */
export function planAsarIntegritySync(cfg, asarBuf) {
  if (!IS_MAC || !cfg.hostRoot) return null
  const plist = join(appBundleOf(cfg.hostRoot), 'Contents', 'Info.plist')
  if (!existsSync(plist)) return null
  let hash
  try {
    const jsonLen = asarBuf.readUInt32LE(12)
    hash = sha256(asarBuf.subarray(16, 16 + jsonLen))
  } catch { return { err: 'asar header unreadable' } }
  const text = readText(plist)
  const re = /(<key>Resources\/app\.asar<\/key>[\s\S]*?<key>hash<\/key>\s*<string>)[0-9a-fA-F]{64}(<\/string>)/
  if (!re.test(text)) return { err: 'ElectronAsarIntegrity hash entry not found in Info.plist' }
  return { plist, text: text.replace(re, '$1' + hash + '$2'), hash }
}

function applyIntegritySync(plan) {
  if (!plan) return
  atomicWrite(plan.plist, plan.text)
  log.ok('ide: đã đồng bộ ElectronAsarIntegrity trong Info.plist ' + plan.hash.slice(0, 12) + '…')
}

export function status(cfg, profile) {
  if (!existsSync(cfg.asarPath)) return { layer: 'ide', pending: 1, notes: ['asar-missing'] }
  const hasOrig = existsSync(cfg.asarOrigPath)
  let asar
  try { asar = openAsar(cfg.asarPath) } catch (e) { return { layer: 'ide', pending: 1, notes: ['unreadable:' + e.message] } }
  const spec = profile?.asar?.defaultsModule || {}
  const loc = locateDefaultsModule(asar, spec)
  if (!loc.ok) return { layer: 'ide', pending: 1, notes: [loc.why] }
  const consts = constantsOf(readEntry(asar, loc.path).toString('utf8'))
  // Cổng cũng phải khớp chính xác: nếu bản vá chuyển hướng đã ghi xuống đĩa nhưng divert đã dời sang cổng mới thì asar vẫn trỏ vào cổng cũ;
  // chỉ kiểm tra "127.0.0.1:" sẽ đánh giá nhầm lệch cổng này là aligned khiến tài khoản bị ngắt kết nối.
  const base = localBase(cfg)
  const isLocal = consts.length > 0 && consts.every((c) => c.includes(base))
  const localAnyPort = consts.length > 0 && consts.every((c) => c.includes('127.0.0.1:'))
  const mainText = readEntry(asar, '/dist/main.js')?.toString('utf8') || ''
  const badged = mainText.includes(BADGE_MARK)
  const wantWm = cfg.watermark?.enabled === true
  const notes = []
  if (!isLocal && localAnyPort) notes.push('port-drift')
  else if (!isLocal) notes.push('points-at-google')
  if (cfg.badge?.enabled && !badged) notes.push('badge-missing')
  else if (cfg.badge?.enabled && badged && !badgeMatchesWatermark(mainText, wantWm)) notes.push('watermark-drift')
  if (!hasOrig && isLocal) notes.push('missing-original-backup')
  if (asar.unpacked.length === 0) notes.push('unpacked-lost')
  return { layer: 'ide', pending: notes.length, notes, local: isLocal, badged, unpacked: asar.unpacked.length, hasOrig }
}

/** Chuẩn bị nguồn chỉ đọc từ bản gốc (nếu chưa có thì tạm dùng bản live hiện tại, với điều kiện bản live chưa từng bị sửa đổi) */
function sourceFor(cfg) {
  if (existsSync(cfg.asarOrigPath)) return { path: cfg.asarOrigPath, pristine: true }
  const cur = openAsar(cfg.asarPath)
  const spec = { mustContain: ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint'] }
  const loc = locateDefaultsModule(cur, spec)
  const local = loc.ok && constantsOf(readEntry(cur, loc.path).toString('utf8')).some((c) => c.includes('127.0.0.1:'))
  return { path: cfg.asarPath, pristine: !local }
}

/**
 * Bảo toàn bản vá bên thứ ba (Issue #46: ví dụ plugin bản địa hóa chỉnh sửa tệp UI/NLS trong app.asar):
 * So sánh bản gốc xuất xưởng origAsar với liveAsar hiện có trên đĩa; ngoài các mô-đun do chính chúng ta tiếp quản (lsDefaults / main.js),
 * mọi mục có hàm băm byte thay đổi đều được đưa nguyên vẹn vào overrides của lần đóng gói lại này, đảm bảo "cài/nâng cấp bọc giáp không xóa mất gói bản địa hóa".
 */
export function collectThirdPartyOverrides(origAsar, liveAsar, ownPaths = new Set()) {
  const preserved = new Map()
  if (!origAsar || !liveAsar) return preserved
  for (const e of origAsar.packed) {
    if (ownPaths.has(e.path)) continue
    const origBuf = readEntry(origAsar, e.path)
    const liveBuf = readEntry(liveAsar, e.path)
    if (!origBuf || !liveBuf) continue
    if (origBuf.length !== liveBuf.length || sha256(origBuf) !== sha256(liveBuf)) {
      preserved.set(e.path, Buffer.from(liveBuf))
    }
  }
  return preserved
}

export function install(cfg, { apply = false, profile = null } = {}) {
  const st = status(cfg, profile)
  if (st.pending === 0) { log.info('ide: already local (noop)'); return { changed: false } }
  if (st.notes.includes('asar-missing')) { log.error('ide: không tìm thấy app.asar'); return { changed: false, reason: 'missing' } }

  const src = sourceFor(cfg)
  if (!src.pristine) {
    log.error('ide: app.asar hiện tại đã trỏ về cục bộ nhưng thiếu bản sao lưu gốc — lệnh rollback --layer=ide cần bản gốc, hãy bổ sung bản sao lưu trước khi tiếp tục')
    return { changed: false, reason: 'missing-original-backup' }
  }
  const asar = openAsar(src.path)
  assertCanPack(asar)
  const spec = profile?.asar?.defaultsModule || {}
  const loc = locateDefaultsModule(asar, spec)
  if (!loc.ok) { log.error('ide: ' + loc.why + ' (' + (loc.hits || []).length + ' ứng viên)'); return { changed: false, reason: loc.why } }
  const rw = rewriteEndpoints(asar, { modulePath: loc.path, base: localBase(cfg) })
  if (!rw.ok) { log.error('ide: viết lại endpoint thất bại ' + rw.why); return { changed: false, reason: rw.why } }

  log.info(`ide: mô-đun ${loc.path}  ${rw.before.join(' | ')} → ${rw.after.join(' | ')}`)
  const overrides = new Map([[loc.path, rw.override]])

  if (cfg.badge?.enabled) {
    const bd = injectBadge(asar, undefined, { watermark: cfg.watermark?.enabled === true })
    if (!bd.ok) log.warn('ide: tiêm huy hiệu thất bại ' + bd.why)
    else if (bd.changed) { overrides.set(bd.path, bd.override); log.info('ide: đã chuẩn bị huy hiệu (' + bd.path + ')') }
    else log.info('ide: huy hiệu đã tồn tại')
  }

  // Nếu người dùng từng cài bản vá bản địa hóa/giao diện bên thứ ba lên app.asar đã bọc giáp, giữ lại các mục không xung đột để không bị đóng gói lại từ bản gốc ghi đè (Issue #46)
  if (cfg.ide?.preserveThirdParty !== false && src.path === cfg.asarOrigPath && existsSync(cfg.asarPath)) {
    try {
      const liveAsar = openAsar(cfg.asarPath)
      const ownPaths = new Set([loc.path, '/dist/main.js'])
      const thirdParty = collectThirdPartyOverrides(asar, liveAsar, ownPaths)
      if (thirdParty.size > 0) {
        for (const [p, b] of thirdParty) overrides.set(p, b)
        log.info(`ide: phát hiện bản vá bên thứ ba (như gói bản địa hóa), đã bảo toàn nguyên vẹn ${thirdParty.size} tệp`)
      }
    } catch { /* quay về dùng bản gốc sạch khi live bị hỏng */ }
  }
  const { buf, packedCount, unpackedCount } = packAsar(asar, overrides)
  log.info(`ide: packed=${packedCount} unpacked=${unpackedCount} size ${asar.size} → ${buf.length}`)
  if (!apply) return { changed: false, planned: true }

  const tmp = cfg.asarPath + '.new'
  atomicWrite(tmp, buf)
  const v = verifyPacked(asar, tmp, { host: cfg.hostRoot, overrides, expectVersion: profile?.hostVersion || null })
  if (!v.ok) {
    log.error('ide: tự kiểm tra theo chuẩn ứng dụng chủ thất bại — ' + v.reasons.join(', '))
    return { changed: false, reason: 'verify-failed', reasons: v.reasons, tmp }
  }
  log.ok('ide: cả bốn bước tự kiểm tra đều đạt')
  // macOS: phần đầu asar đã đổi, bắt buộc đồng bộ hàm băm toàn vẹn trong Info.plist (lập kế hoạch trước, nếu không tính được thì không ghi xuống đĩa)
  const integ = planAsarIntegritySync(cfg, buf)
  if (integ?.err) {
    log.error('ide: lập kế hoạch đồng bộ AsarIntegrity cho macOS thất bại, hủy ghi xuống đĩa: ' + integ.err)
    return { changed: false, reason: 'asar-integrity-sync' }
  }
  if (!existsSync(cfg.asarOrigPath)) copyAtomic(src.path, cfg.asarOrigPath)
  // Electron đang chạy sẽ khóa app.asar nên rename sẽ báo EPERM. Thử rename trước, rồi thử ghi đè trực tiếp;
  // nếu cả hai đều thất bại thì giữ sản phẩm tại app.asar.new và yêu cầu rõ "thoát hẳn ứng dụng rồi chạy ensure --apply".
  try {
    renameSync(tmp, cfg.asarPath)
    applyIntegritySync(integ)
    log.ok('ide: đã ghi app.asar (bản gốc ' + cfg.asarOrigPath + ')')
    if (cfg.badge?.enabled) log.info('ide: huy hiệu có hiệu lực cùng asar, sau khi khởi động lại dùng agarmor badge check để kiểm tra lại (nếu thiếu hãy chạy badge push)')
    return { changed: true, bytes: buf.length }
  } catch {
    try {
      copyFileSync(tmp, cfg.asarPath)
      rmSync(tmp, { force: true })
      applyIntegritySync(integ)
      log.ok('ide: đã ghi đè app.asar')
      return { changed: true, bytes: buf.length, via: 'copy' }
    } catch {
      const keep = cfg.asarPath + '.new'
      try { renameSync(tmp, keep) } catch {}
      log.warn('ide: ứng dụng đang khóa app.asar nên ghi thất bại — sản phẩm được giữ tại ' + keep)
      log.warn('ide: hãy thoát hoàn toàn Antigravity rồi chạy agarmor ensure --apply để hoàn tất ghi đĩa')
      return { changed: false, reason: 'pending-restart', staged: keep }
    }
  }
}

export function rollback(cfg) {
  if (!existsSync(cfg.asarOrigPath)) return { restored: false, reason: 'no-original-backup' }
  // Electron đang chạy sẽ khóa asar nên rename sẽ báo EPERM, dự phòng bằng ghi đè trực tiếp
  const restore = () => {
    try { copyAtomic(cfg.asarOrigPath, cfg.asarPath) }
    catch { copyFileSync(cfg.asarOrigPath, cfg.asarPath) }
    // Có thể tính lại hàm băm phần đầu của bản gốc (xuất xưởng): sau khi khôi phục asar cần đồng bộ lại hàm băm trong plist, nếu không sẽ bị kiểm tra toàn vẹn chặn khi khởi động
    const integ = planAsarIntegritySync(cfg, readFileSync(cfg.asarPath))
    if (integ?.err) log.warn('ide: đồng bộ AsarIntegrity sau khi khôi phục thất bại: ' + integ.err)
    else applyIntegritySync(integ)
    return { restored: true }
  }
  try { return restore() }
  catch (e) { return { restored: false, reason: 'locked:' + e.code } }
}

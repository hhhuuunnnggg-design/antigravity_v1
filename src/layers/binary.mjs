// Lớp L5 nhị phân (binary): vá đồng độ dài (marker lũy đẳng, bản gốc định địa chỉ theo nội dung, tự khôi phục nếu verify không đạt)
import { existsSync, readFileSync, renameSync, copyFileSync, rmSync, chmodSync, openSync, readSync, closeSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { atomicWrite, sha256, writeJson } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { applyEdits, diffRanges, changesWithin, resolveOverlaps } from '../util/bytes.mjs'
import { planEdits } from '../host/anchors.mjs'
import { guidelineEdits, renameEdits, scanGuidelines, rollbackTable } from './guidelines.mjs'
import { verifyBinary } from '../host/verify.mjs'
import { shapeGate, OWN_MARKER_DEFAULT } from '../host/profile.mjs'
import { saveOriginal, restoreOriginal, refreshStaleOriginal, getOriginal, originalKeyFor } from '../state/backups.mjs'
import { clearStamp, writeStamp } from '../state/stamp.mjs'
import { IS_MAC, IS_WIN, adhocSignFile } from '../util/platform.mjs'
export const BINARY_LAYER = true

export function status(cfg, profile) {
  if (!existsSync(cfg.binaryPath)) return { layer: 'binary', pending: 1, notes: ['binary-missing'] }
  const buf = readFileSync(cfg.binaryPath)
  const g = shapeGate(cfg, profile, buf)
  const v = verifyBinary(cfg, profile)
  const notes = [...g.problems]
  if (g.shape === 'foreign') notes.push('need-reanchor')
  if (g.shape === 'foreign-armor') notes.push('foreign-armor')
  if (g.shape === 'armored-residual' && !v.clean) notes.push('residual:' + g.pending)
  // Chưa bọc giáp cũng tính là hạng mục chờ xử lý: reasons của verify chính là các thiếu sót (thiếu marker / điểm neo vẫn còn)
  if (!v.clean && !['foreign', 'foreign-armor'].includes(g.shape)) notes.push(...v.reasons.slice(0, 3))
  // Đã bọc giáp nhưng kho bản gốc không có bản gốc -> khi gỡ cài đặt sẽ không khôi phục được, bắt buộc báo ra
  if (g.armored && !originalKeyFor(cfg, cfg.binaryPath)) notes.push('no-original')
  return { layer: 'binary', pending: notes.length, notes, shape: g.shape, covered: g.pending, total: g.total }
}

/** Tự kiểm tra thực thi: chạy thử `--stamp` trên tệp đã vá, mã thoát khác 0 nghĩa là vá lỗi */
export function stampCheck(exePath, { timeoutMs = 15000 } = {}) {
  let target = exePath
  let cleanupPath = null
  if (!IS_WIN) {
    // Bản sao do atomicWrite ghi ra trên macOS/Linux không có quyền thực thi, cần cấp trước (tệp tmp này sau đó sẽ rename vào ứng dụng chủ và giữ 755).
    try { chmodSync(exePath, 0o755) } catch {}
  }
  if (IS_MAC) {
    // Trên arm64, tệp Mach-O bị mất hiệu lực chữ ký sẽ bị nhân hệ điều hành kill ngay, nên tự kiểm tra phải chạy trên một bản sao đã ký;
    // nhưng ký trực tiếp lên tmp sẽ làm đổi kích thước tệp (kích thước blob chữ ký khác đi), phá vỡ bất biến đồng độ dài toàn kho và khiến verify hoàn tác ngay.
    // Cách làm đúng: ký một bản sao dùng một lần để chạy --stamp, giữ nguyên tmp chưa ký đúng độ dài, rồi ký đồng bộ cả bundle bằng codesign --deep sau đó.
    if (isMachO(exePath)) {
      cleanupPath = exePath + '.stamptest'
      try {
        copyFileSync(exePath, cleanupPath)
        chmodSync(cleanupPath, 0o755)
        adhocSignFile(cleanupPath)
        target = cleanupPath
      } catch { cleanupPath = null; target = exePath }
    }
  }
  try {
    const out = execFileSync(target, ['--stamp'], { timeout: timeoutMs, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    return { ok: true, out: String(out).trim().split('\n')[0] || 'ok' }
  } catch (e) {
    return { ok: false, err: (e.stderr || e.message || '').toString().slice(0, 200) }
  } finally {
    if (cleanupPath) { try { rmSync(cleanupPath, { force: true }) } catch {} }
  }
}

function isMachO(p) {
  let fd
  try {
    fd = openSync(p, 'r')
    const b = Buffer.alloc(4)
    readSync(fd, b, 0, 4, 0)
    const magics = ['feedfacf', 'cffaedfe', 'cafebabe', 'bebafeca']
    return magics.includes(b.toString('hex'))
  } catch { return false } finally { if (fd !== undefined) { try { closeSync(fd) } catch {} } }
}

function swapInto(cfg, tmp, { force = false } = {}) {
  // Tệp exe đang chạy sẽ bị khóa: trước tiên thử lặp rename (theo cách của gói tham chiếu), kế tiếp ghi đè, cuối cùng để lại .new chờ khởi động lại.
  // 2026-12-10: tăng số lần thử từ 8x400ms lên 20x700ms (khoảng 14 giây). Cây tiến trình con của Electron thường giải phóng
  // handle exe chậm hơn tiến trình chính vài giây; cửa sổ 3.2 giây cũ không đủ trên máy chậm, gây lỗi locked và để lại
  // "language_server.exe chưa bọc giáp". Khi có --force sẽ kết liễu tiến trình còn sót rồi thử lại.
  // Trên macOS, rename tệp đang bị chiếm cũng có thể trả EPERM và được cơ chế thử lại này xử lý.
  for (let i = 0; i < 20; i++) {
    try { renameSync(tmp, cfg.binaryPath); return 'renamed' } catch { sleepSync(700) }
    if (force && i === 6) killHostTree()
  }
  for (let i = 0; i < 8; i++) {
    try { copyFileSync(tmp, cfg.binaryPath); rmSync(tmp, { force: true }); return 'copied' } catch { sleepSync(700) }
  }
  return 'locked'
}

/** Phương án dự phòng khi có --force: kết thúc toàn bộ cây tiến trình ứng dụng chủ còn sót (phân nhánh theo hệ điều hành) */
function killHostTree() {
  if (!IS_WIN) {
    for (const n of ['Antigravity', 'language_server']) {
      try { execFileSync('pkill', ['-9', '-f', n], { stdio: 'ignore', timeout: 15000 }) } catch { /* Không có tiến trình nào khớp (pkill trả mã 1 khi không tìm thấy) */ }
    }
    return
  }
  for (const n of ['Antigravity.exe', 'language_server.exe']) {
    try { execFileSync('taskkill', ['/F', '/T', '/IM', n], { stdio: 'ignore', timeout: 15000, windowsHide: true }) } catch { /* Không có tiến trình này */ }
  }
}

function sleepSync(ms) {
  try { execFileSync(process.execPath, ['-e', `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,${ms})`], { stdio: 'ignore', windowsHide: true }) } catch { /* Nỗ lực tối đa */ }
}

export function install(cfg, { apply = false, profile, force = false } = {}) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  let buf = readFileSync(cfg.binaryPath)
  let g = shapeGate(cfg, profile, buf)

  if (g.shape === 'foreign' && !force) { log.error('binary: trạng thái hình dạng foreign, cần chạy reanchor trước'); return { changed: false, reason: 'need-reanchor' } }
  if (g.shape === 'foreign-armor' && !force) { log.error('binary: phát hiện lớp bọc giáp lạ từ bên ngoài, cần truyền --force-foreign'); return { changed: false, reason: 'foreign-armor' } }
  if (g.shape === 'armored' && verifyBinary(cfg, profile).clean) {
    // Đã bọc giáp và toàn vẹn -> không cần làm gì thêm. Tuy nhiên cần xác nhận **kho bản gốc có chứa bản gốc của tệp exe trên máy này**,
    // nếu không sau này gỡ cài đặt từ một thư mục giải nén mới sẽ báo no-original và tệp exe vẫn kẹt ở trạng thái đã vá (từng gặp thực tế ở v3.1.1).
    const hasOrig = Boolean(originalKeyFor(cfg, cfg.binaryPath))
    if (!hasOrig) {
      log.warn('binary: đã bọc giáp nhưng kho bản gốc không có bản gốc tương ứng — khi gỡ cài đặt sẽ không khôi phục được tệp exe')
      log.warn('        cách xử lý: chạy uninstall.ps1 để khôi phục bản chính thức rồi cài lại, hoặc chép language_server.exe chính thức vào resources\\bin')
      return { changed: false, reason: 'no-original', warning: true }
    }
    log.info('binary: đã bọc giáp và kiểm tra sạch (bỏ qua)')
    return { changed: false }
  }

  // Trạng thái vá dở dang: khôi phục bản gốc trước rồi mới vá lại (tránh ghi đè khoảng trắng lần hai)
  let origKey = originalKeyFor(cfg, cfg.binaryPath)
  if (g.armored && !verifyBinary(cfg, profile).clean) {
    log.warn('binary: đã bọc giáp nhưng còn tồn dư, khôi phục bản gốc trước khi vá lại')
    const orig = origKey ? getOriginal(cfg, origKey) : null
    if (!orig) { log.error('binary: không tìm thấy bản gốc, hãy chạy rollback --layer=binary trước'); return { changed: false, reason: 'no-original' } }
    if (apply) { atomicWrite(cfg.binaryPath, orig.buf); buf = orig.buf; g = shapeGate(cfg, profile, buf) }
    else buf = orig.buf
  }

  const plan = planEdits(buf, profile)
  const r = plan.report

  // Điều khoản giới hạn chính thức: xóa trắng toàn câu + vô hiệu hóa mẫu system prompt chính thức.
  // Gộp chung với danh sách sửa điểm neo để giải chồng lấn thống nhất rồi ghi một lần (tránh ghi đè lần hai lên chỗ đã điền khoảng trắng).
  const gd = guidelineEdits(buf)
  const rn = renameEdits(buf)
  const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
  plan.edits = merged.edits
  plan.report.overlapsDropped += merged.dropped
  plan.report.overlapsClipped += merged.clipped
  log.info(`binary: điều khoản câu=${gd.edits.length}(bỏ qua ${gd.report.misses.length}) đổi tên=${rn.edits.length}(bỏ qua ${rn.report.misses.length})`)
  log.info(`binary: shape=${g.shape} block=${r.block.ok ? 'fit ' + r.block.span + 'B' : r.block.why}`)
  log.info(`binary: cấp câu ${r.sentences}(bỏ qua ${r.sentenceSkipped})  chuỗi cố định ${r.fixed}(bỏ qua ${r.fixedSkipped})  cấp dòng ${r.line}(bỏ qua ${r.lineSkipped})`)
  log.info(`binary: chồng lấn dropped=${r.overlapsDropped} clipped=${r.overlapsClipped}  tổng số chỉnh sửa ${plan.edits.length}`)
  if (r.misses.length) { log.warn('binary: thiếu ' + r.misses.length + ' mục: ' + r.misses.slice(0, 5).join(' / ')); }
  if (!plan.edits.length) { log.error('binary: không có chỉnh sửa nào để áp dụng'); return { changed: false, reason: 'no-edits' } }
  if (!apply) return { changed: false, planned: true, edits: plan.edits.length }

  const { out, applied, unfit } = applyEdits(buf, plan.edits)
  if (unfit) log.warn('binary: ' + unfit + ' mục không đủ chỗ sau khi căn bằng độ dài')

  // Bảng hoàn tác: ghi lại từng khoảng đã bị xóa trắng để khôi phục chính xác nguyên văn khi hoàn tác
  const gdRollback = rollbackTable(buf, plan.edits.filter((e) => e.label))
  try {
    writeJson(join(cfg.stateDir, 'guidelines-rollback.json'), {
      at: new Date().toISOString(), source: cfg.binaryPath, edits: gdRollback,
    })
  } catch (e) { log.warn('binary: ghi bảng hoàn tác thất bại: ' + e.message) }

  const gdScan = scanGuidelines(out)
  if (!gdScan.clean) log.warn('binary: còn sót điều khoản ' + JSON.stringify(gdScan.sentencesLeft) + ' mẫu=' + gdScan.templatesLeft)
  const d = diffRanges(buf, out)
  if (!d.sameLength) { log.error('binary: độ dài tệp đã thay đổi (vi phạm bất biến đồng độ dài)'); return { changed: false, reason: 'length-changed' } }
  const outside = changesWithin(d, plan.edits)
  if (outside.length) { log.warn('binary: phát hiện ' + outside.length + ' vùng bị sửa ngoài kế hoạch') }

  // Bản gốc: lưu trước khi vá nếu chưa bọc giáp (định địa chỉ theo nội dung); nếu đã bọc giáp thì giữ bản gốc cũ
  if (!g.armored) {
    refreshStaleOriginal(cfg, cfg.binaryPath, marker)
    origKey = saveOriginal(cfg, cfg.binaryPath, buf, { why: 'pre-binary' }).key
  }

  const tmp = cfg.binaryPath + '.new'
  atomicWrite(tmp, out)

  // Trước khi thay thế vào đĩa, chứng minh tệp exe vẫn chạy được (--stamp là cờ in thông tin bản dựng sẵn có của ứng dụng chủ)
  const st = stampCheck(tmp)
  if (!st.ok) {
    log.error('binary: tự kiểm tra --stamp thất bại, hủy thay thế. ' + (st.err || ''))
    try { rmSync(tmp, { force: true }) } catch {}
    return { changed: false, reason: 'stamp-failed' }
  }
  log.ok('binary: tự kiểm tra --stamp đạt (' + st.out + ')')

  const how = swapInto(cfg, tmp, { force })
  if (how === 'locked') {
    log.error('binary: không thể ghi đè (language_server đang khóa tệp exe) — hãy thoát Antigravity rồi chạy ensure --apply')
    return { changed: false, reason: 'locked', staged: tmp }
  }
  log.ok(`binary: đã ghi (${how}), ${applied} vị trí / ${d.bytes} byte`)

  const v = verifyBinary(cfg, profile, { planned: { edits: plan.edits, original: buf } })
  if (!v.clean) {
    log.error('binary: kiểm tra verify không đạt — tự động khôi phục bản gốc. ' + v.reasons.join(', '))
    const orig = origKey ? getOriginal(cfg, origKey) : null
    if (orig) {
      atomicWrite(cfg.binaryPath, orig.buf)
      if (!IS_WIN) { try { chmodSync(cfg.binaryPath, 0o755) } catch {} }
      log.warn('binary: đã hoàn tác về bản gốc')
    }
    return { changed: true, reason: 'verify-failed', reasons: v.reasons }
  }
  writeStamp(cfg, { layers: { binary: { hash: sha256(out), version: profile.hostVersion } } })
  log.ok('binary: kiểm tra verify sạch')
  log.warn('binary: cần khởi động lại Antigravity để thay đổi có hiệu lực')
  return { changed: true, edits: applied }
}

export function rollback(cfg, profile) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  const hit = restoreOriginal(cfg, cfg.binaryPath, marker)
  if (!hit) return { restored: false, reason: 'no-original' }
  // restoreOriginal dùng atomicWrite nên trên macOS/Linux sẽ mất quyền thực thi, cần cấp lại (ký lại bundle macOS thực hiện ở tầng CLI)
  if (!IS_WIN) { try { chmodSync(cfg.binaryPath, 0o755) } catch {} }
  clearStamp(cfg)
  return { restored: true }
}

function sha256OriginalKey(cfg) {
  const buf = existsSync(cfg.binaryPath) ? readFileSync(cfg.binaryPath) : null
  return buf ? sha256(buf).slice(0, 16) : ''
}

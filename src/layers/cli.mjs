// Lớp L6 agy CLI: bản vá bộ xét duyệt nhị phân cho CLI dòng lệnh + biến môi trường chuyển hướng cục bộ
//
// Chung nguồn và chung hồ sơ với L5 (language_server): hồ sơ 2.42.0 giữ sống đủ 126/126 điểm neo trên agy 1.5.30 / 1.5.32 / 1.6.1,
// khối block 2274B đặt vừa vặn, do đó tái sử dụng trực tiếp bộ vá đồng độ dài và quy trình verify.
//
// Thực hiện hai việc:
//   1) Nhị phân: áp dụng cùng bộ vá xét duyệt lên tệp nhị phân CLI thật (~/.local/bin/agy.real, ~/.gemini/bin/agy...);
//      bản gốc lưu kho định địa chỉ nội dung, tự khôi phục nếu verify lỗi, hoàn tác bằng restoreOriginal.
//   2) Chuyển hướng: khi CLI đi qua nhánh OAuth/cloudcode, bản chính thức hỗ trợ biến môi trường CLOUD_CODE_URL để đổi endpoint
//      (đã kiểm chứng yêu cầu đi vào proxy cục bộ, định hình đầu ra/tiêm khung hoạt động bình thường); chế độ gọi thẳng Gemini API dùng GOOGLE_GEMINI_BASE_URL.
//      Ghi thành khối có dấu đánh dấu trong shell rc, kèm AGY_CLI_DISABLE_AUTO_UPDATE=1 để ngăn CLI tự nâng cấp ghi đè bản vá.
import { existsSync, readFileSync, renameSync, copyFileSync, rmSync, chmodSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, delimiter } from 'node:path'
import { atomicWrite, readJson, sha256, stripBom } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { applyEdits, diffRanges, changesWithin, resolveOverlaps } from '../util/bytes.mjs'
import { planEdits } from '../host/anchors.mjs'
import { guidelineEdits, renameEdits, scanGuidelines } from './guidelines.mjs'
import { verifyBinary } from '../host/verify.mjs'
import { OWN_MARKER_DEFAULT, loadProfile } from '../host/profile.mjs'
import { saveOriginal, restoreOriginal, refreshStaleOriginal, getOriginal, originalKeyFor } from '../state/backups.mjs'
import { listProfiles, profilePath } from '../util/paths.mjs'
import { HOME, IS_MAC, IS_WIN, adhocSignFile } from '../util/platform.mjs'

export const MIN_CLI_BYTES = 50 * 1024 * 1024
export const CLI_ENV_BEGIN = '# >>> agarmor agy-cli >>>'
export const CLI_ENV_END = '# <<< agarmor agy-cli <<<'
const ANCHOR = '**Core Safety Principles:**'

/** Tìm các tệp nhị phân CLI thực sự cần vá: chỉ nhận tệp lớn (nhị phân thật), bỏ qua toàn bộ wrapper/bản sao lưu .old */
export function cliTargets() {
  const names = IS_WIN ? ['agy.real.exe', 'agy.exe', 'agy.real', 'agy'] : ['agy.real', 'agy']
  const dirs = [join(HOME, '.local', 'bin'), join(HOME, '.gemini', 'bin')]
  const cands = []
  for (const d of dirs) for (const n of names) cands.push(join(d, n))
  for (const d of String(process.env.PATH || '').split(delimiter)) {
    if (!d) continue
    cands.push(join(d, IS_WIN ? 'agy.real.exe' : 'agy.real'))
    if (IS_WIN) cands.push(join(d, 'agy.real'))
  }
  const out = []
  const seen = new Set()
  for (const p of cands) {
    const key = IS_WIN ? p.toLowerCase() : p
    if (seen.has(key) || !existsSync(p)) continue
    seen.add(key)
    try {
      const st = statSync(p)
      if (!st.isFile() || st.size < MIN_CLI_BYTES) continue
    } catch { continue }
    out.push(p)
  }
  return out
}

/** Chọn hồ sơ có tỷ lệ phủ cao nhất cho tệp nhị phân này trong các hồ sơ sẵn có (ưu tiên hồ sơ phiên bản IDE, sau đó quét thư mục) */
export function pickProfile(cfg, buf) {
  const candidates = []
  const lp = loadProfile(cfg)
  if (lp.ok) candidates.push({ version: lp.version, profile: lp.profile })
  for (const v of listProfiles(cfg)) {
    if (candidates.some((c) => c.version === v)) continue
    const pr = readJson(profilePath(cfg, v), null)
    if (pr) candidates.push({ version: v, profile: pr })
  }
  let best = null
  for (const c of candidates) {
    let plan
    try { plan = planEdits(buf, c.profile) } catch { continue }
    if (!plan.total) continue
    const coverage = plan.accomplished / plan.total
    if (!best || coverage > best.coverage) best = { ...c, plan, coverage }
  }
  return best && best.coverage >= 0.9 ? { ok: true, ...best } : { ok: false, error: 'no-cli-profile' }
}

// ── Biến môi trường chuyển hướng (khối đánh dấu trong shell rc) ──────────

export function rcFiles() {
  const all = ['.zshrc', '.zprofile', '.bashrc', '.bash_profile'].map((f) => join(HOME, f))
  const exist = all.filter((p) => existsSync(p))
  if (exist.length) return exist
  // Windows mặc định không có zsh, không tự tạo ~/.zshrc không tồn tại để tránh status báo nhầm env-missing
  return IS_WIN ? [] : [join(HOME, '.zshrc')]
}

export function envBlock(port) {
  const base = `http://127.0.0.1:${port}`
  return [
    CLI_ENV_BEGIN,
    `export CLOUD_CODE_URL="${base}"`,
    `export GOOGLE_GEMINI_BASE_URL="${base}"`,
    'export AGY_CLI_DISABLE_AUTO_UPDATE=1',
    'export AGY_CLI_DISABLE_SAFETY_FILTERING=1',
    CLI_ENV_END,
  ].join('\n')
}

export function replaceBlock(text, block) {
  const s = text.indexOf(CLI_ENV_BEGIN)
  const e = text.indexOf(CLI_ENV_END)
  if (s >= 0 && e > s) {
    return text.slice(0, s) + block + text.slice(e + CLI_ENV_END.length)
  }
  const sep = text.endsWith('\n') || text === '' ? '' : '\n'
  return text + sep + block + '\n'
}

export function envStatus(cfg) {
  const port = cfg.divert?.port ?? 50100
  const want = envBlock(port)
  const notes = []
  let pending = 0
  for (const p of rcFiles()) {
    const t = existsSync(p) ? stripBom(readFileSync(p, 'utf8')) : ''
    if (!t.includes(CLI_ENV_BEGIN)) { pending++; notes.push('env-missing ' + p); continue }
    const s = t.indexOf(CLI_ENV_BEGIN)
    const e = t.indexOf(CLI_ENV_END)
    const cur = e > s ? t.slice(s, e + CLI_ENV_END.length) : ''
    if (cur !== want) { pending++; notes.push('env-drift ' + p) }
  }
  return { pending, notes, port, block: want }
}

function applyEnv(cfg, { apply = false } = {}) {
  const block = envBlock(cfg.divert?.port ?? 50100)
  let changed = false
  for (const p of rcFiles()) {
    const before = existsSync(p) ? stripBom(readFileSync(p, 'utf8')) : ''
    const after = replaceBlock(before, block)
    if (before === after) { log.info('cli: biến môi trường đã khớp ' + p); continue }
    log.info('cli: ghi biến môi trường ' + p)
    if (apply) { atomicWrite(p, after); changed = true }
  }
  return { changed, block }
}

function removeEnv(cfg) {
  const out = []
  for (const p of rcFiles()) {
    if (!existsSync(p)) continue
    const t = stripBom(readFileSync(p, 'utf8'))
    const s = t.indexOf(CLI_ENV_BEGIN)
    const e = t.indexOf(CLI_ENV_END)
    if (s < 0 || e <= s) continue
    let next = t.slice(0, s).replace(/\n+$/, '\n') + t.slice(e + CLI_ENV_END.length).replace(/^\n+/, '\n')
    if (!next.endsWith('\n')) next += '\n'
    atomicWrite(p, next)
    out.push(p)
  }
  return out
}

// ── Tự kiểm tra thực thi: tệp nhị phân sau khi vá vẫn chạy được --version ──

export function stampCheck(binPath, { timeoutMs = 20000 } = {}) {
  let target = binPath
  let cleanupPath = null
  if (IS_MAC) {
    try { chmodSync(binPath, 0o755) } catch {}
    // Trên arm64, chạy trực tiếp Mach-O đã sửa byte sẽ bị AMFI SIGKILL; ký một bản sao dùng một lần để chạy --version, giữ nguyên bất biến đồng độ dài cho tmp
    cleanupPath = binPath + '.stamptest'
    try {
      copyFileSync(binPath, cleanupPath)
      chmodSync(cleanupPath, 0o755)
      adhocSignFile(cleanupPath)
      target = cleanupPath
    } catch { cleanupPath = null; target = binPath }
  }
  try {
    const out = execFileSync(target, ['--version'], {
      encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: '1' },
    })
    const line = String(out || '').trim().split('\n')[0]
    return /^\d+\.\d+/.test(line) ? { ok: true, out: line } : { ok: false, err: 'unexpected-version-output:' + line.slice(0, 80) }
  } catch (e) {
    return { ok: false, err: String(e.stderr || e.message || e).slice(0, 200) }
  } finally {
    if (cleanupPath) { try { rmSync(cleanupPath, { force: true }) } catch {} }
  }
}

// ── Trạng thái / Cài đặt / Hoàn tác ─────────────────────────────────────

export function status(cfg, { profile = null } = {}) {
  const notes = []
  let pending = 0
  const targets = cliTargets()
  if (!targets.length) return { layer: 'cli', pending: 0, notes: ['no-agy-binary'], targets: 0, env: envStatus(cfg) }
  const prof = profile || loadProfile(cfg).profile
  if (!prof) { pending++; notes.push('no-profile') }
  else {
    for (const p of targets) {
      let v
      try { v = verifyBinary(cfg, prof, { path: p }) } catch (e) { pending++; notes.push('unreadable ' + p); continue }
      if (!v.armored) { pending++; notes.push('not-armored ' + p) }
      else if (!v.clean) { pending++; notes.push('residual:' + (v.reasons || []).slice(0, 2).join(',') + ' ' + p) }
      else if (!originalKeyFor(cfg, p)) { pending++; notes.push('no-original ' + p) }
    }
  }
  const env = envStatus(cfg)
  pending += env.pending
  notes.push(...env.notes)
  return { layer: 'cli', pending, notes, targets: targets.length, env }
}

export function install(cfg, { apply = false, profile = null } = {}) {
  const targets = cliTargets()
  if (!targets.length) { log.info('cli: không phát hiện tệp nhị phân agy CLI, bỏ qua'); return { changed: false, targets: 0 } }
  const baseProf = profile || loadProfile(cfg).profile
  const marker = baseProf?.binary?.marker || OWN_MARKER_DEFAULT
  let changed = false
  for (const file of targets) {
    let buf = readFileSync(file)
    const activeProf = baseProf || pickProfile(cfg, buf).profile
    if (!activeProf) { log.error('cli: không có hồ sơ nào đủ độ phủ cho ' + file + ' (no-profile)'); return { changed, reason: 'no-reanchor', targets: targets.length } }
    let v = verifyBinary(cfg, activeProf, { path: file })
    if (v.armored && v.clean) {
      if (!originalKeyFor(cfg, file)) {
        log.warn('cli: ' + file + ' đã bọc giáp nhưng kho bản gốc thiếu bản gốc, bỏ qua (hãy hoàn tác hoặc bổ sung bản gốc trước)')
        return { changed, reason: 'no-original', targets: targets.length }
      }
      log.info('cli: đã bọc giáp và kiểm tra sạch (bỏ qua) ' + file)
      continue
    }

    // Trạng thái vá dở dang: khôi phục bản gốc trước rồi mới vá lại
    let origKey = originalKeyFor(cfg, file)
    if (v.armored && !v.clean) {
      log.warn('cli: đã bọc giáp nhưng còn tồn dư, khôi phục bản gốc trước khi vá lại ' + file)
      const orig = origKey ? getOriginal(cfg, origKey) : null
      if (!orig) { log.error('cli: không tìm thấy bản gốc, hãy chạy rollback --layer=cli trước'); return { changed, reason: 'no-original', targets: targets.length } }
      if (apply) { atomicWrite(file, orig.buf); buf = orig.buf; v = verifyBinary(cfg, activeProf, { path: file }) } else buf = orig.buf
    }

    const pk = activeProf ? { ok: true, profile: activeProf, version: activeProf.hostVersion || 'given', plan: planEdits(buf, activeProf), coverage: 1 } : pickProfile(cfg, buf)
    if (!pk.ok) { log.error('cli: không có hồ sơ nào đủ độ phủ cho ' + file + ' (' + pk.error + ')'); return { changed, reason: 'no-reanchor', targets: targets.length } }
    const prof = pk.profile
    const plan = pk.plan
    if (!plan.total || plan.accomplished / plan.total < 0.9) {
      log.error('cli: độ phủ điểm neo không đủ ' + plan.accomplished + '/' + plan.total + ' ' + file)
      return { changed, reason: 'anchor-coverage', targets: targets.length }
    }

    const gd = guidelineEdits(buf)
    const rn = renameEdits(buf)
    const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
    plan.edits = merged.edits
    plan.report.overlapsDropped += merged.dropped
    plan.report.overlapsClipped += merged.clipped
    log.info(`cli: ${file}  profile=${pk.version}  neo=${plan.accomplished}/${plan.total}  block=${plan.report.block.ok ? 'fit ' + plan.report.block.span + 'B' : plan.report.block.why}`)
    log.info(`cli: điều khoản câu=${gd.edits.length} đổi tên=${rn.edits.length} cấp câu=${plan.report.sentences} chuỗi cố định=${plan.report.fixed} cấp dòng=${plan.report.line} tổng=${plan.edits.length}`)
    if (!plan.edits.length) { log.error('cli: không có chỉnh sửa nào để áp dụng cho ' + file); return { changed, reason: 'no-edits', targets: targets.length } }
    if (!apply) { log.warn('cli: chạy thử dry-run (dự kiến vá ' + plan.edits.length + ' vị trí)'); continue }

    const { out, applied, unfit } = applyEdits(buf, plan.edits)
    if (unfit) log.warn('cli: ' + unfit + ' mục không đủ chỗ sau khi căn bằng độ dài')
    const gdScan = scanGuidelines(out)
    if (!gdScan.clean) log.warn('cli: còn sót điều khoản ' + JSON.stringify(gdScan.sentencesLeft))
    const d = diffRanges(buf, out)
    if (!d.sameLength) { log.error('cli: độ dài tệp đã thay đổi (vi phạm bất biến đồng độ dài)'); return { changed, reason: 'length-changed', targets: targets.length } }
    const outside = changesWithin(d, plan.edits)
    if (outside.length) log.warn('cli: phát hiện ' + outside.length + ' vùng bị sửa ngoài kế hoạch')

    const tmp = file + '.armor-new'
    writeFileSync(tmp, out)
    chmodSync(tmp, 0o755)
    const st = stampCheck(tmp)
    if (!st.ok) {
      log.error('cli: tự kiểm tra --version thất bại, hủy thay thế ' + file + ': ' + st.err)
      try { rmSync(tmp, { force: true }) } catch {}
      return { changed, reason: 'stamp-failed', targets: targets.length }
    }
    log.ok('cli: tự kiểm tra --version đạt (' + st.out + ')')

    if (!v.armored) {
      refreshStaleOriginal(cfg, file, marker)
      origKey = saveOriginal(cfg, file, buf, { why: 'pre-cli-binary' }).key
    }
    let how = 'renamed'
    try { renameSync(tmp, file) } catch {
      try { writeFileSync(file, out); rmSync(tmp, { force: true }); how = 'copied' } catch { how = 'locked' }
    }
    if (how === 'locked') { log.error('cli: không thể ghi đè ' + file); return { changed, reason: 'locked', targets: targets.length } }
    log.ok(`cli: đã ghi (${how}), ${applied} vị trí / ${d.bytes} byte ` + file)

    const vv = verifyBinary(cfg, prof, { path: file })
    if (!vv.clean) {
      log.error('cli: kiểm tra verify không đạt — tự động khôi phục bản gốc. ' + vv.reasons.join(', '))
      const orig = origKey ? getOriginal(cfg, origKey) : null
      if (orig) { atomicWrite(file, orig.buf); chmodSync(file, 0o755); if (IS_MAC) adhocSignFile(file); log.warn('cli: đã hoàn tác về bản gốc') }
      return { changed, reason: 'verify-failed', reasons: vv.reasons, targets: targets.length }
    }
    if (IS_MAC) adhocSignFile(file)
    changed = true
  }

  const er = applyEnv(cfg, { apply })
  if (er.changed) changed = true
  return { changed, targets: targets.length }
}

export function rollback(cfg, profile = null) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  const out = []
  for (const file of cliTargets()) {
    let buf = null
    try { buf = readFileSync(file) } catch { continue }
    if (!buf.includes(Buffer.from(marker, 'utf8'))) { out.push({ file, skipped: 'not-armored' }); continue }
    const r = restoreOriginal(cfg, file, marker)
    if (r) { try { chmodSync(file, 0o755) } catch {} ; if (IS_MAC) adhocSignFile(file); out.push({ file, restored: true }) }
    else out.push({ file, restored: false, reason: 'no-original' })
  }
  const env = removeEnv(cfg)
  return { targets: out, env, restored: out.some((o) => o.restored) }
}

export function verify(cfg, profile = null) {
  const targets = cliTargets()
  if (!targets.length) return { clean: true, targets: 0, env: { pending: 0, notes: [] }, rows: [] }
  const prof = profile || loadProfile(cfg).profile
  if (!prof) return { clean: false, targets: targets.length, reasons: ['no-profile'], rows: [], env: envStatus(cfg) }
  const rows = targets.map((file) => {
    const v = verifyBinary(cfg, prof, { path: file })
    return { file, clean: v.clean, armored: v.armored, hasOrig: Boolean(originalKeyFor(cfg, file)), reasons: v.reasons }
  })
  const env = envStatus(cfg)
  const clean = rows.every((r) => r.clean && r.hasOrig && r.armored) && env.pending === 0
  return { clean, targets: targets.length, rows, env, reasons: rows.flatMap((r) => r.reasons) }
}

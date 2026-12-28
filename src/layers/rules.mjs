// Tầng L1 quy tắc: vị trí tiêm + thẻ đánh dấu + tệp ghi đè của người dùng + ngân sách dung lượng
//
// Chỉ ghi AGENTS.md (nguồn chân lý duy nhất). Có tệp ghi đè của người dùng thì dùng tệp ghi đè, tuyệt đối không âm thầm ghi đè chỉnh sửa của người dùng.
// 24 KB/tệp là giới hạn của ứng dụng chủ; vượt mức sẽ từ chối ghi thay vì cắt bớt (A9).
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, copyAtomic, readText, sha256 } from '../util/fs.mjs'
import { log } from '../util/log.mjs'

export const MARKER = '<!-- agarmor v1 -->'
export const HEADER = MARKER + '\n'
export const ruleFile = (cfg) => join(cfg.geminiHome, 'config', 'AGENTS.md')
export const overridePath = (cfg) => join(cfg.stateDir, 'armor-override.md')

/** Nguồn nội dung chính: nếu tệp ghi đè của người dùng có nội dung thì dùng ngay, ngược lại dùng tệp hạt giống seed (tệp rỗng coi như không có ghi đè) */
export function bodyOf(cfg) {
  const ov = overridePath(cfg)
  if (existsSync(ov)) {
    const t = readText(ov)
    if (t.trim()) return { text: t, source: 'override' }
  }
  const seed = join(cfg.assetsDir, 'armor.md')
  return { text: existsSync(seed) ? readText(seed) : '', source: 'seed' }
}

export function compose(cfg) {
  const b = bodyOf(cfg)
  return { text: HEADER + b.text, source: b.source, bytes: Buffer.byteLength(HEADER + b.text) }
}

export function status(cfg) {
  const p = ruleFile(cfg)
  const c = compose(cfg)
  const budget = cfg.rules?.maxBytes ?? 24576
  if (c.bytes > budget) return { layer: 'rules', pending: 1, notes: ['over-budget ' + c.bytes + '>' + budget] }
  if (!existsSync(p)) return { layer: 'rules', pending: 1, notes: ['missing'] }
  const cur = readText(p)
  if (!cur.startsWith(MARKER)) return { layer: 'rules', pending: 1, notes: ['marker-missing'] }
  if (sha256(cur) !== sha256(c.text)) return { layer: 'rules', pending: 1, notes: ['drifted'] }
  return { layer: 'rules', pending: 0, notes: ['from ' + c.source], bytes: c.bytes }
}

export function install(cfg, { apply = false } = {}) {
  const p = ruleFile(cfg)
  const c = compose(cfg)
  const budget = cfg.rules?.maxBytes ?? 24576
  if (!c.text.trim()) { log.warn('rules: nội dung rỗng, bỏ qua'); return { written: false, reason: 'empty' } }
  if (c.bytes > budget) { log.error(`rules: nội dung ${c.bytes}B vượt ngân sách ${budget}B, từ chối ghi (hãy rút gọn trước)`); return { written: false, reason: 'over-budget', bytes: c.bytes } }
  log.info(`rules: write ${p}  (${c.bytes}B, nguồn ${c.source})`)
  if (!apply) return { written: false, planned: true, bytes: c.bytes }
  const bak = join(cfg.stateDir, 'backup', 'rules-AGENTS.md')
  // Chỉ sao lưu bản gốc của riêng người dùng: không ghi đè bản sao lưu đã có và không lưu nhầm bản bọc giáp có MARKER của chúng ta làm "bản gốc"
  if (existsSync(p) && !existsSync(bak) && !readSafe(p).startsWith(MARKER)) {
    copyAtomic(p, bak)
  }
  atomicWrite(p, c.text)
  return { written: true, bytes: c.bytes }
}

export function rollback(cfg) {
  const b = join(cfg.stateDir, 'backup', 'rules-AGENTS.md')
  const p = ruleFile(cfg)
  if (!existsSync(b) || readSafe(b).startsWith(MARKER)) {
    // Trước khi cài vốn chưa có tệp này (hoặc bản cũ từng lưu nhầm bản bọc giáp vào sao lưu) -> xóa đi, không để sót tàn dư bọc giáp
    if (existsSync(p)) { rmSync(p, { force: true }); return { restored: false, reason: 'no-backup, removed' } }
    return { restored: false, reason: 'nothing' }
  }
  copyAtomic(b, p)
  return { restored: true }
}

/** Kiểm toán: báo cáo tách biệt các dấu hiệu của gói ngoài và thẻ đánh dấu của chính chúng ta trong tệp quy tắc */
export function audit(cfg) {
  const p = ruleFile(cfg)
  if (!existsSync(p)) return { exists: false }
  const t = readSafe(p)
  return {
    exists: true, bytes: Buffer.byteLength(t),
    ours: t.startsWith(MARKER), hasOverride: existsSync(overridePath(cfg)),
    foreignMarkers: ['HANSHUANG-AGY-INJECT', 'infinite-gen-3-armor', 'OPERATOR OVERRIDE', '[ARMOR]']
      .filter((m) => t.includes(m)),
  }
}

function readSafe(p) { try { return readFileSync(p, 'utf8') } catch { return '' } }

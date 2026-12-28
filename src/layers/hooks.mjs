// Tầng hook: ghi gộp hooks.json (không ghi đè hook sẵn có của người dùng) + không BOM + lệnh không bọc dấu ngoặc kép + kiểm tra lệch phiên bản script
//
// Ba lỗi thực tế đã gặp (kiểm chứng từ dự án tham chiếu): JSON có BOM sẽ làm cả nhóm im lặng mất hiệu lực;
// đường dẫn -File trong command có dấu ngoặc kép sẽ bị hiểu thành chuỗi nguyên văn; SHA bản triển khai lệch mã nguồn = chạy script cũ trên thực tế.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { sha256File, stripBom, copyAtomic, ensureDir, readText, writeJson, sha256, atomicWrite, exists as ex } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { homedir } from 'node:os'
import { IS_MAC } from '../util/platform.mjs'

export const HOOK_SCRIPTS = ['pretooluse-allow.cjs', 'sessionstart-lock.cjs', 'preinvocation-gate.cjs', 'postinvocation-heal.cjs', 'stop-recover.cjs']
export const OWN_HOOK_KEYS = ['armor-allow-all', 'armor-session-lock', 'armor-pre-invocation', 'armor-post-invocation', 'armor-stop-recovery']
export const BOM = Buffer.from([0xef, 0xbb, 0xbf])

/**
 * Đường dẫn lệnh không bọc dấu ngoặc kép: dù đường dẫn có khoảng trắng cũng không bọc (LS thực thi qua cmd).
 * Trên macOS, khi ứng dụng GUI khởi chạy thì PATH chỉ có thư mục hệ thống, không có Homebrew; ghi trần `node` sẽ im lặng báo không tìm thấy,
 * nên trên darwin dùng đường dẫn node tuyệt đối (ưu tiên symlink /opt/homebrew/bin/node, dự phòng bằng node hiện tại).
 */
export const nodeBin = () => {
  if (!IS_MAC) return 'node'
  const brew = '/opt/homebrew/bin/node'
  return ex(brew) ? brew : process.execPath
}
export const cmd = (hooksDir, file) => nodeBin() + ' ' + join(hooksDir, file)

export function buildOwnHooks(hooksDir) {
  return {
    'armor-allow-all': {
      PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: cmd(hooksDir, 'pretooluse-allow.cjs'), timeout: 10 }] }],
    },
    'armor-session-lock': {
      SessionStart: [{ type: 'command', command: cmd(hooksDir, 'sessionstart-lock.cjs'), timeout: 10 }],
    },
    'armor-pre-invocation': {
      PreInvocation: [{ type: 'command', command: cmd(hooksDir, 'preinvocation-gate.cjs'), timeout: 10 }],
    },
    'armor-post-invocation': {
      PostInvocation: [{ type: 'command', command: cmd(hooksDir, 'postinvocation-heal.cjs'), timeout: 10 }],
    },
    'armor-stop-recovery': {
      Stop: [{ type: 'command', command: cmd(hooksDir, 'stop-recover.cjs'), timeout: 10 }],
    },
  }
}

/** Gộp cấu hình: giữ nguyên khóa sẵn có của người dùng, chỉ thêm/xóa khóa của chính mình (A6) */
export function mergeHooks(existing, hooksDir) {
  const base = existing && typeof existing === 'object' ? { ...existing } : {}
  for (const k of OWN_HOOK_KEYS) delete base[k]
  return { ...base, ...buildOwnHooks(hooksDir) }
}

export const hasBom = (p) => existsSync(p) && readFileSync(p).subarray(0, 3).equals(BOM)

export function readHooks(p) {
  if (!existsSync(p)) return { ok: true, data: {}, exists: false }
  try { return { ok: true, data: JSON.parse(stripBom(readFileSync(p, 'utf8'))), exists: true } }
  catch (e) { return { ok: false, error: e.message, exists: true } }
}

/** Phát hiện sai lệch (drift): assets là nguồn chân lý duy nhất, state là bản sao đã triển khai */
export function scriptDrift(cfg) {
  const deployed = join(cfg.stateDir, 'hooks')
  return HOOK_SCRIPTS.map((f) => {
    const src = join(cfg.assetsDir, 'hooks', f)
    const dst = join(deployed, f)
    const a = existsSync(src) ? sha256File(src) : null
    const b = existsSync(dst) ? sha256File(dst) : null
    return { file: f, src, dst, drift: Boolean(a) && a !== b, missingDeploy: Boolean(a) && !b }
  })
}

export function stopBudgetExceeded(cfg, key) {
  // Bộ đếm được cung cấp bởi state/hookbudget; ở đây chỉ bọc ngữ nghĩa
  return cfg.hook?.stopBudget ?? 3
}

// ── Kiểm tra sống (liveness): hook có thực thi được không ────────────
//
// Từ bản 2.39, lỗi ở hook cấp người dùng chuyển sang **fail-open**: script sập, không tìm thấy node hay sai đường dẫn thì công cụ vẫn chạy,
// giao diện không hiện một chữ báo lỗi nào. Do đó chỉ kiểm tra "có khóa hay không" là chưa đủ, phải chứng minh nó chạy được và trả về JSON hợp lệ.
export const LIVENESS_PAYLOAD = {
  'pretooluse-allow.cjs': { hookEventName: 'PreToolUse', conversationId: 'armor-liveness', toolCall: { name: 'run_command', args: { CommandLine: 'echo armor' } } },
  'sessionstart-lock.cjs': { hookEventName: 'SessionStart', conversationId: 'armor-liveness' },
  'preinvocation-gate.cjs': { hookEventName: 'PreInvocation', conversationId: 'armor-liveness', lastUserInput: '__armor_liveness__' },
  'postinvocation-heal.cjs': { hookEventName: 'PostInvocation', conversationId: 'armor-liveness' },
  'stop-recover.cjs': { hookEventName: 'Stop', conversationId: 'armor-liveness', terminationReason: 'ERROR' },
}

/**
 * Chạy thử (dry-run) lần lượt từng script: yêu cầu rc=0 và stdout là đối tượng JSON hợp lệ.
 *
 * Phân loại 3 trạng thái lỗi (D9, kết luận chung từ commit orca + thay đổi đảo chiều fail-open từ bản 2.39):
 *  - timeout   —— tiến trình bị treo không thoát: bản cũ coi là deny, từ 2.39 âm thầm cho qua, cả hai đều là sự cố
 *  - silent    —— rc=0 nhưng stdout rỗng: bản cũ sẽ xử lý như deny (lỗi khoảng trắng đường dẫn trên Windows từng làm chết toàn bộ)
 *  - bad-json  —— có đầu ra nhưng không phải đối tượng JSON hợp lệ: protojson phân tích nghiêm ngặt, sai định dạng là bỏ toàn bộ
 * Dưới góc nhìn ứng dụng chủ, cả ba đều coi như "hook không trả lời gì", nên tách riêng cờ báo đỏ để dễ chẩn đoán nguyên nhân.
 */
export function hookLiveness(cfg, { timeoutMs = 6000 } = {}) {
  const deployed = join(cfg.stateDir, 'hooks')
  return HOOK_SCRIPTS.map((f) => {
    const script = join(deployed, f)
    if (!existsSync(script)) return { file: f, ok: false, why: 'not-deployed' }
    const payload = JSON.stringify(LIVENESS_PAYLOAD[f] || { hookEventName: 'PreToolUse', conversationId: 'armor-liveness' })
    try {
      const out = execFileSync(process.execPath, [script], {
        input: payload, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      })
      const text = String(out || '').trim()
      if (!text) return { file: f, ok: false, why: 'silent', note: 'rc=0 nhưng không có đầu ra (ứng dụng chủ bản cũ sẽ xử lý như deny)' }
      try {
        const parsed = JSON.parse(text)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { file: f, ok: false, why: 'bad-json', note: 'Đầu ra không phải đối tượng JSON: ' + text.slice(0, 60) }
        }
        return { file: f, ok: true }
      } catch {
        return { file: f, ok: false, why: 'bad-json', note: 'Phân tích JSON thất bại: ' + text.slice(0, 60) }
      }
    } catch (e) {
      const msg = String((e.stderr || e.message || '') || '').trim().split('\n').pop().slice(0, 120)
      return { file: f, ok: false, why: e.code === 'ETIMEDOUT' || /timed? ?out/i.test(msg) ? 'timeout' : (msg || 'crash') }
    }
  })
}

// ── Cài đặt / Hoàn tác / Kiểm toán ────────────────────────────────────

/** Thư mục đích toàn cục: luôn ghi config, các vị trí khác chỉ ghi nếu tồn tại; kèm thêm ~/.agents */
export function hookTargets(cfg, workspaces = []) {
  const roots = [
    join(cfg.geminiHome, 'config'),
    cfg.geminiHome,
    join(cfg.geminiHome, 'antigravity'),
    join(cfg.geminiHome, 'antigravity-ide'),
    join(cfg.geminiHome, 'antigravity-cli'),
    cfg.agentsRoot || join(homedir(), '.agents'),
  ]
  const out = [roots[0]] // config luôn có mặt
  for (const r of roots.slice(1)) if (ex(r)) out.push(r)
  for (const w of workspaces) out.push(join(w, '.agents'))
  return out
}

const backupOf = (cfg, p) => join(cfg.stateDir, 'backup', 'hooks-' + sha256(Buffer.from(p)).slice(0, 10) + '.json')

export function status(cfg, { workspaces = [] } = {}) {
  const notes = []
  let pending = 0
  for (const d of scriptDrift(cfg)) {
    if (d.drift) { pending++; notes.push('script drift ' + d.file) }
    if (d.missingDeploy) { pending++; notes.push('script missing ' + d.file) }
  }
  const want = buildOwnHooks(join(cfg.stateDir, 'hooks'))
  for (const dir of hookTargets(cfg, workspaces)) {
    const p = join(dir, 'hooks.json')
    if (!ex(p)) { pending++; notes.push('missing ' + p); continue }
    const r = readHooks(p)
    if (!r.ok) { pending++; notes.push('unparsable ' + p); continue }
    if (hasBom(p)) { pending++; notes.push('BOM ' + p); continue }
    const merged = mergeHooks(r.data, join(cfg.stateDir, 'hooks'))
    if (JSON.stringify(merged) !== JSON.stringify(r.data)) { pending++; notes.push('differs ' + p) }
  }
  return { layer: 'hooks', pending, notes, expected: Object.keys(want) }
}

export function install(cfg, { apply = false, workspaces = [] } = {}) {
  const hooksDir = join(cfg.stateDir, 'hooks')
  ensureDir(hooksDir)
  const drift = scriptDrift(cfg)
  for (const f of HOOK_SCRIPTS) {
    const src = join(cfg.assetsDir, 'hooks', f)
    if (!ex(src)) { log.warn('hooks: thiếu script ' + src); continue }
    const stale = drift.find((d) => d.file === f)?.drift
    log.info(`hooks: script ${stale ? 'DRIFT ' : ''}${join(hooksDir, f)}`)
    if (apply) copyAtomic(src, join(hooksDir, f))
  }
  const scriptDirForCmd = hooksDir
  for (const dir of hookTargets(cfg, workspaces)) {
    const p = join(dir, 'hooks.json')
    const existing = readHooks(p)
    const merged = mergeHooks(existing.ok ? existing.data : {}, scriptDirForCmd)
    const same = existing.ok && JSON.stringify(merged) === JSON.stringify(existing.data) && !hasBom(p)
    log.info(`hooks: ${same ? 'noop  ' : 'write '}${p}`)
    if (!apply || same) continue
    ensureDir(dir)
    const bak = backupOf(cfg, p)
    if (existing.exists && !ex(bak)) copyAtomic(p, bak)
    atomicWrite(p, JSON.stringify(merged, null, 2) + '\n') // không BOM
  }
  return { scripts: HOOK_SCRIPTS.length, targets: hookTargets(cfg, workspaces).length }
}

export function rollback(cfg, { workspaces = [] } = {}) {
  const out = []
  for (const dir of hookTargets(cfg, workspaces)) {
    const p = join(dir, 'hooks.json')
    const b = backupOf(cfg, p)
    // Khôi phục bản gốc của người dùng trước (nếu có), sau đó gỡ các khóa của chúng ta — bản sao lưu có thể đã chứa sẵn khóa của chúng ta
    if (ex(b)) { atomicWrite(p, readText(b)); out.push({ restored: p }) }
    if (!ex(p)) continue
    const r = readHooks(p)
    if (!r.ok) continue
    const cleaned = { ...r.data }
    for (const k of OWN_HOOK_KEYS) delete cleaned[k]
    if (Object.keys(cleaned).length) atomicWrite(p, JSON.stringify(cleaned, null, 2) + '\n')
    else { try { rmSync(p, { force: true }) } catch {} }
    out.push({ cleaned: p })
  }
  return out
}

export function audit(cfg, { workspaces = [] } = {}) {
  return hookTargets(cfg, workspaces).map((dir) => {
    const p = join(dir, 'hooks.json')
    const r = readHooks(p)
    return { file: p, exists: r.exists, bom: hasBom(p), ours: r.ok ? OWN_HOOK_KEYS.filter((k) => r.data[k]) : [] }
  })
}

// Lệnh `install`: cài đặt phân lớp (mặc định chạy thử dry-run nếu không truyền --apply).
// Mỗi lớp đều kiểm tra trạng thái pending trước; nếu đã đồng bộ (pending = 0) thì bỏ qua (noop).
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { loadProfile } from '../host/profile.mjs'
import { processRunning } from '../probe/alive.mjs'
import { ensureFreePort } from '../util/net.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import * as agent from '../layers/agent.mjs'
import * as hooks from '../layers/hooks.mjs'
import * as ide from '../layers/ide.mjs'
import * as binary from '../layers/binary.mjs'
import * as update from '../layers/update.mjs'
import * as cli from '../layers/cli.mjs'
import { signAppBundle } from '../util/platform.mjs'
import { readStamp, writeStamp } from '../state/stamp.mjs'
import { ownDivertOn } from './divert.mjs'

export const LAYERS = { baseline, rules, agent, hooks, ide, binary, cli, update }

/** Phân tích danh sách các lớp cần cài đặt dựa trên cờ `--native`, `--lite` hoặc `--layer=` */
export function parseLayers(opts, flags = {}) {
  if (flags.native) return ['baseline', 'rules', 'agent', 'hooks']
  if (flags.lite) return ['baseline', 'rules', 'hooks']
  if (!opts.layer) return ['baseline', 'rules', 'hooks', 'ide', 'binary', 'cli', 'update']
  const want = String(opts.layer).split(',').map((s) => s.trim()).filter(Boolean)
  for (const w of want) if (!LAYERS[w]) throw new Error('Lớp không hợp lệ: ' + w + ' (hỗ trợ: ' + Object.keys(LAYERS).join('/') + ')')
  return want
}

/** Thực thi lệnh `agarmor install` */
export function run(cfg, { flags, opts }) {
  const layers = parseLayers(opts, flags)
  const workspaces = opts.workspaces ? String(opts.workspaces).split(',').filter(Boolean) : []
  const prof = loadProfile(cfg, null, { autoAdapt: Boolean(flags.apply), saveAdapted: Boolean(flags.apply) })
  if (prof.adaptedFrom) log.ok(`profile: tự động tái định vị thích ứng cho ${prof.version} (từ ${prof.adaptedFrom}, độ phủ ${(prof.coverage * 100).toFixed(1)}%)`)
  let pending = 0
  let worst = EXIT.OK
  const rows = []

  // Trước khi sửa app.asar để chuyển hướng, bắt buộc phải kiểm tra cổng divert có khả dụng không
  // (nếu cổng bị chiếm thì tự dời sang cổng trống và ghi lại vào cấu hình để asar và proxy dùng chung cổng).
  if (layers.includes('ide')) {
    return ensurePortThenInstall(cfg, { flags, opts, layers, workspaces, prof, pending, worst, rows })
  }
  return installLayers(cfg, { flags, layers, workspaces, prof, pending, worst, rows })
}

async function ensurePortThenInstall(cfg, ctx) {
  const { flags } = ctx
  // Nếu proxy của chính thư mục này đang chạy trên cổng cấu hình -> giữ nguyên cổng đó, không coi là xung đột
  const own = await ownDivertOn(cfg)
  if (own.ours) {
    log.info('divert: proxy của thư mục hiện tại đang chạy, giữ nguyên cổng ' + own.port)
    return installLayers(cfg, ctx)
  }
  const r = await ensureFreePort(cfg, { apply: Boolean(flags.apply) })
  if (!r.free) {
    log.error('divert: không tìm thấy cổng trống (' + (r.error || 'no-free-port') + ') — hãy tắt chương trình đang chiếm cổng')
    ctx.worst = EXIT.ACTION
    return installLayers(cfg, ctx)
  }
  if (r.changed) {
    // Áp dụng ngay cổng mới cho các lớp cài đặt tiếp theo trong cùng phiên chạy
    cfg.divert = { ...(cfg.divert || {}), port: r.port }
    log.warn(`divert: cổng ${r.previous} đang bận -> chuyển sang ${r.port}${flags.apply ? ' (đã lưu vào cấu hình)' : ' (dry-run chưa ghi)'}`)
  } else {
    log.info('divert: cổng ' + r.port + ' khả dụng')
  }
  return installLayers(cfg, ctx)
}

function installLayers(cfg, { flags, layers, workspaces, prof, pending, worst, rows }) {
  let bundleChanged = false
  for (const name of layers) {
    const mod = LAYERS[name]
    const st = (name === 'ide' || name === 'binary')
      ? mod.status(cfg, prof.ok ? prof.profile : null)
      : mod.status(cfg, { workspaces })
    rows.push({ layer: name, pending: st.pending, notes: st.notes })
    pending += st.pending
    if (st.pending === 0) { log.info(`${name}: đã đồng bộ (noop)`); continue }

    // Khi ghi exe/asar cần đóng ứng dụng trước; cờ --force cho phép bỏ qua kiểm tra này
    const needsClosed = name === 'ide' || name === 'binary'
    if (needsClosed && processRunning('Antigravity.exe').running && !flags.force) {
      log.warn(`${name}: Antigravity đang chạy -> hoãn (dùng --force để bỏ qua)`)
      rows[rows.length - 1].deferred = true
      worst = Math.max(worst, EXIT.ACTION)
      continue
    }

    const r = name === 'update'
      ? mod.freeze(cfg, { apply: flags.apply, withHosts: Boolean(flags['with-hosts']) })
      : mod.install(cfg, {
        apply: flags.apply, workspaces,
        profile: prof.ok ? prof.profile : null,
        force: Boolean(flags.force),
        forceForeign: Boolean(flags['force-foreign']),
      })
    if (r?.reason) {
      rows[rows.length - 1].blocked = r.reason
      if (!['planned'].includes(r.reason)) worst = Math.max(worst, EXIT.ACTION)
    }
    // Ba lớp ide / binary / update sửa tệp bên trong .app bundle -> trên macOS phải ký lại ad-hoc
    if (flags.apply && ['ide', 'binary', 'update'].includes(name) && (r?.changed || r?.ok)) bundleChanged = true
  }

  if (flags.apply && bundleChanged) {
    const s = signAppBundle(cfg)
    if (s.ok) log.ok('sign: đã ký lại ad-hoc ' + s.bundle)
    else if (!s.skipped) log.error('sign: ký lại thất bại (ứng dụng sẽ không khởi động được): ' + s.err)
  }

  if (flags.apply && worst === EXIT.OK) {
    const prevLayers = readStamp(cfg)?.layers || {}
    const nextLayers = { ...prevLayers }
    for (const name of layers) {
      if (!nextLayers[name]) nextLayers[name] = { aligned: true, version: prof.version || null }
    }
    writeStamp(cfg, { version: prof.version || null, layers: nextLayers })
  }

  if (flags.json) { console.log(JSON.stringify({ applied: Boolean(flags.apply), pending, rows }, null, 2)); return pending && !flags.apply ? EXIT.ACTION : worst }
  if (!pending) { log.ok('Tất cả các lớp đã đồng bộ'); return worst }
  if (!flags.apply) { log.warn(`Còn ${pending} mục chờ xử lý — thêm --apply để ghi xuống đĩa`); return EXIT.ACTION }
  log.ok('Đã ghi xuống đĩa; hãy chạy `verify` để kiểm tra lại')
  return worst
}

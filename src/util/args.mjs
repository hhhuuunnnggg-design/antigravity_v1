// Bộ phân tích tham số dòng lệnh: chỉ chấp nhận danh sách trắng (whitelist), báo lỗi ngay nếu gặp cờ lạ (tránh gõ nhầm như --aply bị bỏ qua âm thầm)

/** Tập hợp các cờ boolean hợp lệ (không nhận giá trị đi kèm) */
export const FLAGS = new Set([
  'apply', 'json', 'force', 'force-foreign', 'dry', 'with-acl', 'clean', 'with-hosts',
  'help', 'version', 'all', 'verbose', 'watchdog', 'lite', 'native', 'accept-all', 'freeze-baseline',
  'escalate', 'probe-gate', 'no-shield',
])

/** Tập hợp các tùy chọn có giá trị đi kèm (--key=val hoặc --key val) */
export const OPTS = new Set([
  'layer', 'workspaces', 'attempts', 'target', 'gate-mode', 'accept',
  'dir', 'out', 'host', 'patches', 'limit', 'mode', 'port', 'id', 'cdp', 'interval', 'app',
  'shield', 'frame',
])

/** Lỗi cú pháp tham số dòng lệnh */
export class ArgError extends Error {}

/**
 * Phân tích mảng argv thành flags, opts và các đối số vị trí (rest).
 * @param {string[]} argv - Mảng tham số đầu vào
 * @returns {{ flags: Record<string, boolean>, opts: Record<string, string>, rest: string[] }}
 */
export function parseArgs(argv) {
  const flags = {}
  const opts = {}
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) { rest.push(a); continue }
    const body = a.slice(2)
    const eq = body.indexOf('=')
    if (eq > 0) {
      const k = body.slice(0, eq)
      if (!OPTS.has(k)) throw new ArgError(`Tùy chọn không hợp lệ --${k}`)
      opts[k] = body.slice(eq + 1)
      continue
    }
    if (FLAGS.has(body)) { flags[body] = true; continue }
    if (OPTS.has(body)) {
      const v = argv[i + 1]
      if (v === undefined || v.startsWith('--')) throw new ArgError(`--${body} cần truyền kèm giá trị`)
      opts[body] = v
      i++
      continue
    }
    throw new ArgError(`Cờ không hợp lệ --${body}`)
  }
  return { flags, opts, rest }
}

/** Quy ước mã thoát: 0 Bình thường · 1 Cần xử lý · 2 Lỗi nghiêm trọng · 3 Bỏ qua / Đang chờ hồi chiêu */
export const EXIT = { OK: 0, ACTION: 1, FATAL: 2, SKIP: 3 }

/** Văn bản hướng dẫn sử dụng CLI */
export const USAGE = `agarmor <command> [options]

  status   [--json]                     Kiểm tra nhanh toàn bộ các lớp
  verify   [--json] [--layer=]          Kiểm toán chi tiết từng lớp
  doctor   [--json]                     Kiểm tra điều kiện môi trường
  host probe [--json]                   Dò hồ sơ host / độ phủ điểm neo / hình thái nhị phân
  install  [--apply] [--layer=] [--lite|--native] Cài đặt phân lớp (mặc định dry-run)
  ensure   [--apply] [--force]          Tự phát hiện và vá lại các lớp bị trôi lệch
  rollback --layer=                     Hoàn tác riêng từng lớp
  uninstall [--apply]                   Gỡ cài đặt toàn bộ và khôi phục bản gốc
  reanchor [--accept=|--accept-all]     Quy trình tái định vị điểm neo khi nâng cấp host
  divert   <start|stop|status|watchdog> Proxy cục bộ (--watchdog --escalate --probe-gate --shield=off|relaxed|strict --frame=)
  hud      <status|reset|mode|start>    Bảng điều khiển HUD thời gian thực & đổi chế độ shield (50101)
  rules    <audit|disarm>               Kiểm tra hoặc tháo lớp quy tắc L1
  armor    <status|edit|reset>          Quản lý bản ghi đè nội dung quy tắc L1
  probe    <bank|measure|alive> [--gate-mode=observe|enforce]
  selftest                              Tự kiểm tra đóng gói asar / hook / máy trạng thái

Mã thoát: 0 Bình thường · 1 Cần xử lý · 2 Lỗi nghiêm trọng · 3 Bỏ qua`

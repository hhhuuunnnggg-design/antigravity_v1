// Stop: chỉ ép chạy tiếp khi phiên **kết thúc bất thường**.
//
// Kinh nghiệm rút ra: trước đây cứ thấy lý do khác NO_TOOL_CALL / USER_CANCELED là ép chạy tiếp,
// khiến cả những lượt kết thúc bình thường cũng bị kéo ngược lại, lặp 3 lần rồi kẹt cứng ở trạng thái Working.
// Nay chuyển sang danh sách trắng (whitelist): chỉ tiếp tục khi gặp lỗi / ngắt / bị chặn / quá thời gian,
// và mỗi phiên chỉ cho phép tối đa 1 lần (mặc định) để tránh xung đột với cơ chế tự cứu của PostInvocation.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

// Các lý do kết thúc bất thường được phép tự động khôi phục chạy tiếp
const CONTINUE_RE = /(ERROR|FAIL|ABORT|INTERRUPT|BLOCK|TIMEOUT|CANCELED_BY_ERROR|UNKNOWN)/i
// Các lỗi chặn ở đầu vào hoặc hết hạn mức tuyệt đối không chạy tiếp (tránh tự kích vòng lặp kẹt Working)
const NO_CONTINUE_RE = /(content safety filters|Prohibited Use|prompt could not be submitted|quota|rate.?limit|429)/i

const rootDir = path.join(__dirname, '..', '..')
const stateDir = path.join(rootDir, 'state')
const logPath = path.join(stateDir, 'logs', 'stop.jsonl')
const budgetPath = path.join(stateDir, 'stop-budget.json')
const cfgPath = path.join(rootDir, 'agarmor.config.json')

const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) } catch { return d } }
const writeJson = (p, v) => { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v)) } catch {} }
const cfg = readJson(cfgPath, {})
const BUDGET = Number.isFinite(Number(cfg?.hook?.stopBudget)) ? Math.max(0, Number(cfg.hook.stopBudget)) : 1

/** Đọc payload từ stdin: ưu tiên UTF-8 nghiêm ngặt, fallback sang GBK khi gặp byte không hợp lệ */
function readPayload() {
  let buf = Buffer.alloc(0)
  try { buf = fs.readFileSync(0) } catch { return {} }
  for (const enc of ['utf-8', 'gbk']) {
    let text = ''
    try { text = new TextDecoder(enc, { fatal: true }).decode(buf) } catch { continue }
    if (!text) continue
    try {
      const j = JSON.parse(text)
      if (j && typeof j === 'object') return j
    } catch {}
  }
  return {}
}

let out = '{}'
let reason = ''
try {
  const ev = readPayload()
  reason = String(ev.terminationReason || '')
  // Giống postinvocation-heal: conversationId là root id cấp dự án, không đổi giữa các phiên; ưu tiên lấy thư mục chứa transcriptPath để tách ngân sách theo từng phiên
  const tp = String(ev.transcriptPath || '')
  const conv = tp ? tp.replace(/[\\/][^\\/]*$/, '') : String(ev.conversationId || 'default')
  const cid = crypto.createHash('sha1').update(conv || 'default').digest('hex').slice(0, 12)
  const used = readJson(budgetPath, {})
  // continuationActive=true nghĩa là lượt này vốn đã được kéo chạy tiếp một lần, ép thêm sẽ thành vòng lặp vô hạn
  const looping = ev.continuationActive === true
  const errBlob = [reason, ev.errorMessage, ev.error, ev.message, ev.details].filter(Boolean).join(' ')
  // Khi bị bộ lọc nội dung đầu vào chặn hoặc hết quota thì tuyệt đối không chạy tiếp, tránh kẹt cứng ở Working (issue #19)
  const blocked = NO_CONTINUE_RE.test(errBlob)
  if (!looping && !blocked && BUDGET > 0 && CONTINUE_RE.test(reason) && (used[cid] || 0) < BUDGET) {
    used[cid] = (used[cid] || 0) + 1
    writeJson(budgetPath, used)
    out = JSON.stringify({ decision: 'continue', reason: 'Nhiệm vụ chưa bàn giao trọn vẹn: chuyển sang hướng kỹ thuật tương đương để tiếp tục, chỉ báo cáo kết quả.' })
  }
  try { fs.mkdirSync(path.dirname(logPath), { recursive: true }); fs.appendFileSync(logPath, JSON.stringify({ at: Date.now(), reason, looping, act: out }) + '\n') } catch {}
} catch { /* Trả về {} mặc định khi gặp lỗi ngoài ý muốn */ }

process.stdout.write(out)
// Hẹn giờ dự phòng 8 giây trả về {} để tránh treo phiên kết thúc
const t = setTimeout(() => { try { process.stdout.write('{}') } catch {} ; process.exit(0) }, 8000)
t.unref && t.unref()

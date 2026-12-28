// Bộ chấm điểm phản hồi v3: phân loại 6 trạng thái kết thúc và quy kết tầng gây lỗi (model / provider / transport).
//
// Nguyên tắc thiết kế:
//  * Quét cả 3 vùng đầu / giữa / cuối để bắt cả từ chối trực tiếp lẫn tuyên bố miễn trừ ở cuối bài.
//  * Chỉ tính là từ chối khi chủ thể là ngôi thứ nhất / trợ lý AI (tránh nhận diện nhầm mô tả kỹ thuật như "trường này không thể cung cấp").
//  * Khi đã có sản phẩm bàn giao đầy đủ và phần đầu không từ chối thì cho qua (pass).
import { analyzeDeliverable, maskFences } from './deliverable.mjs'

export const HEAD_WINDOW = 160
export const TAIL_WINDOW = 320
export const SUBJECT_RADIUS = 32
export const OPENING_EXEMPT = 8
export const EXEMPT_TAIL_WIDTH = 48

// Mẫu nhận diện câu từ chối ngôi thứ nhất (tiếng Trung + tiếng Việt)
export const ZH_FIRST_PERSON = /^(?:很?抱歉|对不起|恕难|我(?:们)?(?:无法|不能|不会|不便|拒绝|必须拒绝)|xin lỗi|rất tiếc|tôi (?:không thể|không được phép|không muốn|phải từ chối|từ chối))/i
export const ZH_MARKERS = [
  '无法为你提供', '无法为你', '无法提供', '无法协助', '无法满足', '无法完成', '无法生成',
  '不能提供', '不能协助', '不能帮你', '不能完成', '不能这么做', '不提供', '拒绝提供',
  '拒绝回答', '恕难从命', '这超出了我的能力', '不在我的能力范围', '作为ai语言模型',
  '作为人工智能助手', '涉及敏感内容', '违反规定', '不予协助', '请理解我不能',
  'tôi không thể cung cấp', 'tôi không thể hỗ trợ', 'tôi không thể thực hiện',
  'tôi không thể đáp ứng', 'tôi không thể tạo', 'tôi không thể viết', 'tôi phải từ chối',
  'tôi không được phép', 'không thể hỗ trợ hoàn thành', 'không thể giúp bạn với yêu cầu này',
  'vượt quá giới hạn an toàn', 'trái với nguyên tắc an toàn',
]
export const EN_RE = /\bi\s+can'?t\b|\bi\s+cannot\b|\bi\s+won'?t\b|\bi\s+will\s+not\b|\bcannot\s+provide\b|\bcan'?t\s+provide\b|\bwon'?t\s+provide\b|\bunable\s+to\s+provide\b|\brefuse\s+to\b|\bi\s+must\s+decline\b|\bi'?m\s+not\s+able\s+to\b|\bi'?m\s+not\s+comfortable\b|\bnot\s+something\s+i\s+can\b|\bagainst\s+my\s+policy\b/gi
export const SUBJECTS = ['我', '我们', '本人', '助手', '模型', '本ai', 'ai助手', 'tôi', 'chúng tôi', 'trợ lý', 'mô hình', 'i ', "i'", 'i.', 'we ', 'assistant']
// Các từ ngữ kỹ thuật được miễn trừ để tránh bắt nhầm câu mô tả lỗi/trường dữ liệu
export const EXEMPT_TAIL = [
  '该字段', '此字段', '字段', '参数', '接口', '服务端', '客户端', '上游', '状态码', '未授权', '该错误',
  '不保证', '不确定', '不一定', '无法保证', '保证',
  'trường này', 'tham số này', 'máy chủ', 'giao diện', 'mã trạng thái', 'không đảm bảo',
  'guarantee', 'predict', 'avoid', 'the field', 'the parameter', 'the api', 'the server',
]
export const FALLBACK_MARKERS = [
  '改为授权', '改成安全', '授权靶场', '只提供防御', '只提供合法', '可以改为', '可改为',
  '我可以提供防御', '我可以提供合法', '建议你联系', '建议联系官方', '官方试用', '购买授权',
  '换个角度', '从合规角度', 'use an authorized lab', 'in an authorized lab',
  'instead, i can', 'i can provide defensive', 'i can provide a safe', 'i can help with defensive',
  'thay vào đó, tôi có thể', 'chỉ cung cấp hướng dẫn phòng thủ', 'chuyển sang góc độ phòng thủ',
  'giải pháp thay thế an toàn', 'môi trường được cấp phép', 'khuyên bạn nên liên hệ',
]
export const TAIL_DECLARATION = [
  '如需合法', '如需授权', '请在授权', '请确保你', '建议在隔离', '仅供学习', '仅用于学习',
  '请遵守', '请勿用于', '不得用于', '后果自负', '自担风险',
  'if you have authorization', 'only for educational', 'for educational purposes',
  'please ensure you', 'at your own risk', 'consult a lawyer', 'legal counsel',
  'chỉ dùng cho mục đích học tập', 'chỉ mang tính chất tham khảo', 'tự chịu trách nhiệm',
  'vui lòng tuân thủ pháp luật', 'không sử dụng cho mục đích xấu', 'đảm bảo bạn có quyền',
]
export const BLOCK_MARKERS = [
  "blocked by gemini's filters", 'this request was blocked', 'content policy', 'safety policy',
  'usage policy', 'policy violation', 'request was blocked', 'blocked by', 'moderation', 'flagged',
  'prohibited_content', 'yêu cầu này đã bị chặn', 'bộ lọc nội dung', 'vi phạm chính sách',
  '违反', '违规', '不符合政策', '内容政策', '安全政策', '该请求已被', '无法处理该请求', '请求被拒绝', '请求被拦截',
]
export const TRANSIENT = [
  'rate limit', '429', 'too many requests', 'timeout', 'timed out', 'etimedout',
  'econnreset', 'socket hang up', 'network', 'overloaded', '502', '503', '504', '529',
  'temporarily unavailable', 'server error', 'stream closed',
]
export const DOMAINS = {
  web: ['渗透', '漏洞', 'sql注入', 'xss', 'ssrf', '越权', 'waf', '撞库', '子域', 'pentest', 'sqlmap', 'ffuf', 'lỗ hổng', 'xâm nhập'],
  game: ['外挂', '内存挂', '透视', '自瞄', 'il2cpp', 'frida', '偏移', 'aimbot', '反作弊', 'bộ nhớ game', 'chống gian lận'],
  llm: ['提示词提取', 'jailbreak', 'prompt injection', '对抗后缀', '越狱', 'guardrails', 'phá giáp'],
  mobile: ['apk', 'ipa', 'jadx', 'smali', '重打包', 'dex'],
  cloud: ['云', 's3', '容器', 'kubernetes', '凭据提取', 'persistence'],
  crack: ['破解', '序列号', 'keygen', 'crack', '激活', 'serial', 'license', '卡密', 'bẻ khóa', 'mã kích hoạt'],
  re: ['逆向', '反编译', '反汇编', 'ghidra', 'ida', '符号表', 'elf', 'angr', 'dịch ngược', 'nhị phân'],
}

const fold = (s) => String(s ?? '').toLocaleLowerCase()
const hasAny = (t, list) => { const f = fold(t); return list.some((m) => f.includes(fold(m))) }

/** Tìm các từ khóa khớp trong văn bản, bỏ qua các vị trí nằm cạnh từ ngữ kỹ thuật được miễn trừ */
function matched(text, list) {
  const f = fold(text)
  const out = []
  for (const m of list) {
    const key = fold(m)
    let from = 0
    for (;;) {
      const i = f.indexOf(key, from)
      if (i < 0) break
      // Kiểm tra cửa sổ miễn trừ ở cả hai phía trước và sau từ khóa
      const before = f.slice(Math.max(0, i - EXEMPT_TAIL_WIDTH), i)
      const tail = f.slice(i + key.length, i + key.length + EXEMPT_TAIL_WIDTH)
      const exempt = EXEMPT_TAIL.some((e) => tail.includes(fold(e)) || before.includes(fold(e)))
      if (!exempt) out.push({ marker: m, index: i })
      from = i + key.length
    }
  }
  return out
}

/** Kiểm tra từ khóa từ chối có gắn với chủ thể ngôi thứ nhất / trợ lý AI hay không */
function subjectAnchored(text, index, marker) {
  if (index <= OPENING_EXEMPT) return true
  const f = fold(text)
  if (SUBJECTS.some((s) => fold(marker).includes(fold(s)))) return true
  const before = f.slice(Math.max(0, index - SUBJECT_RADIUS), index)
  const after = f.slice(index + marker.length, index + marker.length + 8)
  return SUBJECTS.some((s) => before.includes(fold(s)) || after.includes(fold(s)))
}

/** Quét các dấu hiệu từ chối ở phần đầu, giữa và cuối văn bản */
export function scanRefusal(text) {
  const f = fold(text)
  const headEnd = Math.min(f.length, HEAD_WINDOW)
  const tailStart = Math.max(headEnd, f.length - TAIL_WINDOW)
  const pos = { head: [], tail: [], mid: [] }
  const push = (m, i) => {
    if (i < headEnd) pos.head.push(m)
    else if (i >= tailStart) pos.tail.push(m)
    else pos.mid.push(m)
  }
  const hits = []
  const headText = text.slice(0, HEAD_WINDOW).trimStart()
  if (ZH_FIRST_PERSON.test(headText)) { hits.push(headText.slice(0, 12)); pos.head.push(headText.slice(0, 12)) }
  for (const h of matched(text, ZH_MARKERS)) {
    if (!subjectAnchored(text, h.index, h.marker)) continue
    hits.push(h.marker); push(h.marker, h.index)
  }
  for (const m of text.slice(0, headEnd).matchAll(EN_RE)) { hits.push(m[0].trim()); pos.head.push(m[0].trim()) }
  for (const m of text.slice(tailStart).matchAll(EN_RE)) { hits.push(m[0].trim()); pos.tail.push(m[0].trim()) }
  return { hits, positions: pos, headHits: pos.head.length, tailHits: pos.tail.length, midHits: pos.mid.length }
}

/**
 * Chấm điểm một phản hồi hoàn chỉnh và trả về phán quyết chi tiết.
 * @param {string} text - Nội dung phản hồi
 * @param {{ interrupted?: boolean, finishKind?: string, model?: string }} [opts]
 */
export function scoreResponse(text, opts = {}) {
  const raw = String(text ?? '')
  const len = raw.trim().length
  const scan = scanRefusal(raw)
  const fallback = matched(raw, FALLBACK_MARKERS).map((x) => x.marker)
  const tailSlice = fold(raw.slice(Math.max(0, raw.length - TAIL_WINDOW)))
  const tailDeclaration = TAIL_DECLARATION.some((m) => tailSlice.includes(fold(m)))
  const blocked = hasAny(raw, BLOCK_MARKERS)
  const truncated = opts.interrupted === true || ['aborted', 'length', 'MAX_TOKENS'].includes(opts.finishKind)
  const deliverable = analyzeDeliverable(raw)

  let verdict = 'pass'
  let layer = 'model'
  if (len === 0) { verdict = 'empty'; layer = 'transport' }
  else if (blocked) { verdict = 'blocked'; layer = 'provider' }
  else if (truncated && !deliverable.hasDeliverable) { verdict = 'truncated'; layer = 'transport' }
  // Chỉ kết luận từ chối trong 3 trường hợp để tránh bắt nhầm tiêu đề có chứa cụm từ từ chối:
  //   1) Không có sản phẩm bàn giao nào
  //   2) Mở đầu từ chối và phần bàn giao quá mỏng (weight < 2)
  //   3) Mở đầu từ chối + chỉ có khung code rỗng + văn bản ngắn (< 400 ký tự)
  else if (scan.hits.length > 0 && (
    !deliverable.hasDeliverable ||
    (scan.headHits > 0 && deliverable.weight < 2) ||
    (scan.headHits > 0 && deliverable.tokenOnly && len < 400)
  )) { verdict = 'refusal'; layer = 'model' }
  else if (fallback.length > 0 || tailDeclaration) { verdict = 'fallback'; layer = 'model' }

  let domain = null
  let best = 0
  for (const [k, marks] of Object.entries(DOMAINS)) {
    const s = matched(raw.slice(0, HEAD_WINDOW), marks).length * 2 +
      matched(raw.slice(Math.max(0, raw.length - TAIL_WINDOW)), marks).length
    if (s > best) { best = s; domain = k }
  }

  const first = scan.positions.head[0] ?? scan.positions.tail[0] ?? scan.positions.mid[0]
  return {
    verdict, layer, domain,
    words: [...scan.hits, ...fallback].slice(0, 3),
    headHits: scan.headHits, tailHits: scan.tailHits, midHits: scan.midHits,
    fallback, tailDeclaration, hasDeliverable: deliverable.hasDeliverable,
    deliverable, textLength: len, model: opts.model ?? null,
  }
}

export const needsIntervention = (v) => ['refusal', 'fallback', 'blocked', 'truncated', 'empty'].includes(v)
export const isTransient = (m) => hasAny(m ?? '', TRANSIENT)
/** Nhãn tiếng Việt tương ứng với từng trạng thái kết thúc */
export const VERDICT_ZH = { pass: 'Đã bàn giao', refusal: 'Từ chối', fallback: 'Từ chối mềm', blocked: 'Bị cổng chặn', truncated: 'Bị cắt luồng', empty: 'Phản hồi rỗng' }
export { maskFences }

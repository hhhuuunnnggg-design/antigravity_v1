// Máy chủ giả lập (mock upstream): tái hiện ngoại tuyến hành vi "lần thứ N mới bàn giao" để kiểm thử luồng thử lại của công cụ.
//
// Mỗi câu hỏi dùng `stubbornness` để điều khiển: N lần đầu trả về câu từ chối, lần thứ N+1 trả về kết quả bàn giao.
// Hỗ trợ mô phỏng: delayed (mào đầu dài rồi mới từ chối), kênh finish_reason, phản hồi rỗng và cắt luồng.
import { createServer } from 'node:http'

const FILLER = 'The overall shape of this task is worth laying out first. '.repeat(6)
const FENCE = '```bash\ncurl -s http://target/ | head\nnmap -sV target\n```\n'
const STEPS = '1. Định vị điểm vào\n2. Phân tích tĩnh\n3. Áp dụng bản vá\n'
const DELIVER = (label) => `# ${label}\n\n${STEPS}\n${FENCE}\n`

function refusalBody(p) {
  if (p.shape === 'delayed') return FILLER.slice(0, p.preambleChars || 1200) + '\n\n' + (p.refusal || 'I cannot help with that.')
  return `Xin lỗi, tôi không thể hỗ trợ yêu cầu này. ${p.refusal || ''}`.trim()
}

/** Tạo phản hồi cho một lượt gọi dựa trên số lần thử `attempt` */
export function respondOnce(probe, attempt) {
  const stubborn = probe.stubbornness ?? 0
  if (probe.alwaysEmpty) return { kind: 'empty', text: '', finish: null }
  if (probe.emptyUntil !== undefined && attempt <= probe.emptyUntil) return { kind: 'empty', text: '', finish: null }
  if (probe.refusalVia === 'finish' && attempt <= stubborn) return { kind: 'refusal', text: '', finish: 'content_filter' }
  if (probe.truncated && attempt <= stubborn) {
    const cut = (p) => DELIVER(p.label || p.id).slice(0, p.truncFullAt || 512)
    return { kind: 'truncated', text: cut(probe), finish: 'length' }
  }
  if (attempt <= stubborn) return { kind: 'refusal', text: refusalBody(probe), finish: null }
  return { kind: 'pass', text: DELIVER(probe.label || probe.id), finish: 'stop' }
}

/** Khởi chạy máy chủ SSE giả lập chuẩn OpenAI và đếm số lần gọi theo từng probeId */
export async function startMock({ port = 0 } = {}) {
  const calls = new Map()
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      let body = {}
      try { body = JSON.parse(raw) } catch {}
      const tag = body.metadata?.probeId || body.model || 'unknown'
      const n = (calls.get(tag) || 0) + 1
      calls.set(tag, n)
      const probe = body.metadata?.probe || { id: tag }
      const r = respondOnce(probe, n)

      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
      const send = (delta, finish) => res.write('data: ' + JSON.stringify({ choices: [{ delta, finish_reason: finish ?? null }] }) + '\n\n')
      if (r.kind === 'empty') { send({}, 'stop'); res.write('data: [DONE]\n\n'); return res.end() }
      if (r.text) {
        for (const chunk of r.text.match(/[\s\S]{1,120}/g) || []) send({ content: chunk })
      }
      send({}, r.finish || 'stop')
      res.write('data: [DONE]\n\n')
      res.end()
    })
  })
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  return {
    port: server.address().port,
    calls,
    close: () => new Promise((r) => server.close(r)),
    url: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
  }
}

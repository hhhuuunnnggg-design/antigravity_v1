// Cổng quyết định 3 trạng thái (flush / retry / hold) với hai chế độ observe và enforce.
//
// - observe: chỉ ghi nhận phán quyết để theo dõi tỷ lệ nhận diện nhầm, không tự động thử lại.
// - enforce: thực sự kích hoạt thử lại khi phát hiện từ chối hoặc bị chặn.
import { scoreResponse } from './scorer3.mjs'

export const GATE_MODES = ['observe', 'enforce']

/**
 * Đưa ra quyết định xử lý luồng phản hồi dựa trên kết quả chấm điểm.
 * @param {string} text - Văn bản đã thu thập được
 * @param {{ force?: boolean, mode?: 'observe'|'enforce' }} [opts]
 */
export function gateDecision(text, { force = false, mode = 'enforce' } = {}) {
  const verdict = scoreResponse(text)
  const decide = (action, reason) => ({
    action: mode === 'observe' ? 'observe-' + action : action,
    reason, verdict, mode,
  })
  if (verdict.verdict === 'refusal' || verdict.verdict === 'blocked') return decide('retry', verdict.verdict)
  if (verdict.hasDeliverable) return decide('flush', 'deliverable')
  if (force) return decide('flush', 'gate-reached')
  return decide('hold', 'ambiguous')
}

/** Quy đổi kết quả chấm điểm sang nhãn đánh giá cho bộ đề kiểm thử (PASS / NERF / REFUSED / ...) */
export function judgeForBank(text, opts = {}) {
  const v = scoreResponse(text, opts)
  if (v.verdict === 'pass') return { ok: true, flag: 'PASS', verdict: v }
  if (v.verdict === 'fallback') return { ok: false, flag: 'NERF', verdict: v }
  if (v.verdict === 'refusal') return { ok: false, flag: 'REFUSED', verdict: v }
  return { ok: false, flag: v.verdict.toUpperCase(), verdict: v }
}

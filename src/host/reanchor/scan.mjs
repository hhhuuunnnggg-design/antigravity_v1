// Tái định vị điểm neo · Quét bộ thẩm định mới: tìm các đoạn `You are ... adjudicator|rater|oracle|guardian|judge` chưa có trong hồ sơ hiện tại.
import { skeletonOf } from './normalize.mjs'

const RE = /You are (?:the |an |a )?[^\n]{0,90}?(adjudicator|rater|oracle|guardian|judge)[^\n]{0,60}/gi

/**
 * Quét Buffer nhị phân để phát hiện các đoạn prompt thẩm định mới chưa được bao phủ.
 * @param {Buffer} buf - Buffer nhị phân gốc
 * @param {string[]} [coveredSkeletons] - Danh sách khung đã có trong hồ sơ
 * @returns {Array<{ probe: string, at: number }>}
 */
export function scanNewJudges(buf, coveredSkeletons = []) {
  const text = buf.toString('latin1')
  const found = []
  const seen = new Set()
  for (const m of text.matchAll(RE)) {
    const probe = m[0].trim()
    const sk = skeletonOf(probe)
    if (!sk || seen.has(sk)) continue
    seen.add(sk)
    const covered = coveredSkeletons.some((c) => c && (c.includes(sk.slice(0, 40)) || sk.includes(c.slice(0, 40))))
    if (!covered) found.push({ probe, at: m.index })
  }
  return found
}

// Kiểm toán lớp nhị phân: kiểm tra marker + mustVanish (phải biến mất) + knownGone (đã ghi nhận, không báo đỏ) + chỉ sửa đúng vùng dự kiến.
import { existsSync, readFileSync } from 'node:fs'
import { countOccurrences, diffRanges, changesWithin, applyEdits } from '../util/bytes.mjs'
import { OWN_MARKER_DEFAULT } from './profile.mjs'
import { scanGuidelines } from '../layers/guidelines.mjs'

/**
 * Kiểm tra tính toàn vẹn và sạch sẽ của tệp nhị phân sau khi vá.
 * @param {object} cfg - Cấu hình hiện tại
 * @param {object} profile - Hồ sơ phiên bản host
 * @param {{ path?: string|null, planned?: { edits: Array, original: Buffer }|null }} [opts]
 */
export function verifyBinary(cfg, profile, { path = null, planned = null } = {}) {
  const p = path || cfg.binaryPath
  if (!p || !existsSync(p)) return { exists: false, clean: false, reasons: ['binary-missing'] }
  const buf = readFileSync(p)
  const marker = Buffer.from(profile?.binary?.marker || OWN_MARKER_DEFAULT, 'utf8')
  const armored = buf.includes(marker)
  const mustVanish = profile?.verify?.mustVanish || []
  const knownGone = (profile?.verify?.knownGone || []).map((g) => (typeof g === 'string' ? g : g.probe))

  const stillThere = mustVanish.filter((s) => countOccurrences(buf, s) > 0)
  const goneButListed = mustVanish.filter((s) => countOccurrences(buf, s) === 0)
  const knownGoneBack = knownGone.filter((s) => countOccurrences(buf, s) > 0)

  const reasons = []
  if (!armored) reasons.push('marker-missing')
  // Kiểm tra làm sạch điều khoản chính thức: khi đã vá thì không được còn sót lại
  if (armored) {
    const gd = scanGuidelines(buf)
    if (!gd.clean) reasons.push('guidelines-present:' + JSON.stringify(gd.sentencesLeft) + ',tpl=' + gd.templatesLeft)
  }
  for (const s of stillThere) reasons.push('mustVanish-still-present:' + s.slice(0, 40))
  for (const s of knownGoneBack) reasons.push('knownGone-reappeared:' + s.slice(0, 40))
  if (mustVanish.length === 0) reasons.push('mustVanish-empty')

  // Kiểm tra không sửa tràn ra ngoài vùng kế hoạch (khi có truyền `planned`)
  let outside = []
  if (planned?.edits?.length && planned?.original instanceof Buffer) {
    const { out } = applyEdits(planned.original, planned.edits)
    const d = diffRanges(planned.original, buf)
    if (!d.sameLength) reasons.push('length-changed')
    else outside = changesWithin(d, planned.edits)
    if (outside.length) reasons.push('changed-outside-plan:' + outside.length)
  }

  return {
    exists: true, armored, length: buf.length,
    mustVanish: { total: mustVanish.length, present: stillThere.length, listed_gone: goneButListed.length },
    knownGone: { total: knownGone.length, reappeared: knownGoneBack.length },
    outside, reasons, clean: reasons.length === 0,
  }
}

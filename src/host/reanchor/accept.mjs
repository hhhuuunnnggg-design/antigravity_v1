// Tái định vị điểm neo · Bước chấp nhận: ghi các ứng viên đã chọn vào hồ sơ (gỡ neo cũ khỏi knownGone, thêm neo mới vào bảng vá và mustVanish).
import { existsSync } from 'node:fs'
import { copyAtomic, writeJson } from '../../util/fs.mjs'

/**
 * Áp dụng danh sách ứng viên tái định vị đã được chấp nhận vào bản sao của hồ sơ.
 * @param {object} profile - Hồ sơ hiện tại
 * @param {Array} accepted - Danh sách ứng viên được chọn
 * @returns {{ profile: object, skipped: Array }}
 */
export function applyAccepted(profile, accepted) {
  const next = JSON.parse(JSON.stringify(profile))
  next.sentencePatches ||= []
  next.fixedPatches ||= []
  next.linePatches ||= []
  next.verify ||= { mustVanish: [], knownGone: [] }
  next.verify.mustVanish ||= []
  next.verify.knownGone ||= []

  const skipped = []
  for (const c of accepted) {
    // Phân loại đúng bảng theo kind: fixed -> fixedPatches (lượt B), line -> linePatches (lượt C), còn lại -> sentencePatches (lượt A)
    const target = c.kind === 'line' ? next.linePatches
      : c.kind === 'fixed' ? (next.fixedPatches ||= [])
        : next.sentencePatches
    if (target.some((p) => p.probe === c.probe)) { skipped.push({ id: c.id, why: 'duplicate' }); continue }
    target.push({ probe: c.probe, repl: c.repl })
    next.verify.mustVanish.push(c.probe)
  }

  // Gỡ các điểm neo cũ đã được tái định vị thành công khỏi danh sách knownGone
  const acceptedOld = new Set(accepted.map((c) => c.oldProbe))
  next.verify.knownGone = next.verify.knownGone.filter((g) => !acceptedOld.has(typeof g === 'string' ? g : g.probe))
  next.origin = { ...(next.origin || {}), reanchored: true, at: new Date().toISOString() }
  return { profile: next, skipped }
}

/** Lưu hồ sơ mới ra đĩa (tạo bản sao lưu `.bak` trước khi ghi đè) */
export function saveProfile(path, profile) {
  if (existsSync(path)) copyAtomic(path, path + '.bak')
  writeJson(path, profile)
  return path
}

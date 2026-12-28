// Lệnh `reanchor`: quy trình tái định vị các điểm neo bị mất khi host nâng cấp.
// Mặc định chạy dry-run chỉ liệt kê ứng viên; chỉ ghi lại vào hồ sơ khi truyền `--accept` / `--accept-all` kèm `--apply`.
import { readFileSync } from 'node:fs'
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { loadProfile, OWN_MARKER_DEFAULT } from '../host/profile.mjs'
import { planEdits } from '../host/anchors.mjs'
import { getOriginal, originalKeyFor } from '../state/backups.mjs'
import { candidateFor } from '../host/reanchor/candidate.mjs'
import { scoreCandidate, MIN_SCORE } from '../host/reanchor/score.mjs'
import { applyAccepted, saveProfile } from '../host/reanchor/accept.mjs'
import { scanNewJudges } from '../host/reanchor/scan.mjs'
import { skeletonOf } from '../host/reanchor/normalize.mjs'

/** Thực thi lệnh `agarmor reanchor` */
export function run(cfg, { flags, opts }) {
  const prof = loadProfile(cfg, null, { autoAdapt: true, saveAdapted: false })
  if (!prof.ok) { log.error('Hồ sơ không khả dụng: ' + prof.error); return EXIT.FATAL }
  const profile = prof.profile
  let buf = readFileSync(cfg.binaryPath)
  const marker = Buffer.from(profile?.binary?.marker || OWN_MARKER_DEFAULT, 'utf8')
  if (buf.includes(marker)) {
    const origKey = originalKeyFor(cfg, cfg.binaryPath)
    const orig = origKey ? getOriginal(cfg, origKey) : null
    if (orig?.buf) {
      buf = orig.buf
      log.info('reanchor: tệp nhị phân hiện tại đã được vá, tự động đọc bản gốc từ kho lưu trữ để quét ứng viên')
    }
  }

  // Quét và thông báo các đoạn prompt thẩm định mới chưa có trong hồ sơ (chỉ cảnh báo, không tự vá)
  const covered = [
    ...(profile.sentencePatches || []), ...(profile.fixedPatches || []), ...(profile.linePatches || []),
  ].map((p) => skeletonOf(p.probe))
  const fresh = scanNewJudges(buf, covered)
  if (fresh.length) {
    log.warn(`Phát hiện ${fresh.length} đoạn thẩm định mới chưa có trong hồ sơ (chỉ thông báo, không tự động vá):`)
    for (const f of fresh.slice(0, 8)) log.raw('   + ' + f.probe.slice(0, 90))
  }

  const gone = (profile.verify?.knownGone || []).map((g) => (typeof g === 'string' ? { probe: g, repl: '', kind: 'sentence' } : g))
  if (!gone.length) { log.ok('Không có điểm neo chết nào cần tái định vị'); return EXIT.OK }

  const cands = []
  const coveredProbes = [
    ...(profile.sentencePatches || []), ...(profile.fixedPatches || []), ...(profile.linePatches || []),
  ].map((p) => p.probe)
  gone.forEach((entry, idx) => {
    const kind = entry.kind || 'sentence'
    const c = candidateFor(buf, { probe: entry.probe, repl: entry.repl }, { maxLine: profile.binary?.maxLine ?? 1400, covered: coveredProbes })
    if (!c.ok) { cands.push({ id: idx, kind, oldProbe: entry.probe, ok: false, why: c.why }); return }
    const s = scoreCandidate(c, { maxLine: profile.binary?.maxLine ?? 1400 })
    // Đánh dấu ứng viên vừa tìm được là "đã chiếm chỗ" để tránh hai mục cùng chọn một dòng
    coveredProbes.push(c.probe)
    cands.push({ id: idx, kind, ...c, ...s })
  })

  if (!flags.json) {
    log.raw('id  band    score  nhóm              dư    neo mới (60 ký tự đầu)')
    for (const c of cands) {
      if (!c.ok) { log.raw(`${String(c.id).padEnd(3)} MANUAL  -      -                 -     ${c.why}  <- ${c.oldProbe.slice(0, 44)}`); continue }
      const room = Buffer.byteLength(c.probe, 'utf8') - Buffer.byteLength(c.repl, 'utf8')
      log.raw(`${String(c.id).padEnd(3)} ${c.band.padEnd(7)} ${String(c.score).padEnd(6)} ${String(c.family).padEnd(17)} ${String(room).padEnd(5)} ${c.probe.slice(0, 60)}`)
    }
  } else {
    console.log(JSON.stringify(cands.map(({ id, band, score, family, probe, repl, why }) => ({ id, band, score, family, probe, repl, why })), null, 2))
  }

  const acceptIds = opts.accept ? String(opts.accept).split(',').map(Number) : []
  const acceptAll = Boolean(flags['accept-all'] || opts['accept-all'])
  const allOk = cands.every((c) => c.ok)
  if (acceptAll && !allOk) { log.warn('Vẫn còn ứng viên cần xử lý thủ công (manual), từ chối chạy --accept-all'); return EXIT.ACTION }

  const chosen = acceptAll ? cands.filter((c) => c.ok) : cands.filter((c) => acceptIds.includes(c.id))
  if (!chosen.length) {
    log.info(`Chưa chỉ định accept. Có ${cands.filter((c) => c.ok).length}/${cands.length} ứng viên đạt ngưỡng (${MIN_SCORE}), dùng --accept=ID,ID hoặc --accept-all`)
    return EXIT.OK
  }

  const lowScore = chosen.filter((c) => c.score < MIN_SCORE)
  if (lowScore.length) { log.error('Có ứng viên điểm thấp hơn ngưỡng: ' + lowScore.map((c) => c.id).join(',')); return EXIT.ACTION }

  const before = planEdits(buf, profile)
  const { profile: next, skipped } = applyAccepted(profile, chosen)
  const after = planEdits(buf, next)
  log.info(`Đã chấp nhận ${chosen.length} mục (bỏ qua trùng lặp ${skipped.length})`)
  log.info(`edits ${before.edits.length} -> ${after.edits.length}   độ phủ ${before.accomplished}/${before.total} -> ${after.accomplished}/${after.total}`)
  if (after.edits.length < before.edits.length) { log.error('Số lượng edits sau khi chấp nhận bị giảm đi, hủy ghi hồ sơ'); return EXIT.ACTION }
  if (!flags.apply) { log.warn('dry-run; thêm --apply để ghi lại vào hồ sơ'); return EXIT.ACTION }

  saveProfile(prof.path, next)
  log.ok('Đã cập nhật hồ sơ: ' + prof.path + ' (bản cũ lưu tại .bak)')
  log.info('Bước tiếp theo: chạy `agarmor install --layer=binary` để xem kế hoạch dry-run')
  return EXIT.OK
}

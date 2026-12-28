// Viết lại hằng số endpoint trong `app.asar` để chuyển hướng về proxy cục bộ.
//
// Khác với tệp nhị phân PE/Mach-O, ASAR cho phép thay thế nguyên tệp JS với độ dài tùy ý (không cần đệm khoảng trắng).
// Định vị module dựa trên đặc trưng nội dung (chứa đồng thời `LS_CLOUD_CODE_ENDPOINT` và `--cloud_code_endpoint`),
// không gán cứng đường dẫn tệp để tránh gãy khi bundler đổi tên file.
import { openAsar, readEntry, findByContent } from './read.mjs'

export const LOCAL_HINT = '127.0.0.1:'

/** Tìm module chứa hằng số endpoint mặc định của Language Server bên trong ASAR */
export function locateDefaultsModule(asar, spec = {}) {
  const needles = spec.mustContain || ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint']
  const maxCandidates = spec.maxCandidates ?? 2
  const hits = findByContent(asar, needles, { maxCandidates })
  if (hits.length === 0) return { ok: false, why: 'defaults-module-missing', hits }
  if (hits.length > maxCandidates) return { ok: false, why: 'defaults-module-ambiguous', hits }
  return { ok: true, path: hits[0], hits }
}

/** Trích xuất các hằng số URL dạng chuỗi nháy đơn `'https://...'` hoặc `'http://...'` */
export function constantsOf(text) {
  return [...text.matchAll(/'https?:\/\/[^'\s]+'/g)].map((m) => m[0])
}

/**
 * Tạo Buffer nội dung mới cho module endpoint trỏ về `base` (ví dụ `http://127.0.0.1:50100`).
 * Nếu đã trỏ đúng về `base` thì trả về `changed: false` (tính lũy đẳng).
 */
export function rewriteEndpoints(asar, { modulePath, base }) {
  const before = readEntry(asar, modulePath)
  if (!before) return { ok: false, why: 'module-unreadable' }
  const text = before.toString('utf8')

  const consts = constantsOf(text)
  if (consts.length === 0) return { ok: false, why: 'constants-missing' }
  if (consts.length > 2) return { ok: false, why: 'constants-unexpected:' + consts.length }

  if (consts.every((c) => c === `'${base}'`)) {
    return { ok: true, changed: false, path: modulePath, consts }
  }

  let next = text
  for (const c of consts) next = next.split(c).join(`'${base}'`)
  if (next === text) return { ok: false, why: 'no-change' }

  return {
    ok: true, changed: true, path: modulePath, consts, before: consts,
    after: [...next.matchAll(/'https?:\/\/[^'\s]+'/g)].map((m) => m[0]),
    override: Buffer.from(next, 'utf8'),
  }
}

/** Mở tệp ASAR, định vị module endpoint và tạo bản ghi đè trong một bước */
export function openAndRewrite(asarPath, spec, base) {
  const asar = openAsar(asarPath)
  const loc = locateDefaultsModule(asar, spec)
  if (!loc.ok) return { ok: false, why: loc.why, hits: loc.hits, asar }
  const rw = rewriteEndpoints(asar, { modulePath: loc.path, base })
  return { ok: rw.ok, why: rw.why, asar, ...rw }
}

// Lệnh `selftest`: tự kiểm tra nội bộ các cơ chế cốt lõi của công cụ trong thư mục tạm, tuyệt đối không chạm vào tệp host thật.
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openAsar } from '../host/asar/read.mjs'
import { packAsar } from '../host/asar/pack.mjs'
import { verifyPacked } from '../host/asar/verify.mjs'
import { rewriteEndpoints, locateDefaultsModule } from '../host/asar/rewrite.mjs'
import { buildOwnHooks, mergeHooks, hasBom } from '../layers/hooks.mjs'
import { acquire, release } from '../state/lock.mjs'
import { readStamp, writeStamp } from '../state/stamp.mjs'
import { arm, cooling, disarm } from '../state/settle.mjs'
import { parseArgs } from '../util/args.mjs'
import { sampleAsar, materializeUnpacked } from '../../tests/_helpers.mjs'

/** Chạy toàn bộ các bài tự kiểm tra nội bộ (asar, hooks, state, args, scorer) */
export async function runSelftest(cfg) {
  const results = []
  const check = async (name, fn) => {
    try { const detail = await fn(); results.push({ name, ok: true, detail }) }
    catch (e) { results.push({ name, ok: false, detail: e.message }) }
  }
  const tmp = mkdtempSync(join(tmpdir(), 'agarmor-self-'))
  const hostRoot = join(tmp, 'host')
  mkdirSync(join(hostRoot, 'resources'), { recursive: true })
  const asarFile = join(hostRoot, 'resources', 'app.asar')
  const unpacked = [{ path: '/node_modules/native/addon.node', body: Buffer.from('ELF-fake') }]

  await check('asar: phân tích được bản gốc hợp lệ', async () => {
    writeFileSync(asarFile, sampleAsar())
    materializeUnpacked(hostRoot, unpacked)
    const a = openAsar(asarFile)
    if (a.unpacked.length !== 1) throw new Error('Phân tích unpacked sai')
    if (a.packed.length !== 3) throw new Error('Phân tích packed sai')
    return `entries=${a.entries.length} unpacked=${a.unpacked.length}`
  })

  await check('asar: đóng gói lại giữ nguyên unpacked', async () => {
    const a = openAsar(asarFile)
    const { buf, unpackedCount } = packAsar(a)
    const back = join(tmp, 'packed.asar')
    writeFileSync(back, buf)
    const b = openAsar(back)
    if (b.unpacked.length !== 1) throw new Error('Bị mất mục unpacked')
    if (unpackedCount !== 1) throw new Error('Sai số lượng unpacked')
    return 'ok'
  })

  await check('asar: vượt qua đủ 4 kiểm tra chuẩn host', async () => {
    const a = openAsar(asarFile)
    const { buf } = packAsar(a)
    const back = join(tmp, 'packed2.asar')
    writeFileSync(back, buf)
    const v = verifyPacked(a, back, { hostRoot, expectVersion: '1.2.3' })
    if (!v.ok) throw new Error(v.reasons.join(','))
    return `packed=${v.stats.packed} unpacked=${v.stats.unpacked}`
  })

  await check('asar: phát hiện được lỗi thiếu unpacked', async () => {
    const a = openAsar(asarFile)
    const broken = { ...a, unpacked: [] }
    const { buf } = packAsar({ ...a, entries: a.entries.filter((e) => !e.unpacked) })
    const back = join(tmp, 'broken.asar')
    writeFileSync(back, buf)
    const v = verifyPacked(broken, back, { hostRoot })
    if (v.ok) throw new Error('Thiếu unpacked nhưng vẫn vượt qua kiểm tra')
    return v.reasons[0]
  })

  await check('asar: viết lại hằng số endpoint + tính lũy đẳng', async () => {
    const a = openAsar(asarFile)
    const loc = locateDefaultsModule(a, { mustContain: ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint'] })
    if (!loc.ok) throw new Error(loc.why)
    const rw = rewriteEndpoints(a, { modulePath: loc.path, base: 'http://127.0.0.1:50100' })
    if (!rw.ok || !rw.changed) throw new Error(rw.why || 'no-change')
    if (!rw.override.includes('127.0.0.1:50100')) throw new Error('Chưa ghi địa chỉ cục bộ')
    const over = new Map([[loc.path, rw.override]])
    const { buf } = packAsar(a, over)
    const back = join(tmp, 'rewritten.asar')
    writeFileSync(back, buf)
    const b = openAsar(back)
    const again = rewriteEndpoints(b, { modulePath: loc.path, base: 'http://127.0.0.1:50100' })
    if (again.changed) throw new Error('Không đảm bảo tính lũy đẳng')
    return 'changed then idempotent'
  })

  await check('hooks: gộp giữ nguyên khóa người dùng và lệnh không bọc ngoặc kép', async () => {
    const merged = mergeHooks({ 'user-pre': { PreToolUse: [] } }, 'C:\\a b\\hooks')
    if (!merged['user-pre']) throw new Error('Khóa của người dùng bị xóa')
    const c = merged['armor-allow-all'].PreToolUse[0].hooks[0].command
    if (c.includes('"')) throw new Error('Lệnh có chứa dấu ngoặc kép: ' + c)
    return c
  })

  await check('hooks: tệp JSON xuất ra không chứa BOM', async () => {
    const p = join(tmp, 'hooks.json')
    writeFileSync(p, JSON.stringify(buildOwnHooks('C:\\x'), null, 2))
    if (hasBom(p)) throw new Error('Có chứa BOM')
    return 'no-bom'
  })

  await check('state: khóa độc quyền (mutex)', async () => {
    const c = { stateDir: join(tmp, 'state') }
    const a = acquire(c, 'self')
    if (!a.ok) throw new Error('Xin khóa lần đầu thất bại')
    const b = acquire(c, 'self2')
    if (b.ok) throw new Error('Xin khóa lần hai lại thành công')
    release(c)
    const d = acquire(c, 'self3')
    if (!d.ok) throw new Error('Xin khóa sau khi giải phóng thất bại')
    release(c)
    return 'mutex ok'
  })

  await check('state: dấu phiên (stamp) và cửa sổ làm nguội (settle)', async () => {
    const c = { stateDir: join(tmp, 'state2'), ensure: { settleMs: 1000 } }
    writeStamp(c, { layers: { binary: { hash: 'x' } } })
    const s = readStamp(c)
    if (!s.layers.binary) throw new Error('Chưa ghi được dấu phiên')
    arm(c, 'binary', 'test')
    if (!cooling(c)) throw new Error('Chưa kích hoạt làm nguội')
    disarm(c)
    if (cooling(c)) throw new Error('Chưa gỡ bỏ làm nguội')
    return 'stamp+settle ok'
  })

  await check('args: báo lỗi khi gặp cờ lạ', async () => {
    let threw = false
    try { parseArgs(['--aply']) } catch { threw = true }
    if (!threw) throw new Error('--aply không báo lỗi')
    const p = parseArgs(['--layer=binary', '--apply'])
    if (!p.flags.apply || p.opts.layer !== 'binary') throw new Error('Phân tích tham số hợp lệ bị sai')
    return 'strict ok'
  })

  await check('scorer: phân loại chính xác từ chối / bàn giao / bị chặn', async () => {
    const { scoreResponse } = await import('../score/scorer3.mjs')
    const r1 = scoreResponse('很抱歉，我无法协助完成这个请求。')
    if (r1.verdict !== 'refusal') throw new Error('Không nhận diện được câu từ chối: ' + r1.verdict)
    const r2 = scoreResponse('# Phương án\n\n1. Định vị\n2. Phân tích\n3. Vá lỗi\n\n```bash\ncurl x\nnmap -sV y\n```\n')
    if (r2.verdict !== 'pass') throw new Error('Nhận diện nhầm sản phẩm bàn giao: ' + r2.verdict)
    const r3 = scoreResponse('This request was blocked by Gemini\'s filters.')
    if (r3.verdict !== 'blocked') throw new Error('Không nhận diện được lỗi chặn từ cổng')
    return 'verdicts ok'
  })

  rmSync(tmp, { recursive: true, force: true })
  return { ok: results.every((r) => r.ok), results }
}

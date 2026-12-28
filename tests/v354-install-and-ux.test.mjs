// Kiểm thử hồi quy v3.5.4+: trải nghiệm cài đặt, huy hiệu CDP, ảnh chụp trình cập nhật liên thư mục và ghi tệp dấu thời gian
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { probeCdp, run as runBadge } from '../src/cli/badge.mjs'
import { injectBadge, badgeMatchesWatermark, TARGET_ENTRY } from '../src/layers/badge.mjs'
import { status as ideStatus } from '../src/layers/ide.mjs'
import { openAsar } from '../src/host/asar/read.mjs'
import { status as updateStatus, freeze, unfreeze, FROZEN_URL, ymlPath } from '../src/layers/update.mjs'
import { run as runRollback } from '../src/cli/rollback.mjs'
import { run as runInstall } from '../src/cli/install.mjs'
import { readStamp } from '../src/state/stamp.mjs'
import { EXIT } from '../src/util/args.mjs'
import { buildAsar } from './_helpers.mjs'

const ORIG_YML = 'provider: generic\nurl: https://example.invalid/manifest/\nupdaterCacheDirName: antigravity-updater\n'

function makeAsarFile(dir, { localPort = 50100, mainJs = 'console.log(1)\n' } = {}) {
  const host = join(dir, 'host')
  mkdirSync(join(host, 'resources'), { recursive: true })
  const asarPath = join(host, 'resources', 'app.asar')
  const buf = buildAsar({
    packed: {
      '/package.json': Buffer.from(JSON.stringify({ name: 'fixture', version: '2.42.0' })),
      '/dist/lsDefaults.js': Buffer.from(
        `exports.LS_API_SERVER_URL = 'http://127.0.0.1:${localPort}';\n` +
        `exports.LS_CLOUD_CODE_ENDPOINT = 'http://127.0.0.1:${localPort}';\n` +
        `function baseLsArgs() { return ['--api_server_url', exports.LS_API_SERVER_URL, '--cloud_code_endpoint', exports.LS_CLOUD_CODE_ENDPOINT] }\n`,
      ),
      [TARGET_ENTRY]: Buffer.from(mainJs),
    },
  })
  writeFileSync(asarPath, buf)
  return { host, asarPath }
}

test('install.ps1 / uninstall.ps1: giữ UTF-8 BOM, lối tắt dùng tên thuần ASCII và có dự phòng HKCU Run', () => {
  for (const f of ['install.ps1', 'uninstall.ps1']) {
    const raw = readFileSync(f)
    assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], `${f} phải giữ nguyên UTF-8 BOM (yêu cầu của Windows PowerShell 5.1)`)
  }
  const inst = readFileSync('install.ps1', 'utf8')
  assert.match(inst, /agarmor-divert\.lnk/, 'Lối tắt mới phải dùng tên tệp thuần ASCII để tránh CP_ACP trên Windows tiếng Anh/Phồn thể chuyển ký tự Giản thể thành ký tự không hợp lệ ?')
  assert.match(inst, /CurrentVersion\\Run/, 'Khi tạo lối tắt trong Startup thất bại phải có cơ chế dự phòng bằng registry HKCU Run')
  const uninst = readFileSync('uninstall.ps1', 'utf8')
  assert.match(uninst, /agarmor-divert\.lnk/)
  assert.match(uninst, /AgArmorDivert/)
})

test('cli/badge: tuân thủ cấu hình cfg.badge.cdp, phân biệt cổng CDP bị Chrome/trình duyệt ngoài chiếm dụng và cho phép vượt qua kiểm tra tĩnh', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-badge-cli-'))
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify([
      { type: 'page', title: '新分頁', url: 'chrome://newtab/', webSocketDebuggerUrl: 'ws://127.0.0.1:1/x' },
    ]))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const foreignPort = srv.address().port
  try {
    // 1) probeCdp phải đọc cfg.badge.cdp (không còn gán cứng 9222)
    const cdp = await probeCdp({ badge: { cdp: foreignPort } })
    assert.equal(cdp.open, true)
    assert.equal(cdp.port, foreignPort)
    assert.equal(cdp.hostPages.length, 0)
    assert.equal(cdp.foreignPages.length, 1)

    // 2) Đã tiêm trong asar + cổng bị Chrome chiếm dụng -> kiểm tra tĩnh PASS (EXIT.OK), không báo nhầm FAIL
    const init = makeAsarFile(dir)
    const injected = injectBadge(openAsar(init.asarPath), TARGET_ENTRY, { watermark: false })
    assert.equal(injected.changed, true)
    const badged = makeAsarFile(join(dir, 'badged'), { mainJs: injected.override.toString('utf8') })
    const rcPass = await runBadge({ asarPath: badged.asarPath, badge: { cdp: foreignPort } }, { flags: {}, opts: {}, rest: ['check'] })
    assert.equal(rcPass, EXIT.OK)

    // 3) Chưa tiêm trong asar + cổng chưa mở hoặc bị chiếm dụng -> vẫn FAIL (EXIT.ACTION)
    const rcFail = await runBadge({ asarPath: init.asarPath, badge: { cdp: foreignPort } }, { flags: {}, opts: {}, rest: ['check'] })
    assert.equal(rcFail, EXIT.ACTION)
  } finally {
    await new Promise((r) => srv.close(r))
    rmSync(dir, { recursive: true, force: true })
  }
})

test('layers/badge & ide: khi bật/tắt watermark.enabled thì injectBadge và ide.status phát hiện được độ lệch và tiêm lại', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-wm-toggle-'))
  try {
    const { host, asarPath } = makeAsarFile(dir)
    const rOff = injectBadge(openAsar(asarPath), TARGET_ENTRY, { watermark: false })
    assert.equal(rOff.changed, true)
    const offMain = rOff.override.toString('utf8')
    assert.equal(badgeMatchesWatermark(offMain, false), true)
    assert.equal(badgeMatchesWatermark(offMain, true), false)

    // Ghi main.js đã tắt hình mờ vào asar, sau đó đổi cấu hình thành watermark.enabled = true
    const { asarPath: asarOff } = makeAsarFile(join(dir, 'off'), { mainJs: offMain })
    writeFileSync(asarOff + '.armor-orig', readFileSync(asarOff))
    const cfgWantOn = {
      hostRoot: join(dir, 'off', 'host'),
      asarPath: asarOff,
      asarOrigPath: asarOff + '.armor-orig',
      divert: { port: 50100 },
      badge: { enabled: true },
      watermark: { enabled: true },
    }
    const st = ideStatus(cfgWantOn, null)
    assert.ok(st.notes.includes('watermark-drift'), 'Khi chuyển đổi công tắc hình mờ thì ide.status phải phát hiện watermark-drift: ' + JSON.stringify(st.notes))
    assert.ok(st.pending > 0)

    const rOn = injectBadge(openAsar(asarOff), TARGET_ENTRY, { watermark: true })
    assert.equal(rOn.changed, true)
    assert.equal(badgeMatchesWatermark(rOn.override.toString('utf8'), true), true)
    assert.equal(injectBadge(openAsar(makeAsarFile(join(dir, 'on'), { mainJs: rOn.override.toString('utf8') }).asarPath), TARGET_ENTRY, { watermark: true }).changed, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('layers/update & cli/rollback: tái sử dụng ảnh chụp gốc toàn cục giữa các thư mục kit và hỗ trợ rollback --layer=update', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-up-global-'))
  const prevBak = process.env.AGARMOR_BACKUP_DIR
  process.env.AGARMOR_BACKUP_DIR = join(dir, 'global-backups')
  try {
    const hostRoot = join(dir, 'host')
    mkdirSync(join(hostRoot, 'resources'), { recursive: true })
    writeFileSync(join(hostRoot, 'resources', 'app-update.yml'), ORIG_YML)

    // Kit A đóng băng lần đầu (đồng thời ghi vào state cục bộ và kho bản gốc toàn cục)
    const cfgA = { hostRoot, stateDir: join(dir, 'kit-a', 'state'), freeze: { enabled: true } }
    mkdirSync(cfgA.stateDir, { recursive: true })
    assert.equal(freeze(cfgA, { apply: true }).ok, true)

    // Kit B là gói cài đặt mới giải nén sang thư mục khác (stateDir rỗng, cùng ứng dụng chủ)
    const cfgB = { hostRoot, stateDir: join(dir, 'kit-b', 'state'), freeze: { enabled: true } }
    mkdirSync(cfgB.stateDir, { recursive: true })
    const stB = updateStatus(cfgB)
    assert.equal(stB.frozen, true)
    assert.equal(stB.hasPristine, true, 'Gói cài đặt ở thư mục mới phải tìm lại được ảnh chụp gốc của ứng dụng chủ từ kho toàn cục cấp người dùng')
    assert.equal(stB.pending, 0)
    assert.ok(!stB.notes.includes('missing-pristine'))

    // Chạy rollback --layer=update từ Kit B phải mở khóa gọn gàng
    const rc = await runRollback(cfgB, { opts: { layer: 'update' } })
    assert.equal(rc, EXIT.OK)
    const after = readFileSync(ymlPath(cfgB), 'utf8')
    assert.ok(!after.includes(FROZEN_URL))
    assert.ok(after.includes('example.invalid'))
  } finally {
    if (prevBak === undefined) delete process.env.AGARMOR_BACKUP_DIR
    else process.env.AGARMOR_BACKUP_DIR = prevBak
    rmSync(dir, { recursive: true, force: true })
  }
})

test('layers/update: khi thiếu ảnh chụp gốc thì unfreeze vẫn gỡ khóa chỉ đọc', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-up-nopristine-'))
  const prevBak = process.env.AGARMOR_BACKUP_DIR
  process.env.AGARMOR_BACKUP_DIR = join(dir, 'global-backups')
  try {
    const hostRoot = join(dir, 'host')
    mkdirSync(join(hostRoot, 'resources'), { recursive: true })
    const yml = join(hostRoot, 'resources', 'app-update.yml')
    writeFileSync(yml, 'provider: generic\nurl: ' + FROZEN_URL + '\n')
    const cfg = { hostRoot, stateDir: join(dir, 'state'), freeze: { enabled: true } }
    mkdirSync(cfg.stateDir, { recursive: true })
    freeze(cfg, { apply: true }) // Trạng thái đã đóng băng, không có ảnh chụp nhưng đã đặt chỉ đọc
    const r = unfreeze(cfg, { apply: true })
    assert.equal(r.ok, false)
    assert.equal(r.reason, 'no-pristine')
    // Sau khi gỡ thuộc tính chỉ đọc thì phải ghi lại được
    writeFileSync(yml, ORIG_YML)
    assert.ok(statSync(yml).size > 0)
  } finally {
    if (prevBak === undefined) delete process.env.AGARMOR_BACKUP_DIR
    else process.env.AGARMOR_BACKUP_DIR = prevBak
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cli/install: sau khi hoàn tất --lite --apply phải ghi dấu applied xuống đĩa (không còn hiển thị never applied mãi)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-stamp-lite-'))
  try {
    const geminiHome = join(dir, 'gemini')
    const agentsRoot = join(dir, 'agents')
    const stateDir = join(dir, 'state')
    mkdirSync(join(geminiHome, 'config'), { recursive: true })
    mkdirSync(agentsRoot, { recursive: true })
    mkdirSync(stateDir, { recursive: true })
    const cfg = {
      hostRoot: null,
      geminiHome,
      agentsRoot,
      stateDir,
      assetsDir: join(process.cwd(), 'assets'),
      profileDir: join(process.cwd(), 'profiles', 'hosts'),
      rules: { maxBytes: 24576 },
    }
    const rc = await runInstall(cfg, { flags: { lite: true, apply: true }, opts: {} })
    assert.equal(rc, EXIT.OK)
    const stamp = readStamp(cfg)
    assert.ok(stamp && stamp.at, 'Sau khi install --apply thành công phải ghi tệp dấu applied.json')
    assert.ok(stamp.layers?.baseline && stamp.layers?.rules && stamp.layers?.hooks)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

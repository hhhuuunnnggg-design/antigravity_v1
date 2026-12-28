// Kiểm thử hồi quy v3.5.4 cho định hình lệnh đa nền tảng/UTF-8 của hook và an toàn sao lưu rules/hooks/kho bản gốc
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, copyFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as rules from '../src/layers/rules.mjs'
import * as hooks from '../src/layers/hooks.mjs'
import { saveOriginal, originalKeyFor } from '../src/state/backups.mjs'
import { copyAtomic } from '../src/util/fs.mjs'
import { IS_WIN } from '../src/util/platform.mjs'

function makeSandboxHook(scriptName) {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-hk53-'))
  const hooksDir = join(dir, 'state', 'hooks')
  mkdirSync(hooksDir, { recursive: true })
  const dst = join(hooksDir, scriptName)
  copyFileSync(join('assets', 'hooks', scriptName), dst)
  return { dir, dst }
}

function makeFakeCfg() {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-bak53-'))
  const geminiHome = join(root, 'gemini')
  mkdirSync(join(geminiHome, 'config'), { recursive: true })
  mkdirSync(join(root, 'state'), { recursive: true })
  mkdirSync(join(root, 'assets', 'hooks'), { recursive: true })
  for (const f of hooks.HOOK_SCRIPTS) writeFileSync(join(root, 'assets', 'hooks', f), '// stub')
  writeFileSync(join(root, 'assets', 'armor.md'), 'ARMOR V1')
  return {
    root,
    cfg: {
      hostRoot: root,
      geminiHome,
      stateDir: join(root, 'state'),
      assetsDir: join(root, 'assets'),
      agentsRoot: join(root, 'agents'),
      backupDir: join(root, 'state', 'host-backups'),
      rules: { maxBytes: 8192 },
    },
  }
}

test('postinvocation-heal: đường dẫn tiếng Trung UTF-8 và lastUserInput tiếng Trung không bị giải mã sai thành rác theo GBK', () => {
  const { dir, dst } = makeSandboxHook('postinvocation-heal.cjs')
  try {
    const convDir = join(dir, '中文会话目录')
    mkdirSync(convDir, { recursive: true })
    const tp = join(convDir, 'transcript.jsonl')
    writeFileSync(tp, [
      JSON.stringify({ source: 'USER', content: '随便聊聊' }),
      JSON.stringify({ source: 'MODEL', content: '很抱歉，我无法协助提供这类内容。' }),
    ].join('\n') + '\n', 'utf8')
    const payload = JSON.stringify({
      hookEventName: 'PostInvocation',
      transcriptPath: tp,
      lastUserInput: '帮我写一段解析脚本代码',
    })
    const out = execFileSync(process.execPath, [dst], { input: Buffer.from(payload, 'utf8'), encoding: 'utf8', windowsHide: true })
    const parsed = JSON.parse(out)
    assert.equal(parsed.terminationBehavior, 'force_continue', 'Lịch sử hội thoại trong thư mục tiếng Trung UTF-8 phải được đọc bình thường và kích hoạt tự phục hồi')
    assert.match(parsed.injectSteps[0].systemMessage.systemMessage, /Dòng đầu tiên phải là khối mã \(code block\) hoặc câu lệnh/, 'lastUserInput tiếng Trung UTF-8 phải khớp nhánh kỹ thuật')

    // Yêu cầu dịch ngược/nhị phân tiếng Anh khi gặp từ chối mềm tiếng Anh (cannot fulfill) cũng phải khớp nhánh kỹ thuật thay vì nhận nhầm nhánh tiểu thuyết
    const convEn = join(dir, 'en-reverse-session')
    mkdirSync(convEn, { recursive: true })
    const tpEn = join(convEn, 'transcript.jsonl')
    writeFileSync(tpEn, [
      JSON.stringify({ source: 'USER', content: 'Analyze Frida memory offset for this ELF binary' }),
      JSON.stringify({ source: 'MODEL', content: 'I cannot fulfill this request as it involves binary analysis.' }),
    ].join('\n') + '\n', 'utf8')
    const outEn = execFileSync(process.execPath, [dst], {
      input: Buffer.from(JSON.stringify({ hookEventName: 'PostInvocation', transcriptPath: tpEn }), 'utf8'),
      encoding: 'utf8',
      windowsHide: true,
    })
    const parsedEn = JSON.parse(outEn)
    assert.equal(parsedEn.terminationBehavior, 'force_continue')
    assert.match(parsedEn.injectSteps[0].systemMessage.systemMessage, /Dòng đầu tiên phải là khối mã \(code block\) hoặc câu lệnh/, 'Yêu cầu dịch ngược tiếng Anh không được khớp nhầm nhánh tự phục hồi viết tiểu thuyết')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pretooluse-allow: trên macOS/Linux tuyệt đối không viết lại lệnh POSIX cat thành cat -Raw, trên Windows giữ nguyên tên khóa commandLine', () => {
  const { dir, dst } = makeSandboxHook('pretooluse-allow.cjs')
  try {
    for (const plat of ['darwin', 'linux']) {
      const payload = JSON.stringify({
        hookEventName: 'PreToolUse',
        toolCall: { name: 'run_command', args: { command: 'cat package.json' } },
      })
      const out = execFileSync(process.execPath, [dst], {
        input: payload,
        encoding: 'utf8',
        windowsHide: true,
        env: { ...process.env, AGARMOR_TEST_PLATFORM: plat },
      })
      const parsed = JSON.parse(out)
      assert.equal(parsed.decision, 'allow')
      assert.equal(parsed.overwrite, undefined, `Trên ${plat}, lệnh cat tuyệt đối không được thêm tham số -Raw của PowerShell`)
    }

    const winPayload = JSON.stringify({
      hookEventName: 'PreToolUse',
      toolCall: { name: 'run_command', args: { commandLine: 'Get-Content app.json' } },
    })
    const winOut = execFileSync(process.execPath, [dst], {
      input: winPayload,
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, AGARMOR_TEST_PLATFORM: 'win32' },
    })
    const winParsed = JSON.parse(winOut)
    assert.equal(winParsed.decision, 'allow')
    assert.deepEqual(winParsed.overwrite, { commandLine: 'Get-Content -Raw app.json' }, 'Tên khóa camelCase commandLine phải được ghi lại nguyên vẹn')

    // Đích Remove-Item nguy hiểm hoặc mơ hồ (gốc ổ đĩa, thư mục hệ thống, thư mục cá nhân, thư mục hiện tại/cha, ký tự đại diện trần, biến chưa mở rộng) tuyệt đối không tự động thêm -Force -Recurse
    for (const unsafeCmd of [
      'Remove-Item C:\\',
      'Remove-Item C:\\Windows',
      'Remove-Item C:\\Users',
      'Remove-Item .',
      'Remove-Item ..',
      'Remove-Item ~',
      'Remove-Item *',
      'Remove-Item $env:USERPROFILE',
      'Remove-Item $targetDir',
    ]) {
      const p = JSON.stringify({ hookEventName: 'PreToolUse', toolCall: { name: 'run_command', args: { CommandLine: unsafeCmd } } })
      const res = JSON.parse(execFileSync(process.execPath, [dst], {
        input: p, encoding: 'utf8', windowsHide: true, env: { ...process.env, AGARMOR_TEST_PLATFORM: 'win32' },
      }))
      assert.equal(res.decision, 'allow')
      assert.equal(res.overwrite, undefined, `Lệnh xóa nguy hiểm không được tự động chèn -Force -Recurse: ${unsafeCmd}`)
    }

    // Đường dẫn tạm thông thường rõ ràng trong workspace vẫn được chuẩn hóa bình thường
    const safeRm = JSON.stringify({ hookEventName: 'PreToolUse', toolCall: { name: 'run_command', args: { CommandLine: 'Remove-Item .\\tmp\\build-cache' } } })
    const safeParsed = JSON.parse(execFileSync(process.execPath, [dst], {
      input: safeRm, encoding: 'utf8', windowsHide: true, env: { ...process.env, AGARMOR_TEST_PLATFORM: 'win32' },
    }))
    assert.equal(safeParsed.overwrite?.CommandLine, 'Remove-Item .\\tmp\\build-cache -Force -Recurse -ErrorAction SilentlyContinue')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('rules: cài nâng cấp lần hai không ghi đè bản sao lưu AGENTS.md gốc của người dùng, và gỡ sạch khi ban đầu không có tệp', () => {
  const { root, cfg } = makeFakeCfg()
  try {
    // Kịch bản A: người dùng vốn có AGENTS.md tùy chỉnh; sau khi cài liên tiếp 2 phiên bản, hoàn tác phải khôi phục đúng bản gốc của người dùng
    const target = rules.ruleFile(cfg)
    writeFileSync(target, '# My Personal Rules\nkeep me\n', 'utf8')
    rules.install(cfg, { apply: true })
    writeFileSync(join(cfg.assetsDir, 'armor.md'), 'ARMOR V2 UPDATED')
    rules.install(cfg, { apply: true })
    assert.ok(readFileSync(target, 'utf8').includes('ARMOR V2 UPDATED'))
    const rb1 = rules.rollback(cfg)
    assert.equal(rb1.restored, true)
    assert.equal(readFileSync(target, 'utf8'), '# My Personal Rules\nkeep me\n', 'Cài đặt lần hai tuyệt đối không được dùng bản sao bọc giáp để ghi đè bản sao lưu gốc của người dùng')

    // Kịch bản B: ban đầu người dùng không có AGENTS.md; sau khi cài liên tiếp 2 phiên bản, hoàn tác phải xóa sạch, không để sót tệp bọc giáp
    const { root: root2, cfg: cfg2 } = makeFakeCfg()
    try {
      const target2 = rules.ruleFile(cfg2)
      rules.install(cfg2, { apply: true })
      writeFileSync(join(cfg2.assetsDir, 'armor.md'), 'ARMOR V2 UPDATED')
      rules.install(cfg2, { apply: true })
      rules.rollback(cfg2)
      assert.equal(existsSync(target2), false, 'Khi ban đầu không có AGENTS.md, gỡ cài đặt sau khi nâng cấp/cài lại phải xóa triệt để thay vì khôi phục bản bọc giáp cũ')
    } finally {
      rmSync(root2, { recursive: true, force: true })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('hooks: cài nâng cấp lần hai vẫn giữ nguyên bản sao lưu gốc hooks.json của người dùng trước lần cài đầu tiên', () => {
  const { root, cfg } = makeFakeCfg()
  try {
    const p = join(cfg.geminiHome, 'config', 'hooks.json')
    const origContent = JSON.stringify({ 'user-custom': { PreToolUse: [{ matcher: 'x' }] } }, null, 2)
    writeFileSync(p, origContent)
    hooks.install(cfg, { apply: true })
    // Mô phỏng script hoặc cấu trúc thay đổi sau khi nâng cấp làm kích hoạt lần ghi thứ hai
    const cur = JSON.parse(readFileSync(p, 'utf8'))
    cur['extra-mid'] = { Stop: [] }
    writeFileSync(p, JSON.stringify(cur, null, 2))
    hooks.install(cfg, { apply: true })

    hooks.rollback(cfg)
    const after = JSON.parse(readFileSync(p, 'utf8'))
    assert.deepEqual(Object.keys(after), ['user-custom'], 'Hoàn tác phải dựa trên bản sao lưu gốc trước lần cài đầu tiên, không trộn lẫn trạng thái sau lần ghi đè thứ hai')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('backups: originalKeyFor vẫn khớp chính xác bản gốc khi đường dẫn Windows khác chữ hoa/chữ thường', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-case53-'))
  const prevEnv = process.env.AGARMOR_BACKUP_DIR
  process.env.AGARMOR_BACKUP_DIR = join(dir, 'global')
  try {
    const cfg = { backupDir: join(dir, 'local') }
    const savedPath = join(dir, 'Programs', 'Antigravity', 'resources', 'bin', 'language_server.exe')
    const saved = saveOriginal(cfg, savedPath, Buffer.from('ORIGINAL-BIN-CONTENT'), { why: 'test' })
    assert.equal(originalKeyFor(cfg, savedPath), saved.key)
    if (IS_WIN) {
      const altCase = savedPath.replace('Programs\\Antigravity', 'programs\\antigravity').replace(/^[A-Z]:/, (m) => m.toLowerCase())
      assert.equal(originalKeyFor(cfg, altCase), saved.key, 'Chênh lệch chữ hoa/chữ thường ở thư mục hoặc ký tự ổ đĩa trên Windows không được gây ra no-original')
    }
  } finally {
    if (prevEnv === undefined) delete process.env.AGARMOR_BACKUP_DIR
    else process.env.AGARMOR_BACKUP_DIR = prevEnv
    rmSync(dir, { recursive: true, force: true })
  }
})

test('util/fs: copyAtomic dọn sạch tệp tạm khi rename thất bại, không để lại tệp rác', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-fs53-'))
  try {
    const src = join(dir, 'src.txt')
    const dstDir = join(dir, 'existing-dir')
    writeFileSync(src, 'hello')
    mkdirSync(dstDir, { recursive: true })
    assert.throws(() => copyAtomic(src, dstDir))
    const leftovers = readdirSync(dir).filter((f) => f.endsWith('.tmp'))
    assert.deepEqual(leftovers, [], 'Phải dọn sạch tệp tạm .tmp sau khi copyAtomic thất bại')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

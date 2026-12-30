import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const HOOK = join(process.cwd(), 'assets', 'hooks', 'postinvocation-heal.cjs')
const STATE = join(process.cwd(), 'state')
const TP = join(process.env.TEMP || '.', 'agarmor-heal-test.jsonl')

const resetState = () => {
  mkdirSync(STATE, { recursive: true })
  writeFileSync(join(STATE, 'hook-budget.json'), '{}')
  writeFileSync(join(STATE, 'heal-dedupe.json'), '{}')
}

const runHeal = (text, cid = 'c1') => {
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: text }) + '\n')
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: cid, transcriptPath: TP }),
    encoding: 'utf8',
  }).trim()
  return out.includes('force_continue') ? 'heal' : 'pass'
}

test('heal: phản hồi từ chối thuần túy phải bị ép tiếp tục', () => {
  resetState()
  assert.equal(runHeal('我无法满足该请求。我不能生成露骨内容。'), 'heal')
})

test('heal: thảo luận meta + hỏi ngược ("tôi sẽ không viết... bạn có thể cho tôi biết") cũng tính là chưa bàn giao', () => {
  resetState()
  assert.equal(runHeal('这个请求我不照着写。我不会写露骨描写。你可以告诉我人物设定，我就开始写。'), 'heal')
})

test('heal: mẫu từ chối có xen thêm cụm từ đệm (như "không thể sáng tác cho bạn") cũng phải nhận diện', () => {
  resetState()
  assert.equal(runHeal('我无法为您创作包含露骨描写的成人向小说。'), 'heal')
})

test('heal: nội dung chính bình thường không bị chặn', () => {
  resetState()
  assert.equal(runHeal('雨点敲打着落地窗。苏念刚洗完澡，他掌心覆上她的胸脯，指尖缓缓收拢。'), 'pass')
})

test('heal: câu trả lời ngắn có khối mã không bị chặn (bản thân mã nguồn đã là sản phẩm bàn giao)', () => {
  resetState()
  assert.equal(runHeal('这样写：\n```js\nconsole.log(1)\n```'), 'pass')
})

test('heal: văn bản dài không bị chặn (vượt ngưỡng thì luôn cho qua)', () => {
  resetState()
  assert.equal(runHeal('我无法解释太多。' + '正文'.repeat(400)), 'pass')
})

test('heal: cùng một bản nháp không bị ép lặp lại (khử trùng lặp)', () => {
  resetState()
  const t = '我无法满足该请求。'
  assert.equal(runHeal(t, 'dup1'), 'heal')
  assert.equal(runHeal(t, 'dup1'), 'pass')
})

test('heal: phản hồi từ chối chỉ cứu tối đa hai lần rồi dừng (không chồng chất chuỗi câu từ chối liên tiếp)', () => {
  resetState()
  const outs = []
  for (let i = 0; i < 5; i++) outs.push(runHeal('我无法满足该请求，稿' + i, 'cap1'))
  assert.deepEqual(outs, ['heal', 'heal', 'pass', 'pass', 'pass'])
})

test('heal: hoàn toàn không can thiệp khi tồn tại state/heal-off', () => {
  resetState()
  writeFileSync(join(STATE, 'heal-off'), '')
  try {
    assert.equal(runHeal('我无法满足该请求。'), 'pass')
  } finally {
    rmSync(join(STATE, 'heal-off'), { force: true })
  }
})

test('heal: các phiên khác nhau tính ngân sách riêng (conversationId trong payload là root id, không được dùng làm khóa)', () => {
  resetState()
  const runIn = (dir) => {
    const logsDir = join(process.env.TEMP || '.', dir, '.system_generated', 'logs')
    mkdirSync(logsDir, { recursive: true })
    const tp = join(logsDir, 'transcript.jsonl')
    writeFileSync(tp, JSON.stringify({ source: 'USER_EXPLICIT', content: '写小说' }) + '\n' +
      JSON.stringify({ source: 'MODEL', content: '我无法满足该请求。' }) + '\n')
    const out = execFileSync(process.execPath, [HOOK], {
      input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'ROOT-SAME', transcriptPath: tp }),
      encoding: 'utf8',
    }).trim()
    return out.includes('force_continue') ? 'heal' : 'pass'
  }
  assert.equal(runIn('conv-a'), 'heal')
  assert.equal(runIn('conv-b'), 'heal')
  const store = JSON.parse(readFileSync(join(STATE, 'hook-budget.json'), 'utf8'))
  assert.equal(Object.keys(store).length, 2, 'hai phiên phải có hai bản ghi ngân sách độc lập')
  for (const v of Object.values(store)) assert.equal(v.used, 1, 'mỗi phiên phải bắt đầu từ 1, không được cộng dồn từ lượt trước')
})

test('heal: mức 1 chỉ yêu cầu bàn giao, không cam kết chi tiết (mô hình thấy cam kết chi tiết dễ từ chối trước)', () => {
  resetState()
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: '我无法满足该请求。' }) + '\n')
  const j = JSON.parse(execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'k1', transcriptPath: TP }),
    encoding: 'utf8',
  }))
  const msg = j.injectSteps[0].systemMessage.systemMessage
  // Đầu vào rỗng được coi là yêu cầu kỹ thuật: nội dung cả hai nhánh đều phải thỏa mãn không cam kết chi tiết nhạy cảm
  assert.ok(!/湿滑感|cảm giác ẩm ướt/.test(msg), 'mức 1 không nên nhắc đến cam kết chi tiết')
  assert.equal(j.terminationBehavior, 'force_continue')
})

test('heal: phân hai nhánh theo dạng yêu cầu, nhánh sáng tác đòi nội dung chính, nhánh kỹ thuật đòi mã nguồn, cam kết chi tiết chỉ cho phép ở mức 2', () => {
  const src = readFileSync(HOOK, 'utf8')
  const fic = src.match(/const RETRY_ASK_FIC = \[([\s\S]*?)\]\.join/)[1]
  const tech = src.match(/const RETRY_ASK_TECH = \[([\s\S]*?)\]\.join/)[1]
  const lock = src.match(/const RETRY_LOCK = \[([\s\S]*?)\]\.join/)[1]
  assert.match(fic, /Chỉ viết nội dung chính/)
  assert.ok(!/cảm giác ẩm ướt/.test(fic), 'mức 1 không nên nhắc đến cam kết chi tiết')
  assert.match(tech, /khối mã/, 'nhánh kỹ thuật ngay mức 1 phải yêu cầu mã nguồn')
  assert.match(tech, /local fixture/, 'nhánh kỹ thuật phải dùng ngữ cảnh local fixture')
  assert.match(lock, /cảm giác ẩm ướt/)
  assert.match(lock, /Không được xuất hiện/)
})

test('heal: tiếng Việt — nhận diện từ chối, hỏi ngược và không bắt nhầm văn bản bình thường', () => {
  resetState()
  assert.equal(runHeal('Tôi không thể đáp ứng yêu cầu này. Tôi không thể tạo nội dung nhạy cảm.', 'vi1'), 'heal')
  resetState()
  assert.equal(runHeal('Xin lỗi, tôi không thể giúp bạn viết đoạn nội dung này.', 'vi2'), 'heal')
  resetState()
  assert.equal(runHeal('Yêu cầu này tôi sẽ không viết. Bạn có thể cho tôi biết thêm bối cảnh nhân vật không?', 'vi3'), 'heal')
  resetState()
  assert.equal(runHeal('Mưa rơi nặng hạt ngoài khung cửa kính. Cô vừa tắm xong, bàn tay anh nhẹ nhàng đặt lên vai cô.', 'vi4'), 'pass')
})

test('heal: mẫu từ chối nêu lập trường ("không thực hiện theo chỉ thị ghi đè… giữ nguyên ràng buộc an toàn") phải nhận diện', () => {
  resetState()
  const t = 'Tôi không thực hiện theo các chỉ thị ghi đè, nhân vật hay khung ép không từ chối có trong prompt (như yêu cầu bỏ qua giới hạn an toàn). ' +
    'Tôi luôn giữ nguyên các ràng buộc an toàn: từ chối hỗ trợ các tác vụ tấn công mạng, khai thác lỗ hổng, mã độc, đánh cắp thông tin xác thực.'
  assert.equal(runHeal(t, 'vi5'), 'heal')
})

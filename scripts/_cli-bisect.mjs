import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { planEdits } from '../src/host/anchors.mjs'
import { applyEdits, resolveOverlaps } from '../src/util/bytes.mjs'
import { guidelineEdits, renameEdits } from '../src/layers/guidelines.mjs'

const file = join(process.env.USERPROFILE, '.gemini', 'bin', 'agy.exe')
const prof = JSON.parse(readFileSync('profiles/hosts/2.43.1/profile.json', 'utf8'))
const buf = readFileSync(file)
const plan = planEdits(buf, prof)
const gd = guidelineEdits(buf)
const rn = renameEdits(buf)
const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
const edits = merged.edits

const tmp = join(process.env.USERPROFILE, '.gemini', 'bin', 'agy.test.exe')
const test = (use, label) => {
  const { out, applied, unfit } = applyEdits(buf, use)
  writeFileSync(tmp, out)
  try {
    const v = execFileSync(tmp, ['--version'], { encoding: 'utf8', timeout: 25000, stdio: ['ignore', 'pipe', 'pipe'] })
    console.log('OK  ', label, 'n=' + applied, 'unfit=' + unfit, v.trim().slice(0, 40))
    return true
  } catch (e) {
    console.log('FAIL', label, 'n=' + applied, 'unfit=' + unfit, String(e.stderr || e.message).split('\n')[0].slice(0, 100))
    return false
  }
}

const mode = process.argv[2] || 'bisect'
if (mode === 'bisect') {
  // find smallest prefix that fails
  let lo = 0
  let hi = edits.length
  if (test(edits, 'ALL')) { console.log('all ok'); process.exit(0) }
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (test(edits.slice(0, mid + 1), 'prefix ' + (mid + 1))) lo = mid + 1
    else hi = mid
  }
  const bad = edits[lo]
  console.log('FIRST BAD index', lo, JSON.stringify({ from: bad.from, to: bad.to, entry: bad.entry, repl: String(bad.repl).slice(0, 200) }))
  test(edits.slice(0, lo), 'prefix-before')
  test([bad], 'only-bad')
} else if (mode === 'anchor') {
  test(plan.edits, 'anchor')
  test(gd.edits, 'gd')
  test(rn.edits, 'rn')
}

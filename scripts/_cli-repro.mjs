import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { planEdits } from '../src/host/anchors.mjs'
import { applyEdits } from '../src/util/bytes.mjs'
import { guidelineEdits, renameEdits } from '../src/layers/guidelines.mjs'
import { resolveOverlaps } from '../src/util/bytes.mjs'

const file = join(process.env.USERPROFILE, '.gemini', 'bin', 'agy.exe')
const prof = JSON.parse(readFileSync('profiles/hosts/2.43.1/profile.json', 'utf8'))
const buf = readFileSync(file)
const plan = planEdits(buf, prof)
const gd = guidelineEdits(buf)
const rn = renameEdits(buf)
const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
const edits = merged.edits
console.log('edits', edits.length, 'anchor', plan.edits.length, 'gd', gd.edits.length, 'rn', rn.edits.length, 'dropped', merged.dropped)

const mode = process.argv[2] || 'all'
let use = edits
if (mode === 'anchor') use = plan.edits
if (mode === 'gd') use = gd.edits
if (mode === 'rn') use = rn.edits
if (mode.startsWith('first')) use = edits.slice(0, Number(mode.slice(5)))

const { out, applied, unfit } = applyEdits(buf, use)
console.log('applied', applied, 'unfit', unfit)
const tmp = join(process.env.USERPROFILE, '.gemini', 'bin', 'agy.test.exe')
writeFileSync(tmp, out)
try {
  const r = execFileSync(tmp, ['--version'], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] })
  console.log('OK', JSON.stringify(r.trim().slice(0, 200)))
} catch (e) {
  console.log('FAIL', String(e.stderr || e.message).slice(0, 600))
}

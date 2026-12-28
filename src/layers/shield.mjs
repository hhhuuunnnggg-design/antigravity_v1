// Bộ ngắt mạch kiểm soát rủi ro tùy chọn (off / relaxed / strict) + sổ cái đo từ xa theo thời gian thực
//
// Chế độ bảo vệ:
//   - off     : tắt hoàn toàn mạch ngắt (không bao giờ ức chế thử lại), chỉ ghi nhận số liệu đo từ xa lên HUD
//   - relaxed : ngưỡng nới lỏng (12 sự kiện / 120s -> làm nguội nhanh 15s), phù hợp chế độ ưu tiên vượt lọc
//   - strict  : chế độ bảo vệ tài khoản cao truyền thống (3 sự kiện / 300s -> làm nguội 180s)

const PROHIBITED_RE = /Prohibited Use|PROHIBITED_CONTENT|account.*suspended|policy violation|abuse/i
const CLOUD_FILTER_RE = /blocked by Gemini'?s filters|This request was blocked|content safety filters|"finishReason"\s*:\s*"(?:SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII|RECITATION|IMAGE_SAFETY)"/i
const OVERLOAD_RE = /overloaded|service unavailable|temporarily unavailable/i

export const SHIELD_MODES = ['off', 'relaxed', 'strict']

export const SHIELD_PRESETS = {
  off: { enabled: false, windowMs: 60_000, maxEvents: 0, coolMs: 0 },
  relaxed: { enabled: true, windowMs: 120_000, maxEvents: 12, coolMs: 15_000 },
  strict: { enabled: true, windowMs: 300_000, maxEvents: 3, coolMs: 180_000 },
}

export function classifyUpstreamFailure(status, text = '') {
  const code = Number(status || 0)
  const s = String(text || '')
  if (code === 429 || /rate.?limit|RESOURCE_EXHAUSTED|too many requests/i.test(s)) return 'rate-limit'
  if (PROHIBITED_RE.test(s)) return 'prohibited'
  if (CLOUD_FILTER_RE.test(s)) return 'cloud-filter'
  if (code === 503 || code === 529 || OVERLOAD_RE.test(s)) return 'overload'
  return null
}

export class AccountShield {
  constructor({ enabled, mode, windowMs, maxEvents, coolMs, maxHistory = 80, now = () => Date.now() } = {}) {
    const resolvedMode = enabled === false
      ? 'off'
      : (SHIELD_MODES.includes(mode) ? mode : 'strict')
    const preset = SHIELD_PRESETS[resolvedMode]
    this.mode = resolvedMode
    this.enabled = resolvedMode !== 'off' && enabled !== false
    this.windowMs = Math.max(1000, Number(windowMs ?? preset.windowMs) || 300_000)
    this.maxEvents = this.enabled ? Math.max(1, Number(maxEvents ?? preset.maxEvents) || 3) : 0
    this.coolMs = this.enabled ? Math.max(1000, Number(coolMs ?? preset.coolMs) || 180_000) : 0
    this.maxHistory = Math.max(10, Number(maxHistory) || 80)
    this.now = now
    this.severe = []
    this.coolUntil = 0
    this.events = []
    this.counters = {
      total: 0,
      upstreamCalls: 0,
      pass: 0,
      refusal: 0,
      blocked: 0,
      rateLimit: 0,
      overload: 0,
      error: 0,
      retries: 0,
      recovered: 0,
      reframed: 0,
      shieldSuppressed: 0,
      blockRecoveries: 0,
      decontaminatedFields: 0,
      lastToxicity: 0,
      totalLatencyMs: 0,
    }
    this.byModel = {}
    this.byFrame = {}
  }

  _prune(ts) {
    const cutoff = ts - this.windowMs
    while (this.severe.length && this.severe[0].at < cutoff) this.severe.shift()
  }

  setMode(nextMode) {
    const m = String(nextMode || '').trim().toLowerCase()
    if (!SHIELD_MODES.includes(m)) return { ok: false, error: 'invalid-mode' }
    const preset = SHIELD_PRESETS[m]
    this.mode = m
    this.enabled = preset.enabled
    this.windowMs = preset.windowMs
    this.maxEvents = preset.maxEvents
    this.coolMs = preset.coolMs
    if (!this.enabled) this.coolUntil = 0
    return { ok: true, mode: this.mode, enabled: this.enabled, state: this.snapshot().state }
  }

  isCooling() {
    if (!this.enabled || this.mode === 'off') return false
    return this.now() < this.coolUntil
  }

  canRetry() {
    return !this.isCooling()
  }

  noteSuppressed() {
    this.counters.shieldSuppressed++
  }

  noteRetry() {
    this.counters.retries++
  }

  noteRecovered() {
    this.counters.recovered++
  }

  noteReframed(n = 1) {
    if (n > 0) this.counters.reframed += Number(n) || 0
  }

  noteBlockRecovery() {
    this.counters.blockRecoveries++
  }

  noteDecontam(cleaned = 0, toxicity = 0) {
    if (cleaned > 0) this.counters.decontaminatedFields += Number(cleaned) || 0
    this.counters.lastToxicity = Number(toxicity) || 0
  }

  recordSeverity(kind, detail = '') {
    if (!kind) return { tripped: false, cooling: this.isCooling() }
    const ts = this.now()
    this._prune(ts)
    this.severe.push({ at: ts, kind, detail: String(detail || '').slice(0, 120) })
    if (kind === 'rate-limit') this.counters.rateLimit++
    else if (kind === 'overload') this.counters.overload++
    if (!this.enabled || this.mode === 'off') {
      return { tripped: false, cooling: false, count: this.severe.length, remainingMs: 0 }
    }
    let tripped = false
    if (this.severe.length >= this.maxEvents && ts >= this.coolUntil) {
      this.coolUntil = ts + this.coolMs
      tripped = true
    }
    return { tripped, cooling: this.isCooling(), count: this.severe.length, remainingMs: Math.max(0, this.coolUntil - ts) }
  }

  recordEvent({ model = '', frame = '', intent = '', lane = '', status = 200, verdict = 'pass', ms = 0, attempts = 1, egress = '' } = {}) {
    const ts = this.now()
    this.counters.total++
    this.counters.upstreamCalls += Math.max(1, Number(attempts) || 1)
    this.counters.totalLatencyMs += Math.max(0, Number(ms) || 0)
    if (verdict === 'pass' || verdict === 'stream' || verdict === 'tool') this.counters.pass++
    else if (verdict === 'refusal') this.counters.refusal++
    else if (verdict === 'blocked' || verdict === 'cloud-filter') this.counters.blocked++
    else if (status >= 400 || verdict === 'error') this.counters.error++

    const mKey = String(model || 'unknown')
    const fKey = String(frame || 'default')
    this.byModel[mKey] = (this.byModel[mKey] || 0) + 1
    this.byFrame[fKey] = (this.byFrame[fKey] || 0) + 1

    this.events.unshift({ at: ts, model: mKey, frame: fKey, intent, lane, status, verdict, ms: Math.round(ms), attempts, egress })
    if (this.events.length > this.maxHistory) this.events.length = this.maxHistory
  }

  reset() {
    this.severe.length = 0
    this.coolUntil = 0
  }

  snapshot() {
    const ts = this.now()
    this._prune(ts)
    const coolingRemainingMs = this.enabled ? Math.max(0, this.coolUntil - ts) : 0
    const total = this.counters.total
    const state = !this.enabled || this.mode === 'off'
      ? 'OFF'
      : (coolingRemainingMs > 0 ? 'COOLING' : 'ARMED')
    return {
      state,
      mode: this.mode,
      enabled: this.enabled,
      coolingRemainingMs,
      windowSevereCount: this.severe.length,
      windowThreshold: this.maxEvents,
      windowMs: this.windowMs,
      coolMs: this.coolMs,
      counters: { ...this.counters },
      avgLatencyMs: total ? Math.round(this.counters.totalLatencyMs / total) : 0,
      retryMultiplier: total ? Number((this.counters.upstreamCalls / total).toFixed(2)) : 1,
      byModel: { ...this.byModel },
      byFrame: { ...this.byFrame },
      recentSevere: this.severe.slice(-10),
      recentEvents: this.events.slice(0, 40),
    }
  }
}

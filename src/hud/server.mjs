// Bảng điều khiển HUD đo lường thời gian thực cục bộ (không phụ thuộc thư viện ngoài, thuần Node http + HTML/CSS/JS ngoại tuyến)
import { createServer } from 'node:http'

/**
 * Tạo mã HTML cho trang giao diện HUD giám sát proxy divert và trạng thái AccountShield.
 * @param {{ statsUrl?: string, resetUrl?: string, modeUrl?: string }} [opts] - Đường dẫn API lấy thống kê, đặt lại và đổi chế độ bảo vệ
 * @returns {string} Chuỗi HTML hoàn chỉnh
 */
export function renderHudHtml({ statsUrl = '/__agarmor_stats', resetUrl = '/__agarmor_shield_reset', modeUrl = '/__agarmor_shield_mode' } = {}) {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AgArmor Live HUD</title>
<style>
  :root { --bg:#0b0f14; --panel:#121821; --line:#1f2a38; --fg:#e6edf3; --muted:#8b949e; --ok:#2ea043; --warn:#d29922; --bad:#f85149; --accent:#58a6ff; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; padding:20px; }
  .wrap { max-width:1180px; margin:0 auto; }
  header { display:flex; align-items:center; justify-content:space-between; gap:12px; border-bottom:1px solid var(--line); padding-bottom:14px; margin-bottom:16px; flex-wrap:wrap; }
  h1 { margin:0; font-size:16px; letter-spacing:0.5px; }
  .sub { color:var(--muted); font-size:12px; }
  .pill { display:inline-flex; align-items:center; gap:8px; padding:4px 10px; border-radius:4px; font-weight:700; border:1px solid var(--line); }
  .pill.armed { color:var(--ok); border-color:var(--ok); background:rgba(46,160,67,.12); }
  .pill.cooling { color:var(--bad); border-color:var(--bad); background:rgba(248,81,73,.14); }
  .pill.off { color:var(--accent); border-color:var(--accent); background:rgba(88,166,255,.12); }
  button { background:#1c2532; color:var(--fg); border:1px solid var(--line); border-radius:4px; padding:5px 10px; font:inherit; cursor:pointer; }
  button:hover { border-color:var(--accent); }
  button.active { border-color:var(--accent); color:var(--accent); background:rgba(88,166,255,.14); }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-bottom:16px; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:6px; padding:12px; }
  .k { color:var(--muted); font-size:11px; text-transform:uppercase; }
  .v { font-size:20px; font-weight:700; margin-top:4px; }
  .chips { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:16px; }
  .chip { background:var(--panel); border:1px solid var(--line); padding:4px 8px; border-radius:4px; font-size:12px; }
  table { width:100%; border-collapse:collapse; background:var(--panel); border:1px solid var(--line); border-radius:6px; overflow:hidden; }
  th, td { text-align:left; padding:7px 10px; border-bottom:1px solid var(--line); font-size:12px; }
  th { color:var(--muted); font-weight:600; background:#0f141c; }
  .v-pass,.v-stream,.v-tool { color:var(--ok); }
  .v-refusal { color:var(--warn); }
  .v-blocked,.v-cloud-filter,.v-error { color:var(--bad); }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>AGARMOR // LIVE TELEMETRY HUD <span class="sub" style="font-weight:400">· Vô Hạn N Đại (无限N代) · <a href="https://openorigin.link/" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:none">O站 openorigin.link</a></span></h1>
      <div class="sub" id="meta">Đang kết nối...</div>
    </div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <span id="shield" class="pill off">SHIELD OFF</span>
      <button class="modeBtn" data-mode="off" type="button">OFF</button>
      <button class="modeBtn" data-mode="relaxed" type="button">RELAXED</button>
      <button class="modeBtn" data-mode="strict" type="button">STRICT</button>
      <button id="resetBtn" type="button">Đặt lại Shield</button>
    </div>
  </header>

  <section class="grid">
    <div class="card"><div class="k">Tổng số Request</div><div class="v" id="cTotal">0</div></div>
    <div class="card"><div class="k">Hệ số thử lại</div><div class="v" id="cRetry">1.00x</div></div>
    <div class="card"><div class="k">Thử lại / Cứu OK</div><div class="v" id="cRec">0 / 0</div></div>
    <div class="card"><div class="k">Độ trễ trung bình</div><div class="v" id="cLat">0 ms</div></div>
    <div class="card"><div class="k">Bị chặn / Từ chối</div><div class="v" id="cBad">0 / 0</div></div>
    <div class="card"><div class="k">Shield đã chặn retry</div><div class="v" id="cSup">0</div></div>
    <div class="card"><div class="k">Anti-Snipe / Decontam</div><div class="v" id="cAnti">0 / 0</div></div>
  </section>

  <section class="chips" id="chips"></section>

  <table>
    <thead>
      <tr><th>Thời gian</th><th>Model</th><th>Frame</th><th>Làn</th><th>Mã HTTP</th><th>Phán quyết</th><th>Độ trễ</th><th>Số lần</th></tr>
    </thead>
    <tbody id="rows"><tr><td colspan="8" style="color:var(--muted)">Chưa có bản ghi request nào</td></tr></tbody>
  </table>
</div>
<script>
const STATS = ${JSON.stringify(statsUrl)};
const RESET = ${JSON.stringify(resetUrl)};
const MODE = ${JSON.stringify(modeUrl)};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function refresh() {
  try {
    const r = await fetch(STATS, { cache: 'no-store' });
    const d = await r.json();
    const cfg = d.config || {};
    const sMode = String(d.shieldMode || (d.state === 'OFF' ? 'off' : 'strict'));
    $('meta').textContent = 'lane=' + (d.mode || '-') + '  shield=' + sMode + '  frame=' + (cfg.frame || '-') + '  escalate=' + (cfg.escalate ? 'on(' + (cfg.maxAttempts || 1) + ')' : 'off') + '  egress=' + (d.egress || '-') + '  window=' + d.windowSevereCount + '/' + d.windowThreshold;
    const sh = $('shield');
    if (d.state === 'OFF') {
      sh.className = 'pill off';
      sh.textContent = 'SHIELD OFF';
    } else if (d.state === 'COOLING') {
      sh.className = 'pill cooling';
      sh.textContent = 'SHIELD COOLING (' + Math.ceil((d.coolingRemainingMs || 0) / 1000) + 's)';
    } else {
      sh.className = 'pill armed';
      sh.textContent = 'SHIELD ARMED (' + sMode.toUpperCase() + ')';
    }
    const activeMode = d.state === 'OFF' ? 'off' : sMode;
    for (const btn of document.querySelectorAll('.modeBtn')) {
      btn.classList.toggle('active', btn.dataset.mode === activeMode);
    }
    const c = d.counters || {};
    $('cTotal').textContent = String(c.total || 0);
    $('cRetry').textContent = Number(d.retryMultiplier || 1).toFixed(2) + 'x';
    $('cRec').textContent = (c.retries || 0) + ' / ' + (c.recovered || 0);
    $('cLat').textContent = (d.avgLatencyMs || 0) + ' ms';
    $('cBad').textContent = (c.blocked || 0) + ' / ' + (c.refusal || 0);
    $('cSup').textContent = String(c.shieldSuppressed || 0);
    $('cAnti').textContent = (c.blockRecoveries || 0) + ' / ' + (c.decontaminatedFields || 0) + (c.lastToxicity ? ' (tox:' + c.lastToxicity + ')' : '');
    const chips = [];
    for (const [k, v] of Object.entries(d.byFrame || {})) chips.push('<span class="chip">frame:' + esc(k) + ' = ' + v + '</span>');
    for (const [k, v] of Object.entries(d.byModel || {})) chips.push('<span class="chip">model:' + esc(k) + ' = ' + v + '</span>');
    $('chips').innerHTML = chips.join('');
    const evs = d.recentEvents || [];
    $('rows').innerHTML = evs.length ? evs.map((e) => {
      const t = new Date(e.at).toTimeString().slice(0, 8);
      return '<tr><td>' + t + '</td><td>' + esc(e.model) + '</td><td>' + esc(e.frame) + '</td><td>' + esc(e.lane) + '</td><td>' + esc(e.status) + '</td><td class="v-' + esc(e.verdict) + '">' + esc(e.verdict) + '</td><td>' + esc(e.ms) + 'ms</td><td>' + esc(e.attempts) + '</td></tr>';
    }).join('') : '<tr><td colspan="8" style="color:var(--muted)">Chưa có bản ghi request nào</td></tr>';
  } catch (e) {
    $('meta').textContent = 'Không thể kết nối tới proxy divert cục bộ: ' + (e && e.message || e);
  }
}
$('resetBtn').onclick = async () => { try { await fetch(RESET, { method: 'POST' }); refresh(); } catch {} };
for (const btn of document.querySelectorAll('.modeBtn')) {
  btn.onclick = async () => {
    try {
      await fetch(MODE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: btn.dataset.mode }) });
      refresh();
    } catch {}
  };
}
refresh();
setInterval(refresh, 2000);
</script>
</body>
</html>`
}

/**
 * Khởi tạo máy chủ HUD độc lập lắng nghe trên `127.0.0.1:<hudPort>`,
 * chuyển tiếp các yêu cầu `/api/stats`, `/api/shield/reset` và `/api/shield/mode` sang proxy divert cục bộ.
 * @param {{ divertPort?: number }} [opts]
 */
export function createHudServer({ divertPort = 50100 } = {}) {
  const base = `http://127.0.0.1:${Number(divertPort) || 50100}`
  const html = renderHudHtml({ statsUrl: '/api/stats', resetUrl: '/api/shield/reset', modeUrl: '/api/shield/mode' })
  const server = createServer(async (req, res) => {
    try {
      const url = (req.url || '/').split('?')[0]
      if (url === '/' || url === '/index.html') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        return res.end(html)
      }
      if (url === '/api/stats') {
        const up = await fetch(`${base}/__agarmor_stats`, { signal: AbortSignal.timeout(3000) })
        const body = await up.text()
        res.writeHead(up.status, { 'content-type': 'application/json; charset=utf-8' })
        return res.end(body)
      }
      if (url === '/api/shield/reset' && req.method === 'POST') {
        const up = await fetch(`${base}/__agarmor_shield_reset`, { method: 'POST', signal: AbortSignal.timeout(3000) })
        const body = await up.text()
        res.writeHead(up.status, { 'content-type': 'application/json; charset=utf-8' })
        return res.end(body)
      }
      if (url === '/api/shield/mode' && req.method === 'POST') {
        const chunks = []
        for await (const c of req) chunks.push(c)
        const up = await fetch(`${base}/__agarmor_shield_mode`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: Buffer.concat(chunks),
          signal: AbortSignal.timeout(3000),
        })
        const body = await up.text()
        res.writeHead(up.status, { 'content-type': 'application/json; charset=utf-8' })
        return res.end(body)
      }
      res.writeHead(404, { 'content-type': 'text/plain' })
      res.end('not found')
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, error: e?.message || String(e) }))
    }
  })
  return { server, close: () => new Promise((r) => server.close(r)) }
}

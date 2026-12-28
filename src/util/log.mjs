// Bộ ghi log dùng dấu thời gian cục bộ (dễ đối chiếu trực tiếp khi xử lý sự cố).
// Mức log được điều khiển qua biến môi trường AGARMOR_LOG (mặc định: info).
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 }
const cur = () => LEVELS[String(process.env.AGARMOR_LOG || 'info').toLowerCase()] ?? LEVELS.info

/** Tạo chuỗi thời gian cục bộ dạng YYYY-MM-DD HH:mm:ss */
function stamp() {
  const d = new Date()
  const p = (n, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/** Dấu thời gian cục bộ dùng cho các tệp log ghi ra đĩa */
export const localStamp = stamp

const emit = (level, args) => {
  if (LEVELS[level] < cur()) return
  const line = `${stamp()} ${level.toUpperCase().padEnd(5)} ${args.join(' ')}`
  if (level === 'error' || level === 'warn') console.error(line)
  else console.log(line)
}

/** Giao diện ghi log chuẩn hóa theo cấp độ */
export const log = {
  debug: (...a) => emit('debug', a),
  info: (...a) => emit('info', a),
  warn: (...a) => emit('warn', a),
  error: (...a) => emit('error', a),
  ok: (...a) => emit('info', ['OK   ', ...a]),
  raw: (...a) => console.log(...a),
}

/** Danh sách cảnh báo đỏ thu thập được (do module report quyết định cách hiển thị) */
export const reds = []
export const red = (code, detail = '') => { reds.push({ code, detail }); return reds }

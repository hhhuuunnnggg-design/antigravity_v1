// Quản lý dấu phiên (stamp): lưu phiên bản, mã băm từng lớp và thời điểm áp dụng vào `state/stamp/applied.json`.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJson } from '../util/fs.mjs'

const stampPath = (cfg) => join(cfg.stateDir, 'stamp', 'applied.json')

/** Đọc dấu phiên hiện tại từ đĩa */
export function readStamp(cfg) {
  return readJson(stampPath(cfg), null)
}

/** Ghi cập nhật dấu phiên và lưu tối đa 50 mốc lịch sử gần nhất */
export function writeStamp(cfg, data) {
  const prev = readStamp(cfg) || { history: [] }
  const stamp = {
    ...prev,
    cleared: false,
    ...data,
    at: new Date().toISOString(),
    history: [...(prev.history || []).slice(-49), { at: new Date().toISOString(), layers: Object.keys(data.layers || {}) }],
  }
  writeJson(stampPath(cfg), stamp)
  return stamp
}

/** Xóa dấu phiên khi gỡ cài đặt hoặc hoàn tác */
export function clearStamp(cfg) {
  writeJson(stampPath(cfg), { cleared: true, layers: {}, at: new Date().toISOString() })
}

/** Tạo bản ghi trạng thái cho một lớp cụ thể trong dấu phiên */
export function layerRecord(cfg, layer, hash, extra = {}) {
  const s = readStamp(cfg) || { layers: {} }
  s.layers = { ...(s.layers || {}), [layer]: { hash, at: new Date().toISOString(), ...extra } }
  return s
}

/** Kiểm tra một lớp đã được ghi nhận trong dấu phiên hay chưa */
export const stampHas = (cfg, layer) => Boolean((readStamp(cfg)?.layers || {})[layer])

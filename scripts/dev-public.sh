#!/usr/bin/env bash
# Start server + kiosk (and optional admin), then print ngrok public URL.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export KIOSK_PORT="${KIOSK_PORT:-5173}"
export ADMIN_PORT="${ADMIN_PORT:-5174}"
export API_PORT="${API_PORT:-8787}"
export OCR_PORT="${OCR_PORT:-8788}"

cleanup() {
  # Kill children started by this script.
  jobs -p | xargs -r kill 2>/dev/null || true
}
trap cleanup EXIT INT TERM

wait_http() {
  local label="$1"
  local url="$2"
  local needle="${3:-}"
  echo "[dev:public] 等待 ${label} 就緒 (${url})…"
  for _ in $(seq 1 60); do
    local body
    body="$(curl -sf "$url" 2>/dev/null || true)"
    if [[ -n "$body" ]]; then
      if [[ -z "$needle" ]] || [[ "$body" == *"$needle"* ]]; then
        return 0
      fi
    fi
    sleep 0.5
  done
  echo "[dev:public] 警告: ${label} 未在時限內就緒"
  return 1
}

echo "[dev:public] 啟動 OCR sidecar (${OCR_PORT})…"
npm run dev:ocr &
echo "[dev:public] 啟動 API server (${API_PORT})…"
PORT="${API_PORT}" npm run dev:server &
echo "[dev:public] 啟動 Kiosk (${KIOSK_PORT}) → http://127.0.0.1:${KIOSK_PORT}"
npm run dev:kiosk &

if [[ "${WITH_ADMIN:-0}" == "1" ]]; then
  # Fail early if 5174 is already a kiosk (common after double dev:kiosk).
  existing="$(curl -sf "http://127.0.0.1:${ADMIN_PORT}/" 2>/dev/null || true)"
  if [[ "$existing" == *"Self Check-in Kiosk"* ]] && [[ "$existing" != *"Kiosk Admin"* ]]; then
    echo "[dev:public] 錯誤: 埠 ${ADMIN_PORT} 已被 Kiosk 佔用，無法啟動 Admin。"
    echo "[dev:public] 請先關掉多餘的 vite/kiosk 行程，再執行 npm run dev:public:admin"
    exit 1
  fi
  echo "[dev:public] 啟動 Admin (${ADMIN_PORT}) → http://127.0.0.1:${ADMIN_PORT}"
  npm run dev:admin &
else
  echo "[dev:public] Admin 未啟動（需要時: npm run dev:public:admin）"
fi

wait_http "OCR" "http://127.0.0.1:${OCR_PORT}/ready" '"ready":true' || true
wait_http "Kiosk" "http://127.0.0.1:${KIOSK_PORT}/" "Self Check-in Kiosk" || true

if [[ "${WITH_ADMIN:-0}" == "1" ]]; then
  if ! wait_http "Admin" "http://127.0.0.1:${ADMIN_PORT}/" "Kiosk Admin"; then
    echo "[dev:public] 警告: Admin 標題未出現，埠可能被佔用或啟動失敗。"
  else
    echo "[dev:public] Admin 就緒 → http://127.0.0.1:${ADMIN_PORT}"
  fi
fi

# Print public URL (retry-friendly). Do not exit the whole stack if ngrok fails.
if ! node "$ROOT/scripts/show-public-url.mjs"; then
  echo "[dev:public] 警告: 無法取得 ngrok 網址，本機服務仍繼續運行。"
  echo "[dev:public] 稍後可執行: npm run public-url"
fi

echo "[dev:public] 服務運行中（Ctrl+C 結束）…"
# Keep script alive with children; disable EXIT cleanup while waiting.
trap - EXIT
wait

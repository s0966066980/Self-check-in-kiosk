#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OCR_VENV="${PROJECT_ROOT}/ocr-service/.venv"
OCR_RUNTIME="${1:-gpu}"

python3 -m venv "${OCR_VENV}"
"${OCR_VENV}/bin/pip" install --upgrade pip
"${OCR_VENV}/bin/pip" uninstall -y paddlepaddle paddlepaddle-gpu >/dev/null 2>&1 || true

if [[ "${OCR_RUNTIME}" == "gpu" ]]; then
  OCR_CUDA_VERSION="${OCR_CUDA_VERSION:-cu126}"
  case "${OCR_CUDA_VERSION}" in
    cu118|cu126|cu129|cu130) ;;
    *)
      echo "不支援的 OCR_CUDA_VERSION: ${OCR_CUDA_VERSION}" >&2
      echo "可用值: cu118、cu126、cu129、cu130" >&2
      exit 1
      ;;
  esac

  "${OCR_VENV}/bin/pip" install -e "${PROJECT_ROOT}/ocr-service[ocr,test]"
  "${OCR_VENV}/bin/pip" install \
    "paddlepaddle-gpu==3.3.0" \
    -i "https://www.paddlepaddle.org.cn/packages/stable/${OCR_CUDA_VERSION}/"

  "${OCR_VENV}/bin/python" - <<'PY'
import paddle

if not paddle.device.is_compiled_with_cuda():
    raise SystemExit("PaddlePaddle GPU 安裝失敗：目前 runtime 不支援 CUDA")
if paddle.device.cuda.device_count() < 1:
    raise SystemExit("找不到可用的 NVIDIA GPU")
paddle.device.set_device("gpu:0")
print(f"GPU OCR 已就緒：{paddle.device.cuda.get_device_name(0)}")
PY
  echo "OCR GPU 環境已安裝。首次執行 npm run dev:ocr 會下載並 warm-up 固定模型。"
elif [[ "${OCR_RUNTIME}" == "cpu" ]]; then
  "${OCR_VENV}/bin/pip" install -e "${PROJECT_ROOT}/ocr-service[paddle,test]"
  echo "OCR CPU 環境已安裝。"
else
  echo "用法: npm run setup:ocr -- [gpu|cpu]" >&2
  exit 1
fi

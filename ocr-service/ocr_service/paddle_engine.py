from __future__ import annotations

import io
import hashlib
import json
import os
import re
from importlib.metadata import version
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from .recognition import DocumentRecognition, OcrLine, PillowQualityInspector


def _configured_device() -> str:
    device = os.getenv("OCR_DEVICE", "gpu:0").strip().lower()
    if device == "cpu" or re.fullmatch(r"gpu:\d+", device):
        return device
    raise ValueError("OCR_DEVICE must be 'cpu' or a GPU device such as 'gpu:0'")


def _ensure_device_available(device: str) -> None:
    if device == "cpu":
        return

    import paddle

    if not paddle.device.is_compiled_with_cuda():
        raise RuntimeError(
            "GPU OCR requested, but the installed PaddlePaddle runtime has no CUDA support"
        )

    device_index = int(device.split(":", 1)[1])
    device_count = paddle.device.cuda.device_count()
    if device_index >= device_count:
        raise RuntimeError(
            f"GPU OCR requested {device}, but only {device_count} CUDA device(s) are available"
        )


def _checksum_model_cache(cache_home: Path, model_names: tuple[str, ...]) -> str:
    digest = hashlib.sha256()
    files = sorted(
        path
        for model_name in model_names
        for path in (cache_home / "official_models" / model_name).rglob("*")
        if path.is_file()
    )
    if not files:
        raise RuntimeError("No model files found for checksum")
    for path in files:
        relative = path.relative_to(cache_home).as_posix().encode("utf-8")
        digest.update(len(relative).to_bytes(4, "big"))
        digest.update(relative)
        with path.open("rb") as source:
            while chunk := source.read(1024 * 1024):
                digest.update(chunk)
    return f"sha256:{digest.hexdigest()}"


class PaddleOcrEngine:
    """Adapter that normalizes PaddleOCR 3.x results into OCR lines."""

    def __init__(self) -> None:
        default_cache_home = Path(__file__).resolve().parents[1] / ".model-cache"
        os.environ.setdefault(
            "PADDLE_PDX_CACHE_HOME",
            str(default_cache_home),
        )
        cache_home = Path(os.environ["PADDLE_PDX_CACHE_HOME"])
        from paddleocr import PaddleOCR

        device = _configured_device()
        _ensure_device_available(device)
        self.device = device
        profile = os.getenv("OCR_MODEL_PROFILE", "PP-OCRv6_medium")
        allowed_profiles = {
            "PP-OCRv6_tiny",
            "PP-OCRv6_small",
            "PP-OCRv6_medium",
        }
        if profile not in allowed_profiles:
            raise ValueError("OCR_MODEL_PROFILE is not an approved profile")
        self._pipeline = PaddleOCR(
            device=device,
            text_detection_model_name=f"{profile}_det",
            text_recognition_model_name=f"{profile}_rec",
            enable_mkldnn=os.getenv("OCR_ENABLE_MKLDNN", "false").lower()
            in {"1", "true", "yes"},
            cpu_threads=int(os.getenv("OCR_CPU_THREADS", "4")),
            use_doc_orientation_classify=True,
            use_doc_unwarping=True,
            use_textline_orientation=True,
        )
        self.name = profile
        self.model_checksum = os.getenv("OCR_MODEL_CHECKSUM") or _checksum_model_cache(
            cache_home,
            (
                "PP-LCNet_x1_0_doc_ori",
                "UVDoc",
                "PP-LCNet_x1_0_textline_ori",
                f"{profile}_det",
                f"{profile}_rec",
            ),
        )
        self.version = version("paddleocr")

    def warm_up(self) -> None:
        sample = np.full((64, 256, 3), 255, dtype=np.uint8)
        list(self._pipeline.predict(input=sample))

    @staticmethod
    def _result_mapping(result: Any) -> dict[str, Any]:
        if isinstance(result, dict):
            data = result
        else:
            data = getattr(result, "json", None)
            if callable(data):
                data = data()
            if isinstance(data, str):
                data = json.loads(data)
            if not isinstance(data, dict):
                data = getattr(result, "res", None)
        if not isinstance(data, dict):
            raise RuntimeError("PaddleOCR returned an unsupported result shape")
        nested = data.get("res")
        return nested if isinstance(nested, dict) else data

    def recognize(self, image_bytes: bytes) -> list[OcrLine]:
        with Image.open(io.BytesIO(image_bytes)) as source:
            image = np.asarray(source.convert("RGB"))

        predictions = self._pipeline.predict(input=image)
        lines: list[OcrLine] = []
        for prediction in predictions:
            data = self._result_mapping(prediction)
            texts = list(data.get("rec_texts") or ())
            scores = list(data.get("rec_scores") or ())
            polygons = list(data.get("rec_polys") or data.get("rec_boxes") or ())
            for index, text in enumerate(texts):
                if not isinstance(text, str) or not text.strip():
                    continue
                score = float(scores[index]) if index < len(scores) else 0.0
                polygon = polygons[index] if index < len(polygons) else ()
                box = tuple(
                    (float(point[0]), float(point[1]))
                    for point in polygon
                    if len(point) >= 2
                )
                lines.append(OcrLine(text=text.strip(), confidence=score, box=box))
        return lines


def build_default_recognizer() -> DocumentRecognition:
    engine = PaddleOcrEngine()
    engine.warm_up()
    return DocumentRecognition(
        engine=engine,
        quality_inspector=PillowQualityInspector(),
    )

from pathlib import Path

import pytest

from ocr_service.paddle_engine import _checksum_model_cache, _configured_device


def test_gpu_zero_is_the_default_ocr_device(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OCR_DEVICE", raising=False)

    assert _configured_device() == "gpu:0"


def test_cpu_remains_an_explicit_development_override(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OCR_DEVICE", "cpu")

    assert _configured_device() == "cpu"


def test_invalid_ocr_device_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OCR_DEVICE", "auto")

    with pytest.raises(ValueError, match="OCR_DEVICE"):
        _configured_device()


def test_model_cache_checksum_is_stable_and_content_addressed(tmp_path: Path) -> None:
    models = tmp_path / "official_models"
    first = models / "model-a"
    second = models / "model-b"
    first.mkdir(parents=True)
    second.mkdir(parents=True)
    (first / "inference.pdiparams").write_bytes(b"weights-a")
    (first / "config.json").write_text("{}", encoding="utf-8")
    (second / "inference.pdiparams").write_bytes(b"weights-b")

    checksum = _checksum_model_cache(tmp_path, ("model-a", "model-b"))

    assert checksum.startswith("sha256:")
    assert checksum == _checksum_model_cache(tmp_path, ("model-a", "model-b"))
    (second / "inference.pdiparams").write_bytes(b"changed")
    assert checksum != _checksum_model_cache(tmp_path, ("model-a", "model-b"))

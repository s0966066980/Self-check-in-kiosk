from __future__ import annotations

import asyncio

from fastapi.testclient import TestClient

from ocr_service.app import OcrBusyError, OcrCapacityLimiter, create_app
from ocr_service.recognition import DocumentRecognition, OcrLine, QualityReport


PNG_BYTES = b"\x89PNG\r\n\x1a\ntest-image"


class MrzEngine:
    name = "PP-OCRv6-test"
    version = "3.7.0-test"
    device = "cpu"
    model_checksum = "sha256:test"

    def recognize(self, _image_bytes: bytes) -> list[OcrLine]:
        return [
            OcrLine("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("L898902C36UTO7408122F3001019ZE184226B<<<<<16", 0.99),
        ]


class AcceptableImage:
    def inspect(self, _image_bytes: bytes) -> QualityReport:
        return QualityReport(True, (), 1600, 1000, 0)


class OversizedImage:
    def inspect(self, _image_bytes: bytes) -> QualityReport:
        return QualityReport(False, ("image_too_large",), 10_000, 10_000, 0)


def test_recognize_endpoint_returns_narrow_camel_case_contract() -> None:
    recognizer = DocumentRecognition(
        engine=MrzEngine(),
        quality_inspector=AcceptableImage(),
    )
    client = TestClient(create_app(recognizer))

    response = client.post(
        "/recognize",
        data={"documentType": "passport", "captureSide": "bio_page"},
        files={"image": ("passport.png", PNG_BYTES, "image/png")},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "accepted"
    assert payload["documentType"] == "passport"
    assert payload["identity"] == {
        "fullName": "ANNA MARIA ERIKSSON",
        "documentNumber": "L898902C3",
        "nationality": "UTO",
        "birthDate": "1974-08-12",
        "expiresAt": "2030-01-01",
        "issuedAt": None,
        "issueType": None,
        "issuePlace": None,
    }
    assert payload["model"] == {
        "pipelineVersion": "3.7.0-test",
        "modelProfile": "PP-OCRv6-test",
    }
    assert "rawText" not in payload
    assert "image" not in payload


def test_recognize_endpoint_rejects_unapproved_media_type() -> None:
    recognizer = DocumentRecognition(
        engine=MrzEngine(),
        quality_inspector=AcceptableImage(),
    )
    client = TestClient(create_app(recognizer))

    response = client.post(
        "/recognize",
        data={"documentType": "passport", "captureSide": "bio_page"},
        files={"image": ("passport.gif", b"gif", "image/gif")},
    )

    assert response.status_code == 415
    assert response.json()["detail"]["code"] == "UNSUPPORTED_MEDIA_TYPE"


def test_health_distinguishes_liveness_and_model_readiness() -> None:
    recognizer = DocumentRecognition(
        engine=MrzEngine(),
        quality_inspector=AcceptableImage(),
    )
    client = TestClient(create_app(recognizer))

    assert client.get("/live").json() == {"ok": True, "service": "kiosk-ocr"}
    ready = client.get("/ready").json()
    assert ready == {
        "ready": True,
        "pipelineVersion": "3.7.0-test",
        "modelProfile": "PP-OCRv6-test",
        "modelChecksum": "sha256:test",
        "device": "cpu",
        "queue": {
            "active": 0,
            "waiting": 0,
            "maxConcurrency": 1,
            "maxQueue": 2,
        },
        "latency": {"p50Ms": 0.0, "p95Ms": 0.0},
        "outcomes": {"accepted": 0, "needs_review": 0, "rejected": 0},
        "errors": {},
    }


def test_status_reports_only_operational_metrics_after_recognition() -> None:
    recognizer = DocumentRecognition(
        engine=MrzEngine(),
        quality_inspector=AcceptableImage(),
    )
    client = TestClient(create_app(recognizer))

    client.post(
        "/recognize",
        data={"documentType": "passport", "captureSide": "bio_page"},
        files={"image": ("passport.png", PNG_BYTES, "image/png")},
    )
    payload = client.get("/status").json()

    assert payload["outcomes"] == {
        "accepted": 1,
        "needs_review": 0,
        "rejected": 0,
    }
    assert payload["latency"]["p50Ms"] >= 0
    assert "identity" not in payload
    assert "rawText" not in payload


def test_capacity_limiter_rejects_requests_beyond_bounded_queue() -> None:
    async def exercise() -> None:
        limiter = OcrCapacityLimiter(max_concurrency=1, max_queue=1)
        await limiter.acquire()
        waiting = asyncio.create_task(limiter.acquire())
        await asyncio.sleep(0)

        try:
            await limiter.acquire()
            raise AssertionError("expected the third request to be rejected")
        except OcrBusyError:
            pass

        assert limiter.snapshot() == {
            "active": 1,
            "waiting": 1,
            "maxConcurrency": 1,
            "maxQueue": 1,
        }
        await limiter.release()
        await waiting
        await limiter.release()

    asyncio.run(exercise())


def test_decoded_pixel_limit_uses_stable_413_error() -> None:
    recognizer = DocumentRecognition(
        engine=MrzEngine(),
        quality_inspector=OversizedImage(),
    )
    client = TestClient(create_app(recognizer))

    response = client.post(
        "/recognize",
        data={"documentType": "passport", "captureSide": "bio_page"},
        files={"image": ("passport.png", PNG_BYTES, "image/png")},
    )

    assert response.status_code == 413
    assert response.json()["detail"] == {"code": "IMAGE_TOO_LARGE"}

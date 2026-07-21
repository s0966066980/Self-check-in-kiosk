from __future__ import annotations

import asyncio
import os
import time
from collections import Counter, deque
from contextlib import asynccontextmanager
from dataclasses import asdict
from math import ceil
from typing import Any, AsyncIterator, Literal

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from .paddle_engine import build_default_recognizer
from .recognition import DocumentRecognition, DocumentScanResult

MAX_IMAGE_BYTES = 10 * 1024 * 1024
ALLOWED_MEDIA_TYPES = {"image/jpeg", "image/png"}


class OcrBusyError(RuntimeError):
    """Raised before inference when both workers and the bounded queue are full."""


class OcrCapacityLimiter:
    def __init__(self, *, max_concurrency: int, max_queue: int) -> None:
        if max_concurrency < 1 or max_queue < 0:
            raise ValueError("invalid OCR capacity")
        self._max_concurrency = max_concurrency
        self._max_queue = max_queue
        self._active = 0
        self._waiting = 0
        self._condition = asyncio.Condition()

    async def acquire(self) -> None:
        async with self._condition:
            if self._active >= self._max_concurrency:
                if self._waiting >= self._max_queue:
                    raise OcrBusyError("OCR_BUSY")
                self._waiting += 1
                try:
                    await self._condition.wait_for(
                        lambda: self._active < self._max_concurrency
                    )
                finally:
                    self._waiting -= 1
            self._active += 1

    async def release(self) -> None:
        async with self._condition:
            if self._active <= 0:
                raise RuntimeError("OCR capacity released without acquisition")
            self._active -= 1
            self._condition.notify(1)

    def snapshot(self) -> dict[str, int]:
        return {
            "active": self._active,
            "waiting": self._waiting,
            "maxConcurrency": self._max_concurrency,
            "maxQueue": self._max_queue,
        }


class OcrRuntimeMetrics:
    """Bounded, PII-free operational counters for readiness and Admin."""

    def __init__(self) -> None:
        self._latencies_ms: deque[float] = deque(maxlen=1_000)
        self._outcomes: Counter[str] = Counter()
        self._errors: Counter[str] = Counter()

    def record_outcome(self, outcome: str, latency_ms: float) -> None:
        self._outcomes[outcome] += 1
        self._latencies_ms.append(max(0.0, latency_ms))

    def record_error(self, code: str) -> None:
        self._errors[code] += 1

    @staticmethod
    def _percentile(values: list[float], percentile: float) -> float:
        if not values:
            return 0.0
        ordered = sorted(values)
        index = max(0, ceil(percentile * len(ordered)) - 1)
        return round(ordered[index], 2)

    def snapshot(self) -> dict[str, object]:
        values = list(self._latencies_ms)
        return {
            "latency": {
                "p50Ms": self._percentile(values, 0.50),
                "p95Ms": self._percentile(values, 0.95),
            },
            "outcomes": {
                outcome: self._outcomes[outcome]
                for outcome in ("accepted", "needs_review", "rejected")
            },
            "errors": dict(sorted(self._errors.items())),
        }


def _has_valid_signature(content: bytes, media_type: str) -> bool:
    if media_type == "image/png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if media_type == "image/jpeg":
        return content.startswith(b"\xff\xd8\xff")
    return False


def _has_valid_extension(filename: str | None, media_type: str) -> bool:
    lower = (filename or "").lower()
    if media_type == "image/png":
        return lower.endswith(".png")
    if media_type == "image/jpeg":
        return lower.endswith(".jpg") or lower.endswith(".jpeg")
    return False


def _camel_result(result: DocumentScanResult) -> dict[str, Any]:
    return {
        "scanId": result.scan_id,
        "documentType": result.document_type,
        "status": result.status,
        "identity": {
            "fullName": result.identity.full_name,
            "documentNumber": result.identity.document_number,
            "nationality": result.identity.nationality,
            "birthDate": result.identity.birth_date,
            "expiresAt": result.identity.expires_at,
            "issuedAt": result.identity.issued_at,
            "issueType": result.identity.issue_type,
            "issuePlace": result.identity.issue_place,
        },
        "fields": {
            name: asdict(field)
            for name, field in result.fields.items()
        },
        "quality": {
            "acceptable": result.quality.acceptable,
            "issues": list(result.quality.issues),
            "width": result.quality.width,
            "height": result.quality.height,
            "orientation": result.quality.orientation,
        },
        "validations": [asdict(validation) for validation in result.validations],
        "model": {
            "pipelineVersion": result.model.pipeline_version,
            "modelProfile": result.model.model_profile,
        },
    }


def create_app(
    recognizer: DocumentRecognition | None = None,
    *,
    max_concurrency: int | None = None,
    max_queue: int | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        application.state.load_error = None
        if application.state.recognizer is None:
            try:
                application.state.recognizer = await asyncio.to_thread(
                    build_default_recognizer
                )
            except Exception as error:  # Startup remains alive for observable readiness.
                application.state.load_error = type(error).__name__
        yield

    application = FastAPI(
        title="Kiosk OCR",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    application.state.recognizer = recognizer
    application.state.load_error = None
    application.state.limiter = OcrCapacityLimiter(
        max_concurrency=max_concurrency
        if max_concurrency is not None
        else int(os.getenv("OCR_MAX_CONCURRENCY", "1")),
        max_queue=max_queue
        if max_queue is not None
        else int(os.getenv("OCR_MAX_QUEUE", "2")),
    )
    application.state.metrics = OcrRuntimeMetrics()

    def status_payload() -> dict[str, object]:
        current: DocumentRecognition | None = application.state.recognizer
        metrics: OcrRuntimeMetrics = application.state.metrics
        limiter: OcrCapacityLimiter = application.state.limiter
        payload: dict[str, object] = {
            "ready": current is not None,
            "queue": limiter.snapshot(),
            **metrics.snapshot(),
        }
        if current is None:
            if application.state.load_error:
                payload["errors"] = {
                    **payload["errors"],  # type: ignore[arg-type]
                    "MODEL_LOAD_FAILED": 1,
                }
            return payload
        model = current.model_info
        payload.update(
            {
                "pipelineVersion": model.pipeline_version,
                "modelProfile": model.model_profile,
                "modelChecksum": model.model_checksum,
                "device": model.device,
            }
        )
        return payload

    @application.get("/live")
    async def live() -> dict[str, object]:
        return {"ok": True, "service": "kiosk-ocr"}

    @application.get("/ready")
    async def ready() -> dict[str, object]:
        return status_payload()

    @application.get("/status")
    async def status() -> dict[str, object]:
        return status_payload()

    @application.post("/recognize")
    async def recognize(
        document_type: Literal["passport", "national_id"] = Form(alias="documentType"),
        capture_side: Literal["bio_page", "front", "back"] = Form(alias="captureSide"),
        image: UploadFile = File(),
    ) -> dict[str, Any]:
        if image.content_type not in ALLOWED_MEDIA_TYPES:
            raise HTTPException(
                status_code=415,
                detail={"code": "UNSUPPORTED_MEDIA_TYPE"},
            )
        content = await image.read(MAX_IMAGE_BYTES + 1)
        await image.close()
        if len(content) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail={"code": "IMAGE_TOO_LARGE"})
        if (
            not content
            or not _has_valid_extension(image.filename, image.content_type)
            or not _has_valid_signature(content, image.content_type)
        ):
            raise HTTPException(status_code=422, detail={"code": "INVALID_IMAGE"})

        current: DocumentRecognition | None = application.state.recognizer
        if current is None:
            raise HTTPException(status_code=503, detail={"code": "OCR_UNAVAILABLE"})
        limiter: OcrCapacityLimiter = application.state.limiter
        metrics: OcrRuntimeMetrics = application.state.metrics
        try:
            await limiter.acquire()
        except OcrBusyError:
            metrics.record_error("OCR_BUSY")
            raise HTTPException(status_code=429, detail={"code": "OCR_BUSY"}) from None

        started = time.perf_counter()
        try:
            result = await asyncio.to_thread(
                current.recognize,
                content,
                document_type,
                capture_side,
            )
            if "image_too_large" in result.quality.issues:
                metrics.record_error("IMAGE_TOO_LARGE")
                raise HTTPException(
                    status_code=413,
                    detail={"code": "IMAGE_TOO_LARGE"},
                )
            metrics.record_outcome(
                result.status,
                (time.perf_counter() - started) * 1_000,
            )
        except HTTPException:
            raise
        except ValueError:
            metrics.record_error("INVALID_SCAN_REQUEST")
            raise HTTPException(
                status_code=422,
                detail={"code": "INVALID_SCAN_REQUEST"},
            ) from None
        except Exception:
            metrics.record_error("OCR_INFERENCE_FAILED")
            raise HTTPException(
                status_code=503,
                detail={"code": "OCR_UNAVAILABLE"},
            ) from None
        finally:
            await limiter.release()
        return _camel_result(result)

    return application


app = create_app()


def run() -> None:
    uvicorn.run(
        "ocr_service.app:app",
        host=os.getenv("OCR_HOST", "127.0.0.1"),
        port=int(os.getenv("OCR_PORT", "8788")),
    )

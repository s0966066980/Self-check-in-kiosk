from __future__ import annotations

import io
import re
import uuid
from dataclasses import dataclass
from datetime import date
from typing import Literal, Protocol

import numpy as np
from PIL import Image, UnidentifiedImageError

DocumentType = Literal["passport", "national_id"]
CaptureSide = Literal["bio_page", "front", "back"]
ScanStatus = Literal["accepted", "needs_review", "rejected"]
FieldSource = Literal["mrz", "visual", "derived", "manual"]
FieldValidation = Literal["valid", "invalid", "not_applicable", "not_checked"]


@dataclass(frozen=True)
class OcrLine:
    text: str
    confidence: float
    box: tuple[tuple[float, float], ...] = ()


@dataclass(frozen=True)
class QualityReport:
    acceptable: bool
    issues: tuple[str, ...]
    width: int | None
    height: int | None
    orientation: int | None


@dataclass(frozen=True)
class IdentityData:
    full_name: str | None
    document_number: str | None
    nationality: str | None
    birth_date: str | None
    expires_at: str | None


@dataclass(frozen=True)
class FieldResult:
    value: str | None
    confidence: float | None
    source: FieldSource
    validation: FieldValidation


@dataclass(frozen=True)
class ValidationResult:
    code: str
    passed: bool


@dataclass(frozen=True)
class ModelInfo:
    pipeline_version: str
    model_profile: str
    device: str = "unknown"
    model_checksum: str | None = None


@dataclass(frozen=True)
class DocumentScanResult:
    scan_id: str
    document_type: DocumentType
    status: ScanStatus
    identity: IdentityData
    fields: dict[str, FieldResult]
    quality: QualityReport
    validations: tuple[ValidationResult, ...]
    model: ModelInfo


class OcrEngine(Protocol):
    name: str
    version: str

    def recognize(self, image_bytes: bytes) -> list[OcrLine]: ...


class QualityInspector(Protocol):
    def inspect(self, image_bytes: bytes) -> QualityReport: ...


EMPTY_IDENTITY = IdentityData(
    full_name=None,
    document_number=None,
    nationality=None,
    birth_date=None,
    expires_at=None,
)


def _empty_fields() -> dict[str, FieldResult]:
    return {
        "fullName": FieldResult(None, None, "visual", "not_checked"),
        "documentNumber": FieldResult(None, None, "visual", "not_checked"),
        "nationality": FieldResult(None, None, "visual", "not_checked"),
        "birthDate": FieldResult(None, None, "visual", "not_checked"),
        "expiresAt": FieldResult(None, None, "visual", "not_checked"),
    }


class PillowQualityInspector:
    """Reject inputs that cannot support reliable OCR before model inference."""

    def __init__(
        self,
        *,
        min_width: int = 240,
        min_height: int = 160,
        min_pixels: int = 40_000,
        blur_threshold: float = 18.0,
        max_pixels: int = 40_000_000,
    ) -> None:
        self._min_width = min_width
        self._min_height = min_height
        self._min_pixels = min_pixels
        self._blur_threshold = blur_threshold
        self._max_pixels = max_pixels

    def inspect(self, image_bytes: bytes) -> QualityReport:
        try:
            with Image.open(io.BytesIO(image_bytes)) as source:
                source.verify()
            with Image.open(io.BytesIO(image_bytes)) as source:
                width, height = source.size
                if width * height > self._max_pixels:
                    return QualityReport(
                        False,
                        ("image_too_large",),
                        width,
                        height,
                        None,
                    )
                image = source.convert("L")
                pixels = np.asarray(image, dtype=np.float32)
        except (UnidentifiedImageError, OSError, ValueError):
            return QualityReport(False, ("invalid_image",), None, None, None)

        issues: list[str] = []
        short_side = min(width, height)
        long_side = max(width, height)
        if (
            short_side < self._min_height
            or long_side < self._min_width
            or width * height < self._min_pixels
        ):
            issues.append("low_resolution")

        if width > 2 and height > 2:
            def laplacian_variance(region: np.ndarray) -> float:
                center = region[1:-1, 1:-1]
                laplacian = (
                    region[:-2, 1:-1]
                    + region[2:, 1:-1]
                    + region[1:-1, :-2]
                    + region[1:-1, 2:]
                    - (4 * center)
                )
                return float(laplacian.var())

            # Kiosk users often capture a portrait scene around a centered card.
            # Evaluate both the full frame and its central document region so a
            # smooth table/hand background cannot dilute otherwise readable text.
            x_margin = width // 10
            y_margin = height // 10
            document_region = pixels[
                y_margin : height - y_margin,
                x_margin : width - x_margin,
            ]
            blur_score = max(
                laplacian_variance(pixels),
                laplacian_variance(document_region),
            )
            if blur_score < self._blur_threshold:
                issues.append("blur")

        glare_ratio = float(np.count_nonzero(pixels >= 252)) / float(pixels.size)
        if glare_ratio > 0.92:
            issues.append("glare")

        return QualityReport(
            acceptable=not issues,
            issues=tuple(issues),
            width=width,
            height=height,
            orientation=None,
        )


MRZ_WEIGHTS = (7, 3, 1)


def _mrz_value(character: str) -> int:
    if character == "<":
        return 0
    if character.isdigit():
        return int(character)
    if "A" <= character <= "Z":
        return ord(character) - ord("A") + 10
    raise ValueError(f"Unsupported MRZ character: {character!r}")


def _mrz_checksum(value: str) -> str:
    total = sum(
        _mrz_value(character) * MRZ_WEIGHTS[index % len(MRZ_WEIGHTS)]
        for index, character in enumerate(value)
    )
    return str(total % 10)


def _mrz_date(value: str, *, birth: bool) -> str | None:
    if not re.fullmatch(r"\d{6}", value):
        return None
    yy, month, day = int(value[:2]), int(value[2:4]), int(value[4:6])
    if birth:
        current_two_digits = date.today().year % 100
        year = 2000 + yy if yy <= current_two_digits else 1900 + yy
    else:
        year = 2000 + yy
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def _field_confidence(lines: list[OcrLine], pattern: str) -> float | None:
    matcher = re.compile(pattern, re.IGNORECASE)
    matches = [line.confidence for line in lines if matcher.search(line.text)]
    return max(matches) if matches else None


def _normalize_mrz_line(value: str) -> str:
    return re.sub(r"\s+", "", value.upper())


MRZ_ALPHA_CORRECTIONS = str.maketrans(
    {"0": "O", "1": "I", "2": "Z", "5": "S", "8": "B"}
)


def _normalize_mrz_alpha(value: str) -> str:
    return value.translate(MRZ_ALPHA_CORRECTIONS)


def _passport_visual_name(lines: list[OcrLine]) -> tuple[str, float] | None:
    for line in lines:
        candidate = re.sub(r"\s+", " ", line.text.upper()).strip()
        match = re.fullmatch(
            r"([A-Z][A-Z' -]{1,}),\s*([A-Z][A-Z' -]{1,})",
            candidate,
        )
        if not match:
            continue
        surname = re.sub(r"\s+", " ", match.group(1)).strip()
        given_names = re.sub(r"\s+", " ", match.group(2)).strip()
        return f"{given_names} {surname}", line.confidence
    return None


def _parse_passport(lines: list[OcrLine]) -> tuple[
    IdentityData,
    dict[str, FieldResult],
    tuple[ValidationResult, ...],
    ScanStatus,
]:
    candidates = [(_normalize_mrz_line(line.text), line.confidence) for line in lines]
    first = next(
        ((text[:44], confidence) for text, confidence in candidates if text.startswith("P<") and len(text) >= 44),
        None,
    )
    second = next(
        (
            (text[:44], confidence)
            for text, confidence in candidates
            if len(text) >= 44 and not text.startswith("P<")
        ),
        None,
    )
    if second is None:
        return EMPTY_IDENTITY, _empty_fields(), (), "rejected"

    line2, second_confidence = second
    if first is not None:
        line1, first_confidence = first
        surname_part, separator, given_part = line1[5:].partition("<<")
        surname = _normalize_mrz_alpha(surname_part).replace("<", " ").strip()
        given_names = (
            _normalize_mrz_alpha(given_part).replace("<", " ").strip()
            if separator
            else ""
        )
        full_name = " ".join(part for part in (given_names, surname) if part)
        full_name = re.sub(r"\s+", " ", full_name)
        name_confidence = first_confidence
        name_source: FieldSource = "mrz"
    else:
        visual_name = _passport_visual_name(lines)
        if visual_name is None:
            return EMPTY_IDENTITY, _empty_fields(), (), "rejected"
        full_name, name_confidence = visual_name
        name_source = "visual"

    document_number = line2[0:9].replace("<", "").strip() or None
    nationality = (
        _normalize_mrz_alpha(line2[10:13]).replace("<", "").strip() or None
    )
    birth_date = _mrz_date(line2[13:19], birth=True)
    expires_at = _mrz_date(line2[21:27], birth=False)
    passport_number_valid = _mrz_checksum(line2[0:9]) == line2[9]
    birth_date_valid = _mrz_checksum(line2[13:19]) == line2[19]
    expiry_date_valid = _mrz_checksum(line2[21:27]) == line2[27]
    personal_number_valid = (
        line2[42] == "<" or _mrz_checksum(line2[28:42]) == line2[42]
    )
    composite_valid = (
        _mrz_checksum(line2[0:10] + line2[13:20] + line2[21:43])
        == line2[43]
    )
    dates_valid = birth_date is not None and expires_at is not None
    nationality_valid = bool(
        nationality and re.fullmatch(r"[A-Z]{3}", nationality)
    )
    not_expired = bool(
        expires_at and date.fromisoformat(expires_at) >= date.today()
    )

    validations = (
        ValidationResult("MRZ_NAME_LINE_PRESENT", first is not None),
        ValidationResult(
            "PASSPORT_NUMBER_CHECKSUM",
            passport_number_valid,
        ),
        ValidationResult(
            "BIRTH_DATE_CHECKSUM",
            birth_date_valid,
        ),
        ValidationResult(
            "EXPIRY_DATE_CHECKSUM",
            expiry_date_valid,
        ),
        ValidationResult(
            "PERSONAL_NUMBER_CHECKSUM",
            personal_number_valid,
        ),
        ValidationResult(
            "COMPOSITE_CHECKSUM",
            composite_valid,
        ),
        ValidationResult("MRZ_DATES_VALID", dates_valid),
        ValidationResult(
            "NATIONALITY_FORMAT",
            nationality_valid,
        ),
        ValidationResult("DOCUMENT_NOT_EXPIRED", not_expired),
    )
    passed = all(check.passed for check in validations)
    confidence = min(name_confidence, second_confidence)
    status: ScanStatus = "accepted" if passed and confidence >= 0.85 else "needs_review"

    identity = IdentityData(
        full_name=full_name or None,
        document_number=document_number,
        nationality=nationality,
        birth_date=birth_date,
        expires_at=expires_at,
    )
    fields = {
        "fullName": FieldResult(
            identity.full_name,
            name_confidence,
            name_source,
            "valid" if identity.full_name else "invalid",
        ),
        "documentNumber": FieldResult(
            document_number,
            second_confidence,
            "mrz",
            "valid" if passport_number_valid and composite_valid else "invalid",
        ),
        "nationality": FieldResult(
            nationality,
            second_confidence,
            "mrz",
            "valid" if nationality_valid else "invalid",
        ),
        "birthDate": FieldResult(
            birth_date,
            second_confidence,
            "mrz",
            "valid" if birth_date_valid and dates_valid else "invalid",
        ),
        "expiresAt": FieldResult(
            expires_at,
            second_confidence,
            "mrz",
            "valid"
            if expiry_date_valid and dates_valid and not_expired
            else "invalid",
        ),
    }
    return identity, fields, validations, status


TAIWAN_LETTER_CODES = {
    letter: code
    for letter, code in zip(
        "ABCDEFGHJKLMNPQRSTUVXYWZIO",
        range(10, 36),
        strict=True,
    )
}


def _valid_taiwan_id(value: str) -> bool:
    if not re.fullmatch(r"[A-Z][12]\d{8}", value):
        return False
    code = TAIWAN_LETTER_CODES.get(value[0])
    if code is None:
        return False
    digits = [int(character) for character in value[1:]]
    total = code // 10 + (code % 10) * 9
    total += sum(digit * weight for digit, weight in zip(digits[:8], range(8, 0, -1), strict=True))
    total += digits[8]
    return total % 10 == 0


def _taiwan_document_number(text: str) -> str | None:
    direct = re.search(r"(?<![A-Z0-9])([A-Z][12]\d{8})(?!\d)", text)
    if direct:
        return direct.group(1)

    # OCR commonly reads the leading letter as a similar digit. Only accept a
    # correction when the resulting official Taiwan ID checksum is valid.
    leading_letter = {"0": "O", "1": "I", "2": "Z", "5": "S", "8": "B"}
    for match in re.finditer(r"(?<!\d)(\d{10})(?!\d)", text):
        candidate = match.group(1)
        replacement = leading_letter.get(candidate[0])
        if replacement is None or candidate[1] not in {"1", "2"}:
            continue
        corrected = replacement + candidate[1:]
        if _valid_taiwan_id(corrected):
            return corrected
    return None


def _taiwan_name(lines: list[OcrLine], text: str) -> str | None:
    direct = re.search(
        r"姓\s*名\s*[:：]?\s*([\u3400-\u9fff]{2,4})",
        text,
    )
    if direct:
        return direct.group(1)

    for label_line in lines:
        if "姓名" not in label_line.text or not label_line.box:
            continue
        label_x = [point[0] for point in label_line.box]
        label_y = [point[1] for point in label_line.box]
        label_center_y = (min(label_y) + max(label_y)) / 2
        label_height = max(label_y) - min(label_y)
        residual = "".join(
            re.findall(r"[\u3400-\u9fff]", label_line.text.split("姓名", 1)[1])
        )
        pieces: list[tuple[float, str]] = []
        if residual:
            pieces.append((max(label_x), residual))

        for candidate_line in lines:
            if candidate_line is label_line or not candidate_line.box:
                continue
            candidate = candidate_line.text.strip()
            if not re.fullmatch(r"[\u3400-\u9fff]{1,2}", candidate):
                continue
            candidate_x = [point[0] for point in candidate_line.box]
            candidate_y = [point[1] for point in candidate_line.box]
            candidate_center_y = (min(candidate_y) + max(candidate_y)) / 2
            candidate_height = max(candidate_y) - min(candidate_y)
            same_row_tolerance = max(label_height, candidate_height) * 0.75
            if (
                min(candidate_x) >= min(label_x)
                and abs(candidate_center_y - label_center_y) <= same_row_tolerance
            ):
                pieces.append((min(candidate_x), candidate))

        assembled = "".join(piece for _, piece in sorted(pieces))
        if 2 <= len(assembled) <= 4:
            return assembled
    return None


def _roc_date(text: str) -> str | None:
    match = re.search(r"(?:民國)?\s*(\d{2,3})\s*年?\s*(\d{1,2})\s*月?\s*(\d{1,2})\s*日?", text)
    if not match:
        compact = re.search(r"(?<!\d)(\d{3})(\d{2})(\d{2})(?!\d)", text)
        if not compact:
            return None
        year, month, day = map(int, compact.groups())
    else:
        year, month, day = map(int, match.groups())
    try:
        return date(year + 1911, month, day).isoformat()
    except ValueError:
        return None


def _parse_taiwan_id(lines: list[OcrLine]) -> tuple[
    IdentityData,
    dict[str, FieldResult],
    tuple[ValidationResult, ...],
    ScanStatus,
]:
    text = "\n".join(line.text.upper() for line in lines)
    document_number = _taiwan_document_number(text)
    full_name = _taiwan_name(lines, text)

    birth_index = next(
        (index for index, line in enumerate(lines) if "出生" in line.text),
        None,
    )
    birth_context = (
        "\n".join(line.text for line in lines[birth_index : birth_index + 3])
        if birth_index is not None
        else ""
    )
    birth_date = _roc_date(birth_context)
    checksum_valid = bool(document_number and _valid_taiwan_id(document_number))
    required_present = bool(full_name and document_number and birth_date)
    confidence_values = [line.confidence for line in lines if line.text.strip()]
    confidence = min(confidence_values) if confidence_values else 0.0

    validations = (
        ValidationResult("TAIWAN_ID_CHECKSUM", checksum_valid),
        ValidationResult("BIRTH_DATE_VALID", birth_date is not None),
        ValidationResult("REQUIRED_FIELDS_PRESENT", required_present),
    )
    if required_present and checksum_valid and confidence >= 0.85:
        status: ScanStatus = "accepted"
    elif document_number or full_name or birth_date:
        status = "needs_review"
    else:
        status = "rejected"

    identity = IdentityData(
        full_name=full_name,
        document_number=document_number,
        nationality="TWN",
        birth_date=birth_date,
        expires_at=None,
    )
    common_validation: FieldValidation = "valid" if status == "accepted" else "invalid"
    fields = {
        "fullName": FieldResult(
            full_name,
            _field_confidence(lines, r"姓名"),
            "visual",
            common_validation,
        ),
        "documentNumber": FieldResult(
            document_number,
            _field_confidence(lines, r"[A-Z][12]\d{8}"),
            "visual",
            "valid" if checksum_valid else "invalid",
        ),
        "nationality": FieldResult(
            identity.nationality,
            None,
            "derived",
            "valid",
        ),
        "birthDate": FieldResult(
            birth_date,
            _field_confidence(lines, r"(?:民國)?\s*\d{2,3}\s*年"),
            "visual",
            "valid" if birth_date else "invalid",
        ),
        "expiresAt": FieldResult(None, None, "derived", "not_applicable"),
    }
    return identity, fields, validations, status


class DocumentRecognition:
    """Deep module that owns OCR normalization, extraction and validation."""

    def __init__(self, *, engine: OcrEngine, quality_inspector: QualityInspector) -> None:
        self._engine = engine
        self._quality_inspector = quality_inspector

    @property
    def model_info(self) -> ModelInfo:
        return ModelInfo(
            self._engine.version,
            self._engine.name,
            str(getattr(self._engine, "device", "unknown")),
            getattr(self._engine, "model_checksum", None),
        )

    def recognize(
        self,
        image_bytes: bytes,
        document_type: DocumentType,
        capture_side: CaptureSide,
    ) -> DocumentScanResult:
        if document_type == "passport" and capture_side != "bio_page":
            raise ValueError("passport requires capture_side=bio_page")
        if document_type == "national_id" and capture_side not in {"front", "back"}:
            raise ValueError("national_id requires capture_side=front or back")

        quality = self._quality_inspector.inspect(image_bytes)
        model = self.model_info
        if not quality.acceptable:
            return DocumentScanResult(
                scan_id=str(uuid.uuid4()),
                document_type=document_type,
                status="rejected",
                identity=EMPTY_IDENTITY,
                fields=_empty_fields(),
                quality=quality,
                validations=(),
                model=model,
            )

        lines = self._engine.recognize(image_bytes)
        if document_type == "passport":
            identity, fields, validations, status = _parse_passport(lines)
        else:
            identity, fields, validations, status = _parse_taiwan_id(lines)

        return DocumentScanResult(
            scan_id=str(uuid.uuid4()),
            document_type=document_type,
            status=status,
            identity=identity,
            fields=fields,
            quality=quality,
            validations=validations,
            model=model,
        )

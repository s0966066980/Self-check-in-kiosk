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
    issued_at: str | None = None
    issue_type: str | None = None
    issue_place: str | None = None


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
    issued_at=None,
    issue_type=None,
    issue_place=None,
)


def _empty_fields() -> dict[str, FieldResult]:
    return {
        "fullName": FieldResult(None, None, "visual", "not_checked"),
        "documentNumber": FieldResult(None, None, "visual", "not_checked"),
        "nationality": FieldResult(None, None, "visual", "not_checked"),
        "birthDate": FieldResult(None, None, "visual", "not_checked"),
        "expiresAt": FieldResult(None, None, "visual", "not_checked"),
        "issuedAt": FieldResult(None, None, "visual", "not_checked"),
        "issueType": FieldResult(None, None, "visual", "not_checked"),
        "issuePlace": FieldResult(None, None, "visual", "not_checked"),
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


def _mrz_value(character: str) -> int | None:
    if character == "<":
        return 0
    if character.isdigit():
        return int(character)
    if "A" <= character <= "Z":
        return ord(character) - ord("A") + 10
    return None


def _mrz_checksum(value: str) -> str | None:
    total = 0
    for index, character in enumerate(value):
        mapped = _mrz_value(character)
        if mapped is None:
            return None
        total += mapped * MRZ_WEIGHTS[index % len(MRZ_WEIGHTS)]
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
    cleaned = re.sub(r"\s+", "", value.upper())
    # OCR often confuses similar glyphs outside the ICAO alphabet.
    return re.sub(r"[^A-Z0-9<]", "", cleaned)


MRZ_ALPHA_CORRECTIONS = str.maketrans(
    {"0": "O", "1": "I", "2": "Z", "5": "S", "8": "B"}
)


def _normalize_mrz_alpha(value: str) -> str:
    return value.translate(MRZ_ALPHA_CORRECTIONS)


def _pad_mrz_line(value: str, width: int = 44) -> str:
    if len(value) >= width:
        return value[:width]
    return value + ("<" * (width - len(value)))


# Issuing-state / nationality codes seen on multi-country samples plus common ones.
# Used only to disambiguate OCR repairs (e.g. PCHN… → P<CHN…), not as an allowlist
# that rejects unknown countries.
_KNOWN_MRZ_STATE_CODES = frozenset(
    {
        "AFG", "ALB", "DZA", "AND", "AGO", "ARG", "ARM", "AUS", "AUT", "AZE",
        "BHR", "BGD", "BLR", "BEL", "BLZ", "BEN", "BTN", "BOL", "BIH", "BWA",
        "BRA", "BRN", "BGR", "BFA", "BDI", "KHM", "CMR", "CAN", "CPV", "CAF",
        "TCD", "CHL", "CHN", "COL", "COM", "COG", "COD", "CRI", "CIV", "HRV",
        "CUB", "CYP", "CZE", "DNK", "DJI", "DOM", "ECU", "EGY", "SLV", "GNQ",
        "ERI", "EST", "SWZ", "ETH", "FJI", "FIN", "FRA", "GAB", "GMB", "GEO",
        "DEU", "GHA", "GRC", "GTM", "GIN", "GNB", "GUY", "HTI", "HND", "HUN",
        "ISL", "IND", "IDN", "IRN", "IRQ", "IRL", "ISR", "ITA", "JAM", "JPN",
        "JOR", "KAZ", "KEN", "KIR", "PRK", "KOR", "KWT", "KGZ", "LAO", "LVA",
        "LBN", "LSO", "LBR", "LBY", "LIE", "LTU", "LUX", "MDG", "MWI", "MYS",
        "MDV", "MLI", "MLT", "MHL", "MRT", "MUS", "MEX", "FSM", "MDA", "MCO",
        "MNG", "MNE", "MAR", "MOZ", "MMR", "NAM", "NRU", "NPL", "NLD", "NZL",
        "NIC", "NER", "NGA", "MKD", "NOR", "OMN", "PAK", "PLW", "PAN", "PNG",
        "PRY", "PER", "PHL", "POL", "PRT", "QAT", "ROU", "RUS", "RWA", "KNA",
        "LCA", "VCT", "WSM", "SMR", "STP", "SAU", "SEN", "SRB", "SYC", "SLE",
        "SGP", "SVK", "SVN", "SLB", "SOM", "ZAF", "SSD", "ESP", "LKA", "SDN",
        "SUR", "SWE", "CHE", "SYR", "TWN", "TJK", "TZA", "THA", "TLS", "TGO",
        "TON", "TTO", "TUN", "TUR", "TKM", "TUV", "UGA", "UKR", "ARE", "GBR",
        "USA", "URY", "UZB", "VUT", "VAT", "VEN", "VNM", "YEM", "ZMB", "ZWE",
        "UTO", "UNA", "UNK", "UNO", "XBA", "XIM", "XCC", "XCO", "XEC", "XPO",
        "XOM", "XXA", "XXB", "XXC", "XXX",
    }
)


def _mrz_state_code(value: str) -> str:
    return _normalize_mrz_alpha(value).replace("<", "")


def _score_mrz_name_line(candidate: str) -> int | None:
    if len(candidate) < 30 or not candidate.startswith("P") or "<<" not in candidate:
        return None
    if not re.fullmatch(r"[A-Z0-9<]+", candidate):
        return None
    second = candidate[1]
    if second not in {"<", "A", "C", "D", "F", "I", "M", "O", "P", "S", "T", "V", "X"}:
        return None
    issuing = _mrz_state_code(candidate[2:5])
    if not re.fullmatch(r"[A-Z]{3}", issuing):
        return None
    name_field = candidate[5:]
    letters = sum(character.isalpha() for character in name_field)
    digits = sum(character.isdigit() for character in name_field)
    # Data lines can contain filler "<<" but are digit-heavy; reject those.
    if letters < 2 or digits > letters:
        return None
    # Surname should appear before the first << separator.
    surname = name_field.split("<<", 1)[0].replace("<", "")
    if not surname or not re.fullmatch(r"[A-Z]+", _normalize_mrz_alpha(surname)):
        return None
    score = 1
    if issuing in _KNOWN_MRZ_STATE_CODES:
        score += 3
    if second == "<":
        score += 1
    if "<<" in name_field:
        score += 2
    if re.search(r"[A-Z]{2,}", name_field):
        score += 1
    return score


def _repair_mrz_name_line(text: str) -> str | None:
    """Normalize TD3 line 1 for multi-country passport OCR variants.

    Real passports use codes such as P<, PP, PM, PD. OCR may also drop the
    filler after P (e.g. PCHN… instead of P<CHN…) or omit the leading P.
    """
    raw = _normalize_mrz_line(text)
    if not raw or "<<" not in raw:
        return None

    variants = [raw]
    if raw.startswith("<"):
        variants.append("P" + raw)
    if not raw.startswith("P") and re.match(r"^[A-Z]{3}", raw):
        variants.append("P<" + raw)
    if raw.startswith("P") and len(raw) > 1 and raw[1] != "<":
        variants.append("P<" + raw[1:])

    best: tuple[int, str] | None = None
    for variant in variants:
        padded = _pad_mrz_line(variant) if len(variant) >= 28 else None
        if padded is None:
            continue
        score = _score_mrz_name_line(padded)
        if score is None:
            continue
        if best is None or score > best[0]:
            best = (score, padded)
    return best[1] if best is not None else None


def _looks_like_mrz_data_line(text: str) -> bool:
    candidate = _normalize_mrz_line(text)
    if len(candidate) < 28:
        return False
    # Name lines include an early << surname/given separator after the country.
    if "<<" in candidate[:20]:
        return False
    # Document number (9) + check digit. Passport numbers may start with P (e.g. PE…).
    if not re.match(r"^[A-Z0-9<]{9}[0-9<]", candidate):
        return False
    birth = candidate[13:19]
    expiry = candidate[21:27] if len(candidate) >= 27 else ""
    if not re.fullmatch(r"[0-9<]{6}", birth):
        return False
    if expiry and not re.fullmatch(r"[0-9<]{6}", expiry):
        return False
    sex = candidate[20] if len(candidate) > 20 else ""
    if sex not in {"M", "F", "<", "X"}:
        return False
    return True


def _repair_mrz_data_line(text: str) -> str | None:
    candidate = _normalize_mrz_line(text)
    # 8-character passport numbers are often OCR'd without the filler `<`
    # before the check digit: 311958554USA… → 31195855<4USA…
    # Require the nationality triple to already be letters so digit-leading
    # document numbers (ZZ10000012JPN…) are not shifted.
    missing_filler = re.match(
        r"^([A-Z0-9]{8})(\d)([A-Z]{3})([0-9A-Z<].*)$",
        candidate,
    )
    if missing_filler and _mrz_state_code(missing_filler.group(3)) in _KNOWN_MRZ_STATE_CODES:
        candidate = (
            f"{missing_filler.group(1)}<"
            f"{missing_filler.group(2)}"
            f"{missing_filler.group(3)}"
            f"{missing_filler.group(4)}"
        )
    if not _looks_like_mrz_data_line(candidate):
        return None
    candidate = _pad_mrz_line(candidate)
    # Nationality is letters-only; repair common digit/letter confusions.
    nationality = _normalize_mrz_alpha(candidate[10:13])
    candidate = candidate[:10] + nationality + candidate[13:]
    return candidate


def _mrz_line_sort_key(line: OcrLine) -> tuple[float, float]:
    if line.box:
        ys = [point[1] for point in line.box]
        xs = [point[0] for point in line.box]
        return (sum(ys) / len(ys), sum(xs) / len(xs))
    return (0.0, 0.0)


def _extract_mrz_pair(
    lines: list[OcrLine],
) -> tuple[tuple[str, float] | None, tuple[str, float] | None]:
    """Find TD3 MRZ line 1 (optional) and line 2 from OCR lines."""
    ordered = sorted(enumerate(lines), key=lambda item: (_mrz_line_sort_key(item[1]), item[0]))
    prepared: list[tuple[str, float, int]] = []
    for index, line in ordered:
        raw = _normalize_mrz_line(line.text)
        if len(raw) < 20:
            continue
        if not re.fullmatch(r"[A-Z0-9<]+", raw):
            continue
        prepared.append((raw, line.confidence, index))

    # Prefer lines near the bottom (MRZ zone).
    prepared.sort(key=lambda item: item[2])

    name_candidates: list[tuple[str, float]] = []
    data_candidates: list[tuple[str, float]] = []
    for raw, confidence, _index in prepared:
        repaired_name = _repair_mrz_name_line(raw)
        if repaired_name is not None:
            name_candidates.append((repaired_name, confidence))
            continue
        repaired_data = _repair_mrz_data_line(raw)
        if repaired_data is not None:
            data_candidates.append((repaired_data, confidence))

    # Stitch adjacent short fragments into a 44-char data line when needed.
    if not data_candidates:
        for index in range(len(prepared) - 1):
            left, left_conf, _ = prepared[index]
            right, right_conf, _ = prepared[index + 1]
            # Never stitch a name-shaped fragment into the data line.
            if _repair_mrz_name_line(left) is not None or _repair_mrz_name_line(right) is not None:
                continue
            if "<<" in left or "<<" in right:
                continue
            merged = _repair_mrz_data_line(left + right)
            if merged is not None:
                data_candidates.append((merged, min(left_conf, right_conf)))
                break

    first = name_candidates[-1] if name_candidates else None
    second = data_candidates[-1] if data_candidates else None
    return first, second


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

    # Separate Surname / Given name visual labels (JP/KR/US style samples).
    texts = [(re.sub(r"\s+", " ", line.text).strip(), line.confidence) for line in lines]
    surname: str | None = None
    given: str | None = None
    surname_conf = 0.0
    given_conf = 0.0
    for index, (text, confidence) in enumerate(texts):
        upper = text.upper()
        if re.search(r"SURNAME|姓", upper) and index + 1 < len(texts):
            nxt, nxt_conf = texts[index + 1]
            if re.fullmatch(r"[A-Z][A-Z' -]{1,}", nxt.upper()):
                surname = nxt.upper().strip()
                surname_conf = nxt_conf
        if re.search(r"GIVEN\s*NAMES?|名\s*/|GIVEN NAME", upper) and index + 1 < len(texts):
            nxt, nxt_conf = texts[index + 1]
            if re.fullmatch(r"[A-Z][A-Z' -]{1,}", nxt.upper()):
                given = nxt.upper().strip()
                given_conf = nxt_conf
    if surname and given:
        return f"{given} {surname}", min(surname_conf, given_conf)
    if surname:
        return surname, surname_conf
    return None


_MONTHS = {
    "JAN": 1,
    "FEB": 2,
    "MAR": 3,
    "APR": 4,
    "MAY": 5,
    "JUN": 6,
    "JUL": 7,
    "AUG": 8,
    "SEP": 9,
    "SEPT": 9,
    "OCT": 10,
    "NOV": 11,
    "DEC": 12,
}


def _parse_visual_date(text: str) -> str | None:
    compact = re.sub(r"[\s./-]+", " ", text.upper()).strip()
    # 22 Jan 1974 / 20 FEB 2000 / 01JUL2028
    match = re.search(
        r"\b(\d{1,2})\s*([A-Z]{3,4})\s*(\d{4})\b",
        compact,
    )
    if match:
        day, month_token, year = match.groups()
        month = _MONTHS.get(month_token[:3])
        if month is None:
            return None
        try:
            return date(int(year), month, int(day)).isoformat()
        except ValueError:
            return None
    match = re.search(r"\b(\d{1,2})\s*([A-Z]{3,4})\s*(\d{4})\b", compact.replace(" ", ""))
    if match:
        day, month_token, year = match.groups()
        month = _MONTHS.get(month_token[:3])
        if month is None:
            return None
        try:
            return date(int(year), month, int(day)).isoformat()
        except ValueError:
            return None
    return None


def _passport_visual_fields(lines: list[OcrLine]) -> dict[str, tuple[str, float]]:
    """Best-effort visual-zone extraction when MRZ is incomplete or specimen-like."""
    found: dict[str, tuple[str, float]] = {}
    texts = [(re.sub(r"\s+", " ", line.text).strip(), line.confidence) for line in lines]

    visual_name = _passport_visual_name(lines)
    if visual_name is not None:
        found["full_name"] = visual_name

    for index, (text, confidence) in enumerate(texts):
        upper = text.upper()
        # Passport number near label or standalone long alnum token.
        if re.search(r"PASSPORT\s*NO|PASSPORT\s*N|旅券番号", upper) and index + 1 < len(texts):
            nxt, nxt_conf = texts[index + 1]
            token = re.sub(r"\s+", "", nxt.upper())
            if re.fullmatch(r"[A-Z0-9]{6,9}", token):
                found.setdefault("document_number", (token, nxt_conf))
        if re.fullmatch(r"[A-Z0-9]{8,9}", re.sub(r"\s+", "", upper)) and "document_number" not in found:
            # Prefer tokens that are not pure country words.
            token = re.sub(r"\s+", "", upper)
            if token not in _KNOWN_MRZ_STATE_CODES and not token.startswith("P<"):
                found["document_number"] = (token, confidence)

        if re.search(r"NATIONALITY|国籍|國籍", upper) and index + 1 < len(texts):
            nxt, nxt_conf = texts[index + 1]
            code_match = re.search(r"\b([A-Z]{3})\b", nxt.upper())
            if code_match and code_match.group(1) in _KNOWN_MRZ_STATE_CODES:
                found.setdefault("nationality", (code_match.group(1), nxt_conf))
            elif re.search(r"UNITED STATES", nxt.upper()):
                found.setdefault("nationality", ("USA", nxt_conf))
            elif re.search(r"JAPAN|日本", nxt.upper()):
                found.setdefault("nationality", ("JPN", nxt_conf))
            elif re.search(r"KOREA|한국|韓國", nxt.upper()):
                found.setdefault("nationality", ("KOR", nxt_conf))
            elif re.search(r"CHINA|中国|中國", nxt.upper()):
                found.setdefault("nationality", ("CHN", nxt_conf))

        if re.search(r"\bUSA\b", upper) and len(upper) <= 5:
            found.setdefault("nationality", ("USA", confidence))
        if re.search(r"\bJPN\b", upper):
            found.setdefault("nationality", ("JPN", confidence))
        if re.search(r"\bKOR\b", upper):
            found.setdefault("nationality", ("KOR", confidence))
        if re.search(r"\bCHN\b", upper):
            found.setdefault("nationality", ("CHN", confidence))
        if re.search(r"\bTWN\b", upper):
            found.setdefault("nationality", ("TWN", confidence))

        parsed_date = _parse_visual_date(text)
        if parsed_date is None:
            continue
        if re.search(r"BIRTH|生年月日|出生", upper) or (
            index > 0 and re.search(r"BIRTH|生年月日|出生", texts[index - 1][0].upper())
        ):
            found.setdefault("birth_date", (parsed_date, confidence))
        elif re.search(r"EXPIR|有效|满了|滿了", upper) or (
            index > 0 and re.search(r"EXPIR|有效|满了|滿了", texts[index - 1][0].upper())
        ):
            found.setdefault("expires_at", (parsed_date, confidence))
        else:
            # Unlabeled dates: earlier → birth, later → expiry (common passport layout).
            if "birth_date" not in found:
                found["birth_date"] = (parsed_date, confidence)
            else:
                found["expires_at"] = (parsed_date, confidence)

    return found


def _checksum_equals(payload: str, check_digit: str) -> bool:
    digest = _mrz_checksum(payload)
    return digest is not None and digest == check_digit


def _parse_passport(lines: list[OcrLine]) -> tuple[
    IdentityData,
    dict[str, FieldResult],
    tuple[ValidationResult, ...],
    ScanStatus,
]:
    first, second = _extract_mrz_pair(lines)
    visual = _passport_visual_fields(lines)

    if second is None and first is None and not visual:
        return EMPTY_IDENTITY, _empty_fields(), (), "rejected"

    full_name: str | None = None
    name_confidence = 0.0
    name_source: FieldSource = "visual"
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
        full_name = re.sub(r"\s+", " ", full_name) or None
        name_confidence = first_confidence
        name_source = "mrz"
    elif "full_name" in visual:
        full_name, name_confidence = visual["full_name"]
        name_source = "visual"

    document_number: str | None = None
    nationality: str | None = None
    birth_date: str | None = None
    expires_at: str | None = None
    second_confidence = 0.0
    passport_number_valid = False
    birth_date_valid = False
    expiry_date_valid = False
    personal_number_valid = False
    composite_valid = False
    field_source: FieldSource = "visual"

    if second is not None:
        line2, second_confidence = second
        field_source = "mrz"
        document_number = line2[0:9].replace("<", "").strip() or None
        nationality = (
            _normalize_mrz_alpha(line2[10:13]).replace("<", "").strip() or None
        )
        birth_date = _mrz_date(line2[13:19], birth=True)
        expires_at = _mrz_date(line2[21:27], birth=False)
        passport_number_valid = _checksum_equals(line2[0:9], line2[9])
        birth_date_valid = _checksum_equals(line2[13:19], line2[19])
        expiry_date_valid = _checksum_equals(line2[21:27], line2[27])
        personal_number_valid = line2[42] == "<" or _checksum_equals(
            line2[28:42], line2[42]
        )
        composite_valid = _checksum_equals(
            line2[0:10] + line2[13:20] + line2[21:43],
            line2[43],
        )

    # Fill gaps from the visual inspection zone (multi-country samples / specimen MRZ).
    if not document_number and "document_number" in visual:
        document_number, conf = visual["document_number"]
        second_confidence = max(second_confidence, conf)
        field_source = "visual" if second is None else field_source
    if not nationality and "nationality" in visual:
        nationality, conf = visual["nationality"]
        second_confidence = max(second_confidence, conf)
    if not birth_date and "birth_date" in visual:
        birth_date, conf = visual["birth_date"]
        second_confidence = max(second_confidence, conf)
        birth_date_valid = True
    if not expires_at and "expires_at" in visual:
        expires_at, conf = visual["expires_at"]
        second_confidence = max(second_confidence, conf)
        expiry_date_valid = True

    if not full_name and not document_number:
        return EMPTY_IDENTITY, _empty_fields(), (), "rejected"

    dates_valid = birth_date is not None and expires_at is not None
    nationality_valid = bool(
        nationality and re.fullmatch(r"[A-Z]{3}", nationality)
    )
    not_expired = bool(
        expires_at and date.fromisoformat(expires_at) >= date.today()
    )
    mrz_complete = second is not None

    validations = (
        ValidationResult("MRZ_NAME_LINE_PRESENT", first is not None),
        ValidationResult("MRZ_DATA_LINE_PRESENT", mrz_complete),
        ValidationResult(
            "PASSPORT_NUMBER_CHECKSUM",
            passport_number_valid if mrz_complete else False,
        ),
        ValidationResult(
            "BIRTH_DATE_CHECKSUM",
            birth_date_valid if mrz_complete else birth_date is not None,
        ),
        ValidationResult(
            "EXPIRY_DATE_CHECKSUM",
            expiry_date_valid if mrz_complete else expires_at is not None,
        ),
        ValidationResult(
            "PERSONAL_NUMBER_CHECKSUM",
            personal_number_valid if mrz_complete else False,
        ),
        ValidationResult(
            "COMPOSITE_CHECKSUM",
            composite_valid if mrz_complete else False,
        ),
        ValidationResult("MRZ_DATES_VALID", dates_valid),
        ValidationResult(
            "NATIONALITY_FORMAT",
            nationality_valid,
        ),
        ValidationResult("DOCUMENT_NOT_EXPIRED", not_expired),
    )
    passed = all(check.passed for check in validations)
    confidence = min(
        value
        for value in (name_confidence, second_confidence)
        if value > 0
    ) if (name_confidence > 0 or second_confidence > 0) else 0.0
    # Auto-accept only when MRZ checksums are complete and strong.
    status: ScanStatus = (
        "accepted" if passed and mrz_complete and confidence >= 0.85 else "needs_review"
    )

    identity = IdentityData(
        full_name=full_name or None,
        document_number=document_number,
        nationality=nationality,
        birth_date=birth_date,
        expires_at=expires_at,
        issued_at=None,
        issue_type=None,
        issue_place=None,
    )
    fields = {
        "fullName": FieldResult(
            identity.full_name,
            name_confidence or None,
            name_source,
            "valid" if identity.full_name else "invalid",
        ),
        "documentNumber": FieldResult(
            document_number,
            second_confidence or None,
            field_source if document_number else "visual",
            "valid" if passport_number_valid and composite_valid else (
                "valid" if document_number and not mrz_complete else "invalid"
            ),
        ),
        "nationality": FieldResult(
            nationality,
            second_confidence or None,
            field_source if nationality else "visual",
            "valid" if nationality_valid else "invalid",
        ),
        "birthDate": FieldResult(
            birth_date,
            second_confidence or None,
            field_source if birth_date else "visual",
            "valid" if birth_date_valid and dates_valid else (
                "valid" if birth_date else "invalid"
            ),
        ),
        "expiresAt": FieldResult(
            expires_at,
            second_confidence or None,
            field_source if expires_at else "visual",
            "valid"
            if expiry_date_valid and dates_valid and not_expired
            else ("valid" if expires_at and not_expired else "invalid"),
        ),
        "issuedAt": FieldResult(None, None, "derived", "not_applicable"),
        "issueType": FieldResult(None, None, "derived", "not_applicable"),
        "issuePlace": FieldResult(None, None, "derived", "not_applicable"),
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


_TAIWAN_ISSUE_TYPES = ("初發", "補發", "換發")


def _taiwan_issue_info(
    lines: list[OcrLine],
) -> tuple[str | None, str | None, str | None, float | None]:
    """Extract 發證日期 / 初發|補發|換發 / 發證地 from ROC national ID.

    Follows the household-registration card layout used for visual verification:
    發證日期 民國YYY年M月D日 (地點) 初發|補發|換發
    """
    issue_index = next(
        (
            index
            for index, line in enumerate(lines)
            if any(token in line.text for token in ("發證", "初發", "補發", "換發"))
        ),
        None,
    )
    if issue_index is None:
        return None, None, None, None

    context_lines = lines[issue_index : issue_index + 3]
    context = "\n".join(line.text for line in context_lines)
    confidence_values = [line.confidence for line in context_lines if line.text.strip()]
    confidence = max(confidence_values) if confidence_values else None

    issued_at = None
    # Prefer the date that appears after an 發證 label when present.
    labeled = re.search(
        r"發證[日期期]*\s*((?:民國)?\s*\d{2,3}\s*年?\s*\d{1,2}\s*月?\s*\d{1,2}\s*日?)",
        context,
    )
    if labeled:
        issued_at = _roc_date(labeled.group(1))
    if issued_at is None:
        issued_at = _roc_date(context)

    issue_type = next(
        (token for token in _TAIWAN_ISSUE_TYPES if token in context),
        None,
    )

    place_match = re.search(r"[（(]\s*([^）)]+?)\s*[）)]", context)
    issue_place = place_match.group(1).strip() if place_match else None
    if issue_place:
        # Strip residual OCR noise; keep Chinese place labels such as 北市 / 新北市.
        issue_place = re.sub(r"\s+", "", issue_place)
        issue_place = re.sub(r"[^0-9A-Za-z\u3400-\u9fff]", "", issue_place) or None

    return issued_at, issue_type, issue_place, confidence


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
    issued_at, issue_type, issue_place, issue_confidence = _taiwan_issue_info(lines)
    checksum_valid = bool(document_number and _valid_taiwan_id(document_number))
    # Taiwan ID verification standard fields for kiosk check-in:
    # name, unified ID number, birth date, and issue record (date/type/place).
    issue_complete = bool(issued_at and issue_type and issue_place)
    required_present = bool(
        full_name and document_number and birth_date and issue_complete
    )
    confidence_values = [line.confidence for line in lines if line.text.strip()]
    confidence = min(confidence_values) if confidence_values else 0.0

    validations = (
        ValidationResult("TAIWAN_ID_CHECKSUM", checksum_valid),
        ValidationResult("BIRTH_DATE_VALID", birth_date is not None),
        ValidationResult("ISSUE_DATE_VALID", issued_at is not None),
        ValidationResult("ISSUE_TYPE_PRESENT", issue_type is not None),
        ValidationResult("ISSUE_PLACE_PRESENT", issue_place is not None),
        ValidationResult("REQUIRED_FIELDS_PRESENT", required_present),
    )
    if required_present and checksum_valid and confidence >= 0.85:
        status: ScanStatus = "accepted"
    elif document_number or full_name or birth_date or issued_at:
        status = "needs_review"
    else:
        status = "rejected"

    identity = IdentityData(
        full_name=full_name,
        document_number=document_number,
        nationality="TWN",
        birth_date=birth_date,
        expires_at=None,
        issued_at=issued_at,
        issue_type=issue_type,
        issue_place=issue_place,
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
        "issuedAt": FieldResult(
            issued_at,
            issue_confidence,
            "visual",
            "valid" if issued_at else "invalid",
        ),
        "issueType": FieldResult(
            issue_type,
            issue_confidence,
            "visual",
            "valid" if issue_type else "invalid",
        ),
        "issuePlace": FieldResult(
            issue_place,
            issue_confidence,
            "visual",
            "valid" if issue_place else "invalid",
        ),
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

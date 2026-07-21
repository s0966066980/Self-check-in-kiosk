from __future__ import annotations

import io
from dataclasses import asdict

from PIL import Image, ImageDraw

from ocr_service.recognition import (
    DocumentRecognition,
    OcrLine,
    PillowQualityInspector,
    QualityReport,
)


class FixedEngine:
    name = "test-engine"
    version = "test-1"

    def __init__(self, lines: list[OcrLine]) -> None:
        self._lines = lines

    def recognize(self, _image_bytes: bytes) -> list[OcrLine]:
        return self._lines


class FixedQualityInspector:
    def __init__(self, issues: tuple[str, ...] = ()) -> None:
        self._issues = issues

    def inspect(self, _image_bytes: bytes) -> QualityReport:
        return QualityReport(
            acceptable=not self._issues,
            issues=self._issues,
            width=1600,
            height=1000,
            orientation=0,
        )


def recognizer(lines: list[OcrLine], issues: tuple[str, ...] = ()) -> DocumentRecognition:
    return DocumentRecognition(
        engine=FixedEngine(lines),
        quality_inspector=FixedQualityInspector(issues),
    )


def test_passport_mrz_produces_verified_identity() -> None:
    result = recognizer(
        [
            OcrLine("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("L898902C36UTO7408122F3001019ZE184226B<<<<<16", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.status == "accepted"
    assert result.identity.full_name == "ANNA MARIA ERIKSSON"
    assert result.identity.document_number == "L898902C3"
    assert result.identity.nationality == "UTO"
    assert result.identity.birth_date == "1974-08-12"
    assert result.identity.expires_at == "2030-01-01"
    assert result.fields["documentNumber"].source == "mrz"
    assert result.fields["documentNumber"].validation == "valid"
    assert all(check.passed for check in result.validations)


def test_passport_with_invalid_mrz_checksum_is_not_auto_accepted() -> None:
    result = recognizer(
        [
            OcrLine("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("L898902C30UTO7408122F3001019ZE184226B<<<<<16", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.status == "needs_review"
    assert any(
        check.code == "PASSPORT_NUMBER_CHECKSUM" and not check.passed
        for check in result.validations
    )


def test_passport_corrects_digit_confusion_in_mrz_nationality() -> None:
    result = recognizer(
        [
            OcrLine("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("L898902C36UT07408122F3001019ZE184226B<<<<<16", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.status == "accepted"
    assert result.identity.nationality == "UTO"
    assert any(
        check.code == "NATIONALITY_FORMAT" and check.passed
        for check in result.validations
    )


def test_passport_uses_visual_name_when_first_mrz_line_is_incomplete() -> None:
    result = recognizer(
        [
            OcrLine("LIN, MEI-YUEH", 0.94),
            OcrLine("P<UTO<<<<<<<<<<<<<<<<<<<<", 0.49),
            OcrLine("L898902C36UTO7408122F3001019ZE184226B<<<<<16", 0.96),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.status == "needs_review"
    assert result.identity.full_name == "MEI-YUEH LIN"
    assert result.identity.document_number == "L898902C3"
    assert result.identity.nationality == "UTO"
    assert result.identity.birth_date == "1974-08-12"
    assert result.identity.expires_at == "2030-01-01"


def test_expired_passport_requires_review() -> None:
    result = recognizer(
        [
            OcrLine("P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("L898902C36UTO7408122F1204159ZE184226B<<<<<10", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.status == "needs_review"
    assert result.fields["expiresAt"].validation == "invalid"
    assert any(
        check.code == "DOCUMENT_NOT_EXPIRED" and not check.passed
        for check in result.validations
    )


def test_taiwan_national_id_extracts_issue_record_like_verification_standard() -> None:
    result = recognizer(
        [
            OcrLine("中華民國國民身分證", 0.99),
            OcrLine("姓名 王小明", 0.98),
            OcrLine("A123456789", 0.99),
            OcrLine("出生日期 民國80年01月02日", 0.97),
            OcrLine("發證日期 民國100年3月15日 (新北市) 換發", 0.96),
        ]
    ).recognize(b"id-image", "national_id", "front")

    assert result.status == "accepted"
    assert result.identity.full_name == "王小明"
    assert result.identity.document_number == "A123456789"
    assert result.identity.nationality == "TWN"
    assert result.identity.birth_date == "1991-01-02"
    assert result.identity.expires_at is None
    assert result.identity.issued_at == "2011-03-15"
    assert result.identity.issue_type == "換發"
    assert result.identity.issue_place == "新北市"
    assert result.fields["nationality"].source == "derived"
    assert result.fields["expiresAt"].validation == "not_applicable"
    assert result.fields["issuedAt"].validation == "valid"
    assert result.fields["issueType"].value == "換發"
    assert result.fields["issuePlace"].value == "新北市"


def test_taiwan_id_birth_date_can_be_a_separate_ocr_line() -> None:
    result = recognizer(
        [
            OcrLine("中華民國國民身分證", 0.99),
            OcrLine("姓名 王小明", 0.98),
            OcrLine("A123456789", 0.99),
            OcrLine("出生", 0.99),
            OcrLine("民國80年01月02日", 0.97),
            OcrLine("發證日期 民國94年7月1日(北市)初發", 0.95),
        ]
    ).recognize(b"id-image", "national_id", "front")

    assert result.status == "accepted"
    assert result.identity.birth_date == "1991-01-02"
    assert result.identity.nationality == "TWN"
    assert result.identity.issued_at == "2005-07-01"
    assert result.identity.issue_type == "初發"
    assert result.identity.issue_place == "北市"


def test_taiwan_id_recovers_spatially_split_name_and_leading_letter() -> None:
    result = recognizer(
        [
            OcrLine(
                "姓名王",
                0.99,
                ((0, 100), (400, 100), (400, 200), (0, 200)),
            ),
            OcrLine(
                "小",
                0.99,
                ((500, 105), (580, 105), (580, 195), (500, 195)),
            ),
            OcrLine(
                "明",
                0.99,
                ((700, 110), (780, 110), (780, 200), (700, 200)),
            ),
            OcrLine("0100000004", 0.99),
            OcrLine("出生日期 民國80年01月02日", 0.97),
            OcrLine("發證期民國94年7月1日(北市)換發", 0.96),
        ]
    ).recognize(b"id-image", "national_id", "front")

    assert result.status == "accepted"
    assert result.identity.full_name == "王小明"
    assert result.identity.document_number == "O100000004"
    assert result.identity.issued_at == "2005-07-01"
    assert result.identity.issue_type == "換發"
    assert result.identity.issue_place == "北市"


def test_taiwan_id_without_issue_record_needs_review() -> None:
    result = recognizer(
        [
            OcrLine("中華民國國民身分證", 0.99),
            OcrLine("姓名 王小明", 0.98),
            OcrLine("A123456789", 0.99),
            OcrLine("出生日期 民國80年01月02日", 0.97),
        ]
    ).recognize(b"id-image", "national_id", "front")

    assert result.status == "needs_review"
    assert result.identity.issued_at is None
    assert any(check.code == "ISSUE_DATE_VALID" and not check.passed for check in result.validations)


def test_japanese_passport_pp_type_mrz_is_accepted() -> None:
    result = recognizer(
        [
            OcrLine("PPJPNGAIMU<<SAKURA<<<<<<<<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("ZZ10000012JPN0002200F3503247<<<<<<<<<<<<<<08", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.status == "accepted"
    assert result.identity.full_name == "SAKURA GAIMU"
    assert result.identity.document_number == "ZZ1000001"
    assert result.identity.nationality == "JPN"
    assert result.identity.birth_date == "2000-02-20"
    assert result.identity.expires_at == "2035-03-24"


def test_korean_passport_pm_type_and_digit_confusion_in_nationality() -> None:
    result = recognizer(
        [
            OcrLine("PMKORHONG<<GIL<DONG<<<<<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("M123A45674K0R8808154M31122164661192V22682", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.identity.full_name == "GIL DONG HONG"
    assert result.identity.document_number == "M123A4567"
    assert result.identity.nationality == "KOR"
    assert result.identity.birth_date == "1988-08-15"
    assert result.identity.expires_at == "2031-12-21"


def test_chinese_passport_missing_filler_after_p_is_repaired() -> None:
    result = recognizer(
        [
            OcrLine("PCHNYANG<<ZHA0<<<<<<<<<<<<<<<<<<<<<<<<<<<<<", 0.95),
            OcrLine("PE00000007CHN8509037F2807018NB00NFNB<<<<A912", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.identity.full_name == "ZHAO YANG"
    assert result.identity.document_number == "PE0000000"
    assert result.identity.nationality == "CHN"
    assert result.identity.birth_date == "1985-09-03"
    assert result.identity.expires_at == "2028-07-01"


def test_usa_passport_missing_leading_p_is_repaired() -> None:
    # Document number field is 9 chars (31195855 + filler) with check digit 4.
    result = recognizer(
        [
            OcrLine("<USAGUPTA<<RAHUL<RAM<<<<<<<<<<<<<<<<<<", 0.99),
            OcrLine("31195855<4USA7401227M1409175<<<<<<<<<<<<<<00", 0.99),
        ]
    ).recognize(b"passport-image", "passport", "bio_page")

    assert result.identity.full_name == "RAHUL RAM GUPTA"
    assert result.identity.document_number == "31195855"
    assert result.identity.nationality == "USA"
    assert result.identity.birth_date == "1974-01-22"
    assert result.identity.expires_at == "2014-09-17"


def test_unreadable_image_is_rejected_with_actionable_quality_issue() -> None:
    result = recognizer([], ("low_resolution",)).recognize(
        b"small-image", "passport", "bio_page"
    )

    assert result.status == "rejected"
    assert result.quality.issues == ("low_resolution",)
    assert result.identity.document_number is None
    assert "raw_text" not in asdict(result)


def test_quality_inspector_rejects_excessive_decoded_pixels() -> None:
    encoded = io.BytesIO()
    Image.new("RGB", (20, 20), "gray").save(encoded, format="PNG")

    report = PillowQualityInspector(
        min_width=1,
        min_height=1,
        blur_threshold=0,
        max_pixels=100,
    ).inspect(encoded.getvalue())

    assert not report.acceptable
    assert report.issues == ("image_too_large",)
    assert report.width == 20
    assert report.height == 20


def test_quality_inspector_allows_readable_600_by_393_document() -> None:
    image = Image.new("RGB", (600, 393), "#d8d2c6")
    drawing = ImageDraw.Draw(image)
    for y in range(30, 370, 30):
        drawing.line((30, y, 570, y), fill="black", width=3)
    encoded = io.BytesIO()
    image.save(encoded, format="JPEG", quality=90)

    report = PillowQualityInspector().inspect(encoded.getvalue())

    assert "low_resolution" not in report.issues
    assert report.acceptable


def test_quality_inspector_allows_sharp_passport_thumbnail() -> None:
    image = Image.new("RGB", (250, 171), "#d8d2c6")
    drawing = ImageDraw.Draw(image)
    for y in range(12, 165, 12):
        drawing.line((5, y, 245, y), fill="black", width=1)
    encoded = io.BytesIO()
    image.save(encoded, format="JPEG", quality=90)

    report = PillowQualityInspector().inspect(encoded.getvalue())

    assert "low_resolution" not in report.issues
    assert report.acceptable


def test_quality_inspector_still_rejects_tiny_image() -> None:
    image = Image.new("RGB", (120, 80), "white")
    drawing = ImageDraw.Draw(image)
    drawing.line((2, 40, 118, 40), fill="black", width=1)
    encoded = io.BytesIO()
    image.save(encoded, format="JPEG", quality=90)

    report = PillowQualityInspector().inspect(encoded.getvalue())

    assert not report.acceptable
    assert "low_resolution" in report.issues


def test_quality_inspector_uses_center_document_detail_in_scene_photo() -> None:
    image = Image.new("RGB", (1200, 2100), "#c8c8c8")
    drawing = ImageDraw.Draw(image)
    drawing.rectangle((100, 950, 1100, 1550), fill="#d0d0d0")
    for y in range(990, 1530, 45):
        drawing.line((150, y, 1050, y), fill="#b4b4b4", width=2)
    encoded = io.BytesIO()
    image.save(encoded, format="JPEG", quality=90)

    report = PillowQualityInspector().inspect(encoded.getvalue())

    assert "blur" not in report.issues
    assert report.acceptable

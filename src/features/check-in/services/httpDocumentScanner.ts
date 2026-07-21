import type {
  DocumentType,
  FlowErrorCode,
  IdentityDocument,
  IdentityFieldResult,
} from "../flowTypes";
import { FLOW_ERROR_MESSAGES, FlowError } from "./errors";
import type { DocumentScanner } from "./types";

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type ScanPayload = {
  scanId: string;
  documentType: DocumentType;
  status: "accepted" | "needs_review" | "rejected";
  identity: {
    fullName: string | null;
    documentNumber: string | null;
    nationality: string | null;
    birthDate: string | null;
    expiresAt: string | null;
    issuedAt?: string | null;
    issueType?: string | null;
    issuePlace?: string | null;
  };
  fields: Record<string, IdentityFieldResult>;
  quality: {
    acceptable: boolean;
    issues: string[];
  };
  model: {
    pipelineVersion: string;
    modelProfile: string;
  };
};

const FLOW_CODES = new Set<FlowErrorCode>([
  "SCAN_FAILED",
  "SCAN_TIMEOUT",
  "INVALID_IMAGE",
  "IMAGE_TOO_LARGE",
  "UNSUPPORTED_MEDIA_TYPE",
  "LOW_RESOLUTION",
  "DOCUMENT_CROPPED",
  "BLUR_DETECTED",
  "GLARE_DETECTED",
  "WRONG_DOCUMENT_TYPE",
  "WRONG_DOCUMENT_SIDE",
  "UNSUPPORTED_DOCUMENT_LAYOUT",
  "MULTIPLE_DOCUMENTS",
  "OCR_LOW_CONFIDENCE",
  "MRZ_NOT_FOUND",
  "MRZ_CHECKSUM_FAILED",
  "DOCUMENT_EXPIRED",
  "OCR_UNAVAILABLE",
  "OCR_BUSY",
  "OFFLINE",
]);

function readApiBaseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL;
  return typeof value === "string" && value.trim()
    ? value.trim().replace(/\/$/, "")
    : "";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isField(value: unknown): value is IdentityFieldResult {
  if (!isObject(value)) return false;
  return (
    (typeof value.value === "string" || value.value === null) &&
    (typeof value.confidence === "number" || value.confidence === null) &&
    ["mrz", "visual", "derived", "manual"].includes(String(value.source)) &&
    ["valid", "invalid", "not_applicable", "not_checked"].includes(
      String(value.validation),
    )
  );
}

function parsePayload(value: unknown): ScanPayload | null {
  if (!isObject(value) || !isObject(value.identity) || !isObject(value.quality) || !isObject(value.model)) {
    return null;
  }
  const { identity, quality, model } = value;
  if (
    typeof value.scanId !== "string" ||
    (value.documentType !== "passport" && value.documentType !== "national_id") ||
    !["accepted", "needs_review", "rejected"].includes(String(value.status)) ||
    !isObject(value.fields) ||
    typeof quality.acceptable !== "boolean" ||
    !Array.isArray(quality.issues) ||
    !quality.issues.every((issue) => typeof issue === "string") ||
    typeof model.pipelineVersion !== "string" ||
    typeof model.modelProfile !== "string"
  ) {
    return null;
  }
  const nullableStringKeys = ["fullName", "documentNumber", "nationality", "birthDate", "expiresAt"] as const;
  if (!nullableStringKeys.every((key) => typeof identity[key] === "string" || identity[key] === null)) {
    return null;
  }
  const optionalIssueKeys = ["issuedAt", "issueType", "issuePlace"] as const;
  for (const key of optionalIssueKeys) {
    if (
      identity[key] !== undefined &&
      typeof identity[key] !== "string" &&
      identity[key] !== null
    ) {
      return null;
    }
  }
  if (!Object.values(value.fields).every(isField)) return null;
  return value as unknown as ScanPayload;
}

function errorCode(value: unknown, fallback: FlowErrorCode): FlowErrorCode {
  if (!isObject(value) || !isObject(value.error) || typeof value.error.code !== "string") {
    return fallback;
  }
  return FLOW_CODES.has(value.error.code as FlowErrorCode)
    ? value.error.code as FlowErrorCode
    : fallback;
}

function qualityError(issues: string[]): FlowErrorCode {
  if (issues.includes("image_too_large")) return "IMAGE_TOO_LARGE";
  if (issues.includes("low_resolution")) return "LOW_RESOLUTION";
  if (issues.includes("cropped")) return "DOCUMENT_CROPPED";
  if (issues.includes("blur")) return "BLUR_DETECTED";
  if (issues.includes("glare")) return "GLARE_DETECTED";
  if (issues.includes("wrong_side")) return "WRONG_DOCUMENT_SIDE";
  if (issues.includes("unsupported_layout")) return "UNSUPPORTED_DOCUMENT_LAYOUT";
  if (issues.includes("multiple_documents")) return "MULTIPLE_DOCUMENTS";
  if (issues.includes("invalid_image")) return "INVALID_IMAGE";
  return "OCR_LOW_CONFIDENCE";
}

function flowError(code: FlowErrorCode): FlowError {
  return new FlowError(code, FLOW_ERROR_MESSAGES[code]);
}

export function createHttpDocumentScanner(options: {
  apiBaseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: Fetch;
} = {}): DocumentScanner {
  const apiBaseUrl = (options.apiBaseUrl ?? readApiBaseUrl()).replace(/\/$/, "");
  const timeoutMs = options.timeoutMs ?? 20_000;
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async scan(input) {
      const controller = new AbortController();
      const abort = () => controller.abort();
      input.signal?.addEventListener("abort", abort, { once: true });
      const timer = setTimeout(abort, timeoutMs);
      const body = new FormData();
      body.set("documentType", input.documentType);
      body.set("captureSide", input.captureSide);
      body.set("image", input.image, input.image.name);
      try {
        const response = await fetchImpl(`${apiBaseUrl}/api/document-scans`, {
          method: "POST",
          body,
          signal: controller.signal,
        });
        const raw: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw flowError(errorCode(raw, response.status === 504 ? "SCAN_TIMEOUT" : "SCAN_FAILED"));
        }
        const payload = parsePayload(raw);
        if (!payload) throw flowError("SCAN_FAILED");
        if (payload.status === "rejected") {
          throw flowError(qualityError(payload.quality.issues));
        }
        const identity = payload.identity;
        if (!identity.fullName || !identity.documentNumber || !identity.nationality || !identity.birthDate) {
          throw flowError("OCR_LOW_CONFIDENCE");
        }
        return {
          fullName: identity.fullName,
          documentType: payload.documentType,
          documentNumber: identity.documentNumber,
          nationality: identity.nationality,
          birthDate: identity.birthDate,
          expiresAt: identity.expiresAt,
          issuedAt: identity.issuedAt ?? null,
          issueType: identity.issueType ?? null,
          issuePlace: identity.issuePlace ?? null,
          verificationStatus: payload.status,
          scanId: payload.scanId,
          fields: payload.fields,
          qualityIssues: payload.quality.issues,
          modelProfile: payload.model.modelProfile,
        } satisfies IdentityDocument;
      } catch (error) {
        if (error instanceof FlowError) throw error;
        if (error instanceof Error && error.name === "AbortError") {
          throw flowError("SCAN_TIMEOUT");
        }
        throw flowError("OCR_UNAVAILABLE");
      } finally {
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", abort);
      }
    },
  };
}

export const defaultDocumentScanner = createHttpDocumentScanner();

import { z } from "zod";

export type DocumentType = "passport" | "national_id";
export type CaptureSide = "bio_page" | "front" | "back";

const fieldResultSchema = z.object({
  value: z.string().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  source: z.enum(["mrz", "visual", "derived", "manual"]),
  validation: z.enum(["valid", "invalid", "not_applicable", "not_checked"]),
});

export const documentScanResultSchema = z.object({
  scanId: z.string().min(1),
  documentType: z.enum(["passport", "national_id"]),
  status: z.enum(["accepted", "needs_review", "rejected"]),
  identity: z.object({
    fullName: z.string().nullable(),
    documentNumber: z.string().nullable(),
    nationality: z.string().nullable(),
    birthDate: z.string().nullable(),
    expiresAt: z.string().nullable(),
    issuedAt: z.string().nullable().optional(),
    issueType: z.string().nullable().optional(),
    issuePlace: z.string().nullable().optional(),
  }),
  fields: z.record(fieldResultSchema),
  quality: z.object({
    acceptable: z.boolean(),
    issues: z.array(z.string()),
    width: z.number().int().positive().nullable(),
    height: z.number().int().positive().nullable(),
    orientation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).nullable(),
  }),
  validations: z.array(
    z.object({
      code: z.string().min(1),
      passed: z.boolean(),
    }),
  ),
  model: z.object({
    pipelineVersion: z.string().min(1),
    modelProfile: z.string().min(1),
  }),
});

export type DocumentScanResult = z.infer<typeof documentScanResultSchema>;

export type DocumentScanInput = {
  documentType: DocumentType;
  captureSide: CaptureSide;
  image: Buffer;
  mediaType: "image/jpeg" | "image/png";
  filename: string;
};

export type OcrStatus = {
  ready: boolean;
  pipelineVersion?: string;
  modelProfile?: string;
  modelChecksum?: string | null;
  device?: string;
  queue?: {
    active: number;
    waiting: number;
    maxConcurrency: number;
    maxQueue: number;
  };
  latency?: {
    p50Ms: number;
    p95Ms: number;
  };
  outcomes?: {
    accepted: number;
    needsReview: number;
    rejected: number;
  };
  errors?: Record<string, number>;
};

const ocrStatusSchema = z.object({
  ready: z.boolean(),
  pipelineVersion: z.string().min(1).max(100).optional(),
  modelProfile: z.string().min(1).max(200).optional(),
  modelChecksum: z.string().min(1).max(200).nullable().optional(),
  device: z.string().min(1).max(100).optional(),
  queue: z.object({
    active: z.number().int().nonnegative(),
    waiting: z.number().int().nonnegative(),
    maxConcurrency: z.number().int().positive(),
    maxQueue: z.number().int().nonnegative(),
  }).optional(),
  latency: z.object({
    p50Ms: z.number().nonnegative(),
    p95Ms: z.number().nonnegative(),
  }).optional(),
  outcomes: z.object({
    accepted: z.number().int().nonnegative(),
    needs_review: z.number().int().nonnegative(),
    rejected: z.number().int().nonnegative(),
  }).optional(),
  errors: z.record(z.number().int().nonnegative()).optional(),
});

export type DocumentScanGateway = {
  recognize: (input: DocumentScanInput) => Promise<DocumentScanResult>;
  status: () => Promise<OcrStatus>;
};

export type DocumentScanErrorCode =
  | "INVALID_IMAGE"
  | "IMAGE_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "OCR_LOW_CONFIDENCE"
  | "OCR_UNAVAILABLE"
  | "OCR_BUSY"
  | "OCR_INVALID_RESPONSE"
  | "SCAN_TIMEOUT";

export class DocumentScanError extends Error {
  constructor(
    readonly code: DocumentScanErrorCode,
    readonly status: number,
  ) {
    super(code);
    this.name = "DocumentScanError";
  }
}

function createDeadline(timeoutMs: number): {
  signal: AbortSignal;
  clear: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer),
  };
}

function upstreamCode(status: number): DocumentScanErrorCode {
  if (status === 413) return "IMAGE_TOO_LARGE";
  if (status === 415) return "UNSUPPORTED_MEDIA_TYPE";
  if (status === 429) return "OCR_BUSY";
  if (status === 503) return "OCR_UNAVAILABLE";
  if (status === 504) return "SCAN_TIMEOUT";
  return status >= 500 ? "OCR_UNAVAILABLE" : "INVALID_IMAGE";
}

export function createHttpDocumentScanGateway(options: {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  circuitFailureThreshold?: number;
  circuitResetMs?: number;
  now?: () => number;
} = {}): DocumentScanGateway {
  const baseUrl = (options.baseUrl ?? process.env.OCR_BASE_URL ?? "http://127.0.0.1:8788")
    .replace(/\/$/, "");
  const timeoutMs = options.timeoutMs ?? Number(process.env.OCR_TIMEOUT_MS ?? 15_000);
  const fetchImpl = options.fetchImpl ?? fetch;
  const circuitFailureThreshold = options.circuitFailureThreshold ?? Number(
    process.env.OCR_CIRCUIT_FAILURE_THRESHOLD ?? 3,
  );
  const circuitResetMs = options.circuitResetMs ?? Number(
    process.env.OCR_CIRCUIT_RESET_MS ?? 10_000,
  );
  const now = options.now ?? Date.now;
  let consecutiveFailures = 0;
  let circuitOpenUntil = 0;

  const recordFailure = () => {
    consecutiveFailures += 1;
    if (consecutiveFailures >= circuitFailureThreshold) {
      circuitOpenUntil = now() + circuitResetMs;
    }
  };

  return {
    async recognize(input) {
      if (circuitOpenUntil > now()) {
        throw new DocumentScanError("OCR_UNAVAILABLE", 503);
      }
      const body = new FormData();
      body.set("documentType", input.documentType);
      body.set("captureSide", input.captureSide);
      body.set(
        "image",
        new Blob([new Uint8Array(input.image)], { type: input.mediaType }),
        input.filename,
      );
      const deadline = createDeadline(timeoutMs);
      let failureRecorded = false;
      try {
        const response = await fetchImpl(`${baseUrl}/recognize`, {
          method: "POST",
          body,
          signal: deadline.signal,
        });
        if (!response.ok) {
          const code = upstreamCode(response.status);
          if (code === "OCR_UNAVAILABLE" || code === "SCAN_TIMEOUT") {
            recordFailure();
            failureRecorded = true;
          }
          throw new DocumentScanError(code, response.status);
        }
        const parsed = documentScanResultSchema.safeParse(await response.json());
        if (!parsed.success) {
          throw new DocumentScanError("OCR_INVALID_RESPONSE", 502);
        }
        consecutiveFailures = 0;
        circuitOpenUntil = 0;
        return parsed.data;
      } catch (error) {
        if (error instanceof DocumentScanError) throw error;
        if (error instanceof Error && error.name === "AbortError") {
          if (!failureRecorded) recordFailure();
          throw new DocumentScanError("SCAN_TIMEOUT", 504);
        }
        if (!failureRecorded) recordFailure();
        throw new DocumentScanError("OCR_UNAVAILABLE", 503);
      } finally {
        deadline.clear();
      }
    },

    async status() {
      const deadline = createDeadline(Math.min(timeoutMs, 2_000));
      try {
        const response = await fetchImpl(`${baseUrl}/ready`, {
          signal: deadline.signal,
        });
        if (!response.ok) return { ready: false };
        const parsed = ocrStatusSchema.safeParse(await response.json());
        if (!parsed.success) return { ready: false };
        const payload = parsed.data;
        if (!payload.ready) {
          return {
            ready: false,
            queue: payload.queue,
            latency: payload.latency,
            outcomes: payload.outcomes
              ? {
                  accepted: payload.outcomes.accepted,
                  needsReview: payload.outcomes.needs_review,
                  rejected: payload.outcomes.rejected,
                }
              : undefined,
            errors: payload.errors,
          };
        }
        return {
          ready: true,
          pipelineVersion: payload.pipelineVersion,
          modelProfile: payload.modelProfile,
          modelChecksum: payload.modelChecksum,
          device: payload.device,
          queue: payload.queue,
          latency: payload.latency,
          outcomes: payload.outcomes
            ? {
                accepted: payload.outcomes.accepted,
                needsReview: payload.outcomes.needs_review,
                rejected: payload.outcomes.rejected,
              }
            : undefined,
          errors: payload.errors,
        };
      } catch {
        return { ready: false };
      } finally {
        deadline.clear();
      }
    },
  };
}

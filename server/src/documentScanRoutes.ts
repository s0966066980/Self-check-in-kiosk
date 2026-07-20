import { Router, type RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import {
  DocumentScanError,
  type DocumentScanGateway,
  type DocumentScanInput,
} from "./documentScan.js";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export type ScanRateLimit = {
  max: number;
  windowMs: number;
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
    fields: 4,
  },
});

const fieldsSchema = z.discriminatedUnion("documentType", [
  z.object({
    documentType: z.literal("passport"),
    captureSide: z.literal("bio_page"),
  }),
  z.object({
    documentType: z.literal("national_id"),
    captureSide: z.enum(["front", "back"]),
  }),
]);

function approvedMediaType(value: string): value is DocumentScanInput["mediaType"] {
  return value === "image/png" || value === "image/jpeg";
}

function matchesFilenameExtension(
  mediaType: DocumentScanInput["mediaType"],
  filename: string,
): boolean {
  const lower = filename.toLowerCase();
  return mediaType === "image/png"
    ? lower.endsWith(".png")
    : lower.endsWith(".jpg") || lower.endsWith(".jpeg");
}

function matchesMagicBytes(mediaType: DocumentScanInput["mediaType"], image: Buffer): boolean {
  if (mediaType === "image/png") {
    return image.length >= 8 && image.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
  return image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff;
}

function createScanRateLimiter(options: ScanRateLimit): RequestHandler {
  const clients = new Map<string, { count: number; startedAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const clientId = req.ip || req.socket.remoteAddress || "unknown";
    const current = clients.get(clientId);
    if (!current || now - current.startedAt >= options.windowMs) {
      clients.set(clientId, { count: 1, startedAt: now });
      next();
      return;
    }
    if (current.count >= options.max) {
      res.status(429).json({ error: { code: "OCR_BUSY" } });
      return;
    }
    current.count += 1;
    next();
  };
}

export function createDocumentScanRouter(
  gateway: DocumentScanGateway,
  rateLimit: ScanRateLimit = {
    max: Number(process.env.OCR_RATE_LIMIT_MAX ?? 30),
    windowMs: Number(process.env.OCR_RATE_LIMIT_WINDOW_MS ?? 60_000),
  },
): Router {
  const router = Router();

  router.post("/", createScanRateLimiter(rateLimit), upload.single("image"), async (req, res) => {
    const fields = fieldsSchema.safeParse(req.body);
    if (!fields.success || !req.file) {
      res.status(400).json({ error: { code: "INVALID_SCAN_REQUEST" } });
      return;
    }
    if (!approvedMediaType(req.file.mimetype)) {
      res.status(415).json({ error: { code: "UNSUPPORTED_MEDIA_TYPE" } });
      return;
    }
    if (!matchesFilenameExtension(req.file.mimetype, req.file.originalname)) {
      res.status(422).json({ error: { code: "INVALID_IMAGE" } });
      return;
    }
    if (!matchesMagicBytes(req.file.mimetype, req.file.buffer)) {
      res.status(422).json({ error: { code: "INVALID_IMAGE" } });
      return;
    }

    try {
      const result = await gateway.recognize({
        ...fields.data,
        image: req.file.buffer,
        mediaType: req.file.mimetype,
        filename: req.file.originalname || "document-image",
      });
      res.json(result);
    } catch (error) {
      if (error instanceof DocumentScanError) {
        res.status(error.status).json({ error: { code: error.code } });
        return;
      }
      res.status(503).json({ error: { code: "OCR_UNAVAILABLE" } });
    }
  });

  return router;
}

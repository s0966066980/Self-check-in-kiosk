import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import {
  createHttpDocumentScanGateway,
  type DocumentScanGateway,
} from "./documentScan.js";
import { MAX_IMAGE_BYTES } from "./documentScanRoutes.js";
import type { ScanRateLimit } from "./documentScanRoutes.js";
import { createRouter } from "./routes.js";

export function createApp(options: {
  ocrGateway?: DocumentScanGateway;
  scanRateLimit?: ScanRateLimit;
  corsOrigins?: string[];
  kioskApiToken?: string;
  adminApiToken?: string;
} = {}): express.Express {
  const app = express();
  const ocrGateway = options.ocrGateway ?? createHttpDocumentScanGateway();
  const corsOrigins = new Set(
    options.corsOrigins ??
      (process.env.CORS_ORIGINS
        ? process.env.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
        : [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:5174",
            "http://127.0.0.1:5174",
          ]),
  );
  app.use(cors({
    origin(origin, callback) {
      callback(null, !origin || corsOrigins.has(origin));
    },
  }));
  app.use(express.json({ limit: "256kb" }));
  app.use(createRouter({
    ocrGateway,
    scanRateLimit: options.scanRateLimit,
    kioskApiToken: options.kioskApiToken,
    adminApiToken: options.adminApiToken,
  }));
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: { code: "IMAGE_TOO_LARGE", maxBytes: MAX_IMAGE_BYTES },
      });
      return;
    }
    next(error);
  });
  return app;
}

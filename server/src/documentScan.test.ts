import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import {
  DocumentScanError,
  createHttpDocumentScanGateway,
  type DocumentScanGateway,
  type DocumentScanResult,
} from "./documentScan.js";

const acceptedResult: DocumentScanResult = {
  scanId: "scan-test-1",
  documentType: "passport",
  status: "accepted",
  identity: {
    fullName: "ANNA MARIA ERIKSSON",
    documentNumber: "L898902C3",
    nationality: "UTO",
    birthDate: "1974-08-12",
    expiresAt: "2012-04-15",
    issuedAt: null,
    issueType: null,
    issuePlace: null,
  },
  fields: {
    documentNumber: {
      value: "L898902C3",
      confidence: 0.99,
      source: "mrz",
      validation: "valid",
    },
  },
  quality: {
    acceptable: true,
    issues: [],
    width: 1600,
    height: 1000,
    orientation: 0,
  },
  validations: [{ code: "COMPOSITE_CHECKSUM", passed: true }],
  model: {
    pipelineVersion: "3.7.0-test",
    modelProfile: "PP-OCRv6-test",
  },
};

const pngBytes = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x74, 0x65, 0x73, 0x74,
]);

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) => new Promise<void>((resolve) => server.close(() => resolve())),
    ),
  );
});

async function start(gateway: DocumentScanGateway): Promise<string> {
  const server = createApp({ ocrGateway: gateway }).listen(0);
  servers.push(server);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

function form(
  bytes: BlobPart = pngBytes,
  mediaType = "image/png",
  filename = "passport.png",
): FormData {
  const value = new FormData();
  value.set("documentType", "passport");
  value.set("captureSide", "bio_page");
  value.set("image", new Blob([bytes], { type: mediaType }), filename);
  return value;
}

describe("document scan HTTP interface", () => {
  it("normalizes PII-free OCR operational status for Admin", async () => {
    const gateway = createHttpDocumentScanGateway({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ready: true,
            pipelineVersion: "3.7.0-test",
            modelProfile: "PP-OCRv6-test",
            modelChecksum: "sha256:test",
            device: "cpu",
            queue: { active: 1, waiting: 0, maxConcurrency: 1, maxQueue: 2 },
            latency: { p50Ms: 120.5, p95Ms: 240.75 },
            outcomes: { accepted: 4, needs_review: 1, rejected: 2 },
            errors: { OCR_BUSY: 1 },
            ignoredRawText: "must not cross the gateway",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    });

    assert.deepEqual(await gateway.status(), {
      ready: true,
      pipelineVersion: "3.7.0-test",
      modelProfile: "PP-OCRv6-test",
      modelChecksum: "sha256:test",
      device: "cpu",
      queue: { active: 1, waiting: 0, maxConcurrency: 1, maxQueue: 2 },
      latency: { p50Ms: 120.5, p95Ms: 240.75 },
      outcomes: { accepted: 4, needsReview: 1, rejected: 2 },
      errors: { OCR_BUSY: 1 },
    });
  });

  it("opens the OCR circuit after repeated upstream failures", async () => {
    let upstreamCalls = 0;
    const gateway = createHttpDocumentScanGateway({
      circuitFailureThreshold: 2,
      circuitResetMs: 60_000,
      fetchImpl: async () => {
        upstreamCalls += 1;
        return new Response(null, { status: 503 });
      },
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await assert.rejects(
        gateway.recognize({
          documentType: "passport",
          captureSide: "bio_page",
          image: Buffer.from(pngBytes),
          mediaType: "image/png",
          filename: "passport.png",
        }),
        (error: unknown) =>
          error instanceof DocumentScanError && error.code === "OCR_UNAVAILABLE",
      );
    }

    assert.equal(upstreamCalls, 2);
  });

  it("returns normalized identity for a valid multipart scan", async () => {
    const gateway: DocumentScanGateway = {
      async recognize(input) {
        assert.deepEqual(input.image, Buffer.from(pngBytes));
        assert.equal(input.documentType, "passport");
        assert.equal(input.captureSide, "bio_page");
        return acceptedResult;
      },
      async status() {
        return {
          ready: true,
          pipelineVersion: "3.7.0-test",
          modelProfile: "PP-OCRv6-test",
        };
      },
    };
    const baseUrl = await start(gateway);

    const response = await fetch(`${baseUrl}/api/document-scans`, {
      method: "POST",
      body: form(),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), acceptedResult);
  });

  it("rejects media types outside the approved image allowlist", async () => {
    const gateway: DocumentScanGateway = {
      async recognize() {
        throw new Error("gateway must not receive invalid media");
      },
      async status() {
        return { ready: true, pipelineVersion: "test", modelProfile: "test" };
      },
    };
    const baseUrl = await start(gateway);

    const response = await fetch(`${baseUrl}/api/document-scans`, {
      method: "POST",
      body: form("gif", "image/gif", "identity.gif"),
    });

    assert.equal(response.status, 415);
    assert.deepEqual(await response.json(), {
      error: { code: "UNSUPPORTED_MEDIA_TYPE" },
    });
  });

  it("rejects a filename extension that disagrees with the image media type", async () => {
    const gateway: DocumentScanGateway = {
      async recognize() {
        throw new Error("gateway must not receive mismatched images");
      },
      async status() {
        return { ready: true };
      },
    };
    const baseUrl = await start(gateway);

    const response = await fetch(`${baseUrl}/api/document-scans`, {
      method: "POST",
      body: form(pngBytes, "image/png", "passport.jpg"),
    });

    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: { code: "INVALID_IMAGE" } });
  });

  it("maps an unavailable OCR module to a stable 503 error", async () => {
    const gateway: DocumentScanGateway = {
      async recognize() {
        throw new DocumentScanError("OCR_UNAVAILABLE", 503);
      },
      async status() {
        return { ready: false };
      },
    };
    const baseUrl = await start(gateway);

    const response = await fetch(`${baseUrl}/api/document-scans`, {
      method: "POST",
      body: form(),
    });

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: { code: "OCR_UNAVAILABLE" },
    });
  });

  it("rate limits repeated scans before they reach OCR", async () => {
    let recognitions = 0;
    const gateway: DocumentScanGateway = {
      async recognize() {
        recognitions += 1;
        return acceptedResult;
      },
      async status() {
        return { ready: true };
      },
    };
    const server = createApp({
      ocrGateway: gateway,
      scanRateLimit: { max: 1, windowMs: 60_000 },
    }).listen(0);
    servers.push(server);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    const endpoint = `http://127.0.0.1:${port}/api/document-scans`;

    assert.equal((await fetch(endpoint, { method: "POST", body: form() })).status, 200);
    const limited = await fetch(endpoint, { method: "POST", body: form() });

    assert.equal(limited.status, 429);
    assert.deepEqual(await limited.json(), { error: { code: "OCR_BUSY" } });
    assert.equal(recognitions, 1);
  });

  it("includes OCR readiness in operational health", async () => {
    const gateway: DocumentScanGateway = {
      async recognize() {
        return acceptedResult;
      },
      async status() {
        return {
          ready: true,
          pipelineVersion: "3.7.0-test",
          modelProfile: "PP-OCRv6-test",
        };
      },
    };
    const baseUrl = await start(gateway);

    const response = await fetch(`${baseUrl}/health`);
    const payload = (await response.json()) as Record<string, unknown>;

    assert.equal(response.status, 200);
    assert.equal(payload.ocrReady, true);
    assert.equal(payload.ocrModel, "PP-OCRv6-test");
  });

  it("only emits CORS headers for approved kiosk origins", async () => {
    const gateway: DocumentScanGateway = {
      async recognize() {
        return acceptedResult;
      },
      async status() {
        return { ready: true };
      },
    };
    const server = createApp({
      ocrGateway: gateway,
      corsOrigins: ["https://kiosk.example.test"],
    }).listen(0);
    servers.push(server);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;

    const approved = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { Origin: "https://kiosk.example.test" },
    });
    const denied = await fetch(`http://127.0.0.1:${port}/health`, {
      headers: { Origin: "https://attacker.example.test" },
    });

    assert.equal(
      approved.headers.get("access-control-allow-origin"),
      "https://kiosk.example.test",
    );
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  });

  it("separates optional kiosk and Admin machine credentials", async () => {
    const gateway: DocumentScanGateway = {
      async recognize() {
        return acceptedResult;
      },
      async status() {
        return { ready: true };
      },
    };
    const server = createApp({
      ocrGateway: gateway,
      kioskApiToken: "kiosk-secret",
      adminApiToken: "admin-secret",
    }).listen(0);
    servers.push(server);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    assert.equal((await fetch(`${baseUrl}/api/admin/ocr/status`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/document-scans`, {
      method: "POST",
      body: form(),
    })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/ocr/status`, {
      headers: { "x-admin-token": "admin-secret" },
    })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/document-scans`, {
      method: "POST",
      headers: { "x-kiosk-token": "kiosk-secret" },
      body: form(),
    })).status, 200);
  });
});

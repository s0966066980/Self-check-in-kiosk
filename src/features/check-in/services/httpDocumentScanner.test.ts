import { describe, expect, it, vi } from "vitest";
import { createHttpDocumentScanner } from "./httpDocumentScanner";

const acceptedPayload = {
  scanId: "scan-1",
  documentType: "passport",
  status: "accepted",
  identity: {
    fullName: "ANNA MARIA ERIKSSON",
    documentNumber: "L898902C3",
    nationality: "UTO",
    birthDate: "1974-08-12",
    expiresAt: "2032-04-15",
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
    pipelineVersion: "3.7.0",
    modelProfile: "PP-OCRv6_medium",
  },
};

describe("HTTP document scanner interface", () => {
  it("uploads the selected file and returns verified identity", async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      const body = init?.body as FormData;
      expect(body.get("documentType")).toBe("passport");
      expect(body.get("captureSide")).toBe("bio_page");
      expect(body.get("image")).toBeInstanceOf(File);
      return new Response(JSON.stringify(acceptedPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const scanner = createHttpDocumentScanner({ fetchImpl, apiBaseUrl: "/api" });

    const identity = await scanner.scan({
      documentType: "passport",
      captureSide: "bio_page",
      image: new File(["passport"], "passport.png", { type: "image/png" }),
    });

    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(identity).toMatchObject({
      fullName: "ANNA MARIA ERIKSSON",
      documentType: "passport",
      documentNumber: "L898902C3",
      expiresAt: "2032-04-15",
      verificationStatus: "accepted",
      scanId: "scan-1",
    });
    expect(identity.fields?.documentNumber).toMatchObject({
      confidence: 0.99,
      source: "mrz",
      validation: "valid",
    });
  });

  it("maps server failures to a stable flow error", async () => {
    const scanner = createHttpDocumentScanner({
      fetchImpl: vi.fn(async () => new Response(
        JSON.stringify({ error: { code: "OCR_UNAVAILABLE" } }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      )),
    });

    await expect(scanner.scan({
      documentType: "national_id",
      captureSide: "front",
      image: new File(["id"], "id.png", { type: "image/png" }),
    })).rejects.toMatchObject({ code: "OCR_UNAVAILABLE" });
  });

  it("turns a rejected low-resolution result into actionable rescan error", async () => {
    const scanner = createHttpDocumentScanner({
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({
        ...acceptedPayload,
        status: "rejected",
        quality: {
          ...acceptedPayload.quality,
          acceptable: false,
          issues: ["low_resolution"],
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } })),
    });

    await expect(scanner.scan({
      documentType: "passport",
      captureSide: "bio_page",
      image: new File(["passport"], "passport.png", { type: "image/png" }),
    })).rejects.toMatchObject({ code: "LOW_RESOLUTION" });
  });
});

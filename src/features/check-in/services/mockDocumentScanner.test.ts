import { afterEach, describe, expect, it, vi } from "vitest";
import { FlowError } from "./errors";
import { createMockDocumentScanner } from "./mockDocumentScanner";

describe("createMockDocumentScanner", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("returns mock identity after delay", async () => {
    vi.useFakeTimers();
    const scanner = createMockDocumentScanner({ delayMs: 200, timeoutMs: 5_000 });
    const pending = scanner.scan();
    await vi.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toMatchObject({ fullName: "CHEN YU-LIN" });
  });

  it("fails when shouldFail is true", async () => {
    const scanner = createMockDocumentScanner({ delayMs: 0, shouldFail: true });
    await expect(scanner.scan()).rejects.toBeInstanceOf(FlowError);
    await expect(scanner.scan()).rejects.toMatchObject({ code: "SCAN_FAILED" });
  });

  it("rejects when offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const scanner = createMockDocumentScanner({ delayMs: 0 });
    await expect(scanner.scan()).rejects.toMatchObject({ code: "OFFLINE" });
  });

  it("times out when work exceeds timeoutMs", async () => {
    vi.useFakeTimers();
    const scanner = createMockDocumentScanner({ delayMs: 1_000, timeoutMs: 100 });
    const pending = scanner.scan();
    const expectation = expect(pending).rejects.toMatchObject({ code: "SCAN_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(100);
    await expectation;
  });
});

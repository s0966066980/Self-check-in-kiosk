import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHttpAssistantService,
  createLocalAssistantService,
} from "./assistantService";

describe("createLocalAssistantService", () => {
  it("parses start commands locally", async () => {
    const service = createLocalAssistantService();
    const result = await service.interpret({
      transcript: "開始報到",
      locale: "zh-Hant",
      page: "welcome",
    });
    expect(result.command).toBe("start");
    expect(result.source).toBe("local");
  });
});

describe("createHttpAssistantService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps Ollama interpret response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          command: "scan",
          reply: "開始掃描證件。",
          source: "ollama",
          model: "qwen3.5:4b",
        }),
      })),
    );

    const service = createHttpAssistantService("http://api.test");
    const result = await service.interpret({
      transcript: "請掃描",
      locale: "zh-Hant",
      page: "scan",
    });

    expect(result).toEqual({
      command: "scan",
      reply: "開始掃描證件。",
      source: "ollama",
      model: "qwen3.5:4b",
    });
  });

  it("falls back to local parse when network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );

    const service = createHttpAssistantService("http://api.test");
    const result = await service.interpret({
      transcript: "返回首頁",
      locale: "zh-Hant",
      page: "scan",
    });

    expect(result.command).toBe("home");
    expect(result.source).toBe("local");
  });

  it("maps server none to unknown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          command: "none",
          reply: "無法辨識",
          source: "fallback",
          model: null,
        }),
      })),
    );

    const service = createHttpAssistantService("http://api.test");
    const result = await service.interpret({
      transcript: "打開電視",
      locale: "zh-Hant",
      page: "welcome",
    });
    expect(result.command).toBe("unknown");
  });
});

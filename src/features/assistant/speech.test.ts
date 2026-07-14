import { describe, expect, it } from "vitest";
import { parseAssistantCommand } from "./speech";

describe("parseAssistantCommand", () => {
  it("recognizes multilingual start and home commands", () => {
    expect(parseAssistantCommand("開始報到")).toBe("start");
    expect(parseAssistantCommand("start check-in")).toBe("start");
    expect(parseAssistantCommand("チェックイン")).toBe("start");
    expect(parseAssistantCommand("返回首頁")).toBe("home");
    expect(parseAssistantCommand("home")).toBe("home");
  });

  it("recognizes scan and language commands", () => {
    expect(parseAssistantCommand("掃描")).toBe("scan");
    expect(parseAssistantCommand("scan document")).toBe("scan");
    expect(parseAssistantCommand("language")).toBe("language");
    expect(parseAssistantCommand("言語")).toBe("language");
  });

  it("returns unknown for empty or unmatched input", () => {
    expect(parseAssistantCommand("")).toBe("unknown");
    expect(parseAssistantCommand("打開電視")).toBe("unknown");
  });
});
